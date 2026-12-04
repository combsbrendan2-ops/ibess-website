import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTeamRoleName, cleanTeamText, renamedRole, teamRoleLabel, teamRoleName } from './teams';

test('team role names round-trip', () => {
  const stored = teamRoleName('Finance Team', 'Lead');
  assert.equal(stored, 'Finance Team: Lead');
  assert.equal(teamRoleLabel('Finance Team', stored), 'Lead');
});

test('renaming a team renames its base role and its roles only', () => {
  assert.equal(renamedRole('Finance Team', 'Finance', 'Finance Team'), 'Finance');
  assert.equal(renamedRole('Finance Team', 'Finance', 'Finance Team: Lead'), 'Finance: Lead');
  assert.equal(renamedRole('Finance Team', 'Finance', 'Finance Team Extra'), 'Finance Team Extra');
});

test('names are cleaned and colons are dropped from team roles', () => {
  assert.deepEqual(cleanTeamRoleName('  Lead:  Analyst '), { name: 'Lead Analyst' });
  assert.ok('error' in cleanTeamRoleName('   '));
  assert.ok('error' in cleanTeamText({ name: '' }));
  assert.deepEqual(cleanTeamText({ name: ' A   B ' }), { name: 'A B', description: undefined });
});
