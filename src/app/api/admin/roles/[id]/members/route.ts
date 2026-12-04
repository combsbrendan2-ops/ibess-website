import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { requireUser, serverError } from '@/lib/session';
import { isRosterRole } from '@/lib/roles';
import type { Person } from '@/lib/people-search';

/** The people holding a role (assigned by hand). Member and Alumni come from the roster, so they have no list. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser(['roster.view', 'roles.assign', 'roles.manage']);
  if (guard.response) return guard.response;
  const { id } = await params;
  if (isRosterRole(id)) return NextResponse.json({ people: [], fromRoster: true });

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase.from('role_assignments').select('email').eq('role_id', id);
    if (error) throw error;
    const emails = (data ?? []).map((r) => r.email as string);
    const { data: roster, error: rosterError } = emails.length
      ? await supabase.from('roster').select('email, name').in('email', emails)
      : { data: [], error: null };
    if (rosterError) throw rosterError;
    const names = new Map((roster ?? []).map((r) => [r.email as string, (r.name as string) || '']));
    const people: Person[] = emails
      .map((email) => ({ email, name: names.get(email) ?? '' }))
      .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
    return NextResponse.json({ people, fromRoster: false });
  } catch (error) {
    return serverError(error);
  }
}
