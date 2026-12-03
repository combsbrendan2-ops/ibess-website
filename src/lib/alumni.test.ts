import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heldRoleIds, isAlumni } from './alumni';

test('isAlumni flips on June 1 of the grad year', () => {
  assert.equal(isAlumni(2026, null, new Date('2026-05-31T12:00:00Z')), false);
  assert.equal(isAlumni(2026, null, new Date('2026-06-01T12:00:00Z')), true);
  assert.equal(isAlumni(null, null, new Date('2030-01-01')), false);
});

test('overrides win', () => {
  assert.equal(isAlumni(2020, 'member', new Date('2026-12-03')), false);
  assert.equal(isAlumni(2030, 'alumni', new Date('2026-12-03')), true);
});

test('heldRoleIds swaps member for alumni and keeps board roles', () => {
  assert.deepEqual([...heldRoleIds({ onRoster: true, alumni: true, assigned: ['exec'], isAdminEmail: false })].sort(), ['alumni', 'exec']);
  assert.deepEqual([...heldRoleIds({ onRoster: true, alumni: false, assigned: [], isAdminEmail: false })], ['member']);
  assert.deepEqual([...heldRoleIds({ onRoster: false, alumni: false, assigned: [], isAdminEmail: true })], ['admin']);
});
