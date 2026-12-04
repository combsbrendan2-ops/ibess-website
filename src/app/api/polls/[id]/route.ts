import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { addInvitees, getPoll, resolveInvitees } from '@/lib/polls-db';

/** Close or reopen a poll, or assign more people. Body: { closed?, teamId?, emails?[], everyone? } */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('scheduling.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  try {
    const supabase = getSupabase();
    const poll = await getPoll(id, user.email, true, supabase);
    if (!poll) return NextResponse.json({ error: 'That poll no longer exists.' }, { status: 404 });

    if (typeof body.closed === 'boolean') {
      const { error } = await supabase.from('meeting_polls').update({ closed: body.closed }).eq('id', id);
      if (error) throw error;
      await audit(user.email, body.closed ? 'poll.closed' : 'poll.reopened', 'poll', id, { title: poll.title });
    }

    const teamId = typeof body.teamId === 'string' && body.teamId ? body.teamId : null;
    const emails = Array.isArray(body.emails) ? body.emails.filter((e: unknown): e is string => typeof e === 'string') : [];
    if (teamId || emails.length || body.everyone) {
      const invitees = await resolveInvitees({ teamId, emails, everyone: !!body.everyone }, supabase);
      if ('error' in invitees) return badRequest(invitees.error);
      if (invitees.unknown.length) {
        return badRequest(`${invitees.unknown.join(', ')} ${invitees.unknown.length === 1 ? 'isn’t' : 'aren’t'} on the cohort roster.`);
      }
      await addInvitees(id, invitees.emails, supabase);
      await audit(user.email, 'poll.assigned', 'poll', id, { title: poll.title, added: invitees.emails.length });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('scheduling.manage');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;
  try {
    const supabase = getSupabase();
    const poll = await getPoll(id, user.email, true, supabase);
    if (!poll) return NextResponse.json({ error: 'That poll no longer exists.' }, { status: 404 });
    const { error } = await supabase.from('meeting_polls').delete().eq('id', id);
    if (error) throw error;
    await audit(user.email, 'poll.deleted', 'poll', id, { title: poll.title });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error);
  }
}
