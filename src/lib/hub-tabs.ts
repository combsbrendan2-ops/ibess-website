/**
 * Hub tabs: custom pages in the member hub that hold announcement and link
 * blocks. Pure helpers only (no database), so they can run anywhere and be
 * unit-tested. Database access lives in hub-tabs-db.ts.
 *
 * Visibility is an allowlist: a tab lists the role ids that can see it.
 * Admin is never stored there and always sees every tab.
 */

export const ADMIN_ROLE = 'admin';

export const MAX_TAB_TITLE = 40;
export const MAX_ANNOUNCEMENT_TITLE = 120;
export const MAX_ANNOUNCEMENT_BODY = 5000;
export const MAX_LINK_LABEL = 80;
export const MAX_LINK_URL = 2000;
export const MAX_LINK_DESCRIPTION = 200;

export type HubTab = {
  id: string;
  title: string;
  visible_role_ids: string[];
  sort_order: number;
};

export type BlockType = 'announcement' | 'link';

export type HubBlock = {
  id: string;
  /** null means the block is on Overview */
  tab_id: string | null;
  type: BlockType;
  /** Announcement title, or link label */
  title: string;
  /** Announcement body, or link description */
  body: string;
  url: string | null;
  sort_order: number;
  created_at: string;
};

export type CleanBlock = Pick<HubBlock, 'type' | 'title' | 'body' | 'url'>;

/** Can someone holding these role ids see this tab? */
export function canSeeTab(roleIds: readonly string[], tab: Pick<HubTab, 'visible_role_ids'>): boolean {
  if (roleIds.includes(ADMIN_ROLE)) return true;
  return tab.visible_role_ids.some((id) => roleIds.includes(id));
}

export function cleanTabTitle(value: unknown): { title: string; error?: undefined } | { error: string } {
  if (typeof value !== 'string') return { error: 'Give the tab a name.' };
  const title = value.trim().replace(/\s+/g, ' ');
  if (!title || title.length > MAX_TAB_TITLE) {
    return { error: `Give the tab a name of 1 to ${MAX_TAB_TITLE} characters.` };
  }
  return { title };
}

/** Add https:// when there's no scheme; return null unless the result is an http(s) URL. */
export function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return withScheme;
  } catch {
    return null;
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Validate an announcement or link from a request body. */
export function cleanBlock(input: unknown): (CleanBlock & { error?: undefined }) | { error: string } {
  const body = (input ?? {}) as Record<string, unknown>;
  if (body.type === 'announcement') {
    const title = text(body.title);
    const content = text(body.body);
    if (title.length > MAX_ANNOUNCEMENT_TITLE) {
      return { error: `Keep the title under ${MAX_ANNOUNCEMENT_TITLE} characters.` };
    }
    if (!content) return { error: 'Write the announcement before posting it.' };
    if (content.length > MAX_ANNOUNCEMENT_BODY) {
      return { error: `Keep the announcement under ${MAX_ANNOUNCEMENT_BODY} characters.` };
    }
    return { type: 'announcement', title, body: content, url: null };
  }
  if (body.type === 'link') {
    const title = text(body.title);
    const description = text(body.body);
    const rawUrl = text(body.url);
    if (!title || title.length > MAX_LINK_LABEL) {
      return { error: `Give the link a label of 1 to ${MAX_LINK_LABEL} characters.` };
    }
    if (description.length > MAX_LINK_DESCRIPTION) {
      return { error: `Keep the description under ${MAX_LINK_DESCRIPTION} characters.` };
    }
    const url = rawUrl.length <= MAX_LINK_URL ? normalizeUrl(rawUrl) : null;
    if (!url) return { error: 'Enter a web address that starts with http:// or https://.' };
    return { type: 'link', title, body: description, url };
  }
  return { error: 'Choose an announcement or a link.' };
}

/** Keep known, non-admin role ids, once each, in the order given. */
export function cleanRoleIds(value: unknown, known: readonly string[]): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const id of value) {
    if (typeof id !== 'string' || id === ADMIN_ROLE || !known.includes(id) || out.includes(id)) continue;
    out.push(id);
  }
  return out;
}

export type TextPart = { kind: 'text' | 'link' | 'br'; value: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/;

function linkify(line: string, parts: TextPart[]) {
  let last = 0;
  for (const match of line.matchAll(URL_PATTERN)) {
    let url = match[0];
    const trailing = url.match(TRAILING_PUNCTUATION)?.[0] ?? '';
    if (trailing) url = url.slice(0, -trailing.length);
    const start = match.index ?? 0;
    if (start > last) parts.push({ kind: 'text', value: line.slice(last, start) });
    parts.push({ kind: 'link', value: url });
    last = start + url.length;
  }
  if (last < line.length) parts.push({ kind: 'text', value: line.slice(last) });
}

/**
 * Split plain text into paragraphs (blank lines) of parts: text, links for
 * http(s) URLs, and line breaks. Rendered as React elements, never as HTML.
 */
export function textParagraphs(input: string): TextPart[][] {
  return input
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((paragraph) => {
      const parts: TextPart[] = [];
      paragraph.split('\n').forEach((line, i) => {
        if (i > 0) parts.push({ kind: 'br', value: '' });
        linkify(line, parts);
      });
      return parts;
    });
}

/** Short description of who can see a tab, for lists and badges. */
export function visibilityLabel(ids: readonly string[], roles: readonly { id: string; name: string }[]): string {
  const others = roles.filter((r) => r.id !== ADMIN_ROLE);
  const visible = others.filter((r) => ids.includes(r.id));
  if (visible.length === 0) return 'Admins only';
  if (visible.length === others.length) return 'Everyone';
  if (visible.length === 1) return visible[0].name;
  return `${visible.length} roles`;
}
