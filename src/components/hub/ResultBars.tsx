import type { Position } from '@/lib/types';

/** Vote totals for one position as labelled horizontal bars. */
export default function ResultBars({ position }: { position: Position }) {
  const candidates = position.candidates.filter((c) => c.status === 'approved');
  const total = position.totalVotes ?? candidates.reduce((sum, c) => sum + (c.votes ?? 0), 0);
  const top = Math.max(0, ...candidates.map((c) => c.votes ?? 0));

  if (candidates.length === 0) return <p className="text-slate">No candidates were on the ballot.</p>;

  return (
    <div>
      <ul className="space-y-3">
        {candidates.map((candidate) => {
          const votes = candidate.votes ?? 0;
          const share = total > 0 ? votes / total : 0;
          const leading = votes === top && top > 0;
          return (
            <li key={candidate.id}>
              <div className="flex items-baseline justify-between gap-4">
                <span className={`font-medium ${leading ? 'text-ink' : 'text-graphite'}`}>{candidate.applicant_name}</span>
                <span className="text-sm tabular-nums text-slate">
                  {votes} vote{votes === 1 ? '' : 's'} ({Math.round(share * 100)}%)
                </span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-mist" aria-hidden>
                <div
                  className={`h-full rounded-full ${leading ? 'bg-cobalt' : 'bg-slate/40'}`}
                  style={{ width: `${share * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-slate">
        {total} ballot{total === 1 ? '' : 's'} cast for this position.
      </p>
    </div>
  );
}
