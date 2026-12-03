'use client';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import {
  CANDIDACY_STATUS_LABELS,
  ELECTION_STATUS_LABELS,
  type Election,
  type Position,
} from '@/lib/types';
import { Badge, Notice, Panel, buttonClass, inputClass, labelClass, statusTone } from './ui';
import ResultBars from './ResultBars';

export default function ElectionsBoard() {
  const [elections, setElections] = useState<Election[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ elections: Election[] }>('/api/elections');
      setElections(data.elections);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError) return <Notice title="Elections couldn’t load" tone="alert">{loadError}</Notice>;
  if (!elections) return <p className="text-slate">Loading elections…</p>;
  if (elections.length === 0) {
    return (
      <Notice title="No elections yet">
        When the board opens an election, you’ll be able to run for a position or vote here.
      </Notice>
    );
  }

  return (
    <div className="space-y-10">
      {elections.map((election) => (
        <section key={election.id} aria-labelledby={`election-${election.id}`}>
          <div className="flex flex-wrap items-center gap-3">
            <h2 id={`election-${election.id}`} className="font-wide text-2xl font-bold tracking-tight text-ink">
              {election.title}
            </h2>
            <Badge tone={statusTone[election.status]}>{ELECTION_STATUS_LABELS[election.status]}</Badge>
          </div>
          {election.description && <p className="mt-2 max-w-2xl leading-relaxed text-slate">{election.description}</p>}
          <p className="mt-2 text-sm text-slate">
            {election.status === 'applications_open' && 'Candidates can apply now. Voting opens once the board approves the ballot.'}
            {election.status === 'voting_open' && 'Choose one candidate per position. You can change your vote until voting closes.'}
            {election.status === 'closed' && 'Voting has closed. Final totals are below.'}
          </p>

          <div className="mt-5 space-y-4">
            {election.positions.map((position) => (
              <PositionCard key={position.id} election={election} position={position} onChange={load} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function PositionCard({
  election,
  position,
  onChange,
}: {
  election: Election;
  position: Position;
  onChange: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [statement, setStatement] = useState(position.myCandidacy?.statement ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const mine = position.myCandidacy;
  const activeCandidacy = mine && mine.status !== 'withdrawn' ? mine : null;

  async function vote(candidateId: string) {
    setBusy(true);
    try {
      await api(`/api/elections/${election.id}/vote`, {
        method: 'POST',
        body: JSON.stringify({ positionId: position.id, candidateId }),
      });
      toast.success(position.myVote ? 'Vote changed' : 'Vote cast');
      await onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitCandidacy(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      await api(`/api/elections/${election.id}/candidacy`, {
        method: 'POST',
        body: JSON.stringify({ positionId: position.id, statement }),
      });
      toast.success(activeCandidacy ? 'Statement updated' : 'Candidacy submitted');
      setRunning(false);
      await onChange();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    setBusy(true);
    try {
      await api(`/api/elections/${election.id}/candidacy?positionId=${position.id}`, { method: 'DELETE' });
      toast.success('Candidacy withdrawn');
      await onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel>
      <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-ink">{position.title}</h3>
          {position.description && <p className="mt-1 max-w-xl leading-relaxed text-slate">{position.description}</p>}
        </div>
        {activeCandidacy && (
          <Badge tone={statusTone[activeCandidacy.status]}>
            You’re running: {CANDIDACY_STATUS_LABELS[activeCandidacy.status].toLowerCase()}
          </Badge>
        )}
      </div>

      {/* Taking candidates */}
      {election.status === 'applications_open' && (
        <div className="border-t border-rule px-6 py-5">
          {running ? (
            <form onSubmit={submitCandidacy} className="space-y-3">
              <label htmlFor={`statement-${position.id}`} className={labelClass}>
                Your statement
              </label>
              <textarea
                id={`statement-${position.id}`}
                rows={5}
                value={statement}
                onChange={(e) => {
                  setStatement(e.target.value);
                  setFormError(null);
                }}
                placeholder="What you’d do in this role, and what you’ve done that shows you can."
                className={`${inputClass} leading-relaxed`}
              />
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p role="alert" className="text-sm text-alert">{formError}</p>
                <div className="flex gap-2">
                  <button type="button" className={buttonClass.quiet} onClick={() => setRunning(false)}>
                    Cancel
                  </button>
                  <button type="submit" disabled={busy} className={buttonClass.primary}>
                    {busy ? 'Saving…' : activeCandidacy ? 'Update statement' : 'Submit candidacy'}
                  </button>
                </div>
              </div>
            </form>
          ) : activeCandidacy ? (
            <div className="space-y-4">
              <p className="whitespace-pre-line leading-relaxed text-graphite">{activeCandidacy.statement}</p>
              <div className="flex flex-wrap gap-2">
                {activeCandidacy.status === 'pending' && (
                  <button type="button" className={buttonClass.secondary} onClick={() => setRunning(true)}>
                    Edit statement
                  </button>
                )}
                {activeCandidacy.status !== 'rejected' && (
                  <button type="button" disabled={busy} className={buttonClass.danger} onClick={withdraw}>
                    Withdraw
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-slate">
                {position.candidates.length === 0
                  ? 'No approved candidates yet.'
                  : `${position.candidates.length} approved candidate${position.candidates.length === 1 ? '' : 's'} so far.`}
              </p>
              <button type="button" className={buttonClass.primary} onClick={() => setRunning(true)}>
                Run for this position
              </button>
            </div>
          )}
        </div>
      )}

      {/* Ballot */}
      {election.status === 'voting_open' && (
        <fieldset className="border-t border-rule px-6 py-5" disabled={busy}>
          <legend className="sr-only">Vote for {position.title}</legend>
          {position.candidates.length === 0 ? (
            <p className="text-slate">No candidates are on the ballot for this position.</p>
          ) : (
            <ul className="space-y-2">
              {position.candidates.map((candidate) => {
                const chosen = position.myVote === candidate.id;
                return (
                  <li key={candidate.id}>
                    <label
                      className={`flex cursor-pointer gap-4 rounded-lg border px-4 py-4 transition-colors ${
                        chosen ? 'border-cobalt bg-cobalt-soft' : 'border-rule hover:border-graphite'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`vote-${position.id}`}
                        checked={chosen}
                        onChange={() => vote(candidate.id)}
                        className="mt-1 size-4 accent-cobalt"
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold text-ink">
                          {candidate.applicant_name}
                          {chosen && <span className="ml-2 text-sm font-medium text-cobalt">Your vote</span>}
                        </span>
                        <span className="mt-1 block whitespace-pre-line leading-relaxed text-graphite">
                          {candidate.statement}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
      )}

      {/* Results */}
      {election.status === 'closed' && (
        <div className="border-t border-rule px-6 py-5">
          <ResultBars position={position} />
        </div>
      )}
    </Panel>
  );
}
