# Member directory and profiles

## Intent

Turn the board-only Cohort roster into a **Members** page that everyone in the hub can use. Members search the cohort and alumni, and open anyone's full profile. Each person fills in their own profile: headshot, graduation year, engineering major(s), other clubs, past internships, current job, job field interests, and LinkedIn.

Why: members want to network for careers ("who interned at Ford?", "who's interested in consulting?"), get to know the cohort (names to faces, class, major), and find club overlap. Sharing profiles with recruiters outside the hub is wanted eventually, but not in this change.

## Goals

- One page, `/hub/members`, replacing `/hub/admin/roster`. It's a normal hub sidebar item ("Members") for everyone with hub access.
- **Everyone sees** a photo card grid of roster people and alumni, a search box, and filters. Clicking a card opens the full profile in a side panel.
- **Roster permissions add the admin view on the same page,** following today's permissions:
  - "See the roster" (`roster.view`): see each person's roles and sign-in status, people off the roster who hold roles (e.g. admins), and hidden profiles (marked as hidden).
  - "Edit the roster" (`roster.edit`): add and remove people (the existing paste flow), edit anyone's profile, hide or show a profile, and override alumni status.
  - "Assign roles" (`roles.assign`): give or take away roles, one person or many at once, as today.
- Members edit their own profile on a **My profile** page (`/hub/profile`). It's linked in the sidebar, and the name block at the top of the sidebar links there too. The form has a live preview of the person's card.
- **Onboarding settings** for admins: a mode (nudge / required on first sign-in / optional) and which fields count as required.
- **Alumni**: after their graduation year passes, people show as alumni automatically, and admins can override that either way. Alumni can sign in, use the directory and edit their own profile, but they can't vote or see member-only tabs.

## Non-goals (later)

- Sharing profiles outside the hub: a public page, an export or a resume book.
- Signing in with a second, personal email.
- An admin editor for the majors and field-interest lists. Both lists are fixed in code.

## Anti-goals

- Members seeing roles or sign-in status, or anything the board marked hidden.
- A member's email or LinkedIn shown to other members after they turned it off. Admins with `roster.view` still see emails.
- Any path where someone without `roster.edit` changes another person's profile, or anyone changes their own roles through the profile form.
- Breaking sign-in: email stays the key for everything, and profile edits never touch it.

## Constraints (from the existing project)

- Next.js App Router, NextAuth (Google), Supabase via the server-only service-role client (`getSupabase()`), and Tailwind v4 with the hub's UI kit in `src/components/hub/ui.tsx`.
- Access is recomputed on every request in `loadAccess` (`src/lib/access.ts`). Being on the roster grants the built-in `member` role.
- `supabase/schema.sql` is re-runnable (`create ... if not exists`, `alter ... add column if not exists`, seed rows with `on conflict do nothing`).
- Admin actions are written to the audit log (`src/lib/audit.ts`).
- The view-as-role preview (`getCurrentUser`) must keep working, so all permission checks go through the current user.

## Approaches

1. **Profile table + experiences table, photos in Supabase Storage (chosen).** The `member_profiles` table holds one row per email, and `member_experiences` holds one row per internship or job. Headshots are cropped in the browser and uploaded through our API to a Supabase Storage bucket. Company and club search are simple queries. The only new infrastructure is one storage bucket.
2. Same as 1, but photos stored in the database. No bucket to set up, but every directory load pulls about 60 photos out of Postgres. Rejected as slower and non-standard.
3. One JSON blob per member. Fastest to build, but filtering by company or club gets awkward, and that works against the main networking use. Rejected.

## Decisions made with the user

| Topic | Decision |
|---|---|
| Who sees the admin pieces | Existing permissions: `roster.view`, `roster.edit`, `roles.assign` |
| Emails | Visible to members, plus LinkedIn. Each member can hide their own email and/or LinkedIn from other members |
| Roles, sign-in status | Visible only with `roster.view` |
| Class year | Graduation year ("Class of 2028") replaces Freshman–Graduate. The page shows the derived standing next to it |
| Internships / current job | Structured entries: company, role, term (e.g. Summer 2026). The current job is the same shape, marked current. As many as wanted |
| Majors, field interests | Set lists with "Other" (free text). Multiple majors allowed |
| Clubs | Free text with autocomplete from clubs others entered |
| Majors list | UMich's 18 undergraduate engineering majors by abbreviation, plus Undeclared and Other |
| Field interests list | Consulting, Finance (IB / corporate / VC-PE), Product management, Software engineering, Data science, Design engineering, Manufacturing / operations, R&D, Energy, Automotive, Aerospace, Entrepreneurship / startups, Research / grad school, plus Other |
| Onboarding | Admin setting: nudge (banner) / required on first sign-in / optional, plus checkboxes for which fields are required |
| Headshot | Upload, crop to a circle. Until one is uploaded: Google photo, then initials |
| Layout | Photo card grid with search and filters; full profile in a side panel |
| Who's listed | Roster people (signed in or not) and alumni. Admins can hide any profile |
| Alumni | Automatic once the graduation year passes; admins override. They swap the Cohort member role for a built-in Alumni role (directory + own profile). Board roles they hold stay |
| Editing your own profile | A "My profile" page with a live card preview |
| Alumni with board roles | Board roles win: alumni lose only what the Cohort member role gave them. An alum on the Executive board keeps voting, and keeps any tabs that role sees |
| Graduation year editing | A member can set it only while it's blank. After that, only `roster.edit` changes it |
| Admins and other role holders off the roster | All admins belong on the roster. Anyone who signs in through a role (including `ADMIN_EMAILS`) is added to the roster automatically on sign-in, so they get a full profile and are listed like everyone else |
| Display name | The Google account name (`users.name`). Before someone's first sign-in, the board-typed roster name is shown instead. Members can't edit it |

## Design

### Data (`supabase/schema.sql`)

- `roster.grad_year smallint` (nullable, check 2000–2100). It lives on `roster`, not on the profile, because access depends on it (alumni status) and the board sets it when adding people.
  - **Migration:** existing `grade_level` values convert to a graduation year once, relative to the academic year when the migration runs (Freshman → that year + 4 … Senior → +1). Graduate maps to the current year (so they become alumni right away, which admins can override). After that, `grade_level` is cleared and no longer read or written.
- `roster.alumni_override text null check in ('alumni','member')`: the admin override. Null means automatic.
- `member_profiles`:
  - `email` (pk)
  - `photo_path` (storage object path, null)
  - `majors text[]`, `major_other text`
  - `clubs text[]`
  - `field_interests text[]`, `field_other text`
  - `linkedin_url text`
  - `show_email bool default true`, `show_linkedin bool default true`
  - `hidden bool default false` (admin only)
  - `completed_at timestamptz`, `updated_at`
- `member_experiences`:
  - `id`, `email`
  - `kind text check in ('internship','job')`
  - `company`, `role`, `term text` (e.g. "Summer 2026", "2025–present")
  - `is_current bool`, `sort_order`
  - Indexed on `email` and `lower(company)`.
- `directory_settings` (single row, `id = 1`): `onboarding_mode text check in ('nudge','required','optional') default 'nudge'`, `required_fields text[] default {photo, majors, grad_year}`.
- Built-in role `alumni` (`is_system`, permissions `{hub.access}`), seeded like `member`.
- Storage bucket `headshots`, created by the schema (`insert into storage.buckets ... on conflict do nothing`). Public read, so `<img>` tags need no signed URLs. Writes go only through our API with the service-role key.

### Access (`src/lib/access.ts`, `src/lib/roles.ts`)

- `isAlumni(gradYear, override, now)` is a pure helper. It's true if the override is `alumni`, or there's no override and `now` is on or after June 1 of `grad_year`.
- **Admins on the roster:** in `signIn` (`src/lib/auth.ts`), anyone allowed in who isn't on the roster yet gets a roster row (`added_by = 'auto'`), with an audit entry. From then on, Member or Alumni comes from the roster as for everyone else.
- `loadAccess` reads `grad_year` and `alumni_override` with the roster row. If the person is on the roster and an alum, they get `alumni` instead of `member`. Other assigned roles are unchanged.
- No new permission: seeing the directory and editing your own profile both need only `hub.access`. Editing others needs `roster.edit`.
- Elections already require `elections.participate`. The `alumni` role doesn't grant it, but a board role an alum holds still can: board roles win, as decided. Member-only tabs already go by role, and a new role sees no tabs until it's ticked.

### Pages and components

- `/hub/members` (server page) renders a `MembersDirectory` client component. The current `/hub/admin/roster` redirects there. In `HubNav`, "Cohort roster" leaves Board tools and "Members" joins the member items.
- `MembersDirectory`:
  - **Toolbar:** search (name, company, club, major, role title), and filters for class year (each year + Alumni), major, field interest, club and company.
  - **Grid:** cards with photo, name, "Class of 2028 · Junior" or "Alumni '25", majors, and current job.
  - **Side panel:** the full profile, with email and LinkedIn shown if allowed.
  - **Admin layer:**
    - with `roster.view`: role badges and a "Not signed in yet" marker on cards, and a "Hidden" badge. There's no separate off-roster section, because role holders are added to the roster when they sign in. Anyone left over who has never signed in shows in a small "Not on the roster" list with an Add button.
    - with `roster.edit`: the add-people form (the existing paste flow, reused); Edit (opens the profile form for that person), Hide/Show, Alumni override and Remove in the panel
    - with `roles.assign`: role controls in the panel, plus select mode on cards for bulk role changes (the existing bulk flow)
- `/hub/profile`: a `ProfileForm` (shared with admin edit) and a live `MemberCard` preview.
- Headshot cropper: the member picks an image, drags and zooms it inside a circle mask, and the browser exports a 512×512 JPEG. The circle is a display mask; the stored image is square, so it also works as a square later.
- Onboarding:
  - **nudge:** a banner in the hub layout ("Finish your profile: add a photo, major") until the required fields are filled.
  - **required:** the hub layout redirects to `/hub/profile` until they're filled. The profile page and sign-out stay reachable. Admins (`roster.edit`) are never blocked.
  - **optional:** nothing.
- Onboarding settings: a small panel on `/hub/members`, shown with `roster.edit`. My call: settings are about the directory, so they live there rather than on a new Board tools page.

### API

- `GET /api/members`: requires `hub.access`. Returns the listed people with their profiles and experiences.
  - Without `roster.view`, hidden profiles and off-roster people are dropped, and email/LinkedIn are blanked where the member turned them off.
  - With `roster.view`, roles, `signedIn` and `hidden` are added.
- `GET/PUT /api/profile`: your own profile. PUT validates and replaces the profile fields and the experiences list. It accepts `grad_year` only while the roster row's `grad_year` is null; otherwise it returns 403 with a message to ask the board. It can't touch `hidden`, `alumni_override`, the name, roles or email.
- `PUT /api/members/[email]/profile`: requires `roster.edit`. Same body as `/api/profile`, plus `grad_year` (always), `hidden` and `alumni_override`. Audited. The name isn't editable here; the existing roster name edit stays as the placeholder shown before someone's first sign-in.
- `POST /api/profile/photo` and `POST /api/members/[email]/photo` (`roster.edit`): accept `image/jpeg|png|webp` up to 2 MB, store `headshots/<uuid>.jpg`, and delete the previous object. Also `DELETE` to remove the photo.
- `GET/PUT /api/admin/directory-settings`: PUT requires `roster.edit`.
- The existing `/api/admin/roster` and `/api/admin/role-assignments` stay. The roster PATCH swaps `grade_level` for `grad_year`.
- **Validation** lives in a pure `src/lib/profile.ts` (tested like `roster.test.ts`):
  - lengths: company and role up to 80, clubs up to 60 each and at most 15, up to 20 experiences
  - majors and field interests only from the lists, plus "other" text
  - the LinkedIn URL must be `https://(www.)linkedin.com/...`
  - grad year within the current year ±8

## Left to the builder (my calls)

- The June 1 alumni cutoff.
- The migration from grade level to graduation year described above.
- Card ordering: current members first, by graduation year then name; alumni after.
- Club autocomplete is built from the distinct clubs in all profiles, matched case-insensitively.
- Hiding a profile hides it from members only. The person can still sign in and edit it.
- Removing someone from the roster deletes their profile, experiences and photo. Alumni stay on the roster, which is what keeps them listed.
