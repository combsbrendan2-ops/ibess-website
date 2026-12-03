import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleDirectory, deletePhoto, emailHash, photoObjectKey, savePhoto } from './members-db';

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
  const uploaded = Object.fromEntries(out.map((p) => [p.email, p.has_uploaded_photo]));
  assert.deepEqual(uploaded, { 'a@umich.edu': true, 'b@umich.edu': false, 'c@umich.edu': false });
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

test('photo keys are bucket-relative: <sha256(email)[:16]>/<uuid>.<ext>', () => {
  const key = photoObjectKey(' Jo@UMich.edu ', 'image/jpeg', 'abc');
  assert.match(key, /^[0-9a-f]{16}\/abc\.jpg$/);
  assert.equal(key.split('/')[0], emailHash('jo@umich.edu'));
  assert.ok(!key.startsWith('headshots/'));
  assert.match(photoObjectKey('jo@umich.edu', 'image/webp'), /^[0-9a-f]{16}\/[0-9a-f-]{36}\.webp$/);
});

/** A tiny stand-in for the Supabase client that records calls in order. */
function fakeSupabase(opts: { photoPath: string | null; failUpsert?: boolean }) {
  const calls: string[] = [];
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: opts.photoPath ? { photo_path: opts.photoPath } : null, error: null }),
  };
  const client = {
    from: (table: string) => ({
      ...query,
      upsert: async (row: { photo_path: string }) => {
        calls.push(`upsert ${table} ${row.photo_path}`);
        return { error: opts.failUpsert ? new Error('db down') : null };
      },
      update: (row: { photo_path: string | null }) => ({
        eq: async () => {
          calls.push(`update ${table} ${row.photo_path}`);
          return { error: null };
        },
      }),
    }),
    storage: {
      from: () => ({
        upload: async (key: string) => {
          calls.push(`upload ${key}`);
          return { error: null };
        },
        remove: async (keys: string[]) => {
          calls.push(`remove ${keys.join(',')}`);
          return { error: null };
        },
        getPublicUrl: (key: string) => ({ data: { publicUrl: `https://cdn/${key}` } }),
      }),
    },
  };
  return { calls, client: client as unknown as Parameters<typeof savePhoto>[3] };
}

test('savePhoto uploads, points the profile at it, then removes the old object', async () => {
  const { calls, client } = fakeSupabase({ photoPath: 'old/1.jpg' });
  const url = await savePhoto('jo@umich.edu', Buffer.from([1]), 'image/jpeg', client);
  const key = calls[0].replace('upload ', '');
  assert.deepEqual(calls, [`upload ${key}`, `upsert member_profiles ${key}`, 'remove old/1.jpg']);
  assert.equal(url, `https://cdn/${key}`);
});

test('savePhoto keeps the old photo and drops the new object when the profile update fails', async () => {
  const { calls, client } = fakeSupabase({ photoPath: 'old/1.jpg', failUpsert: true });
  await assert.rejects(savePhoto('jo@umich.edu', Buffer.from([1]), 'image/jpeg', client));
  const key = calls[0].replace('upload ', '');
  assert.deepEqual(calls, [`upload ${key}`, `upsert member_profiles ${key}`, `remove ${key}`]);
});

test('deletePhoto clears the path before removing the object, and does nothing without one', async () => {
  const a = fakeSupabase({ photoPath: 'old/1.jpg' });
  await deletePhoto('jo@umich.edu', a.client);
  assert.deepEqual(a.calls, ['update member_profiles null', 'remove old/1.jpg']);
  const b = fakeSupabase({ photoPath: null });
  await deletePhoto('jo@umich.edu', b.client);
  assert.deepEqual(b.calls, []);
});
