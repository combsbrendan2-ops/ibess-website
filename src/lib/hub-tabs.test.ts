import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canSeeTab,
  cleanBlock,
  cleanRoleIds,
  cleanTabTitle,
  normalizeUrl,
  textParagraphs,
  visibilityLabel,
} from './hub-tabs';

test('canSeeTab: admin sees every tab, others only when listed', () => {
  assert.equal(canSeeTab(['member', 'admin'], { visible_role_ids: [] }), true);
  assert.equal(canSeeTab(['member'], { visible_role_ids: ['exec'] }), false);
  assert.equal(canSeeTab(['member', 'exec'], { visible_role_ids: ['exec'] }), true);
  assert.equal(canSeeTab([], { visible_role_ids: ['member'] }), false);
});

test('cleanTabTitle trims and limits to 40 characters', () => {
  assert.deepEqual(cleanTabTitle('  Board   resources '), { title: 'Board resources' });
  assert.ok('error' in cleanTabTitle(''));
  assert.ok('error' in cleanTabTitle('x'.repeat(41)));
  assert.ok('error' in cleanTabTitle(42));
});

test('normalizeUrl adds https and only allows http(s)', () => {
  assert.equal(normalizeUrl('forms.gle/abc'), 'https://forms.gle/abc');
  assert.equal(normalizeUrl(' http://example.com/x '), 'http://example.com/x');
  assert.equal(normalizeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeUrl('data:text/html,hi'), null);
  assert.equal(normalizeUrl('mailto:a@b.c'), null);
  assert.equal(normalizeUrl(''), null);
});

test('cleanBlock validates announcements', () => {
  assert.deepEqual(cleanBlock({ type: 'announcement', title: ' Hi ', body: ' Meeting at 6 ' }), {
    type: 'announcement',
    title: 'Hi',
    body: 'Meeting at 6',
    url: null,
  });
  assert.ok('error' in cleanBlock({ type: 'announcement', title: 'x', body: '   ' }));
  assert.ok('error' in cleanBlock({ type: 'announcement', body: 'x'.repeat(5001) }));
  assert.ok('error' in cleanBlock({ type: 'announcement', title: 'x'.repeat(121), body: 'ok' }));
  assert.ok('error' in cleanBlock({ type: 'poll', body: 'ok' }));
});

test('cleanBlock validates links and rejects unsafe URLs', () => {
  assert.deepEqual(cleanBlock({ type: 'link', title: 'Sign up', url: 'forms.gle/x', body: '' }), {
    type: 'link',
    title: 'Sign up',
    body: '',
    url: 'https://forms.gle/x',
  });
  assert.ok('error' in cleanBlock({ type: 'link', title: 'Bad', url: 'javascript:alert(1)' }));
  assert.ok('error' in cleanBlock({ type: 'link', title: '', url: 'https://a.com' }));
  assert.ok('error' in cleanBlock({ type: 'link', title: 'x'.repeat(81), url: 'https://a.com' }));
  assert.ok('error' in cleanBlock({ type: 'link', title: 'ok', url: 'https://a.com', body: 'x'.repeat(201) }));
});

test('cleanRoleIds drops admin, unknown ids and duplicates', () => {
  assert.deepEqual(cleanRoleIds(['member', 'admin', 'ghost', 'member', 'exec'], ['member', 'exec', 'admin']), [
    'member',
    'exec',
  ]);
  assert.deepEqual(cleanRoleIds('member', ['member']), []);
});

test('textParagraphs splits paragraphs, keeps line breaks, links URLs, never parses HTML', () => {
  const result = textParagraphs('Hello <script>x</script>\nsee https://a.com/x.\n\nSecond');
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], [
    { kind: 'text', value: 'Hello <script>x</script>' },
    { kind: 'br', value: '' },
    { kind: 'text', value: 'see ' },
    { kind: 'link', value: 'https://a.com/x' },
    { kind: 'text', value: '.' },
  ]);
  assert.deepEqual(result[1], [{ kind: 'text', value: 'Second' }]);
});

test('visibilityLabel summarises roles', () => {
  const roles = [
    { id: 'member', name: 'Cohort member' },
    { id: 'exec', name: 'Executive board' },
    { id: 'admin', name: 'Admin' },
  ];
  assert.equal(visibilityLabel([], roles), 'Admins only');
  assert.equal(visibilityLabel(['exec'], roles), 'Executive board');
  assert.equal(visibilityLabel(['member', 'exec'], roles), 'Everyone');
});
