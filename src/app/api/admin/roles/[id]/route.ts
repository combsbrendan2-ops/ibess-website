import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, forbidden, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { listRoles, listRolesWithCounts } from '@/lib/access';
import { ADMIN_ROLE_ID, holdsAll, normalizePermissions, rolePermissions } from '@/lib/roles';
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
    if (text.name !== undefined) update.name = text.name;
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
    const { error } = await supabase.from('roles').update(update).eq('id', id);
    if (error) {
      if (isUniqueViolation(error)) {
        return NextResponse.json({ error: `There’s already a role called “${text.name}”.` }, { status: 409 });
      }
      throw error;
    }

    await audit(user.email, 'role.updated', 'role', id, {
      name: text.name ?? role.name,
      ...(changed.length ? { from: role.permissions, to: update.permissions, changed } : {}),
    });
    return NextResponse.json({ roles: await listRolesWithCounts(supabase) });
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
    if (!holdsAll(user.permissions, rolePermissions(role))) {
      return forbidden('You can only delete roles whose permissions you have yourself.');
    }

    const supabase = getSupabase();
    const { error } = await supabase.from('roles').delete().eq('id', id);
    if (error) throw error;

    await audit(user.email, 'role.deleted', 'role', id, { name: role.name, permissions: role.permissions });
    return NextResponse.json({ roles: await listRolesWithCounts(supabase) });
  } catch (error) {
    return serverError(error);
  }
}
