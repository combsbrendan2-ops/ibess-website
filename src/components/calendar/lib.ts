'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api-client';
import { addDays, civilToDayNumber, localCivil, localMidnight } from '@/lib/calendar/time';
import type { CalendarEventInput, CalendarOccurrence } from '@/lib/calendar/types';

/** Browser-side helpers for the calendar: dates in the viewer's own time zone. */

export const MINUTE = 60_000;
export const SNAP_MINUTES = 15;

export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Detroit';
  } catch {
    return 'America/Detroit';
  }
}

export function todayCivil() {
  return localCivil(new Date());
}

/** Local start and end Dates of an appearance (all-day: local midnights). */
export function bounds(o: CalendarOccurrence) {
  if (o.allDay) return { start: localMidnight(o.start), end: localMidnight(o.end) };
  return { start: new Date(o.start), end: new Date(o.end) };
}

/** Civil dates (local) an appearance covers. */
export function daysCovered(o: CalendarOccurrence): string[] {
  if (o.allDay) {
    const out: string[] = [];
    for (let d = o.start; civilToDayNumber(d) < civilToDayNumber(o.end); d = addDays(d, 1)) out.push(d);
    return out.length ? out : [o.start];
  }
  const { start, end } = bounds(o);
  const first = localCivil(start);
  // An event ending exactly at midnight doesn't cover the next day
  const last = localCivil(new Date(Math.max(start.getTime(), end.getTime() - 1)));
  const out: string[] = [];
  for (let d = first; civilToDayNumber(d) <= civilToDayNumber(last); d = addDays(d, 1)) out.push(d);
  return out;
}

/** Long timed events (a day or more) sit with the all-day events, like Google Calendar. */
export function isAllDayRow(o: CalendarOccurrence) {
  if (o.allDay) return true;
  const { start, end } = bounds(o);
  return end.getTime() - start.getTime() >= 24 * 60 * MINUTE;
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** "6pm", "6:30pm" */
export function timeLabel(date: Date) {
  const h = date.getHours();
  const m = date.getMinutes();
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
}

/** "6 – 7pm", "11am – 1:30pm" */
export function timeRangeLabel(start: Date, end: Date) {
  const sameHalf = (start.getHours() < 12) === (end.getHours() < 12);
  const a = timeLabel(start);
  const b = timeLabel(end);
  return sameHalf && localCivil(start) === localCivil(end) ? `${a.replace(/am|pm/, '')} – ${b}` : `${a} – ${b}`;
}

const dateFmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', opts);
const fmtLong = dateFmt({ weekday: 'long', month: 'long', day: 'numeric' });
const fmtLongYear = dateFmt({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const fmtShort = dateFmt({ weekday: 'short', month: 'short', day: 'numeric' });
const fmtMonthYear = dateFmt({ month: 'long', year: 'numeric' });
const fmtMonthShort = dateFmt({ month: 'short' });

export function longDate(civil: string) {
  const d = localMidnight(civil);
  return (d.getFullYear() === new Date().getFullYear() ? fmtLong : fmtLongYear).format(d);
}

export function shortDate(civil: string) {
  return fmtShort.format(localMidnight(civil));
}

export function monthYear(civil: string) {
  return fmtMonthYear.format(localMidnight(civil));
}

export function monthShort(civil: string) {
  return fmtMonthShort.format(localMidnight(civil));
}

/** "Today", "Tomorrow", or "Fri, Dec 5" */
export function relativeDay(civil: string) {
  const diff = civilToDayNumber(civil) - civilToDayNumber(todayCivil());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return shortDate(civil);
}

/** The when-line of the details popover. */
export function whenLabel(o: CalendarOccurrence) {
  if (o.allDay) {
    const last = addDays(o.end, -1);
    return last === o.start ? longDate(o.start) : `${longDate(o.start)} – ${longDate(last)}`;
  }
  const { start, end } = bounds(o);
  const a = localCivil(start);
  const b = localCivil(new Date(Math.max(start.getTime(), end.getTime() - 1)));
  if (a === b) return `${longDate(a)} · ${timeRangeLabel(start, end)}`;
  return `${longDate(a)}, ${timeLabel(start)} – ${longDate(b)}, ${timeLabel(end)}`;
}

// ---------------------------------------------------------------------------
// Editing helpers
// ---------------------------------------------------------------------------

/** The editor's starting values for an appearance. */
export function inputFromOccurrence(o: CalendarOccurrence): CalendarEventInput {
  return {
    title: o.title,
    description: o.description,
    location: o.location,
    color: o.color,
    allDay: o.allDay,
    start: o.start,
    end: o.end,
    timezone: o.timezone,
    rrule: o.rrule,
  };
}

export type Shift = { days: number; minutes: number };

function shiftDate(date: Date, { days, minutes }: Shift) {
  const d = new Date(date);
  d.setDate(d.getDate() + days); // calendar days, so DST changes keep the wall time
  d.setMinutes(d.getMinutes() + minutes);
  return d;
}

/**
 * An appearance moved (both ends shift) or resized (only the end shifts),
 * as editor input for saving.
 */
export function shiftedInput(o: CalendarOccurrence, shift: Shift, mode: 'move' | 'resize'): CalendarEventInput {
  const input = inputFromOccurrence(o);
  if (o.allDay) {
    const start = mode === 'move' ? addDays(o.start, shift.days) : o.start;
    let end = addDays(o.end, shift.days);
    if (civilToDayNumber(end) <= civilToDayNumber(start)) end = addDays(start, 1);
    return { ...input, start, end };
  }
  const { start, end } = bounds(o);
  const s = mode === 'move' ? shiftDate(start, shift) : start;
  let e = shiftDate(end, shift);
  if (e.getTime() < s.getTime() + SNAP_MINUTES * MINUTE) e = new Date(s.getTime() + SNAP_MINUTES * MINUTE);
  return { ...input, start: s.toISOString(), end: e.toISOString() };
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

type EventsResponse = { events: CalendarOccurrence[]; canEdit: boolean; subscribeUrl: string | null };

/** Load events between two local dates (end exclusive). Refetches on focus. */
export function useCalendarEvents(fromCivil: string | null, toCivil: string | null) {
  const [events, setEvents] = useState<CalendarOccurrence[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [subscribeUrl, setSubscribeUrl] = useState<string | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!fromCivil || !toCivil) return;
    const id = ++request.current;
    setLoading(true);
    try {
      const from = localMidnight(fromCivil).toISOString();
      const to = localMidnight(toCivil).toISOString();
      const data = await api<EventsResponse>(
        `/api/calendar/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      if (id !== request.current) return;
      setEvents(data.events);
      setSubscribeUrl(data.subscribeUrl);
      setError(null);
    } catch (err) {
      if (id !== request.current) return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [fromCivil, toCivil]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  return { events, setEvents, error, loading, subscribeUrl, reload: load };
}

/** Appearances touching a local date, all-day ones first. */
export function eventsOnDay(events: CalendarOccurrence[], civil: string) {
  return events.filter((o) => daysCovered(o).includes(civil));
}
