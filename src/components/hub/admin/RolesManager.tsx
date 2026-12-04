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
  canAssignRole,
  holdsAll,
  isRosterRole,
  normalizePermissions,
  rolePermissions,
  type Permission,
  type RoleWithCount,
} from '@/lib/roles';
import { PANELS, defaultsFor } from '@/lib/panels';
import { teamRoleLabel } from '@/lib/teams';
import { Badge, Notice, Panel, buttonClass, inputClass, labelClass } from '../ui';
import PanelCard from './PanelCard';
import RoleList from './RoleList';
import RoleMembers from './RoleMembers';

type Draft = { name: string; description: string; permissions: Permission[]; tabIds: string[]; teamId: string | null };
type TabRef = { id: string; title: string; visible_role_ids: string[] };

const NEW = '__new__';

const tabIdsFor = (tabs: TabRef[], roleId: string) =>
  tabs.filter((t) => t.visible_role_ids.includes(roleId)).map((t) => t.id);
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

/** What the role is called in the editor: a team's roles drop the "Team: " prefix. */
const shownName = (role: RoleWithCount) =>
  role.team_id && !role.team_base && role.team_name ? teamRoleLabel(role.team_name, role.name) : role.name;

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
  const canManageTeams = mine.includes('teams.manage');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<'access' | 'members'>('access');
  const emptyDraft = (teamId: string | null): Draft => ({ name: '', description: '', permissions: defaultsFor(mine), tabIds: [], teamId });
  const [draft, setDraft] = useState<Draft>(emptyDraft(null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ roles: RoleWithCount[]; tabs: TabRef[] }>('/api/admin/roles');
      setRoles(data.roles);
      setTabs(data.tabs ?? []);
      setSelectedId((id) => id ?? data.roles[0]?.id ?? null);
      return data;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
      return null;
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selected = roles?.find((r) => r.id === selectedId) ?? null;
  const isNew = selectedId === NEW;
  const isBase = !!selected?.team_base;

  const draftFrom = useCallback(
    (role: RoleWithCount, tabList: TabRef[]): Draft => ({
      name: shownName(role),
      description: role.description,
      permissions: rolePermissions(role),
      tabIds: tabIdsFor(tabList, role.id),
      teamId: role.team_id ?? null,
    }),
    []
  );

  // Reset the form whenever a different role is picked
  useEffect(() => {
    setError(null);
    if (!isNew && selected) setDraft(draftFrom(selected, tabs));
    if (isNew) setView('access');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selected?.id]);

  const isAdminRole = selected?.id === ADMIN_ROLE_ID && !isNew;
  const dirty = useMemo(() => {
    if (isNew) return draft.name.trim().length > 0;
    if (!selected) return false;
    return (
      (!isBase && draft.name.trim() !== shownName(selected)) ||
      draft.description.trim() !== selected.description ||
      draft.permissions.join() !== rolePermissions(selected).join() ||
      (selected.id !== ADMIN_ROLE_ID && !sameIds(draft.tabIds, tabIdsFor(tabs, selected.id)))
    );
  }, [draft, selected, isNew, isBase, tabs]);

  function pick(id: string) {
    if (id === selectedId) return;
    if (dirty && !window.confirm('Discard your unsaved changes to this role?')) return;
    setSelectedId(id);
  }

  function startNew(teamId: string | null) {
    if (dirty && !window.confirm('Discard your unsaved changes to this role?')) return;
    setDraft(emptyDraft(teamId));
    setError(null);
    setSelectedId(NEW);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { description: draft.description };
      if (!isBase) body.name = draft.name;
      if (!isAdminRole) body.permissions = draft.permissions;
      if (!isAdminRole && canEditTabs) body.tabIds = draft.tabIds;
      if (isNew) {
        if (draft.teamId) body.teamId = draft.teamId;
        const data = await api<{ roles: RoleWithCount[]; tabs: TabRef[]; id: string }>('/api/admin/roles', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setRoles(data.roles);
        setTabs(data.tabs ?? []);
        setSelectedId(data.id);
        toast.success(`${draft.name.trim()} created. Add people on the Members tab.`);
      } else if (selected) {
        const data = await api<{ roles: RoleWithCount[]; tabs: TabRef[] }>(`/api/admin/roles/${selected.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        setRoles(data.roles);
        setTabs(data.tabs ?? []);
        const updated = data.roles.find((r) => r.id === selected.id);
        if (updated) setDraft(draftFrom(updated, data.tabs ?? []));
        toast.success(`${draft.name.trim() || selected.name} saved`);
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
    if (!window.confirm(`Delete the ${shownName(selected)} role?${who} This can’t be undone.`)) return;
    setSaving(true);
    try {
      const data = await api<{ roles: RoleWithCount[]; tabs: TabRef[] }>(`/api/admin/roles/${selected.id}`, { method: 'DELETE' });
      setRoles(data.roles);
      setTabs(data.tabs ?? []);
      setSelectedId(data.roles[0]?.id ?? null);
      toast.success(`${shownName(selected)} deleted`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  // Team actions from the role list
  async function createTeam(name: string) {
    try {
      const { team } = await api<{ team: { id: string } }>('/api/teams', { method: 'POST', body: JSON.stringify({ name }) });
      const data = await load();
      const base = data?.roles.find((r) => r.team_id === team.id && r.team_base);
      if (base) setSelectedId(base.id);
      toast.success(`${name.trim()} created. Add people from its Members tab.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }
  async function renameTeam(teamId: string, name: string) {
    try {
      await api(`/api/teams/${teamId}`, { method: 'PATCH', body: JSON.stringify({ name }) });
      await load();
      toast.success('Team renamed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }
  async function deleteTeam(teamId: string, name: string) {
    if (!window.confirm(`Delete ${name}? Its members lose the team’s roles, and tabs shown only to them are hidden.`)) return;
    try {
      await api(`/api/teams/${teamId}`, { method: 'DELETE' });
      setSelectedId(null);
      setRoles(null);
      await load();
      toast.success(`${name} deleted`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  if (loadError) return <Notice title="Roles couldn’t load" tone="alert">{loadError}</Notice>;
  if (!roles) return <p className="text-slate">Loading roles…</p>;

  const canDelete = !!selected && !isNew && !selected.is_system && !isBase && holdsAll(mine, rolePermissions(selected));
  const locked = (p: Permission) => isAdminRole || !mine.includes(p) || saving;
  const lockedReason = (p: Permission) =>
    !isAdminRole && !mine.includes(p) ? 'You don’t have this permission, so you can’t change it.' : undefined;
  const flip = (p: Permission) => setDraft((d) => ({ ...d, permissions: togglePermission(d.permissions, p) }));
  const heading = isNew ? (draft.teamId ? 'New team role' : 'New role') : selected ? shownName(selected) : '';
  const membersLocked =
    selected && !isNew && !isRosterRole(selected.id) && !canAssignRole(mine, selected)
      ? mine.includes('roles.assign')
        ? `You can’t give or take away ${shownName(selected)}: it has permissions you don’t have.`
        : undefined
      : undefined;

  const panelCard = (panel: (typeof PANELS)[number]) => (
    <PanelCard
      key={panel.id}
      title={panel.label}
      visible={draft.permissions.includes(panel.view)}
      locked={locked(panel.view)}
      lockedReason={lockedReason(panel.view)}
      onToggle={() => flip(panel.view)}
    >
      {panel.details.map((d) => (
        <label key={d} className={`flex gap-3 ${locked(d) ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
          <input
            type="checkbox"
            checked={draft.permissions.includes(d)}
            disabled={locked(d)}
            onChange={() => flip(d)}
            className="mt-1 size-4 shrink-0 accent-ink"
          />
          <span>
            <span className="block text-sm font-medium text-ink">{PERMISSIONS[d].label}</span>
            <span className="block text-sm text-slate">{PERMISSIONS[d].description}</span>
            {!mine.includes(d) && !isAdminRole && <span className="block text-sm text-amber">You don’t have this permission, so you can’t change it.</span>}
          </span>
        </label>
      ))}
    </PanelCard>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <RoleList
        roles={roles}
        selectedId={selectedId}
        onPick={pick}
        onNewRole={startNew}
        canManageTeams={canManageTeams}
        onCreateTeam={createTeam}
        onRenameTeam={renameTeam}
        onDeleteTeam={deleteTeam}
      />

      {(selected || isNew) && (
        <form onSubmit={save}>
          <Panel className="space-y-6 p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-ink">{heading}</h2>
              {!isNew && selected!.is_system && <Badge>Built in</Badge>}
              {!isNew && selected!.team_name && <Badge tone="cobalt">{selected!.team_name}</Badge>}
            </div>

            <div role="tablist" aria-label="Role sections" className="flex gap-1 border-b border-rule">
              {(['access', 'members'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={view === tab}
                  disabled={tab === 'members' && isNew}
                  onClick={() => setView(tab)}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    view === tab ? 'border-ink text-ink' : 'border-transparent text-slate hover:text-ink'
                  }`}
                >
                  {tab === 'access' ? 'Access' : `Members${selected && !isNew && !isRosterRole(selected.id) ? ` (${selected.holders})` : ''}`}
                </button>
              ))}
            </div>

            {view === 'members' && selected && !isNew ? (
              <RoleMembers
                roleId={selected.id}
                roleName={shownName(selected)}
                canAssign={mine.includes('roles.assign')}
                lockedReason={membersLocked}
                onChanged={load}
              />
            ) : (
              <>
                {!isNew && selected!.id === MEMBER_ROLE_ID && (
                  <p className="text-sm text-slate">Everyone on the cohort roster holds this role automatically. Its settings are what every member gets.</p>
                )}
                {!isNew && selected!.id === ALUMNI_ROLE_ID && (
                  <p className="text-sm text-slate">
                    People on the roster hold this instead of Cohort member once their class year has passed, or when the board marks them as alumni. Board roles they hold stay.
                  </p>
                )}
                {isAdminRole && (
                  <p className="text-sm text-slate">Admins always have every permission, so nobody gets locked out of this page. You can rename it.</p>
                )}
                {isBase && (
                  <p className="text-sm text-slate">This is the team’s membership role. Rename the team from the role list to rename it.</p>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="role-name" className={labelClass}>Name</label>
                    <input
                      id="role-name"
                      value={draft.name}
                      maxLength={40}
                      readOnly={isBase}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      placeholder={isNew ? 'e.g. Treasurer' : undefined}
                      className={`${inputClass} mt-1.5 ${isBase ? 'bg-mist' : ''}`}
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

                <section className="space-y-3">
                  <h3 className={labelClass}>General</h3>
                  <PanelCard
                    title="Open the member hub"
                    description="Sign in and see the hub. Turning this off turns everything else off."
                    visible={draft.permissions.includes('hub.access')}
                    locked={locked('hub.access')}
                    lockedReason={lockedReason('hub.access')}
                    onToggle={() => flip('hub.access')}
                  />
                </section>

                <section className="space-y-3">
                  <h3 className={labelClass}>Panels</h3>
                  <p className="-mt-1 text-sm text-slate">What this role sees in the hub menu, and what it can do there. My profile is always visible.</p>
                  {PANELS.filter((p) => p.section === 'hub').map(panelCard)}
                  {tabs.map((tab) => {
                    const on = isAdminRole || draft.tabIds.includes(tab.id);
                    return (
                      <PanelCard
                        key={tab.id}
                        title={tab.title}
                        description="Custom tab"
                        visible={on}
                        locked={isAdminRole || !canEditTabs || saving}
                        lockedReason={!canEditTabs && !isAdminRole ? 'Changing tabs needs the “Edit hub tabs” permission.' : undefined}
                        onToggle={() =>
                          setDraft((d) => ({ ...d, tabIds: d.tabIds.includes(tab.id) ? d.tabIds.filter((id) => id !== tab.id) : [...d.tabIds, tab.id] }))
                        }
                      />
                    );
                  })}
                  {tabs.length === 0 && canEditTabs && (
                    <p className="text-sm text-slate">
                      No custom tabs yet.{' '}
                      <Link href="/hub/admin/tabs" className="text-cobalt underline underline-offset-2">Create one on the Hub tabs page.</Link>
                    </p>
                  )}
                </section>

                <section className="space-y-3">
                  <h3 className={labelClass}>Board tools</h3>
                  {PANELS.filter((p) => p.section === 'board' && p.editorCard !== false).map(panelCard)}
                </section>

                <p role="alert" className="text-sm text-alert empty:hidden">{error}</p>

                <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-rule bg-panel px-6 py-4">
                  <button type="submit" disabled={saving || !dirty} className={buttonClass.primary}>
                    {saving ? 'Saving…' : isNew ? 'Create role' : 'Save changes'}
                  </button>
                  {canDelete && (
                    <button type="button" onClick={remove} disabled={saving} className={buttonClass.danger}>
                      Delete role
                    </button>
                  )}
                </div>
              </>
            )}
          </Panel>
        </form>
      )}
    </div>
  );
}
