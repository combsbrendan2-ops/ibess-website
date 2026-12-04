import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { requireUser, serverError } from '@/lib/session';
import { escapeSearch, type Person } from '@/lib/people-search';

const LIMIT = 8;

/**
 * Roster people matching ?q= by name or email, for the "type a name" pickers.
 * For anyone who can assign roles, manage teams or run polls.
 */
export async function GET(request: Request) {
  const guard = await requireUser(['roles.assign', 'teams.manage', 'scheduling.manage']);
  if (guard.response) return guard.response;

  const q = escapeSearch(new URL(request.url).searchParams.get('q') ?? '');
  if (q.length === 0) return NextResponse.json({ people: [] });

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('roster')
      .select('email, name')
      .or(`name.ilike.%${q}%,email.ilike.%${q}%`)
      .order('name', { ascending: true })
      .limit(LIMIT);
    if (error) throw error;

    // Roster names can be blank; fall back to the name from Google sign-in
    const blank = (data ?? []).filter((r) => !r.name).map((r) => r.email as string);
    const { data: users } = blank.length
      ? await supabase.from('users').select('email, name').in('email', blank)
      : { data: [] };
    const signedIn = new Map((users ?? []).map((u) => [u.email as string, (u.name as string) || '']));

    const people: Person[] = (data ?? []).map((r) => ({
      email: r.email as string,
      name: (r.name as string) || signedIn.get(r.email as string) || '',
    }));
    return NextResponse.json({ people });
  } catch (error) {
    return serverError(error);
  }
}
