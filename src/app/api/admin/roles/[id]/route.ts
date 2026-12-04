import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, forbidden, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { listRoles, listRolesWithCounts } from '@/lib/access';
import { ADMIN_ROLE_ID, can, holdsAll, normalizePermissions, rolePermissions } from '@/lib/roles';
import { listTabs, setRoleTabs, tabIdsForRole } from '@/lib/hub-tabs-db';
import { cleanTeamRoleName, teamRoleName } from '@/lib/teams';
import { getTeam } from '@/lib/teams-db';

const tabSummary = async () =>
  (await listTabs()).map((t) => ({ id: t.id, title: t.title, visible_role_ids: t.visible_role_ids }));

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
import {
  changedPermissions,
  cleanRoleText,
  escalationError,
  isUniqueViolation,
  missingPermissions,
} from '@/lib/role-admin';

async function findRole(id: string) {
  return (await listRoles()).find((r) => r.id === id) ?? null;
}

/** Rename a role, edit its description, or change its permissions. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('roles.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const text = cleanRoleText(body);
  if (text.error) return badRequest(text.error);

  try {
    const role = await findRole(id);
    if (!role) return NextResponse.json({ error: 'That role no longer exists.' }, { status: 404 });

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (role.team_id && text.name !== undefined) {
      // A team's base role is named after the team; its other roles keep the "Team: " prefix
      const team = await getTeam(role.team_id);
      if (role.team_base) {
        if (text.name !== role.name && text.name !== team?.name) return badRequest('Rename the team to rename its base role.');
      } else if (team) {
        const clean = cleanTeamRoleName(body.name);
        if ('error' in clean) return badRequest(clean.error);
        update.name = teamRoleName(team.name, clean.name);
      }
    } else if (text.name !== undefined) update.name = text.name;
    if (text.description !== undefined) update.description = text.description;

    let changed: string[] = [];
    if (body.permissions !== undefined) {
      if (role.id === ADMIN_ROLE_ID) return badRequest('Admin always has every permission, so it can’t be changed.');
      const next = normalizePermissions(body.permissions);
      const diff = changedPermissions(role.permissions, next);
      const missing = missingPermissions(user.permissions, diff);
      if (missing.length) return escalationError(missing);
      update.permissions = next;
      changed = diff;
    }

    const supabase = getSupabase();

    // Which hub tabs this role can see (stored on each tab)
    let tabIds: string[] | null = null;
    if (body.tabIds !== undefined && role.id !== ADMIN_ROLE_ID) {
      const wanted = Array.isArray(body.tabIds)
        ? body.tabIds.filter((t: unknown): t is string => typeof t === 'string')
        : [];
      const current = tabIdsForRole(await listTabs(supabase), id);
      if (!sameSet(current, wanted)) {
        if (!can(user.permissions, 'hub.tabs.edit')) {
          return forbidden('Changing which hub tabs a role sees needs the “Edit hub tabs” permission.');
        }
        tabIds = wanted;
      }
    }

    const { error } = await supabase.from('roles').update(update).eq('id', id);
    if (error) {
      if (isUniqueViolation(error)) {
        return NextResponse.json({ error: `There’s already a role called “${(update.name as string | undefined) ?? text.name}”.` }, { status: 409 });
      }
      throw error;
    }

    if (tabIds) await setRoleTabs(id, tabIds, supabase);

    await audit(user.email, 'role.updated', 'role', id, {
      name: text.name ?? role.name,
      ...(changed.length ? { from: role.permissions, to: update.permissions, changed } : {}),
      ...(tabIds ? { tabIds } : {}),
    });
    return NextResponse.json({ roles: await listRolesWithCounts(supabase), tabs: await tabSummary() });
  } catch (error) {
    return serverError(error);
  }
}

/** Delete a role. Everyone holding it loses it. Built-in roles can't be deleted. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('roles.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  try {
    const role = await findRole(id);
    if (!role) return NextResponse.json({ error: 'That role no longer exists.' }, { status: 404 });
    if (role.is_system) return badRequest(`${role.name} is built in and can’t be deleted.`);
    if (role.team_base) return badRequest('This is a team’s membership role. Delete the team to remove it.');
    if (!holdsAll(user.permissions, rolePermissions(role))) {
      return forbidden('You can only delete roles whose permissions you have yourself.');
    }

    const supabase = getSupabase();
    const { error } = await supabase.from('roles').delete().eq('id', id);
    if (error) throw error;
    // Tabs keep role ids in an array, so nothing cascades: remove it here
    await setRoleTabs(id, [], supabase);

    await audit(user.email, 'role.deleted', 'role', id, { name: role.name, permissions: role.permissions });
    return NextResponse.json({ roles: await listRolesWithCounts(supabase), tabs: await tabSummary() });
  } catch (error) {
    return serverError(error);
  }
}
