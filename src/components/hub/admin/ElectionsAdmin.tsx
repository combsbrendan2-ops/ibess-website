'use client';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import {
  CANDIDACY_STATUS_LABELS,
  ELECTION_STATUS_LABELS,
  type Candidate,
  type CandidacyStatus,
  type Election,
  type ElectionStatus,
} from '@/lib/types';
import { Badge, Notice, Panel, buttonClass, inputClass, labelClass, statusTone } from '../ui';
import ResultBars from '../ResultBars';

const PHASES: ElectionStatus[] = ['draft', 'applications_open', 'voting_open', 'closed'];

const NEXT_ACTION: Partial<Record<ElectionStatus, { to: ElectionStatus; label: string; confirm?: string }>> = {
  draft: { to: 'applications_open', label: 'Open for candidates' },
  applications_open: {
    to: 'voting_open',
    label: 'Open voting',
    confirm: 'Open voting? Candidates can no longer apply or edit statements, and members can start voting.',
  },
  voting_open: {
    to: 'closed',
    label: 'Close voting',
    confirm: 'Close voting? Ballots stop being accepted and every member can see the totals.',
  },
};

export default function ElectionsAdmin() {
  const [elections, setElections] = useState<Election[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ elections: Election[] }>('/api/admin/elections');
      setElections(data.elections);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError) return <Notice title="Elections couldn’t load" tone="alert">{loadError}</Notice>;
  if (!elections) return <p className="text-slate">Loading elections…</p>;

  return (
    <div className="space-y-8">
      {creating ? (
        <NewElectionForm
          onCancel={() => setCreating(false)}
          onCreated={(election) => {
            setElections((list) => [election, ...(list ?? [])]);
            setCreating(false);
          }}
        />
      ) : (
        <button type="button" className={buttonClass.primary} onClick={() => setCreating(true)}>
          New election
        </button>
      )}

      {elections.length === 0 && !creating && (
        <Notice title="No elections yet">
          Create one with the positions you’re filling. It stays a draft until you open it for candidates.
        </Notice>
      )}

      {elections.map((election) => (
        <ElectionPanel key={election.id} election={election} onChanged={load} />
      ))}
    </div>
  );
}

function NewElectionForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (e: Election) => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [positions, setPositions] = useState([
    { title: 'President', description: '' },
    { title: 'Vice President', description: '' },
    { title: 'Treasurer', description: '' },
    { title: 'Secretary', description: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updatePosition = (index: number, key: 'title' | 'description', value: string) =>
    setPositions((list) => list.map((p, i) => (i === index ? { ...p, [key]: value } : p)));

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { election } = await api<{ election: Election }>('/api/admin/elections', {
        method: 'POST',
        body: JSON.stringify({ title, description, positions }),
      });
      toast.success('Election created as a draft');
      onCreated(election);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <Panel className="divide-y divide-rule">
        <div className="space-y-5 px-6 py-6">
          <h2 className="text-lg font-semibold text-ink">New election</h2>
          <div>
            <label htmlFor="election-title" className={labelClass}>Title</label>
            <input
              id="election-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Fall board election"
              className={`${inputClass} mt-1.5`}
            />
          </div>
          <div>
            <label htmlFor="election-description" className={labelClass}>
              Note for members <span className="font-normal text-slate">(optional)</span>
            </label>
            <textarea
              id="election-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Terms start in January. Candidates must be members in good standing."
              className={`${inputClass} mt-1.5`}
            />
          </div>
        </div>

        <fieldset className="space-y-3 px-6 py-6">
          <legend className="text-sm font-semibold text-graphite">Positions</legend>
          {positions.map((position, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto] sm:items-start">
              <label className="sr-only" htmlFor={`position-title-${index}`}>Position {index + 1} title</label>
              <input
                id={`position-title-${index}`}
                value={position.title}
                onChange={(e) => updatePosition(index, 'title', e.target.value)}
                placeholder="Position title"
                className={inputClass}
              />
              <label className="sr-only" htmlFor={`position-desc-${index}`}>Position {index + 1} description</label>
              <input
                id={`position-desc-${index}`}
                value={position.description}
                onChange={(e) => updatePosition(index, 'description', e.target.value)}
                placeholder="What this role does (optional)"
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => setPositions((list) => list.filter((_, i) => i !== index))}
                disabled={positions.length === 1}
                className={buttonClass.quiet}
                aria-label={`Remove ${position.title || `position ${index + 1}`}`}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className={buttonClass.secondary}
            onClick={() => setPositions((list) => [...list, { title: '', description: '' }])}
          >
            Add position
          </button>
        </fieldset>

        <div className="flex flex-col-reverse gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p role="alert" className="text-sm text-alert">{error}</p>
          <div className="flex gap-2">
            <button type="button" className={buttonClass.quiet} onClick={onCancel}>Cancel</button>
            <button type="submit" disabled={saving} className={buttonClass.primary}>
              {saving ? 'Creating…' : 'Create draft'}
            </button>
          </div>
        </div>
      </Panel>
    </form>
  );
}

function PhaseTrack({ status }: { status: ElectionStatus }) {
  const current = PHASES.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" aria-label="Election phase">
      {PHASES.map((phase, i) => (
        <li key={phase} className="flex items-center gap-2" aria-current={i === current ? 'step' : undefined}>
          <span
            className={
              i === current ? 'font-semibold text-ink' : i < current ? 'text-slate line-through decoration-rule' : 'text-slate/70'
            }
          >
            {ELECTION_STATUS_LABELS[phase]}
          </span>
          {i < PHASES.length - 1 && <span aria-hidden className="h-px w-5 bg-rule" />}
        </li>
      ))}
    </ol>
  );
}

function ElectionPanel({ election, onChanged }: { election: Election; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const next = NEXT_ACTION[election.status];
  const pending = election.positions.flatMap((p) => p.candidates).filter((c) => c.status === 'pending').length;

  async function moveTo(status: ElectionStatus, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      await api(`/api/admin/elections/${election.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast.success(`${election.title}: ${ELECTION_STATUS_LABELS[status].toLowerCase()}`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const isDraft = election.status === 'draft';
  const [confirming, setConfirming] = useState(false);
  const [typedTitle, setTypedTitle] = useState('');
  const candidateCount = election.positions.reduce((n, p) => n + p.candidates.length, 0);

  async function remove() {
    if (isDraft && !window.confirm(`Delete the draft “${election.title}”? This can’t be undone.`)) return;
    setBusy(true);
    try {
      await api(`/api/admin/elections/${election.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirmTitle: typedTitle }),
      });
      toast.success(`${election.title} deleted`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  const previous = PHASES[PHASES.indexOf(election.status) - 1];

  return (
    <Panel>
      <div className="space-y-4 border-b border-rule px-6 py-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-wide text-xl font-bold tracking-tight text-ink">{election.title}</h2>
              <Badge tone={statusTone[election.status]}>{ELECTION_STATUS_LABELS[election.status]}</Badge>
            </div>
            {election.description && <p className="mt-1 max-w-2xl text-slate">{election.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => (isDraft ? remove() : setConfirming((c) => !c))}
              aria-expanded={isDraft ? undefined : confirming}
              className={buttonClass.danger}
            >
              {isDraft ? 'Delete draft' : 'Delete election'}
            </button>
            {previous && (
              <button
                type="button"
                disabled={busy}
                onClick={() => moveTo(previous, `Move back to “${ELECTION_STATUS_LABELS[previous]}”?`)}
                className={buttonClass.quiet}
              >
                Move back
              </button>
            )}
            {next && (
              <button type="button" disabled={busy} onClick={() => moveTo(next.to, next.confirm)} className={buttonClass.primary}>
                {next.label}
              </button>
            )}
          </div>
        </div>
        <PhaseTrack status={election.status} />
        {confirming && !isDraft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              remove();
            }}
            className="space-y-3 rounded-lg border border-alert/30 bg-alert-soft/40 p-4"
          >
            <p className="text-sm text-graphite">
              This permanently deletes the election, its {election.positions.length} position
              {election.positions.length === 1 ? '' : 's'}, {candidateCount} candidac
              {candidateCount === 1 ? 'y' : 'ies'} and every ballot cast. Members won’t see it anymore.
            </p>
            <div>
              <label htmlFor={`confirm-${election.id}`} className={labelClass}>
                Type <span className="font-semibold">{election.title}</span> to confirm
              </label>
              <input
                id={`confirm-${election.id}`}
                value={typedTitle}
                onChange={(e) => setTypedTitle(e.target.value)}
                autoComplete="off"
                className={`${inputClass} mt-1.5 sm:max-w-sm`}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy || typedTitle.trim() !== election.title.trim()}
                className={buttonClass.danger}
              >
                {busy ? 'Deleting…' : 'Delete election'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  setTypedTitle('');
                }}
                className={buttonClass.quiet}
              >
                Keep it
              </button>
            </div>
          </form>
        )}
        {pending > 0 && (
          <p className="text-sm text-amber">
            {pending} candidac{pending === 1 ? 'y is' : 'ies are'} waiting for approval. Only approved candidates appear on the ballot.
          </p>
        )}
      </div>

      <div className="divide-y divide-rule">
        {election.positions.map((position) => (
          <div key={position.id} className="px-6 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold text-ink">{position.title}</h3>
              {typeof position.totalVotes === 'number' && (
                <span className="text-sm text-slate">
                  {position.totalVotes} vote{position.totalVotes === 1 ? '' : 's'} so far
                </span>
              )}
            </div>

            {position.candidates.length === 0 ? (
              <p className="mt-2 text-sm text-slate">No one has applied for this position yet.</p>
            ) : election.status === 'closed' ? (
              <div className="mt-4">
                <ResultBars position={position} />
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {position.candidates.map((candidate) => (
                  <CandidateRow key={candidate.id} candidate={candidate} onChanged={onChanged} />
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}

function CandidateRow({ candidate, onChanged }: { candidate: Candidate; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<CandidacyStatus | null>(null);

  async function decide(status: CandidacyStatus) {
    if (status === 'rejected' && (candidate.votes ?? 0) > 0) {
      if (!window.confirm(`Remove ${candidate.applicant_name} from the ballot? Their ${candidate.votes} vote(s) will be discarded.`)) return;
    }
    setBusy(status);
    try {
      await api(`/api/admin/candidacies/${candidate.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast.success(`${candidate.applicant_name}: ${CANDIDACY_STATUS_LABELS[status].toLowerCase()}`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="rounded-lg border border-rule">
      <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="min-w-0 text-left"
        >
          <span className="block font-medium text-ink">{candidate.applicant_name}</span>
          <span className="block text-sm text-slate">
            {candidate.applicant_email}
            {typeof candidate.votes === 'number' && candidate.status === 'approved' && `, ${candidate.votes} vote${candidate.votes === 1 ? '' : 's'}`}
          </span>
          <span className="mt-0.5 block text-sm text-cobalt">{open ? 'Hide statement' : 'Read statement'}</span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone[candidate.status]}>{CANDIDACY_STATUS_LABELS[candidate.status]}</Badge>
          {candidate.status !== 'withdrawn' && (
            <>
              {candidate.status !== 'approved' && (
                <button type="button" disabled={busy !== null} onClick={() => decide('approved')} className={buttonClass.secondary}>
                  {busy === 'approved' ? 'Saving…' : 'Approve'}
                </button>
              )}
              {candidate.status !== 'rejected' && (
                <button type="button" disabled={busy !== null} onClick={() => decide('rejected')} className={buttonClass.quiet}>
                  {busy === 'rejected' ? 'Saving…' : 'Reject'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {open && (
        <p className="whitespace-pre-line border-t border-rule px-4 py-3 leading-relaxed text-graphite">{candidate.statement}</p>
      )}
    </li>
  );
}
