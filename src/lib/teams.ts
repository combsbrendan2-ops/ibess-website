/**
 * Teams: pure helpers. Database access is in teams-db.ts.
 *
 * Each team owns one "base" role (holding it means being on the team); any
 * other role for a team is created inside the team's group on the Roles page.
 * Role names are unique across the hub, so they are stored as "Team name"
 * (base) and "Team name: Role".
 */

export const MAX_TEAM_NAME = 40;
export const MAX_TEAM_DESCRIPTION = 200;
export const MAX_TEAM_ROLE_NAME = 40;

export type Team = { id: string; name: string; description: string };

export type TeamMember = {
  email: string;
  name: string;
};

export type TeamDetail = {
  team: Team;
  baseRoleId: string;
  members: TeamMember[];
};

const squash = (value: string) => value.trim().replace(/\s+/g, ' ');

export function cleanTeamText(body: { name?: unknown; description?: unknown }) {
  const name = typeof body.name === 'string' ? squash(body.name) : undefined;
  const description = typeof body.description === 'string' ? body.description.trim() : undefined;
  if (name !== undefined && (name.length === 0 || name.length > MAX_TEAM_NAME)) {
    return { error: `Give the team a name of 1 to ${MAX_TEAM_NAME} characters.` };
  }
  if (description !== undefined && description.length > MAX_TEAM_DESCRIPTION) {
    return { error: `Keep the description under ${MAX_TEAM_DESCRIPTION} characters.` };
  }
  return { name, description };
}

/** A team role's own name (without the team prefix). Colons are dropped: they separate team from role. */
export function cleanTeamRoleName(value: unknown): { name: string } | { error: string } {
  const name = typeof value === 'string' ? squash(value).replace(/:/g, '') : '';
  if (!name || name.length > MAX_TEAM_ROLE_NAME) {
    return { error: `Give the role a name of 1 to ${MAX_TEAM_ROLE_NAME} characters.` };
  }
  return { name };
}

/** The stored role name for a role inside a team. */
export const teamRoleName = (teamName: string, role: string) => `${teamName}: ${role}`;

/** "Finance Team: Lead" → "Lead". The team's base role keeps its full name. */
export function teamRoleLabel(teamName: string, roleName: string) {
  const prefix = `${teamName}: `;
  return roleName.startsWith(prefix) ? roleName.slice(prefix.length) : roleName;
}

/** The role name after a team is renamed. */
export function renamedRole(oldTeam: string, newTeam: string, roleName: string) {
  if (roleName === oldTeam) return newTeam;
  const prefix = `${oldTeam}: `;
  return roleName.startsWith(prefix) ? `${newTeam}: ${roleName.slice(prefix.length)}` : roleName;
}
