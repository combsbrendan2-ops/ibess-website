import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { listRoles } from './access';
import { canSeeTab, type HubBlock, type HubTab } from './hub-tabs';

const TAB_COLUMNS = 'id, title, visible_role_ids, sort_order';
const BLOCK_COLUMNS = 'id, tab_id, type, title, body, url, sort_order, created_at';

function toTab(row: Record<string, unknown>): HubTab {
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    visible_role_ids: Array.isArray(row.visible_role_ids) ? row.visible_role_ids.map(String) : [],
    sort_order: Number(row.sort_order ?? 0),
  };
}

/** Every custom tab, in menu order. */
export async function listTabs(supabase: SupabaseClient = getSupabase()): Promise<HubTab[]> {
  const { data, error } = await supabase
    .from('hub_tabs')
    .select(TAB_COLUMNS)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(toTab);
}

/** Blocks on one tab (null = Overview), in display order. */
export async function listBlocks(tabId: string | null, supabase: SupabaseClient = getSupabase()): Promise<HubBlock[]> {
  let query = supabase.from('hub_blocks').select(BLOCK_COLUMNS);
  query = tabId === null ? query.is('tab_id', null) : query.eq('tab_id', tabId);
  const { data, error } = await query
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as HubBlock[];
}

/** Every block on every tab and on Overview, in display order. */
export async function listAllBlocks(supabase: SupabaseClient = getSupabase()): Promise<HubBlock[]> {
  const { data, error } = await supabase
    .from('hub_blocks')
    .select(BLOCK_COLUMNS)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as HubBlock[];
}

/** The custom tabs someone with these roles can see, in menu order. */
export async function visibleTabsFor(roleIds: readonly string[]): Promise<HubTab[]> {
  return (await listTabs()).filter((tab) => canSeeTab(roleIds, tab));
}

/** One tab, or null if it doesn't exist or these roles can't see it. */
export async function getVisibleTab(id: string, roleIds: readonly string[]): Promise<HubTab | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await getSupabase().from('hub_tabs').select(TAB_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const tab = toTab(data);
  return canSeeTab(roleIds, tab) ? tab : null;
}

/** Everything the editor needs: tabs, blocks, and roles (id and name). */
export async function loadEditorState(supabase: SupabaseClient = getSupabase()) {
  const [tabs, blocks, roles] = await Promise.all([listTabs(supabase), listAllBlocks(supabase), listRoles(supabase)]);
  return { tabs, blocks, roles: roles.map((r) => ({ id: r.id, name: r.name })) };
}

/** Rewrite sort_order to match the order of `ids` (ids not in the table are ignored). */
export async function writeOrder(table: 'hub_tabs' | 'hub_blocks', ids: string[], supabase = getSupabase()) {
  const results = await Promise.all(
    ids.map((id, index) => supabase.from(table).update({ sort_order: index * 10 }).eq('id', id))
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

/** Lowest sort_order among a tab's blocks minus 10, so a new block goes on top. */
export async function topBlockOrder(tabId: string | null, supabase = getSupabase()): Promise<number> {
  let query = supabase.from('hub_blocks').select('sort_order');
  query = tabId === null ? query.is('tab_id', null) : query.eq('tab_id', tabId);
  const { data, error } = await query.order('sort_order', { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  return (data?.sort_order ?? 10) - 10;
}

/** Add or remove a role from every tab's visible list so it sees exactly `tabIds`. */
export async function setRoleTabs(roleId: string, tabIds: string[], supabase = getSupabase()) {
  const tabs = await listTabs(supabase);
  const updates = tabs
    .map((tab) => {
      const has = tab.visible_role_ids.includes(roleId);
      const wants = tabIds.includes(tab.id);
      if (has === wants) return null;
      const next = wants ? [...tab.visible_role_ids, roleId] : tab.visible_role_ids.filter((id) => id !== roleId);
      return supabase
        .from('hub_tabs')
        .update({ visible_role_ids: next, updated_at: new Date().toISOString() })
        .eq('id', tab.id);
    })
    .filter(Boolean);
  const results = await Promise.all(updates);
  const failed = results.find((r) => r?.error);
  if (failed?.error) throw failed.error;
}

/** The ids of the tabs a role can see. */
export function tabIdsForRole(tabs: HubTab[], roleId: string): string[] {
  return tabs.filter((t) => t.visible_role_ids.includes(roleId)).map((t) => t.id);
}
