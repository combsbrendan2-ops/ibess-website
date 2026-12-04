import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PANELS, defaultsFor, firstVisibleHref, visiblePanels } from './panels';
import { PERMISSIONS, normalizePermissions } from './roles';

test('every panel names real permissions', () => {
  for (const panel of PANELS) {
    assert.ok(panel.view in PERMISSIONS, panel.id);
    for (const d of panel.details) assert.ok(d in PERMISSIONS, `${panel.id}:${d}`);
  }
});

test('visiblePanels follows the view permission', () => {
  assert.deepEqual(visiblePanels(['hub.access']), []);
  assert.deepEqual(visiblePanels(['view.calendar']).map((p) => p.id), ['calendar']);
  const board = visiblePanels(normalizePermissions(['roster.edit', 'applications.review', 'calendar.edit'])).map((p) => p.id);
  assert.ok(board.includes('applications') && board.includes('members') && board.includes('calendar'));
  assert.ok(!board.includes('roles'));
});

test('abilities imply the panel they live in', () => {
  assert.ok(normalizePermissions(['calendar.edit']).includes('view.calendar'));
  assert.ok(normalizePermissions(['roster.edit']).includes('view.members'));
  assert.ok(normalizePermissions(['teams.manage']).includes('view.teams'));
  assert.ok(normalizePermissions(['scheduling.manage']).includes('view.scheduling'));
});

test('firstVisibleHref skips hidden panels and never loops', () => {
  assert.equal(firstVisibleHref(['view.calendar'], []), '/hub/calendar');
  assert.equal(firstVisibleHref([], [{ id: 't1' }]), '/hub/tabs/t1');
  assert.equal(firstVisibleHref([], []), '/hub/profile');
  // Board tools alone don't count as a landing page
  assert.equal(firstVisibleHref(['roles.manage'], []), '/hub/profile');
});

test('defaultsFor only hands out what the actor holds', () => {
  const out = defaultsFor(['hub.access', 'view.calendar']);
  assert.deepEqual(out, ['hub.access', 'view.calendar']);
});

test('every permission lives in a panel (or is the hub gate), so the editor never hides one', async () => {
  const { ALL_PERMISSIONS } = await import('./roles');
  const covered = new Set<string>(['hub.access']);
  for (const p of PANELS) {
    covered.add(p.view);
    for (const d of p.details) covered.add(d);
  }
  assert.deepEqual(ALL_PERMISSIONS.filter((p) => !covered.has(p)), []);
});
