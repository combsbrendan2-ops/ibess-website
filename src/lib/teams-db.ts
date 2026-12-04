import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { listRoles } from './access';
import { setRoleTabs } from './hub-tabs-db';
import { positionLabel, renamedRole, type Team, type TeamDetail } from './teams';

const TEAM_COLUMNS = 'id, name, description';

const toTeam = (row: Record<string, unknown>): Team => ({
  id: String(row.id),
  name: String(row.name ?? ''),
  description: String(row.description ?? ''),
});

export async function listTeams(supabase: SupabaseClient = getSupabase()): Promise<Team[]> {
  const { data, error } = await supabase.from('teams').select(TEAM_COLUMNS).order('name', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(toTeam);
}

export async function getTeam(id: string, supabase: SupabaseClient = getSupabase()): Promise<Team | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase.from('teams').select(TEAM_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toTeam(data) : null;
}

/** Ids of the teams someone is on, from the role ids in their session. */
export async function teamIdsForRoles(roleIds: readonly string[], supabase: SupabaseClient = getSupabase()) {
  const roles = await listRoles(supabase);
  return roles.filter((r) => r.team_base && r.team_id && roleIds.includes(r.id)).map((r) => r.team_id as string);
}

/** Members (with positions and calendar status) and positions of one team. */
export async function loadTeamDetail(team: Team, supabase: SupabaseClient = getSupabase()): Promise<TeamDetail> {
  const roles = (await listRoles(supabase)).filter((r) => r.team_id === team.id);
  const base = roles.find((r) => r.team_base);
  if (!base) throw new Error(`Team ${team.id} has no base role.`);
  const positions = roles
    .filter((r) => !r.team_base)
    .map((r) => ({
      id: r.id,
      name: positionLabel(team.name, r.name),
      description: r.description,
      permissions: r.permissions as string[],
    }));
  const positionIds = new Set(positions.map((p) => p.id));

  const { data: assigned, error } = await supabase
    .from('role_assignments')
    .select('email, role_id')
    .in('role_id', roles.map((r) => r.id));
  if (error) throw error;

  const onTeam = new Set((assigned ?? []).filter((a) => a.role_id === base.id).map((a) => a.email as string));
  const emails = [...onTeam];
  const [rosterRes, linkRes] = emails.length
    ? await Promise.all([
        supabase.from('roster').select('email, name').in('email', emails),
        supabase.from('member_calendar_links').select('email').in('email', emails),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (rosterRes.error) throw rosterRes.error;
  if (linkRes.error) throw linkRes.error;

  const names = new Map((rosterRes.data ?? []).map((r) => [r.email as string, (r.name as string) || '']));
  const connected = new Set((linkRes.data ?? []).map((r) => r.email as string));

  // Someone removed from the roster keeps their role rows but drops off the team page
  const members = emails
    .filter((email) => names.has(email))
    .map((email) => ({
      email,
      name: names.get(email) || email,
      positionIds: (assigned ?? [])
        .filter((a) => a.email === email && positionIds.has(a.role_id as string))
        .map((a) => a.role_id as string),
      connected: connected.has(email),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { team, baseRoleId: base.id, positions, members };
}

/** Create a team and its base role. */
export async function createTeam(name: string, description: string, actor: string, supabase = getSupabase()) {
  const { data: team, error } = await supabase
    .from('teams')
    .insert({ name, description, created_by: actor })
    .select(TEAM_COLUMNS)
    .single();
  if (error) throw error;
  const { error: roleError } = await supabase.from('roles').insert({
    name,
    description: `Everyone on ${name}.`,
    permissions: ['hub.access'],
    team_id: team.id,
    team_base: true,
    sort_order: 50,
  });
  if (roleError) {
    await supabase.from('teams').delete().eq('id', team.id);
    throw roleError;
  }
  return toTeam(team);
}

/** Rename a team and keep its roles' names in step. */
export async function updateTeam(
  team: Team,
  changes: { name?: string; description?: string },
  supabase = getSupabase()
) {
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (changes.name !== undefined) patch.name = changes.name;
  if (changes.description !== undefined) patch.description = changes.description;
  const { error } = await supabase.from('teams').update(patch).eq('id', team.id);
  if (error) throw error;

  if (changes.name !== undefined && changes.name !== team.name) {
    const roles = (await listRoles(supabase)).filter((r) => r.team_id === team.id);
    for (const role of roles) {
      const { error: roleError } = await supabase
        .from('roles')
        .update({ name: renamedRole(team.name, changes.name, role.name), updated_at: new Date().toISOString() })
        .eq('id', role.id);
      if (roleError) throw roleError;
    }
  }
}

/** Delete a team, its roles (and so everyone's assignments) and the tabs' references to them. */
export async function deleteTeam(team: Team, supabase = getSupabase()) {
  const roles = (await listRoles(supabase)).filter((r) => r.team_id === team.id);
  const { error } = await supabase.from('teams').delete().eq('id', team.id);
  if (error) throw error;
  for (const role of roles) await setRoleTabs(role.id, [], supabase);
}
