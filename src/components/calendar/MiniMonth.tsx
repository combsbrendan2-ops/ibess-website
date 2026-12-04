'use client';
import { useEffect, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';
import { addDays, civilToDayNumber, daysInMonth, parseCivil, weekdayOf } from '@/lib/calendar/time';
import { monthYear, todayCivil } from './lib';

/** The small month in the sidebar for jumping to a date. */
export default function MiniMonth({
  selected,
  range,
  onPick,
}: {
  selected: string;
  /** Days currently shown in the main view, to highlight */
  range: { from: string; to: string };
  onPick: (civil: string) => void;
}) {
  const [month, setMonth] = useState(selected.slice(0, 7) + '-01');
  useEffect(() => setMonth(selected.slice(0, 7) + '-01'), [selected]);

  const { y, m } = parseCivil(month);
  const start = addDays(month, -weekdayOf(month));
  const weeks = Math.ceil((weekdayOf(month) + daysInMonth(y, m)) / 7);
  const today = todayCivil();
  const from = civilToDayNumber(range.from);
  const to = civilToDayNumber(range.to);
  const shiftMonth = (by: number) => {
    const d = new Date(Date.UTC(y, m - 1 + by, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`);
  };

  return (
    <div className="select-none">
      <div className="flex items-center justify-between pl-2">
        <p className="text-sm font-semibold text-ink">{monthYear(month)}</p>
        <div className="flex">
          <button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month" className="rounded-full p-1.5 text-slate hover:bg-mist hover:text-ink">
            <ChevronLeftIcon className="size-4" aria-hidden />
          </button>
          <button type="button" onClick={() => shiftMonth(1)} aria-label="Next month" className="rounded-full p-1.5 text-slate hover:bg-mist hover:text-ink">
            <ChevronRightIcon className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <div className="mt-1 grid grid-cols-7 text-center text-[11px] font-semibold text-slate" aria-hidden>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <span key={i} className="py-1">{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 text-center text-xs">
        {Array.from({ length: weeks * 7 }, (_, i) => {
          const day = addDays(start, i);
          const n = civilToDayNumber(day);
          const inMonth = parseCivil(day).m === m;
          const inRange = n >= from && n < to;
          return (
            <button
              key={day}
              type="button"
              onClick={() => onPick(day)}
              aria-label={day}
              aria-current={day === selected ? 'date' : undefined}
              className={`mx-auto my-px flex size-7 items-center justify-center rounded-full transition-colors ${
                day === today
                  ? 'bg-cobalt font-semibold text-on-ink'
                  : day === selected
                    ? 'bg-cobalt-soft font-semibold text-cobalt'
                    : inRange
                      ? 'bg-mist text-graphite'
                      : inMonth
                        ? 'text-graphite hover:bg-mist'
                        : 'text-slate/60 hover:bg-mist'
              }`}
            >
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
