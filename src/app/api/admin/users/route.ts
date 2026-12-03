import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { requireUser, serverError } from '@/lib/session';
import { storableRoles } from '@/lib/roles';

/** Everyone who has signed in, with stored roles and roster status. Admins only. */
export async function GET() {
  const guard = await requireUser('permissions.manage');
  if (guard.response) return guard.response;

  try {
    const supabase = getSupabase();
    const [usersRes, rosterRes] = await Promise.all([
      supabase.from('users').select('id, email, name, image, roles, created_at').order('name', { ascending: true }),
      supabase.from('roster').select('email'),
    ]);
    if (usersRes.error) throw usersRes.error;
    if (rosterRes.error) throw rosterRes.error;

    const roster = new Set((rosterRes.data ?? []).map((r) => r.email));
    const users = (usersRes.data ?? []).map((u) => ({
      ...u,
      roles: storableRoles(u.roles),
      onRoster: roster.has(u.email),
    }));
    return NextResponse.json({ users });
  } catch (error) {
    return serverError(error);
  }
}
