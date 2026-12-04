import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, forbidden, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { listRoles } from '@/lib/access';
import { changedPermissions, escalationError, isUniqueViolation, missingPermissions } from '@/lib/role-admin';
import { holdsAll, normalizePermissions, rolePermissions } from '@/lib/roles';
import { cleanPositionName, positionLabel, positionRoleName } from '@/lib/teams';
import { getTeam, loadTeamDetail } from '@/lib/teams-db';
import { setRoleTabs } from '@/lib/hub-tabs-db';

async function find(teamId: string, positionId: string) {
  const supabase = getSupabase();
  const team = await getTeam(teamId, supabase);
  if (!team) return null;
  const role = (await listRoles(supabase)).find((r) => r.id === positionId && r.team_id === team.id && !r.team_base);
  return role ? { supabase, team, role } : null;
}

/** Rename a position or change its permissions. Body: { name?, description?, permissions? } */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; positionId: string }> }) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id, positionId } = await params;
  const body = await request.json().catch(() => ({}));

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let newName: string | undefined;
  if (body.name !== undefined) {
    const clean = cleanPositionName(body.name);
    if ('error' in clean) return badRequest(clean.error);
    newName = clean.name;
  }
  if (typeof body.description === 'string') update.description = body.description.trim().slice(0, 200);

  try {
    const found = await find(id, positionId);
    if (!found) return NextResponse.json({ error: 'That position no longer exists.' }, { status: 404 });
    const { supabase, team, role } = found;

    if (newName !== undefined) update.name = positionRoleName(team.name, newName);
    if (body.permissions !== undefined) {
      const next = normalizePermissions(['hub.access', ...(Array.isArray(body.permissions) ? body.permissions : [])]);
      const missing = missingPermissions(user.permissions, changedPermissions(role.permissions, next));
      if (missing.length) return escalationError(missing);
      update.permissions = next;
    }

    const { error } = await supabase.from('roles').update(update).eq('id', role.id);
    if (error) {
      if (isUniqueViolation(error)) return NextResponse.json({ error: `${team.name} already has a position called “${newName}”.` }, { status: 409 });
      throw error;
    }
    await audit(user.email, 'team.position.updated', 'team', id, {
      team: team.name,
      position: newName ?? positionLabel(team.name, role.name),
      ...(update.permissions ? { from: role.permissions, to: update.permissions } : {}),
    });
    return NextResponse.json({ detail: await loadTeamDetail(team, supabase) });
  } catch (error) {
    return serverError(error);
  }
}

/** Delete a position. Whoever held it loses it. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string; positionId: string }> }) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id, positionId } = await params;

  try {
    const found = await find(id, positionId);
    if (!found) return NextResponse.json({ error: 'That position no longer exists.' }, { status: 404 });
    const { supabase, team, role } = found;
    if (!holdsAll(user.permissions, rolePermissions(role))) {
      return forbidden('You can only delete positions whose permissions you have yourself.');
    }
    const { error } = await supabase.from('roles').delete().eq('id', role.id);
    if (error) throw error;
    await setRoleTabs(role.id, [], supabase);
    await audit(user.email, 'team.position.deleted', 'team', id, { team: team.name, position: positionLabel(team.name, role.name) });
    return NextResponse.json({ detail: await loadTeamDetail(team, supabase) });
  } catch (error) {
    return serverError(error);
  }
}
