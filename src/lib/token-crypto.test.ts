import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decryptToken, encryptToken, signState, verifyState } from './token-crypto';

process.env.NEXTAUTH_SECRET = 'test-secret';

test('tokens round-trip and are not stored in the clear', () => {
  const stored = encryptToken('1//refresh-token');
  assert.ok(!stored.includes('refresh-token'));
  assert.equal(decryptToken(stored), '1//refresh-token');
  assert.notEqual(encryptToken('x'), encryptToken('x'));
});

test('tampered tokens are rejected', () => {
  const parts = encryptToken('abc').split('.');
  parts[3] = Buffer.from('zzzz').toString('base64url');
  assert.throws(() => decryptToken(parts.join('.')));
});

test('state names the person and expires', () => {
  const now = 1_000_000;
  const state = signState('a@umich.edu', 1000, now);
  assert.equal(verifyState(state, now + 500), 'a@umich.edu');
  assert.equal(verifyState(state, now + 1500), null);
});

test('altered state is rejected', () => {
  const state = signState('a@umich.edu');
  const [payload, sig] = state.split('.');
  const forged = Buffer.from(JSON.stringify({ email: 'boss@umich.edu', exp: Date.now() + 1e6 })).toString('base64url');
  assert.equal(verifyState(`${forged}.${sig}`), null);
  assert.equal(verifyState(`${payload}.bad`), null);
});
