import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bannerFields,
  checkPhotoUpload,
  cleanProfile,
  isStatusOnlyBody,
  matchesQuery,
  missingRequired,
  onboardingGate,
  redactForViewer,
  sniffImageType,
  standing,
} from './profile';
import { CLUB_NAMES } from './clubs';
import { searchClubs } from './club-search';
import type { DirectoryPerson } from './types';

const NOW = new Date('2026-12-03');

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

function ok(body: unknown, now = NOW) {
  const r = cleanProfile(body, now);
  assert.ok(!('error' in r), 'error' in r ? r.error : '');
  return r;
}

test('cleanProfile validates majors', () => {
  assert.ok('error' in cleanProfile({ majors: ['NOPE'] }, NOW));
  const r = ok({ majors: ['Other', 'CS'], major_other: '  Linguistics ' });
  assert.deepEqual(r.profile.majors, ['Other', 'CS']);
  assert.equal(r.profile.major_other, 'Linguistics');
  assert.equal(ok({ majors: ['CS'], major_other: 'x' }).profile.major_other, '');
});

test('cleanProfile only accepts clubs from the MaizePages list', () => {
  const [a, b] = CLUB_NAMES;
  assert.ok('error' in cleanProfile({ clubs: ['Not A Real Club'] }, NOW));
  assert.deepEqual(ok({ clubs: [a, a.toUpperCase(), ` ${b} `] }).profile.clubs, [a, b]);
  assert.deepEqual(ok({ clubs: [a.toLowerCase()] }).profile.clubs, [a]);
  assert.ok('error' in cleanProfile({ clubs: CLUB_NAMES.slice(0, 16) }, NOW));
  assert.ok('error' in cleanProfile({ clubs: 'Solar Car' }, NOW));
  const exp = { kind: 'job', company: 'A', role: 'B' };
  assert.ok('error' in cleanProfile({ experiences: Array.from({ length: 21 }, () => exp) }, NOW));
});

test('cleanProfile checks linkedin', () => {
  assert.ok('error' in cleanProfile({ linkedin_url: 'http://linkedin.com/x' }, NOW));
  assert.ok('error' in cleanProfile({ linkedin_url: 'https://evil.com' }, NOW));
  assert.equal(ok({ linkedin_url: 'https://www.linkedin.com/in/jo' }).profile.linkedin_url, 'https://www.linkedin.com/in/jo');
  assert.equal(ok({ linkedin_url: '' }).profile.linkedin_url, '');
});

test('cleanProfile validates experiences', () => {
  assert.ok('error' in cleanProfile({ experiences: [{ kind: 'job', company: '  ', role: 'x' }] }, NOW));
  assert.ok('error' in cleanProfile({ experiences: [{ kind: 'club', company: 'a', role: 'x' }] }, NOW));
  const r = ok({ experiences: [{ kind: 'internship', company: ' Ford ', role: ' Intern ', is_current: true }] });
  assert.deepEqual(r.profile.experiences, [{ kind: 'internship', company: 'Ford', role: 'Intern', term: '', is_current: true }]);
});

test('cleanProfile checks grad_year against the current year', () => {
  assert.equal(ok({ grad_year: 2028 }).grad_year, 2028);
  assert.equal(ok({ grad_year: null }).grad_year, null);
  assert.equal('grad_year' in ok({}), false);
  assert.ok('error' in cleanProfile({ grad_year: 2040 }, new Date('2026-12-03')));
  assert.ok('error' in cleanProfile({ grad_year: 'x' }, NOW));
});

test('cleanProfile refuses protected keys and defaults the rest', () => {
  for (const key of ['email', 'hidden', 'name', 'roleIds', 'alumni_override']) {
    assert.ok('error' in cleanProfile({ [key]: 'x' }, NOW), key);
  }
  assert.ok('error' in cleanProfile('nope', NOW));
  const p = ok({}).profile;
  assert.equal(p.show_email, true);
  assert.equal(p.show_linkedin, true);
  assert.deepEqual(p.clubs, []);
});

test('redactForViewer hides private data from non-admins', () => {
  const people = [
    person({ email: 'a@x', hidden: true }),
    person({ email: 'b@x', show_email: false, show_linkedin: false, linkedin_url: 'https://linkedin.com/in/b', signedIn: true, roleIds: ['exec'], alumni_override: 'alumni' }),
  ];
  const out = redactForViewer(people, false);
  assert.equal(out.length, 1);
  assert.equal(out[0].email, '');
  assert.equal(out[0].linkedin_url, '');
  assert.equal(out[0].signedIn, undefined);
  assert.equal(out[0].roleIds, undefined);
  assert.equal(out[0].alumni_override, undefined);
  const admin = redactForViewer(people, true);
  assert.equal(admin.length, 2);
  assert.equal(admin[1].email, 'b@x');
  assert.equal(admin[1].linkedin_url, 'https://linkedin.com/in/b');
  assert.deepEqual(admin[1].roleIds, ['exec']);
  assert.equal(admin[1].alumni_override, 'alumni');
  assert.equal(admin[1].signedIn, true);
});

test('redactForViewer keeps public data and drops unknown properties', () => {
  const visible = person({ email: 'v@x', linkedin_url: 'https://linkedin.com/in/v' });
  const extra = { ...person({ email: 'e@x' }), secret: 'x' } as unknown as DirectoryPerson & { secret: string };
  const out = redactForViewer([visible, extra], false);
  assert.equal(out[0].email, 'v@x');
  assert.equal(out[0].linkedin_url, 'https://linkedin.com/in/v');
  assert.equal((out[1] as unknown as DirectoryPerson & { secret?: string }).secret, undefined);
  const uploaded = redactForViewer([person({ photo_url: 'https://cdn/a.jpg', has_uploaded_photo: true })], false);
  assert.equal(uploaded[0].has_uploaded_photo, true);
  const hidden = person({ hidden: true });
  assert.equal(redactForViewer([hidden], true).length, 1);
});

test('redactForViewer does not show a hidden email through the name fallback', () => {
  const people = [
    person({ email: 'n@x', name: 'n@x', show_email: false }),
    person({ email: 's@x', name: 'S@X', show_email: true }),
    person({ email: 'r@x', name: 'Real Name', show_email: false }),
  ];
  const out = redactForViewer(people, false);
  assert.equal(out[0].name, 'Member');
  assert.equal(out[0].email, '');
  assert.equal(out[1].name, 'S@X');
  assert.equal(out[2].name, 'Real Name');
  assert.equal(redactForViewer(people, true)[0].name, 'n@x');
});

test('matchesQuery searches name, company, role, club, major', () => {
  const p = person({
    clubs: ['Solar Car'],
    majors: ['IOE'],
    experiences: [{ kind: 'job', company: 'Ford Motor Co.', role: 'Analyst', term: '', is_current: false }],
  });
  assert.equal(matchesQuery(p, 'ford'), true);
  assert.equal(matchesQuery(p, 'solar'), true);
  assert.equal(matchesQuery(p, 'ioe'), true);
  assert.equal(matchesQuery(p, 'analyst'), true);
  assert.equal(matchesQuery(p, 'smith'), true);
  assert.equal(matchesQuery(p, 'zzz'), false);
  assert.equal(matchesQuery(p, ''), true);
});

test('missingRequired reports empty fields', () => {
  const all = ['photo', 'grad_year', 'majors', 'clubs', 'experiences', 'field_interests', 'linkedin'] as const;
  assert.deepEqual(missingRequired(person(), [...all]), [...all]);
  assert.deepEqual(missingRequired(person({ photo_url: 'u', majors: ['CS'], grad_year: 2028 }), ['photo', 'majors', 'grad_year']), []);
  assert.deepEqual(missingRequired(person({ photo_url: 'u' }), ['photo', 'majors']), ['majors']);
});

test('onboardingGate', () => {
  const m: ['photo'] = ['photo'];
  const g = (mode: 'nudge' | 'required' | 'optional', missing: ['photo'] | [], pathname: string, canEditRoster = false) =>
    onboardingGate({ mode, missing, pathname, canEditRoster });
  assert.equal(g('required', m, '/hub/calendar'), 'redirect');
  assert.equal(g('required', m, '/hub/profile'), 'banner');
  assert.equal(g('required', m, '/hub/profile/edit'), 'banner');
  assert.equal(g('required', m, '/hub/profileX'), 'redirect');
  assert.equal(g('required', m, '/hub/calendar', true), 'banner');
  assert.equal(g('nudge', m, '/hub/calendar'), 'banner');
  assert.equal(g('optional', m, '/hub/calendar'), 'none');
  assert.equal(g('required', [], '/hub/calendar'), 'none');
});

test('checkPhotoUpload', () => {
  assert.ok(checkPhotoUpload('image/gif', 10));
  assert.ok(checkPhotoUpload('image/png', 2 * 1024 * 1024 + 1));
  assert.equal(checkPhotoUpload('image/webp', 1000), null);
});

test('standing', () => {
  assert.equal(standing(2027, false, NOW), 'Senior');
  assert.equal(standing(2028, false, NOW), 'Junior');
  assert.equal(standing(2029, false, NOW), 'Sophomore');
  assert.equal(standing(2030, false, NOW), 'Freshman');
  assert.equal(standing(2031, false, NOW), '');
  assert.equal(standing(2025, true, NOW), "Alumni '25");
  assert.equal(standing(null, false, NOW), '');
  assert.equal(standing(null, true, NOW), 'Alumni');
});

test('isStatusOnlyBody is true for empty or grad_year-only remainders, false with any profile field', () => {
  assert.equal(isStatusOnlyBody({}), true);
  assert.equal(isStatusOnlyBody({ grad_year: 2028 }), true);
  assert.equal(isStatusOnlyBody({ majors: [] }), false);
  assert.equal(isStatusOnlyBody({ grad_year: 2028, show_email: false }), false);
});

test('sniffImageType reads JPEG, PNG and WebP signatures and rejects others', () => {
  assert.equal(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0])), 'image/jpeg');
  assert.equal(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'image/png');
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
  assert.equal(sniffImageType(webp), 'image/webp');
  assert.equal(sniffImageType(new TextEncoder().encode('GIF89a......')), null);
  assert.equal(sniffImageType(new TextEncoder().encode('<html><script>')), null);
  assert.equal(sniffImageType(new Uint8Array([])), null);
});

test('bannerFields lists labels in field order', () => {
  assert.equal(bannerFields([]), '');
  assert.equal(bannerFields(['photo']), 'Photo');
  assert.equal(bannerFields(['majors', 'grad_year']), 'Graduation year and Major');
  assert.equal(bannerFields(['linkedin', 'photo', 'majors']), 'Photo, Major and LinkedIn');
});

test('searchClubs ranks exact, prefix, word and substring matches', () => {
  const names = CLUB_NAMES;
  const target = names.find((n) => /^Solar /.test(n)) ?? names[0];
  const top = searchClubs(target.toLowerCase());
  assert.equal(top[0], target);
  const exact = names[5];
  assert.equal(searchClubs(exact.toUpperCase())[0], exact);
  assert.deepEqual(searchClubs('   '), []);
  assert.equal(searchClubs('zzqxnotaclub'.repeat(3)).length, 0);
  const excluded = searchClubs(target.toLowerCase(), [target]);
  assert.ok(!excluded.includes(target));
  assert.ok(searchClubs('michigan', [], 8).length <= 8);
  const prefixes = searchClubs('michigan', [], 8);
  const firstSubstringOnly = prefixes.findIndex((n) => !n.toLowerCase().startsWith('michigan'));
  if (firstSubstringOnly >= 0) {
    assert.ok(prefixes.slice(firstSubstringOnly).every((n) => !n.toLowerCase().startsWith('michigan')));
  }
});
