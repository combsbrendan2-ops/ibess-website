'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import { Panel, buttonClass, inputClass, labelClass } from '../ui';

/** Share, close, assign more people to, or delete a poll. */
export default function PollAdminBar({
  pollId,
  closed,
  teams,
}: {
  pollId: string;
  closed: boolean;
  teams: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [teamId, setTeamId] = useState('');
  const [emails, setEmails] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function patch(body: unknown, done: string) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await api(`/api/polls/${pollId}`, { method: 'PATCH', body: JSON.stringify(body) });
      setNote(done);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm('Delete this poll and everyone’s answers to it?')) return;
    setBusy(true);
    try {
      await api(`/api/polls/${pollId}`, { method: 'DELETE' });
      router.push('/hub/schedule');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4 px-6 py-5">
      <h2 className="font-semibold text-ink">Manage this poll</h2>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={buttonClass.secondary}
          onClick={async () => {
            await navigator.clipboard.writeText(window.location.href).catch(() => undefined);
            setNote('Link copied. Only people assigned to the poll can open it.');
          }}>
          Copy link
        </button>
        <button type="button" className={buttonClass.secondary} disabled={busy}
          onClick={() => patch({ closed: !closed }, closed ? 'Poll reopened.' : 'Poll closed. Answers are locked.')}>
          {closed ? 'Reopen poll' : 'Close poll'}
        </button>
        <button type="button" className={buttonClass.danger} disabled={busy} onClick={remove}>Delete poll</button>
      </div>
      <form
        className="space-y-3 border-t border-rule pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          patch(
            { teamId: teamId || null, emails: emails.split(/[\s,;]+/).filter(Boolean) },
            'People added. The poll now shows in their hub.'
          );
          setEmails('');
        }}
      >
        <p className={labelClass}>Assign more people</p>
        {teams.length > 0 && (
          <select aria-label="Add a team" className={inputClass} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="">No team</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <textarea aria-label="Roster emails to add" rows={2} className={inputClass} placeholder="Roster emails, one per line" value={emails} onChange={(e) => setEmails(e.target.value)} />
        <button type="submit" className={buttonClass.secondary} disabled={busy || (!teamId && !emails.trim())}>Add people</button>
      </form>
      {error && <p role="alert" className="text-sm text-alert">{error}</p>}
      {note && <p role="status" className="text-sm text-ledger">{note}</p>}
    </Panel>
  );
}
