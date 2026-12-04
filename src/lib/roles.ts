/**
 * Permissions are fixed in code, because each one matches checks in the app.
 * Roles are data: admins create them and choose their permissions in the hub
 * (Roles page). Who holds which role lives in the role_assignments table.
 *
 * Three roles are built in:
 *  - member: everyone on the cohort roster holds it automatically.
 *  - alumni: roster members past their graduation date hold it instead of member.
 *  - admin:  always has every permission and can't be deleted.
 */

export type Permission =
  | 'hub.access'
  | 'elections.participate'
  | 'roster.view'
  | 'roster.edit'
  | 'applications.review'
  | 'elections.manage'
  | 'elections.results'
  | 'roles.assign'
  | 'roles.manage'
  | 'calendar.edit'
  | 'calendar.manage'
  | 'hub.tabs.edit'
  | 'teams.manage'
  | 'scheduling.manage'
  | 'view.overview'
  | 'view.calendar'
  | 'view.members'
  | 'view.teams'
  | 'view.scheduling';

export type PermissionInfo = {
  label: string;
  description: string;
  group: 'Membership' | 'Roster' | 'Elections' | 'Calendar' | 'Roles' | 'Hub content' | 'Teams' | 'Scheduling' | 'Panels';
  /** Permissions that come with this one, so the pages it unlocks are reachable. */
  implies: Permission[];
};

export const PERMISSIONS: Record<Permission, PermissionInfo> = {
  'hub.access': {
    label: 'Open the member hub',
    description: 'Sign in and see the hub. People off the roster can sign in only with a role that has this.',
    group: 'Membership',
    implies: [],
  },
  'elections.participate': {
    label: 'Run and vote in elections',
    description: 'Apply for a board position and cast a ballot.',
    group: 'Membership',
    implies: ['hub.access'],
  },
  'roster.view': {
    label: 'See the roster',
    description: 'See everyone on the cohort roster and their roles.',
    group: 'Roster',
    implies: ['hub.access', 'view.members'],
  },
  'roster.edit': {
    label: 'Edit the roster',
    description: 'Add or remove the emails that can sign in. Also opens the Onboarding settings page.',
    group: 'Roster',
    implies: ['hub.access', 'roster.view', 'view.members'],
  },
  'applications.review': {
    label: 'Review applications',
    description: 'Approve or deny requests to join. Approving adds the person to the roster.',
    group: 'Roster',
    implies: ['hub.access'],
  },
  'elections.manage': {
    label: 'Run elections',
    description: 'Create elections, approve candidates, open and close voting.',
    group: 'Elections',
    implies: ['hub.access'],
  },
  'elections.results': {
    label: 'See live results',
    description: 'See vote counts while an election is still open. Everyone sees them once it closes.',
    group: 'Elections',
    implies: ['hub.access'],
  },
  'calendar.edit': {
    label: 'Edit the calendar',
    description: 'Create, change and delete events on the member calendar. Everyone in the hub can see it.',
    group: 'Calendar',
    implies: ['hub.access', 'view.calendar'],
  },
  'calendar.manage': {
    label: 'Connect Google Calendar',
    description: 'Choose which Google Calendar the member calendar syncs with, and run a sync.',
    group: 'Calendar',
    implies: ['hub.access', 'calendar.edit', 'view.calendar'],
  },
  'roles.assign': {
    label: 'Assign roles',
    description: 'Give people roles from the roster. Only roles whose permissions they already have.',
    group: 'Roles',
    implies: ['hub.access', 'roster.view', 'view.members'],
  },
  'roles.manage': {
    label: 'Manage roles',
    description: 'Create, rename and delete roles, and change what they can do (within their own permissions).',
    group: 'Roles',
    implies: ['hub.access'],
  },
  'hub.tabs.edit': {
    label: 'Edit hub tabs',
    description: 'Create and edit hub tabs, post announcements and links, and choose which roles see each tab.',
    group: 'Hub content',
    implies: ['hub.access'],
  },
  'teams.manage': {
    label: 'Manage teams',
    description: 'Create teams, add and remove members, create team positions, and see every team.',
    group: 'Teams',
    implies: ['hub.access', 'roster.view', 'view.members', 'view.teams'],
  },
  'scheduling.manage': {
    label: 'Run scheduling polls',
    description: 'Create When2meet-style polls, assign people to fill them out, and close or delete them. Everyone assigned can answer.',
    group: 'Scheduling',
    implies: ['hub.access', 'roster.view', 'view.members', 'view.scheduling'],
  },
  'view.overview': {
    label: 'Overview',
    description: 'See the Overview panel: announcements, the week ahead and board summaries.',
    group: 'Panels',
    implies: ['hub.access'],
  },
  'view.calendar': {
    label: 'Calendar',
    description: 'See the member calendar.',
    group: 'Panels',
    implies: ['hub.access'],
  },
  'view.members': {
    label: 'Members',
    description: 'See the member directory.',
    group: 'Panels',
    implies: ['hub.access'],
  },
  'view.teams': {
    label: 'Teams',
    description: 'See the Teams panel and the teams you are on.',
    group: 'Panels',
    implies: ['hub.access'],
  },
  'view.scheduling': {
    label: 'Scheduling',
    description: 'See the Scheduling panel and answer polls assigned to you.',
    group: 'Panels',
    implies: ['hub.access'],
  },
};

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const PERMISSION_GROUPS = ['Membership', 'Roster', 'Elections', 'Calendar', 'Roles', 'Hub content', 'Teams', 'Scheduling', 'Panels'] as const;

/** The "can see this panel" permissions for built-in hub panels. */
export const VIEW_PERMISSIONS: Permission[] = ['view.overview', 'view.calendar', 'view.members', 'view.teams', 'view.scheduling'];

export const ADMIN_ROLE_ID = 'admin';
export const MEMBER_ROLE_ID = 'member';
export const ALUMNI_ROLE_ID = 'alumni';

/** Why the Alumni role can't be given or taken away by hand. */
export const ALUMNI_ROLE_MESSAGE = 'Alumni comes from the class year. Set the class year or alumni status instead.';

/** Member and Alumni come from the roster and class year, so nobody assigns them by hand. */
export const isRosterRole = (id: string) => id === MEMBER_ROLE_ID || id === ALUMNI_ROLE_ID;

export type Role = {
  id: string;
  name: string;
  description: string;
  permissions: Permission[];
  is_system: boolean;
  sort_order: number;
  /** Set on roles that belong to a team. */
  team_id?: string | null;
  /** The role whose holders are the team's members. */
  team_base?: boolean;
};

/** A role as the admin pages see it, with how many people hold it. */
export type RoleWithCount = Role & { holders: number; team_name?: string | null };

/** The role names and permissions a signed-in person has right now. */
export type Access = {
  roleIds: string[];
  roleNames: string[];
  permissions: Permission[];
};

export const NO_ACCESS: Access = { roleIds: [], roleNames: [], permissions: [] };

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && value in PERMISSIONS;
}

/** Keep known permissions, add the ones they imply, and return them in a stable order. */
export function normalizePermissions(value: unknown): Permission[] {
  const set = new Set<Permission>();
  for (const item of Array.isArray(value) ? value : []) {
    if (!isPermission(item)) continue;
    set.add(item);
    for (const implied of PERMISSIONS[item].implies) set.add(implied);
  }
  return ALL_PERMISSIONS.filter((p) => set.has(p));
}

/** Permissions a role really grants. Admin always gets everything. */
export function rolePermissions(role: Pick<Role, 'id' | 'permissions'>): Permission[] {
  return role.id === ADMIN_ROLE_ID ? [...ALL_PERMISSIONS] : normalizePermissions(role.permissions);
}

export function can(permissions: readonly string[] | null | undefined, permission: Permission): boolean {
  return !!permissions?.includes(permission);
}

export function canAny(permissions: readonly string[] | null | undefined, list: Permission[]): boolean {
  return list.some((p) => can(permissions, p));
}

/** True if `actor` holds every permission in `wanted`, so granting them isn't an escalation. */
export function holdsAll(actor: readonly string[], wanted: readonly Permission[]): boolean {
  return wanted.every((p) => actor.includes(p));
}

/** Can someone with `actor` permissions give or take away this role? */
export function canAssignRole(actor: readonly string[], role: Pick<Role, 'id' | 'permissions'>): boolean {
  if (isRosterRole(role.id)) return false; // comes from the roster and class year
  return can(actor, 'roles.assign') && holdsAll(actor, rolePermissions(role));
}

/** Combine roles into one person's access. */
export function accessFromRoles(roles: Role[]): Access {
  const sorted = [...roles].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const set = new Set<Permission>();
  for (const role of sorted) for (const p of rolePermissions(role)) set.add(p);
  return {
    roleIds: sorted.map((r) => r.id),
    roleNames: sorted.map((r) => r.name),
    permissions: ALL_PERMISSIONS.filter((p) => set.has(p)),
  };
}

/** Access used by the local-only dev sign-in, which doesn't touch the database. */
export const DEV_ACCESS: Record<'USER' | 'MEMBER' | 'ALUMNI' | 'EXEC' | 'ADMIN', Access> = {
  USER: NO_ACCESS,
  MEMBER: { roleIds: ['member'], roleNames: ['Cohort member'], permissions: ['hub.access', 'elections.participate', ...VIEW_PERMISSIONS] },
  ALUMNI: { roleIds: ['alumni'], roleNames: ['Alumni'], permissions: ['hub.access', ...VIEW_PERMISSIONS] },
  EXEC: {
    roleIds: ['member', 'exec'],
    roleNames: ['Cohort member', 'Executive board'],
    permissions: normalizePermissions(['elections.participate', 'roster.edit', 'applications.review', 'calendar.edit', ...VIEW_PERMISSIONS]),
  },
  ADMIN: { roleIds: ['member', 'admin'], roleNames: ['Cohort member', 'Admin'], permissions: [...ALL_PERMISSIONS] },
};
