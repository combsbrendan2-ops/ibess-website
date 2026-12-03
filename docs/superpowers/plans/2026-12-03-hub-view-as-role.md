# Hub view-as-role (Dev section) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins get a Dev section in the member hub where they pick a role and the whole hub, including API checks, behaves as a person holding that role. An Exit preview button ends it.

**Architecture:** The preview is an httpOnly cookie holding one role id. `getCurrentUser()` reads it, but only when the real session has the Admin role id, and swaps in that role's access (role plus Member). Pages and `requireUser()` route checks both go through `getCurrentUser()`, so one change covers the hub and the API. Decision logic lives in a pure module so it can be unit-tested.

**Tech Stack:** Next.js 15 App Router (server components, route handlers), next-auth v4 JWT sessions, Supabase via `src/lib/supabase.ts`, `node --test` with `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-03-hub-view-as-design.md`

## Global Constraints

- Cookie name `hub_preview`; attributes `httpOnly`, `sameSite: 'lax'`, `path: '/'`, `secure` in production.
- The preview only takes effect when the real session's `roleIds` include `ADMIN_ROLE_ID` (`'admin'`). Holding every permission is not enough.
- No new permission, no database table, no migration, no change to `src/lib/auth.ts`.
- The Admin role id is never a valid preview target.
- Preview choices are every role from `listRoles()` except `admin`. Each is previewed as roster membership plus that role (`member` is included automatically).

## Review Focus

1. A non-admin who sets the `hub_preview` cookie gets no preview, and `POST /api/admin/preview` returns 403. Pinned by Task 1 (`resolvePreview`) and Task 3.
2. The previewed role can't open the hub, and the Exit preview button still works. Pinned by Task 4 (banner sits above the access gate) and checked in Task 7.
3. A cookie naming a deleted or unknown role falls back to the real user with no error. Pinned by Task 1.
4. A cookie or POST naming `admin` is rejected or ignored. Pinned by Task 1 and Task 3.
5. During a preview the Dev link and `/hub/admin/dev` still work for the real admin. Pinned by Task 5 and Task 6, checked in Task 7.

---

### Task 1: Pure preview logic

**Files:**
- Create: `src/lib/preview.ts`
- Test: `src/lib/preview.test.ts`

**Interfaces:**
- Consumes: `Role`, `Access`, `ADMIN_ROLE_ID`, `MEMBER_ROLE_ID`, `accessFromRoles` from `src/lib/roles.ts`.
- Produces:
  - `export const PREVIEW_COOKIE = 'hub_preview'`
  - `export type Preview = { roleId: string; roleName: string; access: Access }`
  - `export function previewAccess(roles: Role[], roleId: string): Access | null`: `null` if the role isn't in `roles` or is `admin`. Otherwise `accessFromRoles` over the chosen role plus Member.
  - `export function resolvePreview(isAdmin: boolean, cookieValue: string | undefined, roles: Role[]): Preview | null`: `null` unless `isAdmin` is true, the cookie is a non-empty string, and `previewAccess` succeeds.

- [ ] **Step 1: Write the failing tests**

Use the same style as `src/lib/hub-tabs.test.ts`. Fixtures:

```ts
const member = { id: 'member', name: 'Cohort member', description: '', permissions: ['hub.access'], is_system: true, sort_order: 0 };
const editor = { id: 'editor', name: 'Editor', description: '', permissions: ['calendar.edit'], is_system: false, sort_order: 10 };
const admin = { id: 'admin', name: 'Admin', description: '', permissions: [], is_system: true, sort_order: -1 };
const roles = [admin, member, editor];
```

Tests (names and assertions):
- `previewAccess gives the role plus Member`: `previewAccess(roles, 'editor')` has `roleIds` `['member', 'editor']` and `permissions` includes `calendar.edit` and `hub.access`, excludes `roles.manage`.
- `previewAccess for Member alone`: `roleIds` `['member']`, no `calendar.edit`.
- `previewAccess rejects admin`: returns `null` for `'admin'`.
- `previewAccess rejects unknown ids`: returns `null` for `'deleted-role'`.
- `resolvePreview ignores non-admins`: `resolvePreview(false, 'editor', roles)` is `null`.
- `resolvePreview ignores an empty cookie`: `resolvePreview(true, undefined, roles)` and `resolvePreview(true, '', roles)` are `null`.
- `resolvePreview returns name and access`: `resolvePreview(true, 'editor', roles)` has `roleId: 'editor'`, `roleName: 'Editor'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --test-name-pattern=preview` (or `node --import tsx --test src/lib/preview.test.ts`)
Expected: FAIL, module `./preview` not found.

- [ ] **Step 3: Implement `src/lib/preview.ts`**

Implement the three exports above. Use `accessFromRoles` for the access; filter `roles` to the chosen id plus `MEMBER_ROLE_ID`. Trim the cookie value before the empty check.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --import tsx --test src/lib/preview.test.ts`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/preview.ts src/lib/preview.test.ts
git commit -m "Add pure helpers for the hub view-as-role preview"
```

---

### Task 2: Apply the preview in `getCurrentUser`

**Files:**
- Modify: `src/lib/session.ts` (whole file, it's short)

**Interfaces:**
- Consumes: `resolvePreview`, `PREVIEW_COOKIE`, `Preview` from `src/lib/preview.ts` (Task 1); `listRoles` from `src/lib/access.ts`; `ADMIN_ROLE_ID` from `src/lib/roles.ts`; `cookies` from `next/headers`.
- Produces:
  - `CurrentUser` gains `isAdmin: boolean` (real identity, never previewed) and `preview: { roleId: string; roleName: string } | null`.
  - `getRealUser(): Promise<CurrentUser | null>`: the signed-in person with no preview applied.
  - `getCurrentUser(): Promise<CurrentUser | null>`: same as `getRealUser`, with `roleIds`, `roleNames` and `permissions` replaced by the preview's when `resolvePreview` returns a result.

- [ ] **Step 1: Restructure `session.ts`**

Build the real user in `getRealUser()` from the session, with `isAdmin: (session.user.roleIds ?? []).includes(ADMIN_ROLE_ID)` and `preview: null`. In `getCurrentUser()`:

```ts
const real = await getRealUser();
if (!real) return null;
const cookieValue = (await cookies()).get(PREVIEW_COOKIE)?.value;
if (!real.isAdmin || !cookieValue) return real;
const preview = resolvePreview(real.isAdmin, cookieValue, await listRoles());
if (!preview) return real;
return {
  ...real,
  roleIds: preview.access.roleIds,
  roleNames: preview.access.roleNames,
  permissions: preview.access.permissions,
  preview: { roleId: preview.roleId, roleName: preview.roleName },
};
```

Keep `requireUser`, `forbidden`, `badRequest`, `serverError` unchanged. `requireUser` already calls `getCurrentUser()`.

Note: an unknown or deleted role id is ignored here. Server components can't write cookies, so the stale cookie stays until the next start or exit overwrites or clears it. That's acceptable.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors in `src/lib/session.ts` or its callers. Existing callers only read fields that still exist.

- [ ] **Step 3: Commit**

```bash
git add src/lib/session.ts
git commit -m "Apply the hub view-as-role preview in getCurrentUser"
```

---

### Task 3: Preview start and exit route

**Files:**
- Create: `src/app/api/admin/preview/route.ts`

**Interfaces:**
- Consumes: `getRealUser` (Task 2); `PREVIEW_COOKIE`, `previewAccess` (Task 1); `listRoles` from `src/lib/access.ts`; `audit` from `src/lib/audit.ts`; `forbidden`, `badRequest`, `serverError` from `src/lib/session.ts`.
- Produces: `POST /api/admin/preview` with body `{ roleId: string }` and `DELETE /api/admin/preview`.

- [ ] **Step 1: Implement the route**

Both handlers start with `const user = await getRealUser()`. If there's no user, return 401 with `{ error: 'Sign in to continue.' }`. If `!user.isAdmin`, return `forbidden('Only admins can view the hub as another role.')`.

- `POST`: parse the JSON body. Find roles with `listRoles()`. If `previewAccess(roles, roleId)` is `null`, return `badRequest('Pick a role to view the hub as.')`. Otherwise respond `{ ok: true }` with the cookie set (`httpOnly`, `sameSite: 'lax'`, `path: '/'`, `secure` when `process.env.NODE_ENV === 'production'`), and audit `audit(user.email, 'preview.start', 'role', roleId, { roleName })`.
- `DELETE`: respond `{ ok: true }` and clear the cookie with `maxAge: 0`, `path: '/'`. Audit `preview.end` only if the request carries a cookie value. Don't read `getCurrentUser` here, so an exit can't depend on the previewed role.
- Wrap both bodies in `try/catch` and return `serverError(error)` on failure.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/admin/preview/route.ts
git commit -m "Add start and exit routes for the hub view-as-role preview"
```

---

### Task 4: Banner and layout

**Files:**
- Create: `src/components/hub/PreviewBanner.tsx`
- Modify: `src/app/hub/layout.tsx`

**Interfaces:**
- Consumes: `api` from `src/lib/api-client.ts`; `buttonClass` from `src/components/hub/ui.tsx`; `getCurrentUser` (Task 2); the `DELETE /api/admin/preview` route (Task 3).
- Produces: `PreviewBanner({ roleName }: { roleName: string })`, a client component.

- [ ] **Step 1: Implement `PreviewBanner`**

`'use client'`. Shows a bar: "Viewing the hub as **{roleName}**. Buttons and saves follow this role’s permissions." with an **Exit preview** button. On click, call `api('/api/admin/preview', { method: 'DELETE' })`, then `router.refresh()`. Show the error message under the bar if the call fails. Use `useRouter` from `next/navigation`. Don't hide the bar while the request is pending beyond a disabled button state.

- [ ] **Step 2: Update `src/app/hub/layout.tsx`**

Replace `getCurrentUser` usage with the preview-aware one (already the import). Render `{user.preview && <PreviewBanner roleName={user.preview.roleName} />}` as the first child in both return branches. Wrap each branch in a fragment so the banner sits above the access gate and the grid. Pass `isAdmin={user.isAdmin}` to `HubNav` (Task 5 adds the prop).

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: the `isAdmin` prop error on `HubNav` is expected until Task 5 is done. Nothing else fails.

- [ ] **Step 4: Commit**

```bash
git add src/components/hub/PreviewBanner.tsx src/app/hub/layout.tsx
git commit -m "Show a preview banner with Exit preview in the hub layout"
```

---

### Task 5: Dev link in the side menu

**Files:**
- Modify: `src/components/hub/HubNav.tsx`

**Interfaces:**
- Consumes: the `isAdmin` prop from Task 4's layout change.
- Produces: `HubNav` gets a new required prop `isAdmin: boolean`.

- [ ] **Step 1: Add the prop and link**

Add `isAdmin` to the props type and destructuring. In `adminItems`, after the existing "Hub tabs" entry, add `...(isAdmin ? [{ href: '/hub/admin/dev', label: 'Dev' }] : [])`. Use the real admin flag, not `can(permissions, ...)`, so the link stays visible while a preview is on.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/hub/HubNav.tsx
git commit -m "Add the admin-only Dev link to the hub menu"
```

---

### Task 6: Dev page with role picker

**Files:**
- Create: `src/app/hub/admin/dev/page.tsx`
- Create: `src/components/hub/admin/ViewAsPicker.tsx`

**Interfaces:**
- Consumes: `getCurrentUser` (Task 2, `isAdmin` and `preview`); `listRolesWithCounts` from `src/lib/access.ts` (add the import from `src/lib/access`, not from `src/lib/hub-tabs-db`); `ADMIN_ROLE_ID` from `src/lib/roles.ts`; `NoAccess`, `PageHeader`, `Panel`, `Badge` from `src/components/hub/ui.tsx`; `api` from `src/lib/api-client.ts`.
- Produces:
  - `ViewAsPicker` props: `{ roles: { id: string; name: string; description: string; holders: number }[]; activeRoleId: string | null }`, a client component.

- [ ] **Step 1: Implement the page**

`export const metadata = { title: 'Dev' };`. `const user = (await getCurrentUser())!`. If `!user.isAdmin`, render `<NoAccess what="The Dev section is for admins." />`. Otherwise `listRolesWithCounts()`, exclude `ADMIN_ROLE_ID`, and render `PageHeader` (title "Dev", description "View the hub as a role. Pages, menus and saves follow that role’s permissions until you exit the preview.") with `ViewAsPicker roles={...} activeRoleId={user.preview?.roleId ?? null}`.

- [ ] **Step 2: Implement `ViewAsPicker`**

`'use client'`. Render a `Panel` with one row per role: name, description, and "{holders} holder(s)". Each row has a **View as** button (`buttonClass.primary`, from `ui.tsx`). Clicking calls `api('/api/admin/preview', { method: 'POST', body: JSON.stringify({ roleId }) })`, then `router.push('/hub')` and `router.refresh()`. The row matching `activeRoleId` shows `<Badge tone="cobalt">Viewing now</Badge>` and no button. Show an error line on failure. Use `useRouter` from `next/navigation`.

- [ ] **Step 3: Typecheck and build**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/app/hub/admin/dev/page.tsx src/components/hub/admin/ViewAsPicker.tsx
git commit -m "Add the Dev page for viewing the hub as another role"
```

---

### Task 7: Full verification

**Files:** none changed unless a check fails.

- [ ] **Step 1: Run unit tests**

Run: `npm test`
Expected: all tests pass, including `src/lib/preview.test.ts` and the existing `hub-tabs.test.ts`.

- [ ] **Step 2: Typecheck and lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors. Fix any new warnings in the files this plan touched.

- [ ] **Step 3: Manual check with the dev sign-in (needs Supabase)**

Run `npm run dev` and open `/auth/signin` (dev fast login is available in development). Sign in as **ADMIN**.

- Open **Dev**, pick a role without `calendar.edit`. Confirm the banner appears, the calendar's edit controls are gone, and `POST /api/admin/preview` for a route needing `roles.manage` returns 403 while the preview is on.
- Pick a role without `hub.access` (or a roster-less case). Confirm the hub shows the "isn't on the cohort roster" notice and the banner is still visible, and that **Exit preview** works.
- Exit the preview. Confirm the calendar controls and the Dev link are back.

If Supabase isn't available in this container, say so. Tests and typechecks are the only verification here, and the manual steps above remain for the user.

- [ ] **Step 4: Commit any fixes**

```bash
git add -A
git commit -m "Fix issues found while verifying the view-as-role preview"
```
(Skip this step if no fixes were needed.)

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-12-03-hub-view-as-role.md`. Please review the plan. Which execution approach would you prefer?

- **Subagent-driven**: a fresh subagent implements each task and a reviewer checks it before the next starts. Most thorough, but costs a fresh context for each task and review.
- **Native**: I implement every task here in this session, then one reviewer checks the whole branch. Cheapest and fastest, with no independent review until the end.

For this plan I recommend **Native**, because the seven tasks are small and tightly chained through the `session.ts` and `preview.ts` interfaces, so a fresh context per task would mostly re-read the same files. Does the plan capture what you want, and which approach should we use?
