import type { CalendarOccurrence } from '@/lib/calendar/types';
import type { Shift } from './lib';

/** The range of a new event being drawn: YYYY-MM-DD for all-day, ISO instants otherwise. */
export type DraftRange = { allDay: boolean; start: string; end: string };

export type ViewProps = {
  events: CalendarOccurrence[];
  canEdit: boolean;
  /** The new event whose quick-create bubble is open, drawn as a placeholder */
  draft: DraftRange | null;
  onCreate: (range: DraftRange, anchor: DOMRect) => void;
  onOpen: (event: CalendarOccurrence, anchor: DOMRect) => void;
  onShift: (event: CalendarOccurrence, shift: Shift, mode: 'move' | 'resize') => void;
  onPickDay: (civil: string) => void;
};

/** Stack bars into the first free row, for all-day rows and month weeks. */
export function packLanes<T extends { startCol: number; endCol: number }>(items: T[]): (T & { lane: number })[] {
  const sorted = [...items].sort((a, b) => a.startCol - b.startCol || b.endCol - b.startCol - (a.endCol - a.startCol));
  const laneEnds: number[] = [];
  return sorted.map((item) => {
    let lane = laneEnds.findIndex((end) => end <= item.startCol);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(item.endCol);
    } else laneEnds[lane] = item.endCol;
    return { ...item, lane };
  });
}
