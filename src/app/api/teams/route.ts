import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { isUniqueViolation } from '@/lib/role-admin';
import { cleanTeamText } from '@/lib/teams';
import { createTeam, listTeams } from '@/lib/teams-db';

/** Create a team. Body: { name, description? } */
export async function POST(request: Request) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const text = cleanTeamText(body);
  if (text.error) return badRequest(text.error);
  if (!text.name) return badRequest('Give the team a name.');

  try {
    const team = await createTeam(text.name, text.description ?? '', user.email);
    await audit(user.email, 'team.created', 'team', team.id, { name: team.name });
    return NextResponse.json({ team, teams: await listTeams() });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json({ error: `There’s already a team or role called “${text.name}”.` }, { status: 409 });
    }
    return serverError(error);
  }
}
