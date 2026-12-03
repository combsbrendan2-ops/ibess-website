'use client';
import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import { can, canAssignRole, isRosterRole, type Permission, type RoleWithCount } from '@/lib/roles';
import type { DirectoryPerson } from '@/lib/types';
import { Badge, buttonClass, inputClass, labelClass } from '@/components/hub/ui';

type Override = NonNullable<DirectoryPerson['alumni_override']>;
const AUTOMATIC = '';

/**
 * Board tools for one person, shown at the bottom of their profile panel.
 * roster.edit: edit profile, hide/show, alumni status, remove. roles.assign: role toggles.
 * The parent reloads the directory after each change (`onChanged`) and closes the panel after a removal.
 */
export default function AdminMemberControls({
  person,
  permissions,
  roles,
  currentEmail,
  onEdit,
  onChanged,
  onRemoved,
  changeRoles,
}: {
  person: DirectoryPerson;
  permissions: Permission[];
  roles: RoleWithCount[];
  /** The signed-in board member, so removing yourself reads that way */
  currentEmail?: string;
  onEdit: () => void;
  onChanged: () => Promise<void>;
  onRemoved: () => Promise<void>;
  /** Saves a role change; resolves false when the person backed out of a confirm. */
  changeRoles: (emails: string[], add: string[], remove: string[]) => Promise<boolean>;
}) {
  const canEdit = can(permissions, 'roster.edit');
  const canAssign = can(permissions, 'roles.assign');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [savingRole, setSavingRole] = useState<{ id: string; give: boolean } | null>(null);
  // The display name falls back to the email when the roster has no name
  const [nameDraft, setNameDraft] = useState(person.name === person.email ? '' : person.name);
  const [nameError, setNameError] = useState('');

  if (!canEdit && !canAssign) return null;

  const profileUrl = `/api/members/${encodeURIComponent(person.email)}/profile`;
  const heldRoles = person.roleIds ?? [];
  const roleList = roles.filter((r) => !isRosterRole(r.id));

  /** Saves only status fields (hidden / alumni_override), leaving the profile alone. */
  async function saveStatus(key: string, body: { hidden?: boolean; alumni_override?: Override | null }, done: string) {
    setBusy(key);
    try {
      await api(profileUrl, { method: 'PUT', body: JSON.stringify(body) });
      await onChanged();
      toast.success(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  /** Before first sign-in the roster name is what everyone sees, so the board can fix it. */
  async function saveName(event: FormEvent) {
    event.preventDefault();
    setBusy('name');
    setNameError('');
    try {
      await api(`/api/admin/roster?email=${encodeURIComponent(person.email)}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: nameDraft.trim() }),
      });
      await onChanged();
      toast.success('Name saved');
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'The name wasn’t saved. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function remove(event: FormEvent) {
    event.preventDefault();
    if (typed.trim() !== person.name.trim()) return;
    setBusy('remove');
    try {
      await api(`/api/admin/roster?email=${encodeURIComponent(person.email)}`, { method: 'DELETE' });
      toast.success(`${person.name} removed from the roster`);
      await onRemoved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  }

  async function toggleRole(role: RoleWithCount, give: boolean) {
    setSavingRole({ id: role.id, give });
    try {
      const done = await changeRoles([person.email], give ? [role.id] : [], give ? [] : [role.id]);
      if (done) toast.success(give ? `${role.name} given to ${person.name}` : `${role.name} taken away from ${person.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingRole(null);
    }
  }

  const overrideValue = person.alumni_override ?? AUTOMATIC;
  const keepsRoles = heldRoles.length > 0;
  const isSelf = !!currentEmail && person.email === currentEmail;

  return (
    <section aria-labelledby="board-tools-title" className="space-y-5 border-t border-rule pt-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="board-tools-title" className="mr-auto text-sm font-semibold text-graphite">
          Board tools
        </h3>
        {person.hidden && (
          <Badge size="sm" tone="amber">
            Hidden
          </Badge>
        )}
        {person.signedIn === false && <Badge size="sm">Not signed in yet</Badge>}
      </div>

      {canEdit && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onEdit} disabled={busy !== null} className={buttonClass.secondary}>
              Edit profile
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                saveStatus(
                  'hidden',
                  { hidden: !person.hidden },
                  person.hidden ? `${person.name} is back in the directory` : `${person.name} is hidden from members`
                )
              }
              className={buttonClass.secondary}
            >
              {busy === 'hidden' ? 'Saving…' : person.hidden ? 'Show in directory' : 'Hide from directory'}
            </button>
          </div>
          {person.hidden && (
            <p className="-mt-3 text-sm text-slate">Members can’t see this profile. The board still can.</p>
          )}

          {person.signedIn === false && (
            <form onSubmit={saveName}>
              <label htmlFor="roster-name" className={labelClass}>
                Name before sign-in
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                <input
                  id="roster-name"
                  value={nameDraft}
                  maxLength={80}
                  autoComplete="off"
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    setNameError('');
                  }}
                  aria-describedby="roster-name-hint"
                  aria-invalid={!!nameError}
                  className={`${inputClass} min-w-0 flex-1 basis-48`}
                />
                <button
                  type="submit"
                  disabled={busy !== null || nameDraft.trim() === (person.name === person.email ? '' : person.name)}
                  className={buttonClass.secondary}
                >
                  {busy === 'name' ? 'Saving…' : 'Save name'}
                </button>
              </div>
              <p id="roster-name-hint" className="mt-1.5 text-sm text-slate">
                Shown until they first sign in. After that, their Google name is used.
              </p>
              {nameError && (
                <p role="alert" className="mt-1.5 text-sm text-alert">
                  {nameError}
                </p>
              )}
            </form>
          )}

          <div>
            <label htmlFor="alumni-status" className={labelClass}>
              Alumni status
            </label>
            <select
              id="alumni-status"
              value={overrideValue}
              disabled={busy !== null}
              aria-describedby="alumni-status-hint"
              onChange={(e) => {
                const value = e.target.value === AUTOMATIC ? null : (e.target.value as Override);
                saveStatus('alumni', { alumni_override: value }, 'Alumni status saved');
              }}
              className={`${inputClass} mt-1.5 max-w-xs`}
            >
              <option value={AUTOMATIC}>Automatic</option>
              <option value="alumni">Alumni</option>
              <option value="member">Member</option>
            </select>
            <p id="alumni-status-hint" className="mt-1.5 text-sm text-slate">
              {overrideValue === AUTOMATIC
                ? `Automatic goes by the class year. ${person.alumni ? 'They count as alumni now.' : 'They count as a member now.'}`
                : overrideValue === 'alumni'
                  ? 'Always alumni, whatever the class year.'
                  : 'Always a member, even after the class year passes.'}
            </p>
          </div>
        </>
      )}

      {canAssign && roleList.length > 0 && (
        <fieldset>
          <legend className={labelClass}>Roles</legend>
          <p className="mt-1 text-sm text-slate">Changes save right away. Cohort member and Alumni come from the roster.</p>
          <ul className="mt-2 space-y-1">
            {roleList.map((role) => {
              const allowed = canAssignRole(permissions, role);
              const checked = savingRole?.id === role.id ? savingRole.give : heldRoles.includes(role.id);
              return (
                <li key={role.id}>
                  <label
                    className={`flex min-h-11 items-center gap-3 rounded-md px-2 text-sm ${
                      allowed ? 'cursor-pointer text-graphite hover:bg-mist' : 'cursor-not-allowed text-slate'
                    }`}
                    title={allowed ? undefined : 'This role has permissions you don’t have.'}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!allowed || savingRole !== null}
                      onChange={(e) => toggleRole(role, e.target.checked)}
                      className="size-4 shrink-0 accent-ink"
                    />
                    <span>
                      {role.name}
                      {savingRole?.id === role.id && <span className="ml-1 text-slate">saving…</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {canEdit && (
        <div>
          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy !== null}
              className={buttonClass.danger}
            >
              Remove from roster
            </button>
          ) : (
            <form onSubmit={remove} className="space-y-3 rounded-lg border border-alert/30 bg-alert-soft/40 p-4">
              <p className="text-sm text-graphite">
                {isSelf
                  ? 'Remove yourself from the roster? You keep access only through your other roles. This also deletes your profile and photo.'
                  : `This removes ${person.name} from the roster and deletes their profile and photo. ${
                      keepsRoles
                        ? 'They keep their other roles, and they’ll be added back to the roster automatically the next time they sign in unless those roles are taken away.'
                        : 'They won’t be able to sign in.'
                    }`}
              </p>
              <div>
                <label htmlFor="confirm-remove" className={labelClass}>
                  Type <span className="font-semibold">{person.name}</span> to confirm
                </label>
                <input
                  id="confirm-remove"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  autoFocus
                  className={`${inputClass} mt-1.5`}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy !== null || typed.trim() !== person.name.trim()}
                  className={buttonClass.danger}
                >
                  {busy === 'remove' ? 'Removing…' : 'Remove from roster'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
                    setTyped('');
                  }}
                  className={buttonClass.quiet}
                >
                  Keep them
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
