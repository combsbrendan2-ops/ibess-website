import { CLUB_NAMES } from './clubs';
import type { DirectoryPerson, DirectorySettings, Experience, MemberProfile, RequiredField } from './types';

export const MAX_CLUBS = 15;

export const MAJORS: { value: string; label: string; long: string }[] = [
  { value: 'AERO', label: 'AERO', long: 'Aerospace Engineering' },
  { value: 'BME', label: 'BME', long: 'Biomedical Engineering' },
  { value: 'ChE', label: 'ChE', long: 'Chemical Engineering' },
  { value: 'CEE', label: 'CEE', long: 'Civil & Environmental Engineering' },
  { value: 'CLaSP', label: 'CLaSP', long: 'Climate & Meteorology' },
  { value: 'CE', label: 'CE', long: 'Computer Engineering' },
  { value: 'CS', label: 'CS', long: 'Computer Science' },
  { value: 'DS', label: 'DS', long: 'Data Science' },
  { value: 'EE', label: 'EE', long: 'Electrical Engineering' },
  { value: 'EP', label: 'EP', long: 'Engineering Physics' },
  { value: 'EnvE', label: 'EnvE', long: 'Environmental Engineering' },
  { value: 'IOE', label: 'IOE', long: 'Industrial & Operations Engineering' },
  { value: 'MSE', label: 'MSE', long: 'Materials Science & Engineering' },
  { value: 'ME', label: 'ME', long: 'Mechanical Engineering' },
  { value: 'NAME', label: 'NAME', long: 'Naval Architecture & Marine Engineering' },
  { value: 'NERS', label: 'NERS', long: 'Nuclear Engineering & Radiological Sciences' },
  { value: 'SSE', label: 'SSE', long: 'Space Systems Engineering' },
  { value: 'ROB', label: 'ROB', long: 'Robotics' },
  { value: 'Undeclared', label: 'Undeclared', long: 'Undeclared' },
  { value: 'Other', label: 'Other', long: 'Other' },
];

export const FIELD_INTERESTS: string[] = [
  'Consulting',
  'Finance',
  'Product management',
  'Software engineering',
  'Data science',
  'Design engineering',
  'Manufacturing / operations',
  'R&D',
  'Energy',
  'Automotive',
  'Aerospace',
  'Entrepreneurship / startups',
  'Research / grad school',
  'Other',
];

export const REQUIRED_FIELD_KEYS: { key: RequiredField; label: string }[] = [
  { key: 'photo', label: 'Photo' },
  { key: 'grad_year', label: 'Graduation year' },
  { key: 'majors', label: 'Major' },
  { key: 'clubs', label: 'Clubs' },
  { key: 'experiences', label: 'Experience' },
  { key: 'field_interests', label: 'Field interests' },
  { key: 'linkedin', label: 'LinkedIn' },
];

export const ONBOARDING_MODES: { value: DirectorySettings['onboarding_mode']; label: string }[] = [
  { value: 'nudge', label: 'Remind members' },
  { value: 'required', label: 'Require before using the hub' },
  { value: 'optional', label: 'Leave optional' },
];

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const FORBIDDEN_KEYS = ['email', 'hidden', 'name', 'roleIds', 'alumni_override'];
/** A LinkedIn profile URL; checked on save and again before rendering a link. */
export const LINKEDIN_RE = /^https:\/\/(www\.)?linkedin\.com\//;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Club names keyed by their lowercase form, for matching what members type or send. */
const CLUB_LOOKUP = new Map(CLUB_NAMES.map((name) => [name.toLowerCase(), name]));

/** The MaizePages spelling of a club, or null when it isn't on the list (case and extra spaces ignored). */
export function canonicalClub(value: string): string | null {
  return CLUB_LOOKUP.get(value.trim().toLowerCase()) ?? null;
}

/** Clubs must come from the MaizePages list, stored under their list spelling. */
function pickClubs(raw: unknown): string[] | { error: string } {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return { error: 'Clubs must be a list.' };
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') return { error: 'Clubs must be text.' };
    if (!item.trim()) continue;
    const club = canonicalClub(item);
    if (!club) return { error: 'Choose each club from the MaizePages list.' };
    if (!out.includes(club)) out.push(club);
  }
  if (out.length > MAX_CLUBS) return { error: `Add up to ${MAX_CLUBS} clubs.` };
  return out;
}

function pick(raw: unknown, allowed: string[], label: string): string[] | { error: string } {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.some((v) => typeof v !== 'string' || !allowed.includes(v))) {
    return { error: `Choose ${label} from the list.` };
  }
  return [...new Set(raw as string[])];
}

export function cleanProfile(
  body: unknown,
  now: Date = new Date(),
): { error: string } | { profile: MemberProfile; grad_year?: number | null } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Send the profile as an object.' };
  const b = body as Record<string, unknown>;
  for (const k of FORBIDDEN_KEYS) {
    if (k in b) return { error: `The ${k} field can't be changed here.` };
  }

  const majors = pick(b.majors, MAJORS.map((m) => m.value), 'majors');
  if ('error' in majors) return majors;
  const interests = pick(b.field_interests, FIELD_INTERESTS, 'field interests');
  if ('error' in interests) return interests;
  const clubs = pickClubs(b.clubs);
  if ('error' in clubs) return clubs;

  const major_other = majors.includes('Other') ? str(b.major_other) : '';
  const field_other = interests.includes('Other') ? str(b.field_other) : '';
  if (major_other.length > 60 || field_other.length > 60) return { error: 'Shorten the "Other" text to 60 characters or fewer.' };

  const linkedin_url = str(b.linkedin_url);
  if (linkedin_url && (linkedin_url.length > 200 || !LINKEDIN_RE.test(linkedin_url))) {
    return { error: 'Use a LinkedIn link that starts with https://linkedin.com/ or https://www.linkedin.com/.' };
  }

  const rawExp = b.experiences ?? [];
  if (!Array.isArray(rawExp)) return { error: 'Experience must be a list.' };
  if (rawExp.length > 20) return { error: 'Add up to 20 experiences.' };
  const experiences: Experience[] = [];
  for (const e of rawExp) {
    if (!e || typeof e !== 'object') return { error: 'Each experience needs a type, company and role.' };
    const r = e as Record<string, unknown>;
    if (r.kind !== 'internship' && r.kind !== 'job') return { error: 'Choose internship or job for each experience.' };
    const company = str(r.company);
    const role = str(r.role);
    const term = str(r.term);
    if (!company || !role) return { error: 'Add a company and role for each experience.' };
    if (company.length > 80 || role.length > 80) return { error: 'Shorten company and role to 80 characters or fewer.' };
    if (term.length > 40) return { error: 'Shorten the term to 40 characters or fewer.' };
    const exp: Experience = { kind: r.kind, company, role, term, is_current: r.is_current === true };
    if (typeof r.id === 'string' && r.id) exp.id = r.id;
    experiences.push(exp);
  }

  const profile: MemberProfile = {
    majors,
    major_other,
    clubs,
    field_interests: interests,
    field_other,
    linkedin_url,
    show_email: b.show_email === undefined ? true : b.show_email === true,
    show_linkedin: b.show_linkedin === undefined ? true : b.show_linkedin === true,
    experiences,
  };

  if (!('grad_year' in b)) return { profile };
  if (b.grad_year === null) return { profile, grad_year: null };
  const year = now.getUTCFullYear();
  const g = b.grad_year;
  if (typeof g !== 'number' || !Number.isInteger(g) || g < year - 8 || g > year + 8) {
    return { error: `Enter a graduation year between ${year - 8} and ${year + 8}.` };
  }
  return { profile, grad_year: g };
}

/** Drops hidden people and private fields unless the viewer can see admin data. */
export function redactForViewer(people: DirectoryPerson[], canSeeAdmin: boolean): DirectoryPerson[] {
  if (canSeeAdmin) return people;
  return people
    .filter((p) => !p.hidden)
    .map((p) => ({
      majors: p.majors,
      major_other: p.major_other,
      clubs: p.clubs,
      field_interests: p.field_interests,
      field_other: p.field_other,
      show_email: p.show_email,
      show_linkedin: p.show_linkedin,
      experiences: p.experiences,
      email: p.show_email ? p.email : '',
      linkedin_url: p.show_linkedin ? p.linkedin_url : '',
      // The display name falls back to the email when no name is known; don't leak a hidden email that way
      name: !p.show_email && p.name.trim().toLowerCase() === p.email.toLowerCase() ? 'Member' : p.name,
      photo_url: p.photo_url,
      has_uploaded_photo: p.has_uploaded_photo,
      grad_year: p.grad_year,
      alumni: p.alumni,
      hidden: p.hidden,
    }));
}

export function matchesQuery(p: DirectoryPerson, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [
    p.name,
    ...p.majors,
    ...p.clubs,
    ...p.experiences.flatMap((e) => [e.company, e.role]),
  ];
  return hay.some((s) => s.toLowerCase().includes(needle));
}

export function missingRequired(
  p: Pick<DirectoryPerson, 'photo_url' | 'grad_year' | 'majors' | 'clubs' | 'experiences' | 'field_interests' | 'linkedin_url'>,
  required: RequiredField[],
): RequiredField[] {
  const filled: Record<RequiredField, boolean> = {
    photo: !!p.photo_url,
    grad_year: p.grad_year !== null,
    majors: p.majors.length > 0,
    clubs: p.clubs.length > 0,
    experiences: p.experiences.length > 0,
    field_interests: p.field_interests.length > 0,
    linkedin: !!p.linkedin_url,
  };
  return required.filter((k) => !filled[k]);
}

export function onboardingGate(args: {
  mode: DirectorySettings['onboarding_mode'];
  missing: RequiredField[];
  pathname: string;
  canEditRoster: boolean;
}): 'none' | 'banner' | 'redirect' {
  if (args.mode === 'optional' || args.missing.length === 0) return 'none';
  if (args.mode === 'required' && !args.canEditRoster && args.pathname !== '/hub/profile' && !args.pathname.startsWith('/hub/profile/')) return 'redirect';
  return 'banner';
}

export function checkPhotoUpload(type: string, size: number): string | null {
  if (!PHOTO_TYPES.includes(type)) return 'Upload a JPEG, PNG or WebP image.';
  if (size > PHOTO_MAX_BYTES) return 'Choose an image under 2 MB.';
  return null;
}

/**
 * The image type from a file's first bytes (JPEG, PNG or WebP), or null.
 * The browser's declared type can be wrong, and the bucket is public, so the
 * server stores what the bytes actually are.
 */
export function sniffImageType(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  const at = (i: number, ...sig: number[]) => sig.every((b, k) => bytes[i + k] === b);
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/** Freshman..Senior from grad year, or "Alumni '25". Year ends in spring; June onward counts toward the next spring. */
export function standing(gradYear: number | null, alumni: boolean, now: Date = new Date()): string {
  if (alumni) return gradYear === null ? 'Alumni' : `Alumni '${String(gradYear % 100).padStart(2, '0')}`;
  if (gradYear === null) return '';
  const endYear = now.getUTCFullYear() + (now.getUTCMonth() >= 5 ? 1 : 0);
  return ['Senior', 'Junior', 'Sophomore', 'Freshman'][gradYear - endYear] ?? '';
}

/**
 * True when a body (after removing hidden and alumni_override) carries nothing
 * but grad_year, so only status fields change and the profile stays untouched.
 */
export function isStatusOnlyBody(rest: Record<string, unknown>): boolean {
  return Object.keys(rest).every((k) => k === 'grad_year');
}

/** Labels for the banner and the required notice, e.g. "Photo, Major and Graduation year". */
export function bannerFields(missing: RequiredField[]): string {
  const labels = REQUIRED_FIELD_KEYS.filter((f) => missing.includes(f.key)).map((f) => f.label);
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}
