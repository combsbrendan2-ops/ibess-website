import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { listRoles } from '@/lib/access';
import { audit } from '@/lib/audit';
import { PREVIEW_COOKIE, previewAccess } from '@/lib/preview';
import { badRequest, forbidden, serverError, getRealUser } from '@/lib/session';

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
};

/** Start viewing the hub as a role. Only the real admin can; the previewed role never can. */
export async function POST(request: Request) {
  const user = await getRealUser();
  if (!user) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
  if (!user.isAdmin) return forbidden('Only admins can view the hub as another role.');
  try {
    const body = (await request.json().catch(() => ({}))) as { roleId?: unknown };
    const roleId = typeof body.roleId === 'string' ? body.roleId.trim() : '';
    const roles = await listRoles();
    const access = roleId ? previewAccess(roles, roleId) : null;
    if (!access) return badRequest('Pick a role to view the hub as.');

    const roleName = roles.find((r) => r.id === roleId)?.name ?? roleId;
    await audit(user.email, 'preview.start', 'role', roleId, { roleName });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(PREVIEW_COOKIE, roleId, cookieOptions);
    return response;
  } catch (error) {
    return serverError(error);
  }
}

/** Exit the preview. Doesn't depend on the previewed role, so it always works. */
export async function DELETE() {
  const user = await getRealUser();
  if (!user) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
  if (!user.isAdmin) return forbidden('Only admins can view the hub as another role.');
  try {
    const previewing = (await cookies()).get(PREVIEW_COOKIE)?.value;
    if (previewing) await audit(user.email, 'preview.end', 'role', previewing, {});
    const response = NextResponse.json({ ok: true });
    response.cookies.set(PREVIEW_COOKIE, '', { ...cookieOptions, maxAge: 0 });
    return response;
  } catch (error) {
    return serverError(error);
  }
}
