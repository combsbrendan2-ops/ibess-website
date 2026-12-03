import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { isAdminEmail } from './admin';
import {
  ADMIN_ROLE_ID,
  MEMBER_ROLE_ID,
  accessFromRoles,
  normalizePermissions,
  type Access,
  type Role,
  type RoleWithCount,
} from './roles';

const ROLE_COLUMNS = 'id, name, description, permissions, is_system, sort_order';

function toRole(row: Record<string, unknown>): Role {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    permissions: normalizePermissions(row.permissions),
    is_system: !!row.is_system,
    sort_order: Number(row.sort_order ?? 100),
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

/** Every role with the number of people holding it (Member counts the roster). */
export async function listRolesWithCounts(supabase: SupabaseClient = getSupabase()): Promise<RoleWithCount[]> {
  const [roles, assignmentsRes, rosterRes] = await Promise.all([
    listRoles(supabase),
    supabase.from('role_assignments').select('role_id'),
    supabase.from('roster').select('email', { count: 'exact', head: true }),
  ]);
  if (assignmentsRes.error) throw assignmentsRes.error;
  if (rosterRes.error) throw rosterRes.error;

  const counts = new Map<string, number>();
  for (const a of assignmentsRes.data ?? []) counts.set(a.role_id, (counts.get(a.role_id) ?? 0) + 1);
  return roles.map((role) => ({
    ...role,
    holders: role.id === MEMBER_ROLE_ID ? rosterRes.count ?? 0 : counts.get(role.id) ?? 0,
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
export async function loadAccess(rawEmail: string): Promise<Access & { onRoster: boolean; userExists: boolean }> {
  const email = rawEmail.toLowerCase();
  const supabase = getSupabase();
  const [rosterRes, userRes, assignmentsRes, roles] = await Promise.all([
    supabase.from('roster').select('email').eq('email', email).maybeSingle(),
    supabase.from('users').select('id').eq('email', email).maybeSingle(),
    supabase.from('role_assignments').select('role_id').eq('email', email),
    listRoles(supabase),
  ]);
  if (rosterRes.error) throw rosterRes.error;
  if (userRes.error) throw userRes.error;
  if (assignmentsRes.error) throw assignmentsRes.error;

  const onRoster = !!rosterRes.data;
  const held = new Set((assignmentsRes.data ?? []).map((a) => a.role_id));
  if (onRoster) held.add(MEMBER_ROLE_ID);
  if (isAdminEmail(email)) held.add(ADMIN_ROLE_ID);

  return {
    ...accessFromRoles(roles.filter((r) => held.has(r.id))),
    onRoster,
    userExists: !!userRes.data,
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
