import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, forbidden, requireUser, serverError } from '@/lib/session';
import { loadProfile, loadSettings, saveProfile } from '@/lib/members-db';
import { cleanProfile } from '@/lib/profile';

const NOT_ON_ROSTER = 'Your email isn’t on the roster yet. Ask a board member to add it.';

async function respond(email: string) {
  const [person, settings] = await Promise.all([loadProfile(email), loadSettings()]);
  if (!person) return NextResponse.json({ error: NOT_ON_ROSTER }, { status: 404 });
  return NextResponse.json({ person, settings, gradYearLocked: person.grad_year !== null });
}

/** The signed-in member's own profile and the onboarding settings. */
export async function GET() {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  try {
    return await respond(guard.user.email);
  } catch (error) {
    return serverError(error);
  }
}

/** Save the signed-in member's own profile. Class year can be set once, while it is empty. */
export async function PUT(request: Request) {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  const { email } = guard.user;

  const body = await request.json().catch(() => null);
  const clean = cleanProfile(body);
  if ('error' in clean) return badRequest(clean.error);

  try {
    const { data: row, error } = await getSupabase().from('roster').select('grad_year').eq('email', email).maybeSingle();
    if (error) throw error;
    if (!row) return NextResponse.json({ error: NOT_ON_ROSTER }, { status: 404 });
    const changesYear = 'grad_year' in clean && clean.grad_year !== row.grad_year;
    if (changesYear && row.grad_year !== null) {
      return forbidden('Your class year is set. Ask a board member to change it.');
    }

    await saveProfile(email, clean.profile, changesYear ? { grad_year: clean.grad_year } : {});
    return await respond(email);
  } catch (error) {
    return serverError(error);
  }
}
