// Shapes shared between API routes and client components.

export type RosterEntry = {
  email: string;
  name: string;
  grade_level: string | null;
  added_by: string | null;
  created_at: string;
  /** Has this person signed in at least once? */
  signedIn: boolean;
  /** Roles given by hand (Member is implied by being on the roster) */
  roleIds: string[];
};

/** Someone who holds a role but isn't on the roster, e.g. an admin. */
export type OffRosterPerson = {
  email: string;
  name: string;
  signedIn: boolean;
  roleIds: string[];
};

export type JoinRequestStatus = 'pending' | 'approved' | 'denied';

export type JoinRequest = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  status: JoinRequestStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export type ElectionStatus = 'draft' | 'applications_open' | 'voting_open' | 'closed';

export const ELECTION_STATUS_LABELS: Record<ElectionStatus, string> = {
  draft: 'Draft',
  applications_open: 'Taking candidates',
  voting_open: 'Voting open',
  closed: 'Closed',
};

export type CandidacyStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

export const CANDIDACY_STATUS_LABELS: Record<CandidacyStatus, string> = {
  pending: 'Awaiting approval',
  approved: 'On the ballot',
  rejected: 'Not approved',
  withdrawn: 'Withdrawn',
};

export type Candidate = {
  id: string;
  position_id: string;
  applicant_email: string;
  applicant_name: string;
  statement: string;
  status: CandidacyStatus;
  votes?: number;
};

export type Position = {
  id: string;
  title: string;
  description: string;
  sort_order: number;
  candidates: Candidate[];
  /** Candidate id this viewer voted for, if any */
  myVote?: string | null;
  /** This viewer's own candidacy for the position, if any */
  myCandidacy?: Candidate | null;
  totalVotes?: number;
};

export type Election = {
  id: string;
  title: string;
  description: string;
  status: ElectionStatus;
  created_at: string;
  positions: Position[];
  /** Whether vote counts are included in this response */
  showResults: boolean;
};
