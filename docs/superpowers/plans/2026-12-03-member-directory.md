# Member Directory and Profiles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the board-only Cohort roster with a Members directory every hub user can search. Members edit their own profiles, with headshots, majors, clubs, experiences, field interests and LinkedIn. The board keeps its roster tools on the same page.

**Architecture:**
- **Data:**
  - `roster` gains `grad_year` and `alumni_override`. Access depends on those two, so they live there.
  - Everything else goes in `member_profiles` and `member_experiences`.
  - Headshots go in a public Supabase Storage bucket, `headshots`, written only by our API.
- **Access:** alumni get a built-in `alumni` role instead of `member`, computed in `loadAccess`.
- **Code layout:**
  - Pure, tested logic lives in `src/lib/profile.ts` and `src/lib/alumni.ts`.
  - Database reads and writes live in `src/lib/members-db.ts`.
  - The API routes are thin.
  - The UI is a client directory, a profile form and a cropper.

**Tech Stack:** Next.js 15 App Router, React 19, NextAuth 4, `@supabase/supabase-js` 2 (Postgres + Storage), Tailwind v4, `node:test` via `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-03-member-directory-design.md`

## Global Constraints

- `supabase/schema.sql` must stay safe to re-run: `if not exists`, `add column if not exists`, and `on conflict do nothing`. Each one-time migration is guarded so it runs once.
- **Permissions:**
  - Directory and own profile: `hub.access`.
  - Roles, sign-in status and hidden profiles: `roster.view`.
  - Edit anyone, hide, alumni override, add/remove: `roster.edit`.
  - Roles: `roles.assign`.
  - All checks go through `requireUser` / `getCurrentUser`, so the view-as preview works.
- Without `roster.view`, a response never contains hidden profiles, roles, `signedIn`, or an email/LinkedIn the member turned off.
- **Alumni:** `isAlumni` is true when the override is `'alumni'`, or there's no override and today is on or after June 1 of `grad_year`. Override `'member'` forces a member.
- **Board roles win:** alumni lose only the `member` role. Other assigned roles stay.
- **Grad year:** a member may set `grad_year` only while it is null. Otherwise `PUT /api/profile` returns 403 with "Your class year is set. Ask a board member to change it." Members are always allowed 2000–2100 at the database and the current year ±8 in validation.
- **Display name:** `users.name` (Google). When there's no users row, `roster.name`. When both are empty, the email. Nobody edits it in the profile flows.
- **Majors** (in this order, value = label): AERO, BME, ChE, CEE, CLaSP, CE, CS, DS, EE, EP, EnvE, IOE, MSE, ME, NAME, NERS, SSE, ROB, Undeclared, Other. CLaSP means Climate & Meteorology, CE means Computer Engineering, and so on. Each has a long name for tooltips.
- **Field interests:** Consulting; Finance; Product management; Software engineering; Data science; Design engineering; Manufacturing / operations; R&D; Energy; Automotive; Aerospace; Entrepreneurship / startups; Research / grad school; Other.
- **Limits:**
  - company and role: ≤ 80 characters
  - term: ≤ 40 characters
  - clubs: ≤ 60 characters each, ≤ 15 of them
  - experiences: ≤ 20
  - `major_other` and `field_other`: ≤ 60
  - LinkedIn must match `^https://(www\.)?linkedin\.com/`, ≤ 200
  - photo: jpeg/png/webp, ≤ 2 MB
- **Onboarding:**
  - modes are `nudge`, `required`, `optional`; default `nudge`
  - required-field keys are `photo`, `grad_year`, `majors`, `clubs`, `experiences`, `field_interests`, `linkedin`; default `{photo, majors, grad_year}`
  - people with `roster.edit` are never blocked
- Admin writes call `audit(actor, action, 'member', email, meta)`.
- UI copy is plain and verb-first. Errors never blame the user. Every input has a visible label.

## Review Focus

1. **A member who hides their email or LinkedIn:** another member's `/api/members` response must not contain them, and a `roster.view` holder still sees the email. Test: `redactForViewer` in Task 2.
2. **An alum on the Executive board:** they keep exec's permissions and lose only `member`. A member with an override of `'member'` and a past grad year stays a member. Test: `heldRoleIds` in Task 1.
3. **Uploading a non-image, a file over 2 MB, or a second photo:** the first two are rejected with a clear message. A second photo removes the first from storage, so there are no orphans. Tests: `checkPhotoUpload` in Task 2, plus manual verification in Task 5.
4. **Search for "ford" when the company is stored as "Ford Motor Co.":** the search is case-insensitive and matches substrings of name, company, role, club and major. Test: `matchesQuery` in Task 2.
5. **The `required` onboarding mode:** the redirect must not loop on `/hub/profile`, must not block `roster.edit` holders, and must not trap a user whose required field is `photo` while the upload is failing. The profile page always renders. Test: `onboardingGate` in Task 2.

---

## File Structure

- `supabase/schema.sql`: new columns, tables, the alumni role, the bucket, and the migration (Task 1).
- `src/lib/alumni.ts` + `alumni.test.ts`: `isAlumni` and `heldRoleIds` (Task 1).
- `src/lib/access.ts`, `src/lib/roles.ts`, `src/lib/auth.ts`: alumni access, the `ALUMNI_ROLE_ID` constant, auto-adding to the roster on sign-in (Task 1).
- `src/lib/profile.ts` + `profile.test.ts`: lists, `cleanProfile`, `redactForViewer`, `matchesQuery`, `missingRequired`, `onboardingGate`, `checkPhotoUpload`, `standing` (Task 2).
- `src/lib/types.ts`: `MemberProfile`, `Experience`, `DirectoryPerson`, `DirectorySettings` (Task 2).
- `src/lib/members-db.ts`: `listDirectory`, `loadProfile`, `saveProfile`, `savePhoto`, `deletePhoto`, `loadSettings`, `saveSettings`, `deleteMemberData` (Task 3).
- API routes: `src/app/api/members/route.ts`, `src/app/api/members/[email]/profile/route.ts`, `src/app/api/members/[email]/photo/route.ts`, `src/app/api/profile/route.ts`, `src/app/api/profile/photo/route.ts`, `src/app/api/admin/directory-settings/route.ts` (Task 3 and Task 5). `src/app/api/admin/roster/route.ts` changes (Task 3).
- `src/components/members/`: `Avatar.tsx`, `MemberCard.tsx`, `ProfilePanel.tsx`, `MembersDirectory.tsx`, `ProfileForm.tsx`, `HeadshotCropper.tsx`, `OnboardingSettings.tsx`, `AdminMemberControls.tsx` (Tasks 4–6).
- Pages: `src/app/hub/members/page.tsx`, `src/app/hub/profile/page.tsx`. `src/app/hub/admin/roster/page.tsx` becomes a redirect. `HubNav.tsx` and `hub/layout.tsx` change (Tasks 4, 6, 7).
- `README.md`: Members section, the Alumni role, and the storage note (Task 7).

---

### Task 1: Schema, alumni access, auto-roster on sign-in

**Files:**
- Modify: `supabase/schema.sql`, `src/lib/roles.ts`, `src/lib/access.ts`, `src/lib/auth.ts`
- Create: `src/lib/alumni.ts`, `src/lib/alumni.test.ts`
- Modify: `package.json`, so the `test` script also picks up `src/lib/*.test.ts` (it already globs; just confirm)

**Interfaces:**
- Produces:
  - `ALUMNI_ROLE_ID = 'alumni'`, in `roles.ts`
  - `isAlumni(gradYear: number | null, override: 'alumni' | 'member' | null, now?: Date): boolean`
  - `heldRoleIds({ onRoster, alumni, assigned, isAdminEmail }): Set<string>`
  - `loadAccess(...)` now returns `alumni: boolean` too
  - Schema objects:
    - `roster.grad_year smallint`
    - `roster.alumni_override text`
    - `member_profiles(email pk, photo_path, majors text[], major_other, clubs text[], field_interests text[], field_other, linkedin_url, show_email bool, show_linkedin bool, hidden bool, completed_at, updated_at)`
    - `member_experiences(id uuid, email, kind, company, role, term, is_current, sort_order, created_at)`
    - `directory_settings(id=1, onboarding_mode, required_fields text[])`
    - role `alumni`
    - bucket `headshots`

- [ ] **Step 1: Write the failing tests** in `src/lib/alumni.test.ts`:

```ts
test('isAlumni flips on June 1 of the grad year', () => {
  assert.equal(isAlumni(2026, null, new Date('2026-05-31T12:00:00Z')), false);
  assert.equal(isAlumni(2026, null, new Date('2026-06-01T12:00:00Z')), true);
  assert.equal(isAlumni(null, null, new Date('2030-01-01')), false);
});
test('overrides win', () => {
  assert.equal(isAlumni(2020, 'member', new Date('2026-12-03')), false);
  assert.equal(isAlumni(2030, 'alumni', new Date('2026-12-03')), true);
});
test('heldRoleIds swaps member for alumni and keeps board roles', () => {
  assert.deepEqual([...heldRoleIds({ onRoster: true, alumni: true, assigned: ['exec'], isAdminEmail: false })].sort(), ['alumni', 'exec']);
  assert.deepEqual([...heldRoleIds({ onRoster: true, alumni: false, assigned: [], isAdminEmail: false })], ['member']);
  assert.deepEqual([...heldRoleIds({ onRoster: false, alumni: false, assigned: [], isAdminEmail: true })], ['admin']);
});
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, because `./alumni` can't be found.

- [ ] **Step 3: Implement `src/lib/alumni.ts`.** Compare in UTC: alumni iff `now >= Date.UTC(gradYear, 5, 1)`.

- [ ] **Step 4: Run** `npm test`. Expected: PASS.

- [ ] **Step 5: Schema.** In `supabase/schema.sql`, after the `grade_level` block, add:
  - The columns:
    - `grad_year smallint check (grad_year between 2000 and 2100)`
    - `alumni_override text check (alumni_override in ('alumni','member'))`
  - **The one-time migration:** for rows where `grade_level is not null and grad_year is null`, set `grad_year`. The academic year is `extract(year from now()) + (case when extract(month from now()) >= 6 then 1 else 0 end)`, which is the spring the current school year ends in. From that end year:
    - Senior → end year
    - Junior → +1
    - Sophomore → +2
    - Freshman → +3
    - Graduate → `extract(year from now())`
  - Then set `grade_level = null` on those rows.
  - Then the three new tables, with indexes `member_experiences(email)` and `member_experiences(lower(company))`.
  - Seed `directory_settings` row 1 and role `('alumni','Alumni','Graduated cohort members. See the directory and edit their own profile.', array['hub.access'], true, 5)`, both with `on conflict do nothing`.
  - Create the bucket: `insert into storage.buckets (id, name, public) values ('headshots','headshots', true) on conflict (id) do nothing;`

- [ ] **Step 6: Wire access.**
  - Add `ALUMNI_ROLE_ID` to `roles.ts`, and make `canAssignRole` return false for it, like `MEMBER_ROLE_ID`.
  - In `loadAccess`, select `email, grad_year, alumni_override` from roster, and build `held` with `heldRoleIds`.
  - In `listRolesWithCounts`, give Member the count of non-alumni roster rows and Alumni the count of alumni ones. Fetch `grad_year, alumni_override` instead of a head count.
  - Add `{ ALUMNI: { roleIds: ['alumni'], roleNames: ['Alumni'], permissions: ['hub.access'] } }` to `DEV_ACCESS`, and to the dev login choices if they enumerate it.

- [ ] **Step 7: Auto-roster.** In `auth.ts` `signIn`, after the `hub.access` check passes, if `!access.onRoster`, upsert `{ email, name: user.name ?? '', added_by: 'auto' }` into `roster` (`onConflict: 'email', ignoreDuplicates: true`) and `audit(email, 'roster.auto_add', 'roster', email)`.

- [ ] **Step 8: Verify.** Run `npm test && npx tsc --noEmit`. Expected: tests pass, and no new type errors in the touched files.

- [ ] **Step 9: Commit** with the message "Add alumni access, profile tables and auto-roster on sign-in".

---

### Task 2: Profile rules (pure, tested)

**Files:**
- Create: `src/lib/profile.ts`, `src/lib/profile.test.ts`
- Modify: `src/lib/types.ts`

**Interfaces:**
- Consumes: `isAlumni` (Task 1)
- Produces:
  - **Constants:** `MAJORS: { value: string; label: string }[]`, `FIELD_INTERESTS: string[]`, `REQUIRED_FIELD_KEYS`, `type RequiredField`, `ONBOARDING_MODES`.
  - **Types, in `types.ts`:**
    - `Experience = { id?: string; kind: 'internship'|'job'; company: string; role: string; term: string; is_current: boolean }`
    - `MemberProfile = { majors: string[]; major_other: string; clubs: string[]; field_interests: string[]; field_other: string; linkedin_url: string; show_email: boolean; show_linkedin: boolean; experiences: Experience[] }`
    - `DirectoryPerson = MemberProfile & { email: string; name: string; photo_url: string | null; grad_year: number | null; alumni: boolean; hidden: boolean; signedIn?: boolean; roleIds?: string[]; alumni_override?: 'alumni'|'member'|null }`
    - `DirectorySettings = { onboarding_mode: 'nudge'|'required'|'optional'; required_fields: RequiredField[] }`
  - **Functions:**
    - `cleanProfile(body: unknown): { error: string } | { profile: MemberProfile; grad_year?: number | null }`
    - `redactForViewer(people: DirectoryPerson[], canSeeAdmin: boolean): DirectoryPerson[]`
    - `matchesQuery(p: DirectoryPerson, q: string): boolean`
    - `missingRequired(p: Pick<DirectoryPerson, ...>, required: RequiredField[]): RequiredField[]`
    - `onboardingGate(args: { mode; missing: RequiredField[]; pathname: string; canEditRoster: boolean }): 'none'|'banner'|'redirect'`
    - `checkPhotoUpload(type: string, size: number): string | null`, which returns an error message or null
    - `standing(gradYear: number | null, alumni: boolean, now?: Date): string`

- [ ] **Step 1: Write the failing tests** in `src/lib/profile.test.ts`. One test per function, with these assertions:
  - `cleanProfile`:
    - rejects a major not in `MAJORS`
    - keeps `'Other'` with a trimmed `major_other`
    - dedupes clubs case-insensitively (`['Solar Car','solar car']` → `['Solar Car']`)
    - rejects 16 clubs and 21 experiences
    - rejects `linkedin_url: 'http://linkedin.com/x'` and `'https://evil.com'`
    - accepts `'https://www.linkedin.com/in/jo'` and `''`
    - rejects an experience with a blank company
    - accepts `grad_year: 2028`
    - rejects `2040` when the current year is 2026
    - refuses keys `email`, `hidden`, `name`, `roleIds` (returns error)
  - `redactForViewer`:
    - for a non-admin, a person with `hidden: true` is dropped
    - `show_email: false` → `email: ''`
    - `show_linkedin: false` → `linkedin_url: ''`
    - `signedIn`, `roleIds` and `alumni_override` are `undefined`
    - with `canSeeAdmin: true`, all of those are kept
  - `matchesQuery`: `'ford'` matches company `'Ford Motor Co.'`; `'solar'` matches club `'Solar Car'`; `'ioe'` matches major `'IOE'`; `''` matches everything.
  - `missingRequired`: `photo` is missing when `photo_url` is null; `majors` is missing when the list is empty; `grad_year` is missing when it's null.
  - `onboardingGate`:
    - `required` + missing + `/hub/calendar` → `'redirect'`
    - `required` + missing + `/hub/profile` → `'banner'`
    - `required` + missing + `canEditRoster` → `'banner'`
    - `nudge` + missing → `'banner'`
    - `optional` → `'none'`
    - nothing missing → `'none'`
  - `checkPhotoUpload`: `('image/gif', 10)` → error; `('image/png', 2*1024*1024 + 1)` → error; `('image/webp', 1000)` → `null`.
  - `standing`, with `now` = 2026-12-03:
    - 2027 → `'Senior'`
    - 2028 → `'Junior'`
    - 2029 → `'Sophomore'`
    - 2030 → `'Freshman'`
    - 2025 with `alumni: true` → `"Alumni '25"`
    - null → `''`

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, because `./profile` can't be found.

- [ ] **Step 3: Implement `src/lib/profile.ts` and the types.** Values come from Global Constraints.
  - `standing` uses the same academic end year as the Task 1 migration.
  - Its label is Senior / Junior / Sophomore / Freshman for 0 / 1 / 2 / 3 years past that end year. Anything further out is `''`.

- [ ] **Step 4: Run** `npm test`. Expected: PASS.

- [ ] **Step 5: Commit** with the message "Add profile validation, redaction, search and onboarding rules".

---

### Task 3: Data layer and member APIs

**Files:**
- Create: `src/lib/members-db.ts`, `src/app/api/members/route.ts`, `src/app/api/profile/route.ts`, `src/app/api/members/[email]/profile/route.ts`, `src/app/api/admin/directory-settings/route.ts`
- Modify: `src/app/api/admin/roster/route.ts`

**Interfaces:**
- Consumes: everything in Task 2; `loadAssignments` and `audit`.
- Produces:
  - `listDirectory(): Promise<DirectoryPerson[]>`, unredacted, sorted
  - `loadProfile(email): Promise<DirectoryPerson | null>`
  - `saveProfile(email, profile: MemberProfile, extra?: { grad_year?: number|null; hidden?: boolean; alumni_override?: 'alumni'|'member'|null })`
  - `loadSettings(): Promise<DirectorySettings>`
  - `saveSettings(s: DirectorySettings)`
  - `deleteMemberData(email)`
  - `publicPhotoUrl(path: string|null): string|null`
  - **HTTP:**
    - `GET /api/members` → `{ people: DirectoryPerson[]; clubs: string[]; companies: string[] }`
    - `GET /api/profile` → `{ person: DirectoryPerson; settings: DirectorySettings; gradYearLocked: boolean }`
    - `PUT /api/profile` → same shape as GET
    - `PUT /api/members/[email]/profile` → `{ person }`
    - `GET`/`PUT /api/admin/directory-settings` → `{ settings }`

- [ ] **Step 1: Implement `members-db.ts`.**
  - `listDirectory` joins these rows in memory by email:
    - roster rows, including `grad_year` and `alumni_override`
    - `users` (name, image)
    - `member_profiles`
    - `member_experiences`, ordered by `is_current desc, sort_order`
  - `name` follows the display-name rule.
  - `photo_url` is the uploaded `photo_path`'s public URL, else `users.image`.
  - `alumni` comes from `isAlumni`.
  - Sort: non-alumni first by `grad_year` ascending (null last), then name; alumni after, by `grad_year` descending.
  - `saveProfile` upserts the profile, sets `completed_at` if it's null, replaces the experiences (delete then insert with `sort_order` = index), and updates `roster.grad_year` / `alumni_override` when they're given.
  - `deleteMemberData` removes the storage object, the profile and the experiences.

- [ ] **Step 2: Routes.**
  - `GET /api/members`:
    - needs `requireUser('hub.access')`
    - adds `roleIds`/`signedIn` from `loadAssignments` and `users` when the viewer has `roster.view`
    - returns `redactForViewer(people, can(user.permissions,'roster.view'))`
    - `clubs` and `companies` are the distinct, case-insensitive sorted values among the redacted people
  - `PUT /api/profile`:
    - `cleanProfile(body)`
    - if `grad_year` is present and the roster row's `grad_year` isn't null, return 403 with the exact copy from Global Constraints
    - if the caller isn't on the roster, return 404 "Your email isn't on the roster yet. Ask a board member to add it."
  - `PUT /api/members/[email]/profile`:
    - needs `requireUser('roster.edit')`
    - additionally accepts `grad_year`, `hidden: boolean`, `alumni_override`; strip those three from the body before calling `cleanProfile`, and validate them separately
    - audit `member.profile_update` with the changed keys
  - `directory-settings`:
    - GET needs `hub.access`; PUT needs `roster.edit`
    - validate the mode and keys against the lists
    - audit
  - Roster route:
    - selects `grad_year` instead of `grade_level`
    - PATCH accepts `grad_year`; replace `grade_level` in `cleanRosterEdit` and update `roster.test.ts`, keeping its cases with years
    - DELETE also calls `deleteMemberData`

- [ ] **Step 3: Verify.** Run `npm test && npx tsc --noEmit`. Expected: pass. Then start the dev server against a database with the schema applied and run `curl -s localhost:3001/api/members` while signed out. Expected: 401.

- [ ] **Step 4: Commit** with the message "Add directory data layer and member profile APIs".

---

### Task 4: Members page (directory for everyone)

**Files:**
- Create: `src/app/hub/members/page.tsx`, `src/components/members/Avatar.tsx`, `MemberCard.tsx`, `ProfilePanel.tsx`, `MembersDirectory.tsx`
- Modify: `src/components/hub/HubNav.tsx`, `src/app/hub/admin/roster/page.tsx`

**Interfaces:**
- Consumes:
  - `GET /api/members`
  - `matchesQuery`, `standing`, `MAJORS`, `FIELD_INTERESTS` (Task 2)
- Produces:
  - `<Avatar name photoUrl size />`: an image in a circle with `object-cover`; falls back to initials on a `bg-mist` circle when there's no photo or the image errors
  - `<MemberCard person onOpen />`
  - `<ProfilePanel person onClose children? />`: `children` is the slot for the admin controls
  - `<MembersDirectory currentEmail permissions />`

- [ ] **Step 1: Build the directory.**
  - **Toolbar:**
    - a search input, labelled "Search members"
    - select filters, each with a visible label: Class (each `grad_year` present, plus "Alumni"), Major, Field interest, Club, Company
    - a result count ("24 members")
  - **Grid:** `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`. Each card shows:
    - Avatar 80px
    - the name
    - `Class of 2028 · Junior`, or `Alumni '25`
    - majors joined with " / "
    - the current job, "Role at Company"
  - **Side panel:** opens on click, as a right slide-over with a focus trap that closes on Esc and restores focus. It shows:
    - avatar 128px, name, standing
    - majors, with long names
    - field interests as badges
    - clubs
    - experiences, current first: "Role · Company · Term"
    - email as a `mailto:` link and LinkedIn opening in a new tab, each only when present
  - **Empty states:**
    - no results: "No members match. Clear filters" button
    - empty roster: "No one is on the roster yet."
  - **Loading:** a skeleton grid.

- [ ] **Step 2: Page and navigation.**
  - `hub/members/page.tsx` renders a `PageHeader` titled "Members" ("Search the cohort and alumni. Click anyone to see their full profile.") and `<MembersDirectory>`.
  - In `HubNav`, add `{ href: '/hub/members', label: 'Members' }` after Calendar, and drop "Cohort roster" from the admin items.
  - The old roster page becomes `redirect('/hub/members')`.

- [ ] **Step 3: Verify in the browser.** Use dev login as MEMBER and open `/hub/members`.
  - Search "ford" and check the matching cards.
  - Open a panel, press Esc, and check that focus returns to the card.
  - Check that no role badges show.
  - Screenshot at 375px and 1280px with Playwright, at deviceScaleFactor 1. There should be no horizontal overflow.

- [ ] **Step 4: Commit** with the message "Add the Members directory page".

---

### Task 5: My profile page, headshot cropper and photo API

**Files:**
- Create: `src/app/hub/profile/page.tsx`, `src/components/members/ProfileForm.tsx`, `src/components/members/HeadshotCropper.tsx`, `src/app/api/profile/photo/route.ts`, `src/app/api/members/[email]/photo/route.ts`
- Modify: `src/lib/members-db.ts` (add `savePhoto` and `deletePhoto`)

**Interfaces:**
- Consumes:
  - `GET`/`PUT /api/profile`
  - `cleanProfile`, `checkPhotoUpload`, `MAJORS`, `FIELD_INTERESTS`
  - `MemberCard` (Task 4)
- Produces:
  - `<ProfileForm initial: DirectoryPerson gradYearLocked: boolean saveUrl: string photoUrl: string adminFields?: boolean onSaved(person) />`, which Task 6 reuses for admin edits
  - `savePhoto(email, bytes: Buffer, contentType): Promise<string>`, which returns the public URL
  - `deletePhoto(email)`
  - `POST` / `DELETE` on `/api/profile/photo` and `/api/members/[email]/photo` (the latter needs `roster.edit`)

- [ ] **Step 1: Photo API.**
  - It reads `request.formData()` field `photo`.
  - It runs `checkPhotoUpload(file.type, file.size)` and returns 400 with that message if it fails.
  - Upload to `headshots/<email-hash>/<uuid>.jpg` with `upsert: false`. The email hash is the sha256 of the email, first 16 hex characters.
  - Update `member_profiles.photo_path` (upsert the profile row if missing), then remove the previous object.
  - DELETE clears the path and removes the object.
  - Uploads use `fetch` with `FormData`, not `api()`, because `api()` forces a JSON content-type.

- [ ] **Step 2: Cropper.**
  - `HeadshotCropper` shows the selected file in a 280px circle mask.
  - Drag pans the photo, and a range input labelled "Zoom" goes from 1–3×. Arrow keys pan too.
  - "Use photo" draws the visible square to a 512×512 canvas and exports it with `toBlob('image/jpeg', 0.9)`.
  - "Cancel" closes it.
  - No new dependency.

- [ ] **Step 3: Form.** Sections, with labels on every field:
  - **Photo:** avatar plus "Upload photo" / "Remove photo"
  - **Class year:**
    - a number select over the current year −1 to +5
    - disabled when `gradYearLocked` and not `adminFields`, with the hint "Set by the board. Ask a board member to change it."
  - **Majors:** checkboxes from `MAJORS`; "Other" reveals a text field
  - **Field interests:** checkboxes, with "Other" plus text
  - **Clubs:**
    - a chip input: Enter adds a chip
    - autocomplete from the `clubs` returned by `GET /api/members`, using a `datalist`
  - **Experience:**
    - a repeatable row: Type (Internship/Job), Company, Role, Term (placeholder "Summer 2026"), "Current" checkbox
    - "Add experience" / "Remove" buttons
  - **Contact:** LinkedIn URL; toggles "Show my email to members" and "Show my LinkedIn to members"
  - **Live preview:** a `MemberCard` beside the form on lg screens, above it on mobile.
  - **Save:** a "Save profile" button. Validate on blur and clear an error on input. A server error shows inline at the top.
  - The page renders `<ProfileForm>` with `saveUrl="/api/profile"`.

- [ ] **Step 4: Verify in the browser** as MEMBER:
  - Upload a PNG, crop it, and save. The card preview and `/hub/members` show the circle photo.
  - Upload a second photo, then check the Supabase bucket. It should hold only one object for that user.
  - A GIF shows "Choose a JPEG, PNG or WebP photo." or similar.
  - Set a class year, save, and reload. The field is now disabled.
  - Run `npm test`. Expected: pass.

- [ ] **Step 5: Commit** with the message "Add My profile page with headshot cropper".

---

### Task 6: Board layer on the Members page and onboarding settings

**Files:**
- Create: `src/components/members/AdminMemberControls.tsx`, `src/components/members/OnboardingSettings.tsx`
- Modify: `src/components/members/MembersDirectory.tsx`, `src/components/members/MemberCard.tsx`
- Move into `src/components/members/`: the add-people paste form and bulk-role bar from `src/components/hub/admin/RosterManager.tsx`, reused as `AddPeopleForm` and `BulkRoleBar`. Then delete `RosterManager.tsx`.

**Interfaces:**
- Consumes:
  - `/api/admin/roster` (POST, DELETE, PATCH)
  - `/api/admin/role-assignments`, `/api/admin/roles`
  - `PUT /api/members/[email]/profile`
  - `/api/admin/directory-settings`
  - `ProfileForm` with `adminFields`
- Produces: the controls render only with the right permission. With `roster.view`:
  - the card shows role badges, a "Not signed in yet" tag and a "Hidden" tag
  - the panel shows the email always
  - "Not on the roster" list: role holders who have never signed in, each with an "Add to roster" button

- [ ] **Step 1: Panel controls** (`AdminMemberControls`, in the `ProfilePanel` slot):
  - With `roster.edit`:
    - "Edit profile" opens `ProfileForm` in the panel, with `saveUrl` set to `/api/members/${email}/profile`, `photoUrl` set to `/api/members/${email}/photo`, and `adminFields` on, which adds the always-editable class year
    - "Hide from directory" / "Show in directory"
    - Alumni status select: Automatic / Alumni / Member
    - "Remove from roster", which needs the person's name typed to confirm, following the existing destructive pattern
  - With `roles.assign`: role toggles from `canAssignRole`, and the self-admin-removal confirm from the old `RosterManager`.

- [ ] **Step 2: Bulk and add.**
  - A "Select" toggle in the toolbar (`roles.assign` only) puts checkboxes on the cards and shows `BulkRoleBar`.
  - An "Add people" button (`roster.edit` only) opens `AddPeopleForm`.
  - A "Directory settings" button (`roster.edit` only) opens `OnboardingSettings`: a mode radio group and required-field checkboxes, with a "Save settings" button.

- [ ] **Step 3: Verify in the browser** as EXEC and as ADMIN:
  - Hide a member, then switch to dev MEMBER. The member is gone from the grid and from the API response, so check the network tab.
  - Set the alumni override, then check that the card shows "Alumni" and that the person's `/hub/elections` link disappears on their next load.
  - Bulk-assign a role.
  - Remove a person. Their photo object is deleted.

- [ ] **Step 4: Commit** with the message "Add board controls and directory settings to the Members page".

---

### Task 7: Onboarding gate in the hub, sidebar profile link, README

**Files:**
- Modify: `src/app/hub/layout.tsx`, `src/components/hub/HubNav.tsx`, `README.md`
- Create: `src/components/members/ProfileBanner.tsx`

**Interfaces:**
- Consumes: `loadSettings`, `loadProfile` (Task 3); `missingRequired`, `onboardingGate` (Task 2).
- Produces: none.

- [ ] **Step 1: Gate.**
  - In `hub/layout.tsx`, after the access check, load the settings and the user's profile, then compute `missing` and `onboardingGate`.
  - The pathname comes from the `x-pathname` header, set by a small `src/middleware.ts` matcher on `/hub/:path*`. Add that middleware if none exists.
  - On `'redirect'`, call `redirect('/hub/profile?required=1')`.
  - On `'banner'`, render `<ProfileBanner missing={missing} />` above `children`: "Finish your profile: add {list}." plus a "Finish profile" link. It's hidden on `/hub/profile` itself.
  - With `?required=1`, `/hub/profile` shows a notice: "Finish these to open the rest of the hub: …".
  - A failure to load the settings or profile is logged and treated as `'none'`.

- [ ] **Step 2: Navigation.**
  - Add `{ href: '/hub/profile', label: 'My profile' }` to the member items, right after Members.
  - Make the name/email block at the top of the sidebar a link to `/hub/profile`.

- [ ] **Step 3: README.**
  - Replace the Cohort roster bullet with a Members bullet covering the directory, board controls and onboarding settings, and add a My profile bullet.
  - Add the Alumni built-in role, the June 1 rule and the override.
  - Note that `schema.sql` creates the public `headshots` bucket.

- [ ] **Step 4: Verify.**
  - Set the mode to `required` as ADMIN.
  - Dev-login as a MEMBER with an empty profile. `/hub` and `/hub/calendar` redirect to `/hub/profile?required=1`, the profile page renders without a loop, and saving the required fields unlocks the hub.
  - Switch the mode to `nudge`. The banner shows instead.
  - Check that an EXEC isn't redirected.
  - Run `npm test && npx tsc --noEmit && npm run lint`. Expected: pass, with no new lint errors.

- [ ] **Step 5: Commit** with the message "Add profile onboarding gate, sidebar profile link and README updates". Then push.
