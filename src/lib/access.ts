import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { isAdminEmail } from './admin';
import { heldRoleIds, isAlumni, type AlumniOverride } from './alumni';
import {
  ADMIN_ROLE_ID,
  ALUMNI_ROLE_ID,
  MEMBER_ROLE_ID,
  accessFromRoles,
  normalizePermissions,
  type Access,
  type Role,
  type RoleWithCount,
} from './roles';

const ROLE_COLUMNS = 'id, name, description, permissions, is_system, sort_order, team_id, team_base';

function toRole(row: Record<string, unknown>): Role {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    permissions: normalizePermissions(row.permissions),
    is_system: !!row.is_system,
    sort_order: Number(row.sort_order ?? 100),
    team_id: row.team_id ? String(row.team_id) : null,
    team_base: !!row.team_base,
  };
}

/** Every role, in display order. */
export async function listRoles(supabase: SupabaseClient = getSupabase()): Promise<Role[]> {
  const { data, error } = await supabase
    .from('roles')
    .select(ROLE_COLUMNS)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(toRole);
}

/** Every role with the number of people holding it (Member and Alumni split the roster). */
export async function listRolesWithCounts(supabase: SupabaseClient = getSupabase()): Promise<RoleWithCount[]> {
  const [roles, assignmentsRes, rosterRes, teamsRes] = await Promise.all([
    listRoles(supabase),
    supabase.from('role_assignments').select('role_id'),
    supabase.from('roster').select('grad_year, alumni_override'),
    supabase.from('teams').select('id, name'),
  ]);
  if (teamsRes.error) throw teamsRes.error;
  const teamNames = new Map((teamsRes.data ?? []).map((t) => [t.id as string, t.name as string]));
  if (assignmentsRes.error) throw assignmentsRes.error;
  if (rosterRes.error) throw rosterRes.error;

  const now = new Date();
  let alumniCount = 0;
  for (const r of rosterRes.data ?? []) {
    if (isAlumni(r.grad_year ?? null, (r.alumni_override as AlumniOverride | null) ?? null, now)) alumniCount++;
  }
  const memberCount = (rosterRes.data ?? []).length - alumniCount;

  const counts = new Map<string, number>();
  for (const a of assignmentsRes.data ?? []) counts.set(a.role_id, (counts.get(a.role_id) ?? 0) + 1);
  return roles.map((role) => ({
    ...role,
    team_name: role.team_id ? teamNames.get(role.team_id) ?? null : null,
    holders:
      role.id === MEMBER_ROLE_ID
        ? memberCount
        : role.id === ALUMNI_ROLE_ID
          ? alumniCount
          : counts.get(role.id) ?? 0,
  }));
}

/** Role ids assigned to each email (not counting the implicit Member role). */
export async function loadAssignments(
  emails?: string[],
  supabase: SupabaseClient = getSupabase()
): Promise<Map<string, string[]>> {
  let query = supabase.from('role_assignments').select('email, role_id');
  if (emails) {
    if (emails.length === 0) return new Map();
    query = query.in('email', emails);
  }
  const { data, error } = await query;
  if (error) throw error;
  const map = new Map<string, string[]>();
  for (const row of data ?? []) map.set(row.email, [...(map.get(row.email) ?? []), row.role_id]);
  return map;
}

/**
 * Everything about a person's access, computed from the database on every
 * request: Member if they're on the roster, plus their assigned roles, plus
 * Admin if their email is in ADMIN_EMAILS.
 */
export async function loadAccess(rawEmail: string): Promise<Access & { onRoster: boolean; userExists: boolean; alumni: boolean }> {
  const email = rawEmail.toLowerCase();
  const supabase = getSupabase();
  const [rosterRes, userRes, assignmentsRes, roles] = await Promise.all([
    supabase.from('roster').select('email, grad_year, alumni_override').eq('email', email).maybeSingle(),
    supabase.from('users').select('id').eq('email', email).maybeSingle(),
    supabase.from('role_assignments').select('role_id').eq('email', email),
    listRoles(supabase),
  ]);
  if (rosterRes.error) throw rosterRes.error;
  if (userRes.error) throw userRes.error;
  if (assignmentsRes.error) throw assignmentsRes.error;

  const onRoster = !!rosterRes.data;
  const alumni =
    onRoster &&
    isAlumni(rosterRes.data?.grad_year ?? null, (rosterRes.data?.alumni_override as AlumniOverride | null) ?? null);
  const held = heldRoleIds({
    onRoster,
    alumni,
    assigned: (assignmentsRes.data ?? []).map((a) => a.role_id),
    isAdminEmail: isAdminEmail(email),
  });

  return {
    ...accessFromRoles(roles.filter((r) => held.has(r.id))),
    onRoster,
    userExists: !!userRes.data,
    alumni,
  };
}

/** How many people hold the Admin role, not counting `exceptEmail`. */
export async function countOtherAdmins(exceptEmails: string[], supabase: SupabaseClient = getSupabase()) {
  let query = supabase
    .from('role_assignments')
    .select('email', { count: 'exact', head: true })
    .eq('role_id', ADMIN_ROLE_ID);
  if (exceptEmails.length) query = query.not('email', 'in', `(${exceptEmails.map((e) => `"${e}"`).join(',')})`);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}
