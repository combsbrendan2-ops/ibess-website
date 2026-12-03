import 'next-auth';

/**
 * USER   - signed in, but not on the cohort roster (no hub access)
 * MEMBER - on the cohort roster (derived from the roster table, never stored)
 * EXEC   - executive board (can also manage the roster)
 * ADMIN  - full access, including permissions and elections
 */
export type UserRole = 'USER' | 'MEMBER' | 'EXEC' | 'ADMIN';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      roles: UserRole[];
    };
    accessToken?: string;
  }

  interface User {
    id: string;
    roles: UserRole[];
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    roles: UserRole[];
    accessToken?: string;
    isDevUser?: boolean;
  }
}
