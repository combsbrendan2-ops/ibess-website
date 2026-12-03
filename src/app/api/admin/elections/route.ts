import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { loadElections } from '@/lib/elections';
import { can } from '@/lib/roles';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';

/** Every election, including drafts, with all candidacies and live counts. */
export async function GET() {
  const guard = await requireUser('elections.manage');
  if (guard.response) return guard.response;

  try {
    const elections = await loadElections({
      viewerEmail: guard.user.email,
      admin: true,
      liveResults: can(guard.user.permissions, 'elections.results'),
    });
    return NextResponse.json({ elections });
  } catch (error) {
    return serverError(error);
  }
}

/** Create a draft election with its positions. */
export async function POST(request: Request) {
  const guard = await requireUser('elections.manage');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const title = String(body.title ?? '').trim();
  const description = String(body.description ?? '').trim();
  const positions = (Array.isArray(body.positions) ? body.positions : [])
    .map((p: { title?: unknown; description?: unknown }) => ({
      title: String(p?.title ?? '').trim(),
      description: String(p?.description ?? '').trim(),
    }))
    .filter((p: { title: string }) => p.title);

  if (!title) return badRequest('Give the election a title.');
  if (positions.length === 0) return badRequest('Add at least one position.');
  if (positions.length > 30) return badRequest('An election can have at most 30 positions.');

  try {
    const supabase = getSupabase();
    const { data: election, error } = await supabase
      .from('elections')
      .insert({ title, description, created_by: user.email })
      .select('id')
      .single();
    if (error) throw error;

    const { error: positionError } = await supabase.from('election_positions').insert(
      positions.map((p: { title: string; description: string }, index: number) => ({
        ...p,
        election_id: election.id,
        sort_order: index,
      }))
    );
    if (positionError) {
      await supabase.from('elections').delete().eq('id', election.id);
      throw positionError;
    }

    await audit(user.email, 'election.created', 'election', election.id, { title, positions: positions.length });
    const [created] = await loadElections({
      viewerEmail: user.email,
      admin: true,
      liveResults: can(user.permissions, 'elections.results'),
      electionId: election.id,
    });
    return NextResponse.json({ election: created }, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
