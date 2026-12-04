import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeSearch } from './people-search';

test('escapeSearch drops filter and pattern characters', () => {
  assert.equal(escapeSearch('  ann,%(x)  '), 'ann x');
  assert.equal(escapeSearch("o'brien_"), 'o brien');
  assert.equal(escapeSearch('a'.repeat(100)).length, 60);
  assert.equal(escapeSearch('%%%'), '');
});
