import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_QUESTIONS,
  QUESTION_KEYS,
  answered,
  canSkip,
  cleanQuestions,
  normalizeQuestions,
  planFor,
} from './onboarding-flow';
import type { DirectoryPerson, DirectorySettings, OnboardingQuestion } from './types';

function person(over: Partial<DirectoryPerson> = {}): DirectoryPerson {
  return {
    email: 'jo@umich.edu',
    name: 'Jo Smith',
    photo_url: null,
    has_uploaded_photo: false,
    grad_year: null,
    alumni: false,
    hidden: false,
    majors: [],
    major_other: '',
    clubs: [],
    field_interests: [],
    field_other: '',
    linkedin_url: '',
    show_email: true,
    show_linkedin: true,
    experiences: [],
    ...over,
  };
}

function settings(over: Partial<DirectorySettings> = {}): DirectorySettings {
  return {
    onboarding_mode: 'nudge',
    required_fields: ['photo', 'majors', 'grad_year'],
    onboarding_questions: DEFAULT_QUESTIONS,
    onboarding_skip_mode: 'optional',
    ...over,
  };
}

const keys = (qs: OnboardingQuestion[]) => qs.map((q) => q.key);

test('normalizeQuestions falls back to the defaults, all on', () => {
  for (const raw of [null, undefined, 'x', [], {}]) assert.deepEqual(normalizeQuestions(raw), DEFAULT_QUESTIONS);
  assert.ok(DEFAULT_QUESTIONS.every((q) => q.enabled));
  assert.deepEqual(keys(DEFAULT_QUESTIONS), QUESTION_KEYS);
});

test('normalizeQuestions drops unknown keys and appends missing ones switched off', () => {
  const out = normalizeQuestions([
    { key: 'linkedin', enabled: true, title: 'Your LinkedIn?', help: '' },
    { key: 'bogus', enabled: true, title: 'x', help: '' },
    { key: 'linkedin', enabled: false, title: 'dup', help: '' },
    { key: 'majors', enabled: false, title: '   ', help: 'h' },
  ]);
  assert.deepEqual(keys(out).slice(0, 2), ['linkedin', 'majors']);
  assert.equal(out.length, QUESTION_KEYS.length);
  assert.equal(out[0].title, 'Your LinkedIn?');
  const defaultMajors = DEFAULT_QUESTIONS.find((q) => q.key === 'majors')!;
  assert.equal(out[1].title, defaultMajors.title);
  assert.equal(out[1].help, 'h');
  assert.ok(out.slice(2).every((q) => !q.enabled));
});

test('cleanQuestions needs every key once and checks lengths', () => {
  assert.ok('questions' in cleanQuestions(DEFAULT_QUESTIONS));
  assert.ok('error' in cleanQuestions(DEFAULT_QUESTIONS.slice(1)));
  assert.ok('error' in cleanQuestions('nope'));
  const long = DEFAULT_QUESTIONS.map((q, i) => (i === 0 ? { ...q, title: 'a'.repeat(121) } : q));
  assert.ok('error' in cleanQuestions(long));
  const longHelp = DEFAULT_QUESTIONS.map((q, i) => (i === 0 ? { ...q, help: 'a'.repeat(241) } : q));
  assert.ok('error' in cleanQuestions(longHelp));
  const blank = DEFAULT_QUESTIONS.map((q, i) => (i === 0 ? { ...q, title: ' ' } : q));
  const res = cleanQuestions(blank);
  assert.ok('questions' in res && res.questions[0].title === DEFAULT_QUESTIONS[0].title);
});

test('answered: photo needs an upload or Add later; privacy needs to be seen', () => {
  const google = person({ photo_url: 'https://lh3/x.jpg' });
  assert.equal(answered('photo', google, []), false);
  assert.equal(answered('photo', google, ['photo']), true);
  assert.equal(answered('photo', person({ photo_url: 'u', has_uploaded_photo: true }), []), true);
  assert.equal(answered('privacy', person(), []), false);
  assert.equal(answered('privacy', person(), ['privacy']), true);
  assert.equal(answered('grad_year', person({ grad_year: 2028 }), []), true);
  assert.equal(answered('majors', person({ majors: ['CS'] }), []), true);
  // Skipping a question marks it seen, so it isn't asked again on refresh
  assert.equal(answered('linkedin', person(), ['linkedin']), true);
});

test('planFor: a new member gets every enabled, unanswered question', () => {
  const plan = planFor({ person: person(), onboardedAt: null, seen: [], settings: settings() });
  assert.equal(plan.kind, 'first-run');
  assert.deepEqual(plan.kind !== 'none' && keys(plan.questions), QUESTION_KEYS);

  const off = DEFAULT_QUESTIONS.map((q) => (q.key === 'clubs' ? { ...q, enabled: false } : q));
  const p2 = planFor({ person: person({ grad_year: 2028 }), onboardedAt: null, seen: [], settings: settings({ onboarding_questions: off }) });
  assert.ok(p2.kind === 'first-run' && !keys(p2.questions).includes('clubs') && !keys(p2.questions).includes('grad_year'));
});

test('planFor: nothing to ask means no flow', () => {
  const allSeen = [...QUESTION_KEYS];
  assert.deepEqual(planFor({ person: person(), onboardedAt: null, seen: allSeen, settings: settings() }), { kind: 'none' });
});

test('planFor: onboarded members only see the flow under Require, strictly', () => {
  const base = { person: person({ photo_url: 'https://lh3/x.jpg', grad_year: 2028 }), onboardedAt: '2026-01-01', seen: ['majors'] };
  assert.deepEqual(planFor({ ...base, settings: settings() }), { kind: 'none' });
  assert.deepEqual(planFor({ ...base, settings: settings({ onboarding_mode: 'optional' }) }), { kind: 'none' });

  const off = DEFAULT_QUESTIONS.map((q) => (q.key === 'majors' ? { ...q, enabled: false } : q));
  const plan = planFor({ ...base, settings: settings({ onboarding_mode: 'required', onboarding_questions: off }) });
  // Majors was skipped and switched off, but it's required; the Google photo counts for Require
  assert.equal(plan.kind, 'require');
  assert.deepEqual(plan.kind !== 'none' && keys(plan.questions), ['majors']);
});

test('canSkip follows the mode; photo always has Add later; Require never skips', () => {
  const q = (key: OnboardingQuestion['key']) => DEFAULT_QUESTIONS.find((x) => x.key === key)!;
  const req = settings().required_fields;
  assert.equal(canSkip(q('majors'), 'first-run', 'optional', req), false);
  assert.equal(canSkip(q('clubs'), 'first-run', 'optional', req), true);
  assert.equal(canSkip(q('privacy'), 'first-run', 'optional', req), true);
  assert.equal(canSkip(q('majors'), 'first-run', 'any', req), true);
  assert.equal(canSkip(q('clubs'), 'first-run', 'none', req), false);
  assert.equal(canSkip(q('photo'), 'first-run', 'none', req), true);
  assert.equal(canSkip(q('clubs'), 'require', 'any', req), false);
});
