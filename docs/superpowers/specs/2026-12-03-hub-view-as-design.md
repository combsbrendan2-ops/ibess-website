# Hub "view as role" (Dev section) — design

Date: 2026-12-03
Status: draft, awaiting approval

## Intent

Whoever builds and runs the hub needs to see it the way each role sees it,
and to check that the server refuses what that role can't do. Today the only
way is to sign in as another person. This adds a **Dev** section, visible only
to people with the built-in **Admin** role, where they pick a role and the
whole hub renders and behaves as a person holding that role would.

## Decisions (from the discussion)

- Full simulation: pages, menus, and **API checks** all use the previewed
  role's permissions. A button the role can't use fails the same way it would
  for them.
- The way out is an **Exit preview** button, shown in a banner across the top
  of the hub for the whole preview.

## Goals

- An admin-only **Dev** item in the hub's "Board tools" menu, opening
  `/hub/admin/dev`.
- That page lists the choices below. Picking one starts the preview and opens
  the hub.
- Choices: every role on the Roles page, plus **Member** (on the roster, no
  other roles). Each is previewed as a person who is on the roster and holds
  that role, which is the normal case.
- While previewing: every hub page, the side menu, tab visibility, and every
  `/api` route use the previewed permissions and role ids.
- A banner shows "Viewing as **X**" and an **Exit preview** button. It is
  visible even when the previewed role can't open the hub.
- Each preview start and exit is written to the audit log, with the previewed
  role in the entry.

## Non-goals

- No new permission and no database table or migration.
- No preview of people who are *not* on the roster (sign-in rejection screen
  is reachable only by a real person; not simulated).
- No preview for anyone who isn't an admin, even if they craft the cookie.
- No change to Google sign-in or the dev fast-login.

## Anti-goals (would count as failure even if it "works")

- A preview that gets stuck: an admin who can't reach Exit preview.
- A non-admin gaining any extra access through the preview mechanism.
- Admin's real access changing: the preview lives in a cookie, and the JWT
  and `loadAccess` are untouched, so signing out or a role edit still applies
  as before.
- Admin actions that look like the previewed role's actions in the audit log.
  Audit entries record the real admin's email and the previewed role.

## Constraints (from the existing project)

- Access is computed per request. `getCurrentUser()` (`src/lib/session.ts`) is
  used by pages, layouts, and `requireUser()` for route handlers, so changing
  it in one place covers both.
- The session carries `roleIds`, `roleNames`, and `permissions`, so the real
  admin check uses `roleIds.includes('admin')` (`ADMIN_ROLE_ID`), not
  `permissions`. Holding every permission is not the same as being an admin.
- `listRoles()` (`src/lib/access.ts`) gives current roles, so role edits show up
  in the preview without a code change.
- Routes use `requireUser`, `forbidden`, `serverError`, and `audit`. Client
  calls use `api()` (`src/lib/api-client.ts`). UI uses
  `src/components/hub/ui.tsx`.
- Tests run with `npm test` (`node --import tsx --test src/lib/*.test.ts`).

## Design

### Preview state

- Cookie `hub_preview`, holding one role id (`member` or a custom role id).
  httpOnly, sameSite `lax`, path `/`, secure in production, session lifetime.
- The cookie only has effect when the **real** session has the admin role id.
  Otherwise it is ignored and cleared on the next request.
- An unknown or deleted role id is treated as no preview and cleared.

### Server (`src/lib/session.ts`, new `src/lib/preview.ts`)

- `getRealUser()`: the signed-in person as today, ignoring any preview. Used
  by the Dev page, the preview routes, and the Dev nav check.
- `getCurrentUser()`: if the real user is an admin and `hub_preview` names a
  role, return the effective user. Effective access is built from that role plus
  the Member role (roster), with `accessFromRoles` (`src/lib/roles.ts`). The
  returned user adds `preview: { roleId, roleName } | null`.
- The preview adds one role lookup (`listRoles`) per request, only while a
  preview cookie is set.

### Routes

- `POST /api/admin/preview` `{ roleId }`: real admin only. Validates the role
  id against `listRoles()`, sets the cookie, audits `preview.start`.
- `DELETE /api/admin/preview`: real admin only. Clears the cookie, audits
  `preview.end`. This is the Exit preview action, and it must work while the
  preview is on. It never depends on the previewed permissions.

### Pages and UI

- `src/app/hub/layout.tsx`: render `PreviewBanner` (client component) above the
  access check, so it shows even when the previewed role can't open the hub.
  The banner has the role name and the Exit preview button, which calls DELETE
  and then `router.refresh()`.
- `src/components/hub/HubNav.tsx`: add the **Dev** item to "Board tools" when
  the **real** user is an admin. The layout passes that in as a prop.
- `src/app/hub/admin/dev/page.tsx`: gated on the real admin check, otherwise
  shows `NoAccess`. Lists the choices (role name, description, holder count)
  with a "View as" button for each. The current preview is marked. The page
  itself is shown with the real admin's permissions, so the Dev page is still
  reachable during a preview.

### Edge cases

- A previewed role without `roles.manage` gets 403 from the Roles API while
  the preview is on. That is intended under full simulation.
- Deleting the previewed role clears the preview on the next request.
- The Dev page lists roles without `hub.access` as well, so "Member" and each
  custom role can be checked, including roles that can't open the hub.

## Tests

- Unit tests (`src/lib/preview.test.ts`): building the previewed access for
  Member, for a custom role, and for an unknown id; and ignoring the cookie for
  a non-admin real user.
- Manual check in the dev sign-in (`npm run dev`, Admin fast login): preview a
  role without `calendar.edit`, confirm the calendar's edit controls are gone
  and a direct API call returns 403; exit and confirm they are back.

## Approaches considered

- **A. Client-side only (hide menus and links).** Cheap, but a preview wouldn't
  match the server. Rejected: the admin asked for full simulation.
- **B. Look only (pages change, API uses the real admin).** Simpler, but
  buttons work in the preview, so it doesn't test permissions. Rejected by the
  choice above.
- **C. Full simulation through a cookie read in `getCurrentUser()`.** Chosen.
  One place changes all pages and routes. The real-admin check keeps the cookie
  from giving anyone else extra access.

## Calls I made (for you to check)

- The Dev item and Dev page are gated on the **Admin role id**, not on holding
  every permission.
- Each role is previewed as a roster member who holds it. "Not on the roster"
  isn't in the list.
- The preview cookie is not signed. It can't grant access, since it's ignored
  unless the real user is an admin and it can only name an existing role.
- Admin's own preview isn't listed; Exit preview is the way back to normal.
- No README change; the Dev page explains itself.
