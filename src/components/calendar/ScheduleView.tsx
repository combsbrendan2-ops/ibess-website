'use client';
import { addDays, civilToDayNumber, weekdayOf } from '@/lib/calendar/time';
import { colorFor } from '@/lib/calendar/types';
import { bounds, eventsOnDay, monthShort, timeRangeLabel, todayCivil } from './lib';
import type { ViewProps } from './view-types';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** A list of upcoming days that have events, like Google Calendar's Schedule view. */
export default function ScheduleView({
  from,
  days,
  events,
  canEdit,
  onOpen,
  onPickDay,
  onCreate,
}: Pick<ViewProps, 'events' | 'canEdit' | 'onOpen' | 'onPickDay' | 'onCreate'> & { from: string; days: number }) {
  const today = todayCivil();
  const list = Array.from({ length: days }, (_, i) => addDays(from, i))
    .map((day) => ({ day, items: eventsOnDay(events, day) }))
    .filter((d) => d.items.length > 0);

  if (!list.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="font-semibold text-ink">Nothing scheduled for the next {days} days</p>
        {canEdit && (
          <button
            type="button"
            onClick={(e) =>
              onCreate({ allDay: false, ...nextHour(from) }, e.currentTarget.getBoundingClientRect())
            }
            className="text-sm font-semibold text-cobalt hover:underline"
          >
            Create an event
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <ol className="divide-y divide-rule">
        {list.map(({ day, items }) => (
          <li key={day} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 px-4 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:px-6">
            <button
              type="button"
              onClick={() => onPickDay(day)}
              className="flex items-start gap-2 self-start rounded text-left"
              aria-label={`Show ${day} in day view`}
            >
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-full text-lg font-semibold ${
                  day === today ? 'bg-cobalt text-on-ink' : 'text-graphite'
                }`}
              >
                {Number(day.slice(8))}
              </span>
              <span className={`pt-1.5 text-xs font-semibold uppercase ${day === today ? 'text-cobalt' : 'text-slate'}`}>
                {monthShort(day)}, {WEEKDAYS[weekdayOf(day)]}
              </span>
            </button>
            <ul className="space-y-0.5">
              {items.map((o) => {
                const c = colorFor(o.color);
                const { start, end } = bounds(o);
                const multi = o.allDay && civilToDayNumber(o.end) - civilToDayNumber(o.start) > 1;
                return (
                  <li key={o.key}>
                    <button
                      type="button"
                      onClick={(e) => onOpen(o, e.currentTarget.getBoundingClientRect())}
                      className="grid w-full grid-cols-[0.75rem_minmax(0,1fr)] items-baseline gap-x-3 rounded-md px-2 py-1.5 text-left hover:bg-mist sm:grid-cols-[0.75rem_9rem_minmax(0,1fr)]"
                    >
                      <span aria-hidden className="size-2.5 translate-y-[-1px] rounded-full" style={{ background: c.hex }} />
                      <span className="text-sm tabular-nums text-slate">
                        {o.allDay ? (multi ? 'All day (multi-day)' : 'All day') : timeRangeLabel(start, end)}
                      </span>
                      <span className="col-start-2 min-w-0 truncate text-sm font-medium text-ink sm:col-start-auto">
                        {o.title}
                        {o.location && <span className="font-normal text-slate"> · {o.location}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The next whole hour today, or 9am on another day, for an hour. */
export function nextHour(day: string) {
  const start = new Date();
  if (day !== todayCivil()) {
    const [y, m, d] = day.split('-').map(Number);
    start.setFullYear(y, m - 1, d);
    start.setHours(9, 0, 0, 0);
  } else start.setHours(start.getHours() + 1, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60_000);
  return { start: start.toISOString(), end: end.toISOString() };
}

