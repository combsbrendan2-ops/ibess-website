import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { isValidEmail } from '@/lib/roster';
import { listRoles } from '@/lib/access';
import { getTeam, loadTeamDetail } from '@/lib/teams-db';

const MAX_PEOPLE = 200;

const strings = (value: unknown) =>
  [...new Set((Array.isArray(value) ? value : []).filter((v): v is string => typeof v === 'string'))];

/** Add people to a team (they must be on the roster). Body: { emails: string[] } */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const emails = strings(body.emails).map((e) => e.trim().toLowerCase());
  if (emails.length === 0) return badRequest('Choose at least one person.');
  if (emails.length > MAX_PEOPLE) return badRequest(`Add at most ${MAX_PEOPLE} people at a time.`);
  const invalid = emails.find((e) => !isValidEmail(e));
  if (invalid) return badRequest(`“${invalid}” isn’t a valid email.`);

  try {
    const supabase = getSupabase();
    const team = await getTeam(id, supabase);
    if (!team) return NextResponse.json({ error: 'That team no longer exists.' }, { status: 404 });
    const base = (await listRoles(supabase)).find((r) => r.team_id === team.id && r.team_base);
    if (!base) throw new Error('Team has no base role.');

    const { data: onRoster, error: rosterError } = await supabase.from('roster').select('email').in('email', emails);
    if (rosterError) throw rosterError;
    const known = new Set((onRoster ?? []).map((r) => r.email as string));
    const unknown = emails.filter((e) => !known.has(e));
    if (unknown.length) {
      return badRequest(`${unknown.join(', ')} ${unknown.length === 1 ? 'isn’t' : 'aren’t'} on the cohort roster. Add them to the roster first.`);
    }

    const { error } = await supabase
      .from('role_assignments')
      .upsert(emails.map((email) => ({ email, role_id: base.id, assigned_by: user.email })), {
        onConflict: 'email,role_id',
        ignoreDuplicates: true,
      });
    if (error) throw error;
    await audit(user.email, 'team.members.added', 'team', id, { team: team.name, emails });
    return NextResponse.json({ detail: await loadTeamDetail(team, supabase) });
  } catch (error) {
    return serverError(error);
  }
}

/** Take people off a team. They lose its base role and every other role for it. Body: { emails } */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const emails = strings(body.emails).map((e) => e.trim().toLowerCase());
  if (emails.length === 0) return badRequest('Choose at least one person.');

  try {
    const supabase = getSupabase();
    const team = await getTeam(id, supabase);
    if (!team) return NextResponse.json({ error: 'That team no longer exists.' }, { status: 404 });
    const roles = (await listRoles(supabase)).filter((r) => r.team_id === team.id);

    // Roles with permissions the actor lacks can't be taken away by them, same as on the Roles page
    const blocked = roles.filter((r) => !r.team_base && !holds(user.permissions, r.permissions));
    if (blocked.length) {
      const held = await supabase.from('role_assignments').select('email').in('email', emails).in('role_id', blocked.map((r) => r.id));
      if (held.error) throw held.error;
      if ((held.data ?? []).length) {
        return NextResponse.json(
          { error: 'Someone you’re removing holds a role with permissions you don’t have. Ask an admin.' },
          { status: 403 }
        );
      }
    }

    const { error } = await supabase.from('role_assignments').delete().in('email', emails).in('role_id', roles.map((r) => r.id));
    if (error) throw error;
    await audit(user.email, 'team.members.removed', 'team', id, { team: team.name, emails });
    return NextResponse.json({ detail: await loadTeamDetail(team, supabase) });
  } catch (error) {
    return serverError(error);
  }
}

const holds = (actor: readonly string[], wanted: readonly string[]) => wanted.every((p) => actor.includes(p));
