import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, forbidden, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { isValidEmail } from '@/lib/roster';
import { canAssignRole } from '@/lib/roles';
import { listRoles } from '@/lib/access';
import { getTeam, loadTeamDetail } from '@/lib/teams-db';

const MAX_PEOPLE = 200;

const strings = (value: unknown) =>
  [...new Set((Array.isArray(value) ? value : []).filter((v): v is string => typeof v === 'string'))];

/**
 * Add people to a team and/or change their positions.
 * Body: { emails: string[], add?: positionId[], remove?: positionId[] }
 * Anyone listed is put on the team (they must be on the roster).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const emails = strings(body.emails).map((e) => e.trim().toLowerCase());
  const add = strings(body.add);
  const remove = strings(body.remove);
  if (emails.length === 0) return badRequest('Choose at least one person.');
  if (emails.length > MAX_PEOPLE) return badRequest(`Change at most ${MAX_PEOPLE} people at a time.`);
  const invalid = emails.find((e) => !isValidEmail(e));
  if (invalid) return badRequest(`“${invalid}” isn’t a valid email.`);
  if (add.some((p) => remove.includes(p))) return badRequest('A position can’t be given and taken away at once.');

  try {
    const supabase = getSupabase();
    const team = await getTeam(id, supabase);
    if (!team) return NextResponse.json({ error: 'That team no longer exists.' }, { status: 404 });

    const roles = (await listRoles(supabase)).filter((r) => r.team_id === team.id);
    const base = roles.find((r) => r.team_base);
    if (!base) throw new Error('Team has no base role.');
    const positions = new Map(roles.filter((r) => !r.team_base).map((r) => [r.id, r]));
    for (const pid of [...add, ...remove]) {
      const role = positions.get(pid);
      if (!role) return NextResponse.json({ error: 'One of those positions no longer exists.' }, { status: 404 });
      if (!canAssignRole(user.permissions, role)) {
        return forbidden(`You can’t give or take away ${role.name}: it has permissions you don’t have.`);
      }
    }

    const { data: onRoster, error: rosterError } = await supabase.from('roster').select('email').in('email', emails);
    if (rosterError) throw rosterError;
    const known = new Set((onRoster ?? []).map((r) => r.email as string));
    const unknown = emails.filter((e) => !known.has(e));
    if (unknown.length) {
      return badRequest(`${unknown.join(', ')} ${unknown.length === 1 ? 'isn’t' : 'aren’t'} on the cohort roster. Add them to the roster first.`);
    }

    const rows = [base.id, ...add].flatMap((role_id) => emails.map((email) => ({ email, role_id, assigned_by: user.email })));
    const { error } = await supabase
      .from('role_assignments')
      .upsert(rows, { onConflict: 'email,role_id', ignoreDuplicates: true });
    if (error) throw error;
    if (remove.length) {
      const { error: removeError } = await supabase.from('role_assignments').delete().in('email', emails).in('role_id', remove);
      if (removeError) throw removeError;
    }

    await audit(user.email, 'team.members.updated', 'team', id, {
      team: team.name,
      emails,
      added: add.map((p) => positions.get(p)?.name),
      removed: remove.map((p) => positions.get(p)?.name),
    });
    return NextResponse.json({ detail: await loadTeamDetail(team, supabase) });
  } catch (error) {
    return serverError(error);
  }
}

/** Take people off a team. They lose its base role and every position. Body: { emails } */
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
    // Positions the actor can't hand out can't be stripped either; the base role is what matters for team access
    const blocked = roles.filter((r) => !r.team_base && !canAssignRole(user.permissions, r));
    if (blocked.length) {
      const held = await supabase
        .from('role_assignments')
        .select('email')
        .in('email', emails)
        .in('role_id', blocked.map((r) => r.id));
      if (held.error) throw held.error;
      if ((held.data ?? []).length) {
        return forbidden('Someone you’re removing holds a position with permissions you don’t have. Ask an admin.');
      }
    }

    const { error } = await supabase
      .from('role_assignments')
      .delete()
      .in('email', emails)
      .in('role_id', roles.map((r) => r.id));
    if (error) throw error;

    await audit(user.email, 'team.members.removed', 'team', id, { team: team.name, emails });
    return NextResponse.json({ detail: await loadTeamDetail(team, supabase) });
  } catch (error) {
    return serverError(error);
  }
}
