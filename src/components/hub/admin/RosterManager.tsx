'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import { ADMIN_ROLE_ID, MEMBER_ROLE_ID, can, canAssignRole, type Permission, type RoleWithCount } from '@/lib/roles';
import { GRADE_LEVELS } from '@/lib/roster';
import type { OffRosterPerson, RosterEntry } from '@/lib/types';
import { PencilIcon, PlusIcon, TrashIcon } from '@heroicons/react/20/solid';
import { Badge, Notice, Panel, buttonClass, formatDate, inputClass, labelClass } from '../ui';

type RosterData = { roster: RosterEntry[]; others: OffRosterPerson[] };
type AddResult = RosterData & { added: number; updated: number; skipped: string[] };
type Person = { email: string; name: string; signedIn: boolean; roleIds: string[]; created_at?: string; grade_level?: string | null };

const ALL = '';
const NO_GRADE = '';

/** Toolbar controls: one height and text size for the filter, search and button */
const control = `${inputClass.replace('py-2.5', 'py-0')} h-10 text-sm`;

export default function RosterManager({
  currentEmail,
  permissions,
}: {
  currentEmail: string;
  permissions: Permission[];
}) {
  const canEdit = can(permissions, 'roster.edit');
  const canAssign = can(permissions, 'roles.assign');

  const [data, setData] = useState<RosterData | null>(null);
  const [roles, setRoles] = useState<RoleWithCount[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState(ALL);
  const [removing, setRemoving] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkRole, setBulkRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<{ email: string; name: string; grade: string } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    try {
      const [rosterData, roleData] = await Promise.all([
        api<RosterData>('/api/admin/roster'),
        api<{ roles: RoleWithCount[] }>('/api/admin/roles'),
      ]);
      setData(rosterData);
      setRoles(roleData.roles);
      if (rosterData.roster.length === 0) setFormOpen(true);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const roleById = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const assignable = useMemo(() => roles.filter((r) => canAssignRole(permissions, r)), [roles, permissions]);
  const extraRoles = roles.filter((r) => r.id !== MEMBER_ROLE_ID);

  const matches = useCallback(
    (person: Person, onRoster: boolean) => {
      const q = query.trim().toLowerCase();
      if (q && !person.email.includes(q) && !person.name.toLowerCase().includes(q)) return false;
      if (roleFilter === ALL) return true;
      if (roleFilter === MEMBER_ROLE_ID) return onRoster;
      return person.roleIds.includes(roleFilter);
    },
    [query, roleFilter]
  );

  const visibleRoster = useMemo(() => (data?.roster ?? []).filter((p) => matches(p, true)), [data, matches]);
  const visibleOthers = useMemo(() => (data?.others ?? []).filter((p) => matches(p, false)), [data, matches]);
  const visibleEmails = [...visibleRoster, ...visibleOthers].map((p) => p.email);
  const allVisibleSelected = visibleEmails.length > 0 && visibleEmails.every((e) => selected.has(e));

  const signedInCount = data?.roster.filter((r) => r.signedIn).length ?? 0;

  function applyAssignments(assignments: Record<string, string[]>) {
    setData((d) =>
      d
        ? {
            roster: d.roster.map((p) => (p.email in assignments ? { ...p, roleIds: assignments[p.email] } : p)),
            others: d.others
              .map((p) => (p.email in assignments ? { ...p, roleIds: assignments[p.email] } : p))
              .filter((p) => p.roleIds.length > 0),
          }
        : d
    );
    // Keep the holder counts in the filter fresh
    api<{ roles: RoleWithCount[] }>('/api/admin/roles').then((r) => setRoles(r.roles)).catch(() => {});
  }

  async function changeRoles(emails: string[], add: string[], remove: string[]) {
    if (remove.includes(ADMIN_ROLE_ID) && emails.includes(currentEmail)) {
      if (!window.confirm('Take away your own Admin role? You may lose access to this page.')) return false;
    }
    const result = await api<{ assignments: Record<string, string[]> }>('/api/admin/role-assignments', {
      method: 'POST',
      body: JSON.stringify({ emails, add, remove }),
    });
    applyAssignments(result.assignments);
    return true;
  }

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    setAdding(true);
    setAddError(null);
    setSkipped([]);
    try {
      const result = await api<AddResult>('/api/admin/roster', {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      setData({ roster: result.roster, others: result.others });
      setSkipped(result.skipped);
      setText(result.skipped.join('\n'));
      if (result.skipped.length === 0) setFormOpen(false);
      const parts = [
        result.added && `${result.added} added`,
        result.updated && `${result.updated} already on the roster`,
      ].filter(Boolean);
      toast.success(parts.join(', ') || 'Roster saved');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  }

  function startEdit(person: Person) {
    setEditError(null);
    setEditing({ email: person.email, name: person.name, grade: person.grade_level ?? NO_GRADE });
  }

  async function saveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const result = await api<RosterData>(`/api/admin/roster?email=${encodeURIComponent(editing.email)}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editing.name, grade_level: editing.grade || null }),
      });
      setData(result);
      setEditing(null);
      toast.success('Saved');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingEdit(false);
    }
  }

  async function remove(entry: RosterEntry) {
    const self = entry.email === currentEmail;
    const keepsRoles = entry.roleIds.length > 0;
    const message = self
      ? 'Remove yourself from the roster? You keep access only through your other roles.'
      : `Remove ${entry.name || entry.email} from the roster?${
          keepsRoles
            ? ' They keep their other roles; take those away too if they should lose access.'
            : ' They won’t be able to sign in.'
        }`;
    if (!window.confirm(message)) return;
    setRemoving(entry.email);
    try {
      const result = await api<RosterData>(`/api/admin/roster?email=${encodeURIComponent(entry.email)}`, {
        method: 'DELETE',
      });
      setData(result);
      setSelected((s) => {
        const next = new Set(s);
        next.delete(entry.email);
        return next;
      });
      toast.success(`${entry.name || entry.email} removed`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setRemoving(null);
    }
  }

  async function bulk(action: 'add' | 'remove') {
    const role = roleById.get(bulkRole);
    if (!role) return;
    const emails = [...selected];
    setBusy(true);
    try {
      const done = await changeRoles(emails, action === 'add' ? [role.id] : [], action === 'remove' ? [role.id] : []);
      if (done) {
        const n = `${emails.length} ${emails.length === 1 ? 'person' : 'people'}`;
        toast.success(action === 'add' ? `${role.name} given to ${n}` : `${role.name} taken away from ${n}`);
        setSelected(new Set());
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function toggleSelected(email: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelected((s) => {
      const next = new Set(s);
      if (allVisibleSelected) visibleEmails.forEach((e) => next.delete(e));
      else visibleEmails.forEach((e) => next.add(e));
      return next;
    });
  }

  // One line per person on wide screens; the columns line up with the header row
  const cols = canAssign
    ? 'md:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_6rem_5.5rem_9.5rem] lg:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1.3fr)_6rem_minmax(0,1fr)_6rem_5.5rem_9.5rem]'
    : 'md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_6rem_5.5rem_9.5rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_6rem_minmax(0,1fr)_6rem_5.5rem_9.5rem]';
  const rowClass = `flex flex-wrap items-center gap-x-3 gap-y-1 px-4 md:grid md:gap-x-4 ${cols}`;

  const editRow = (person: Person) => {
    if (!editing) return null;
    return (
      <li key={`edit-${person.email}`} className="px-4 py-4 hover:bg-transparent">
        <form
          onSubmit={saveEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !savingEdit) setEditing(null);
          }}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem_auto]">
          <label className="min-w-0 space-y-1.5">
            <span className={labelClass}>Name</span>
            <input
              type="text"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              maxLength={80}
              autoFocus
              className={`${inputClass} py-2 text-sm`}
            />
          </label>
          <div className="min-w-0 space-y-1.5">
            <span className={labelClass}>Email</span>
            <p className="truncate py-2 text-sm text-slate" title={person.email}>
              {person.email}
            </p>
          </div>
          <label className="space-y-1.5">
            <span className={labelClass}>Grade level</span>
            <select
              value={editing.grade}
              onChange={(e) => setEditing({ ...editing, grade: e.target.value })}
              className={`${inputClass} py-2 text-sm`}
            >
              <option value={NO_GRADE}>Not set</option>
              {GRADE_LEVELS.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" disabled={savingEdit} className={buttonClass.primary}>
              {savingEdit ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={() => setEditing(null)} disabled={savingEdit} className={buttonClass.quiet}>
              Cancel
            </button>
          </div>
          <p className="text-xs text-slate sm:col-span-2 lg:col-span-4">
            Emails can’t be changed because they’re how people sign in. To use a different email, remove the person and add them again.
          </p>
          {editError && (
            <p role="alert" className="text-sm text-alert sm:col-span-2 lg:col-span-4">{editError}</p>
          )}
        </form>
      </li>
    );
  };

  const row = (person: Person, onRoster: boolean) => {
    if (editing?.email === person.email && onRoster) return editRow(person);
    const display = person.name || person.email;
    const personRoles = person.roleIds.map((id) => roleById.get(id)).filter((r): r is RoleWithCount => !!r);
    return (
      <li key={person.email} className={`${rowClass} py-2 text-sm hover:bg-mist/50`}>
        {canAssign && (
          <input
            type="checkbox"
            checked={selected.has(person.email)}
            onChange={() => toggleSelected(person.email)}
            aria-label={`Select ${display}`}
            className="size-4 shrink-0 cursor-pointer accent-ink"
          />
        )}
        <p className="min-w-0 flex-1 truncate font-medium text-ink md:flex-none" title={person.name || undefined}>
          {person.name || <span className="text-slate">No name</span>}
          {person.email === currentEmail && <span className="ml-1.5 font-normal text-slate">(you)</span>}
        </p>
        <p className="w-full min-w-0 truncate text-slate md:w-auto" title={person.email}>
          {person.email}
        </p>
        <p className={`whitespace-nowrap text-slate md:hidden lg:block ${person.grade_level ? '' : 'hidden lg:block'}`}>
          {person.grade_level ?? <span aria-label="No grade level">—</span>}
        </p>
        <div className={`min-w-0 flex-wrap gap-1 ${personRoles.length > 0 ? 'flex' : 'hidden md:flex'}`}>
          {personRoles.length > 0 ? (
            personRoles.map((r) => (
              <Badge key={r.id} size="sm" tone={r.id === ADMIN_ROLE_ID ? 'cobalt' : 'neutral'}>
                {r.name}
              </Badge>
            ))
          ) : (
            <span className="text-slate/70">—</span>
          )}
        </div>
        <p className="whitespace-nowrap text-slate">
          {person.created_at ? formatDate(person.created_at) : <span className="text-slate/70">—</span>}
        </p>
        <p className={`flex items-center gap-1.5 whitespace-nowrap ${person.signedIn ? 'text-ledger' : 'text-slate'}`}>
          <span
            aria-hidden
            className={`size-1.5 rounded-full ${person.signedIn ? 'bg-ledger' : 'bg-slate/40'}`}
          />
          {person.signedIn ? 'Signed in' : 'Not yet'}
        </p>
        <div className="ml-auto flex shrink-0 items-center justify-end gap-0.5">
          {canAssign && (
            <RolePicker
              person={person}
              roles={extraRoles}
              assignable={assignable}
              disabled={busy}
              onChange={async (roleId, give) => {
                const role = roleById.get(roleId);
                try {
                  const done = await changeRoles([person.email], give ? [roleId] : [], give ? [] : [roleId]);
                  if (done && role) {
                    toast.success(give ? `${role.name} given to ${display}` : `${role.name} taken away from ${display}`);
                  }
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : String(err));
                }
              }}
            />
          )}
          {canEdit && onRoster && (
            <button
              type="button"
              onClick={() => startEdit(person)}
              disabled={editing !== null || removing !== null}
              className="inline-flex size-10 items-center justify-center rounded-md text-ink transition-colors hover:bg-mist disabled:opacity-50 md:size-8"
              aria-label={`Edit ${display}`}
              title="Edit name or grade level"
            >
              <PencilIcon aria-hidden className="size-4" />
            </button>
          )}
          {canEdit && onRoster && (
            <button
              type="button"
              onClick={() => remove(person as RosterEntry)}
              disabled={removing !== null}
              className="inline-flex size-10 items-center justify-center rounded-md text-slate transition-colors hover:bg-alert-soft hover:text-alert disabled:opacity-50 md:size-8"
              aria-label={`Remove ${display} from the roster`}
              title="Remove from the roster"
            >
              {removing === person.email ? (
                <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <TrashIcon aria-hidden className="size-4" />
              )}
            </button>
          )}
        </div>
      </li>
    );
  };

  const headerRow = (withSelectAll: boolean) => (
    <li className={`${rowClass} hidden border-b border-rule py-2 text-xs font-medium uppercase tracking-wide text-slate md:grid`}>
      {canAssign &&
        (withSelectAll ? (
          <input
            type="checkbox"
            checked={allVisibleSelected}
            onChange={toggleAllVisible}
            aria-label={`Select all ${visibleEmails.length} shown`}
            className="size-4 cursor-pointer accent-ink"
          />
        ) : (
          <span />
        ))}
      <span>Name</span>
      <span>Email</span>
      <span className="hidden lg:inline">Grade</span>
      <span>Roles</span>
      <span>Added</span>
      <span>Status</span>
      <span className="sr-only">Actions</span>
    </li>
  );

  const roster = data?.roster;

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="roster-heading" className="order-2 min-w-0 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="roster-heading" className="whitespace-nowrap text-lg font-semibold text-ink">
              {roster ? `${roster.length} ${roster.length === 1 ? 'person' : 'people'} in the cohort` : 'The cohort'}
            </h2>
            {roster && roster.length > 0 && (
              <p className="text-sm text-slate">
                {signedInCount === roster.length ? 'Everyone has' : `${signedInCount} ${signedInCount === 1 ? 'has' : 'have'}`}{' '}
                signed in
              </p>
            )}
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <label className="sm:w-44">
              <span className="sr-only">Show people with role</span>
              <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={control}>
                <option value={ALL}>Everyone</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.holders})
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:w-60">
              <span className="sr-only">Search the roster</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or email"
                className={control}
              />
            </label>
            {canEdit && !formOpen && (
              <button
                type="button"
                onClick={() => {
                  setFormOpen(true);
                  requestAnimationFrame(() => textRef.current?.focus());
                }}
                className={`${buttonClass.primary} h-10 whitespace-nowrap py-0`}
              >
                <PlusIcon aria-hidden className="size-4" />
                Add people
              </button>
            )}
          </div>
        </div>

        {canAssign && selected.size > 0 && (
          <Panel className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
            <p className="text-sm font-medium text-ink sm:mr-auto">
              {selected.size} selected{' '}
              <button type="button" onClick={() => setSelected(new Set())} className="ml-1 text-slate underline underline-offset-4 hover:text-ink">
                Clear
              </button>
            </p>
            <label className="sm:w-48">
              <span className="sr-only">Role to change</span>
              <select value={bulkRole} onChange={(e) => setBulkRole(e.target.value)} className={control}>
                <option value="">Choose a role</option>
                {assignable.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => bulk('add')} disabled={!bulkRole || busy} className={`${buttonClass.primary} h-10 py-0`}>
                Give role
              </button>
              <button type="button" onClick={() => bulk('remove')} disabled={!bulkRole || busy} className={`${buttonClass.secondary} h-10 py-0`}>
                Take away
              </button>
            </div>
          </Panel>
        )}

        {loadError ? (
          <Notice title="The roster couldn’t load" tone="alert">{loadError}</Notice>
        ) : !data ? (
          <p className="text-slate">Loading the roster…</p>
        ) : data.roster.length === 0 && data.others.length === 0 ? (
          <Notice title="The roster is empty">
            {canEdit
              ? 'Paste the cohort’s emails in the form to let them sign in. Until then, only admins can sign in.'
              : 'Nobody has been added yet.'}
          </Notice>
        ) : (
          <>
            {canAssign && visibleEmails.length > 0 && (
              <label className="flex items-center gap-2 px-1 text-sm text-slate md:hidden">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleAllVisible}
                  className="size-4 cursor-pointer accent-ink"
                />
                Select all {visibleEmails.length} shown
              </label>
            )}
            <Panel className="overflow-visible">
              <ul className="divide-y divide-rule">
                {headerRow(true)}
                {visibleRoster.map((p) => row(p, true))}
                {visibleRoster.length === 0 && <li className="px-4 py-8 text-slate">No one on the roster matches.</li>}
              </ul>
            </Panel>

            {visibleOthers.length > 0 && (
              <section aria-labelledby="others-heading" className="space-y-3 pt-4">
                <div>
                  <h2 id="others-heading" className="text-lg font-semibold text-ink">Not on the roster</h2>
                  <p className="text-sm text-slate">
                    These people hold a role without being cohort members. They can sign in if one of their roles lets
                    them open the hub.
                  </p>
                </div>
                <Panel className="overflow-visible">
                  <ul className="divide-y divide-rule">
                    {headerRow(false)}
                    {visibleOthers.map((p) => row(p, false))}
                  </ul>
                </Panel>
              </section>
            )}
          </>
        )}
      </section>

      {canEdit && formOpen && (
        <form onSubmit={handleAdd} className="order-1">
          <Panel className="p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold text-ink">Add people</h2>
              <p className="hidden text-sm text-slate sm:block">Paste a column from a spreadsheet or a CSV. Names are optional.</p>
            </div>
            <div className="mt-4">
              <label htmlFor="roster-text" className={labelClass}>
                Emails, one per line
              </label>
              <textarea
                ref={textRef}
                id="roster-text"
                rows={4}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setAddError(null);
                }}
                placeholder={'uniqname@umich.edu\nJordan Lee, jlee@umich.edu\nPriya Raman <praman@umich.edu>'}
                className={`${inputClass} mt-1.5 resize-y font-mono text-sm leading-relaxed`}
              />
            </div>
            {skipped.length > 0 && (
              <p className="mt-3 text-sm text-amber">
                {skipped.length} line{skipped.length === 1 ? '' : 's'} had no valid email and{' '}
                {skipped.length === 1 ? 'was' : 'were'} left in the box.
              </p>
            )}
            <p role="alert" className="mt-3 text-sm text-alert empty:hidden">{addError}</p>
            <div className="mt-4 flex items-center gap-2">
              <button type="submit" disabled={adding || !text.trim()} className={buttonClass.primary}>
                {adding ? 'Adding…' : 'Add to roster'}
              </button>
              {roster && roster.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setAddError(null);
                    setSkipped([]);
                  }}
                  className={buttonClass.quiet}
                >
                  Cancel
                </button>
              )}
            </div>
          </Panel>
        </form>
      )}
    </div>
  );
}

/** A small menu of role checkboxes for one person. Each change saves right away. */
function RolePicker({
  person,
  roles,
  assignable,
  disabled,
  onChange,
}: {
  person: Person;
  roles: RoleWithCount[];
  assignable: RoleWithCount[];
  disabled: boolean;
  onChange: (roleId: string, give: boolean) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<{ roleId: string; give: boolean } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const canChange = new Set(assignable.map((r) => r.id));

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="true"
        className={`${buttonClass.quiet} whitespace-nowrap px-2 py-1`}
      >
        Edit roles
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-64 rounded-lg border border-rule bg-panel p-2 shadow-lg">
          <p className="px-2 pb-1 pt-1 text-sm font-medium text-ink">Roles for {person.name || person.email}</p>
          <ul>
            {roles.map((role) => {
              const allowed = canChange.has(role.id);
              return (
                <li key={role.id}>
                  <label
                    className={`flex items-start gap-2 rounded-md px-2 py-1.5 text-sm ${
                      allowed ? 'cursor-pointer hover:bg-mist' : 'cursor-not-allowed text-slate'
                    }`}
                    title={allowed ? undefined : 'This role has permissions you don’t have.'}
                  >
                    <input
                      type="checkbox"
                      checked={saving?.roleId === role.id ? saving.give : person.roleIds.includes(role.id)}
                      disabled={!allowed || saving !== null}
                      onChange={async (e) => {
                        setSaving({ roleId: role.id, give: e.target.checked });
                        await onChange(role.id, e.target.checked);
                        setSaving(null);
                      }}
                      className="mt-0.5 size-4 accent-ink"
                    />
                    <span>
                      {role.name}
                      {saving?.roleId === role.id && <span className="ml-1 text-slate">saving…</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="px-2 pt-1 text-xs text-slate">Changes save right away.</p>
        </div>
      )}
    </div>
  );
}
