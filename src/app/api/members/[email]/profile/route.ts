import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { loadProfile, saveMemberStatus, saveProfile } from '@/lib/members-db';
import { cleanProfile, isStatusOnlyBody } from '@/lib/profile';
import { audit } from '@/lib/audit';
import type { AlumniOverride } from '@/lib/alumni';

/**
 * Edit anyone's profile. Besides the profile fields this accepts `grad_year`,
 * `hidden` and `alumni_override`, which members can't change themselves.
 * A body with only those three fields updates just them. A body with any
 * profile field is a full replace of the profile (missing fields reset).
 */
export async function PUT(request: Request, { params }: { params: Promise<{ email: string }> }) {
  const guard = await requireUser('roster.edit');
  if (guard.response) return guard.response;
  const { user } = guard;

  let email: string;
  try {
    email = decodeURIComponent((await params).email).trim().toLowerCase();
  } catch {
    return badRequest('That email link isn’t valid.');
  }
  if (!email) return badRequest('Choose someone to edit.');

  const raw = await request.json().catch(() => null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return badRequest('Send the profile as an object.');
  const { hidden, alumni_override, ...rest } = raw as Record<string, unknown>;

  const extra: { grad_year?: number | null; hidden?: boolean; alumni_override?: AlumniOverride | null } = {};
  if (hidden !== undefined) {
    if (typeof hidden !== 'boolean') return badRequest('Hidden must be true or false.');
    extra.hidden = hidden;
  }
  if (alumni_override !== undefined) {
    if (alumni_override !== null && alumni_override !== 'alumni' && alumni_override !== 'member') {
      return badRequest('Choose alumni, member or automatic for the alumni setting.');
    }
    extra.alumni_override = alumni_override;
  }

  try {
    const supabase = getSupabase();
    const { data: row, error } = await supabase.from('roster').select('email, grad_year').eq('email', email).maybeSingle();
    if (error) throw error;
    if (!row) return NextResponse.json({ error: 'That person isn’t on the roster.' }, { status: 404 });

    // The board form always sends the class year. An unchanged year is kept even if it's
    // outside the window new years must fall in (e.g. long-graduated alumni).
    if ('grad_year' in rest && rest.grad_year !== null && rest.grad_year === row.grad_year) delete rest.grad_year;

    const clean = cleanProfile(rest);
    if ('error' in clean) return badRequest(clean.error);
    if ('grad_year' in clean) extra.grad_year = clean.grad_year;

    if (isStatusOnlyBody(rest)) await saveMemberStatus(email, extra);
    else await saveProfile(email, clean.profile, extra);
    await audit(user.email, 'member.profile_update', 'member', email, {
      changed: [...Object.keys(rest), ...(hidden !== undefined ? ['hidden'] : []), ...(alumni_override !== undefined ? ['alumni_override'] : [])],
    });

    const person = await loadProfile(email);
    return NextResponse.json({ person });
  } catch (error) {
    return serverError(error);
  }
}
