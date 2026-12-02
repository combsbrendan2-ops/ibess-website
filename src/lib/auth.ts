import { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { isAdminEmail } from './admin';
import { getSupabase } from './supabase';
import { UserRole } from '@/types/next-auth';

// Dev Fast-Login is strictly restricted to local development.
// It can NEVER be enabled in production (checked again in each callback).
const isDevAuthEnabled = process.env.NODE_ENV === 'development';

const isDevOnly = () => process.env.NODE_ENV === 'development';

/** Look up a user row by email (snake_case columns from Supabase). */
async function findUserByEmail(email: string) {
  const { data, error } = await getSupabase()
    .from('users')
    .select('*')
    .eq('email', email)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      authorization: {
        params: {
          prompt: 'consent',
          access_type: 'offline',
          response_type: 'code',
          // These parameters help prevent the disallowed_useragent error
          include_granted_scopes: 'true',
          scope: 'openid email profile',
        },
      },
      httpOptions: {
        timeout: 10000,
      },
    }),
    ...(isDevAuthEnabled
      ? [
          CredentialsProvider({
            id: 'dev-login',
            name: 'Dev Fast Login',
            credentials: {
              role: { label: 'Role', type: 'text' },
            },
            async authorize(credentials) {
              // Fail-closed: reject anywhere outside local development
              if (!isDevOnly()) {
                console.error('[SECURITY ALERT] dev-login provider attempted outside development mode');
                return null;
              }

              const role = (credentials?.role as UserRole) || 'PROJECT_TEAM_MEMBER';
              const roleDisplay =
                role === 'ADMIN'
                  ? 'Admin'
                  : role === 'PROJECT_TEAM_MEMBER'
                  ? 'Project Team Member'
                  : role === 'GENERAL_MEMBER'
                  ? 'General Member'
                  : 'User';

              return {
                id: `dev-${role.toLowerCase().replace(/_/g, '-')}-id`,
                name: `Dev ${roleDisplay}`,
                email: `dev-${role.toLowerCase().replace(/_/g, '-')}@umich.edu`,
                roles: [role],
              };
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    async signIn({ user, account }) {
      // Dev Fast-Login bypass for local development
      if (account?.provider === 'dev-login') {
        if (!isDevOnly()) {
          console.error('[SECURITY ALERT] dev-login attempted outside development mode');
          return false;
        }
        console.log('DEV FAST-LOGIN SUCCESS:', {
          roles: (user as any)?.roles,
          email: user?.email,
          timestamp: new Date().toISOString(),
        });
        return true;
      }

      // Only allow UofM email addresses
      if (!user.email || !user.email.endsWith('@umich.edu')) {
        console.log('GOOGLE SIGN-IN REJECTED - Invalid email domain:', {
          email: user.email,
          required: '@umich.edu',
          timestamp: new Date().toISOString(),
        });
        return false;
      }

      try {
        console.log('GOOGLE SIGN-IN ATTEMPT:', {
          email: user.email,
          name: user.name,
          provider: account?.provider,
          timestamp: new Date().toISOString(),
        });

        const supabase = getSupabase();
        let dbUser = await findUserByEmail(user.email);

        // First sign-in: create the user with a default role
        if (!dbUser) {
          const roles = isAdminEmail(user.email) ? ['ADMIN'] : ['USER'];
          const { data: created, error: insertError } = await supabase
            .from('users')
            .insert({
              email: user.email,
              name: user.name || '',
              image: user.image || null,
              google_id: account?.providerAccountId ?? null,
              roles,
              profile: { major: null, school: null, graduationYear: null, phone: null },
            })
            .select('*')
            .single();
          if (insertError) throw insertError;

          console.log('NEW USER CREATED:', {
            email: user.email,
            name: user.name,
            roles,
            userId: created.id,
            timestamp: new Date().toISOString(),
          });

          // Audit log for new user creation (does not block sign-in)
          const { error: auditError } = await supabase.from('audit_log').insert({
            user_id: created.id,
            user_email: user.email,
            action: 'user.created',
            target_type: 'User',
            target_id: created.id,
            meta: {
              name: user.name,
              email: user.email,
              roles,
              createdVia: 'Google Sign-in',
              isAdmin: isAdminEmail(user.email),
            },
            ip: 'google-oauth',
            user_agent: 'Google OAuth Provider',
          });
          if (auditError) {
            console.error('Failed to create audit log for new user:', auditError);
          }

          dbUser = created;
        } else {
          // Keep name, image, and Google ID in sync with the latest sign-in
          const updates: Record<string, unknown> = {};
          if (user.name && user.name !== dbUser.name) updates.name = user.name;
          if (user.image && user.image !== dbUser.image) updates.image = user.image;
          if (account?.providerAccountId && !dbUser.google_id) {
            updates.google_id = account.providerAccountId;
          }

          if (Object.keys(updates).length > 0) {
            updates.updated_at = new Date().toISOString();
            const { error: updateError } = await supabase
              .from('users')
              .update(updates)
              .eq('email', user.email);
            if (updateError) throw updateError;

            console.log('USER UPDATED ON SIGN-IN:', {
              email: user.email,
              updates: Object.keys(updates),
              timestamp: new Date().toISOString(),
            });
          }

          // Refetch so the rest of the flow sees current state
          dbUser = await findUserByEmail(user.email);
        }

        // Auto-create a TeamMember for PROJECT_TEAM_MEMBER users without one
        if ((dbUser?.roles ?? []).includes('PROJECT_TEAM_MEMBER') && !dbUser?.team_member_id) {
          try {
            const { data: existing, error: findError } = await supabase
              .from('team_members')
              .select('id')
              .eq('email', user.email)
              .maybeSingle();
            if (findError) throw findError;

            let teamMemberId: string | undefined = existing?.id;

            if (!teamMemberId) {
              const { data: newMember, error: tmError } = await supabase
                .from('team_members')
                .insert({
                  name: user.name || user.email.split('@')[0] || 'Team Member',
                  email: user.email,
                  role: 'Project Team Member',
                  year: new Date().getFullYear().toString(),
                  image_url: user.image || null,
                  featured: false,
                  active: true,
                  member_type: 'analyst',
                  sort_order: 100,
                  join_date: new Date().toISOString(),
                })
                .select('id')
                .single();
              if (tmError) throw tmError;
              teamMemberId = newMember.id;

              console.log('AUTO-CREATED TEAM MEMBER:', {
                email: user.email,
                teamMemberId,
                timestamp: new Date().toISOString(),
              });
            }

            // Link user to TeamMember
            const { error: linkError } = await supabase
              .from('users')
              .update({ team_member_id: teamMemberId, updated_at: new Date().toISOString() })
              .eq('email', user.email);
            if (linkError) throw linkError;

            console.log('AUTO-LINKED USER TO TEAM MEMBER:', {
              email: user.email,
              teamMemberId,
              timestamp: new Date().toISOString(),
            });
          } catch (teamMemberError) {
            console.error('Failed to auto-create/link TeamMember:', teamMemberError);
            // Don't fail sign-in if TeamMember creation fails
          }
        }

        console.log('GOOGLE SIGN-IN SUCCESS:', {
          email: user.email,
          timestamp: new Date().toISOString(),
        });
        return true;
      } catch (error) {
        console.error('GOOGLE SIGN-IN ERROR:', {
          email: user.email,
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
          timestamp: new Date().toISOString(),
        });
        return false;
      }
    },
    async session({ session, token }) {
      if (session?.user && token) {
        // Add user ID and roles to session from token
        session.user.id = token.sub || (token.id as string) || '';
        session.user.roles = token.roles || ['USER'];
        if (token.isDevUser) {
          session.user.name = token.name || session.user.name;
          session.user.email = token.email || session.user.email;
        }
        // Access token for Google API calls
        session.accessToken = token.accessToken as string;
      }
      return session;
    },
    async jwt({ token, user, account }) {
      if (user && account) {
        // Store the access token for Google API calls
        token.accessToken = account.access_token;
      }

      // Dev Fast-Login state is kept in the token, not the database
      if (account?.provider === 'dev-login' || token.isDevUser) {
        if (!isDevOnly()) {
          return {} as typeof token; // Fail closed if somehow outside development
        }
        if (user) {
          token.roles = (user as any).roles || ['PROJECT_TEAM_MEMBER'];
          token.isDevUser = true;
          token.name = user.name || 'Dev User';
          token.email = user.email || 'dev@umich.edu';
        }
        return token;
      }

      // Always fetch the latest roles from the database
      if (token.email) {
        try {
          const { data: dbUser, error } = await getSupabase()
            .from('users')
            .select('roles')
            .eq('email', token.email)
            .maybeSingle();
          if (error) throw error;

          if (dbUser && dbUser.roles) {
            token.roles = dbUser.roles;
          } else if (user && account && isAdminEmail(token.email)) {
            // New admin not yet in the database
            token.roles = ['ADMIN'];
          } else {
            token.roles = ['USER'];
          }
        } catch (error) {
          console.error('Error fetching user roles:', error);
          // Fallback if the database is unavailable
          if (user && account && isAdminEmail(token.email)) {
            token.roles = ['ADMIN'];
          } else {
            token.roles = token.roles || ['USER'];
          }
        }
      }

      return token;
    },
    async redirect({ url, baseUrl }) {
      // Same-origin URLs
      if (url.startsWith(baseUrl)) return url;
      // Relative URLs
      if (url.startsWith('/')) return baseUrl + url;
      return baseUrl;
    },
  },
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  session: {
    strategy: 'jwt',
  },
};
