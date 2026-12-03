'use client';
import { useEffect, useMemo, useState } from 'react';
import { ArrowTopRightOnSquareIcon, MapPinIcon, PlusIcon } from '@heroicons/react/20/solid';
import { addDays } from '@/lib/calendar/time';
import { colorFor } from '@/lib/calendar/types';
import { bounds, eventsOnDay, relativeDay, timeRangeLabel, todayCivil, useCalendarEvents } from './lib';

const DAYS = 7;

/**
 * The member hub's "next 7 days" panel. The header opens the full calendar
 * in a new tab; editors also get a shortcut to add an event there.
 */
export default function WeekAhead({ canEdit }: { canEdit: boolean }) {
  // Worked out in the browser: the server's "today" is in UTC, not the viewer's time zone
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(todayCivil()), []);
  const days = useMemo(() => (today ? Array.from({ length: DAYS }, (_, i) => addDays(today, i)) : []), [today]);
  const { events, error } = useCalendarEvents(today, today && addDays(today, DAYS));

  return (
    <section className="overflow-hidden rounded-xl border border-rule bg-panel" aria-labelledby="week-ahead-title">
      <div className="flex items-stretch border-b border-rule">
        <a
          href="/calendar"
          target="_blank"
          rel="noopener"
          className="group flex min-w-0 flex-1 items-center justify-between gap-3 px-6 py-4 transition-colors hover:bg-mist/60"
        >
          <span className="min-w-0">
            <span id="week-ahead-title" className="block text-lg font-semibold text-ink">
              Calendar
            </span>
            <span className="block text-sm text-slate">The next 7 days. Open the full calendar in a new tab.</span>
          </span>
          <ArrowTopRightOnSquareIcon
            aria-hidden
            className="size-5 shrink-0 text-slate transition-colors group-hover:text-ink"
          />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        {canEdit && (
          <a
            href="/calendar?create=1"
            target="_blank"
            rel="noopener"
            className="flex shrink-0 items-center gap-1.5 border-l border-rule px-4 text-sm font-semibold text-graphite transition-colors hover:bg-mist/60"
          >
            <PlusIcon aria-hidden className="size-4" />
            <span className="hidden sm:inline">Add event</span>
            <span className="sr-only sm:hidden">Add event</span>
          </a>
        )}
      </div>

      {error ? (
        <p className="px-6 py-5 text-sm text-alert">The calendar couldn’t load. {error}</p>
      ) : !today ? (
        <div className="h-[22rem]" aria-hidden />
      ) : (
        <ol className="divide-y divide-rule">
          {days.map((day) => {
            const list = events ? eventsOnDay(events, day) : null;
            return (
              <li key={day} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 px-6 py-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <p className={`pt-0.5 text-sm font-semibold ${day === today ? 'text-cobalt' : 'text-graphite'}`}>
                  {relativeDay(day)}
                </p>
                {list === null ? (
                  <span aria-hidden className="mt-1 h-4 w-40 max-w-full animate-pulse rounded bg-mist" />
                ) : list.length === 0 ? (
                  <p className="pt-0.5 text-sm text-slate/70">No events</p>
                ) : (
                  <ul className="space-y-1.5">
                    {list.map((o) => {
                      const color = colorFor(o.color);
                      const { start, end } = bounds(o);
                      return (
                        <li key={o.key}>
                          <a
                            href={`/calendar?date=${day}&event=${encodeURIComponent(o.key)}`}
                            target="_blank"
                            rel="noopener"
                            className="flex min-w-0 items-baseline gap-2 rounded text-sm hover:underline"
                          >
                            <span
                              aria-hidden
                              className="size-2.5 shrink-0 translate-y-[-1px] rounded-full"
                              style={{ background: color.hex }}
                            />
                            <span className="shrink-0 tabular-nums text-slate">
                              {o.allDay ? 'All day' : timeRangeLabel(start, end)}
                            </span>
                            <span className="truncate font-medium text-ink">{o.title}</span>
                            {o.location && (
                              <span className="hidden min-w-0 items-center gap-0.5 truncate text-slate md:inline-flex">
                                <MapPinIcon aria-hidden className="size-3.5 shrink-0" />
                                <span className="truncate">{o.location}</span>
                              </span>
                            )}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
