'use client';
import { Fragment, useEffect, useRef } from 'react';
import { slotKey } from '@/lib/polls';

const dayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const label = (date: string) => dayFmt.format(new Date(`${date}T12:00:00Z`));
const timeLabel = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
};

type Props = {
  dates: string[];
  times: string[];
  /** Edit: paint the slots you can do. View: a heatmap of how many people are free. */
  mode: 'edit' | 'view';
  selected?: ReadonlySet<string>;
  onChange?: (next: Set<string>) => void;
  /** View mode: who is free in each slot. */
  counts?: Record<string, string[]>;
  total?: number;
  onHover?: (key: string | null) => void;
  highlightKey?: string | null;
};

/**
 * Days across, 30-minute slots down. In edit mode, click or drag to paint (a drag
 * paints whatever the first cell turned into); tap or press Space on a touch
 * screen or keyboard. A day heading toggles the whole day.
 */
export default function AvailabilityGrid({ dates, times, mode, selected, onChange, counts, total = 0, onHover, highlightKey }: Props) {
  const paint = useRef<boolean | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    const stop = () => {
      paint.current = null;
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  // The latest set, so fast drags don't act on a stale render
  const working = useRef<ReadonlySet<string>>(selected ?? new Set());
  if (selected) working.current = selected;

  const set = (key: string, on: boolean) => {
    if (!onChange || working.current.has(key) === on) return;
    const next = new Set(working.current);
    if (on) next.add(key);
    else next.delete(key);
    working.current = next;
    onChange(next);
  };

  const toggleDay = (date: string) => {
    if (!selected || !onChange) return;
    const keys = times.map((t) => slotKey(date, t));
    const all = keys.every((k) => selected.has(k));
    const next = new Set(selected);
    for (const k of keys) {
      if (all) next.delete(k);
      else next.add(k);
    }
    onChange(next);
  };

  const cellFromPoint = (x: number, y: number) =>
    (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-slot]')?.dataset.slot ?? null;

  return (
    <div className="overflow-x-auto">
      <div
        role={mode === 'edit' ? 'group' : 'table'}
        aria-label={mode === 'edit' ? 'Your availability' : 'Group availability'}
        className="grid min-w-max select-none gap-px"
        style={{ gridTemplateColumns: `4rem repeat(${dates.length}, minmax(3.25rem, 1fr))` }}
        onPointerMove={(e) => {
          if (mode !== 'edit' || paint.current === null || e.pointerType === 'touch') return;
          const key = cellFromPoint(e.clientX, e.clientY);
          if (key) set(key, paint.current);
        }}
      >
        <div />
        {dates.map((date) =>
          mode === 'edit' ? (
            <button key={date} type="button" onClick={() => toggleDay(date)}
              className="rounded px-1 pb-1 text-center text-xs font-semibold text-graphite hover:bg-mist"
              title="Select or clear this whole day">
              {label(date)}
            </button>
          ) : (
            <div key={date} className="pb-1 text-center text-xs font-semibold text-graphite">{label(date)}</div>
          )
        )}
        {times.map(renderRow)}
      </div>
    </div>
  );

  function renderRow(time: string) {
    const onHour = time.endsWith(':00');
    return (
      <Fragment key={time}>
        <div className="-mt-2 pr-2 text-right text-xs text-slate">{onHour ? timeLabel(time) : ''}</div>
        {dates.map((date) => {
          const key = slotKey(date, time);
          const free = counts?.[key]?.length ?? 0;
          const on = mode === 'edit' ? !!selected?.has(key) : false;
          const ratio = total ? free / total : 0;
          return (
            <button
              key={key}
              type="button"
              data-slot={key}
              aria-pressed={mode === 'edit' ? on : undefined}
              aria-label={`${label(date)} ${timeLabel(time)}${mode === 'view' ? `, ${free} of ${total} free` : on ? ', available' : ', not available'}`}
              onPointerDown={(e) => {
                if (mode !== 'edit' || e.pointerType === 'touch') return;
                handled.current = true;
                paint.current = !on;
                set(key, !on);
              }}
              onClick={() => {
                if (mode !== 'edit') return;
                if (handled.current) {
                  handled.current = false;
                  return;
                }
                set(key, !on);
              }}
              onMouseEnter={() => onHover?.(key)}
              onFocus={() => onHover?.(key)}
              onMouseLeave={() => onHover?.(null)}
              onBlur={() => onHover?.(null)}
              tabIndex={mode === 'view' ? -1 : 0}
              className={`h-6 border-t ${onHour ? 'border-rule' : 'border-rule/40'} ${
                mode === 'edit' ? (on ? 'bg-cobalt' : 'bg-panel hover:bg-cobalt-soft') : 'bg-panel'
              } ${highlightKey === key ? 'outline outline-2 -outline-offset-2 outline-ink' : ''}`}
              style={
                mode === 'view' && free > 0
                  ? { backgroundColor: `color-mix(in srgb, var(--color-ledger) ${Math.round(15 + ratio * 85)}%, white)` }
                  : undefined
              }
            />
          );
        })}
      </Fragment>
    );
  }
}
