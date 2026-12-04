import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { cleanPollShape, cleanPollText } from '@/lib/polls';
import { addInvitees, resolveInvitees } from '@/lib/polls-db';

/**
 * Create a poll and assign people.
 * Body: { title, description?, dates[], startHour, endHour, timeZone, teamId?, emails?[], everyone? }
 */
export async function POST(request: Request) {
  const guard = await requireUser('scheduling.manage');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const text = cleanPollText(body);
  if ('error' in text) return badRequest(text.error);
  const shape = cleanPollShape(body);
  if ('error' in shape) return badRequest(shape.error);
  const teamId = typeof body.teamId === 'string' && body.teamId ? body.teamId : null;
  const emails = Array.isArray(body.emails) ? body.emails.filter((e: unknown): e is string => typeof e === 'string') : [];

  try {
    const supabase = getSupabase();
    const invitees = await resolveInvitees({ teamId, emails, everyone: !!body.everyone }, supabase);
    if ('error' in invitees) return badRequest(invitees.error);
    if (invitees.unknown.length) {
      return badRequest(`${invitees.unknown.join(', ')} ${invitees.unknown.length === 1 ? 'isn’t' : 'aren’t'} on the cohort roster.`);
    }
    if (invitees.emails.length === 0) return badRequest('Choose a team, paste some emails, or pick everyone, so someone can answer.');

    const { data, error } = await supabase
      .from('meeting_polls')
      .insert({
        title: text.title,
        description: text.description,
        dates: shape.dates,
        start_hour: shape.startHour,
        end_hour: shape.endHour,
        time_zone: shape.timeZone,
        team_id: teamId,
        created_by: user.email,
      })
      .select('id')
      .single();
    if (error) throw error;
    await addInvitees(data.id, invitees.emails, supabase);
    await audit(user.email, 'poll.created', 'poll', data.id, { title: text.title, invited: invitees.emails.length });
    return NextResponse.json({ id: data.id });
  } catch (error) {
    return serverError(error);
  }
}
