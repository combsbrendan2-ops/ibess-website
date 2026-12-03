import { ADMIN_ROLE_ID, ALUMNI_ROLE_ID, MEMBER_ROLE_ID } from './roles';

export type AlumniOverride = 'alumni' | 'member';

/**
 * Alumni once June 1 of the grad year (UTC) has passed, unless a board member
 * set an override: 'alumni' forces alumni, 'member' forces a current member.
 */
export function isAlumni(gradYear: number | null, override: AlumniOverride | null, now: Date = new Date()): boolean {
  if (override === 'alumni') return true;
  if (override === 'member') return false;
  if (gradYear === null) return false;
  return now.getTime() >= Date.UTC(gradYear, 5, 1);
}

/** Role ids someone holds. Alumni swap Member for Alumni; assigned board roles stay. */
export function heldRoleIds(input: {
  onRoster: boolean;
  alumni: boolean;
  assigned: readonly string[];
  isAdminEmail: boolean;
}): Set<string> {
  const held = new Set(input.assigned);
  if (input.onRoster) held.add(input.alumni ? ALUMNI_ROLE_ID : MEMBER_ROLE_ID);
  if (input.isAdminEmail) held.add(ADMIN_ROLE_ID);
  return held;
}
