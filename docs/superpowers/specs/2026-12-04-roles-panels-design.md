# Roles page by panel: design

Approved in conversation on 2026-12-04.

## Intent
The Roles page is one long editor: a flat permission list plus a separate "Hub tabs" checklist. The owner wants Discord-style clean role permissions: pick a role, then set what it can see and do, grouped by hub panel, with every panel's visibility controllable per role.

## Goals
- Every hub panel (Overview, Calendar, Members, Teams, Scheduling, Board elections, each custom tab, and each board tool) has a **Visible** switch per role.
- A role's abilities for a panel (e.g. Calendar: add/edit events, connect Google Calendar) appear as checkboxes under that panel's card, only when it is visible.
- Roles list: general roles first, then one collapsible group per team (base role + positions).
- Hidden panels are hidden from the menu AND refused by their pages and APIs.
- Nobody loses access when this ships.

## Non-goals
Per-person overrides, Discord-style role hierarchy/ordering, restyling poll/team pages, changing who can grant what (the "only grant what you hold" rule stays).

## Constraints
- Permissions stay fixed in code (`src/lib/roles.ts`); roles are data. Visibility for built-in panels becomes new permissions; custom tabs keep `hub_tabs.visible_role_ids`.
- My profile is always visible (onboarding and own data depend on it).
- Admin always holds everything.
- Sign-in still needs `hub.access` ("Open the member hub").

## Approaches
1. **New view permissions in the existing permission system (chosen).** Fits `can()` checks everywhere, the escalation rule and the audit trail. 
2. A separate per-panel role list like custom tabs. Rejected: access would live in two places and every API check needs its own lookup.

## Design
- New permissions: `view.overview`, `view.calendar`, `view.members`, `view.teams`, `view.scheduling`. Board elections' visibility is the existing `elections.participate`; each board tool's visibility is its existing main permission (`applications.review`, `elections.manage`, `calendar.manage`, `roles.manage`, `hub.tabs.edit`).
- A **panel registry** in `src/lib/panels.ts` describes each panel: id, label, href, the permission that makes it visible, and its detail permissions. It drives the editor, the sidebar and the page guards, so they cannot disagree.
- **Migration** (`schema.sql`): append every `view.*` permission to every existing role that has `hub.access` (idempotent: only where missing). Admin gets all. A role later stripped of one is not re-granted, because the migration runs once per missing permission... see Left to the builder.
- **New roles** start with the visibility of Cohort member.
- **Enforcement:** hub nav filters by the registry; pages for Calendar, Members, Teams, Scheduling redirect to the first visible panel; Overview likewise; `/api/calendar/events`, `/api/members`, `/api/teams`, `/api/polls` GET require the matching view permission.
- **Editor:** left role list (general, then team groups); right pane name/description + one card per panel in sidebar order: Visible switch, detail checkboxes beneath when visible, custom tabs as cards with just the switch, then board tools. Sticky save bar. Team roles: name read-only here with a note.

## Left to the builder
- Migration idempotency: re-running the schema must not re-grant a `view.*` permission an admin removed. Use a one-time marker (an `app_settings` flag) or add `view.*` only when the role has none of them.
- Exact copy and styling, consistent with existing hub UI.

## Amendment (2026-12-04, same day)
- **Teams are created, renamed and deleted from the Roles page** (team groups in the role list get these controls; needs `teams.manage`). The Teams hub page keeps the member list and polls.
- **"Positions" is removed from teams** (UI, API and wording). A team has a base role (membership); any other role for a team is just a role created inside that team's group on the Roles page ("New role in this team"). Stored as `Team: Role`, shown without the prefix, renamable and deletable on the Roles page; only the base role's name and deletion are tied to the team.
- **Role membership by search:** a role's editor has a Members section: holders shown as removable chips and a combobox that searches the roster by name or email, with a dropdown of matches (like an email "To" field). Adding or removing applies immediately. The same picker replaces the "paste emails" box when adding people to a team. Needs `roles.assign` (roles) or `teams.manage` (teams). Picker offers roster people only.
- New endpoint `GET /api/admin/people?q=` (roster search, max 8) for people who can assign roles, manage teams or run polls; `GET /api/admin/roles/[id]/members` lists holders.
