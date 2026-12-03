'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import { ADMIN_ROLE, MAX_TAB_TITLE, visibilityLabel, type BlockType, type HubBlock, type HubTab } from '@/lib/hub-tabs';
import { PlainText } from '../HubBlocks';
import { Badge, Notice, Panel, buttonClass, formatDate, inputClass, labelClass } from '../ui';
import BlockForm, { type BlockDraft } from './BlockForm';
import SortableList, { DragHandle } from './SortableList';

type RoleRef = { id: string; name: string };
type State = { tabs: HubTab[]; blocks: HubBlock[]; roles: RoleRef[] };

const OVERVIEW = 'overview';
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export default function HubTabsEditor({ initialTab }: { initialTab?: string }) {
  const [state, setState] = useState<State | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>(initialTab || OVERVIEW);
  const [composer, setComposer] = useState<BlockType | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await api<State>('/api/admin/hub-tabs'));
    } catch (err) {
      setLoadError(message(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Fall back to Overview if the chosen tab was deleted or never existed
  const tab = state?.tabs.find((t) => t.id === selected) ?? null;
  const tabId = tab ? tab.id : null;
  useEffect(() => {
    if (state && selected !== OVERVIEW && !tab) setSelected(OVERVIEW);
  }, [state, selected, tab]);

  // Keep the selected tab in the address so a reload (or "Edit this tab") lands on it
  useEffect(() => {
    const url = new URL(window.location.href);
    if (tabId) url.searchParams.set('tab', tabId);
    else url.searchParams.delete('tab');
    window.history.replaceState(null, '', url);
  }, [tabId]);

  function pick(id: string) {
    if (id === selected) return;
    if ((composer || editingId) && !window.confirm('Discard the post you’re writing?')) return;
    setComposer(null);
    setEditingId(null);
    setSelected(id);
  }

  /** Run a request that returns the full editor state. */
  async function run(request: () => Promise<State & { id?: string }>, success?: string) {
    setBusy(true);
    try {
      const data = await request();
      setState({ tabs: data.tabs, blocks: data.blocks, roles: data.roles });
      if (success) toast.success(success);
      return data;
    } catch (err) {
      toast.error(message(err));
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function createTab() {
    const title = window.prompt(`Name the new tab (up to ${MAX_TAB_TITLE} characters)`)?.trim();
    if (!title) return;
    const data = await run(
      () => api('/api/admin/hub-tabs', { method: 'POST', body: JSON.stringify({ title }) }),
      `${title} created. Every role can see it.`
    ).catch(() => null);
    if (data?.id) {
      setComposer(null);
      setEditingId(null);
      setSelected(data.id);
    }
  }

  function patchTab(id: string, body: Record<string, unknown>, success?: string) {
    return run(() => api(`/api/admin/hub-tabs/${id}`, { method: 'PATCH', body: JSON.stringify(body) }), success);
  }

  async function deleteTab(t: HubTab) {
    const count = state?.blocks.filter((b) => b.tab_id === t.id).length ?? 0;
    const posts = count ? ` Its ${count} post${count === 1 ? '' : 's'} will be deleted too.` : '';
    if (!window.confirm(`Delete the “${t.title}” tab?${posts} This can’t be undone.`)) return;
    const done = await run(() => api(`/api/admin/hub-tabs/${t.id}`, { method: 'DELETE' }), `${t.title} deleted`).catch(
      () => null
    );
    if (done) setSelected(OVERVIEW);
  }

  function reorderTabs(next: HubTab[]) {
    setState((s) => (s ? { ...s, tabs: next } : s));
    run(() => api('/api/admin/hub-tabs/order', { method: 'PUT', body: JSON.stringify({ ids: next.map((t) => t.id) }) })).catch(
      load
    );
  }

  function reorderBlocks(next: HubBlock[]) {
    setState((s) => (s ? { ...s, blocks: [...s.blocks.filter((b) => b.tab_id !== tabId), ...next] } : s));
    run(() =>
      api('/api/admin/hub-blocks/order', { method: 'PUT', body: JSON.stringify({ tabId, ids: next.map((b) => b.id) }) })
    ).catch(load);
  }

  async function addBlock(type: BlockType, draft: BlockDraft) {
    await run(
      () => api('/api/admin/hub-blocks', { method: 'POST', body: JSON.stringify({ ...draft, type, tabId }) }),
      type === 'announcement' ? 'Announcement posted' : 'Link added'
    );
    setComposer(null);
  }

  async function saveBlock(block: HubBlock, draft: BlockDraft) {
    await run(() => api(`/api/admin/hub-blocks/${block.id}`, { method: 'PATCH', body: JSON.stringify(draft) }), 'Saved');
    setEditingId(null);
  }

  async function deleteBlock(block: HubBlock) {
    const what = block.type === 'announcement' ? 'announcement' : 'link';
    const name = block.title ? ` “${block.title}”` : '';
    if (!window.confirm(`Delete the ${what}${name}? This can’t be undone.`)) return;
    await run(() => api(`/api/admin/hub-blocks/${block.id}`, { method: 'DELETE' }), 'Deleted').catch(() => null);
  }

  if (loadError) return <Notice title="Hub tabs couldn’t load" tone="alert">{loadError}</Notice>;
  if (!state) return <p className="text-slate">Loading hub tabs…</p>;

  const blocks = state.blocks.filter((b) => b.tab_id === tabId);
  const otherRoles = state.roles.filter((r) => r.id !== ADMIN_ROLE);

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* Tab list */}
      <nav aria-label="Hub tabs" className="space-y-2">
        <Panel className="overflow-hidden">
          <button
            type="button"
            onClick={() => pick(OVERVIEW)}
            aria-current={selected === OVERVIEW ? 'true' : undefined}
            className={`block w-full px-4 py-3 text-left transition-colors ${
              selected === OVERVIEW ? 'bg-mist' : 'hover:bg-mist/60'
            }`}
          >
            <span className="block font-medium text-ink">Overview</span>
            <span className="block text-sm text-slate">Everyone · always first</span>
          </button>
          {state.tabs.length > 0 && (
            <SortableList items={state.tabs} onReorder={reorderTabs} className="divide-y divide-rule border-t border-rule">
              {(t, handle, dragging) => (
                <div
                  className={`flex items-center gap-1 pl-1.5 transition-colors ${
                    t.id === selected ? 'bg-mist' : dragging ? 'bg-panel shadow-md' : 'bg-panel hover:bg-mist/60'
                  }`}
                >
                  <DragHandle handle={handle} label={`Move ${t.title}`} />
                  <button
                    type="button"
                    onClick={() => pick(t.id)}
                    aria-current={t.id === selected ? 'true' : undefined}
                    className="min-w-0 flex-1 py-3 pr-4 text-left"
                  >
                    <span className="block truncate font-medium text-ink">{t.title}</span>
                    <span className="block truncate text-sm text-slate">
                      {visibilityLabel(t.visible_role_ids, state.roles)}
                    </span>
                  </button>
                </div>
              )}
            </SortableList>
          )}
        </Panel>
        <button type="button" onClick={createTab} disabled={busy} className={`${buttonClass.secondary} w-full`}>
          New tab
        </button>
        {state.tabs.length > 1 && <p className="px-1 text-sm text-slate">Drag tabs to change their order in the menu.</p>}
      </nav>

      {/* Selected tab */}
      <div className="min-w-0 space-y-6">
        <Panel className="space-y-6 p-6">
          {tab ? (
            <TabSettings
              key={tab.id}
              tab={tab}
              roles={otherRoles}
              busy={busy}
              onRename={(title) => patchTab(tab.id, { title }, 'Tab renamed')}
              onVisibility={(ids) => {
                // Tick at once; the server's answer replaces it (or reload on failure)
                setState((s) =>
                  s ? { ...s, tabs: s.tabs.map((t) => (t.id === tab.id ? { ...t, visible_role_ids: ids } : t)) } : s
                );
                return patchTab(tab.id, { visibleRoleIds: ids }).catch((err) => {
                  load();
                  throw err;
                });
              }}
            />
          ) : (
            <div>
              <h2 className="text-lg font-semibold text-ink">Overview</h2>
              <p className="mt-1 text-sm text-slate">
                Posts here show above the elections and roster panels, to everyone who can open the hub.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-5">
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setComposer('announcement');
              }}
              disabled={busy || composer !== null}
              className={buttonClass.primary}
            >
              Add announcement
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setComposer('link');
              }}
              disabled={busy || composer !== null}
              className={buttonClass.secondary}
            >
              Add link
            </button>
            <Link href={tab ? `/hub/tabs/${tab.id}` : '/hub'} className={`${buttonClass.quiet} ml-auto`}>
              View {tab ? 'tab' : 'Overview'} <span aria-hidden>↗</span>
            </Link>
          </div>
        </Panel>

        {composer && (
          <BlockForm
            key={`${selected}-${composer}`}
            type={composer}
            submitLabel={composer === 'announcement' ? 'Post announcement' : 'Add link'}
            onSave={(draft) => addBlock(composer, draft)}
            onCancel={() => setComposer(null)}
          />
        )}

        {blocks.length === 0 && !composer ? (
          <Panel className="p-6 text-center">
            <p className="font-medium text-ink">Nothing posted here yet</p>
            <p className="mt-1 text-sm text-slate">Add an announcement or a link. New posts go on top.</p>
          </Panel>
        ) : (
          <SortableList items={blocks} onReorder={reorderBlocks} className="space-y-3">
            {(block, handle, dragging) =>
              editingId === block.id ? (
                <BlockForm
                  type={block.type}
                  initial={{ title: block.title, body: block.body, url: block.url ?? '' }}
                  submitLabel="Save changes"
                  onSave={(draft) => saveBlock(block, draft)}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <Panel className={`flex gap-2 p-4 ${dragging ? 'shadow-lg' : ''}`}>
                  <DragHandle handle={handle} label={`Move ${block.title || block.type}`} />
                  <BlockPreview block={block} />
                  <div className="flex shrink-0 flex-col gap-1 sm:flex-row sm:items-start">
                    <button
                      type="button"
                      onClick={() => {
                        setComposer(null);
                        setEditingId(block.id);
                      }}
                      disabled={busy}
                      className={buttonClass.quiet}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteBlock(block)}
                      disabled={busy}
                      className={`${buttonClass.quiet} hover:!bg-alert-soft hover:!text-alert`}
                    >
                      Delete
                    </button>
                  </div>
                </Panel>
              )
            }
          </SortableList>
        )}

        {tab && (
          <div className="flex justify-end">
            <button type="button" onClick={() => deleteTab(tab)} disabled={busy} className={buttonClass.danger}>
              Delete tab
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function BlockPreview({ block }: { block: HubBlock }) {
  return (
    <div className="min-w-0 flex-1 pt-1">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={block.type === 'announcement' ? 'cobalt' : 'neutral'}>
          {block.type === 'announcement' ? 'Announcement' : 'Link'}
        </Badge>
        <span className="text-sm text-slate">Posted {formatDate(block.created_at)}</span>
      </div>
      {block.type === 'announcement' ? (
        <>
          {block.title && <p className="mt-2 font-semibold text-ink">{block.title}</p>}
          <div className="mt-1 line-clamp-4 text-sm">
            <PlainText text={block.body} />
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 font-semibold text-ink">{block.title}</p>
          <p className="truncate text-sm text-cobalt">{block.url}</p>
          {block.body && <p className="mt-0.5 text-sm text-slate">{block.body}</p>}
        </>
      )}
    </div>
  );
}

function TabSettings({
  tab,
  roles,
  busy,
  onRename,
  onVisibility,
}: {
  tab: HubTab;
  roles: RoleRef[];
  busy: boolean;
  onRename: (title: string) => Promise<unknown>;
  onVisibility: (ids: string[]) => Promise<unknown>;
}) {
  const [title, setTitle] = useState(tab.title);
  useEffect(() => setTitle(tab.title), [tab.title]);

  function commitTitle() {
    const next = title.trim().replace(/\s+/g, ' ');
    if (!next) return setTitle(tab.title);
    if (next !== tab.title) onRename(next).catch(() => setTitle(tab.title));
  }

  function toggle(roleId: string) {
    const ids = tab.visible_role_ids.includes(roleId)
      ? tab.visible_role_ids.filter((id) => id !== roleId)
      : [...tab.visible_role_ids, roleId];
    onVisibility(ids).catch(() => null);
  }

  return (
    <>
      <div>
        <label htmlFor="tab-title" className={labelClass}>Tab name</label>
        <input
          id="tab-title"
          value={title}
          maxLength={MAX_TAB_TITLE}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              setTitle(tab.title);
              e.currentTarget.blur();
            }
          }}
          className={`${inputClass} mt-1.5 max-w-md`}
        />
      </div>

      <fieldset>
        <legend className={labelClass}>Visible to</legend>
        <p className="mt-1 text-sm text-slate">
          Changes save right away. Admins always see every tab. You can also set this on the Roles page.
        </p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {roles.map((role) => {
            const on = tab.visible_role_ids.includes(role.id);
            return (
              <li key={role.id}>
                <label
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                    on ? 'border-ink text-ink' : 'border-rule text-slate hover:border-graphite'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={busy}
                    onChange={() => toggle(role.id)}
                    className="size-4 accent-ink"
                  />
                  {role.name}
                </label>
              </li>
            );
          })}
          <li>
            <span className="flex cursor-not-allowed items-center gap-2 rounded-md border border-rule px-3 py-2 text-sm font-medium text-slate">
              <input type="checkbox" checked disabled className="size-4 accent-ink" />
              Admin
            </span>
          </li>
        </ul>
        {tab.visible_role_ids.length === 0 && (
          <p className="mt-3 text-sm text-amber">Hidden: only admins can see this tab right now.</p>
        )}
      </fieldset>
    </>
  );
}
