/**
 * "View the hub as a role": pure helpers, no cookies or database. The admin
 * Dev page sets a cookie holding one role id; session.ts reads it through
 * resolvePreview and swaps in the access returned here.
 */
import { ADMIN_ROLE_ID, MEMBER_ROLE_ID, accessFromRoles, type Access, type Role } from './roles';

export const PREVIEW_COOKIE = 'hub_preview';

export type Preview = { roleId: string; roleName: string; access: Access };

/**
 * Access for a person on the roster who holds one role: that role plus Member.
 * Null if the role doesn't exist or is Admin (Admin is never previewed).
 */
export function previewAccess(roles: Role[], roleId: string): Access | null {
  if (roleId === ADMIN_ROLE_ID) return null;
  if (!roles.some((r) => r.id === roleId)) return null;
  return accessFromRoles(roles.filter((r) => r.id === roleId || r.id === MEMBER_ROLE_ID));
}

/** The preview in effect, or null. Only real admins can preview, and only existing roles. */
export function resolvePreview(isAdmin: boolean, cookieValue: string | undefined, roles: Role[]): Preview | null {
  if (!isAdmin) return null;
  const roleId = cookieValue?.trim();
  if (!roleId) return null;
  const access = previewAccess(roles, roleId);
  if (!access) return null;
  const role = roles.find((r) => r.id === roleId)!;
  return { roleId, roleName: role.name, access };
}
