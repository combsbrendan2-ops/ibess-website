# Hub tabs editor — design

Date: 2026-12-03
Status: draft, awaiting approval

## Intent

The board needs a way to talk to the cohort inside the member hub without a
code change: post announcements and share links (sign-up forms, Drive folders,
etc.), organised into tabs they create themselves. Some tabs are for the board
only, so each tab's visibility is set per role.

## Goals

- People with a new **Edit hub tabs** permission can create, rename, reorder and
  delete custom tabs in the member hub.
- Each custom tab holds an ordered list of **blocks**. Two block types:
  - **Announcement**: title (optional), body text, posted date.
  - **Link**: label, URL, optional one-line description.
- The **Overview** tab also takes blocks. They appear above its existing panels
  (elections, roster), visible to everyone who can open the hub.
- Each custom tab is visible to a chosen set of roles. This is editable in two
  places that change the same data:
  - the **Roles** page: each role gets a "Hub tabs" section with a checkbox per tab;
  - the **tab editor**: a "Visible to" control listing roles.
- Visible custom tabs appear in the hub side menu (`HubNav`), after Overview and
  Board elections, in the order the editor set.

## Non-goals

- Rich text / formatting toolbar, images, file uploads, embeds.
- Block types beyond announcement and link.
- Editing or hiding the built-in pages (Overview's own panels, Board elections,
  board tools). Overview itself can't be hidden or deleted.
- Per-block visibility (visibility is per tab only).
- Scheduling, expiry, drafts/versions, notifications or email.

## Anti-goals (would count as failure even if it "works")

- A board-only tab becoming visible to a role nobody meant to grant it
  (e.g. a newly created role). Hence an allowlist, not a denylist.
- Any path for stored HTML/script to render: text is always escaped.
- Members able to discover hidden tabs (by URL guessing or the API) — the
  server must check visibility, not just the menu.

## Constraints (from the existing project)

- Next.js App Router, server components + route handlers, Supabase via the
  service role key only (`src/lib/supabase.ts`), RLS on with no policies.
- Schema lives in `supabase/schema.sql`, must stay safe to re-run
  (`create table if not exists`, `on conflict do nothing`).
- Permissions are fixed in code (`src/lib/roles.ts`); roles are data. Built-in
  `admin` always has every permission; `member` is held by everyone on the roster.
- API routes use `requireUser(permission)` and `audit(...)`
  (`src/lib/session.ts`, `src/lib/audit.ts`). Client calls go through
  `api()` (`src/lib/api-client.ts`); UI uses the primitives in
  `src/components/hub/ui.tsx`. Follow those patterns.
- Access is recomputed on every request in the NextAuth `jwt` callback via
  `loadAccess`. The session today carries `roleNames` and `permissions` but
  **not role IDs**; visibility checks need role IDs.
- `@dnd-kit/core` + `@dnd-kit/sortable` are already installed.

## Approaches considered

- **A. Tables for tabs and blocks; each tab stores the roles allowed to see it
  (allowlist).** New tab → every existing role ticked. Role created later →
  sees no custom tabs until ticked. **Chosen**: safe default for board-only
  content, same cost as B.
- **B. Same, but each tab stores roles it's hidden from (denylist).** Matches
  "revoke" wording and new roles see everything — but a future role silently
  sees board-only tabs. Rejected.
- **C. Whole hub layout as one JSON document.** Quickest, but concurrent edits
  overwrite each other and per-role checks get messy. Rejected.

## Design

### Data (`supabase/schema.sql`)

```sql
create table if not exists hub_tabs (
  id               uuid primary key default gen_random_uuid(),
  title            text not null,
  visible_role_ids text[] not null default '{}',
  sort_order       integer not null default 0,
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists hub_blocks (
  id          uuid primary key default gen_random_uuid(),
  tab_id      uuid references hub_tabs(id) on delete cascade, -- null = Overview
  type        text not null check (type in ('announcement', 'link')),
  title       text not null default '',   -- announcement title / link label
  body        text not null default '',   -- announcement body / link description
  url         text,                        -- link blocks only
  sort_order  integer not null default 0,
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists hub_blocks_tab_idx on hub_blocks (tab_id, sort_order);

alter table hub_tabs   enable row level security;
alter table hub_blocks enable row level security;
```

- `visible_role_ids` is a text array (not a join table) so the tab is one row;
  deleting a role must also remove its id from every tab's array (done in the
  role DELETE route).
- The announcement's "posted date" is `created_at`.
- Admin role is never stored in `visible_role_ids`; Admin sees every tab by rule.

### Permission

Add `'hub.tabs.edit'` to `Permission` in `src/lib/roles.ts`:
label "Edit hub tabs", description "Create and edit hub tabs, post
announcements and links, and choose which roles see each tab.", new group
`'Hub content'` (add to `PERMISSION_GROUPS`), implies `['hub.access']`.
Add it to the Admin seed row in `schema.sql` (Admin gets it anyway via
`rolePermissions`). Update the README permission table.

### Who sees what

- `canSeeTab(access, tab)`: true if the user's role IDs include `admin`, or
  intersect `tab.visible_role_ids`.
- People with `hub.tabs.edit` see every tab **in the editor**, but the side
  menu and `/hub/tabs/[id]` follow `canSeeTab` (Admin sees all anyway).
- Add `roleIds` to the JWT/session (`jwt` callback, `session` callback,
  `src/types/next-auth.d.ts`, `CurrentUser`, `DEV_ACCESS` already has them).
- Overview blocks: visible to anyone who can open the hub.

### Member-facing pages

- `HubNav` gets a `tabs: {id, title}[]` prop (computed in `hub/layout.tsx`
  from `hub_tabs` filtered by `canSeeTab`, ordered by `sort_order`). Rendered
  in the member group after Board elections. If the editor is allowed, a
  "Hub tabs" entry joins Board tools → `/hub/admin/tabs`.
- `/hub/tabs/[id]` (server component): 404 (`notFound()`) if the tab doesn't
  exist **or** the user can't see it — same response for both so hidden tabs
  aren't discoverable. Renders the tab title as `PageHeader`, then its blocks.
  Empty tab: a quiet "Nothing posted here yet." line.
- `/hub` Overview: renders Overview blocks (tab_id null) above the existing
  grid. If there are none, nothing extra shows.
- Shared `HubBlocks` component renders a block list:
  - Announcement: `Panel` with title, date ("Posted Dec 3"), body as
    paragraphs split on blank lines, single newlines kept, URLs
    (`https?://…`) turned into `<a target="_blank" rel="noopener noreferrer">`.
    Built from React elements — never `dangerouslySetInnerHTML`.
  - Link: a row/card with label (the clickable link, opens in new tab),
    optional description, and the host name shown small.
  - Consecutive link blocks may be grouped into one panel for tidiness
    (builder's call).

### Editor — `/hub/admin/tabs` (needs `hub.tabs.edit`)

Two-column layout like the Roles page: list on the left, selected item on
the right; stacks on mobile.

- Left list: "Overview" pinned first (not draggable, not deletable), then
  custom tabs, drag-to-reorder (dnd-kit), each showing a small
  "Hidden from members" / "Board only"-style badge derived from its roles
  (e.g. "Everyone", "2 roles", "Admins only" when the array is empty).
  "New tab" button at the bottom → prompts for a title, creates with every
  existing role except Admin ticked, selects it.
- Right pane for a selected tab:
  - Title (inline editable, saves on blur/enter). Hidden for Overview.
  - "Visible to" — checkbox per role (Admin shown checked + disabled, note
    "Admins always see every tab"). Saves immediately on toggle. Hidden for
    Overview.
  - Blocks list, drag-to-reorder. Each block shows its content with Edit
    and Delete. Edit swaps the block to an inline form; Save/Cancel.
  - "Add announcement" / "Add link" buttons open an inline form at the **top**
    of the list; new blocks are inserted first (newest on top), then can be
    dragged anywhere.
  - "Delete tab" (danger) at the bottom, confirm dialog naming the tab and
    how many blocks it holds.
  - "View tab" link to `/hub/tabs/[id]` (or `/hub` for Overview).
- Validation (server is source of truth, client mirrors):
  - Tab title 1–40 chars, unique not required.
  - Announcement: title ≤ 120, body 1–5000.
  - Link: label 1–80, URL must parse as `http:` or `https:` (reject
    `javascript:` etc.), ≤ 2000; description ≤ 200.
  - If someone pastes a URL without a scheme, prepend `https://` client-side.
- Toasts on success/failure via `react-hot-toast`, as elsewhere.

### Roles page change

In `RolesManager`, below Permissions, a "Hub tabs" section for the selected
role: one checkbox per custom tab, saved together with the role's Save button
(sent as `tabIds` in the PATCH body). Admin role: section shows "Admins see
every tab." with no checkboxes. If the viewer lacks `hub.tabs.edit`, the
checkboxes are shown disabled with "Needs the 'Edit hub tabs' permission."
For the "new role" draft, the section is empty-default (no tabs) and can be
ticked before creating.

### API

All under `src/app/api/admin/hub-tabs/`, all `requireUser('hub.tabs.edit')`,
all `audit(...)`. Responses return the fresh full state
`{ tabs, blocks }` (same pattern as roles returning `roles`), small enough.

- `GET  /api/admin/hub-tabs` → `{ tabs, blocks, roles }`.
- `POST /api/admin/hub-tabs` `{title}` → create (appends to end).
- `PATCH /api/admin/hub-tabs/[id]` `{title?, visibleRoleIds?}`.
  `visibleRoleIds` filtered to existing non-admin role ids.
- `DELETE /api/admin/hub-tabs/[id]`.
- `PUT  /api/admin/hub-tabs/order` `{ids: string[]}` → rewrite `sort_order`.
- `POST /api/admin/hub-blocks` `{tabId|null, type, title, body, url}`.
- `PATCH /api/admin/hub-blocks/[id]` same fields.
- `DELETE /api/admin/hub-blocks/[id]`.
- `PUT  /api/admin/hub-blocks/order` `{tabId|null, ids}`.
- Roles: `PATCH /api/admin/roles/[id]` and `POST /api/admin/roles` accept
  optional `tabIds: string[]`; requires `hub.tabs.edit` when present and
  different from the current set (403 otherwise). Applied by adding/removing
  the role id in each tab's `visible_role_ids`. `GET /api/admin/roles` also
  returns `tabs: {id, title, visible_role_ids}[]`. Role DELETE strips the id
  from all tabs.

Shared helpers in `src/lib/hub-tabs.ts`: `listTabs`, `listBlocks`,
`canSeeTab`, `cleanTab`, `cleanBlock`, `visibleTabsFor(access)`.

## Left to the builder

- Exact visual layout of blocks and the editor within the existing hub style.
- Whether to group consecutive link blocks.
- Order-rewrite implementation (N updates vs. an RPC); N updates is fine at
  this scale.
- Dev fast-login: `DEV_ACCESS` already includes role ids; just pass them
  through.

## Calls made without asking (check these)

- Text is plain with auto-linked URLs; no formatting.
- New tabs default to every existing role except Admin (Admin is implicit).
- A tab with no roles ticked is visible to Admins only — that's the "hidden"
  state; no separate on/off switch.
- Visibility edits require "Edit hub tabs", even from the Roles page.
- Overview blocks are visible to everyone in the hub.
- Hidden tab URLs return 404, not "no access".
- Announcements show their posted date; editing doesn't change it.
- New blocks go to the top of a tab (newest first); order is then manual.
- Only Admin gets "Edit hub tabs" at first; give it to Executive board (or
  any role) from the Roles page.
- Custom tabs sit in the member part of the menu, after Board elections.
