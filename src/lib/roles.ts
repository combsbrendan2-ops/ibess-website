import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserRole } from '@/types/next-auth';

/**
 * USER   - signed in, but not on the cohort roster (no hub access)
 * MEMBER - on the cohort roster. Never stored: derived from the roster table.
 * EXEC   - executive board (stored on the user)
 * ADMIN  - full access (stored on the user)
 */
export const USER_ROLES: UserRole[] = ['USER', 'MEMBER', 'EXEC', 'ADMIN'];

/** Roles an admin can grant by hand. MEMBER comes from the roster instead. */
export const ASSIGNABLE_ROLES: UserRole[] = ['EXEC', 'ADMIN'];

export const ROLE_INFO: Record<UserRole, { label: string; description: string }> = {
  USER: {
    label: 'Not on roster',
    description: 'Signed in, but not on the cohort roster. Can’t open the hub.',
  },
  MEMBER: {
    label: 'Cohort member',
    description: 'On the cohort roster. Full member access.',
  },
  EXEC: {
    label: 'Executive board',
    description: 'Board member. Can also manage the cohort roster.',
  },
  ADMIN: {
    label: 'Admin',
    description: 'Full access, including permissions and elections.',
  },
};

export type Permission =
  | 'hub.access'
  | 'elections.participate'
  | 'roster.manage'
  | 'elections.manage'
  | 'permissions.manage';

export const PERMISSIONS: Record<Permission, { label: string; description: string; roles: UserRole[] }> = {
  'hub.access': {
    label: 'Open the member hub',
    description: 'Sign in and see everything members can see.',
    roles: ['MEMBER', 'EXEC', 'ADMIN'],
  },
  'elections.participate': {
    label: 'Run and vote in elections',
    description: 'Apply for a board position and cast a ballot.',
    roles: ['MEMBER', 'EXEC', 'ADMIN'],
  },
  'roster.manage': {
    label: 'Manage the cohort roster',
    description: 'Add or remove the emails that can sign in.',
    roles: ['EXEC', 'ADMIN'],
  },
  'elections.manage': {
    label: 'Run elections',
    description: 'Create elections, approve candidates, open and close voting.',
    roles: ['ADMIN'],
  },
  'permissions.manage': {
    label: 'Manage permissions',
    description: 'Make people executive board members or admins.',
    roles: ['ADMIN'],
  },
};

export function can(roles: readonly string[] | null | undefined, permission: Permission): boolean {
  if (!roles) return false;
  return PERMISSIONS[permission].roles.some((role) => roles.includes(role));
}

export function isAdmin(roles: readonly string[] | null | undefined): boolean {
  return !!roles?.includes('ADMIN');
}

export function isMember(roles: readonly string[] | null | undefined): boolean {
  return can(roles, 'elections.participate');
}

/** Keep only known roles, always include USER, and drop duplicates. */
export function validateRoles(roles: unknown): UserRole[] {
  const list = Array.isArray(roles) ? roles : [];
  return USER_ROLES.filter((role) => role === 'USER' || list.includes(role));
}

/** Roles that may be saved on a user row (MEMBER is never stored). */
export function storableRoles(roles: unknown): UserRole[] {
  return validateRoles(roles).filter((role) => role !== 'MEMBER');
}

/** True if saving `newRoles` for `userEmail` would leave nobody with ADMIN. */
export async function wouldRemoveLastAdmin(
  userEmail: string,
  newRoles: UserRole[],
  supabase: SupabaseClient
): Promise<boolean> {
  if (newRoles.includes('ADMIN')) return false;

  const { count, error } = await supabase
    .from('users')
    .select('id', { count: 'exact', head: true })
    .neq('email', userEmail)
    .contains('roles', ['ADMIN']);
  if (error) throw error;

  return (count ?? 0) === 0;
}
