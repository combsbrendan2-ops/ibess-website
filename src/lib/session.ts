import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from './auth';
import { listRoles } from './access';
import { PREVIEW_COOKIE, resolvePreview } from './preview';
import { ADMIN_ROLE_ID, can, canAny, type Permission } from './roles';

export type CurrentUser = {
  email: string;
  name: string;
  image: string | null;
  roleIds: string[];
  roleNames: string[];
  permissions: Permission[];
  /** True for the real signed-in person, even while previewing another role. */
  isAdmin: boolean;
  /** Set while an admin views the hub as another role. */
  preview: { roleId: string; roleName: string } | null;
};

/** The signed-in person with no preview applied. */
export async function getRealUser(): Promise<CurrentUser | null> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return null;
  const roleIds = session.user.roleIds ?? [];
  return {
    email: email.toLowerCase(),
    name: session.user.name ?? '',
    image: session.user.image ?? null,
    roleIds,
    roleNames: session.user.roleNames ?? [],
    permissions: session.user.permissions ?? [],
    isAdmin: roleIds.includes(ADMIN_ROLE_ID),
    preview: null,
  };
}

/**
 * The signed-in user for server components and route handlers, or null.
 * While an admin is previewing a role, roles and permissions are that role's.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const real = await getRealUser();
  if (!real) return null;
  const cookieValue = (await cookies()).get(PREVIEW_COOKIE)?.value;
  if (!real.isAdmin || !cookieValue) return real;

  // A stale cookie (role deleted) is ignored here; the next start or exit overwrites it.
  const preview = resolvePreview(real.isAdmin, cookieValue, await listRoles());
  if (!preview) return real;
  return {
    ...real,
    roleIds: preview.access.roleIds,
    roleNames: preview.access.roleNames,
    permissions: preview.access.permissions,
    preview: { roleId: preview.roleId, roleName: preview.roleName },
  };
}

type Guard = { user: CurrentUser; response?: undefined } | { user?: undefined; response: NextResponse };

/**
 * For route handlers: returns the user, or a 401/403 response to send back.
 * Pass one permission, or a list where any one is enough.
 */
export async function requireUser(permission?: Permission | Permission[]): Promise<Guard> {
  const user = await getCurrentUser();
  if (!user) {
    return { response: NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 }) };
  }
  const allowed = !permission
    ? true
    : Array.isArray(permission)
      ? canAny(user.permissions, permission)
      : can(user.permissions, permission);
  if (!allowed) {
    return {
      response: NextResponse.json({ error: 'Your role does not allow this action.' }, { status: 403 }),
    };
  }
  return { user };
}

export function forbidden(message: string) {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

export function serverError(error: unknown) {
  console.error(error);
  return NextResponse.json({ error: 'Something went wrong on the server. Try again.' }, { status: 500 });
}
