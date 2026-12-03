import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { parseRosterText } from '@/lib/roster';
import { audit } from '@/lib/audit';
import type { RosterEntry } from '@/lib/types';

const MAX_ENTRIES = 500;

async function listRoster(): Promise<RosterEntry[]> {
  const supabase = getSupabase();
  const { data: roster, error } = await supabase
    .from('roster')
    .select('email, name, added_by, created_at')
    .order('name', { ascending: true });
  if (error) throw error;

  const emails = (roster ?? []).map((r) => r.email);
  const signedIn = new Set<string>();
  if (emails.length) {
    const { data: users, error: usersError } = await supabase.from('users').select('email').in('email', emails);
    if (usersError) throw usersError;
    for (const u of users ?? []) signedIn.add(u.email);
  }

  return (roster ?? []).map((r) => ({ ...r, signedIn: signedIn.has(r.email) }));
}

/** The cohort roster, with whether each person has signed in yet. */
export async function GET() {
  const guard = await requireUser('roster.manage');
  if (guard.response) return guard.response;
  try {
    return NextResponse.json({ roster: await listRoster() });
  } catch (error) {
    return serverError(error);
  }
}

/** Add people from pasted text (one per line). Existing emails get their name updated. */
export async function POST(request: Request) {
  const guard = await requireUser('roster.manage');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const { entries, skipped } = parseRosterText(String(body.text ?? ''));
  if (entries.length === 0) {
    return badRequest(
      skipped.length
        ? `None of those lines had a valid email. First one skipped: “${skipped[0]}”.`
        : 'Paste at least one email.'
    );
  }
  if (entries.length > MAX_ENTRIES) return badRequest(`Add at most ${MAX_ENTRIES} people at a time.`);

  try {
    const supabase = getSupabase();
    const { data: existing, error: findError } = await supabase
      .from('roster')
      .select('email, name')
      .in('email', entries.map((e) => e.email));
    if (findError) throw findError;
    const existingNames = new Map((existing ?? []).map((e) => [e.email, e.name]));

    // Keep a stored name when the pasted line didn't include one
    const rows = entries.map((e) => ({
      email: e.email,
      name: e.name || existingNames.get(e.email) || '',
      added_by: user.email,
    }));
    const { error } = await supabase.from('roster').upsert(rows, { onConflict: 'email' });
    if (error) throw error;

    const added = entries.filter((e) => !existingNames.has(e.email)).length;
    await audit(user.email, 'roster.added', 'roster', 'bulk', {
      added,
      updated: entries.length - added,
      emails: entries.map((e) => e.email),
    });

    return NextResponse.json({ roster: await listRoster(), added, updated: entries.length - added, skipped });
  } catch (error) {
    return serverError(error);
  }
}

/** Remove one person. They lose access on their next page load. */
export async function DELETE(request: Request) {
  const guard = await requireUser('roster.manage');
  if (guard.response) return guard.response;
  const { user } = guard;

  const email = (new URL(request.url).searchParams.get('email') ?? '').toLowerCase();
  if (!email) return badRequest('Choose someone to remove.');

  try {
    const { error } = await getSupabase().from('roster').delete().eq('email', email);
    if (error) throw error;
    await audit(user.email, 'roster.removed', 'roster', email);
    return NextResponse.json({ roster: await listRoster() });
  } catch (error) {
    return serverError(error);
  }
}
