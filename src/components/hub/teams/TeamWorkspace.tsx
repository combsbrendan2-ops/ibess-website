'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import { ALL_PERMISSIONS, PERMISSIONS, type Permission } from '@/lib/roles';
import { MAX_POSITION_NAME, MAX_TEAM_NAME, type TeamDetail } from '@/lib/teams';
import { Badge, Panel, buttonClass, inputClass, labelClass } from '../ui';
import { togglePermission } from '../admin/RolesManager';
import FindTime from './FindTime';

/** Everything a team page does: find a time, then (for managers) members, positions and settings. */
export default function TeamWorkspace({
  initial,
  canManage,
  myPermissions,
}: {
  initial: TeamDetail;
  canManage: boolean;
  myPermissions: Permission[];
}) {
  const router = useRouter();
  const [detail, setDetail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [emails, setEmails] = useState('');
  const [positionName, setPositionName] = useState('');
  const [positionPerms, setPositionPerms] = useState<Permission[]>(['hub.access']);
  const [teamName, setTeamName] = useState(initial.team.name);

  /** Run a change, then show the team as the server now has it. */
  async function run(url: string, method: string, body?: unknown, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ detail: TeamDetail }>(url, { method, body: body ? JSON.stringify(body) : undefined });
      setDetail(data.detail);
      after?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const base = `/api/teams/${detail.team.id}`;
  const grantable = ALL_PERMISSIONS.filter((p) => p !== 'hub.access' && myPermissions.includes(p));

  async function deleteTeam() {
    if (!window.confirm(`Delete ${detail.team.name}? Its members lose the team’s roles and any tabs shown only to them.`)) return;
    setBusy(true);
    try {
      await api(base, { method: 'DELETE' });
      router.push('/hub/teams');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <FindTime teamId={detail.team.id} members={detail.members} />

      {error && <p role="alert" className="rounded-md border border-alert/30 bg-alert-soft px-4 py-3 text-sm text-alert">{error}</p>}

      <Panel>
        <div className="border-b border-rule px-6 py-4">
          <h2 className="font-semibold text-ink">Members ({detail.members.length})</h2>
        </div>
        {detail.members.length === 0 ? (
          <p className="px-6 py-5 text-slate">Nobody is on this team yet.</p>
        ) : (
          <ul className="divide-y divide-rule">
            {detail.members.map((m) => (
              <li key={m.email} className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{m.name}</p>
                  <p className="truncate text-sm text-slate">{m.email}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {m.connected ? <Badge size="sm" tone="ledger">Calendar connected</Badge> : <Badge size="sm" tone="amber">No calendar</Badge>}
                    {detail.positions.filter((p) => m.positionIds.includes(p.id)).map((p) => (
                      <Badge key={p.id} size="sm" tone="cobalt">{p.name}</Badge>
                    ))}
                  </div>
                </div>
                {canManage && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {detail.positions.map((p) => (
                      <label key={p.id} className="flex items-center gap-1.5 text-sm text-graphite">
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={m.positionIds.includes(p.id)}
                          onChange={(e) =>
                            run(`${base}/members`, 'POST', { emails: [m.email], [e.target.checked ? 'add' : 'remove']: [p.id] })
                          }
                        />
                        {p.name}
                      </label>
                    ))}
                    <button type="button" className={buttonClass.quiet} disabled={busy}
                      onClick={() => window.confirm(`Remove ${m.name} from ${detail.team.name}?`) && run(`${base}/members`, 'DELETE', { emails: [m.email] })}>
                      Remove
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <form
            className="space-y-2 border-t border-rule px-6 py-4"
            onSubmit={(e) => {
              e.preventDefault();
              const list = emails.split(/[\s,;]+/).filter(Boolean);
              if (list.length) run(`${base}/members`, 'POST', { emails: list }, () => setEmails(''));
            }}
          >
            <label htmlFor="add-members" className={labelClass}>Add people (their roster emails, one per line)</label>
            <textarea id="add-members" rows={3} className={inputClass} value={emails} onChange={(e) => setEmails(e.target.value)} />
            <button type="submit" className={buttonClass.secondary} disabled={busy || !emails.trim()}>Add to team</button>
          </form>
        )}
      </Panel>

      {canManage && (
        <>
          <Panel>
            <div className="border-b border-rule px-6 py-4">
              <h2 className="font-semibold text-ink">Positions</h2>
              <p className="mt-1 text-sm text-slate">
                Positions are roles only this team can give out, like Lead or Analyst. Give a position permissions here,
                and show hub tabs to a position or to the whole team from the Hub tabs page.
              </p>
            </div>
            {detail.positions.length > 0 && (
              <ul className="divide-y divide-rule">
                {detail.positions.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-4 px-6 py-4">
                    <div>
                      <p className="font-medium text-ink">{p.name}</p>
                      <p className="text-sm text-slate">
                        {p.permissions.filter((x) => x !== 'hub.access').map((x) => PERMISSIONS[x as Permission]?.label ?? x).join(', ') || 'No extra permissions'}
                      </p>
                    </div>
                    <button type="button" className={buttonClass.danger} disabled={busy}
                      onClick={() => window.confirm(`Delete the ${p.name} position? Everyone holding it loses it.`) && run(`${base}/positions/${p.id}`, 'DELETE')}>
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="space-y-3 border-t border-rule px-6 py-4"
              onSubmit={(e) => {
                e.preventDefault();
                run(`${base}/positions`, 'POST', { name: positionName, permissions: positionPerms }, () => {
                  setPositionName('');
                  setPositionPerms(['hub.access']);
                });
              }}
            >
              <label htmlFor="position-name" className={labelClass}>New position</label>
              <input id="position-name" className={inputClass} value={positionName} maxLength={MAX_POSITION_NAME}
                onChange={(e) => setPositionName(e.target.value)} />
              {grantable.length > 0 && (
                <fieldset>
                  <legend className="text-sm text-slate">Permissions (only ones you hold yourself)</legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {grantable.map((p) => (
                      <label key={p} className="flex items-center gap-2 text-sm text-graphite">
                        <input type="checkbox" checked={positionPerms.includes(p)} onChange={() => setPositionPerms((cur) => togglePermission(cur, p))} />
                        {PERMISSIONS[p].label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <button type="submit" className={buttonClass.secondary} disabled={busy || !positionName.trim()}>Create position</button>
            </form>
          </Panel>

          <Panel className="space-y-3 px-6 py-5">
            <h2 className="font-semibold text-ink">Team settings</h2>
            <form
              className="flex flex-col gap-3 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                run(base, 'PATCH', { name: teamName });
              }}
            >
              <label htmlFor="rename-team" className="sr-only">Team name</label>
              <input id="rename-team" className={inputClass} value={teamName} maxLength={MAX_TEAM_NAME} onChange={(e) => setTeamName(e.target.value)} />
              <button type="submit" className={buttonClass.secondary} disabled={busy || !teamName.trim() || teamName.trim() === detail.team.name}>Rename</button>
            </form>
            <button type="button" className={buttonClass.danger} disabled={busy} onClick={deleteTeam}>Delete team</button>
          </Panel>
        </>
      )}
    </div>
  );
}
