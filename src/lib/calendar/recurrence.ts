/**
 * Repeating events, stored as iCalendar RRULE text (the format Google
 * Calendar uses), e.g. "FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270501T035959Z".
 *
 * Supported: FREQ (DAILY, WEEKLY, MONTHLY, YEARLY), INTERVAL, BYDAY
 * (weekdays for weekly; one "2TU" / "-1FR" style day for monthly),
 * BYMONTHDAY, COUNT and UNTIL. That covers every option Google Calendar's
 * own editor offers. Other parts are ignored.
 */
import {
  DEFAULT_TIMEZONE,
  addDays,
  civilToDayNumber,
  daysInMonth,
  parseCivil,
  weekdayOf,
  civilToString,
  parseIcalValue,
  zonedDate,
} from './time';

export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export type RRule = {
  freq: Freq;
  interval: number;
  /** Weekdays ("MO") for weekly rules; an ordinal day ("2TU", "-1FR") for monthly */
  byDay: string[];
  byMonthDay: number[];
  count?: number;
  /** Raw iCalendar value: YYYYMMDD or YYYYMMDDTHHMMSSZ */
  until?: string;
};

export const WEEKDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINALS: Record<string, string> = { '1': 'first', '2': 'second', '3': 'third', '4': 'fourth', '5': 'fifth', '-1': 'last' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function parseRRule(text: string | null | undefined): RRule | null {
  if (!text) return null;
  const body = text.trim().replace(/^RRULE:/i, '');
  const parts = new Map<string, string>();
  for (const piece of body.split(';')) {
    const [k, v] = piece.split('=');
    if (k && v) parts.set(k.trim().toUpperCase(), v.trim().toUpperCase());
  }
  const freq = parts.get('FREQ') as Freq | undefined;
  if (!freq || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return null;
  const interval = Math.max(1, Math.min(999, Number(parts.get('INTERVAL') ?? 1) || 1));
  const byDay = (parts.get('BYDAY') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^(-?[1-5])?(SU|MO|TU|WE|TH|FR|SA)$/.test(s));
  const byMonthDay = (parts.get('BYMONTHDAY') ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31);
  const countRaw = Number(parts.get('COUNT'));
  const count = Number.isInteger(countRaw) && countRaw > 0 ? Math.min(countRaw, 5000) : undefined;
  const untilRaw = parts.get('UNTIL');
  const until = untilRaw && /^\d{8}(T\d{6}Z?)?$/.test(untilRaw) ? untilRaw : undefined;
  return { freq, interval, byDay, byMonthDay, count, until: count ? undefined : until };
}

export function formatRRule(rule: RRule): string {
  const parts = [`FREQ=${rule.freq}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.byDay.length) parts.push(`BYDAY=${rule.byDay.join(',')}`);
  if (rule.byMonthDay.length) parts.push(`BYMONTHDAY=${rule.byMonthDay.join(',')}`);
  if (rule.count) parts.push(`COUNT=${rule.count}`);
  else if (rule.until) parts.push(`UNTIL=${rule.until}`);
  return parts.join(';');
}

/** Clean up user-supplied rule text. Returns null for "does not repeat" or anything unusable. */
export function normalizeRRule(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const rule = parseRRule(text);
  return rule ? formatRRule(rule) : null;
}

/** Day of the month for "the nth weekday" (n = -1 for the last), or null if that month has none. */
function nthWeekday(y: number, m: number, n: number, weekday: number): number | null {
  const firstWeekday = weekdayOf(civilToString({ y, m, d: 1 }));
  const dim = daysInMonth(y, m);
  if (n > 0) {
    const day = 1 + ((weekday - firstWeekday + 7) % 7) + (n - 1) * 7;
    return day <= dim ? day : null;
  }
  const lastWeekday = weekdayOf(civilToString({ y, m, d: dim }));
  const day = dim - ((lastWeekday - weekday + 7) % 7) + (n + 1) * 7;
  return day >= 1 ? day : null;
}

/** "2TU" -> { n: 2, weekday: 2 } */
function splitByDay(code: string) {
  const match = /^(-?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(code);
  if (!match) return null;
  return { n: match[1] ? Number(match[1]) : 0, weekday: WEEKDAY_CODES.indexOf(match[2] as (typeof WEEKDAY_CODES)[number]) };
}

/**
 * Civil dates a rule produces, starting at `start` (always included, like
 * Google Calendar), in order, up to and including `maxDate`.
 * `withinUntil` decides whether a date is still before the rule's UNTIL.
 */
export function occurrenceDates(
  start: string,
  rule: RRule,
  maxDate: string,
  withinUntil: (date: string) => boolean = () => true
): string[] {
  const out: string[] = [];
  const startDay = civilToDayNumber(start);
  const maxDay = civilToDayNumber(maxDate);
  const limit = rule.count ?? Infinity;
  let produced = 0;

  // Returns false once nothing more should be produced
  const push = (date: string) => {
    const day = civilToDayNumber(date);
    if (day < startDay) return true;
    if (day > maxDay || produced >= limit || !withinUntil(date)) return false;
    produced++;
    out.push(date);
    return true;
  };

  const s = parseCivil(start);
  const guard = 20000;

  if (rule.freq === 'DAILY') {
    for (let k = 0; k < guard; k++) if (!push(addDays(start, k * rule.interval))) break;
    return out;
  }

  if (rule.freq === 'WEEKLY') {
    const days = rule.byDay
      .map(splitByDay)
      .filter((d): d is { n: number; weekday: number } => !!d)
      .map((d) => d.weekday);
    const weekdays = [...new Set(days.length ? days : [weekdayOf(start)])].sort((a, b) => a - b);
    const weekStart = addDays(start, -weekdayOf(start)); // weeks start on Sunday, like Google Calendar
    for (let k = 0; k < guard; k++) {
      const base = addDays(weekStart, k * 7 * rule.interval);
      let keepGoing = true;
      for (const wd of weekdays) {
        if (!push(addDays(base, wd))) {
          keepGoing = false;
          break;
        }
      }
      if (!keepGoing) break;
    }
    return out;
  }

  if (rule.freq === 'MONTHLY') {
    const ordinal = rule.byDay.map(splitByDay).find((d) => d && d.n !== 0) ?? null;
    const monthDays = rule.byMonthDay.length ? [...rule.byMonthDay].sort((a, b) => a - b) : [s.d];
    for (let k = 0; k < guard; k++) {
      const total = s.m - 1 + k * rule.interval;
      const y = s.y + Math.floor(total / 12);
      const m = (total % 12) + 1;
      if (civilToDayNumber({ y, m, d: 1 }) > maxDay) break;
      const candidates = ordinal
        ? [nthWeekday(y, m, ordinal.n, ordinal.weekday)]
        : monthDays.map((d) => (d <= daysInMonth(y, m) ? d : null));
      let keepGoing = true;
      for (const d of candidates) {
        if (d === null) continue; // months without that day are skipped
        if (!push(civilToString({ y, m, d }))) {
          keepGoing = false;
          break;
        }
      }
      if (!keepGoing) break;
    }
    return out;
  }

  // YEARLY
  for (let k = 0; k < guard; k++) {
    const y = s.y + k * rule.interval;
    if (civilToDayNumber({ y, m: s.m, d: 1 }) > maxDay) break;
    if (s.d > daysInMonth(y, s.m)) continue; // Feb 29 in other years
    if (!push(civilToString({ y, m: s.m, d: s.d }))) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Words, for the editor and event details
// ---------------------------------------------------------------------------

function shortDate(date: string) {
  const { y, m, d } = parseCivil(date);
  return `${MONTHS[m - 1].slice(0, 3)} ${d}, ${y}`;
}

function untilDate(until: string) {
  return `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}`;
}

/** "Weekly on Tuesday", "Every 2 weeks on Mon, Wed, until Mar 1, 2027", ... */
export function describeRRule(text: string | null | undefined, start: string, timeZone = DEFAULT_TIMEZONE): string {
  const rule = parseRRule(text);
  if (!rule) return 'Does not repeat';
  const s = parseCivil(start);
  const every = (unit: string) => (rule.interval > 1 ? `Every ${rule.interval} ${unit}s` : null);
  let words: string;

  if (rule.freq === 'DAILY') {
    words = every('day') ?? 'Daily';
  } else if (rule.freq === 'WEEKLY') {
    const days = rule.byDay.map(splitByDay).filter(Boolean).map((d) => d!.weekday);
    const set = [...new Set(days.length ? days : [weekdayOf(start)])].sort((a, b) => a - b);
    if (rule.interval === 1 && set.join() === '1,2,3,4,5') words = 'Every weekday (Monday to Friday)';
    else {
      const names =
        set.length === 1 ? WEEKDAY_NAMES[set[0]] : set.map((d) => WEEKDAY_NAMES[d].slice(0, 3)).join(', ');
      words = `${every('week') ?? 'Weekly'} on ${names}`;
    }
  } else if (rule.freq === 'MONTHLY') {
    const ordinal = rule.byDay.map(splitByDay).find((d) => d && d.n !== 0);
    const on = ordinal
      ? `the ${ORDINALS[String(ordinal.n)] ?? ordinal.n} ${WEEKDAY_NAMES[ordinal.weekday]}`
      : `day ${(rule.byMonthDay.length ? rule.byMonthDay : [s.d]).join(', ')}`;
    words = `${every('month') ?? 'Monthly'} on ${on}`;
  } else {
    words = `${every('year') ?? 'Annually'} on ${MONTHS[s.m - 1]} ${s.d}`;
  }

  if (rule.count) words += `, ${rule.count} times`;
  else if (rule.until) words += `, until ${shortDate(untilToDate(rule.until, timeZone))}`;
  return words;
}

/** Which "nth weekday" a date is in its month, e.g. 2 for the second Tuesday; -1 if it's also the last. */
export function weekOfMonth(date: string) {
  const { y, m, d } = parseCivil(date);
  const n = Math.ceil(d / 7);
  const isLast = d + 7 > daysInMonth(y, m);
  return { n, isLast };
}

export type RepeatPreset = { label: string; rrule: string | null };

/** The quick choices Google Calendar offers for a start date. */
export function repeatPresets(start: string): RepeatPreset[] {
  const wd = weekdayOf(start);
  const code = WEEKDAY_CODES[wd];
  const { n, isLast } = weekOfMonth(start);
  const { m, d } = parseCivil(start);
  const presets: RepeatPreset[] = [
    { label: 'Does not repeat', rrule: null },
    { label: 'Daily', rrule: 'FREQ=DAILY' },
    { label: `Weekly on ${WEEKDAY_NAMES[wd]}`, rrule: `FREQ=WEEKLY;BYDAY=${code}` },
  ];
  if (n <= 4) presets.push({ label: `Monthly on the ${ORDINALS[String(n)]} ${WEEKDAY_NAMES[wd]}`, rrule: `FREQ=MONTHLY;BYDAY=${n}${code}` });
  if (isLast) presets.push({ label: `Monthly on the last ${WEEKDAY_NAMES[wd]}`, rrule: `FREQ=MONTHLY;BYDAY=-1${code}` });
  presets.push(
    { label: `Monthly on day ${d}`, rrule: 'FREQ=MONTHLY' },
    { label: `Annually on ${MONTHS[m - 1]} ${d}`, rrule: 'FREQ=YEARLY' },
    { label: 'Every weekday (Monday to Friday)', rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' }
  );
  return presets;
}

/** UNTIL value for "ends on <date>": the whole day counts, in the event's zone. */
export function untilValue(date: string, allDay: boolean, endOfDayInstant?: number) {
  if (allDay || endOfDayInstant === undefined) return date.replace(/-/g, '');
  const iso = new Date(endOfDayInstant).toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

/** The civil date an UNTIL value falls on, in the event's zone. */
export function untilToDate(until: string, timeZone: string) {
  const parsed = parseIcalValue(until, timeZone);
  if (!parsed) return untilDate(until);
  return 'date' in parsed ? parsed.date : zonedDate(parsed.instant, timeZone);
}
