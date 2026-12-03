const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

export function isValidEmail(email: string) {
  return email.length <= 254 && EMAIL.test(email);
}

/** Grade levels a roster person can be given. Keep in step with the check in supabase/schema.sql. */
export const GRADE_LEVELS = ['Freshman', 'Sophomore', 'Junior', 'Senior', 'Graduate'] as const;
export type GradeLevel = (typeof GRADE_LEVELS)[number];

export const MAX_ROSTER_NAME = 80;

/**
 * Clean a roster edit. Only name and grade level can change; an `email` field
 * is refused because email is the key for sign-in and roles. A missing field
 * means "leave it alone". Returns an error message or the clean values.
 */
export function cleanRosterEdit(body: Record<string, unknown>):
  | { error: string }
  | { name?: string; grade_level?: GradeLevel | null } {
  if ('email' in body) return { error: 'Emails can’t be changed. Remove the person and add them again instead.' };

  const out: { name?: string; grade_level?: GradeLevel | null } = {};
  if (body.name !== undefined) {
    if (typeof body.name !== 'string') return { error: 'The name must be text.' };
    const name = body.name.trim().replace(/\s+/g, ' ');
    if (name.length > MAX_ROSTER_NAME) return { error: `Keep the name under ${MAX_ROSTER_NAME} characters.` };
    out.name = name;
  }
  if (body.grade_level !== undefined) {
    if (body.grade_level === null || body.grade_level === '') {
      out.grade_level = null;
    } else if ((GRADE_LEVELS as readonly unknown[]).includes(body.grade_level)) {
      out.grade_level = body.grade_level as GradeLevel;
    } else {
      return { error: `Choose a grade level from: ${GRADE_LEVELS.join(', ')}, or leave it blank.` };
    }
  }
  return out;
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
