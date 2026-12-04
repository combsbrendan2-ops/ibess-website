import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { listRolesWithCounts } from '@/lib/access';
import { ADMIN_ROLE_ID, normalizePermissions } from '@/lib/roles';
import { defaultsFor } from '@/lib/panels';
import { cleanTeamRoleName, teamRoleName } from '@/lib/teams';
import { getTeam } from '@/lib/teams-db';
import { cleanRoleText, escalationError, isUniqueViolation, missingPermissions } from '@/lib/role-admin';
import { can } from '@/lib/roles';
import { listTabs, setRoleTabs } from '@/lib/hub-tabs-db';

const tabSummary = async () =>
  (await listTabs()).map((t) => ({ id: t.id, title: t.title, visible_role_ids: t.visible_role_ids }));

/** Every role with its permissions and how many people hold it. */
export async function GET() {
  const guard = await requireUser(['roster.view', 'roles.assign', 'roles.manage']);
  if (guard.response) return guard.response;
  try {
    const [roles, tabs] = await Promise.all([listRolesWithCounts(), tabSummary()]);
    return NextResponse.json({ roles, tabs });
  } catch (error) {
    return serverError(error);
  }
}

/** Create a role. Its permissions must be ones the creator already has. */
export async function POST(request: Request) {
  const guard = await requireUser('roles.manage');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const text = cleanRoleText(body);
  if (text.error) return badRequest(text.error);
  if (!text.name) return badRequest('Give the role a name.');
  // No permissions given: start from Cohort member's visibility (only what the creator holds)
  const permissions =
    body.permissions === undefined ? defaultsFor(user.permissions) : normalizePermissions(body.permissions);

  const missing = missingPermissions(user.permissions, permissions);
  if (missing.length) return escalationError(missing);

  // A role created inside a team's group on the Roles page
  let teamId: string | null = null;
  let roleName = text.name;
  if (typeof body.teamId === 'string' && body.teamId) {
    const team = await getTeam(body.teamId);
    if (!team) return NextResponse.json({ error: 'That team no longer exists.' }, { status: 404 });
    const clean = cleanTeamRoleName(body.name);
    if ('error' in clean) return badRequest(clean.error);
    teamId = team.id;
    roleName = teamRoleName(team.name, clean.name);
  }

  const tabIds = Array.isArray(body.tabIds) ? body.tabIds.filter((id: unknown): id is string => typeof id === 'string') : [];
  if (tabIds.length && !can(user.permissions, 'hub.tabs.edit')) {
    return NextResponse.json({ error: 'Choosing hub tabs needs the “Edit hub tabs” permission.' }, { status: 403 });
  }

  try {
    const supabase = getSupabase();
    const { data: last, error: orderError } = await supabase
      .from('roles')
      .select('sort_order')
      .neq('id', ADMIN_ROLE_ID)
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (orderError) throw orderError;

    const { data: created, error } = await supabase
      .from('roles')
      .insert({
        name: roleName,
        description: text.description ?? '',
        permissions,
        team_id: teamId,
        team_base: false,
        sort_order: Math.min((last?.sort_order ?? 0) + 10, 999),
      })
      .select('id')
      .single();
    if (error) {
      if (isUniqueViolation(error)) {
        return NextResponse.json({ error: `There’s already a role called “${roleName}”.` }, { status: 409 });
      }
      throw error;
    }

    if (tabIds.length) await setRoleTabs(created.id, tabIds, supabase);

    await audit(user.email, 'role.created', 'role', created.id, { name: roleName, permissions, tabIds });
    return NextResponse.json({ roles: await listRolesWithCounts(supabase), tabs: await tabSummary(), id: created.id });
  } catch (error) {
    return serverError(error);
  }
}
