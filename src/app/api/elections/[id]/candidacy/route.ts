import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';

async function getOpenPosition(electionId: string, positionId: string) {
  const supabase = getSupabase();
  const [{ data: election, error: e1 }, { data: position, error: e2 }] = await Promise.all([
    supabase.from('elections').select('id, status').eq('id', electionId).maybeSingle(),
    supabase.from('election_positions').select('id, election_id').eq('id', positionId).maybeSingle(),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (!election || !position || position.election_id !== electionId) return { error: 'That position no longer exists.' };
  if (election.status !== 'applications_open') return { error: 'This election is not taking candidates right now.' };
  return { ok: true as const };
}

/** Run for a position (or update your statement while still awaiting approval). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('elections.participate');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id: electionId } = await params;

  const body = await request.json().catch(() => ({}));
  const positionId = String(body.positionId ?? '');
  const statement = String(body.statement ?? '').trim();
  if (!positionId) return badRequest('Choose a position.');
  if (statement.length < 50) return badRequest('Write a statement of at least 50 characters.');
  if (statement.length > 3000) return badRequest('Keep your statement under 3,000 characters.');

  try {
    const check = await getOpenPosition(electionId, positionId);
    if ('error' in check) return NextResponse.json({ error: check.error }, { status: 409 });

    const supabase = getSupabase();
    const { data: existing, error: findError } = await supabase
      .from('exec_applications')
      .select('id, status')
      .eq('position_id', positionId)
      .eq('applicant_email', user.email)
      .maybeSingle();
    if (findError) throw findError;

    if (existing && (existing.status === 'approved' || existing.status === 'rejected')) {
      return NextResponse.json(
        { error: 'Your candidacy has already been reviewed, so the statement is locked.' },
        { status: 409 }
      );
    }

    const fields = {
      statement,
      applicant_name: user.name || user.email,
      status: 'pending',
      updated_at: new Date().toISOString(),
    };
    const query = existing
      ? supabase.from('exec_applications').update(fields).eq('id', existing.id)
      : supabase.from('exec_applications').insert({
          ...fields,
          election_id: electionId,
          position_id: positionId,
          applicant_email: user.email,
        });
    const { data, error } = await query.select('*').single();
    if (error) throw error;
    return NextResponse.json({ candidacy: data });
  } catch (error) {
    return serverError(error);
  }
}

/** Withdraw from a position while the election is still taking candidates. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('elections.participate');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id: electionId } = await params;
  const positionId = new URL(request.url).searchParams.get('positionId') ?? '';

  try {
    const check = await getOpenPosition(electionId, positionId);
    if ('error' in check) return NextResponse.json({ error: check.error }, { status: 409 });

    const { error } = await getSupabase()
      .from('exec_applications')
      .update({ status: 'withdrawn', updated_at: new Date().toISOString() })
      .eq('position_id', positionId)
      .eq('applicant_email', user.email);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error);
  }
}
