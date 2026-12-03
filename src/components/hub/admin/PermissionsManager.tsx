'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import { ASSIGNABLE_ROLES as ASSIGNABLE, PERMISSIONS, ROLE_INFO, USER_ROLES, type Permission } from '@/lib/roles';
import type { HubUser } from '@/lib/types';
import type { UserRole } from '@/types/next-auth';
import { Notice, Panel, formatDate, inputClass } from '../ui';

export default function PermissionsManager({ currentEmail }: { currentEmail: string }) {
  const [users, setUsers] = useState<HubUser[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ users: HubUser[] }>('/api/admin/users');
      setUsers(data.users);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users ?? []).filter((u) => !q || u.email.includes(q) || u.name.toLowerCase().includes(q));
  }, [users, query]);

  async function toggle(user: HubUser, role: UserRole) {
    const next = user.roles.includes(role) ? user.roles.filter((r) => r !== role) : [...user.roles, role];
    if (user.email === currentEmail && role === 'ADMIN' && !next.includes('ADMIN')) {
      if (!window.confirm('Remove your own admin access? You will lose access to this page.')) return;
    }
    setSavingId(user.id);
    try {
      const { user: updated } = await api<{ user: HubUser }>(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ roles: next }),
      });
      setUsers((list) => list?.map((u) => (u.id === updated.id ? updated : u)) ?? null);
      const added = updated.roles.includes(role);
      toast.success(`${ROLE_INFO[role].label} ${added ? 'given to' : 'removed from'} ${updated.name || updated.email}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <RoleMatrix />

      {loadError ? (
        <Notice title="People couldn’t load" tone="alert">{loadError}</Notice>
      ) : !users ? (
        <p className="text-slate">Loading people…</p>
      ) : (
        <section aria-labelledby="people-heading" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="people-heading" className="text-lg font-semibold text-ink">People</h2>
              <p className="text-sm text-slate">{users.length} signed in so far</p>
            </div>
            <label className="sm:w-72">
              <span className="sr-only">Search people</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or email"
                className={inputClass}
              />
            </label>
          </div>

          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-b border-rule text-sm text-slate">
                  <th scope="col" className="px-5 py-3 font-medium">Person</th>
                  <th scope="col" className="px-3 py-3 text-center font-medium">On roster</th>
                  {ASSIGNABLE.map((role) => (
                    <th key={role} scope="col" className="px-3 py-3 text-center font-medium">
                      {ROLE_INFO[role].label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {visible.map((user) => (
                  <tr key={user.id} className={savingId === user.id ? 'opacity-60' : ''}>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-ink">
                        {user.name || user.email}
                        {user.email === currentEmail && <span className="ml-2 text-sm font-normal text-slate">(you)</span>}
                      </p>
                      <p className="text-sm text-slate">
                        {user.email}, joined {formatDate(user.created_at)}
                      </p>
                    </td>
                    <td className="px-3 py-3.5 text-center">
                      <Check on={user.onRoster} />
                    </td>
                    {ASSIGNABLE.map((role) => (
                      <td key={role} className="px-3 py-3.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${ROLE_INFO[role].label} for ${user.name || user.email}`}
                          checked={user.roles.includes(role)}
                          disabled={savingId !== null}
                          onChange={() => toggle(user, role)}
                          className="size-4 cursor-pointer accent-ink disabled:cursor-wait"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={ASSIGNABLE.length + 2} className="px-5 py-8 text-slate">
                      No one matches that search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Panel>
          <p className="text-sm text-slate">
            Cohort membership comes from the roster, so it can’t be changed here. Executive board members and
            admins can sign in even if they’re not on the roster. New accounts listed in{' '}
            <code className="rounded bg-mist px-1">ADMIN_EMAILS</code> start as admins.
          </p>
        </section>
      )}
    </div>
  );
}

/** What each role can do, read straight from the permission table the server enforces. */
function RoleMatrix() {
  const permissions = Object.entries(PERMISSIONS) as [Permission, (typeof PERMISSIONS)[Permission]][];
  return (
    <section aria-labelledby="matrix-heading" className="space-y-4">
      <h2 id="matrix-heading" className="text-lg font-semibold text-ink">What each role can do</h2>
      <Panel className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead>
            <tr className="border-b border-rule text-sm text-slate">
              <th scope="col" className="px-5 py-3 font-medium">Permission</th>
              {USER_ROLES.map((role) => (
                <th key={role} scope="col" className="px-3 py-3 text-center font-medium">
                  {ROLE_INFO[role].label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {permissions.map(([key, permission]) => (
              <tr key={key}>
                <th scope="row" className="px-5 py-3.5 text-left font-normal">
                  <p className="font-medium text-ink">{permission.label}</p>
                  <p className="text-sm text-slate">{permission.description}</p>
                </th>
                {USER_ROLES.map((role) => (
                  <td key={role} className="px-3 py-3.5 text-center">
                    <Check on={permission.roles.includes(role)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </section>
  );
}

function Check({ on }: { on: boolean }) {
  return on ? (
    <span className="inline-grid size-6 place-items-center rounded-full bg-ledger-soft text-ledger" aria-label="Allowed">
      <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
        <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  ) : (
    <span className="text-rule" aria-label="Not allowed">–</span>
  );
}
