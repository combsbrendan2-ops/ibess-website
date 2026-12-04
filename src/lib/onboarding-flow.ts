import { missingRequired } from './profile';
import type { DirectoryPerson, DirectorySettings, OnboardingQuestion, QuestionKey, RequiredField, SkipMode } from './types';

export const TITLE_MAX = 120;
export const HELP_MAX = 240;

/** The default flow, in order. Every question starts on. */
export const DEFAULT_QUESTIONS: OnboardingQuestion[] = [
  { key: 'photo', enabled: true, title: 'Add a headshot', help: 'A clear photo helps the cohort put a name to your face.' },
  { key: 'grad_year', enabled: true, title: 'When do you graduate?', help: 'You can set this once. After that, a board member changes it.' },
  { key: 'majors', enabled: true, title: 'What are you studying?', help: 'Choose all that apply.' },
  { key: 'clubs', enabled: true, title: 'What other clubs are you in?', help: 'Start typing, then pick each club from the MaizePages list.' },
  { key: 'field_interests', enabled: true, title: 'Where would you like to work?', help: 'Choose all that apply.' },
  { key: 'experiences', enabled: true, title: 'Where have you worked?', help: 'Internships and jobs, current or past.' },
  { key: 'linkedin', enabled: true, title: 'Share your LinkedIn', help: 'Paste the link to your profile.' },
  { key: 'privacy', enabled: true, title: 'Who can see your contact details?', help: 'Members see these in the directory. You can change them later on My profile.' },
];

export const QUESTION_KEYS: QuestionKey[] = DEFAULT_QUESTIONS.map((q) => q.key);

export const SKIP_MODES: { value: SkipMode; label: string; hint: string }[] = [
  { value: 'optional', label: 'Skip optional questions', hint: 'Required fields must be answered. Everything else has a Skip button.' },
  { value: 'any', label: 'Skip any question', hint: 'Every question has a Skip button.' },
  { value: 'none', label: 'Skip nothing', hint: 'Every question shown must be answered. Photo still offers Add later.' },
];

const DEFAULTS = new Map(DEFAULT_QUESTIONS.map((q) => [q.key, q]));
const isKey = (v: unknown): v is QuestionKey => typeof v === 'string' && DEFAULTS.has(v as QuestionKey);
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * A saved question list made safe to use: unknown and repeated keys dropped,
 * blank text replaced by the default wording, and any question the list lacks
 * appended switched off. Nothing saved yet means the defaults.
 */
export function normalizeQuestions(raw: unknown): OnboardingQuestion[] {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_QUESTIONS;
  const out: OnboardingQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (!isKey(r.key) || out.some((q) => q.key === r.key)) continue;
    const d = DEFAULTS.get(r.key)!;
    out.push({
      key: r.key,
      enabled: r.enabled !== false,
      title: text(r.title).slice(0, TITLE_MAX) || d.title,
      help: text(r.help).slice(0, HELP_MAX) || d.help,
    });
  }
  if (out.length === 0) return DEFAULT_QUESTIONS;
  for (const d of DEFAULT_QUESTIONS) if (!out.some((q) => q.key === d.key)) out.push({ ...d, enabled: false });
  return out;
}

/** Validates the board's edited list. Blank wording means the default. */
export function cleanQuestions(body: unknown): { error: string } | { questions: OnboardingQuestion[] } {
  if (!Array.isArray(body)) return { error: 'Send the questions as a list.' };
  const seen = new Set<QuestionKey>();
  for (const item of body) {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (!isKey(r.key) || seen.has(r.key)) return { error: 'Send each onboarding question once.' };
    seen.add(r.key);
    if (text(r.title).length > TITLE_MAX) return { error: `Shorten each question to ${TITLE_MAX} characters or fewer.` };
    if (text(r.help).length > HELP_MAX) return { error: `Shorten each hint to ${HELP_MAX} characters or fewer.` };
  }
  if (seen.size !== QUESTION_KEYS.length) return { error: 'Send every onboarding question.' };
  return { questions: normalizeQuestions(body) };
}

/** The profile field a question fills; privacy has none. */
export function questionField(key: QuestionKey): RequiredField | null {
  return key === 'privacy' ? null : key;
}

/**
 * Whether the flow can leave this question out. Seen covers answered and
 * skipped. Photo wants an uploaded headshot, so a Google picture alone doesn't count.
 */
export function answered(key: QuestionKey, p: DirectoryPerson, seen: string[]): boolean {
  if (seen.includes(key)) return true;
  if (key === 'privacy') return false;
  if (key === 'photo') return p.has_uploaded_photo;
  return missingRequired(p, [key]).length === 0;
}

export type FlowPlan = { kind: 'none' } | { kind: 'first-run' | 'require'; questions: OnboardingQuestion[] };

/**
 * What the overlay should ask. New members get every enabled, unanswered
 * question. Onboarded members only come back under Require, and then for every
 * missing required field, even ones they skipped or the board switched off.
 */
export function planFor(args: {
  person: DirectoryPerson;
  onboardedAt: string | null;
  seen: string[];
  settings: DirectorySettings;
}): FlowPlan {
  const { person, onboardedAt, seen, settings } = args;
  const questions = settings.onboarding_questions;
  if (onboardedAt === null) {
    const ask = questions.filter((q) => q.enabled && !answered(q.key, person, seen));
    return ask.length ? { kind: 'first-run', questions: ask } : { kind: 'none' };
  }
  if (settings.onboarding_mode !== 'required') return { kind: 'none' };
  const missing = missingRequired(person, settings.required_fields);
  const ask = questions.filter((q) => (missing as string[]).includes(q.key));
  return ask.length ? { kind: 'require', questions: ask } : { kind: 'none' };
}

/** Whether a question shows Skip (or Add later, for the photo). */
export function canSkip(q: OnboardingQuestion, kind: 'first-run' | 'require', mode: SkipMode, required: RequiredField[]): boolean {
  if (kind === 'require') return false;
  if (q.key === 'photo') return true;
  if (mode === 'any') return true;
  if (mode === 'none') return false;
  const field = questionField(q.key);
  return field === null || !required.includes(field);
}
