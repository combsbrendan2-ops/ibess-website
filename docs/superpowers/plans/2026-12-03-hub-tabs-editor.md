# Hub Tabs Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let people with "Edit hub tabs" create custom hub tabs holding announcement and link blocks, post blocks on Overview, and choose per role which tabs are visible.

**Architecture:** Two Supabase tables (`hub_tabs` with a `visible_role_ids` allowlist, `hub_blocks` with nullable `tab_id` = Overview). Pure logic (validation, visibility, text→linkified paragraphs) lives in `src/lib/hub-tabs.ts` and is unit-tested with Node's test runner; DB access in `src/lib/hub-tabs-db.ts`. Route handlers under `/api/admin/hub-tabs` and `/api/admin/hub-blocks`; editor client component; member page `/hub/tabs/[id]`.

**Tech Stack:** Next.js 15 App Router, NextAuth 4, Supabase, Tailwind 4, @dnd-kit/sortable, `node --test` via `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-03-hub-tabs-editor-design.md`

## Global Constraints

- Permission id `hub.tabs.edit`, label "Edit hub tabs", group `Hub content`, implies `['hub.access']`.
- Limits: tab title 1–40; announcement title ≤120, body 1–5000; link label 1–80, URL http/https ≤2000, description ≤200.
- Admin (`admin`) is never stored in `visible_role_ids` and always sees every tab.
- New tab defaults to every existing role except Admin. New blocks inserted at top (lowest sort_order).
- Never `dangerouslySetInnerHTML` for block text.
- Hidden or missing tab → `notFound()` (identical response).
- Schema re-runnable.

## Review Focus

1. Member opens `/hub/tabs/<id>` of a board-only tab → 404, not content. (Task 4 check in `getVisibleTab`.)
2. Link URL `javascript:alert(1)` or `data:` → rejected with 400. (Task 1 test.)
3. Deleting a role leaves its id in `visible_role_ids` → strip it. (Task 3.)
4. `visibleRoleIds` containing `admin` or unknown ids → filtered out. (Task 1 test via `cleanRoleIds`.)
5. Body text with `<script>` → shown as literal text. (Task 1 test: linkify returns strings/link parts only.)

---

### Task 1: Pure helpers + permission

**Files:** Create `src/lib/hub-tabs.ts`, `src/lib/hub-tabs.test.ts`; Modify `src/lib/roles.ts`, `package.json` (script `"test": "node --import tsx --test src/**/*.test.ts"`).

**Produces:**
- types `HubTab {id,title,visible_role_ids:string[],sort_order}`, `HubBlock {id,tab_id:string|null,type:'announcement'|'link',title,body,url:string|null,sort_order,created_at}`
- `canSeeTab(roleIds: readonly string[], tab: Pick<HubTab,'visible_role_ids'>): boolean`
- `cleanTabTitle(v: unknown): {error}|{title}`
- `cleanBlock(body: unknown): {error}|{type,title,body,url}`
- `normalizeUrl(raw: string): string|null` (prepend `https://` if no scheme; null unless http/https)
- `cleanRoleIds(v: unknown, known: string[]): string[]` (dedupe, drop admin + unknown)
- `textParagraphs(text: string): Array<Array<{kind:'text'|'link'|'br', value:string}>>`
- `visibilityLabel(ids: string[], roles: {id,name}[]): string` ("Everyone" if all non-admin roles, "Admins only" if empty, single role name, else "N roles")

- [ ] Tests: canSeeTab (admin sees empty tab; member sees only when listed); cleanBlock rejects `javascript:` and empty body; normalizeUrl adds https; cleanRoleIds drops admin/unknown/dupes; textParagraphs splits on blank lines, keeps `<script>` as text kind, extracts link; length limits.
- [ ] Run `npm test` → fail; implement; pass.
- [ ] Add permission to `roles.ts` (`Permission`, `PERMISSIONS`, `PERMISSION_GROUPS` incl. 'Hub content', `group` union).
- [ ] Commit.

### Task 2: Schema, session role ids, DB helpers

**Files:** Modify `supabase/schema.sql`, `src/lib/auth.ts`, `src/types/next-auth.d.ts`, `src/lib/session.ts`; Create `src/lib/hub-tabs-db.ts`.

**Produces:** `CurrentUser.roleIds: string[]`; `listTabs()`, `listBlocks(tabId?: string|null)`, `listAllBlocks()`, `visibleTabsFor(roleIds)`, `getVisibleTab(id, roleIds): HubTab|null`, `reorder(table, ids)`.

- [ ] Add tables per spec + RLS + `hub.tabs.edit` to admin seed array; also an `update roles set permissions = array_append(...) where id='admin' and not 'hub.tabs.edit' = any(permissions)`.
- [ ] Thread `roleIds` through jwt/session/types/`getCurrentUser` (dev login too).
- [ ] `npx tsc --noEmit` passes. Commit.

### Task 3: API routes

**Files:** Create `src/app/api/admin/hub-tabs/route.ts` (GET, POST), `hub-tabs/[id]/route.ts` (PATCH, DELETE), `hub-tabs/order/route.ts` (PUT), `src/app/api/admin/hub-blocks/route.ts` (POST), `hub-blocks/[id]/route.ts` (PATCH, DELETE), `hub-blocks/order/route.ts` (PUT). Modify `src/app/api/admin/roles/route.ts`, `roles/[id]/route.ts`.

All require `hub.tabs.edit`, audit, return `{tabs, blocks, roles}` (`roles` as `{id,name}[]`). Roles GET adds `tabs`; roles POST/PATCH accept `tabIds` (403 unless `hub.tabs.edit` when it changes anything); roles DELETE strips id from tabs.

- [ ] Implement; `npx tsc --noEmit` and `npm run lint` pass. Commit.

### Task 4: Member-facing rendering

**Files:** Create `src/components/hub/HubBlocks.tsx`, `src/app/hub/tabs/[id]/page.tsx`; Modify `src/app/hub/layout.tsx`, `src/components/hub/HubNav.tsx`, `src/app/hub/page.tsx`.

- [ ] `HubBlocks({blocks})` server component renders via `textParagraphs`.
- [ ] Layout loads `visibleTabsFor(user.roleIds)` (catch errors → []), passes `tabs` to HubNav; HubNav lists them after Board elections and adds "Hub tabs" → `/hub/admin/tabs` under Board tools with `hub.tabs.edit`.
- [ ] Overview renders Overview blocks above grid.
- [ ] Commit.

### Task 5: Editor page

**Files:** Create `src/app/hub/admin/tabs/page.tsx`, `src/components/hub/admin/HubTabsEditor.tsx`, `src/components/hub/admin/BlockForm.tsx`.

- [ ] Implement per spec "Editor" section (dnd-kit sortable list of tabs and blocks, inline title, Visible-to checkboxes, add forms at top, confirm on tab delete).
- [ ] Commit.

### Task 6: Roles page "Hub tabs" section + README

**Files:** Modify `src/components/hub/admin/RolesManager.tsx`, `README.md`.

- [ ] Draft gets `tabIds`; section per spec; send `tabIds` only if the viewer has `hub.tabs.edit`.
- [ ] README: feature bullet + permission row.
- [ ] `npm test && npx tsc --noEmit && npm run lint && npm run build`. Browser smoke test with dev login if DB available. Commit, push.
