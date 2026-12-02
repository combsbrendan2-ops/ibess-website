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

Set `NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `MONGODB_URI` (see `src/lib/mongodb.ts`) in a `.env.local` file.
