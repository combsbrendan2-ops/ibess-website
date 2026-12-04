/**
 * Hub panels: the single list the sidebar, the Roles editor and the page
 * guards all read, so they can't disagree about what a panel is or what makes
 * it visible. A panel is visible to someone who holds its `view` permission;
 * `details` are the extra abilities shown under it in the Roles editor.
 * Custom tabs are not listed here: their visibility is stored on each tab.
 * "My profile" is always visible and isn't a panel.
 */
import { VIEW_PERMISSIONS, type Permission } from './roles';

export type Panel = {
  id: string;
  label: string;
  href: string;
  section: 'hub' | 'board';
  view: Permission;
  details: Permission[];
  /** False for a page that shares another panel's permission, so the Roles editor doesn't show a second switch for it. */
  editorCard?: boolean;
};

export const PANELS: Panel[] = [
  { id: 'overview', label: 'Overview', href: '/hub', section: 'hub', view: 'view.overview', details: [] },
  { id: 'calendar', label: 'Calendar', href: '/hub/calendar', section: 'hub', view: 'view.calendar', details: ['calendar.edit'] },
  { id: 'members', label: 'Members', href: '/hub/members', section: 'hub', view: 'view.members', details: ['roster.view', 'roster.edit'] },
  { id: 'teams', label: 'Teams', href: '/hub/teams', section: 'hub', view: 'view.teams', details: ['teams.manage'] },
  { id: 'scheduling', label: 'Scheduling', href: '/hub/schedule', section: 'hub', view: 'view.scheduling', details: ['scheduling.manage'] },
  { id: 'elections', label: 'Board elections', href: '/hub/elections', section: 'hub', view: 'elections.participate', details: [] },
  { id: 'applications', label: 'Applications', href: '/hub/admin/applications', section: 'board', view: 'applications.review', details: [] },
  { id: 'run-elections', label: 'Run elections', href: '/hub/admin/elections', section: 'board', view: 'elections.manage', details: ['elections.results'] },
  { id: 'calendar-sync', label: 'Calendar sync', href: '/hub/admin/calendar', section: 'board', view: 'calendar.manage', details: [] },
  { id: 'roles', label: 'Roles', href: '/hub/admin/roles', section: 'board', view: 'roles.manage', details: ['roles.assign'] },
  { id: 'hub-tabs', label: 'Hub tabs', href: '/hub/admin/tabs', section: 'board', view: 'hub.tabs.edit', details: [] },
  // Opens with "Edit the roster" (a Members ability), so it has no switch of its own
  { id: 'onboarding', label: 'Onboarding', href: '/hub/admin/onboarding', section: 'board', view: 'roster.edit', details: [], editorCard: false },
];

export const panelById = (id: string) => PANELS.find((p) => p.id === id);

/** New roles start with the visibility Cohort member has. */
export const DEFAULT_NEW_ROLE_PERMISSIONS: Permission[] = ['hub.access', 'elections.participate', ...VIEW_PERMISSIONS];

/** The defaults an actor is allowed to hand out (they can only grant what they hold). */
export function defaultsFor(actor: readonly string[]): Permission[] {
  return DEFAULT_NEW_ROLE_PERMISSIONS.filter((p) => actor.includes(p));
}

/** The built-in panels someone with these permissions can see, in sidebar order. */
export function visiblePanels(permissions: readonly string[]): Panel[] {
  return PANELS.filter((p) => permissions.includes(p.view));
}

/**
 * Where to send someone who opened a panel they can't see: the first panel
 * they can, else their first custom tab, else My profile (never hidden, so
 * this can't loop).
 */
export function firstVisibleHref(permissions: readonly string[], tabs: { id: string }[]): string {
  const first = visiblePanels(permissions).find((p) => p.section === 'hub');
  if (first) return first.href;
  if (tabs.length > 0) return `/hub/tabs/${tabs[0].id}`;
  return '/hub/profile';
}
