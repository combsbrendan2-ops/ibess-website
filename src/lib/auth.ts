import { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { getSupabase } from './supabase';
import { DEV_ACCESS, can } from './roles';
import { loadAccess } from './access';
import { audit } from './audit';

// Dev Fast-Login is strictly restricted to local development.
// It can NEVER be enabled in production (checked again in each callback).
const isDevOnly = () => process.env.NODE_ENV === 'development';

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      authorization: {
        params: {
          prompt: 'select_account',
          response_type: 'code',
          scope: 'openid email profile',
        },
      },
      httpOptions: { timeout: 10000 },
    }),
    ...(isDevOnly()
      ? [
          CredentialsProvider({
            id: 'dev-login',
            name: 'Dev Fast Login',
            credentials: { role: { label: 'Role', type: 'text' } },
            async authorize(credentials) {
              if (!isDevOnly()) {
                console.error('[SECURITY ALERT] dev-login provider attempted outside development mode');
                return null;
              }
              const raw = String(credentials?.role ?? 'USER');
              const role = (raw in DEV_ACCESS ? raw : 'USER') as keyof typeof DEV_ACCESS;
              const slug = role.toLowerCase();
              const access = DEV_ACCESS[role];
              return {
                id: `dev-${slug}`,
                name: `Dev ${role.charAt(0)}${slug.slice(1)}`,
                email: `dev-${slug}@example.test`,
                roleIds: access.roleIds,
                roleNames: access.roleNames,
                permissions: access.permissions,
              };
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    /**
     * Sign-in needs the "Open the member hub" permission: everyone on the
     * roster has it through the Member role, and people off the roster can
     * get it from another role (e.g. Admin, or anyone in ADMIN_EMAILS).
     */
    async signIn({ user, account }) {
      if (account?.provider === 'dev-login') {
        return isDevOnly();
      }

      const email = user.email?.toLowerCase();
      if (!email) return '/auth/error?error=NotOnRoster';

      try {
        const access = await loadAccess(email);
        if (!can(access.permissions, 'hub.access')) {
          console.log('Sign-in rejected: not on the cohort roster', { email });
          return '/auth/error?error=NotOnRoster';
        }

        const supabase = getSupabase();
        if (!access.onRoster) {
          const { error } = await supabase
            .from('roster')
            .upsert(
              { email, name: user.name ?? '', added_by: 'auto' },
              { onConflict: 'email', ignoreDuplicates: true }
            );
          if (error) throw error;
          await audit(email, 'roster.auto_add', 'roster', email);
        }
        if (!access.userExists) {
          const { error } = await supabase.from('users').insert({
            email,
            name: user.name || '',
            image: user.image || null,
            google_id: account?.providerAccountId ?? null,
          });
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('users')
            .update({
              ...(user.name ? { name: user.name } : {}),
              ...(user.image ? { image: user.image } : {}),
              ...(account?.providerAccountId ? { google_id: account.providerAccountId } : {}),
              updated_at: new Date().toISOString(),
            })
            .eq('email', email);
          if (error) throw error;
        }
        return true;
      } catch (error) {
        console.error('Sign-in failed while checking the roster:', error);
        return '/auth/error?error=Callback';
      }
    },

    async jwt({ token, user, account }) {
      // Dev Fast-Login keeps its role in the token, not the database
      if (account?.provider === 'dev-login' || token.isDevUser) {
        if (!isDevOnly()) return {} as typeof token;
        if (user) {
          token.roleIds = user.roleIds ?? [];
          token.roleNames = user.roleNames ?? [];
          token.permissions = user.permissions ?? [];
          token.isDevUser = true;
        }
        return token;
      }

      // Re-check the roster and roles on every request, so removing someone
      // from the roster or changing their role applies immediately.
      if (token.email) {
        try {
          const access = await loadAccess(token.email);
          token.roleIds = access.roleIds;
          token.roleNames = access.roleNames;
          token.permissions = access.permissions;
        } catch (error) {
          console.error('Could not load roles; keeping the previous ones.', error);
          token.roleIds = token.roleIds ?? [];
          token.roleNames = token.roleNames ?? [];
          token.permissions = token.permissions ?? [];
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub || '';
        session.user.roleIds = token.roleIds ?? [];
        session.user.roleNames = token.roleNames ?? [];
        session.user.permissions = token.permissions ?? [];
        if (token.isDevUser) {
          session.user.name = token.name || session.user.name;
          session.user.email = token.email || session.user.email;
        }
      }
      return session;
    },

    async redirect({ url, baseUrl }) {
      if (url.startsWith(baseUrl)) return url;
      if (url.startsWith('/')) return baseUrl + url;
      return baseUrl;
    },
  },
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  session: { strategy: 'jwt' },
};
