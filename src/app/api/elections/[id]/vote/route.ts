import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';

/** Cast or change your vote for one position while voting is open. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('elections.participate');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id: electionId } = await params;

  const body = await request.json().catch(() => ({}));
  const positionId = String(body.positionId ?? '');
  const candidateId = String(body.candidateId ?? '');
  if (!positionId || !candidateId) return badRequest('Choose a candidate.');

  try {
    const supabase = getSupabase();
    const [{ data: election, error: e1 }, { data: candidate, error: e2 }] = await Promise.all([
      supabase.from('elections').select('status').eq('id', electionId).maybeSingle(),
      supabase
        .from('exec_applications')
        .select('id, election_id, position_id, status')
        .eq('id', candidateId)
        .maybeSingle(),
    ]);
    if (e1) throw e1;
    if (e2) throw e2;

    if (!election) return NextResponse.json({ error: 'That election no longer exists.' }, { status: 404 });
    if (election.status !== 'voting_open') {
      return NextResponse.json({ error: 'Voting is not open for this election.' }, { status: 409 });
    }
    if (
      !candidate ||
      candidate.status !== 'approved' ||
      candidate.election_id !== electionId ||
      candidate.position_id !== positionId
    ) {
      return badRequest('That candidate is not on the ballot for this position.');
    }

    const { error } = await supabase.from('votes').upsert(
      {
        election_id: electionId,
        position_id: positionId,
        candidate_id: candidateId,
        voter_email: user.email,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'position_id,voter_email' }
    );
    if (error) throw error;
    return NextResponse.json({ ok: true, candidateId });
  } catch (error) {
    return serverError(error);
  }
}
