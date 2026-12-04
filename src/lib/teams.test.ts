import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPositionName, cleanTeamText, positionLabel, positionRoleName, renamedRole } from './teams';

test('position role names round-trip', () => {
  const stored = positionRoleName('Finance Team', 'Lead');
  assert.equal(stored, 'Finance Team: Lead');
  assert.equal(positionLabel('Finance Team', stored), 'Lead');
});

test('renaming a team renames its base role and positions only', () => {
  assert.equal(renamedRole('Finance Team', 'Finance', 'Finance Team'), 'Finance');
  assert.equal(renamedRole('Finance Team', 'Finance', 'Finance Team: Lead'), 'Finance: Lead');
  assert.equal(renamedRole('Finance Team', 'Finance', 'Finance Team Extra'), 'Finance Team Extra');
});

test('names are cleaned and colons are dropped from positions', () => {
  assert.deepEqual(cleanPositionName('  Lead:  Analyst '), { name: 'Lead Analyst' });
  assert.ok('error' in cleanPositionName('   '));
  assert.ok('error' in cleanTeamText({ name: '' }));
  assert.deepEqual(cleanTeamText({ name: ' A   B ' }), { name: 'A B', description: undefined });
});
