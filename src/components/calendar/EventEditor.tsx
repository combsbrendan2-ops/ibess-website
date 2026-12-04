'use client';
import { useEffect, useMemo, useState } from 'react';
import { ClockIcon, MapPinIcon, ArrowPathIcon, Bars3BottomLeftIcon, XMarkIcon } from '@heroicons/react/20/solid';
import {
  WEEKDAY_CODES,
  WEEKDAY_NAMES,
  describeRRule,
  formatRRule,
  parseRRule,
  repeatPresets,
  untilToDate,
  untilValue,
  weekOfMonth,
  type Freq,
} from '@/lib/calendar/recurrence';
import { addDays, civilToDayNumber, localCivil, weekdayOf, zonedToInstant } from '@/lib/calendar/time';
import { EVENT_COLORS, MAX_DESCRIPTION, MAX_LOCATION, MAX_TITLE, type CalendarEventInput } from '@/lib/calendar/types';
import { buttonClass, inputClass, labelClass } from '@/components/hub/ui';
import { Dialog, IconButton } from './overlays';

/** inputClass without full width, for inputs that sit inline */
const inlineInput = inputClass.replace('w-full ', '');

type Form = {
  title: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  description: string;
  color: string | null;
  rrule: string | null;
};

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function toForm(input: CalendarEventInput): Form {
  if (input.allDay) {
    return {
      title: input.title,
      allDay: true,
      startDate: input.start,
      endDate: addDays(input.end, -1),
      startTime: '09:00',
      endTime: '10:00',
      location: input.location,
      description: input.description,
      color: input.color,
      rrule: input.rrule,
    };
  }
  const s = new Date(input.start);
  const e = new Date(input.end);
  return {
    title: input.title,
    allDay: false,
    startDate: localCivil(s),
    startTime: hhmm(s),
    endDate: localCivil(e),
    endTime: hhmm(e),
    location: input.location,
    description: input.description,
    color: input.color,
    rrule: input.rrule,
  };
}

const at = (date: string, time: string) => new Date(`${date}T${time || '00:00'}`);

/** Turn the form back into an input, or explain what's wrong. */
function fromForm(form: Form, timezone: string): { input?: CalendarEventInput; error?: string } {
  const base = {
    title: form.title.trim(),
    description: form.description,
    location: form.location,
    color: form.color,
    timezone,
    rrule: form.rrule,
    allDay: form.allDay,
  };
  if (!form.startDate || !form.endDate) return { error: 'Pick a start and end date.' };
  if (form.allDay) {
    if (civilToDayNumber(form.endDate) < civilToDayNumber(form.startDate)) {
      return { error: 'The end date is before the start date.' };
    }
    return { input: { ...base, start: form.startDate, end: addDays(form.endDate, 1) } };
  }
  const start = at(form.startDate, form.startTime);
  const end = at(form.endDate, form.endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return { error: 'Pick a start and end time.' };
  if (end < start) return { error: 'The end time is before the start time.' };
  return { input: { ...base, start: start.toISOString(), end: end.toISOString() } };
}

export default function EventEditor({
  heading,
  initial,
  saving,
  onSave,
  onCancel,
  onDelete,
}: {
  heading: string;
  initial: CalendarEventInput;
  saving: boolean;
  onSave: (input: CalendarEventInput) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => {
    setError(null);
    setForm((f) => ({ ...f, ...patch }));
  };

  // Moving the start keeps the event's length, like Google Calendar
  function changeStart(date: string, time: string) {
    setError(null);
    setForm((f) => {
      if (f.allDay) {
        const span = civilToDayNumber(f.endDate) - civilToDayNumber(f.startDate);
        return { ...f, startDate: date, endDate: date ? addDays(date, Math.max(0, span)) : f.endDate };
      }
      const before = at(f.startDate, f.startTime).getTime();
      const length = at(f.endDate, f.endTime).getTime() - before;
      const after = at(date, time);
      if (Number.isNaN(after.getTime()) || Number.isNaN(length)) return { ...f, startDate: date, startTime: time };
      const end = new Date(after.getTime() + Math.max(0, length));
      return { ...f, startDate: date, startTime: time, endDate: localCivil(end), endTime: hhmm(end) };
    });
  }

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const result = fromForm(form, initial.timezone);
    if (result.error) return setError(result.error);
    onSave(result.input!);
  }

  // Ctrl/Cmd+Enter saves from anywhere in the form
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        submit();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <Dialog onClose={onCancel} label={heading} width="max-w-2xl">
      <form onSubmit={submit} noValidate>
        <div className="flex items-center justify-between gap-3 border-b border-rule px-5 py-3 sm:px-6">
          <h2 className="text-lg font-semibold text-ink">{heading}</h2>
          <IconButton label="Close" shortcut="Escape" onClick={onCancel}>
            <XMarkIcon className="size-5" aria-hidden />
          </IconButton>
        </div>

        <div className="space-y-5 px-5 py-5 sm:px-6">
          <div>
            <label htmlFor="ev-title" className="sr-only">Title</label>
            <input
              id="ev-title"
              data-autofocus
              value={form.title}
              maxLength={MAX_TITLE}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="Add title"
              className="w-full border-0 border-b-2 border-rule bg-transparent px-0 pb-2 text-2xl font-semibold text-ink placeholder:font-normal placeholder:text-slate/60 focus:border-cobalt focus:outline-none"
            />
          </div>

          <div className="flex gap-3">
            <ClockIcon aria-hidden className="mt-2.5 size-5 shrink-0 text-slate" />
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-end gap-x-2 gap-y-3">
                <div className="flex gap-2">
                  <div>
                    <label htmlFor="ev-start-date" className="block text-xs font-semibold text-slate">Starts</label>
                    <input
                      id="ev-start-date"
                      type="date"
                      value={form.startDate}
                      onChange={(e) => changeStart(e.target.value, form.startTime)}
                      className={`${inlineInput} mt-1 w-36 py-2`}
                    />
                  </div>
                  {!form.allDay && (
                    <div className="self-end">
                      <label htmlFor="ev-start-time" className="sr-only">Start time</label>
                      <input
                        id="ev-start-time"
                        type="time"
                        step={900}
                        value={form.startTime}
                        onChange={(e) => changeStart(form.startDate, e.target.value)}
                        className={`${inlineInput} w-32 py-2`}
                      />
                    </div>
                  )}
                </div>
                <span aria-hidden className="hidden pb-2.5 text-slate md:block">to</span>
                <div className="flex gap-2">
                  <div>
                    <label htmlFor="ev-end-date" className="block text-xs font-semibold text-slate">Ends</label>
                    <input
                      id="ev-end-date"
                      type="date"
                      value={form.endDate}
                      min={form.startDate}
                      onChange={(e) => set({ endDate: e.target.value })}
                      className={`${inlineInput} mt-1 w-36 py-2`}
                    />
                  </div>
                  {!form.allDay && (
                    <div className="self-end">
                      <label htmlFor="ev-end-time" className="sr-only">End time</label>
                      <input
                        id="ev-end-time"
                        type="time"
                        step={900}
                        value={form.endTime}
                        onChange={(e) => set({ endTime: e.target.value })}
                        className={`${inlineInput} w-32 py-2`}
                      />
                    </div>
                  )}
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-graphite">
                <input
                  type="checkbox"
                  checked={form.allDay}
                  onChange={(e) => set({ allDay: e.target.checked })}
                  className="size-4 accent-ink"
                />
                All day
              </label>
            </div>
          </div>

          <div className="flex gap-3">
            <ArrowPathIcon aria-hidden className="mt-2.5 size-5 shrink-0 text-slate" />
            <RepeatField
              start={form.startDate}
              allDay={form.allDay}
              timezone={initial.timezone}
              value={form.rrule}
              onChange={(rrule) => set({ rrule })}
            />
          </div>

          <div className="flex gap-3">
            <MapPinIcon aria-hidden className="mt-2.5 size-5 shrink-0 text-slate" />
            <div className="min-w-0 flex-1">
              <label htmlFor="ev-location" className="sr-only">Location</label>
              <input
                id="ev-location"
                value={form.location}
                maxLength={MAX_LOCATION}
                onChange={(e) => set({ location: e.target.value })}
                placeholder="Add location"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex gap-3">
            <Bars3BottomLeftIcon aria-hidden className="mt-2.5 size-5 shrink-0 text-slate" />
            <div className="min-w-0 flex-1">
              <label htmlFor="ev-description" className="sr-only">Description</label>
              <textarea
                id="ev-description"
                value={form.description}
                maxLength={MAX_DESCRIPTION}
                onChange={(e) => set({ description: e.target.value })}
                placeholder="Add description"
                rows={4}
                className={`${inputClass} resize-y`}
              />
            </div>
          </div>

          <fieldset className="flex gap-3">
            <legend className="sr-only">Color</legend>
            <span aria-hidden className="mt-1 size-5 shrink-0 rounded-full" style={{ background: EVENT_COLORS.find((c) => c.id === form.color)?.hex }} />
            <div className="flex flex-wrap gap-1.5">
              {EVENT_COLORS.map((c) => (
                <label key={c.name} title={c.name} className="cursor-pointer">
                  <input
                    type="radio"
                    name="ev-color"
                    className="peer sr-only"
                    checked={form.color === c.id}
                    onChange={() => set({ color: c.id })}
                  />
                  <span className="sr-only">{c.name}</span>
                  <span
                    aria-hidden
                    className="block size-7 rounded-full ring-offset-2 ring-offset-panel peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:ring-2 peer-focus-visible:ring-cobalt"
                    style={{ background: c.hex }}
                  />
                </label>
              ))}
            </div>
          </fieldset>

          <p role="alert" className="text-sm text-alert empty:hidden">{error}</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule px-5 py-4 sm:px-6">
          <div>
            {onDelete && (
              <button type="button" onClick={onDelete} disabled={saving} className={buttonClass.danger}>
                Delete event
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onCancel} className={buttonClass.quiet}>Cancel</button>
            <button type="submit" disabled={saving} className={buttonClass.primary} title="Save (Ctrl+Enter)">
              {saving ? 'Saving…' : 'Save event'}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Repeat
// ---------------------------------------------------------------------------

type Custom = {
  freq: Freq;
  interval: number;
  weekdays: number[];
  monthly: 'day' | 'nth' | 'last';
  ends: 'never' | 'on' | 'after';
  until: string;
  count: number;
};

function customFrom(rrule: string | null, start: string, timezone: string): Custom {
  const rule = parseRRule(rrule);
  const wd = start ? weekdayOf(start) : 0;
  const byDays = rule?.byDay ?? [];
  const ordinal = byDays.find((d) => /^-?\d/.test(d));
  return {
    freq: rule?.freq ?? 'WEEKLY',
    interval: rule?.interval ?? 1,
    weekdays:
      rule?.freq === 'WEEKLY' && byDays.length
        ? byDays.map((d) => WEEKDAY_CODES.indexOf(d.slice(-2) as (typeof WEEKDAY_CODES)[number]))
        : [wd],
    monthly: ordinal ? (ordinal.startsWith('-') ? 'last' : 'nth') : 'day',
    ends: rule?.count ? 'after' : rule?.until ? 'on' : 'never',
    until: rule?.until ? untilToDate(rule.until, timezone) : start ? addDays(start, 90) : '',
    count: rule?.count ?? 10,
  };
}

function RepeatField({
  start,
  allDay,
  timezone,
  value,
  onChange,
}: {
  start: string;
  allDay: boolean;
  timezone: string;
  value: string | null;
  onChange: (rrule: string | null) => void;
}) {
  const presets = useMemo(() => (start ? repeatPresets(start) : [{ label: 'Does not repeat', rrule: null }]), [start]);
  const matching = presets.findIndex((p) => p.rrule === value);
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState<Custom>(() => customFrom(value, start, timezone));

  const selectValue = customOpen ? 'custom' : matching >= 0 ? String(matching) : 'current';

  function buildRule(c: Custom): string {
    const byDay =
      c.freq === 'WEEKLY'
        ? [...new Set(c.weekdays)].sort((a, b) => a - b).map((d) => WEEKDAY_CODES[d])
        : c.freq === 'MONTHLY' && c.monthly !== 'day' && start
          ? [`${c.monthly === 'last' ? -1 : Math.min(4, weekOfMonth(start).n)}${WEEKDAY_CODES[weekdayOf(start)]}`]
          : [];
    let until: string | undefined;
    if (c.ends === 'on' && c.until) {
      until = allDay ? untilValue(c.until, true) : untilValue(c.until, false, zonedToInstant(c.until, 23, 59, timezone, 59));
    }
    return formatRRule({
      freq: c.freq,
      interval: Math.max(1, Math.min(99, c.interval || 1)),
      byDay,
      byMonthDay: [],
      count: c.ends === 'after' ? Math.max(1, Math.min(999, c.count || 1)) : undefined,
      until,
    });
  }

  function updateCustom(patch: Partial<Custom>) {
    const next = { ...custom, ...patch };
    if (next.freq === 'WEEKLY' && !next.weekdays.length) next.weekdays = [weekdayOf(start)];
    setCustom(next);
    onChange(buildRule(next));
  }

  const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[custom.freq];
  const { n } = start ? weekOfMonth(start) : { n: 1 };
  const ordinalWord = ['first', 'second', 'third', 'fourth', 'fourth'][Math.min(4, n) - 1];

  return (
    <div className="min-w-0 flex-1 space-y-3">
      <label htmlFor="ev-repeat" className="sr-only">Repeat</label>
      <select
        id="ev-repeat"
        value={selectValue}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'custom') {
            const c = customFrom(value, start, timezone);
            setCustom(c);
            setCustomOpen(true);
            onChange(buildRule(c));
          } else if (v !== 'current') {
            setCustomOpen(false);
            onChange(presets[Number(v)].rrule);
          }
        }}
        className={`${inlineInput} py-2 w-full sm:w-auto`}
      >
        {presets.map((p, i) => (
          <option key={p.label} value={i}>{p.label}</option>
        ))}
        {matching < 0 && !customOpen && value && <option value="current">{describeRRule(value, start, timezone)}</option>}
        <option value="custom">Custom…</option>
      </select>

      {customOpen && (
        <div className="space-y-4 rounded-lg border border-rule bg-paper/60 p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="ev-interval" className="font-medium text-graphite">Repeat every</label>
            <input
              id="ev-interval"
              type="number"
              min={1}
              max={99}
              value={custom.interval}
              onChange={(e) => updateCustom({ interval: Number(e.target.value) })}
              className={`${inlineInput} w-20 py-1.5`}
            />
            <label htmlFor="ev-freq" className="sr-only">Unit</label>
            <select
              id="ev-freq"
              value={custom.freq}
              onChange={(e) => updateCustom({ freq: e.target.value as Freq })}
              className={`${inlineInput} w-auto py-1.5`}
            >
              <option value="DAILY">{custom.interval > 1 ? 'days' : 'day'}</option>
              <option value="WEEKLY">{custom.interval > 1 ? 'weeks' : 'week'}</option>
              <option value="MONTHLY">{custom.interval > 1 ? 'months' : 'month'}</option>
              <option value="YEARLY">{custom.interval > 1 ? 'years' : 'year'}</option>
            </select>
            <span className="sr-only">{unit}</span>
          </div>

          {custom.freq === 'WEEKLY' && (
            <fieldset>
              <legend className={`${labelClass} mb-2`}>Repeat on</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_NAMES.map((name, i) => {
                  const on = custom.weekdays.includes(i);
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={on}
                      aria-label={name}
                      onClick={() =>
                        updateCustom({ weekdays: on ? custom.weekdays.filter((d) => d !== i) : [...custom.weekdays, i] })
                      }
                      className={`size-9 rounded-full text-sm font-semibold transition-colors ${
                        on ? 'bg-ink text-on-ink' : 'bg-mist text-graphite hover:bg-rule'
                      }`}
                    >
                      {name[0]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {custom.freq === 'MONTHLY' && start && (
            <div>
              <label htmlFor="ev-monthly" className="sr-only">Monthly on</label>
              <select
                id="ev-monthly"
                value={custom.monthly}
                onChange={(e) => updateCustom({ monthly: e.target.value as Custom['monthly'] })}
                className={`${inlineInput} w-auto py-1.5`}
              >
                <option value="day">Monthly on day {Number(start.slice(8))}</option>
                {n <= 4 && <option value="nth">Monthly on the {ordinalWord} {WEEKDAY_NAMES[weekdayOf(start)]}</option>}
                {weekOfMonth(start).isLast && <option value="last">Monthly on the last {WEEKDAY_NAMES[weekdayOf(start)]}</option>}
              </select>
            </div>
          )}

          <fieldset className="space-y-2 text-sm">
            <legend className={`${labelClass} mb-2`}>Ends</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="ev-ends" checked={custom.ends === 'never'} onChange={() => updateCustom({ ends: 'never' })} className="accent-ink" />
              Never
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                <input type="radio" name="ev-ends" checked={custom.ends === 'on'} onChange={() => updateCustom({ ends: 'on' })} className="accent-ink" />
                On
              </label>
              <label htmlFor="ev-until" className="sr-only">End date</label>
              <input
                id="ev-until"
                type="date"
                value={custom.until}
                min={start}
                disabled={custom.ends !== 'on'}
                onChange={(e) => updateCustom({ until: e.target.value })}
                className={`${inlineInput} w-auto py-1.5 disabled:opacity-50`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                <input type="radio" name="ev-ends" checked={custom.ends === 'after'} onChange={() => updateCustom({ ends: 'after' })} className="accent-ink" />
                After
              </label>
              <label htmlFor="ev-count" className="sr-only">Number of times</label>
              <input
                id="ev-count"
                type="number"
                min={1}
                max={999}
                value={custom.count}
                disabled={custom.ends !== 'after'}
                onChange={(e) => updateCustom({ count: Number(e.target.value) })}
                className={`${inlineInput} w-20 py-1.5 disabled:opacity-50`}
              />
              <span className="text-slate">times</span>
            </div>
          </fieldset>

          {value && <p className="text-sm text-slate">{describeRRule(value, start, timezone)}</p>}
        </div>
      )}
    </div>
  );
}

