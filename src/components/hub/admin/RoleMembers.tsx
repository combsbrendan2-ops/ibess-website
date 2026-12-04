'use client';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import type { Person } from '@/lib/people-search';
import PeoplePicker from '../PeoplePicker';
import { Notice } from '../ui';

/**
 * Who holds a role: chips you can remove, and a search box to add people by
 * name or email. Changes apply immediately (no Save needed).
 */
export default function RoleMembers({
  roleId,
  roleName,
  canAssign,
  lockedReason,
  onChanged,
}: {
  roleId: string;
  roleName: string;
  canAssign: boolean;
  /** Why this role's members can't be changed by you, when it can't be. */
  lockedReason?: string;
  onChanged: () => void;
}) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [fromRoster, setFromRoster] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ people: Person[]; fromRoster: boolean }>(`/api/admin/roles/${roleId}/members`);
      setPeople(data.people);
      setFromRoster(data.fromRoster);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [roleId]);

  useEffect(() => {
    setPeople(null);
    load();
  }, [load]);

  async function change(person: Person, action: 'add' | 'remove') {
    setBusy(true);
    try {
      await api('/api/admin/role-assignments', {
        method: 'POST',
        body: JSON.stringify({ emails: [person.email], [action]: [roleId] }),
      });
      setPeople((current) =>
        action === 'add'
          ? [...(current ?? []).filter((p) => p.email !== person.email), person]
          : (current ?? []).filter((p) => p.email !== person.email)
      );
      onChanged();
      toast.success(action === 'add' ? `${person.name || person.email} added to ${roleName}` : `${person.name || person.email} removed`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (fromRoster) {
    return (
      <Notice title="This role comes from the roster">
        Everyone on the cohort roster holds it automatically (Cohort member), or once their class year has passed (Alumni). To
        change who has it, change the roster or class year.
      </Notice>
    );
  }
  if (error) return <Notice title="Members couldn’t load" tone="alert">{error}</Notice>;
  if (!people) return <p className="text-slate">Loading members…</p>;

  const editable = canAssign && !lockedReason;
  return (
    <div className="space-y-4">
      {editable ? (
        <PeoplePicker
          label={`Add a person to ${roleName}`}
          placeholder="Add someone: type a name or email"
          disabled={busy}
          exclude={people.map((p) => p.email)}
          onPick={(person) => change(person, 'add')}
        />
      ) : (
        <p className="text-sm text-amber">
          {lockedReason ?? 'Changing who holds roles needs the “Assign roles” permission.'}
        </p>
      )}
      {people.length === 0 ? (
        <p className="text-slate">Nobody holds this role yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label={`People with ${roleName}`}>
          {people.map((person) => (
            <li key={person.email} className="flex items-center gap-1 rounded-full border border-rule bg-panel py-1 pl-3 pr-1 text-sm">
              <span className="font-medium text-ink" title={person.email}>{person.name || person.email}</span>
              {editable && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Remove ${person.name || person.email}`}
                  onClick={() => change(person, 'remove')}
                  className="grid size-6 place-items-center rounded-full text-slate hover:bg-mist hover:text-ink disabled:opacity-50"
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
