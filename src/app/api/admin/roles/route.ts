import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { listRolesWithCounts } from '@/lib/access';
import { ADMIN_ROLE_ID, normalizePermissions } from '@/lib/roles';
import { cleanRoleText, escalationError, isUniqueViolation, missingPermissions } from '@/lib/role-admin';

/** Every role with its permissions and how many people hold it. */
export async function GET() {
  const guard = await requireUser(['roster.view', 'roles.assign', 'roles.manage']);
  if (guard.response) return guard.response;
  try {
    return NextResponse.json({ roles: await listRolesWithCounts() });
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
  const permissions = normalizePermissions(body.permissions);

  const missing = missingPermissions(user.permissions, permissions);
  if (missing.length) return escalationError(missing);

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
        name: text.name,
        description: text.description ?? '',
        permissions,
        sort_order: Math.min((last?.sort_order ?? 0) + 10, 999),
      })
      .select('id')
      .single();
    if (error) {
      if (isUniqueViolation(error)) {
        return NextResponse.json({ error: `There’s already a role called “${text.name}”.` }, { status: 409 });
      }
      throw error;
    }

    await audit(user.email, 'role.created', 'role', created.id, { name: text.name, permissions });
    return NextResponse.json({ roles: await listRolesWithCounts(supabase), id: created.id });
  } catch (error) {
    return serverError(error);
  }
}
