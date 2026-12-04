import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { can } from '@/lib/roles';
import { DEFAULT_TIMEZONE, addDays, isValidTimeZone, zonedToInstant } from '@/lib/calendar/time';
import { findWindows, validateRange } from '@/lib/availability';
import { fetchBusy } from '@/lib/availability-google';
import { getTeam, loadTeamDetail, teamIdsForRoles } from '@/lib/teams-db';

/**
 * Best times for a team to meet.
 * Body: { fromDate, toDate, durationMinutes, startHour, endHour, timeZone?, include?: string[] }
 * `include` narrows the search to some of the team's members.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const opts = {
    fromDate: String(body.fromDate ?? ''),
    toDate: String(body.toDate ?? ''),
    durationMinutes: Number(body.durationMinutes),
    startHour: Number(body.startHour),
    endHour: Number(body.endHour),
  };
  const problem = validateRange(opts);
  if (problem) return badRequest(problem);
  const timeZone = isValidTimeZone(body.timeZone) ? body.timeZone : DEFAULT_TIMEZONE;

  try {
    const supabase = getSupabase();
    const team = await getTeam(id, supabase);
    const allowed = team && (can(user.permissions, 'teams.manage') || (await teamIdsForRoles(user.roleIds, supabase)).includes(team.id));
    // Same answer for "no such team" and "not your team"
    if (!team || !allowed) return NextResponse.json({ error: 'That team doesn’t exist or you’re not on it.' }, { status: 404 });

    const detail = await loadTeamDetail(team, supabase);
    const include = Array.isArray(body.include) ? body.include.filter((e: unknown): e is string => typeof e === 'string') : null;
    const people = detail.members.map((m) => m.email).filter((e) => !include || include.includes(e));
    if (people.length === 0) return badRequest('Choose at least one team member.');

    const from = zonedToInstant(opts.fromDate, 0, 0, timeZone);
    const to = zonedToInstant(addDays(opts.toDate, 1), 0, 0, timeZone);
    const { busy, notConnected, failed } = await fetchBusy(people, from, to);
    if (Object.keys(busy).length === 0) {
      return NextResponse.json({ windows: [], notConnected, failed, checked: [], names: {} });
    }

    const windows = findWindows({ ...opts, busy, timeZone, notBefore: Date.now() });
    const names = Object.fromEntries(detail.members.map((m) => [m.email, m.name]));
    return NextResponse.json({ windows, notConnected, failed, checked: Object.keys(busy), names });
  } catch (error) {
    return serverError(error);
  }
}
