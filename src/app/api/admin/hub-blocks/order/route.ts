import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { loadEditorState, writeOrder } from '@/lib/hub-tabs-db';

/** Put one tab's blocks in the order given. */
export async function PUT(request: Request) {
  const guard = await requireUser('hub.tabs.edit');
  if (guard.response) return guard.response;
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids.filter((id: unknown): id is string => typeof id === 'string') : null;
  if (!ids) return badRequest('Send the posts in their new order.');

  try {
    await writeOrder('hub_blocks', ids);
    await audit(guard.user.email, 'hub_block.reordered', 'hub_tab', typeof body.tabId === 'string' ? body.tabId : 'overview', { ids });
    return NextResponse.json(await loadEditorState());
  } catch (error) {
    return serverError(error);
  }
}
