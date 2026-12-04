'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import { MAX_TEAM_NAME, type TeamDetail } from '@/lib/teams';
import { Panel, buttonClass, inputClass } from '../ui';
import PeoplePicker from '../PeoplePicker';

/** Members, and for managers, adding people and team settings. */
export default function TeamWorkspace({ initial, canManage }: { initial: TeamDetail; canManage: boolean }) {
  const router = useRouter();
  const [detail, setDetail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
                </div>
                {canManage && (
                  <button type="button" className={buttonClass.quiet} disabled={busy}
                    onClick={() => window.confirm(`Remove ${m.name} from ${detail.team.name}?`) && run(`${base}/members`, 'DELETE', { emails: [m.email] })}>
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <div className="space-y-2 border-t border-rule px-6 py-4">
            <PeoplePicker
              label="Add a person to the team"
              placeholder="Add someone: type a name or email"
              disabled={busy}
              exclude={detail.members.map((m) => m.email)}
              onPick={(person) => run(`${base}/members`, 'POST', { emails: [person.email] })}
            />
            <p className="text-xs text-slate">Only people on the cohort roster can be added.</p>
          </div>
        )}
      </Panel>

      {canManage && (
        <>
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
