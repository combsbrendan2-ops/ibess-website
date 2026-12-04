'use client';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api-client';
import { bestWindows, slotCounts, slotTimes, type Poll, type Responses } from '@/lib/polls';
import type { PollPerson } from '@/lib/polls-db';
import { Badge, Notice, Panel, buttonClass } from '../ui';
import AvailabilityGrid from './AvailabilityGrid';

const DURATIONS = [30, 60, 90, 120, 180];
const durationLabel = (d: number) => (d % 60 ? `${d} minutes` : d === 60 ? '1 hour' : `${d / 60} hours`);

/** Answer the poll (if assigned) and see how everyone's answers line up. */
export default function PollView({
  poll,
  people,
  responses: initialResponses,
  me,
  initialSelected,
  prefilled,
  hasSavedPattern,
}: {
  poll: Poll;
  people: PollPerson[];
  responses: Responses;
  /** My email when I'm assigned to this poll, otherwise null (a manager just looking). */
  me: string | null;
  initialSelected: string[];
  /** The starting answers came from my saved pattern, not from an earlier answer here. */
  prefilled: boolean;
  hasSavedPattern: boolean;
}) {
  const times = useMemo(() => slotTimes(poll), [poll]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set(initialSelected));
  const [responses, setResponses] = useState(initialResponses);
  const [remember, setRemember] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(prefilled);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [duration, setDuration] = useState(60);
  const [hover, setHover] = useState<string | null>(null);

  const nameOf = (email: string) => people.find((p) => p.email === email)?.name ?? email;
  const counts = useMemo(() => slotCounts(poll, responses), [poll, responses]);
  const answered = Object.keys(responses).length;
  const windows = useMemo(() => bestWindows(poll, responses, duration), [poll, responses, duration]);
  const pending = people.filter((p) => !(p.email in responses));

  const fmtDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: poll.timeZone });
  const fmtTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: poll.timeZone });

  async function save() {
    if (!me) return;
    setSaving(true);
    setError(null);
    try {
      const slots = [...selected];
      await api(`/api/polls/${poll.id}/response`, { method: 'PUT', body: JSON.stringify({ slots, remember }) });
      setResponses((r) => ({ ...r, [me]: slots }));
      setDirty(false);
      setSavedNote(remember ? 'Saved. We’ll pre-fill your next poll with these answers.' : 'Saved. Your saved answers were cleared.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const hoverFree = hover ? counts[hover] ?? [] : null;
  const hoverBusy = hover ? people.filter((p) => p.email in responses && !(counts[hover] ?? []).includes(p.email)) : [];

  return (
    <div className="space-y-8">
      {me && (
        <Panel className="space-y-4 px-6 py-5">
          <div>
            <h2 className="font-semibold text-ink">{me in responses ? 'Your answers' : 'When are you free?'}</h2>
            <p className="mt-1 text-sm text-slate">
              Click or drag to mark the 30-minute slots you can do. Times are in {poll.timeZone.replace(/_/g, ' ')}.
              A day’s heading selects the whole day.
            </p>
          </div>
          {prefilled && (
            <Notice title="Filled in from your last answers">
              Check each day and change anything that’s different this time, then save.
            </Notice>
          )}
          {poll.closed ? (
            <Notice title="This poll is closed" tone="amber">Answers can’t be changed any more.</Notice>
          ) : (
            <>
              <AvailabilityGrid
                dates={poll.dates}
                times={times}
                mode="edit"
                selected={selected}
                onChange={(next) => {
                  setSelected(next);
                  setDirty(true);
                  setSavedNote(null);
                }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className={buttonClass.primary} onClick={save} disabled={saving || !dirty}>
                  {saving ? 'Saving…' : me in responses ? 'Save changes' : 'Save my answers'}
                </button>
                <button type="button" className={buttonClass.quiet} onClick={() => { setSelected(new Set()); setDirty(true); }}>
                  Clear all
                </button>
                <label className="flex items-center gap-2 text-sm text-graphite">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  Remember my answers for next time{!remember && hasSavedPattern ? ' (this clears what’s saved)' : ''}
                </label>
              </div>
              {error && <p role="alert" className="text-sm text-alert">{error}</p>}
              {savedNote && <p role="status" className="text-sm text-ledger">{savedNote}</p>}
            </>
          )}
        </Panel>
      )}

      <Panel className="space-y-5 px-6 py-5">
        <div>
          <h2 className="font-semibold text-ink">Everyone’s availability</h2>
          <p className="mt-1 text-sm text-slate">
            {answered} of {people.length} {people.length === 1 ? 'person has' : 'people have'} answered. Darker means more people are free.
          </p>
        </div>

        {answered === 0 ? (
          <p className="text-slate">No answers yet.</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <AvailabilityGrid
              dates={poll.dates}
              times={times}
              mode="view"
              counts={counts}
              total={answered}
              onHover={setHover}
              highlightKey={hover}
            />
            <div className="space-y-5">
              <div className="min-h-24 rounded-lg border border-rule px-4 py-3 text-sm" aria-live="polite">
                {hover && hoverFree ? (
                  <>
                    <p className="font-semibold text-ink">
                      {hoverFree.length} of {answered} free
                    </p>
                    <p className="mt-1 text-graphite">{hoverFree.map(nameOf).join(', ') || 'Nobody'}</p>
                    {hoverBusy.length > 0 && <p className="mt-2 text-slate">Not free: {hoverBusy.map((p) => p.name).join(', ')}</p>}
                  </>
                ) : (
                  <p className="text-slate">Hover over a slot to see who’s free.</p>
                )}
              </div>

              <div>
                <label htmlFor="poll-duration" className="block text-sm font-semibold text-graphite">Best times for a meeting of</label>
                <select id="poll-duration" value={duration} onChange={(e) => setDuration(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-rule bg-panel px-3 py-2 text-graphite">
                  {DURATIONS.map((d) => <option key={d} value={d}>{durationLabel(d)}</option>)}
                </select>
                {windows.length === 0 ? (
                  <p className="mt-3 text-sm text-slate">No stretch that long has anyone free.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {windows.slice(0, 6).map((w) => (
                      <li key={`${w.start}-${w.free.join()}`} className="rounded-lg border border-rule px-3 py-2 text-sm">
                        <p className="font-semibold text-ink">
                          {fmtDay.format(w.start)} · {fmtTime.format(w.start)} – {fmtTime.format(w.end)}
                        </p>
                        <p className="text-slate">
                          {w.busy.length === 0 ? `All ${w.free.length} free` : `${w.free.length} of ${answered} free`}
                          {w.busy.length > 0 && ` · not free: ${w.busy.map(nameOf).join(', ')}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {pending.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-rule pt-4 text-sm">
            <span className="text-slate">Still to answer:</span>
            {pending.map((p) => <Badge key={p.email} size="sm" tone="amber">{p.name}</Badge>)}
          </div>
        )}
      </Panel>
    </div>
  );
}
