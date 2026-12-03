# IBESS website

Site for the Integrated Business and Engineering Student Society, the IBE cohort at the University of Michigan. Next.js (App Router), NextAuth with Google sign-in, Supabase (Postgres), Tailwind CSS v4.

## What's here

- **Landing page** (`src/app/page.tsx`): a full-screen constellation of 60 points (one per cohort member) that the cursor pulls together, with a tagline, member login, and a contact email (`src/components/landing/Constellation.tsx`).
- **Member login** (`src/app/auth/signin/page.tsx`): Google sign-in. Only emails on the cohort roster (plus `ADMIN_EMAILS` and anyone with a board role) can sign in.
- **Member hub** (`src/app/hub`):
  - Overview
  - Board elections: run for a position and vote
- **Board tools** (`src/app/hub/admin`):
  - Cohort roster: add people (paste one per line) or remove them
  - Run elections: create elections and positions, approve candidates, open and close voting, see live totals
  - Permissions: give or remove the Executive board and Admin roles

## Roles

| Role | Can do |
| --- | --- |
| Member (`MEMBER`) | Everything in the hub: run for the board and vote |
| Executive board (`EXEC`) | Everything a member can, plus edit the roster |
| Admin (`ADMIN`) | Everything, including elections and permissions |

Membership comes from the roster, not a stored role: removing someone from the roster takes their access away on their next request. The permission table lives in `src/lib/roles.ts` and is enforced in every API route. Nobody can remove the last admin.

Ballots are private: the API only ever returns totals and the viewer's own vote. Members see totals after an election closes; admins see them live.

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
