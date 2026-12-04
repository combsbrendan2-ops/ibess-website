'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, civilToDayNumber, daysInMonth, dayNumberToCivil, parseCivil, weekdayOf } from '@/lib/calendar/time';
import { colorFor, type CalendarOccurrence } from '@/lib/calendar/types';
import { bounds, daysCovered, monthShort, timeLabel, todayCivil, isAllDayRow } from './lib';
import { packLanes, type ViewProps } from './view-types';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LANE_PX = 22;
const HEADER_PX = 30;

type Drag =
  | { kind: 'create'; from: number; to: number }
  | { kind: 'move'; o: CalendarOccurrence; grab: number; over: number; x0: number; y0: number; moved: boolean; el: HTMLElement };

/** The day number under a point, from the cells' data-day attributes. */
function dayAt(x: number, y: number): number | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const v = (el as HTMLElement).dataset?.day;
    if (v) return Number(v);
  }
  return null;
}

export default function MonthView({ cursor, events, canEdit, draft, onCreate, onOpen, onShift, onPickDay }: ViewProps & { cursor: string }) {
  const { y, m } = parseCivil(cursor);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const gridStart = addDays(first, -weekdayOf(first));
  const weeks = Math.ceil((weekdayOf(first) + daysInMonth(y, m)) / 7);
  const today = todayCivil();

  const rowRef = useRef<HTMLDivElement>(null);
  const [lanes, setLanes] = useState(3);
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const pointerType = useRef('mouse');

  // How many event rows fit in a week, as the window resizes
  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLanes(Math.max(1, Math.floor((el.clientHeight - HEADER_PX - 4) / LANE_PX))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [weeks]);

  const weekRows = useMemo(() => {
    return Array.from({ length: weeks }, (_, w) => {
      const start = addDays(gridStart, w * 7);
      const s = civilToDayNumber(start);
      const items = events
        .map((o) => {
          const covered = daysCovered(o).map(civilToDayNumber);
          const a = Math.max(covered[0], s);
          const b = Math.min(covered[covered.length - 1], s + 6);
          if (b < a) return null;
          return {
            o,
            startCol: a - s,
            endCol: b - s + 1,
            bar: isAllDayRow(o) || covered.length > 1,
            clippedStart: covered[0] < s,
            clippedEnd: covered[covered.length - 1] > s + 6,
          };
        })
        .filter((i): i is NonNullable<typeof i> => !!i)
        // bars first, so multi-day events keep the top rows
        .sort((a, b) => Number(b.bar) - Number(a.bar));
      const packed = packLanes(items);
      const counts = Array.from({ length: 7 }, (_, col) => packed.filter((p) => p.startCol <= col && p.endCol > col).length);
      const limit = counts.some((c) => c > lanes) ? Math.max(0, lanes - 1) : lanes;
      const hidden = Array.from({ length: 7 }, (_, col) =>
        packed.filter((p) => p.lane >= limit && p.startCol <= col && p.endCol > col).length
      );
      return { start, s, packed, limit, hidden };
    });
  }, [events, gridStart, weeks, lanes]);

  function update(next: Drag | null) {
    dragRef.current = next;
    setDrag(next);
  }

  function cellRect(day: number) {
    const el = document.querySelector<HTMLElement>(`[data-day="${day}"]`);
    return el?.getBoundingClientRect() ?? new DOMRect(window.innerWidth / 2, window.innerHeight / 3, 0, 0);
  }

  function track() {
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const day = dayAt(e.clientX, e.clientY);
      if (d.kind === 'create') {
        if (day !== null && day !== d.to) update({ ...d, to: day });
        return;
      }
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
      update({ ...d, moved: true, over: day ?? d.over });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = dragRef.current;
      update(null);
      if (!d) return;
      if (d.kind === 'create') {
        const a = Math.min(d.from, d.to);
        const b = Math.max(d.from, d.to);
        onCreate({ allDay: true, start: dayNumberToCivil(a), end: dayNumberToCivil(b + 1) }, cellRect(d.to));
        return;
      }
      if (!d.moved) onOpen(d.o, d.el.getBoundingClientRect());
      else if (d.over !== d.grab) onShift(d.o, { days: d.over - d.grab, minutes: 0 }, 'move');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function startCreate(e: React.PointerEvent, day: number) {
    if (!canEdit || e.button !== 0 || e.pointerType === 'touch') return;
    if ((e.target as HTMLElement).closest('button, [data-event]')) return;
    e.preventDefault();
    update({ kind: 'create', from: day, to: day });
    track();
  }

  function tapCreate(e: React.MouseEvent, day: number) {
    if (!canEdit || pointerType.current !== 'touch') return;
    if ((e.target as HTMLElement).closest('button, [data-event]')) return;
    onCreate({ allDay: true, start: dayNumberToCivil(day), end: dayNumberToCivil(day + 1) }, cellRect(day));
  }

  function startMove(e: React.PointerEvent<HTMLElement>, o: CalendarOccurrence) {
    e.stopPropagation();
    if (!canEdit || e.button !== 0 || e.pointerType === 'touch') return;
    e.preventDefault();
    const grab = dayAt(e.clientX, e.clientY) ?? civilToDayNumber(daysCovered(o)[0]);
    update({ kind: 'move', o, grab, over: grab, x0: e.clientX, y0: e.clientY, moved: false, el: e.currentTarget });
    track();
  }

  function clickOpen(e: React.MouseEvent<HTMLElement>, o: CalendarOccurrence) {
    if (canEdit && pointerType.current !== 'touch' && e.detail !== 0) return; // handled on pointerup
    e.stopPropagation();
    onOpen(o, e.currentTarget.getBoundingClientRect());
  }

  // Cells to tint: the range being drawn, the drop target, or the open draft
  const tint = (() => {
    if (drag?.kind === 'create') return { a: Math.min(drag.from, drag.to), b: Math.max(drag.from, drag.to) };
    if (drag?.kind === 'move' && drag.moved) {
      const covered = daysCovered(drag.o).map(civilToDayNumber);
      const shift = drag.over - drag.grab;
      return { a: covered[0] + shift, b: covered[covered.length - 1] + shift };
    }
    if (draft?.allDay) return { a: civilToDayNumber(draft.start), b: civilToDayNumber(draft.end) - 1 };
    return null;
  })();

  return (
    <div className="flex h-full min-h-0 flex-col" onPointerDownCapture={(e) => (pointerType.current = e.pointerType)}>
      <div className="grid grid-cols-7 border-b border-rule">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate">{d}</div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 select-none" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
        {weekRows.map((week, w) => (
          <div key={week.start} ref={w === 0 ? rowRef : undefined} className="relative min-h-[84px] border-b border-rule last:border-b-0">
            {/* Day cells */}
            <div className="absolute inset-0 grid grid-cols-7">
              {Array.from({ length: 7 }, (_, col) => {
                const dayNum = week.s + col;
                const civil = dayNumberToCivil(dayNum);
                const inMonth = parseCivil(civil).m === m;
                const tinted = tint && dayNum >= tint.a && dayNum <= tint.b;
                return (
                  <div
                    key={col}
                    data-day={dayNum}
                    onPointerDown={(e) => startCreate(e, dayNum)}
                    onClick={(e) => tapCreate(e, dayNum)}
                    className={`border-l border-rule first:border-l-0 ${tinted ? 'bg-cobalt-soft' : inMonth ? '' : 'bg-paper/70'} ${canEdit ? 'cursor-cell' : ''}`}
                  >
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => onPickDay(civil)}
                        aria-label={`Show ${civil} in day view`}
                        className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold transition-colors ${
                          civil === today ? 'bg-cobalt text-on-ink' : inMonth ? 'text-graphite hover:bg-mist' : 'text-slate/70 hover:bg-mist'
                        }`}
                      >
                        {Number(civil.slice(8)) === 1 ? `${monthShort(civil)} 1` : Number(civil.slice(8))}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Events */}
            <div
              className="pointer-events-none absolute inset-x-0 grid grid-cols-7 gap-y-0.5"
              style={{ top: HEADER_PX, gridAutoRows: `${LANE_PX - 2}px` }}
            >
              {week.packed
                .filter((p) => p.lane < week.limit)
                .map(({ o, startCol, endCol, lane, bar, clippedStart, clippedEnd }) => {
                  const c = colorFor(o.color);
                  const dragging = drag?.kind === 'move' && drag.moved && drag.o.key === o.key;
                  const { start } = bounds(o);
                  return (
                    <button
                      key={o.key}
                      type="button"
                      data-event
                      onPointerDown={(e) => startMove(e, o)}
                      onClick={(e) => clickOpen(e, o)}
                      className={`pointer-events-auto mx-1 flex min-w-0 items-center gap-1 truncate px-1.5 text-left text-xs leading-5 ${
                        bar ? `font-semibold ${clippedStart ? 'rounded-l-none' : 'rounded-l'} ${clippedEnd ? 'rounded-r-none' : 'rounded-r'}` : 'rounded hover:bg-mist'
                      } ${dragging ? 'opacity-40' : ''}`}
                      style={{
                        gridColumn: `${startCol + 1} / ${endCol + 1}`,
                        gridRow: lane + 1,
                        ...(bar ? { background: c.hex, color: c.text } : {}),
                      }}
                    >
                      {!bar && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: c.hex }} />}
                      {!bar && <span className="shrink-0 text-slate">{timeLabel(start)}</span>}
                      <span className={`truncate ${bar ? '' : 'font-medium text-graphite'}`}>{o.title}</span>
                    </button>
                  );
                })}
              {week.hidden.map((count, col) =>
                count > 0 ? (
                  <button
                    key={`more-${col}`}
                    type="button"
                    onClick={() => onPickDay(dayNumberToCivil(week.s + col))}
                    className="pointer-events-auto mx-1 truncate rounded px-1.5 text-left text-xs font-semibold leading-5 text-graphite hover:bg-mist"
                    style={{ gridColumn: col + 1, gridRow: week.limit + 1 }}
                  >
                    {count} more
                  </button>
                ) : null
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
