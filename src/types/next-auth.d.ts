import 'next-auth';
import type { Permission } from '@/lib/roles';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      /** Names of the roles this person holds, for display */
      roleNames: string[];
      permissions: Permission[];
    };
    accessToken?: string;
  }

  interface User {
    id: string;
    roleNames?: string[];
    permissions?: Permission[];
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    roleNames?: string[];
    permissions?: Permission[];
    accessToken?: string;
    isDevUser?: boolean;
  }
}
