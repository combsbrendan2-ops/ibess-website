/**
 * Date helpers shared by the server and the browser, with no dependencies.
 *
 * Two kinds of values move around:
 *  - instants, as ISO strings or epoch milliseconds (timed events)
 *  - civil dates, as 'YYYY-MM-DD' strings (all-day events, recurrence)
 *
 * Recurring timed events repeat at the same wall-clock time in the event's
 * time zone, so expanding them needs the zone's UTC offset on each date.
 */

export const DEFAULT_TIMEZONE = 'America/Detroit';

export const DAY_MS = 24 * 60 * 60 * 1000;

export type Civil = { y: number; m: number; d: number };

export function pad(n: number, width = 2) {
  return String(n).padStart(width, '0');
}

export function civilToString({ y, m, d }: Civil) {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

export function parseCivil(value: string): Civil {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return { y, m, d };
}

export function isCivilString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { y, m, d } = parseCivil(value);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Days since 1970-01-01 for a civil date. Handy for day arithmetic. */
export function civilToDayNumber(value: string | Civil) {
  const { y, m, d } = typeof value === 'string' ? parseCivil(value) : value;
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function dayNumberToCivil(day: number): string {
  const date = new Date(day * DAY_MS);
  return civilToString({ y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() });
}

export function addDays(value: string, days: number) {
  return dayNumberToCivil(civilToDayNumber(value) + days);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(value: string) {
  return (((civilToDayNumber(value) + 4) % 7) + 7) % 7;
}

export function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// ---------------------------------------------------------------------------
// Time zones
// ---------------------------------------------------------------------------

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== 'string' || !timeZone) return false;
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

export type ZonedParts = Civil & { hour: number; minute: number; second: number };

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(instant: number, timeZone: string): ZonedParts {
  const parts: Record<string, number> = {};
  for (const p of formatterFor(timeZone).formatToParts(new Date(instant))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  return {
    y: parts.year,
    m: parts.month,
    d: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

/** The civil date of an instant in a time zone. */
export function zonedDate(instant: number, timeZone: string) {
  return civilToString(zonedParts(instant, timeZone));
}

/** How far the zone is ahead of UTC at an instant, in ms. */
function offsetAt(instant: number, timeZone: string) {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * The instant a wall-clock time happens in a zone. Times skipped by a DST
 * jump land an hour later, like Google Calendar does.
 */
export function zonedToInstant(date: string, hour: number, minute: number, timeZone: string, second = 0) {
  const { y, m, d } = parseCivil(date);
  const guess = Date.UTC(y, m - 1, d, hour, minute, second);
  const first = offsetAt(guess, timeZone);
  let instant = guess - first;
  const second_ = offsetAt(instant, timeZone);
  if (second_ !== first) instant = guess - second_;
  return instant;
}

/** 'YYYYMMDDTHHMMSS' wall time of an instant in a zone (iCalendar style). */
export function icalLocal(instant: number, timeZone: string) {
  const p = zonedParts(instant, timeZone);
  return `${pad(p.y, 4)}${pad(p.m)}${pad(p.d)}T${pad(p.hour)}${pad(p.minute)}${pad(p.second)}`;
}

/** 'YYYYMMDDTHHMMSSZ' for an instant (iCalendar UTC). */
export function icalUtc(instant: number) {
  return new Date(instant).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Parse iCalendar date or date-time text. Returns a civil date or an instant. */
export function parseIcalValue(
  value: string,
  timeZone: string
): { date: string } | { instant: number } | null {
  const v = value.trim();
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (date) return { date: `${date[1]}-${date[2]}-${date[3]}` };
  const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!dt) return null;
  const civil = `${dt[1]}-${dt[2]}-${dt[3]}`;
  const [h, mi, s] = [Number(dt[4]), Number(dt[5]), Number(dt[6])];
  if (dt[7] === 'Z') {
    return { instant: Date.UTC(Number(dt[1]), Number(dt[2]) - 1, Number(dt[3]), h, mi, s) };
  }
  return { instant: zonedToInstant(civil, h, mi, timeZone, s) };
}

/** Local (browser or server process) civil date of a Date. */
export function localCivil(date: Date) {
  return civilToString({ y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() });
}

/** Local midnight of a civil date, as a Date. */
export function localMidnight(value: string) {
  const { y, m, d } = parseCivil(value);
  return new Date(y, m - 1, d);
}
