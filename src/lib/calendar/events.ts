/**
 * Pure event logic: turning stored events into the appearances shown on the
 * calendar, validating editor input, and splitting repeating series.
 * No database access here, so it can be tested on its own.
 */
import { formatRRule, normalizeRRule, occurrenceDates, parseRRule } from './recurrence';
import {
  DAY_MS,
  DEFAULT_TIMEZONE,
  addDays,
  civilToDayNumber,
  isCivilString,
  isValidTimeZone,
  parseIcalValue,
  zonedDate,
  zonedParts,
  zonedToInstant,
} from './time';
import {
  EVENT_COLORS,
  MAX_DESCRIPTION,
  MAX_LOCATION,
  MAX_TITLE,
  type CalendarEventInput,
  type CalendarEventRow,
  type CalendarOccurrence,
} from './types';

/** Normalize an exdate/occurrence key: ISO instant for timed events, YYYY-MM-DD for all-day. */
export function occurrenceKey(value: string, allDay: boolean): string | null {
  if (allDay) return isCivilString(value) ? value : null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function untilCheck(row: Pick<CalendarEventRow, 'all_day' | 'timezone'>, until: string | undefined) {
  if (!until) return null;
  const parsed = parseIcalValue(until, row.timezone);
  if (!parsed) return null;
  if ('date' in parsed) {
    const day = civilToDayNumber(parsed.date);
    return { day, instant: null as number | null };
  }
  return { day: null as number | null, instant: parsed.instant };
}

/**
 * Every appearance of an event that overlaps [from, to).
 * `from` and `to` are instants; all-day events are matched a day wider on
 * each side so the browser can filter by its own time zone.
 */
export function expandEvent(row: CalendarEventRow, from: number, to: number): CalendarOccurrence[] {
  const rule = parseRRule(row.rrule);
  const exdates = new Set(row.exdates ?? []);
  const tz = isValidTimeZone(row.timezone) ? row.timezone : DEFAULT_TIMEZONE;
  const out: CalendarOccurrence[] = [];

  const base = {
    eventId: row.id,
    title: row.title,
    description: row.description,
    location: row.location,
    color: row.color,
    allDay: row.all_day,
    timezone: tz,
    rrule: rule ? formatRRule(rule) : null,
    syncState: row.sync_state,
  };

  if (row.all_day) {
    if (!row.start_date || !row.end_date) return out;
    const span = Math.max(1, civilToDayNumber(row.end_date) - civilToDayNumber(row.start_date));
    const fromDay = civilToDayNumber(zonedDate(from, 'UTC')) - 1;
    const toDay = civilToDayNumber(zonedDate(to, 'UTC')) + 1;
    const add = (start: string, occurrence: string | null) => {
      const s = civilToDayNumber(start);
      if (s >= toDay || s + span <= fromDay) return;
      out.push({
        ...base,
        key: occurrence ? `${row.id}@${occurrence}` : row.id,
        occurrence,
        start,
        end: addDays(start, span),
        seriesStart: row.start_date!,
        seriesEnd: row.end_date!,
      });
    };
    if (!rule) {
      add(row.start_date, null);
      return out;
    }
    const until = untilCheck(row, rule.until);
    const maxDate = addDays(zonedDate(to, 'UTC'), 1);
    const dates = occurrenceDates(row.start_date, rule, maxDate, (date) => {
      if (!until) return true;
      if (until.day !== null) return civilToDayNumber(date) <= until.day;
      return zonedToInstant(date, 0, 0, tz) <= until.instant!;
    });
    for (const date of dates) if (!exdates.has(date)) add(date, date);
    return out;
  }

  if (!row.start_at || !row.end_at) return out;
  const start0 = Date.parse(row.start_at);
  const duration = Math.max(0, Date.parse(row.end_at) - start0);
  const add = (start: number, occurrence: string | null) => {
    const end = start + duration;
    // zero-length events still show at their start
    if (start >= to || (end <= from && !(duration === 0 && start >= from))) return;
    out.push({
      ...base,
      key: occurrence ? `${row.id}@${occurrence}` : row.id,
      occurrence,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      seriesStart: row.start_at!,
      seriesEnd: row.end_at!,
    });
  };

  if (!rule) {
    add(start0, null);
    return out;
  }

  const wall = zonedParts(start0, tz);
  const startDate = zonedDate(start0, tz);
  const until = untilCheck(row, rule.until);
  const at = (date: string) => zonedToInstant(date, wall.hour, wall.minute, tz, wall.second);
  const maxDate = addDays(zonedDate(to, tz), 1);
  const dates = occurrenceDates(startDate, rule, maxDate, (date) => {
    if (!until) return true;
    if (until.instant !== null) return at(date) <= until.instant;
    return civilToDayNumber(date) <= until.day!;
  });
  for (const date of dates) {
    const start = at(date);
    if (start + duration < from - DAY_MS) continue;
    const key = new Date(start).toISOString();
    if (!exdates.has(key)) add(start, key);
  }
  return out;
}

/** Sort appearances the way calendars list them: all-day first, then by start, longer first. */
export function compareOccurrences(a: CalendarOccurrence, b: CalendarOccurrence) {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  if (a.start !== b.start) return a.start < b.start ? -1 : 1;
  if (a.end !== b.end) return a.end > b.end ? -1 : 1;
  return a.title.localeCompare(b.title);
}

type Cleaned = { error: string } | { error?: undefined; fields: Partial<CalendarEventRow> };

/** Validate an event from the editor and turn it into table columns. */
export function cleanEventInput(body: Partial<CalendarEventInput> | null | undefined): Cleaned {
  if (!body || typeof body !== 'object') return { error: 'Send the event details.' };
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const location = typeof body.location === 'string' ? body.location.trim() : '';
  if (title.length > MAX_TITLE) return { error: `Keep the title under ${MAX_TITLE} characters.` };
  if (location.length > MAX_LOCATION) return { error: `Keep the location under ${MAX_LOCATION} characters.` };
  if (description.length > MAX_DESCRIPTION) return { error: `Keep the description under ${MAX_DESCRIPTION} characters.` };

  const color = typeof body.color === 'string' && EVENT_COLORS.some((c) => c.id === body.color) ? body.color : null;
  const timezone = isValidTimeZone(body.timezone) ? body.timezone : DEFAULT_TIMEZONE;
  const allDay = !!body.allDay;
  const rrule = normalizeRRule(body.rrule);
  if (body.rrule && !rrule) return { error: 'That repeat setting isn’t one the calendar understands.' };

  const fields: Partial<CalendarEventRow> = {
    title: title || '(No title)',
    description,
    location,
    color,
    timezone,
    all_day: allDay,
    rrule,
  };

  if (allDay) {
    if (!isCivilString(body.start) || !isCivilString(body.end)) return { error: 'Pick a start and end date.' };
    if (civilToDayNumber(body.end) <= civilToDayNumber(body.start)) {
      return { error: 'The event has to end on or after the day it starts.' };
    }
    if (civilToDayNumber(body.end) - civilToDayNumber(body.start) > 366) return { error: 'Keep events under a year long.' };
    Object.assign(fields, { start_date: body.start, end_date: body.end, start_at: null, end_at: null });
  } else {
    const start = Date.parse(String(body.start ?? ''));
    const end = Date.parse(String(body.end ?? ''));
    if (Number.isNaN(start) || Number.isNaN(end)) return { error: 'Pick a start and end time.' };
    if (end < start) return { error: 'The event has to end after it starts.' };
    if (end - start > 366 * DAY_MS) return { error: 'Keep events under a year long.' };
    Object.assign(fields, {
      start_at: new Date(start).toISOString(),
      end_at: new Date(end).toISOString(),
      start_date: null,
      end_date: null,
    });
  }
  return { fields };
}

/** Start of an occurrence key as an instant (timed) or day (all-day), for comparisons. */
function keyStart(key: string, allDay: boolean) {
  return allDay ? civilToDayNumber(key) * DAY_MS : Date.parse(key);
}

/**
 * The series' rule cut so it ends just before `occurrence`, for "this and
 * following events". Returns null if nothing of the series would be left.
 */
export function ruleEndingBefore(row: CalendarEventRow, occurrence: string): string | null {
  const rule = parseRRule(row.rrule);
  if (!rule) return null;
  const firstKey = row.all_day ? row.start_date! : new Date(Date.parse(row.start_at!)).toISOString();
  const cut = keyStart(occurrence, row.all_day);
  if (cut <= keyStart(firstKey, row.all_day)) return null;

  if (rule.count) {
    // Keep counting series as counts: the appearances before the cut
    const all = expandEvent({ ...row, exdates: [] }, 0, cut);
    const before = all.filter((o) => keyStart(o.occurrence!, row.all_day) < cut).length;
    if (!before) return null;
    return formatRRule({ ...rule, count: before });
  }
  if (row.all_day) {
    rule.until = addDays(occurrence, -1).replace(/-/g, '');
  } else {
    rule.until = new Date(cut - 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }
  return formatRRule(rule);
}

/** For "this and following": how many appearances a COUNT rule still has from `occurrence` on. */
export function remainingCount(row: CalendarEventRow, occurrence: string): number | undefined {
  const rule = parseRRule(row.rrule);
  if (!rule?.count) return undefined;
  const all = expandEvent({ ...row, exdates: [] }, 0, Number.MAX_SAFE_INTEGER / 2);
  const t = keyStart(occurrence, row.all_day);
  return Math.max(1, all.filter((o) => keyStart(o.occurrence!, row.all_day) >= t).length);
}

/** Exdates of a series that fall on or after `occurrence`, for carrying into a split-off series. */
export function exdatesFrom(row: CalendarEventRow, occurrence: string, before: boolean) {
  const t = keyStart(occurrence, row.all_day);
  return (row.exdates ?? []).filter((k) => (before ? keyStart(k, row.all_day) < t : keyStart(k, row.all_day) >= t));
}

/** Google Calendar "add event" link for one appearance, for members' own calendars. */
export function googleTemplateUrl(o: CalendarOccurrence) {
  const fmt = (v: string) =>
    o.allDay ? v.replace(/-/g, '') : new Date(v).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: o.title,
    dates: `${fmt(o.start)}/${fmt(o.end)}`,
    details: o.description,
    location: o.location,
  });
  if (!o.allDay) params.set('ctz', o.timezone);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
