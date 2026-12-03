import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleDirectory } from './members-db';

const NOW = new Date('2026-12-03T00:00:00Z');
const photoUrl = (path: string) => `https://cdn/${path}`;

const base = { users: [], profiles: [], experiences: [] };

test('name falls back users.name, roster.name, then email', () => {
  const out = assembleDirectory(
    {
      ...base,
      roster: [
        { email: 'a@umich.edu', name: 'Roster A', grad_year: 2028, alumni_override: null },
        { email: 'b@umich.edu', name: 'Roster B', grad_year: 2028, alumni_override: null },
        { email: 'c@umich.edu', name: '', grad_year: 2028, alumni_override: null },
      ],
      users: [{ email: 'a@umich.edu', name: 'Google A', image: null }],
    },
    photoUrl,
    NOW,
  );
  const byEmail = Object.fromEntries(out.map((p) => [p.email, p.name]));
  assert.equal(byEmail['a@umich.edu'], 'Google A');
  assert.equal(byEmail['b@umich.edu'], 'Roster B');
  assert.equal(byEmail['c@umich.edu'], 'c@umich.edu');
});

test('an uploaded photo beats the Google image', () => {
  const out = assembleDirectory(
    {
      ...base,
      roster: [
        { email: 'a@umich.edu', name: 'A', grad_year: 2028, alumni_override: null },
        { email: 'b@umich.edu', name: 'B', grad_year: 2028, alumni_override: null },
        { email: 'c@umich.edu', name: 'C', grad_year: 2028, alumni_override: null },
      ],
      users: [
        { email: 'a@umich.edu', name: 'A', image: 'https://g/a.png' },
        { email: 'b@umich.edu', name: 'B', image: 'https://g/b.png' },
      ],
      profiles: [{ email: 'a@umich.edu', photo_path: 'a.jpg' }],
    },
    photoUrl,
    NOW,
  );
  const by = Object.fromEntries(out.map((p) => [p.email, p.photo_url]));
  assert.equal(by['a@umich.edu'], 'https://cdn/a.jpg');
  assert.equal(by['b@umich.edu'], 'https://g/b.png');
  assert.equal(by['c@umich.edu'], null);
});

test('experiences are current first, then by sort_order', () => {
  const out = assembleDirectory(
    {
      ...base,
      roster: [{ email: 'a@umich.edu', name: 'A', grad_year: 2028, alumni_override: null }],
      experiences: [
        { id: '1', email: 'a@umich.edu', kind: 'job', company: 'Old', role: 'r', term: '', is_current: false, sort_order: 0 },
        { id: '2', email: 'a@umich.edu', kind: 'job', company: 'Now2', role: 'r', term: '', is_current: true, sort_order: 2 },
        { id: '3', email: 'a@umich.edu', kind: 'internship', company: 'Now1', role: 'r', term: '', is_current: true, sort_order: 1 },
        { id: '4', email: 'a@umich.edu', kind: 'job', company: 'Old2', role: 'r', term: '', is_current: false, sort_order: 1 },
      ],
    },
    photoUrl,
    NOW,
  );
  assert.deepEqual(out[0].experiences.map((e) => e.company), ['Now1', 'Now2', 'Old', 'Old2']);
});

test('sorts members by grad year (nulls last) then name, then alumni by grad year descending', () => {
  const r = (email: string, name: string, grad_year: number | null, alumni_override: 'alumni' | 'member' | null = null) => ({
    email, name, grad_year, alumni_override,
  });
  const out = assembleDirectory(
    {
      ...base,
      roster: [
        r('z@umich.edu', 'Zed', null),
        r('b@umich.edu', 'Bea', 2028),
        r('a@umich.edu', 'Al', 2028),
        r('c@umich.edu', 'Cy', 2027),
        r('o1@umich.edu', 'Old1', 2020),
        r('o2@umich.edu', 'Old2', 2025),
        r('f@umich.edu', 'Forced', 2030, 'alumni'),
        r('m@umich.edu', 'Stays', 2020, 'member'),
      ],
    },
    photoUrl,
    NOW,
  );
  assert.deepEqual(
    out.map((p) => p.email),
    ['m@umich.edu', 'c@umich.edu', 'a@umich.edu', 'b@umich.edu', 'z@umich.edu', 'f@umich.edu', 'o2@umich.edu', 'o1@umich.edu'],
  );
  assert.equal(out.find((p) => p.email === 'o1@umich.edu')?.alumni, true);
  assert.equal(out.find((p) => p.email === 'm@umich.edu')?.alumni, false);
});

test('profile fields default to empty and hidden to false', () => {
  const [p] = assembleDirectory(
    { ...base, roster: [{ email: 'a@umich.edu', name: 'A', grad_year: null, alumni_override: null }] },
    photoUrl,
    NOW,
  );
  assert.deepEqual(p.majors, []);
  assert.equal(p.linkedin_url, '');
  assert.equal(p.show_email, true);
  assert.equal(p.hidden, false);
  assert.equal(p.alumni_override, null);
});
