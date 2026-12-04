/**
 * Finding a time when a team can meet. Pure helpers (no database, no Google),
 * so they can be unit-tested. Calendar access lives in availability-google.ts.
 *
 * Input is each person's busy intervals (from Google free/busy). Candidate
 * meeting starts are every `stepMinutes` inside the daily window, in the
 * given time zone. Consecutive starts that leave the same people free are
 * merged into one window, so the board sees "Tue 3:00–5:30 PM" instead of
 * five near-identical slots.
 */
import { addDays, civilToDayNumber, dayNumberToCivil, isCivilString, zonedToInstant } from './calendar/time';

export type Interval = { start: number; end: number };

export const MAX_RANGE_DAYS = 31;
export const MIN_DURATION = 15;
export const MAX_DURATION = 480;

export type FindOptions = {
  /** Busy intervals (ms since epoch) for each person whose calendar we could read. */
  busy: Record<string, Interval[]>;
  /** First and last day to consider, 'YYYY-MM-DD' in `timeZone`. */
  fromDate: string;
  toDate: string;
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

/** What's wrong with a request's dates and hours, or null if it's fine. */
export function validateRange(opts: Pick<FindOptions, 'fromDate' | 'toDate' | 'durationMinutes' | 'startHour' | 'endHour'>) {
  if (!isCivilString(opts.fromDate) || !isCivilString(opts.toDate)) return 'Choose a start and end date.';
  const days = civilToDayNumber(opts.toDate) - civilToDayNumber(opts.fromDate) + 1;
  if (days < 1) return 'The end date has to be on or after the start date.';
  if (days > MAX_RANGE_DAYS) return `Search at most ${MAX_RANGE_DAYS} days at a time.`;
  if (!Number.isInteger(opts.durationMinutes) || opts.durationMinutes < MIN_DURATION || opts.durationMinutes > MAX_DURATION) {
    return `Meetings can be ${MIN_DURATION} minutes to ${MAX_DURATION / 60} hours long.`;
  }
  const { startHour, endHour } = opts;
  if (!Number.isFinite(startHour) || !Number.isFinite(endHour) || startHour < 0 || endHour > 24 || endHour <= startHour) {
    return 'The latest time has to be after the earliest time.';
  }
  if ((endHour - startHour) * 60 < opts.durationMinutes) return 'The daily window is shorter than the meeting.';
  return null;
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

  for (let i = 0; i < dayCount; i++) {
    const date = i === 0 ? opts.fromDate : addDays(opts.fromDate, i);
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

/** Days between two civil dates, inclusive (exported for the UI's default range). */
export function inclusiveDays(from: string, to: string) {
  return civilToDayNumber(to) - civilToDayNumber(from) + 1;
}

export { dayNumberToCivil };
