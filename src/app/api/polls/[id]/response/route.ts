import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { cleanSlots, mergeDefaults } from '@/lib/polls';
import { forgetDefaults, getDefaults, getPoll, saveDefaults, saveResponse } from '@/lib/polls-db';

/**
 * Save my answers. Body: { slots: string[], remember?: boolean }
 * With remember (the default) the answers also update my saved weekly pattern,
 * so the next poll starts pre-filled; remember: false forgets the saved pattern.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  try {
    const supabase = getSupabase();
    // Only people assigned to the poll answer it, even poll managers
    const poll = await getPoll(id, user.email, false, supabase);
    if (!poll) return NextResponse.json({ error: 'That poll doesn’t exist or isn’t assigned to you.' }, { status: 404 });
    if (poll.closed) return badRequest('This poll is closed.');

    const slots = cleanSlots(poll, body.slots);
    await saveResponse(id, user.email, slots, supabase);
    if (body.remember === false) await forgetDefaults(user.email, supabase);
    else await saveDefaults(user.email, mergeDefaults((await getDefaults(user.email, supabase)) ?? [], poll, slots), supabase);
    return NextResponse.json({ saved: slots.length });
  } catch (error) {
    return serverError(error);
  }
}
