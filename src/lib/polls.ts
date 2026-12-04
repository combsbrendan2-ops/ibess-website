/**
 * Scheduling polls (When2meet style). Pure helpers: slot keys, validation,
 * pre-filling from someone's saved weekly pattern, and turning answers into
 * best-time results. Database access is in polls-db.ts.
 *
 * Slots are 30 minutes. A slot is identified by its local wall-clock start in
 * the poll's time zone: "2026-12-08T15:30". A saved weekly pattern uses
 * "weekday-HH:MM" keys instead (Sunday = 0), so it carries across polls.
 */
import { addDays, civilToDayNumber, isCivilString, isValidTimeZone, pad, weekdayOf, zonedToInstant } from './calendar/time';
import { findWindows, type Interval, type SlotWindow } from './availability';

export const SLOT_MINUTES = 30;
export const MAX_POLL_DAYS = 31;
export const MAX_POLL_TITLE = 80;
export const MAX_POLL_DESCRIPTION = 500;

export type Poll = {
  id: string;
  title: string;
  description: string;
  dates: string[];
  startHour: number;
  endHour: number;
  timeZone: string;
  teamId: string | null;
  closed: boolean;
  createdAt: string;
};

export type PollShape = Pick<Poll, 'dates' | 'startHour' | 'endHour'>;

/** "HH:MM" start of each slot in a day, in order. */
export function slotTimes(poll: Pick<Poll, 'startHour' | 'endHour'>): string[] {
  const out: string[] = [];
  for (let minutes = poll.startHour * 60; minutes < poll.endHour * 60; minutes += SLOT_MINUTES) {
    out.push(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`);
  }
  return out;
}

export const slotKey = (date: string, time: string) => `${date}T${time}`;
export const weeklyKey = (date: string, time: string) => `${weekdayOf(date)}-${time}`;

/** Every slot key in a poll. */
export function allSlotKeys(poll: PollShape): string[] {
  const times = slotTimes(poll);
  return poll.dates.flatMap((date) => times.map((time) => slotKey(date, time)));
}

/** Keep only keys that are real slots of this poll. */
export function cleanSlots(poll: PollShape, slots: unknown): string[] {
  const valid = new Set(allSlotKeys(poll));
  const given = Array.isArray(slots) ? slots : [];
  return [...new Set(given.filter((s): s is string => typeof s === 'string' && valid.has(s)))];
}

export function cleanPollText(
  body: { title?: unknown; description?: unknown }
): { error: string } | { title: string; description: string } {
  const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!title || title.length > MAX_POLL_TITLE) return { error: `Give the poll a title of 1 to ${MAX_POLL_TITLE} characters.` };
  if (description.length > MAX_POLL_DESCRIPTION) return { error: `Keep the description under ${MAX_POLL_DESCRIPTION} characters.` };
  return { title, description };
}

/** Checks the dates, hours and zone of a new poll. Returns an error or the clean values. */
export function cleanPollShape(body: {
  dates?: unknown;
  startHour?: unknown;
  endHour?: unknown;
  timeZone?: unknown;
}): { error: string } | { dates: string[]; startHour: number; endHour: number; timeZone: string } {
  const dates = [...new Set(Array.isArray(body.dates) ? body.dates : [])].filter(isCivilString).sort();
  if (dates.length === 0) return { error: 'Choose at least one day.' };
  if (dates.length > MAX_POLL_DAYS) return { error: `A poll can cover at most ${MAX_POLL_DAYS} days.` };
  const startHour = Number(body.startHour);
  const endHour = Number(body.endHour);
  if (!Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour < 0 || endHour > 24 || endHour <= startHour) {
    return { error: 'The latest time has to be after the earliest time.' };
  }
  if (!isValidTimeZone(body.timeZone)) return { error: 'Unknown time zone.' };
  return { dates, startHour, endHour, timeZone: body.timeZone as string };
}

/** Dates from `from` to `to` (inclusive) on the chosen weekdays (0 = Sunday). */
export function datesInRange(from: string, to: string, weekdays: number[]): string[] {
  if (!isCivilString(from) || !isCivilString(to)) return [];
  const days = civilToDayNumber(to) - civilToDayNumber(from) + 1;
  const out: string[] = [];
  for (let i = 0; i < Math.min(days, 366); i++) {
    const date = addDays(from, i);
    if (weekdays.includes(weekdayOf(date))) out.push(date);
  }
  return out;
}

/** Slots to pre-select from someone's saved weekly pattern. */
export function prefillFromDefaults(defaults: readonly string[], poll: PollShape): string[] {
  const saved = new Set(defaults);
  const times = slotTimes(poll);
  return poll.dates.flatMap((date) => times.filter((t) => saved.has(weeklyKey(date, t))).map((t) => slotKey(date, t)));
}

/**
 * Update someone's saved weekly pattern with what they just answered. Only the
 * weekdays and times this poll covers change; the rest of the pattern is kept.
 * When a poll has several dates on one weekday, the pattern follows the
 * majority of them.
 */
export function mergeDefaults(existing: readonly string[], poll: PollShape, selected: readonly string[]): string[] {
  const chosen = new Set(selected);
  const times = slotTimes(poll);
  const byWeekday = new Map<number, string[]>();
  for (const date of poll.dates) byWeekday.set(weekdayOf(date), [...(byWeekday.get(weekdayOf(date)) ?? []), date]);

  const covered = new Set<string>();
  const next = new Set<string>();
  for (const [weekday, dates] of byWeekday) {
    for (const time of times) {
      const key = `${weekday}-${time}`;
      covered.add(key);
      const yes = dates.filter((d) => chosen.has(slotKey(d, time))).length;
      if (yes * 2 >= dates.length) next.add(key);
    }
  }
  for (const key of existing) if (!covered.has(key)) next.add(key);
  return [...next].sort();
}

export type Responses = Record<string, string[]>;

/** For each slot key, who said they're free. */
export function slotCounts(poll: PollShape, responses: Responses): Record<string, string[]> {
  const out: Record<string, string[]> = Object.fromEntries(allSlotKeys(poll).map((k) => [k, []]));
  for (const [email, slots] of Object.entries(responses)) {
    for (const key of slots) if (out[key]) out[key].push(email);
  }
  return out;
}

/** Best times to meet for a given length, using only people who answered. */
export function bestWindows(poll: Poll, responses: Responses, durationMinutes: number, limit = 10): SlotWindow[] {
  const people = Object.keys(responses);
  if (people.length === 0) return [];
  const times = slotTimes(poll);
  const busy: Record<string, Interval[]> = {};
  for (const email of people) {
    const free = new Set(responses[email]);
    busy[email] = poll.dates.flatMap((date) =>
      times
        .filter((time) => !free.has(slotKey(date, time)))
        .map((time) => {
          const [h, m] = time.split(':').map(Number);
          const start = zonedToInstant(date, h, m, poll.timeZone);
          return { start, end: start + SLOT_MINUTES * 60_000 };
        })
    );
  }
  return findWindows({
    busy,
    fromDate: poll.dates[0],
    toDate: poll.dates[poll.dates.length - 1],
    dates: poll.dates,
    durationMinutes,
    startHour: poll.startHour,
    endHour: poll.endHour,
    timeZone: poll.timeZone,
    stepMinutes: SLOT_MINUTES,
    limit,
  });
}
