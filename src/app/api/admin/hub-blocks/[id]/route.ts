import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { cleanBlock } from '@/lib/hub-tabs';
import { loadEditorState } from '@/lib/hub-tabs-db';

function notFound() {
  return NextResponse.json({ error: 'That post no longer exists.' }, { status: 404 });
}

/** Edit an announcement or link. Its type and posted date stay the same. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('hub.tabs.edit');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  try {
    const supabase = getSupabase();
    const { data: existing, error: findError } = await supabase.from('hub_blocks').select('type').eq('id', id).maybeSingle();
    if (findError) throw findError;
    if (!existing) return notFound();

    const block = cleanBlock({ ...body, type: existing.type });
    if (block.error !== undefined) return badRequest(block.error);

    const { error } = await supabase
      .from('hub_blocks')
      .update({ title: block.title, body: block.body, url: block.url, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;

    await audit(user.email, 'hub_block.updated', 'hub_block', id, { type: block.type, title: block.title });
    return NextResponse.json(await loadEditorState(supabase));
  } catch (error) {
    return serverError(error);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('hub.tabs.edit');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase.from('hub_blocks').delete().eq('id', id).select('id, type, title, tab_id');
    if (error) throw error;
    if (!data?.length) return notFound();

    await audit(user.email, 'hub_block.deleted', 'hub_block', id, data[0]);
    return NextResponse.json(await loadEditorState(supabase));
  } catch (error) {
    return serverError(error);
  }
}
