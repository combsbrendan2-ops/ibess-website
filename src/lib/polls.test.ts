import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allSlotKeys,
  bestWindows,
  cleanPollShape,
  cleanSlots,
  datesInRange,
  mergeDefaults,
  prefillFromDefaults,
  slotCounts,
  slotTimes,
  type Poll,
} from './polls';
import { zonedToInstant } from './calendar/time';

// 2026-12-07 is a Monday, 2026-12-08 a Tuesday, 2026-12-14 the next Monday
const poll: Poll = {
  id: 'p',
  title: 't',
  description: '',
  dates: ['2026-12-07', '2026-12-08'],
  startHour: 9,
  endHour: 11,
  timeZone: 'America/Detroit',
  teamId: null,
  closed: false,
  createdAt: '',
};

test('slot times step by 30 minutes inside the window', () => {
  assert.deepEqual(slotTimes(poll), ['09:00', '09:30', '10:00', '10:30']);
  assert.equal(allSlotKeys(poll).length, 8);
});

test('cleanSlots drops anything that is not a slot of the poll', () => {
  assert.deepEqual(cleanSlots(poll, ['2026-12-07T09:00', '2026-12-07T09:00', '2026-12-09T09:00', 5, '2026-12-07T11:00']), ['2026-12-07T09:00']);
});

test('datesInRange keeps chosen weekdays', () => {
  assert.deepEqual(datesInRange('2026-12-07', '2026-12-14', [1]), ['2026-12-07', '2026-12-14']);
  assert.deepEqual(datesInRange('2026-12-07', '2026-12-09', [1, 2, 3]), ['2026-12-07', '2026-12-08', '2026-12-09']);
});

test('cleanPollShape validates dates, hours and zone', () => {
  assert.ok('error' in cleanPollShape({ dates: [], startHour: 9, endHour: 17, timeZone: 'America/Detroit' }));
  assert.ok('error' in cleanPollShape({ dates: ['2026-12-07'], startHour: 17, endHour: 9, timeZone: 'America/Detroit' }));
  assert.ok('error' in cleanPollShape({ dates: ['2026-12-07'], startHour: 9, endHour: 17, timeZone: 'Nope/Nowhere' }));
  const ok = cleanPollShape({ dates: ['2026-12-08', '2026-12-07', '2026-12-07'], startHour: 9, endHour: 17, timeZone: 'America/Detroit' });
  assert.deepEqual('dates' in ok && ok.dates, ['2026-12-07', '2026-12-08']);
});

test('saved weekly pattern pre-fills a later poll on other dates', () => {
  const saved = ['1-09:00', '1-09:30', '2-10:00'];
  const later = { ...poll, dates: ['2026-12-14', '2026-12-15'] };
  assert.deepEqual(prefillFromDefaults(saved, later), ['2026-12-14T09:00', '2026-12-14T09:30', '2026-12-15T10:00']);
});

test('merging keeps weekdays this poll does not cover and replaces the ones it does', () => {
  const existing = ['1-09:00', '3-10:00', '3-09:00'];
  // Poll covers Mon and Tue 9–11; they picked only Tue 10:00
  const merged = mergeDefaults(existing, poll, ['2026-12-08T10:00']);
  assert.deepEqual(merged, ['2-10:00', '3-09:00', '3-10:00']);
});

test('merging follows the majority when a weekday appears twice', () => {
  const twoMondays = { ...poll, dates: ['2026-12-07', '2026-12-14'] };
  assert.deepEqual(mergeDefaults([], twoMondays, ['2026-12-07T09:00', '2026-12-14T09:00', '2026-12-07T09:30']), ['1-09:00', '1-09:30']);
  assert.ok(!mergeDefaults([], twoMondays, ['2026-12-07T10:00']).includes('1-10:30'));
});

test('slotCounts lists who is free in each slot', () => {
  const counts = slotCounts(poll, { a: ['2026-12-07T09:00'], b: ['2026-12-07T09:00', '2026-12-07T09:30'] });
  assert.deepEqual(counts['2026-12-07T09:00'].sort(), ['a', 'b']);
  assert.deepEqual(counts['2026-12-07T09:30'], ['b']);
  assert.deepEqual(counts['2026-12-08T10:00'], []);
});

test('bestWindows finds the stretch everyone marked free', () => {
  const out = bestWindows(
    poll,
    {
      a: ['2026-12-07T09:30', '2026-12-07T10:00', '2026-12-07T10:30', '2026-12-08T09:00'],
      b: ['2026-12-07T09:00', '2026-12-07T09:30', '2026-12-07T10:00'],
    },
    60
  );
  const best = out[0];
  assert.deepEqual(best.busy, []);
  assert.equal(best.start, zonedToInstant('2026-12-07', 9, 30, 'America/Detroit'));
  assert.equal(best.end, zonedToInstant('2026-12-07', 10, 30, 'America/Detroit'));
});

test('bestWindows with no answers is empty', () => {
  assert.deepEqual(bestWindows(poll, {}, 60), []);
});
