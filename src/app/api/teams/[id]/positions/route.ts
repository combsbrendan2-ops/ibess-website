import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { escalationError, isUniqueViolation, missingPermissions } from '@/lib/role-admin';
import { normalizePermissions } from '@/lib/roles';
import { cleanPositionName, positionRoleName } from '@/lib/teams';
import { getTeam, loadTeamDetail } from '@/lib/teams-db';

/** Create a position. Body: { name, description?, permissions?: Permission[] } */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('teams.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const clean = cleanPositionName(body.name);
  if ('error' in clean) return badRequest(clean.error);
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 200) : '';
  const permissions = normalizePermissions(['hub.access', ...(Array.isArray(body.permissions) ? body.permissions : [])]);
  const missing = missingPermissions(user.permissions, permissions);
  if (missing.length) return escalationError(missing);

  try {
    const supabase = getSupabase();
    const team = await getTeam(id, supabase);
    if (!team) return NextResponse.json({ error: 'That team no longer exists.' }, { status: 404 });
    const { error } = await supabase.from('roles').insert({
      name: positionRoleName(team.name, clean.name),
      description,
      permissions,
      team_id: team.id,
      team_base: false,
      sort_order: 60,
    });
    if (error) {
      if (isUniqueViolation(error)) return NextResponse.json({ error: `${team.name} already has a position called “${clean.name}”.` }, { status: 409 });
      throw error;
    }
    await audit(user.email, 'team.position.created', 'team', id, { team: team.name, position: clean.name, permissions });
    return NextResponse.json({ detail: await loadTeamDetail(team, supabase) });
  } catch (error) {
    return serverError(error);
  }
}
