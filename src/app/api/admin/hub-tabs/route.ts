import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { listRoles } from '@/lib/access';
import { ADMIN_ROLE, cleanTabTitle } from '@/lib/hub-tabs';
import { loadEditorState } from '@/lib/hub-tabs-db';
import { ALUMNI_ROLE_ID } from '@/lib/roles';

/** Every tab, every block, and the roles to choose visibility from. */
export async function GET() {
  const guard = await requireUser('hub.tabs.edit');
  if (guard.response) return guard.response;
  try {
    return NextResponse.json(await loadEditorState());
  } catch (error) {
    return serverError(error);
  }
}

/** Create a tab at the end of the menu, visible to every role. */
export async function POST(request: Request) {
  const guard = await requireUser('hub.tabs.edit');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const clean = cleanTabTitle(body.title);
  if (clean.error !== undefined) return badRequest(clean.error);

  try {
    const supabase = getSupabase();
    const [roles, lastRes] = await Promise.all([
      listRoles(supabase),
      supabase.from('hub_tabs').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (lastRes.error) throw lastRes.error;

    // New tabs start visible to current roles; alumni see them only once the board opts in.
    const visible = roles.filter((r) => r.id !== ADMIN_ROLE && r.id !== ALUMNI_ROLE_ID).map((r) => r.id);
    const { data: created, error } = await supabase
      .from('hub_tabs')
      .insert({
        title: clean.title,
        visible_role_ids: visible,
        sort_order: (lastRes.data?.sort_order ?? 0) + 10,
        created_by: user.email,
      })
      .select('id')
      .single();
    if (error) throw error;

    await audit(user.email, 'hub_tab.created', 'hub_tab', created.id, { title: clean.title });
    return NextResponse.json({ ...(await loadEditorState(supabase)), id: created.id });
  } catch (error) {
    return serverError(error);
  }
}
