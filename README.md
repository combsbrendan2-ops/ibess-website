# Website

Bare-bones Next.js (App Router) site with:

- A blank home page (`src/app/page.tsx`)
- A black header with buttons (`src/components/Navbar.tsx`)
- A member login page using Google sign-in via NextAuth (`src/app/auth/signin/page.tsx`)

## Getting started

```bash
npm install
npm run dev
```

Set `NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in a `.env.local` file.

Database: run `supabase/schema.sql` once in the Supabase SQL editor to create the `users`, `team_members`, and `audit_log` tables. The client lives in `src/lib/supabase.ts` and is server-only.
