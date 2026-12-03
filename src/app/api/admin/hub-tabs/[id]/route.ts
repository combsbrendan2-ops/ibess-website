import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { listRoles } from '@/lib/access';
import { cleanRoleIds, cleanTabTitle } from '@/lib/hub-tabs';
import { loadEditorState } from '@/lib/hub-tabs-db';

function notFound() {
  return NextResponse.json({ error: 'That tab no longer exists.' }, { status: 404 });
}

/** Rename a tab or change which roles can see it. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('hub.tabs.edit');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.title !== undefined) {
    const clean = cleanTabTitle(body.title);
    if (clean.error !== undefined) return badRequest(clean.error);
    update.title = clean.title;
  }

  try {
    const supabase = getSupabase();
    if (body.visibleRoleIds !== undefined) {
      const roles = await listRoles(supabase);
      update.visible_role_ids = cleanRoleIds(
        body.visibleRoleIds,
        roles.map((r) => r.id)
      );
    }

    const { data, error } = await supabase.from('hub_tabs').update(update).eq('id', id).select('id, title');
    if (error) throw error;
    if (!data?.length) return notFound();

    await audit(user.email, 'hub_tab.updated', 'hub_tab', id, {
      title: data[0].title,
      ...(update.visible_role_ids ? { visible_role_ids: update.visible_role_ids } : {}),
    });
    return NextResponse.json(await loadEditorState(supabase));
  } catch (error) {
    return serverError(error);
  }
}

/** Delete a tab and every block on it. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('hub.tabs.edit');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase.from('hub_tabs').delete().eq('id', id).select('id, title');
    if (error) throw error;
    if (!data?.length) return notFound();

    await audit(user.email, 'hub_tab.deleted', 'hub_tab', id, { title: data[0].title });
    return NextResponse.json(await loadEditorState(supabase));
  } catch (error) {
    return serverError(error);
  }
}
