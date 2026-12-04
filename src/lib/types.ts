// Shapes shared between API routes and client components.

export type RosterEntry = {
  email: string;
  name: string;
  grad_year: number | null;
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

// ---- Member directory ----

export type RequiredField = 'photo' | 'grad_year' | 'majors' | 'clubs' | 'experiences' | 'field_interests' | 'linkedin';

export type Experience = {
  id?: string;
  kind: 'internship' | 'job';
  company: string;
  role: string;
  term: string;
  is_current: boolean;
};

export type MemberProfile = {
  majors: string[];
  major_other: string;
  clubs: string[];
  field_interests: string[];
  field_other: string;
  linkedin_url: string;
  show_email: boolean;
  show_linkedin: boolean;
  experiences: Experience[];
};

export type DirectoryPerson = MemberProfile & {
  email: string;
  name: string;
  photo_url: string | null;
  /** True when the photo is an uploaded headshot rather than the Google image. */
  has_uploaded_photo: boolean;
  grad_year: number | null;
  alumni: boolean;
  hidden: boolean;
  signedIn?: boolean;
  roleIds?: string[];
  alumni_override?: 'alumni' | 'member' | null;
};

/** One step of the first-sign-in flow. Every profile field has one, plus privacy. */
export type QuestionKey = RequiredField | 'privacy';

export type OnboardingQuestion = { key: QuestionKey; enabled: boolean; title: string; help: string };

/** Which flow questions get a Skip button: optional ones, any, or none. */
export type SkipMode = 'optional' | 'any' | 'none';

export type DirectorySettings = {
  onboarding_mode: 'nudge' | 'required' | 'optional';
  required_fields: RequiredField[];
  onboarding_questions: OnboardingQuestion[];
  onboarding_skip_mode: SkipMode;
};
