'use client';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api-client';
import type { SlotWindow } from '@/lib/availability';
import type { TeamMember } from '@/lib/teams';
import { Badge, Panel, buttonClass, inputClass, labelClass } from '../ui';

type Response = {
  windows: SlotWindow[];
  notConnected: string[];
  failed: string[];
  checked: string[];
  names: Record<string, string>;
};

const DURATIONS = [30, 45, 60, 90, 120, 180];
const durationLabel = (d: number) => (d < 60 || d % 60 ? `${d} minutes` : d === 60 ? '1 hour' : `${d / 60} hours`);
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 || h === 24 ? 'AM' : 'PM'}`;

function isoDate(offsetDays: number) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function FindTime({ teamId, members }: { teamId: string; members: TeamMember[] }) {
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const [fromDate, setFromDate] = useState(() => isoDate(1));
  const [toDate, setToDate] = useState(() => isoDate(7));
  const [duration, setDuration] = useState(60);
  const [startHour, setStartHour] = useState(9);
  const [endHour, setEndHour] = useState(22);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Response | null>(null);

  const fmtDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone });
  const fmtTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  const nameOf = (email: string) => result?.names[email] ?? members.find((m) => m.email === email)?.name ?? email;

  async function search(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      setResult(
        await api<Response>(`/api/teams/${teamId}/availability`, {
          method: 'POST',
          body: JSON.stringify({
            fromDate,
            toDate,
            durationMinutes: duration,
            startHour,
            endHour,
            timeZone,
            include: members.map((m) => m.email).filter((e) => !skipped.includes(e)),
          }),
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  const everyone = result?.windows.filter((w) => w.busy.length === 0) ?? [];
  const partial = result?.windows.filter((w) => w.busy.length > 0) ?? [];

  const windowRow = (w: SlotWindow) => {
    const latestStart = w.end - duration * 60_000;
    return (
      <li key={`${w.start}-${w.free.join()}`} className="rounded-lg border border-rule px-4 py-3">
        <p className="font-semibold text-ink">
          {fmtDay.format(w.start)} · {fmtTime.format(w.start)} – {fmtTime.format(w.end)}
        </p>
        <p className="mt-0.5 text-sm text-slate">
          {latestStart > w.start
            ? `A ${duration}-minute meeting can start any time from ${fmtTime.format(w.start)} to ${fmtTime.format(latestStart)}.`
            : `A ${duration}-minute meeting fits exactly.`}
          {w.busy.length > 0 && ` Busy: ${w.busy.map(nameOf).join(', ')}.`}
        </p>
      </li>
    );
  };

  return (
    <Panel className="space-y-5 px-6 py-5">
      <div>
        <h2 className="font-semibold text-ink">Find a time to meet</h2>
        <p className="mt-1 text-sm text-slate">
          Looks at the connected Google Calendars of the people you choose. Times are in {timeZone.replace('_', ' ')}.
        </p>
      </div>

      <form onSubmit={search} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="ft-from" className={labelClass}>From</label>
            <input id="ft-from" type="date" className={`${inputClass} mt-1`} value={fromDate} onChange={(e) => setFromDate(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="ft-to" className={labelClass}>To</label>
            <input id="ft-to" type="date" className={`${inputClass} mt-1`} value={toDate} onChange={(e) => setToDate(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="ft-duration" className={labelClass}>Length</label>
            <select id="ft-duration" className={`${inputClass} mt-1`} value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              {DURATIONS.map((d) => (
                <option key={d} value={d}>{durationLabel(d)}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ft-start" className={labelClass}>Earliest</label>
            <select id="ft-start" className={`${inputClass} mt-1`} value={startHour} onChange={(e) => setStartHour(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ft-end" className={labelClass}>Latest end</label>
            <select id="ft-end" className={`${inputClass} mt-1`} value={endHour} onChange={(e) => setEndHour(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
        </div>

        <fieldset>
          <legend className={labelClass}>Who needs to be there</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {members.map((m) => (
              <label key={m.email} className="flex items-center gap-2 text-sm text-graphite">
                <input
                  type="checkbox"
                  checked={!skipped.includes(m.email)}
                  onChange={(e) => setSkipped((s) => (e.target.checked ? s.filter((x) => x !== m.email) : [...s, m.email]))}
                />
                {m.name}
                {!m.connected && <Badge size="sm" tone="amber">No calendar</Badge>}
              </label>
            ))}
          </div>
        </fieldset>

        <button type="submit" className={buttonClass.primary} disabled={loading || members.length === 0}>
          {loading ? 'Checking calendars…' : 'Find times'}
        </button>
      </form>

      {error && <p role="alert" className="text-sm text-alert">{error}</p>}

      {result && (
        <div className="space-y-4 border-t border-rule pt-5">
          {result.checked.length === 0 ? (
            <p className="text-slate">
              Nobody you selected has connected a calendar yet, so there’s nothing to compare. Ask your team to use
              “Connect calendar” above.
            </p>
          ) : result.windows.length === 0 ? (
            <p className="text-slate">No time in that range works for anyone. Try more days, a shorter meeting or wider hours.</p>
          ) : (
            <>
              {everyone.length > 0 ? (
                <div>
                  <h3 className="font-semibold text-ink">Everyone is free</h3>
                  <ul className="mt-2 space-y-2">{everyone.map(windowRow)}</ul>
                </div>
              ) : (
                <p className="text-slate">No time works for everyone. Closest options:</p>
              )}
              {partial.length > 0 && (
                <div>
                  <h3 className="font-semibold text-ink">{everyone.length > 0 ? 'Almost everyone' : 'Most people'}</h3>
                  <ul className="mt-2 space-y-2">{partial.map(windowRow)}</ul>
                </div>
              )}
            </>
          )}
          {result.notConnected.length > 0 && (
            <p className="text-sm text-slate">
              Not included, no calendar connected: {result.notConnected.map(nameOf).join(', ')}.
            </p>
          )}
          {result.failed.length > 0 && (
            <p className="text-sm text-alert">
              Couldn’t read the calendar of {result.failed.map(nameOf).join(', ')}. They may need to reconnect.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}
