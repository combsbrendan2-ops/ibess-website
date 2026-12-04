import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { listRoles } from './access';
import { setRoleTabs } from './hub-tabs-db';
import { renamedRole, type Team, type TeamDetail } from './teams';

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

/** The people on one team: holders of its base role who are still on the roster. */
export async function loadTeamDetail(team: Team, supabase: SupabaseClient = getSupabase()): Promise<TeamDetail> {
  const base = (await listRoles(supabase)).find((r) => r.team_id === team.id && r.team_base);
  if (!base) throw new Error(`Team ${team.id} has no base role.`);

  const { data: assigned, error } = await supabase.from('role_assignments').select('email').eq('role_id', base.id);
  if (error) throw error;
  const emails = (assigned ?? []).map((a) => a.email as string);
  const { data: roster, error: rosterError } = emails.length
    ? await supabase.from('roster').select('email, name').in('email', emails)
    : { data: [], error: null };
  if (rosterError) throw rosterError;

  // Someone removed from the roster keeps their role rows but drops off the team page
  const members = (roster ?? [])
    .map((r) => ({ email: r.email as string, name: (r.name as string) || (r.email as string) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { team, baseRoleId: base.id, members };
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
