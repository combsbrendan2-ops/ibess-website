import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { isUniqueViolation } from '@/lib/role-admin';
import { cleanTeamText } from '@/lib/teams';
import { deleteTeam, getTeam, loadTeamDetail, updateTeam } from '@/lib/teams-db';

/** Rename a team or change its description. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const text = cleanTeamText(body);
  if (text.error) return badRequest(text.error);

  try {
    const team = await getTeam(id);
    if (!team) return NextResponse.json({ error: 'That team no longer exists.' }, { status: 404 });
    await updateTeam(team, { name: text.name, description: text.description });
    await audit(user.email, 'team.updated', 'team', id, { from: team.name, to: text.name ?? team.name });
    const updated = (await getTeam(id))!;
    return NextResponse.json({ detail: await loadTeamDetail(updated) });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json({ error: `There’s already a team or role called “${text.name}”.` }, { status: 409 });
    }
    return serverError(error);
  }
}

/** Delete a team. Its members lose its roles. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  try {
    const team = await getTeam(id);
    if (!team) return NextResponse.json({ error: 'That team no longer exists.' }, { status: 404 });
    await deleteTeam(team);
    await audit(user.email, 'team.deleted', 'team', id, { name: team.name });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error);
  }
}
