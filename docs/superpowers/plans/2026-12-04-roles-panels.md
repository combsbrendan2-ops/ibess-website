# Roles by Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Discord-style Roles page where each role's access is set per hub panel (Visible switch plus detail checkboxes), with hidden panels hidden and refused everywhere.

**Architecture:** Add `view.*` permissions to the existing permission system. A panel registry (`src/lib/panels.ts`) is the single source for the sidebar, the editor and page guards. The Roles editor is rewritten around that registry; team roles are grouped by team.

**Tech Stack:** Next.js App Router, TypeScript, Tailwind v4, Supabase, `node --test` via tsx (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-04-roles-panels-design.md`

## Global Constraints

- Permissions stay fixed in code (`src/lib/roles.ts`); roles are data. Custom tabs keep `hub_tabs.visible_role_ids`.
- My profile is always visible. Admin always holds everything. Sign-in still needs `hub.access`.
- The "only grant permissions you hold" rule is unchanged.
- Nobody loses access on migration: every existing role with `hub.access` gets all `view.*` permissions, once (marker in `app_settings`), never re-granted after an admin removes one.
- New roles start with Cohort member's visibility.
- Team role names are not editable on the Roles page (rename on the team page).

## Review Focus

- A role with Overview hidden opens `/hub` → lands on its first visible panel; a role with nothing visible but My profile lands on `/hub/profile` (no redirect loop).
- Turning a panel's Visible switch off removes its detail permissions; turning a detail on turns Visible on.
- A user who can't see Calendar gets 403 from `/api/calendar/events` GET and a redirect from `/hub/calendar`.
- Re-running `schema.sql` after an admin removes `view.calendar` from a role does not re-add it.
- Editing a team role never changes its name; a role the actor can't fully grant shows locked switches.

---

### Task 1: View permissions and the panel registry

**Files:**
- Modify: `src/lib/roles.ts` (add `view.overview|calendar|members|teams|scheduling`; group `'Panels'`; `calendar.edit`→implies `view.calendar`, `roster.view`→`view.members`, `teams.manage`→`view.teams`, `scheduling.manage`→`view.scheduling`; add all five to `DEV_ACCESS` MEMBER/ALUMNI/EXEC/ADMIN)
- Create: `src/lib/panels.ts`
- Test: `src/lib/panels.test.ts`
- Modify: `supabase/schema.sql` (one-time migration)

**Interfaces:**
- Produces: `type Panel = { id: string; label: string; href: string; section: 'hub' | 'board'; view: Permission; details: Permission[] }`; `PANELS: Panel[]` in sidebar order (Overview, Calendar, Members, Teams, Scheduling, Board elections [view = `elections.participate`], then board tools Applications [`applications.review`], Run elections [`elections.manage`], Calendar sync [`calendar.manage`], Roles [`roles.manage`, details `roles.assign`], Hub tabs [`hub.tabs.edit`]); `visiblePanels(permissions: readonly string[]): Panel[]`; `firstVisibleHref(permissions: readonly string[], tabs: {id: string}[]): string` (first visible built-in panel, else first tab `/hub/tabs/{id}`, else `/hub/profile`); `DEFAULT_NEW_ROLE_PERMISSIONS: Permission[]` (hub.access + all `view.*`, matching Cohort member's visibility).

- [ ] **Step 1: Write failing tests** in `panels.test.ts`: `visiblePanels(['hub.access'])` is empty; with `['view.calendar']` returns Calendar only; `normalizePermissions(['calendar.edit'])` includes `view.calendar`; `firstVisibleHref([], [{id:'t1'}])` is `/hub/tabs/t1` and `firstVisibleHref([], [])` is `/hub/profile`; every `Panel.view` and `details` entry is a real `Permission`.
- [ ] **Step 2:** `node --import tsx --test src/lib/panels.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `roles.ts` changes and `panels.ts` per Interfaces. Label/description copy for `view.*`: "See Overview" / "See Calendar" etc., group `'Panels'`, `implies: ['hub.access']`.
- [ ] **Step 4:** Migration in `schema.sql` after the `teams.manage` update: `insert into app_settings (key, value) values ('migration.view-permissions', 'true')` guarded by `where not exists (select 1 from app_settings where key = 'migration.view-permissions')`, performed in one `do $$ ... $$` block that first appends the five `view.*` permissions (only where missing) to every role whose `permissions` contains `'hub.access'`, then writes the marker.
- [ ] **Step 5:** `npm test` → all pass; `npx tsc --noEmit -p .` clean.
- [ ] **Step 6:** Commit `Add panel view permissions and registry`.

### Task 2: Enforce panel visibility

**Files:**
- Create: `src/lib/panel-guard.ts`
- Modify: `src/components/hub/HubNav.tsx`, `src/app/hub/page.tsx`, `src/app/hub/{calendar,members,teams,schedule}/page.tsx` (plus `teams/[id]`, `schedule/[id]`, `schedule/new`), `src/app/api/calendar/events/route.ts` (GET), `src/app/api/members/route.ts` (GET)
- Test: `src/lib/panels.test.ts` (extend)

**Interfaces:**
- Consumes: `PANELS`, `firstVisibleHref` (Task 1).
- Produces: `guardPanel(panelId: string): Promise<CurrentUser>` in `panel-guard.ts` — server-only; calls `getCurrentUser()`, and if the panel's `view` permission is missing calls `redirect(firstVisibleHref(user.permissions, await visibleTabsFor(user.roleIds)))`; returns the user.

- [ ] **Step 1:** Extend tests: `visiblePanels` for an Executive-board-like set includes Applications but not Roles; `firstVisibleHref` skips hidden Overview and returns `/hub/calendar` when only `view.calendar` is held (the redirect-loop case: `/hub/profile` is never gated).
- [ ] **Step 2:** `HubNav` builds `memberItems`/`adminItems` from `visiblePanels(permissions)` (+ My profile always, custom tabs as today, Dev for admins); remove the inline `can()` list.
- [ ] **Step 3:** Replace `getCurrentUser()` at the top of each listed page with `guardPanel('<id>')`; Overview uses `guardPanel('overview')`. API GETs for calendar events and members require `view.calendar` / `view.members` via `requireUser`.
- [ ] **Step 4:** `npx tsc --noEmit -p . && npm test` pass.
- [ ] **Step 5:** Commit `Hide and refuse panels without view permission`.

### Task 3: Roles API returns team info; new-role defaults

**Files:**
- Modify: `src/app/api/admin/roles/route.ts`, `src/lib/access.ts` (`RoleWithCount` gains `team_name?: string | null`), `src/lib/roles.ts` (type), `src/app/api/admin/roles/[id]/route.ts` (unchanged rules; confirm team-role rename block still holds)
- Test: `src/lib/panels.test.ts` (extend)

**Interfaces:**
- Produces: GET `/api/admin/roles` → `{ roles: RoleWithCount[] (each with team_id, team_base, team_name), tabs }`. POST with no `permissions` in the body uses `DEFAULT_NEW_ROLE_PERMISSIONS` (still escalation-checked: only the permissions the creator holds are applied, without erroring for omitted defaults).

- [ ] **Step 1:** Test: a pure helper `defaultsFor(actor: readonly string[]): Permission[]` in `panels.ts` returns `DEFAULT_NEW_ROLE_PERMISSIONS` filtered to the actor's permissions; assert it for an actor lacking `view.teams`.
- [ ] **Step 2:** Implement helper, join team names in `listRolesWithCounts`, use the helper in POST when `body.permissions === undefined`.
- [ ] **Step 3:** `npm test`, `tsc` pass. Commit `Roles API: team names and default visibility`.

### Task 4: The by-panel Roles editor

**Files:**
- Replace: `src/components/hub/admin/RolesManager.tsx` (state, load, save, delete; keep `togglePermission` export, used by `TeamWorkspace`)
- Create: `src/components/hub/admin/RoleList.tsx` (general roles, then one collapsible group per team), `src/components/hub/admin/PanelCard.tsx`
- Modify: `src/app/hub/admin/roles/page.tsx` description copy

**Interfaces:**
- Consumes: `PANELS`, `RoleWithCount`, `togglePermission`, GET/POST/PATCH/DELETE `/api/admin/roles[/id]` (unchanged bodies: `{name, description, permissions, tabIds}`).
- Produces: `PanelCard` props `{ title: string; visible: boolean; locked: boolean; lockedReason?: string; onToggle(): void; children?: ReactNode }` — a card with a labeled switch (`role="switch"`, `aria-checked`) and detail content shown only when visible.

- [ ] **Step 1:** `RoleList`: props `{ roles, selectedId, onPick(id), onNew() }`; general = roles with no `team_id`; each team group lists its base role first, collapsed by default unless it holds the selected role.
- [ ] **Step 2:** `RolesManager` right pane: name/description (name read-only with hint when `team_id`), then `PanelCard`s in `PANELS` order: Visible = `draft.permissions.includes(panel.view)`; toggling uses `togglePermission` so details drop with the view and a detail turns the view on; detail checkboxes (`panel.details`) render as children. Custom tabs: one card each, switch bound to `draft.tabIds`, disabled without `hub.tabs.edit`. Board-tools cards sit under a "Board tools" heading. Keep "Open the member hub" as a top "General" card. Locked when the actor lacks the permission or the role is Admin (lockedReason copy as today).
- [ ] **Step 3:** Sticky save bar (Save changes / Delete role) with the existing dirty check and discard-confirm on switching roles.
- [ ] **Step 4:** Verify with a throwaway page (`src/app/rolestest/page.tsx`, deleted before commit) rendering `RolesManager` against a stubbed `fetch`, driven by a Playwright script: toggle Calendar off → its detail checkboxes disappear and Save enables; toggle a detail on → Visible turns on; a team role's name field is read-only; Admin's switches are all on and disabled; `tsc`/`lint` clean.
- [ ] **Step 5:** `npm run lint && npm test && next build` pass. Commit `Rebuild the Roles page around panels`.

### Task 4b: Teams and people on the Roles page (amendment)

**Files:** Create `src/app/api/admin/people/route.ts`, `src/app/api/admin/roles/[id]/members/route.ts`, `src/components/hub/PeoplePicker.tsx`, `src/components/hub/admin/RoleMembers.tsx`; modify `src/app/api/admin/roles/route.ts` (POST accepts `teamId`), `src/app/api/admin/roles/[id]/route.ts` (team-role rename/delete rules), `src/components/hub/admin/RoleList.tsx` (new team / rename / delete team / new role in team), `src/components/hub/teams/TeamWorkspace.tsx` (remove Positions, use picker), `src/lib/teams.ts`, `src/lib/teams-db.ts`; delete `src/app/api/teams/[id]/positions/**`.

- [ ] Pure helpers with tests: `teamRoleName(team, role)`, `teamRoleLabel(team, roleName)` (renamed from position*), `escapeSearch(q)` for the roster query.
- [ ] People search: roster `name`/`email` ilike, at most 8, falling back to `users.name`; requires any of `roles.assign`, `teams.manage`, `scheduling.manage`.
- [ ] PeoplePicker is an ARIA combobox (debounced fetch, arrows/Enter/Esc), RoleMembers shows chips and applies immediately via `/api/admin/role-assignments`.
- [ ] Verify with a stubbed-fetch page + Playwright (typing filters, Enter picks, chip removes), then `tsc`, `lint`, `test`, `build`.

### Task 5: Docs and ship check

**Files:** Modify `README.md` (Roles and permissions section: panels, View permissions, migration note), `docs/superpowers/specs/2026-12-04-roles-panels-design.md` (record the marker-based migration decision).

- [ ] **Step 1:** Update README table with the five view permissions and a "Panels" paragraph; note re-running `schema.sql`.
- [ ] **Step 2:** Final `npm test`, `npx tsc --noEmit -p .`, `npm run lint`, `next build`; commit and push to the session branch.

> Status: implemented in full, including Task 4b. Verification used a stubbed-fetch page driven by Playwright (removed before commit).
