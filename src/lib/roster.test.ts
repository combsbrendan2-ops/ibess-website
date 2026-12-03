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

test('cleanRosterEdit accepts a grade level from the list, or clears it', () => {
  assert.deepEqual(cleanRosterEdit({ grade_level: 'Junior' }), { grade_level: 'Junior' });
  assert.deepEqual(cleanRosterEdit({ grade_level: null }), { grade_level: null });
  assert.deepEqual(cleanRosterEdit({ grade_level: '' }), { grade_level: null });
  assert.ok('error' in cleanRosterEdit({ grade_level: 'Postdoc' }));
});

test('cleanRosterEdit leaves fields that were not sent alone', () => {
  assert.deepEqual(cleanRosterEdit({ grade_level: 'Senior' }), { grade_level: 'Senior' });
  assert.deepEqual(cleanRosterEdit({}), {});
});
