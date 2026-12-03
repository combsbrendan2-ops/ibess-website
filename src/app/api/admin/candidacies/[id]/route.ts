import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import type { CandidacyStatus } from '@/lib/types';

const STATUSES: CandidacyStatus[] = ['pending', 'approved', 'rejected'];

/** Approve or reject a candidacy for the ballot. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('elections.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const status = body.status as CandidacyStatus;
  if (!STATUSES.includes(status)) return badRequest('Choose approve or reject.');

  try {
    const supabase = getSupabase();
    const { data: candidacy, error: findError } = await supabase
      .from('exec_applications')
      .select('id, applicant_email, status, election_id')
      .eq('id', id)
      .maybeSingle();
    if (findError) throw findError;
    if (!candidacy) return NextResponse.json({ error: 'That candidacy no longer exists.' }, { status: 404 });
    if (candidacy.status === 'withdrawn') {
      return NextResponse.json({ error: 'The candidate withdrew, so this cannot be changed.' }, { status: 409 });
    }

    const { error } = await supabase
      .from('exec_applications')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;

    // A rejected candidate's existing votes no longer count
    if (status !== 'approved') {
      const { error: voteError } = await supabase.from('votes').delete().eq('candidate_id', id);
      if (voteError) throw voteError;
    }

    await audit(user.email, 'candidacy.status_changed', 'exec_application', id, {
      candidate: candidacy.applicant_email,
      from: candidacy.status,
      to: status,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error);
  }
}
