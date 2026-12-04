/**
 * Teams: pure helpers. Database access is in teams-db.ts.
 *
 * Each team owns one "base" role (holding it means being on the team) and any
 * number of position roles. Role names are unique across the hub, so a team's
 * roles are stored as "Team name" and "Team name: Position".
 */

export const MAX_TEAM_NAME = 40;
export const MAX_TEAM_DESCRIPTION = 200;
export const MAX_POSITION_NAME = 40;

export type Team = { id: string; name: string; description: string };

export type TeamPosition = {
  /** The role id. */
  id: string;
  /** Just the position, e.g. "Lead". */
  name: string;
  description: string;
  permissions: string[];
};

export type TeamMember = {
  email: string;
  name: string;
  positionIds: string[];
  /** Has connected their Google Calendar for scheduling. */
  connected: boolean;
};

export type TeamDetail = {
  team: Team;
  baseRoleId: string;
  positions: TeamPosition[];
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

export function cleanPositionName(value: unknown): { name: string } | { error: string } {
  const name = typeof value === 'string' ? squash(value).replace(/:/g, '') : '';
  if (!name || name.length > MAX_POSITION_NAME) {
    return { error: `Give the position a name of 1 to ${MAX_POSITION_NAME} characters.` };
  }
  return { name };
}

/** The stored role name for a team's position. */
export const positionRoleName = (teamName: string, position: string) => `${teamName}: ${position}`;

/** "Finance Team: Lead" → "Lead". */
export function positionLabel(teamName: string, roleName: string) {
  const prefix = `${teamName}: `;
  return roleName.startsWith(prefix) ? roleName.slice(prefix.length) : roleName;
}

/** The role name after a team is renamed. */
export function renamedRole(oldTeam: string, newTeam: string, roleName: string) {
  if (roleName === oldTeam) return newTeam;
  const prefix = `${oldTeam}: `;
  return roleName.startsWith(prefix) ? `${newTeam}: ${roleName.slice(prefix.length)}` : roleName;
}
