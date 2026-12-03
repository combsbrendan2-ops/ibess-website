# IBESS website

Site for the Integrated Business and Engineering Student Society, the IBE cohort at the University of Michigan. Next.js (App Router), NextAuth with Google sign-in, Supabase (Postgres), Tailwind CSS v4.

## What's here

- **Landing page** (`src/app/page.tsx`): a full-screen constellation of 60 points (one per cohort member) that the cursor pulls together, with a tagline, member login, and a contact email (`src/components/landing/Constellation.tsx`). Opening the hub from it plays an entrance: the points stream upward and the hero rises into the header, then the hub settles in.
- **Member login** (`src/app/auth/signin/page.tsx`): Google sign-in. Only emails on the cohort roster can sign in, plus `ADMIN_EMAILS` and anyone holding a role that includes “Open the member hub”.
- **Member hub** (`src/app/hub`):
  - Overview
  - Board elections: run for a position and vote
  - Custom tabs (`/hub/tabs/[id]`): announcements and links the board posts, shown to the roles chosen for each tab
- **Board tools** (`src/app/hub/admin`):
  - Applications: approve or deny requests to join
  - Cohort roster: add people (paste one per line), remove them, and give or take away roles (one person or many at once)
  - Run elections: create elections and positions, approve candidates, open and close voting, delete elections (published ones need their title typed to confirm)
  - Roles: create, rename and delete roles, and choose each role's permissions and which hub tabs it sees
  - Hub tabs: create, rename, reorder and delete tabs; post, edit, reorder and delete announcements and links on them and on Overview; choose which roles see each tab

## Roles and permissions

Permissions are fixed in code (`src/lib/roles.ts`) because each one matches checks in the API routes. Roles are data (`roles` table): admins create them and choose their permissions on the Roles page. Who holds which role is in `role_assignments`, keyed by email, so roster people can get roles before they first sign in. A person can hold several roles; their access is everything their roles allow combined.

| Permission | Covers |
| --- | --- |
| Open the member hub | Sign in and see the hub |
| Run and vote in elections | Apply for a position and vote |
| See the roster | Read the cohort list and everyone's roles |
| Edit the roster | Add or remove emails |
| Review applications | Approve or deny join requests |
| Run elections | Create elections, approve candidates, open and close voting |
| See live results | Vote counts before an election closes |
| Assign roles | Give or take away roles from the roster |
| Manage roles | Create, rename, delete and edit roles |
| Edit hub tabs | Create and edit hub tabs and their posts, and choose which roles see each tab |

Built-in roles:

- **Cohort member**: everyone on the roster holds it automatically. Removing someone from the roster takes it away on their next request.
- **Admin**: always has every permission and can't be deleted. Nobody can take Admin from the last admin. Emails in `ADMIN_EMAILS` are always admins.

The setup also creates **Executive board** (edit the roster and review applications). It can be edited or deleted like any custom role.

Nobody can give more access than they have: assigning a role, or adding or removing a permission on a role, needs every permission involved. Access is re-checked on every request, so changes apply on each person's next page load.

Hub tab visibility is a list of roles on each tab. A new tab starts visible to every existing role; a role created later sees no custom tabs until it's ticked for them (on the Roles page or in the tab editor). Admins see every tab. A tab with no roles ticked is visible to admins only. Opening a hidden tab's address shows "not found". Announcement text is plain: blank lines separate paragraphs and web addresses become links.

Ballots are private: the API only ever returns totals and the viewer's own vote. Members see totals after an election closes; roles with “See live results” see them live.

## Setup

1. Create a Supabase project and run `supabase/schema.sql` in its SQL editor.
2. Create a Google OAuth client with the redirect URI `http://localhost:3001/api/auth/callback/google` (plus your production URL).
3. Copy `.env.example` to `.env.local` and fill it in. Put your own email in `ADMIN_EMAILS` so you can sign in and add the roster.
4. Run:

```bash
npm install
npm run dev
```

The site runs at http://localhost:3001. In development, the login page also offers one-click sign-in as each role, which skips Google but still needs the database.
