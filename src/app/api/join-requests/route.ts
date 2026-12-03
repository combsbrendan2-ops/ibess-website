import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, serverError } from '@/lib/session';
import { isUmichEmail, isValidEmail } from '@/lib/roster';
import { audit } from '@/lib/audit';

/** Stop accepting new requests if this many are already waiting (spam brake). */
const MAX_PENDING = 300;
const MAX_NAME = 80;

/**
 * Public: ask to be added to the cohort roster. No sign-in needed, because
 * people who aren't on the roster can't sign in. Approval only adds the email
 * to the roster, so only the owner of that Google account gets access.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));

  // Hidden field that people never fill in; bots often do.
  if (body.website) return NextResponse.json({ status: 'pending' });

  const firstName = String(body.firstName ?? '').trim();
  const lastName = String(body.lastName ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();

  if (!firstName || !lastName) return badRequest('Enter your first and last name.');
  if (firstName.length > MAX_NAME || lastName.length > MAX_NAME) return badRequest('That name is too long.');
  if (!isValidEmail(email)) return badRequest('Enter a valid email address.');
  if (!isUmichEmail(email)) return badRequest('Use your @umich.edu email address to apply.');

  try {
    const supabase = getSupabase();

    const [{ data: onRoster, error: rosterError }, { data: existing, error: existingError }] = await Promise.all([
      supabase.from('roster').select('email').eq('email', email).maybeSingle(),
      supabase.from('join_requests').select('status').eq('email', email).maybeSingle(),
    ]);
    if (rosterError) throw rosterError;
    if (existingError) throw existingError;

    if (onRoster) return NextResponse.json({ status: 'on_roster' });
    if (existing?.status === 'pending') return NextResponse.json({ status: 'pending' });

    const { count, error: countError } = await supabase
      .from('join_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');
    if (countError) throw countError;
    if ((count ?? 0) >= MAX_PENDING) {
      return NextResponse.json(
        { error: 'Applications are paused right now. Contact the executive board.' },
        { status: 503 }
      );
    }

    // A denied (or approved, then removed) email can apply again: it goes back to pending.
    const { error } = await supabase.from('join_requests').upsert(
      {
        email,
        first_name: firstName,
        last_name: lastName,
        status: 'pending',
        reviewed_by: null,
        reviewed_at: null,
        created_at: new Date().toISOString(),
      },
      { onConflict: 'email' }
    );
    if (error) throw error;

    await audit(email, 'join_request.submitted', 'join_request', email);
    return NextResponse.json({ status: 'pending' }, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
