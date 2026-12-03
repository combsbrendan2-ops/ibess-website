import { getSupabase } from './supabase';
import type { Candidate, Election, ElectionStatus, Position } from './types';

type Options = {
  viewerEmail: string;
  /** Admin view: include drafts and every candidacy status */
  admin?: boolean;
  /** Show vote counts before an election closes ("See live results" permission) */
  liveResults?: boolean;
  electionId?: string;
};

/**
 * Load elections with positions and candidates, shaped for one viewer.
 * Members see approved candidates, their own candidacies and votes, and
 * results only once an election is closed. Individual ballots are never returned.
 */
export async function loadElections({
  viewerEmail,
  admin = false,
  liveResults = false,
  electionId,
}: Options): Promise<Election[]> {
  const supabase = getSupabase();

  let electionQuery = supabase
    .from('elections')
    .select('id, title, description, status, created_at')
    .order('created_at', { ascending: false });
  if (!admin) electionQuery = electionQuery.neq('status', 'draft');
  if (electionId) electionQuery = electionQuery.eq('id', electionId);

  const { data: elections, error: electionError } = await electionQuery;
  if (electionError) throw electionError;
  if (!elections?.length) return [];

  const ids = elections.map((e) => e.id);
  const [positionsRes, candidatesRes, votesRes] = await Promise.all([
    supabase
      .from('election_positions')
      .select('id, election_id, title, description, sort_order')
      .in('election_id', ids)
      .order('sort_order', { ascending: true }),
    supabase
      .from('exec_applications')
      .select('id, election_id, position_id, applicant_email, applicant_name, statement, status, created_at')
      .in('election_id', ids)
      .order('created_at', { ascending: true }),
    supabase.from('votes').select('election_id, position_id, candidate_id, voter_email').in('election_id', ids),
  ]);
  if (positionsRes.error) throw positionsRes.error;
  if (candidatesRes.error) throw candidatesRes.error;
  if (votesRes.error) throw votesRes.error;

  const votes = votesRes.data ?? [];
  const voteCounts = new Map<string, number>();
  for (const vote of votes) {
    voteCounts.set(vote.candidate_id, (voteCounts.get(vote.candidate_id) ?? 0) + 1);
  }

  return elections.map((election) => {
    const status = election.status as ElectionStatus;
    const showResults = liveResults || status === 'closed';

    const positions: Position[] = (positionsRes.data ?? [])
      .filter((p) => p.election_id === election.id)
      .map((position) => {
        const all = (candidatesRes.data ?? []).filter((c) => c.position_id === position.id);
        const visible = admin ? all : all.filter((c) => c.status === 'approved');

        const candidates: Candidate[] = visible.map((c) => ({
          id: c.id,
          position_id: c.position_id,
          applicant_email: c.applicant_email,
          applicant_name: c.applicant_name,
          statement: c.statement,
          status: c.status,
          ...(showResults ? { votes: voteCounts.get(c.id) ?? 0 } : {}),
        }));

        if (showResults) candidates.sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0));

        const mine = all.find((c) => c.applicant_email === viewerEmail);
        const myVote = votes.find((v) => v.position_id === position.id && v.voter_email === viewerEmail);

        return {
          id: position.id,
          title: position.title,
          description: position.description,
          sort_order: position.sort_order,
          candidates,
          myVote: myVote?.candidate_id ?? null,
          myCandidacy: mine
            ? {
                id: mine.id,
                position_id: mine.position_id,
                applicant_email: mine.applicant_email,
                applicant_name: mine.applicant_name,
                statement: mine.statement,
                status: mine.status,
              }
            : null,
          ...(showResults
            ? { totalVotes: votes.filter((v) => v.position_id === position.id).length }
            : {}),
        };
      });

    return {
      id: election.id,
      title: election.title,
      description: election.description,
      status,
      created_at: election.created_at,
      positions,
      showResults,
    };
  });
}
