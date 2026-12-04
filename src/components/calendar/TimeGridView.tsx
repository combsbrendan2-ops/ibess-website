'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, civilToDayNumber, localCivil, localMidnight, weekdayOf } from '@/lib/calendar/time';
import { colorFor, type CalendarOccurrence } from '@/lib/calendar/types';
import {
  SNAP_MINUTES,
  bounds,
  isAllDayRow,
  shiftedInput,
  timeLabel,
  timeRangeLabel,
  todayCivil,
  type Shift,
} from './lib';
import { packLanes, type ViewProps } from './view-types';

const HOUR_PX = 48;
const DAY_MIN = 24 * 60;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type Segment = { o: CalendarOccurrence; col: number; startMin: number; endMin: number; first: boolean; last: boolean };
type Placed = Segment & { lane: number; lanes: number };

type Drag =
  | { kind: 'create'; col: number; anchorMin: number; curMin: number; moved: boolean }
  | {
      kind: 'move' | 'resize';
      row: 'grid' | 'allday';
      o: CalendarOccurrence;
      originCol: number;
      x0: number;
      y0: number;
      shift: Shift;
      moved: boolean;
      el: HTMLElement;
    };

const snap = (min: number, step = SNAP_MINUTES) => Math.round(min / step) * step;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const wallMinutes = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** Split timed events into per-day pieces, in wall-clock minutes. */
function segmentsFor(events: CalendarOccurrence[], days: string[]): Segment[] {
  const out: Segment[] = [];
  for (const o of events) {
    if (isAllDayRow(o)) continue;
    const { start, end } = bounds(o);
    days.forEach((day, col) => {
      const dayStart = localMidnight(day);
      const dayEnd = localMidnight(addDays(day, 1));
      const zeroLength = start.getTime() === end.getTime();
      if (zeroLength ? start < dayStart || start >= dayEnd : start >= dayEnd || end <= dayStart) return;
      const first = start >= dayStart;
      const last = end <= dayEnd;
      out.push({
        o,
        col,
        startMin: first ? wallMinutes(start) : 0,
        endMin: last ? (end.getTime() === dayEnd.getTime() ? DAY_MIN : wallMinutes(end)) : DAY_MIN,
        first,
        last,
      });
    });
  }
  return out;
}

/** Side-by-side columns for overlapping events in one day, like Google Calendar. */
function layoutDay(segments: Segment[]): Placed[] {
  const sorted = [...segments].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const placed: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];
  const flush = () => {
    for (const p of cluster) p.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const s of sorted) {
    const visualEnd = Math.max(s.endMin, s.startMin + 20);
    if (s.startMin >= clusterEnd) {
      flush();
      clusterEnd = -1;
    }
    let lane = laneEnds.findIndex((end) => end <= s.startMin);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(visualEnd);
    } else laneEnds[lane] = visualEnd;
    const p: Placed = { ...s, lane, lanes: 1 };
    cluster.push(p);
    placed.push(p);
    clusterEnd = Math.max(clusterEnd, visualEnd);
  }
  flush();
  return placed;
}

export default function TimeGridView({ days, events, canEdit, draft, onCreate, onOpen, onShift, onPickDay }: ViewProps & { days: string[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const colsRef = useRef<HTMLDivElement>(null);
  const allDayRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  // Safari's click events don't say whether they came from touch, so remember
  const pointerType = useRef('mouse');
  const [drag, setDrag] = useState<Drag | null>(null);
  const [now, setNow] = useState(() => new Date());
  const today = todayCivil();
  const n = days.length;

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Start the day scrolled to working hours (or to now, if today is showing)
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const minutes = days.includes(today) ? Math.max(0, wallMinutes(new Date()) - 90) : 7.5 * 60;
    el.scrollTop = (minutes / 60) * HOUR_PX;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0], n]);

  // While dragging an event, show it where it would land
  const shown = useMemo(() => {
    if (!drag || drag.kind === 'create' || !drag.moved) return events;
    const moved = shiftedInput(drag.o, drag.shift, drag.kind);
    return events.map((o) => (o.key === drag.o.key ? { ...o, start: moved.start, end: moved.end } : o));
  }, [events, drag]);

  const placed = useMemo(() => {
    const segs = segmentsFor(shown, days);
    return days.flatMap((_, col) => layoutDay(segs.filter((s) => s.col === col)));
  }, [shown, days]);

  const allDayItems = useMemo(() => {
    const first = civilToDayNumber(days[0]);
    const items = shown.filter(isAllDayRow).map((o) => {
      const { start, end } = bounds(o);
      const s = civilToDayNumber(o.allDay ? o.start : localCivil(start));
      const e = o.allDay ? civilToDayNumber(o.end) : civilToDayNumber(localCivil(new Date(end.getTime() - 1))) + 1;
      return { item: o, startCol: clamp(s - first, 0, n), endCol: clamp(e - first, 0, n), clippedStart: s < first, clippedEnd: e - first > n };
    });
    return packLanes(items.filter((i) => i.endCol > i.startCol));
  }, [shown, days, n]);

  const lanesUsed = allDayItems.reduce((m, i) => Math.max(m, i.lane + 1), 0);

  // ---------------------------------------------------------------------
  // Pointer handling
  // ---------------------------------------------------------------------

  function colAt(x: number, el: HTMLElement | null) {
    const rect = el!.getBoundingClientRect();
    return clamp(Math.floor(((x - rect.left) / rect.width) * n), 0, n - 1);
  }

  function minuteAt(y: number) {
    const rect = colsRef.current!.getBoundingClientRect();
    return clamp(((y - rect.top) / HOUR_PX) * 60, 0, DAY_MIN);
  }

  function rectFor(col: number, startMin: number, endMin: number) {
    const rect = colsRef.current!.getBoundingClientRect();
    const w = rect.width / n;
    return new DOMRect(rect.left + col * w, rect.top + (startMin / 60) * HOUR_PX, w, ((endMin - startMin) / 60) * HOUR_PX);
  }

  function update(next: Drag | null) {
    dragRef.current = next;
    setDrag(next);
  }

  function track() {
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (d.kind === 'create') {
        const cur = snap(minuteAt(e.clientY));
        if (cur !== d.curMin) update({ ...d, curMin: cur, moved: true });
        return;
      }
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
      const row = d.row === 'grid' ? colsRef.current : allDayRef.current;
      const days_ = d.kind === 'move' ? colAt(e.clientX, row) - d.originCol : 0;
      const minutes = d.row === 'grid' ? snap(((e.clientY - d.y0) / HOUR_PX) * 60) : 0;
      const shift = d.kind === 'resize' ? { days: 0, minutes } : { days: days_, minutes };
      update({ ...d, moved: true, shift });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = dragRef.current;
      update(null);
      if (!d) return;
      if (d.kind === 'create') {
        let a = d.anchorMin;
        let b = d.curMin;
        if (!d.moved || a === b) {
          a = Math.floor(d.anchorMin / 30) * 30;
          b = Math.min(DAY_MIN, a + 60);
        } else if (b < a) [a, b] = [b, a];
        const day = days[d.col];
        const start = localMidnight(day);
        start.setMinutes(a);
        const end = localMidnight(day);
        end.setMinutes(b);
        onCreate({ allDay: false, start: start.toISOString(), end: end.toISOString() }, rectFor(d.col, a, b));
        return;
      }
      if (!d.moved) {
        onOpen(d.o, d.el.getBoundingClientRect());
        return;
      }
      if (d.shift.days || d.shift.minutes) onShift(d.o, d.shift, d.kind);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function startCreate(e: React.PointerEvent<HTMLDivElement>, col: number) {
    if (!canEdit || e.button !== 0) return;
    if (e.pointerType === 'touch') return; // touch uses tap (click) so scrolling still works
    e.preventDefault();
    const m = snap(minuteAt(e.clientY) - SNAP_MINUTES / 2);
    update({ kind: 'create', col, anchorMin: m, curMin: m, moved: false });
    track();
  }

  function tapCreate(e: React.MouseEvent<HTMLDivElement>, col: number) {
    if (!canEdit || pointerType.current !== 'touch' || e.target !== e.currentTarget) return;
    const a = Math.floor(minuteAt(e.clientY) / 30) * 30;
    const b = Math.min(DAY_MIN, a + 60);
    const start = localMidnight(days[col]);
    start.setMinutes(a);
    const end = localMidnight(days[col]);
    end.setMinutes(b);
    onCreate({ allDay: false, start: start.toISOString(), end: end.toISOString() }, rectFor(col, a, b));
  }

  function startEventDrag(e: React.PointerEvent<HTMLElement>, o: CalendarOccurrence, kind: 'move' | 'resize', row: 'grid' | 'allday', col: number) {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (!canEdit || e.pointerType === 'touch') return; // click opens it instead
    e.preventDefault();
    const el = (e.currentTarget.closest('[data-event]') as HTMLElement) ?? e.currentTarget;
    update({ kind, row, o, originCol: col, x0: e.clientX, y0: e.clientY, shift: { days: 0, minutes: 0 }, moved: false, el });
    track();
  }

  function openFromClick(e: React.MouseEvent<HTMLElement>, o: CalendarOccurrence) {
    // Mouse clicks are handled on pointerup for editors; this covers touch and non-editors
    if (canEdit && pointerType.current !== 'touch' && e.detail !== 0) return;
    e.stopPropagation();
    onOpen(o, e.currentTarget.getBoundingClientRect());
  }

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------

  const ghost = (() => {
    if (drag?.kind === 'create') {
      const a = Math.min(drag.anchorMin, drag.curMin);
      const b = drag.moved && drag.curMin !== drag.anchorMin ? Math.max(drag.anchorMin, drag.curMin) : a + 60;
      return [{ col: drag.col, a, b }];
    }
    if (draft && !draft.allDay) {
      const fake = { allDay: false, start: draft.start, end: draft.end } as CalendarOccurrence;
      return segmentsFor([{ ...fake, key: 'draft' }], days).map((s) => ({ col: s.col, a: s.startMin, b: s.endMin }));
    }
    return [];
  })();

  const draftAllDay =
    draft?.allDay
      ? packLanes([
          {
            item: null,
            startCol: clamp(civilToDayNumber(draft.start) - civilToDayNumber(days[0]), 0, n),
            endCol: clamp(civilToDayNumber(draft.end) - civilToDayNumber(days[0]), 0, n),
          },
        ]).filter((i) => i.endCol > i.startCol)
      : [];

  const gridCols = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };

  return (
    <div className="flex h-full min-h-0 flex-col" onPointerDownCapture={(e) => (pointerType.current = e.pointerType)}>
      {/* Day headers */}
      <div className="flex overflow-hidden border-b border-rule [scrollbar-gutter:stable]">
        <div className="w-14 shrink-0 sm:w-16" />
        <div className="grid flex-1" style={gridCols}>
          {days.map((day) => {
            const isToday = day === today;
            return (
              <div key={day} className="flex flex-col items-center py-2">
                <span className={`text-xs font-semibold uppercase tracking-wide ${isToday ? 'text-cobalt' : 'text-slate'}`}>
                  {WEEKDAYS[weekdayOf(day)]}
                </span>
                <button
                  type="button"
                  onClick={() => onPickDay(day)}
                  aria-label={`Show ${day} in day view`}
                  className={`mt-0.5 flex size-10 items-center justify-center rounded-full text-xl font-semibold transition-colors sm:size-11 sm:text-2xl ${
                    isToday ? 'bg-cobalt text-on-ink hover:bg-cobalt/90' : 'text-graphite hover:bg-mist'
                  }`}
                >
                  {Number(day.slice(8))}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* All-day row */}
      <div className="flex overflow-hidden border-b border-rule [scrollbar-gutter:stable]">
        <div className="flex w-14 shrink-0 items-start justify-end pr-2 pt-1.5 text-[11px] text-slate sm:w-16">All day</div>
        <div
          ref={allDayRef}
          className="relative grid min-h-8 flex-1 auto-rows-[24px] gap-y-0.5 py-1"
          style={gridCols}
          onClick={(e) => {
            if (!canEdit || e.target !== e.currentTarget) return;
            const col = colAt(e.clientX, allDayRef.current);
            const rect = allDayRef.current!.getBoundingClientRect();
            const w = rect.width / n;
            onCreate(
              { allDay: true, start: days[col], end: addDays(days[col], 1) },
              new DOMRect(rect.left + col * w, rect.top, w, rect.height)
            );
          }}
        >
          {days.map((day, col) => (
            <div key={day} aria-hidden className="pointer-events-none border-l border-rule first:border-l-0" style={{ gridColumn: col + 1, gridRow: `1 / span ${Math.max(1, lanesUsed + draftAllDay.length)}` }} />
          ))}
          {allDayItems.map(({ item: o, startCol, endCol, lane, clippedStart, clippedEnd }) => {
            const c = colorFor(o.color);
            const dragging = drag && drag.kind !== 'create' && drag.o.key === o.key && drag.moved;
            return (
              <button
                key={o.key}
                type="button"
                data-event
                onPointerDown={(e) => startEventDrag(e, o, 'move', 'allday', startCol)}
                onClick={(e) => openFromClick(e, o)}
                className={`z-10 mx-0.5 truncate px-2 text-left text-xs font-semibold leading-6 ${clippedStart ? 'rounded-l-none' : 'rounded-l'} ${clippedEnd ? 'rounded-r-none' : 'rounded-r'} ${dragging ? 'opacity-80 shadow-lg' : ''} ${canEdit ? 'cursor-pointer' : ''}`}
                style={{ gridColumn: `${startCol + 1} / ${endCol + 1}`, gridRow: lane + 1, background: c.hex, color: c.text }}
              >
                {o.title}
              </button>
            );
          })}
          {draftAllDay.map((d) => (
            <div
              key="draft"
              aria-hidden
              className="z-10 mx-0.5 rounded border-2 border-dashed border-cobalt bg-cobalt-soft px-2 text-xs font-semibold leading-5 text-cobalt"
              style={{ gridColumn: `${d.startCol + 1} / ${d.endCol + 1}`, gridRow: lanesUsed + 1 }}
            >
              (No title)
            </div>
          ))}
        </div>
      </div>

      {/* Time grid */}
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
        <div className="flex" style={{ height: 24 * HOUR_PX }}>
          <div className="relative w-14 shrink-0 sm:w-16" aria-hidden>
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span
                key={h}
                className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-slate"
                style={{ top: h * HOUR_PX }}
              >
                {timeLabel(new Date(2000, 0, 1, h))}
              </span>
            ))}
          </div>
          <div
            ref={colsRef}
            className="relative grid flex-1 select-none"
            style={{
              ...gridCols,
              backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, var(--color-rule) ${HOUR_PX - 1}px, var(--color-rule) ${HOUR_PX}px)`,
            }}
          >
            {days.map((day, col) => (
              <div
                key={day}
                className={`relative border-l border-rule first:border-l-0 ${canEdit ? 'cursor-cell' : ''} ${day === today ? 'bg-cobalt-soft/25' : ''}`}
                style={{ touchAction: 'pan-y' }}
                onPointerDown={(e) => startCreate(e, col)}
                onClick={(e) => tapCreate(e, col)}
              >
                {day === today && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-alert"
                    style={{ top: (wallMinutes(now) / 60) * HOUR_PX }}
                  >
                    <span className="absolute -left-1.5 -top-[5px] size-3 rounded-full bg-alert" />
                  </div>
                )}
              </div>
            ))}

            {placed.map((p) => {
              const c = colorFor(p.o.color);
              const top = (p.startMin / 60) * HOUR_PX;
              const height = Math.max(18, ((p.endMin - p.startMin) / 60) * HOUR_PX - 2);
              const widthPct = 100 / n;
              const laneW = widthPct / p.lanes;
              const dragging = drag && drag.kind !== 'create' && drag.o.key === p.o.key && drag.moved;
              const { start, end } = bounds(p.o);
              const short = height < 30;
              return (
                <div
                  key={`${p.o.key}:${p.col}`}
                  data-event
                  role="button"
                  tabIndex={0}
                  aria-label={`${p.o.title}, ${timeRangeLabel(start, end)}`}
                  onPointerDown={(e) => startEventDrag(e, p.o, 'move', 'grid', p.col)}
                  onClick={(e) => openFromClick(e, p.o)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpen(p.o, e.currentTarget.getBoundingClientRect());
                    }
                  }}
                  className={`absolute z-20 overflow-hidden rounded-md border border-panel px-1.5 text-left text-xs leading-tight ${
                    dragging ? 'z-40 opacity-90 shadow-xl' : ''
                  } ${canEdit ? 'cursor-pointer' : 'cursor-default'}`}
                  style={{
                    top,
                    height,
                    left: `calc(${p.col * widthPct + p.lane * laneW}% + 1px)`,
                    width: `calc(${p.lanes > 1 && p.lane < p.lanes - 1 ? laneW * 1.6 : laneW}% - 4px)`,
                    maxWidth: `calc(${widthPct * (p.col + 1) - (p.col * widthPct + p.lane * laneW)}% - 4px)`,
                    background: c.hex,
                    color: c.text,
                  }}
                >
                  {short ? (
                    <span className="block truncate pt-px">
                      <span className="font-semibold">{p.o.title}</span>
                      <span className="opacity-90">, {timeLabel(start)}</span>
                    </span>
                  ) : (
                    <span className="block pt-1">
                      <span className="block truncate font-semibold">{p.o.title}</span>
                      <span className="block truncate opacity-90">{timeRangeLabel(start, end)}</span>
                    </span>
                  )}
                  {!short && p.o.location && <span className="block truncate opacity-90">{p.o.location}</span>}
                  {canEdit && p.last && (
                    <span
                      aria-hidden
                      onPointerDown={(e) => startEventDrag(e, p.o, 'resize', 'grid', p.col)}
                      className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                    />
                  )}
                </div>
              );
            })}

            {ghost.map((g) => (
              <div
                key={`ghost-${g.col}`}
                aria-hidden
                className="pointer-events-none absolute z-30 rounded-md border-2 border-dashed border-cobalt bg-cobalt-soft/80 px-1.5 pt-1 text-xs font-semibold text-cobalt"
                style={{
                  top: (g.a / 60) * HOUR_PX,
                  height: Math.max(18, ((g.b - g.a) / 60) * HOUR_PX - 2),
                  left: `calc(${(g.col * 100) / n}% + 1px)`,
                  width: `calc(${100 / n}% - 4px)`,
                }}
              >
                (No title)
                <span className="block font-normal">
                  {timeLabel(new Date(2000, 0, 1, 0, g.a))} – {timeLabel(new Date(2000, 0, 1, 0, g.b))}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

