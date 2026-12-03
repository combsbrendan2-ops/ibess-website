import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRosterEdit } from './roster';

test('cleanRosterEdit refuses email changes', () => {
  assert.ok('error' in cleanRosterEdit({ email: 'new@umich.edu', name: 'Jo' }));
});

test('cleanRosterEdit trims and collapses the name, and allows a blank name', () => {
  assert.deepEqual(cleanRosterEdit({ name: '  Jordan   Lee ' }), { name: 'Jordan Lee' });
  assert.deepEqual(cleanRosterEdit({ name: '   ' }), { name: '' });
  assert.ok('error' in cleanRosterEdit({ name: 'x'.repeat(81) }));
  assert.ok('error' in cleanRosterEdit({ name: 42 }));
});

const NOW = new Date('2026-12-03T00:00:00Z');

test('cleanRosterEdit accepts a class year within range, or clears it', () => {
  assert.deepEqual(cleanRosterEdit({ grad_year: 2028 }, NOW), { grad_year: 2028 });
  assert.deepEqual(cleanRosterEdit({ grad_year: null }, NOW), { grad_year: null });
  assert.deepEqual(cleanRosterEdit({ grad_year: '' }, NOW), { grad_year: null });
  assert.deepEqual(cleanRosterEdit({ grad_year: '2027' }, NOW), { grad_year: 2027 });
  assert.ok('error' in cleanRosterEdit({ grad_year: 2035 }, NOW));
  assert.ok('error' in cleanRosterEdit({ grad_year: 2017 }, NOW));
  assert.ok('error' in cleanRosterEdit({ grad_year: 2027.5 }, NOW));
  assert.ok('error' in cleanRosterEdit({ grad_year: 'Junior' }, NOW));
});

test('cleanRosterEdit leaves fields that were not sent alone', () => {
  assert.deepEqual(cleanRosterEdit({ grad_year: 2027 }, NOW), { grad_year: 2027 });
  assert.deepEqual(cleanRosterEdit({}), {});
});
