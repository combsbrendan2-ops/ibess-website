'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import {
  ADMIN_ROLE_ID,
  ALL_PERMISSIONS,
  ALUMNI_ROLE_ID,
  MEMBER_ROLE_ID,
  PERMISSIONS,
  PERMISSION_GROUPS,
  holdsAll,
  normalizePermissions,
  rolePermissions,
  type Permission,
  type RoleWithCount,
} from '@/lib/roles';
import { Badge, Notice, Panel, buttonClass, inputClass, labelClass } from '../ui';

type Draft = { name: string; description: string; permissions: Permission[]; tabIds: string[] };
type TabRef = { id: string; title: string; visible_role_ids: string[] };

const NEW = '__new__';
const EMPTY: Draft = { name: '', description: '', permissions: ['hub.access'], tabIds: [] };

const tabIdsFor = (tabs: TabRef[], roleId: string) =>
  tabs.filter((t) => t.visible_role_ids.includes(roleId)).map((t) => t.id);
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

function holdersLabel(role: RoleWithCount) {
  if (role.id === MEMBER_ROLE_ID) return `Everyone on the roster (${role.holders})`;
  if (role.id === ALUMNI_ROLE_ID) return `Alumni on the roster (${role.holders})`;
  return `${role.holders} ${role.holders === 1 ? 'person' : 'people'}`;
}

/** Turn a permission on (with what it implies) or off (with what depends on it). */
export function togglePermission(current: Permission[], permission: Permission): Permission[] {
  if (!current.includes(permission)) return normalizePermissions([...current, permission]);
  const dependents = new Set<Permission>([permission]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of ALL_PERMISSIONS) {
      if (!dependents.has(p) && PERMISSIONS[p].implies.some((i) => dependents.has(i))) {
        dependents.add(p);
        grew = true;
      }
    }
  }
  return current.filter((p) => !dependents.has(p));
}

export default function RolesManager({ permissions: mine }: { permissions: Permission[] }) {
  const [roles, setRoles] = useState<RoleWithCount[] | null>(null);
  const [tabs, setTabs] = useState<TabRef[]>([]);
  const canEditTabs = mine.includes('hub.tabs.edit');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ roles: RoleWithCount[]; tabs: TabRef[] }>('/api/admin/roles');
      setRoles(data.roles);
      setTabs(data.tabs ?? []);
      setSelectedId((id) => id ?? data.roles[0]?.id ?? null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selected = roles?.find((r) => r.id === selectedId) ?? null;
  const isNew = selectedId === NEW;

  // Reset the form whenever a different role is picked
  useEffect(() => {
    setError(null);
    if (isNew) setDraft(EMPTY);
    else if (selected) {
      setDraft({
        name: selected.name,
        description: selected.description,
        permissions: rolePermissions(selected),
        tabIds: tabIdsFor(tabs, selected.id),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selected?.id]);

  const isAdminRole = selected?.id === ADMIN_ROLE_ID && !isNew;
  const dirty = useMemo(() => {
    if (isNew) return draft.name.trim().length > 0;
    if (!selected) return false;
    return (
      draft.name.trim() !== selected.name ||
      draft.description.trim() !== selected.description ||
      draft.permissions.join() !== rolePermissions(selected).join() ||
      (selected.id !== ADMIN_ROLE_ID && !sameIds(draft.tabIds, tabIdsFor(tabs, selected.id)))
    );
  }, [draft, selected, isNew, tabs]);

  function pick(id: string) {
    if (id === selectedId) return;
    if (dirty && !window.confirm('Discard your unsaved changes to this role?')) return;
    setSelectedId(id);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { name: draft.name, description: draft.description };
      if (!isAdminRole) body.permissions = draft.permissions;
      if (!isAdminRole && canEditTabs) body.tabIds = draft.tabIds;
      if (isNew) {
        const data = await api<{ roles: RoleWithCount[]; tabs: TabRef[]; id: string }>('/api/admin/roles', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setRoles(data.roles);
        setTabs(data.tabs ?? []);
        setSelectedId(data.id);
        toast.success(`${draft.name.trim()} created. Give it to people from the roster.`);
      } else if (selected) {
        const data = await api<{ roles: RoleWithCount[]; tabs: TabRef[] }>(`/api/admin/roles/${selected.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        setRoles(data.roles);
        setTabs(data.tabs ?? []);
        const updated = data.roles.find((r) => r.id === selected.id);
        if (updated) {
          setDraft({
            name: updated.name,
            description: updated.description,
            permissions: rolePermissions(updated),
            tabIds: tabIdsFor(data.tabs ?? [], updated.id),
          });
        }
        toast.success(`${draft.name.trim()} saved`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!selected) return;
    const who =
      selected.holders > 0
        ? ` ${selected.holders} ${selected.holders === 1 ? 'person loses' : 'people lose'} it and its permissions.`
        : '';
    if (!window.confirm(`Delete the ${selected.name} role?${who} This can’t be undone.`)) return;
    setSaving(true);
    try {
      const data = await api<{ roles: RoleWithCount[]; tabs: TabRef[] }>(`/api/admin/roles/${selected.id}`, {
        method: 'DELETE',
      });
      setRoles(data.roles);
      setTabs(data.tabs ?? []);
      setSelectedId(data.roles[0]?.id ?? null);
      toast.success(`${selected.name} deleted`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  if (loadError) return <Notice title="Roles couldn’t load" tone="alert">{loadError}</Notice>;
  if (!roles) return <p className="text-slate">Loading roles…</p>;

  const canDelete = !!selected && !isNew && !selected.is_system && holdsAll(mine, rolePermissions(selected));

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      <nav aria-label="Roles" className="space-y-2">
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-rule">
            {roles.map((role) => (
              <li key={role.id}>
                <button
                  type="button"
                  onClick={() => pick(role.id)}
                  aria-current={role.id === selectedId ? 'true' : undefined}
                  className={`block w-full px-4 py-3 text-left transition-colors ${
                    role.id === selectedId ? 'bg-mist' : 'hover:bg-mist/60'
                  }`}
                >
                  <span className="block font-medium text-ink">{role.name}</span>
                  <span className="block text-sm text-slate">{holdersLabel(role)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
        <button type="button" onClick={() => pick(NEW)} className={`${buttonClass.secondary} w-full`}>
          New role
        </button>
      </nav>

      {(selected || isNew) && (
        <form onSubmit={save}>
          <Panel className="space-y-6 p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-ink">{isNew ? 'New role' : selected!.name}</h2>
              {!isNew && selected!.is_system && <Badge>Built in</Badge>}
            </div>

            {!isNew && selected!.id === MEMBER_ROLE_ID && (
              <p className="text-sm text-slate">
                Everyone on the cohort roster holds this role automatically. Its permissions are what every member gets.
              </p>
            )}
            {!isNew && selected!.id === ALUMNI_ROLE_ID && (
              <p className="text-sm text-slate">
                People on the roster hold this role instead of Cohort member once their class year has passed, or when
                the board marks them as alumni. Board roles they hold stay. Its permissions are what every alum gets.
              </p>
            )}
            {isAdminRole && (
              <p className="text-sm text-slate">
                Admins always have every permission, so nobody gets locked out of this page. You can rename it.
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="role-name" className={labelClass}>Name</label>
                <input
                  id="role-name"
                  value={draft.name}
                  maxLength={40}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={isNew ? 'e.g. Treasurer' : undefined}
                  className={`${inputClass} mt-1.5`}
                  required
                />
              </div>
              <div>
                <label htmlFor="role-description" className={labelClass}>Description</label>
                <input
                  id="role-description"
                  value={draft.description}
                  maxLength={200}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  className={`${inputClass} mt-1.5`}
                />
              </div>
            </div>

            <fieldset className="space-y-5">
              <legend className={labelClass}>Permissions</legend>
              {PERMISSION_GROUPS.map((group) => (
                <div key={group}>
                  <p className="text-sm font-medium text-slate">{group}</p>
                  <ul className="mt-2 space-y-2">
                    {ALL_PERMISSIONS.filter((p) => PERMISSIONS[p].group === group).map((p) => {
                      const info = PERMISSIONS[p];
                      const held = mine.includes(p);
                      const locked = isAdminRole || !held;
                      return (
                        <li key={p}>
                          <label
                            className={`flex gap-3 rounded-md border border-rule px-4 py-3 ${
                              locked ? 'cursor-not-allowed' : 'cursor-pointer hover:border-graphite'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={draft.permissions.includes(p)}
                              disabled={locked || saving}
                              onChange={() => setDraft({ ...draft, permissions: togglePermission(draft.permissions, p) })}
                              className="mt-1 size-4 shrink-0 accent-ink"
                            />
                            <span>
                              <span className="block font-medium text-ink">{info.label}</span>
                              <span className="block text-sm text-slate">{info.description}</span>
                              {!held && !isAdminRole && (
                                <span className="mt-1 block text-sm text-amber">
                                  You don’t have this permission, so you can’t change it.
                                </span>
                              )}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </fieldset>

            <fieldset>
              <legend className={labelClass}>Hub tabs</legend>
              {isAdminRole ? (
                <p className="mt-1 text-sm text-slate">Admins see every hub tab.</p>
              ) : tabs.length === 0 ? (
                <p className="mt-1 text-sm text-slate">
                  No custom tabs yet.{' '}
                  {canEditTabs && (
                    <Link href="/hub/admin/tabs" className="text-cobalt underline underline-offset-2">
                      Create one on the Hub tabs page.
                    </Link>
                  )}
                </p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-slate">
                    {canEditTabs
                      ? 'Tabs this role can see in the hub menu. Overview is always visible.'
                      : 'Changing these needs the “Edit hub tabs” permission.'}
                  </p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {tabs.map((tab) => {
                      const on = draft.tabIds.includes(tab.id);
                      const locked = !canEditTabs || saving;
                      return (
                        <li key={tab.id}>
                          <label
                            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                              on ? 'border-ink text-ink' : 'border-rule text-slate'
                            } ${locked ? 'cursor-not-allowed' : 'cursor-pointer hover:border-graphite'}`}
                          >
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={locked}
                              onChange={() =>
                                setDraft({
                                  ...draft,
                                  tabIds: on ? draft.tabIds.filter((id) => id !== tab.id) : [...draft.tabIds, tab.id],
                                })
                              }
                              className="size-4 accent-ink"
                            />
                            {tab.title}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </fieldset>

            <p role="alert" className="text-sm text-alert empty:hidden">{error}</p>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-5">
              <button type="submit" disabled={saving || !dirty} className={buttonClass.primary}>
                {saving ? 'Saving…' : isNew ? 'Create role' : 'Save changes'}
              </button>
              {canDelete && (
                <button type="button" onClick={remove} disabled={saving} className={buttonClass.danger}>
                  Delete role
                </button>
              )}
            </div>
          </Panel>
        </form>
      )}
    </div>
  );
}
