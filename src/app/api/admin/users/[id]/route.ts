import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { storableRoles, wouldRemoveLastAdmin } from '@/lib/roles';

/** Replace a user's stored roles (EXEC/ADMIN). Refuses to remove the last admin. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('permissions.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const roles = storableRoles(body.roles);

  try {
    const supabase = getSupabase();
    const { data: target, error: findError } = await supabase
      .from('users')
      .select('id, email, roles')
      .eq('id', id)
      .maybeSingle();
    if (findError) throw findError;
    if (!target) return NextResponse.json({ error: 'That person no longer exists.' }, { status: 404 });

    if (await wouldRemoveLastAdmin(target.email, roles, supabase)) {
      return NextResponse.json(
        { error: 'This is the only admin. Make someone else an admin first.' },
        { status: 409 }
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from('users')
      .update({ roles, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id, email, name, image, roles, created_at')
      .single();
    if (updateError) throw updateError;

    const { data: rosterRow, error: rosterError } = await supabase
      .from('roster')
      .select('email')
      .eq('email', updated.email)
      .maybeSingle();
    if (rosterError) throw rosterError;

    await audit(user.email, 'user.roles_changed', 'user', id, {
      email: target.email,
      from: target.roles,
      to: roles,
    });

    return NextResponse.json({ user: { ...updated, roles: storableRoles(updated.roles), onRoster: !!rosterRow } });
  } catch (error) {
    return serverError(error);
  }
}
