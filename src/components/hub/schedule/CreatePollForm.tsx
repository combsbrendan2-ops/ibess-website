'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import { MAX_POLL_DAYS, MAX_POLL_TITLE, datesInRange } from '@/lib/polls';
import { Panel, buttonClass, inputClass, labelClass } from '../ui';

const WEEKDAYS = [
  { n: 1, label: 'Mon' }, { n: 2, label: 'Tue' }, { n: 3, label: 'Wed' }, { n: 4, label: 'Thu' },
  { n: 5, label: 'Fri' }, { n: 6, label: 'Sat' }, { n: 0, label: 'Sun' },
];
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 || h === 24 ? 'AM' : 'PM'}`;

function isoDate(offsetDays: number) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function CreatePollForm({ teams, defaultTeamId }: { teams: { id: string; name: string }[]; defaultTeamId?: string }) {
  const router = useRouter();
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [from, setFrom] = useState(() => isoDate(1));
  const [to, setTo] = useState(() => isoDate(7));
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [startHour, setStartHour] = useState(9);
  const [endHour, setEndHour] = useState(22);
  const [teamId, setTeamId] = useState(defaultTeamId ?? '');
  const [everyone, setEveryone] = useState(false);
  const [emails, setEmails] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dates = useMemo(() => datesInRange(from, to, weekdays), [from, to, weekdays]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>('/api/polls', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          dates,
          startHour,
          endHour,
          timeZone,
          teamId: teamId || null,
          everyone,
          emails: emails.split(/[\s,;]+/).filter(Boolean),
        }),
      });
      router.push(`/hub/schedule/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <Panel className="space-y-4 px-6 py-5">
        <h2 className="font-semibold text-ink">What are you scheduling?</h2>
        <div>
          <label htmlFor="poll-title" className={labelClass}>Title</label>
          <input id="poll-title" className={`${inputClass} mt-1`} value={title} maxLength={MAX_POLL_TITLE}
            placeholder="Stock pitch practice" onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="poll-description" className={labelClass}>Notes for people answering (optional)</label>
          <textarea id="poll-description" rows={2} className={`${inputClass} mt-1`} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
      </Panel>

      <Panel className="space-y-4 px-6 py-5">
        <h2 className="font-semibold text-ink">Which days and hours?</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="poll-from" className={labelClass}>From</label>
            <input id="poll-from" type="date" className={`${inputClass} mt-1`} value={from} onChange={(e) => setFrom(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="poll-to" className={labelClass}>To</label>
            <input id="poll-to" type="date" className={`${inputClass} mt-1`} value={to} onChange={(e) => setTo(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="poll-start" className={labelClass}>Earliest</label>
            <select id="poll-start" className={`${inputClass} mt-1`} value={startHour} onChange={(e) => setStartHour(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="poll-end" className={labelClass}>Latest</label>
            <select id="poll-end" className={`${inputClass} mt-1`} value={endHour} onChange={(e) => setEndHour(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
        </div>
        <fieldset>
          <legend className={labelClass}>Days of the week</legend>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
            {WEEKDAYS.map((d) => (
              <label key={d.n} className="flex items-center gap-1.5 text-sm text-graphite">
                <input type="checkbox" checked={weekdays.includes(d.n)}
                  onChange={(e) => setWeekdays((w) => (e.target.checked ? [...w, d.n] : w.filter((x) => x !== d.n)))} />
                {d.label}
              </label>
            ))}
          </div>
        </fieldset>
        <p className={`text-sm ${dates.length === 0 || dates.length > MAX_POLL_DAYS ? 'text-alert' : 'text-slate'}`}>
          {dates.length === 0
            ? 'No days match. Check the dates and weekdays.'
            : dates.length > MAX_POLL_DAYS
              ? `That’s ${dates.length} days; a poll can cover at most ${MAX_POLL_DAYS}.`
              : `${dates.length} ${dates.length === 1 ? 'day' : 'days'}, shown in ${timeZone.replace(/_/g, ' ')} time.`}
        </p>
      </Panel>

      <Panel className="space-y-4 px-6 py-5">
        <div>
          <h2 className="font-semibold text-ink">Who should answer?</h2>
          <p className="mt-1 text-sm text-slate">
            They’ll see the poll under Scheduling in their hub. You can add more people later and share the poll’s link.
          </p>
        </div>
        {teams.length > 0 && (
          <div>
            <label htmlFor="poll-team" className={labelClass}>A team</label>
            <select id="poll-team" className={`${inputClass} mt-1`} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">No team</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-graphite">
          <input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />
          Everyone in the cohort (not alumni)
        </label>
        <div>
          <label htmlFor="poll-emails" className={labelClass}>Other people (roster emails, one per line)</label>
          <textarea id="poll-emails" rows={3} className={`${inputClass} mt-1`} value={emails} onChange={(e) => setEmails(e.target.value)} />
        </div>
      </Panel>

      {error && <p role="alert" className="rounded-md border border-alert/30 bg-alert-soft px-4 py-3 text-sm text-alert">{error}</p>}
      <button type="submit" className={buttonClass.primary} disabled={saving || !title.trim() || dates.length === 0 || dates.length > MAX_POLL_DAYS || endHour <= startHour}>
        {saving ? 'Creating…' : 'Create poll'}
      </button>
    </form>
  );
}
