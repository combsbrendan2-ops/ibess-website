import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewAccess, resolvePreview } from './preview';
import type { Role } from './roles';

const member: Role = { id: 'member', name: 'Cohort member', description: '', permissions: ['hub.access', 'elections.participate'], is_system: true, sort_order: 0 };
const editor: Role = { id: 'editor', name: 'Editor', description: '', permissions: ['calendar.edit'], is_system: false, sort_order: 10 };
const admin: Role = { id: 'admin', name: 'Admin', description: '', permissions: [], is_system: true, sort_order: -1 };
const alumni: Role = { id: 'alumni', name: 'Alumni', description: '', permissions: ['hub.access'], is_system: true, sort_order: 1 };
const roles = [admin, member, alumni, editor];

test('previewAccess gives the role plus Member', () => {
  const access = previewAccess(roles, 'editor');
  assert.ok(access);
  assert.deepEqual(access.roleIds, ['member', 'editor']);
  assert.ok(access.permissions.includes('calendar.edit'));
  assert.ok(access.permissions.includes('hub.access'));
  assert.ok(!access.permissions.includes('roles.manage'));
});

test('previewAccess for Member alone', () => {
  const access = previewAccess(roles, 'member');
  assert.ok(access);
  assert.deepEqual(access.roleIds, ['member']);
  assert.ok(!access.permissions.includes('calendar.edit'));
});

test('previewAccess rejects admin', () => {
  assert.equal(previewAccess(roles, 'admin'), null);
});

test('previewAccess rejects unknown ids', () => {
  assert.equal(previewAccess(roles, 'deleted-role'), null);
});

test('resolvePreview ignores non-admins', () => {
  assert.equal(resolvePreview(false, 'editor', roles), null);
});

test('resolvePreview ignores an empty cookie', () => {
  assert.equal(resolvePreview(true, undefined, roles), null);
  assert.equal(resolvePreview(true, '', roles), null);
});

test('resolvePreview returns name and access', () => {
  const preview = resolvePreview(true, 'editor', roles);
  assert.ok(preview);
  assert.equal(preview.roleId, 'editor');
  assert.equal(preview.roleName, 'Editor');
  assert.deepEqual(preview.access.roleIds, ['member', 'editor']);
});

test('previewAccess for Alumni gives alumni access without Member', () => {
  const access = previewAccess(roles, 'alumni');
  assert.ok(access);
  assert.deepEqual(access.roleIds, ['alumni']);
  assert.ok(access.permissions.includes('hub.access'));
  assert.ok(!access.permissions.includes('elections.participate'));
});

test('previewAccess for Member does not include Alumni', () => {
  const access = previewAccess(roles, 'member');
  assert.ok(access);
  assert.ok(!access.roleIds.includes('alumni'));
});

test('previewAccess for another role does not include Alumni', () => {
  const access = previewAccess(roles, 'editor');
  assert.ok(access);
  assert.ok(!access.roleIds.includes('alumni'));
});
