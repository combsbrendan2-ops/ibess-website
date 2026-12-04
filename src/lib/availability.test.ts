import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findWindows, mergeIntervals, validateRange } from './availability';
import { zonedToInstant } from './calendar/time';

const TZ = 'America/Detroit';
const at = (date: string, h: number, m = 0) => zonedToInstant(date, h, m, TZ);

const base = {
  fromDate: '2026-12-07',
  toDate: '2026-12-07',
  durationMinutes: 60,
  startHour: 9,
  endHour: 17,
  timeZone: TZ,
};

test('mergeIntervals joins overlapping and touching blocks', () => {
  assert.deepEqual(
    mergeIntervals([
      { start: 5, end: 10 },
      { start: 1, end: 3 },
      { start: 3, end: 4 },
      { start: 8, end: 12 },
    ]),
    [
      { start: 1, end: 4 },
      { start: 5, end: 12 },
    ]
  );
});

test('everyone free all day gives one window across the day', () => {
  const out = findWindows({ ...base, busy: { a: [], b: [] } });
  assert.equal(out.length, 1);
  assert.equal(out[0].start, at('2026-12-07', 9));
  assert.equal(out[0].end, at('2026-12-07', 17));
  assert.deepEqual(out[0].busy, []);
});

test('busy blocks split the day and a meeting must fit between them', () => {
  const out = findWindows({
    ...base,
    busy: {
      a: [{ start: at('2026-12-07', 10), end: at('2026-12-07', 12) }],
      b: [{ start: at('2026-12-07', 13), end: at('2026-12-07', 16, 30) }],
    },
  });
  const allFree = out.filter((w) => w.busy.length === 0);
  // 9–10 (a free until 10), 12–13, 16:30–17 is too short for 60 min
  assert.deepEqual(
    allFree.map((w) => [w.start, w.end]).sort((x, y) => x[0] - y[0]),
    [
      [at('2026-12-07', 9), at('2026-12-07', 10)],
      [at('2026-12-07', 12), at('2026-12-07', 13)],
    ]
  );
});

test('near misses are returned after full matches and name who is busy', () => {
  const out = findWindows({
    ...base,
    busy: {
      a: [{ start: at('2026-12-07', 9), end: at('2026-12-07', 17) }],
      b: [],
      c: [],
    },
  });
  assert.equal(out[0].free.length, 2);
  assert.deepEqual(out[0].busy, ['a']);
});

test('notBefore skips the past', () => {
  const out = findWindows({ ...base, busy: { a: [] }, notBefore: at('2026-12-07', 14) });
  assert.equal(out[0].start, at('2026-12-07', 14));
});

test('validateRange catches bad requests', () => {
  assert.match(validateRange({ ...base, toDate: '2026-12-01' })!, /end date/);
  assert.match(validateRange({ ...base, toDate: '2027-03-01' })!, /at most/);
  assert.match(validateRange({ ...base, durationMinutes: 5 })!, /Meetings can be/);
  assert.match(validateRange({ ...base, startHour: 12, endHour: 12 })!, /latest time/);
  assert.equal(validateRange(base), null);
});
