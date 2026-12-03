/**
 * Reading and writing calendar events (server only). Every write is pushed
 * to Google Calendar when sync is set up; see google.ts.
 */
import { getSupabase } from '../supabase';
import {
  compareOccurrences,
  exdatesFrom,
  expandEvent,
  remainingCount,
  ruleEndingBefore,
} from './events';
import { pushRow } from './google';
import { WEEKDAY_CODES, formatRRule, parseRRule } from './recurrence';
import { DAY_MS, addDays, civilToDayNumber, weekdayOf, zonedDate, zonedParts, zonedToInstant } from './time';
import type { CalendarEventRow, CalendarOccurrence, EditScope } from './types';

const table = () => getSupabase().from('calendar_events');

/** Appearances overlapping [from, to), sorted. */
export async function listOccurrences(from: number, to: number): Promise<CalendarOccurrence[]> {
  const fromIso = new Date(from - DAY_MS).toISOString();
  const toIso = new Date(to + DAY_MS).toISOString();
  const fromDate = zonedDate(from - 2 * DAY_MS, 'UTC');
  const toDate = zonedDate(to + 2 * DAY_MS, 'UTC');
  const { data, error } = await table()
    .select('*')
    .is('deleted_at', null)
    .or(
      [
        'rrule.not.is.null',
        `and(all_day.is.false,start_at.lt."${toIso}",end_at.gte."${fromIso}")`,
        `and(all_day.is.true,start_date.lte."${toDate}",end_date.gte."${fromDate}")`,
      ].join(',')
    )
    .limit(5000);
  if (error) throw error;
  return (data as CalendarEventRow[])
    .flatMap((row) => expandEvent(row, from, to))
    .sort(compareOccurrences);
}

export async function getEvent(id: string): Promise<CalendarEventRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await table().select('*').eq('id', id).is('deleted_at', null).maybeSingle();
  if (error) throw error;
  return data as CalendarEventRow | null;
}

async function insertRow(fields: Partial<CalendarEventRow>, email: string) {
  const { data, error } = await table()
    .insert({ ...fields, sync_state: 'pending', created_by: email, updated_by: email })
    .select('*')
    .single();
  if (error) throw error;
  return data as CalendarEventRow;
}

async function updateRow(id: string, fields: Partial<CalendarEventRow>, email: string) {
  const { data, error } = await table()
    .update({ ...fields, sync_state: 'pending', sync_error: null, updated_by: email, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data as CalendarEventRow;
}

/** Push rows to Google; returns the first problem, if any. */
async function pushAll(rows: CalendarEventRow[]) {
  let problem: string | null = null;
  for (const row of rows) {
    const failed = await pushRow(row);
    problem ??= failed;
  }
  return problem;
}

export type WriteResult = { syncError: string | null; id?: string };

export async function createEvent(fields: Partial<CalendarEventRow>, email: string): Promise<WriteResult> {
  const row = await insertRow(fields, email);
  return { id: row.id, syncError: await pushAll([row]) };
}

/** Start of the series, or of one appearance, as ms (timed) or day number × DAY_MS (all-day). */
function startOf(row: Pick<CalendarEventRow, 'all_day' | 'start_at' | 'start_date'>) {
  return row.all_day ? civilToDayNumber(row.start_date!) * DAY_MS : Date.parse(row.start_at!);
}

function keyToMs(key: string, allDay: boolean) {
  return allDay ? civilToDayNumber(key) * DAY_MS : Date.parse(key);
}

function shiftKey(key: string, allDay: boolean, delta: number) {
  return allDay ? addDays(key, Math.round(delta / DAY_MS)) : new Date(Date.parse(key) + delta).toISOString();
}

/**
 * Move a weekly rule's single weekday along with the event, so dragging a
 * "Weekly on Tuesday" event to Wednesday makes it "Weekly on Wednesday".
 */
function followWeekday(rrule: string | null, oldStart: string, newStart: string) {
  const rule = parseRRule(rrule);
  if (!rule || rule.freq !== 'WEEKLY' || rule.byDay.length !== 1) return rrule;
  const before = WEEKDAY_CODES[weekdayOf(oldStart)];
  if (rule.byDay[0] !== before) return rrule;
  rule.byDay = [WEEKDAY_CODES[weekdayOf(newStart)]];
  return formatRRule(rule);
}

/** New start/end columns for a whole series, when one of its later appearances was edited. */
function seriesTiming(
  row: CalendarEventRow,
  fields: Partial<CalendarEventRow>,
  delta: number,
  kindChanged: boolean
): Partial<CalendarEventRow> {
  const firstDate = civilStartOf(row);
  if (fields.all_day) {
    const days = civilToDayNumber(fields.end_date!) - civilToDayNumber(fields.start_date!);
    const start = kindChanged ? firstDate : addDays(row.start_date!, Math.round(delta / DAY_MS));
    return { start_date: start, end_date: addDays(start, days) };
  }
  const duration = Date.parse(fields.end_at!) - Date.parse(fields.start_at!);
  let start: number;
  if (kindChanged) {
    const tz = fields.timezone ?? row.timezone;
    const wall = zonedParts(Date.parse(fields.start_at!), tz);
    start = zonedToInstant(firstDate, wall.hour, wall.minute, tz);
  } else {
    start = Date.parse(row.start_at!) + delta;
  }
  return { start_at: new Date(start).toISOString(), end_at: new Date(start + duration).toISOString() };
}

function civilStartOf(row: Pick<CalendarEventRow, 'all_day' | 'start_at' | 'start_date' | 'timezone'>) {
  return row.all_day ? row.start_date! : zonedDate(Date.parse(row.start_at!), row.timezone);
}

/**
 * Change an event. For a repeating event, `occurrence` is the appearance
 * that was edited and `fields` hold its new values; `scope` says whether
 * the change applies to it alone, to it and later ones, or to all.
 */
export async function updateEvent(
  row: CalendarEventRow,
  fields: Partial<CalendarEventRow>,
  scope: EditScope,
  occurrence: string | null,
  email: string
): Promise<WriteResult> {
  if (!row.rrule || !occurrence) {
    // A one-off event (or a whole series edited from its first appearance)
    const changedKind = fields.all_day !== row.all_day;
    const next = { ...fields, ...(changedKind ? { exdates: [] } : {}) };
    return { syncError: await pushAll([await updateRow(row.id, next, email)]) };
  }

  const occMs = keyToMs(occurrence, row.all_day);
  const isFirst = occMs <= startOf(row);

  if (scope === 'this') {
    const series = await updateRow(row.id, { exdates: [...new Set([...(row.exdates ?? []), occurrence])] }, email);
    const single = await insertRow({ ...fields, rrule: null, exdates: [] }, email);
    return { id: single.id, syncError: await pushAll([series, single]) };
  }

  const kindChanged = fields.all_day !== row.all_day;
  const newStartMs = startOf(fields as CalendarEventRow);
  const delta = kindChanged ? 0 : newStartMs - occMs;
  const occCivil = row.all_day ? occurrence : zonedDate(occMs, row.timezone);
  const newCivil = civilStartOf({ ...row, ...fields } as CalendarEventRow);

  if (scope === 'all' || isFirst) {
    // Keep the series' first date; apply the change in time (or days) to it
    const timing = isFirst ? {} : seriesTiming(row, fields, delta, kindChanged);
    const rrule =
      fields.rrule === row.rrule ? followWeekday(row.rrule, occCivil, newCivil) : fields.rrule;
    const exdates = kindChanged ? [] : (row.exdates ?? []).map((k) => shiftKey(k, row.all_day, delta));
    const series = await updateRow(row.id, { ...fields, ...timing, rrule, exdates }, email);
    return { syncError: await pushAll([series]) };
  }

  // This and following: end the old series before this appearance, start a new one here
  const cut = ruleEndingBefore(row, occurrence);
  const series = await updateRow(row.id, { rrule: cut, exdates: exdatesFrom(row, occurrence, true) }, email);
  let rrule = fields.rrule === row.rrule ? followWeekday(row.rrule, occCivil, newCivil) : fields.rrule;
  const left = remainingCount(row, occurrence);
  if (left && fields.rrule === row.rrule) {
    const rule = parseRRule(rrule);
    if (rule) rrule = formatRRule({ ...rule, count: left });
  }
  const carried = kindChanged ? [] : exdatesFrom(row, occurrence, false).map((k) => shiftKey(k, row.all_day, delta));
  const next = await insertRow({ ...fields, rrule, exdates: carried }, email);
  return { id: next.id, syncError: await pushAll([series, next]) };
}

/** Delete an event, one appearance of it, or it and later appearances. */
export async function deleteEvent(
  row: CalendarEventRow,
  scope: EditScope,
  occurrence: string | null,
  email: string
): Promise<WriteResult> {
  const now = new Date().toISOString();

  if (row.rrule && occurrence && scope !== 'all') {
    const occMs = keyToMs(occurrence, row.all_day);
    if (scope === 'this') {
      const series = await updateRow(row.id, { exdates: [...new Set([...(row.exdates ?? []), occurrence])] }, email);
      return { syncError: await pushAll([series]) };
    }
    if (occMs > startOf(row)) {
      const series = await updateRow(
        row.id,
        { rrule: ruleEndingBefore(row, occurrence), exdates: exdatesFrom(row, occurrence, true) },
        email
      );
      // Changed appearances from Google that fall after the cut go too
      const later = await changedAppearances(row, (key) => keyToMs(key, row.all_day) >= occMs);
      return { syncError: await pushAll([series, ...(await softDelete(later, email, now))]) };
    }
  }

  const appearances = await changedAppearances(row, () => true);
  return { syncError: await pushAll(await softDelete([row, ...appearances], email, now)) };
}

async function changedAppearances(row: CalendarEventRow, keep: (key: string) => boolean) {
  if (!row.google_event_id) return [];
  const { data, error } = await table()
    .select('*')
    .eq('google_recurring_event_id', row.google_event_id)
    .is('deleted_at', null);
  if (error) throw error;
  return (data as CalendarEventRow[]).filter((r) => r.original_start && keep(r.original_start));
}

/**
 * Rows never sent to Google are removed now; the rest are marked deleted
 * and removed once Google confirms.
 */
async function softDelete(rows: CalendarEventRow[], email: string, now: string) {
  const toPush: CalendarEventRow[] = [];
  for (const row of rows) {
    if (!row.google_event_id) {
      const { error } = await table().delete().eq('id', row.id);
      if (error) throw error;
      continue;
    }
    const { data, error } = await table()
      .update({ deleted_at: now, sync_state: 'pending', updated_by: email, updated_at: now })
      .eq('id', row.id)
      .select('*')
      .single();
    if (error) throw error;
    toPush.push(data as CalendarEventRow);
  }
  return toPush;
}

/** Forget every link to Google, e.g. after switching to a different calendar. */
export async function resetGoogleLinks() {
  const supabase = getSupabase();
  const { error: deleteError } = await supabase.from('calendar_events').delete().not('deleted_at', 'is', null);
  if (deleteError) throw deleteError;
  const { error } = await supabase
    .from('calendar_events')
    .update({ google_event_id: null, google_recurring_event_id: null, sync_state: 'pending', sync_error: null })
    .not('id', 'is', null);
  if (error) throw error;
}

export async function countPending() {
  const { count, error } = await table()
    .select('id', { count: 'exact', head: true })
    .neq('sync_state', 'synced');
  if (error) throw error;
  return count ?? 0;
}
