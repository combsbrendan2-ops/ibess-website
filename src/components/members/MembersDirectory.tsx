'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowLeftIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/20/solid';
import { api } from '@/lib/api-client';
import { ADMIN_ROLE_ID, can, canAssignRole, isRosterRole, type Permission, type RoleWithCount } from '@/lib/roles';
import type { DirectoryPerson, OffRosterPerson } from '@/lib/types';
import { FIELD_INTERESTS, MAJORS, matchesQuery } from '@/lib/profile';
import { Badge, Notice, Panel, buttonClass, inputClass, labelClass } from '@/components/hub/ui';
import AddPeopleForm from './AddPeopleForm';
import AdminMemberControls from './AdminMemberControls';
import BulkRoleBar from './BulkRoleBar';
import MemberCard from './MemberCard';
import OnboardingSettings from './OnboardingSettings';
import ProfileForm from './ProfileForm';
import ProfilePanel from './ProfilePanel';
import SlideOver from './SlideOver';

type DirectoryData = { people: DirectoryPerson[]; clubs: string[]; companies: string[] };
type Tool = 'add' | 'settings' | null;
type Filters = { cls: string; major: string; field: string; club: string; company: string };

const ALL = '';
const ALUMNI = 'alumni';
const NO_FILTERS: Filters = { cls: ALL, major: ALL, field: ALL, club: ALL, company: ALL };

/** Toolbar controls share one height and text size */
const control = `${inputClass.replace('py-2.5', 'py-0')} h-10 text-sm`;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function matchesFilters(p: DirectoryPerson, f: Filters): boolean {
  if (f.cls === ALUMNI && !p.alumni) return false;
  if (f.cls && f.cls !== ALUMNI && (p.alumni || String(p.grad_year) !== f.cls)) return false;
  if (f.major && !p.majors.includes(f.major)) return false;
  if (f.field && !p.field_interests.includes(f.field)) return false;
  if (f.club && !p.clubs.some((c) => same(c, f.club))) return false;
  if (f.company && !p.experiences.some((e) => same(e.company, f.company))) return false;
  return true;
}

function SkeletonGrid() {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex flex-col items-center rounded-xl border border-rule bg-panel px-3 pb-5 pt-6">
          <div className="size-20 rounded-full bg-mist motion-safe:animate-pulse" />
          <div className="mt-3 h-4 w-24 max-w-full rounded bg-mist motion-safe:animate-pulse" />
          <div className="mt-2 h-3 w-32 max-w-full rounded bg-mist motion-safe:animate-pulse" />
          <div className="mt-2 h-3 w-16 max-w-full rounded bg-mist motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

function Select({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; title?: string }[];
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={`${labelClass} mb-1`}>
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={control}>
        <option value={ALL}>All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value} title={o.title}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The member directory: search, filters, a photo grid and a profile slide-over. */
export default function MembersDirectory({
  currentEmail,
  permissions,
}: {
  currentEmail: string;
  permissions: Permission[];
}) {
  const canView = can(permissions, 'roster.view');
  const canEdit = can(permissions, 'roster.edit');
  const canAssign = can(permissions, 'roles.assign');

  const [data, setData] = useState<DirectoryData | null>(null);
  const [roles, setRoles] = useState<RoleWithCount[]>([]);
  // Role holders who aren't on the roster (roster.view only)
  const [others, setOthers] = useState<OffRosterPerson[]>([]);
  const [tool, setTool] = useState<Tool>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  // The board editor has unsaved changes
  const [editDirty, setEditDirtyState] = useState(false);
  // Also in a ref, so Esc pressed right after typing sees the change before the re-render
  const editDirtyRef = useRef(false);
  const setEditDirty = useCallback((dirty: boolean) => {
    editDirtyRef.current = dirty;
    setEditDirtyState(dirty);
  }, []);
  const [addingEmail, setAddingEmail] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // People are identified by their index in the loaded list: hidden emails come back as '', so email isn't unique
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const cardRef = useRef<HTMLButtonElement | null>(null);

  // The open person's email, so a reload keeps the panel on them (the board always gets emails)
  const openEmail = useRef<string | null>(null);

  const loadOthers = useCallback(async () => {
    if (!canView) return;
    try {
      const roster = await api<{ others: OffRosterPerson[] }>('/api/admin/roster');
      setOthers(roster.others);
    } catch {
      // The list is a convenience; the directory still works without it
    }
  }, [canView]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const next = await api<DirectoryData>('/api/members');
      setData(next);
      const email = openEmail.current;
      if (email) {
        const index = next.people.findIndex((p) => p.email === email);
        setOpenIndex(index >= 0 ? index : null);
        if (index < 0) {
          openEmail.current = null;
          setEditing(false);
          setEditDirty(false);
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [setEditDirty]);

  /** Reload the directory and the off-roster list after a board change. */
  const reload = useCallback(async () => {
    await Promise.all([load(), loadOthers()]);
  }, [load, loadOthers]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!canView) return;
    loadOthers();
    api<{ roles: RoleWithCount[] }>('/api/admin/roles')
      .then((d) => setRoles(d.roles))
      .catch(() => {});
  }, [canView, loadOthers]);

  const roleById = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const roleNames = useCallback(
    (ids: string[] | undefined) =>
      (ids ?? [])
        .map((id) => roleById.get(id))
        .filter((r): r is RoleWithCount => !!r && !isRosterRole(r.id))
        .map((r) => ({ id: r.id, name: r.name })),
    [roleById]
  );
  const assignable = useMemo(
    () => roles.filter((r) => !isRosterRole(r.id) && canAssignRole(permissions, r)),
    [roles, permissions]
  );
  /** Every role holder off the roster, signed in or not, so the board can always see and manage them. */
  const notOnRoster = others;
  const offRosterRoles = useMemo(() => roles.filter((r) => !isRosterRole(r.id)), [roles]);
  const [offRosterSaving, setOffRosterSaving] = useState<{ email: string; id: string; give: boolean } | null>(null);

  /** Give or take away roles. Asks first when admins would remove their own Admin role. */
  const changeRoles = useCallback(
    async (emails: string[], add: string[], remove: string[]) => {
      if (remove.includes(ADMIN_ROLE_ID) && emails.includes(currentEmail)) {
        if (!window.confirm('Take away your own Admin role? You may lose access to these tools.')) return false;
      }
      const { assignments } = await api<{ assignments: Record<string, string[]> }>('/api/admin/role-assignments', {
        method: 'POST',
        body: JSON.stringify({ emails, add, remove }),
      });
      const update = <T extends { email: string; roleIds?: string[] }>(p: T): T =>
        p.email && p.email in assignments ? { ...p, roleIds: assignments[p.email] } : p;
      setData((d) => d && { ...d, people: d.people.map(update) });
      setOthers((list) => list.map(update).filter((p) => p.roleIds.length > 0));
      return true;
    },
    [currentEmail]
  );

  const people = useMemo(() => data?.people ?? [], [data]);

  const classOptions = useMemo(() => {
    const years = [...new Set(people.filter((p) => !p.alumni && p.grad_year !== null).map((p) => p.grad_year!))].sort((a, b) => a - b);
    const options = years.map((y) => ({ value: String(y), label: `Class of ${y}` }));
    if (people.some((p) => p.alumni)) options.push({ value: ALUMNI, label: 'Alumni' });
    return options;
  }, [people]);

  const shown = useMemo(
    () =>
      people
        .map((person, index) => ({ person, index }))
        .filter(({ person }) => matchesFilters(person, filters) && matchesQuery(person, query)),
    [people, filters, query]
  );

  const shownEmails = useMemo(() => shown.map(({ person }) => person.email).filter(Boolean), [shown]);
  const allShownSelected = shownEmails.length > 0 && shownEmails.every((e) => selected.has(e));
  const toggleSelected = (email: string, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(email);
      else next.delete(email);
      return next;
    });
  const toggleAllShown = () =>
    setSelected((s) => {
      const next = new Set(s);
      for (const e of shownEmails) {
        if (allShownSelected) next.delete(e);
        else next.add(e);
      }
      return next;
    });

  async function bulkApply(roleId: string, action: 'add' | 'remove') {
    const role = roleById.get(roleId);
    if (!role || selected.size === 0) return false;
    const emails = [...selected];
    setBulkBusy(true);
    try {
      const done = await changeRoles(emails, action === 'add' ? [roleId] : [], action === 'remove' ? [roleId] : []);
      if (done) {
        const n = `${emails.length} ${emails.length === 1 ? 'person' : 'people'}`;
        toast.success(action === 'add' ? `${role.name} given to ${n}` : `${role.name} taken away from ${n}`);
        setSelected(new Set());
      }
      return done;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBulkBusy(false);
    }
  }

  async function addToRoster(person: OffRosterPerson) {
    setAddingEmail(person.email);
    try {
      const text = person.name ? `${person.name} <${person.email}>` : person.email;
      await api('/api/admin/roster', { method: 'POST', body: JSON.stringify({ text }) });
      toast.success(`${person.name || person.email} added to the roster`);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setAddingEmail(null);
    }
  }

  async function toggleOffRosterRole(person: OffRosterPerson, role: RoleWithCount, give: boolean) {
    setOffRosterSaving({ email: person.email, id: role.id, give });
    const who = person.name || person.email;
    try {
      const done = await changeRoles([person.email], give ? [role.id] : [], give ? [] : [role.id]);
      if (done) toast.success(give ? `${role.name} given to ${who}` : `${role.name} taken away from ${who}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setOffRosterSaving(null);
    }
  }

  const toggleTool = (next: Exclude<Tool, null>) => setTool((t) => (t === next ? null : next));
  const toggleSelecting = () => {
    setSelecting((on) => !on);
    setSelected(new Set());
  };

  const filtering = query.trim() !== '' || Object.values(filters).some(Boolean);
  const setFilter = (key: keyof Filters) => (value: string) => setFilters((f) => ({ ...f, [key]: value }));
  const clearFilters = () => {
    setQuery('');
    setFilters(NO_FILTERS);
  };

  const open = openIndex === null ? null : (people[openIndex] ?? null);
  const closePanel = useCallback(() => {
    setOpenIndex(null);
    setEditing(false);
    setEditDirty(false);
    openEmail.current = null;
    // The focus trap restores focus too; this covers browsers that don't focus a button on click
    requestAnimationFrame(() => {
      if (cardRef.current && document.contains(cardRef.current)) cardRef.current.focus();
    });
  }, [setEditDirty]);

  if (loadError) {
    return (
      <Notice title="The directory didn’t load" tone="alert">
        <p>{loadError}</p>
        <button type="button" onClick={load} className={`${buttonClass.secondary} mt-3`}>
          Try again
        </button>
      </Notice>
    );
  }

  const editTitleId = 'edit-profile-title';
  /** Leaving the editor (Esc, close, Back) asks first when there are unsaved changes. */
  const leaveEditor = (then: () => void) => {
    if (editDirtyRef.current && open && !window.confirm(`Discard your changes to ${open.name}’s profile?`)) return;
    setEditDirty(false);
    then();
  };

  return (
    <div className="space-y-6">
      {(canEdit || canAssign) && (
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => toggleTool('add')}
              aria-expanded={tool === 'add'}
              className={`${buttonClass.primary} h-10 py-0`}
            >
              <PlusIcon aria-hidden className="size-4" />
              Add people
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => toggleTool('settings')}
              aria-expanded={tool === 'settings'}
              className={`${buttonClass.secondary} h-10 py-0`}
            >
              Directory settings
            </button>
          )}
          {canAssign && (
            <button
              type="button"
              onClick={toggleSelecting}
              aria-pressed={selecting}
              className={`${buttonClass.secondary} h-10 py-0 ${selecting ? 'border-ink bg-mist text-ink' : ''}`}
            >
              {selecting ? 'Done selecting' : 'Select'}
            </button>
          )}
        </div>
      )}

      {canEdit && tool === 'add' && <AddPeopleForm onAdded={reload} onCancel={() => setTool(null)} />}
      {canEdit && tool === 'settings' && <OnboardingSettings onClose={() => setTool(null)} />}

      <div className="space-y-3">
        <div>
          <label htmlFor="member-search" className={`${labelClass} mb-1`}>
            Search members
          </label>
          <div className="relative">
            <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate" />
            <input
              id="member-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, company, role, club or major"
              autoComplete="off"
              className={`${control} pl-9`}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Select id="filter-class" label="Class" value={filters.cls} onChange={setFilter('cls')} options={classOptions} />
          <Select
            id="filter-major"
            label="Major"
            value={filters.major}
            onChange={setFilter('major')}
            options={MAJORS.map((m) => ({ value: m.value, label: m.label, title: m.long }))}
          />
          <Select
            id="filter-field"
            label="Field interest"
            value={filters.field}
            onChange={setFilter('field')}
            options={FIELD_INTERESTS.map((f) => ({ value: f, label: f }))}
          />
          <Select
            id="filter-club"
            label="Club"
            value={filters.club}
            onChange={setFilter('club')}
            options={(data?.clubs ?? []).map((c) => ({ value: c, label: c }))}
          />
          <Select
            id="filter-company"
            label="Company"
            value={filters.company}
            onChange={setFilter('company')}
            options={(data?.companies ?? []).map((c) => ({ value: c, label: c }))}
          />
        </div>
        {data && (
          <div className="flex min-h-9 items-center justify-between gap-3">
            <p className="text-sm text-slate" aria-live="polite">
              {shown.length} {shown.length === 1 ? 'member' : 'members'}
            </p>
            {filtering && (
              <button type="button" onClick={clearFilters} className={buttonClass.quiet}>
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {!data ? (
        <>
          <p className="sr-only" role="status">
            Loading members
          </p>
          <SkeletonGrid />
        </>
      ) : people.length === 0 ? (
        <Notice title="No one is on the roster yet." />
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-rule px-6 py-10 text-center">
          <p className="font-semibold text-ink">No members match.</p>
          <p className="mt-1 text-slate">Try a shorter search or fewer filters.</p>
          <button type="button" onClick={clearFilters} className={`${buttonClass.secondary} mt-4`}>
            Clear filters
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map(({ person, index }) => (
            <li key={index} className="min-w-0">
              <MemberCard
                person={person}
                roleNames={canView ? roleNames(person.roleIds) : undefined}
                selection={
                  selecting && person.email
                    ? { checked: selected.has(person.email), onChange: (on) => toggleSelected(person.email, on) }
                    : undefined
                }
                onOpen={(_, card) => {
                  cardRef.current = card;
                  openEmail.current = person.email || null;
                  setEditing(false);
                  setOpenIndex(index);
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {canAssign && selecting && data && (
        <BulkRoleBar
          selectedCount={selected.size}
          shownCount={shownEmails.length}
          allShownSelected={allShownSelected}
          roles={assignable}
          busy={bulkBusy}
          onToggleAll={toggleAllShown}
          onClear={() => setSelected(new Set())}
          onApply={bulkApply}
        />
      )}

      {canView && notOnRoster.length > 0 && (
        <section aria-labelledby="not-on-roster-title" className="space-y-3 pt-2">
          <div>
            <h2 id="not-on-roster-title" className="text-lg font-semibold text-ink">
              Not on the roster
            </h2>
            <p className="text-sm text-slate">
              These people hold a role but aren’t on the roster. Anyone here who still holds a role is added to the
              roster the next time they sign in.
            </p>
          </div>
          <Panel>
            <ul className="divide-y divide-rule">
              {notOnRoster.map((p) => (
                <li key={p.email} className="space-y-2 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{p.name || p.email}</p>
                      {p.name && <p className="truncate text-slate">{p.email}</p>}
                    </div>
                    {!p.signedIn && <Badge size="sm">Not signed in yet</Badge>}
                    {!canAssign && (
                      <div className="flex flex-wrap gap-1">
                        {roleNames(p.roleIds).map((r) => (
                          <Badge key={r.id} size="sm" tone={r.id === ADMIN_ROLE_ID ? 'cobalt' : 'neutral'}>
                            {r.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => addToRoster(p)}
                        disabled={addingEmail !== null}
                        className={`${buttonClass.secondary} py-2`}
                      >
                        {addingEmail === p.email ? 'Adding…' : 'Add to roster'}
                      </button>
                    )}
                  </div>
                  {canAssign && offRosterRoles.length > 0 && (
                    <fieldset>
                      <legend className="sr-only">Roles for {p.name || p.email}</legend>
                      <ul className="flex flex-wrap gap-x-1 gap-y-0">
                        {offRosterRoles.map((role) => {
                          const allowed = canAssignRole(permissions, role);
                          const saving = offRosterSaving?.email === p.email && offRosterSaving.id === role.id;
                          const checked = saving ? offRosterSaving.give : p.roleIds.includes(role.id);
                          return (
                            <li key={role.id}>
                              <label
                                className={`flex min-h-11 items-center gap-2 rounded-md px-2 ${
                                  allowed ? 'cursor-pointer text-graphite hover:bg-mist' : 'cursor-not-allowed text-slate'
                                }`}
                                title={allowed ? undefined : 'This role has permissions you don’t have.'}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!allowed || offRosterSaving !== null}
                                  onChange={(e) => toggleOffRosterRole(p, role, e.target.checked)}
                                  className="size-4 shrink-0 accent-ink"
                                />
                                <span>
                                  {role.name}
                                  {saving && <span className="ml-1 text-slate">saving…</span>}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </fieldset>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      )}

      {open && editing && canEdit && (
        <SlideOver
          labelledBy={editTitleId}
          onClose={() => leaveEditor(closePanel)}
          closeOnBackdrop={!editDirty}
          wide
          closeLabel="Close editor"
        >
          <div className="space-y-6">
            <div>
              <button
                type="button"
                onClick={() => leaveEditor(() => setEditing(false))}
                className={`${buttonClass.quiet} -ml-3`}
              >
                <ArrowLeftIcon aria-hidden className="size-4" />
                Back to profile
              </button>
              <h2 id={editTitleId} className="mt-2 break-words font-wide text-xl font-bold tracking-tight text-ink">
                Edit {open.name}
              </h2>
            </div>
            <ProfileForm
              key={open.email}
              initial={open}
              gradYearLocked={open.grad_year !== null}
              saveUrl={`/api/members/${encodeURIComponent(open.email)}/profile`}
              photoUrl={`/api/members/${encodeURIComponent(open.email)}/photo`}
              adminFields
              showPreview={false}
              onSaved={() => void load()}
              onDirtyChange={setEditDirty}
            />
          </div>
        </SlideOver>
      )}
      {open && !(editing && canEdit) && (
        <ProfilePanel person={open} onClose={closePanel}>
          {(canEdit || canAssign) && open.email && (
            <AdminMemberControls
              key={open.email}
              person={open}
              permissions={permissions}
              roles={roles}
              currentEmail={currentEmail}
              onEdit={() => setEditing(true)}
              onChanged={load}
              onRemoved={async () => {
                closePanel();
                await reload();
              }}
              changeRoles={changeRoles}
            />
          )}
        </ProfilePanel>
      )}
    </div>
  );
}
