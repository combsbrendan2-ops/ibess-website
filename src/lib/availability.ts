/**
 * Finding a time when a group can meet. Pure helpers (no database), so they
 * can be unit-tested and run in the browser.
 *
 * Input is each person's busy intervals (polls.ts turns poll answers into
 * these). Candidate
 * meeting starts are every `stepMinutes` inside the daily window, in the
 * given time zone. Consecutive starts that leave the same people free are
 * merged into one window, so the board sees "Tue 3:00–5:30 PM" instead of
 * five near-identical slots.
 */
import { addDays, civilToDayNumber, zonedToInstant } from './calendar/time';

export type Interval = { start: number; end: number };

export type FindOptions = {
  /** Busy intervals (ms since epoch) for each person whose calendar we could read. */
  busy: Record<string, Interval[]>;
  /** First and last day to consider, 'YYYY-MM-DD' in `timeZone`. */
  fromDate: string;
  toDate: string;
  /** Only these days are searched (default: every day from fromDate to toDate). */
  dates?: string[];
  durationMinutes: number;
  /** Daily window, local hours 0–24. A meeting must fit inside it. */
  startHour: number;
  endHour: number;
  timeZone: string;
  stepMinutes?: number;
  /** Instants before this are skipped (so "today" doesn't offer the past). */
  notBefore?: number;
  /** At most this many windows are returned. */
  limit?: number;
};

export type SlotWindow = {
  /** Earliest a meeting can start in this window. */
  start: number;
  /** When the last possible meeting in this window ends. */
  end: number;
  free: string[];
  busy: string[];
};

export function overlaps(a: Interval, b: Interval) {
  return a.start < b.end && b.start < a.end;
}

/** Sort and merge touching or overlapping intervals. */
export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const item of sorted) {
    const last = out[out.length - 1];
    if (last && item.start <= last.end) last.end = Math.max(last.end, item.end);
    else out.push({ ...item });
  }
  return out;
}

export function findWindows(opts: FindOptions): SlotWindow[] {
  const people = Object.keys(opts.busy);
  if (people.length === 0) return [];
  const merged = Object.fromEntries(people.map((p) => [p, mergeIntervals(opts.busy[p])]));
  const step = (opts.stepMinutes ?? 30) * 60_000;
  const duration = opts.durationMinutes * 60_000;
  const notBefore = opts.notBefore ?? -Infinity;

  const windows: SlotWindow[] = [];
  const dayCount = civilToDayNumber(opts.toDate) - civilToDayNumber(opts.fromDate) + 1;
  const dates = opts.dates ?? Array.from({ length: Math.max(dayCount, 0) }, (_, i) => addDays(opts.fromDate, i));

  for (const date of dates) {
    const hourToParts = (h: number): [number, number] => [Math.floor(h), Math.round((h % 1) * 60)];
    const dayStart = zonedToInstant(date, ...hourToParts(opts.startHour), opts.timeZone);
    const dayEnd = zonedToInstant(date, ...hourToParts(opts.endHour), opts.timeZone);

    let current: SlotWindow | null = null;
    let currentKey = '';
    for (let t = dayStart; t + duration <= dayEnd; t += step) {
      if (t < notBefore) continue;
      const slot = { start: t, end: t + duration };
      const free = people.filter((p) => !merged[p].some((b) => overlaps(slot, b)));
      const key = free.join('|');
      if (current && key === currentKey && t - (current.end - duration) === step) {
        current.end = slot.end;
      } else {
        if (current) windows.push(current);
        current = { start: slot.start, end: slot.end, free, busy: people.filter((p) => !free.includes(p)) };
        currentKey = key;
      }
    }
    if (current) windows.push(current);
  }

  // Everyone free first, then as many people as possible, then earliest
  windows.sort((a, b) => b.free.length - a.free.length || a.start - b.start);
  return windows.filter((w) => w.free.length > 0).slice(0, opts.limit ?? 12);
}
