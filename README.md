# IBESS website

Site for the Integrated Business and Engineering Student Society, the IBE cohort at the University of Michigan. Next.js (App Router), NextAuth with Google sign-in, Supabase (Postgres), Tailwind CSS v4.

## What's here

- **Landing page** (`src/app/page.tsx`): a full-screen constellation of 60 points (one per cohort member) that the cursor pulls together, with a tagline, member login, and a contact email (`src/components/landing/Constellation.tsx`). Opening the hub from it plays an entrance: the points stream upward and the hero rises into the header, then the hub settles in.
- **Member login** (`src/app/auth/signin/page.tsx`): Google sign-in. Only emails on the cohort roster can sign in, plus `ADMIN_EMAILS` and anyone holding a role that includes “Open the member hub”.
- **Member hub** (`src/app/hub`):
  - Overview, with a **Calendar** panel showing the next 7 days. Clicking its header opens the full calendar.
  - **Members** (`/hub/members`): the cohort directory with photos, majors, clubs and experience, plus search and filters. Members can hide their email or LinkedIn from other members. Hidden profiles, roles and sign-in status are only shown to people who can see the roster.
  - **My profile** (`/hub/profile`): edit your own photo, major, clubs, experience, field interests and LinkedIn. You can set your class year only while it is blank; after that, ask a board member to change it. Names come from Google sign-in and aren't edited here.
  - Board elections: run for a position and vote
  - **Teams** (`/hub/teams`): groups like the Finance Team or Consulting Team. Members see their teams and the scheduling polls assigned to them.
  - **Scheduling** (`/hub/schedule`): When2meet-style polls. A board member picks days and hours and assigns people (a team, everyone, or specific emails); each person paints the 30-minute slots they're free. Results show a heatmap, who's free in each slot, and the best windows for a meeting of a chosen length. Answers are remembered, so the next poll starts pre-filled.
  - Custom tabs (`/hub/tabs/[id]`): announcements and links the board posts, shown to the roles chosen for each tab
- **Calendar** (`/hub/calendar`, a section of the hub; the overview's Calendar panel links to it): day, week, month and schedule views that work like Google Calendar. Editors click or drag on the grid to create an event, drag events to move them, drag their bottom edge to change the length, and use the full editor for location, description, color and repeats (including “this event / this and following / all events”). Keyboard shortcuts match Google Calendar (`C`, `T`, `D`/`W`/`M`/`A`, `J`/`K`, `E`, `Delete`, `?`). Members see everything and can add any event to their own Google Calendar.
- **Board tools** (`src/app/hub/admin`):
  - Applications: approve or deny requests to join
  - Members (`/hub/members`, replaces the old Cohort roster): add people (paste one per line), remove them, and give or take away roles (one person or many at once). With “Edit the roster” the board can also edit anyone's profile, hide a profile from the directory, set a person's class year, override alumni status. The **Onboarding settings** button links to the Onboarding page.
  - Onboarding (`/hub/admin/onboarding`, with “Edit the roster”): turn the first-sign-in questions on or off, drag them into order, reword them, preview the flow, and choose the follow-up mode and which profile fields are required.
  - Dev (admins only): view the hub as a role, and choose which onboarding questions can be skipped (optional only, any, or none).
  - Run elections: create elections and positions, approve candidates, open and close voting, delete elections (published ones need their title typed to confirm)
  - Roles: Discord-style editor. Pick a role, then set what it sees and can do per panel, and who holds it (see below)
  - Hub tabs: create, rename, reorder and delete tabs; post, edit, reorder and delete announcements and links on them and on Overview; choose which roles see each tab
  - Teams: create, rename and delete teams, add and remove members (see Teams below)
  - Scheduling: create polls, assign people, close or delete polls
  - Calendar sync: connect a Google Calendar for two-way sync

## Roles and permissions

Permissions are fixed in code (`src/lib/roles.ts`) because each one matches checks in the API routes. Roles are data (`roles` table): admins create them and choose their permissions on the Roles page. Who holds which role is in `role_assignments`, keyed by email, so roster people can get roles before they first sign in. A person can hold several roles; their access is everything their roles allow combined.

| Permission | Covers |
| --- | --- |
| Open the member hub | Sign in and see the hub |
| Overview, Calendar, Members, Teams, Scheduling (“View” permissions) | Whether that panel shows in the hub menu. Hidden panels' pages redirect and their APIs refuse the request |
| Run and vote in elections | Apply for a position and vote |
| See the roster | See everyone's roles, sign-in status and hidden profiles |
| Edit the roster | Add or remove emails, edit anyone's profile, hide profiles, set class year and alumni status |
| Review applications | Approve or deny join requests |
| Run elections | Create elections, approve candidates, open and close voting |
| See live results | Vote counts before an election closes |
| Assign roles | Give or take away roles from the roster |
| Manage roles | Create, rename, delete and edit roles |
| Edit hub tabs | Create and edit hub tabs and their posts, and choose which roles see each tab |
| Manage teams | Create, rename and delete teams, add and remove their members, and see every team |
| Run scheduling polls | Create scheduling polls, assign people, close and delete them, and see every poll |
| Edit the calendar | Create, change and delete calendar events |
| Connect Google Calendar | Choose the synced Google Calendar and run a sync |

Built-in roles:

- **Cohort member**: everyone on the roster holds it automatically. Removing someone from the roster takes it away on their next request.
- **Alumni**: the directory and your own profile (“Open the member hub”). A person counts as an alum automatically on June 1 of their class year, or sooner if the board sets their alumni status to Alumni. Setting it to Member keeps someone a member after June 1. Alumni lose only the Cohort member role: board roles they hold still apply.
- **Admin**: always has every permission and can't be deleted. Nobody can take Admin from the last admin. Emails in `ADMIN_EMAILS` are always admins.

The setup also creates **Executive board** (edit the roster, review applications, and edit the calendar). It can be edited or deleted like any custom role. To let another role edit the calendar, give it “Edit the calendar” on the Roles page.

Onboarding: the first time a new member opens the hub, a full-screen flow asks one question at a time (photo, class year, majors, clubs, field interests, experience, LinkedIn, contact privacy). Only questions their profile doesn't already answer are asked, each answer saves as it's given, and it ends with a “Welcome to IBESS” animation before revealing the hub. The photo always offers Add later, which keeps the Google picture. Everyone with a profile when this shipped counts as onboarded already. Afterwards, the board's follow-up mode applies to missing required fields (default: photo, major and graduation year): a banner (default), the flow again with no skipping (Require), or nothing. People who can edit the roster can always finish later. Re-run `supabase/schema.sql` to add the onboarding columns.

Nobody can give more access than they have: assigning a role, or adding or removing a permission on a role, needs every permission involved. Access is re-checked on every request, so changes apply on each person's next page load.

Hub tab visibility is a list of roles on each tab. A new tab starts visible to every existing role; a role created later sees no custom tabs until it's ticked for them (on the Roles page or in the tab editor). Admins see every tab. A tab with no roles ticked is visible to admins only. Opening a hidden tab's address shows "not found". Announcement text is plain: blank lines separate paragraphs and web addresses become links.

Ballots are private: the API only ever returns totals and the viewer's own vote. Members see totals after an election closes; roles with “See live results” see them live.

## The Roles page

`/hub/admin/roles` is organized like Discord's role editor. Roles are listed on the left (general roles, then one group per team). Pick one to edit:

- **Access tab:** a **Visible** switch for every panel (Overview, Calendar, Members, Teams, Scheduling, Board elections, each custom tab, and each board tool). When a panel is on, its extra abilities appear as checkboxes under it (for example Calendar → “Edit the calendar”). Turning a panel off turns its abilities off. My profile is always visible.
- **Members tab:** the people holding the role, as chips you can remove. Type a name or email to search the roster and pick from the dropdown to add someone. These changes apply immediately; the Access tab uses **Save changes**. Cohort member and Alumni come from the roster and class year, so they have no list.
- New roles start with the same visibility as Cohort member. Existing roles keep every panel when you first deploy this (a one-time migration in `schema.sql`; re-running it won't undo changes you make).
- Nobody can give more access than they have: you can only switch on permissions you hold yourself.

If a role hides Overview, people with it land on their first visible panel instead.

## Teams

A team is a group of roster members. Teams reuse roles, so everything that works for roles works for teams:

- On the Roles page, **New team** creates one (needs “Manage teams”); **Edit team** renames or deletes it. Each team has a **Team members** role (holding it means being on the team) and any roles you add with **+ New role in <team>** (stored as “Finance Team: Lead”, shown as “Lead”).
- Add people to the team from its page on the Teams panel or the Members tab of its Team members role, by typing a name or email.
- To make a page team-only, create a hub tab and switch it on for the team's roles on the Roles page. Members of other teams and plain cohort members don't see it.

## Scheduling polls

- Create one from **Scheduling → New poll** (needs “Run scheduling polls”, which Admin has; tick it on a board role on the Roles page). Choose a date range and weekdays, the earliest and latest hour, and who answers: a team, everyone in the cohort (not alumni), and/or roster emails. Slots are 30 minutes, in the creator's time zone.
- Assigned people see the poll under Scheduling, and a reminder on Overview until they answer. “Copy link” shares the poll's address, but only assigned people can open it. There's no email sending yet.
- **Remembered answers.** Saving answers also updates the person's saved weekly pattern (by weekday and time of day). The next poll starts pre-filled from it, with a note, and people just adjust what changed. Only the weekdays and times a poll covers are updated; unticking “Remember my answers” clears the saved pattern.
- Everyone assigned can see the group heatmap and who is free when. Poll managers see every poll; closing a poll locks answers.

## Google Calendar sync (optional)

The calendar works on its own. To keep it in two-way sync with a Google Calendar (for example a shared club calendar members already subscribe to):

1. In Google Cloud, create a project, enable the **Google Calendar API**, and create a **service account**. Create a JSON key for it.
2. Put the whole key file's contents in `GOOGLE_SERVICE_ACCOUNT_JSON` (one line). Alternatively set `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`.
3. In the hub, open **Board tools → Calendar sync** (needs “Connect Google Calendar”). It shows the service account's email: share the Google Calendar with that email with **Make changes to events**, then paste the calendar's ID and connect.

Connecting sends every hub event to Google and brings Google's events in. After that, changes made in the hub go to Google right away; changes made in Google Calendar come back at most a minute later, the next time someone opens the calendar (or immediately with **Sync now**). If Google is unreachable, the change is kept and retried on the next sync. `GOOGLE_CALENDAR_ID` can preset the calendar instead of choosing it in the hub.

## Setup

1. Create a Supabase project and run `supabase/schema.sql` in its SQL editor. It also creates the public `headshots` storage bucket for profile photos. (Re-run it after pulling changes that touch it; it's safe to re-run.)
2. Create a Google OAuth client with the redirect URI `http://localhost:3001/api/auth/callback/google` (plus your production URL).
3. Copy `.env.example` to `.env.local` and fill it in. Put your own email in `ADMIN_EMAILS` so you can sign in and add the roster.
4. Run:

```bash
npm install
npm run dev
```

The site runs at http://localhost:3001. In development, the login page also offers one-click sign-in as each role, which skips Google but still needs the database.
