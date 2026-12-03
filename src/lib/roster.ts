import { getSupabase } from './supabase';
import { isAdminEmail } from './admin';
import { storableRoles } from './roles';
import type { UserRole } from '@/types/next-auth';

/**
 * Everything about a person's access, computed from the database:
 * stored roles (EXEC/ADMIN) plus MEMBER when their email is on the roster.
 */
export async function loadAccess(rawEmail: string): Promise<{
  onRoster: boolean;
  storedRoles: UserRole[];
  roles: UserRole[];
  userExists: boolean;
}> {
  const email = rawEmail.toLowerCase();
  const supabase = getSupabase();
  const [rosterRes, userRes] = await Promise.all([
    supabase.from('roster').select('email').eq('email', email).maybeSingle(),
    supabase.from('users').select('roles').eq('email', email).maybeSingle(),
  ]);
  if (rosterRes.error) throw rosterRes.error;
  if (userRes.error) throw userRes.error;

  const onRoster = !!rosterRes.data;
  const storedRoles = storableRoles(userRes.data?.roles ?? (isAdminEmail(email) ? ['ADMIN'] : []));
  const roles = new Set<UserRole>(storedRoles);
  if (onRoster) roles.add('MEMBER');

  return {
    onRoster,
    storedRoles,
    roles: (['USER', 'MEMBER', 'EXEC', 'ADMIN'] as UserRole[]).filter((r) => r === 'USER' || roles.has(r)),
    userExists: !!userRes.data,
  };
}

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

export function isValidEmail(email: string) {
  return email.length <= 254 && EMAIL.test(email);
}

/** Applications are limited to University of Michigan addresses. */
export const APPLY_EMAIL_DOMAIN = 'umich.edu';

export function isUmichEmail(email: string) {
  return email.toLowerCase().endsWith(`@${APPLY_EMAIL_DOMAIN}`);
}

/**
 * Parse pasted roster text: one person per line, as "email", "Name, email",
 * "email, Name" or "Name <email>". Returns valid entries and the lines it skipped.
 */
export function parseRosterText(text: string): { entries: { email: string; name: string }[]; skipped: string[] } {
  const entries = new Map<string, { email: string; name: string }>();
  const skipped: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const angle = line.match(/^(.*)<([^>]+)>\s*$/);
    let email = '';
    let name = '';
    if (angle) {
      email = angle[2].trim();
      name = angle[1].replace(/[",]/g, '').trim();
    } else {
      const parts = line.split(/[,\t;]/).map((p) => p.trim().replace(/^"|"$/g, ''));
      const emailIndex = parts.findIndex((p) => EMAIL.test(p));
      if (emailIndex >= 0) {
        email = parts[emailIndex];
        name = parts.filter((_, i) => i !== emailIndex).join(' ').trim();
      }
    }

    email = email.toLowerCase();
    if (!EMAIL.test(email)) {
      // Header rows like "email,name" are skipped quietly
      if (!/^(e-?mail|name)\b/i.test(line)) skipped.push(line);
      continue;
    }
    entries.set(email, { email, name });
  }

  return { entries: [...entries.values()], skipped };
}
