import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { loadElections } from '@/lib/elections';
import { can } from '@/lib/roles';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import type { ElectionStatus } from '@/lib/types';

const STATUSES: ElectionStatus[] = ['draft', 'applications_open', 'voting_open', 'closed'];

/** Move an election between phases. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('elections.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const status = body.status as ElectionStatus;
  if (!STATUSES.includes(status)) return badRequest('Choose a valid phase.');

  try {
    const supabase = getSupabase();
    const { data: current, error: findError } = await supabase
      .from('elections')
      .select('status')
      .eq('id', id)
      .maybeSingle();
    if (findError) throw findError;
    if (!current) return NextResponse.json({ error: 'That election no longer exists.' }, { status: 404 });

    const { error } = await supabase
      .from('elections')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;

    await audit(user.email, 'election.status_changed', 'election', id, { from: current.status, to: status });
    const [election] = await loadElections({
      viewerEmail: user.email,
      admin: true,
      liveResults: can(user.permissions, 'elections.results'),
      electionId: id,
    });
    return NextResponse.json({ election });
  } catch (error) {
    return serverError(error);
  }
}

/** Delete a draft election. Published elections are kept for the record. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('elections.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  try {
    const supabase = getSupabase();
    const { data: current, error: findError } = await supabase
      .from('elections')
      .select('status, title')
      .eq('id', id)
      .maybeSingle();
    if (findError) throw findError;
    if (!current) return NextResponse.json({ ok: true });
    if (current.status !== 'draft') {
      return NextResponse.json({ error: 'Only draft elections can be deleted.' }, { status: 409 });
    }

    const { error } = await supabase.from('elections').delete().eq('id', id);
    if (error) throw error;
    await audit(user.email, 'election.deleted', 'election', id, { title: current.title });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error);
  }
}
