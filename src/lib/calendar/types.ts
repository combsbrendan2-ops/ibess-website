/** Calendar shapes shared by the API routes and the browser. */

/** A row of the calendar_events table. */
export type CalendarEventRow = {
  id: string;
  title: string;
  description: string;
  location: string;
  all_day: boolean;
  /** Timed events */
  start_at: string | null;
  end_at: string | null;
  /** All-day events. end_date is exclusive, like Google Calendar. */
  start_date: string | null;
  end_date: string | null;
  timezone: string;
  rrule: string | null;
  /** Skipped occurrences: ISO start instants (timed) or YYYY-MM-DD (all-day) */
  exdates: string[];
  color: string | null;
  google_event_id: string | null;
  /** Set when this row is one changed appearance of a repeating Google event */
  google_recurring_event_id: string | null;
  original_start: string | null;
  sync_state: 'pending' | 'synced' | 'error';
  sync_error: string | null;
  deleted_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** One appearance of an event on the calendar. Repeating events have one per date. */
export type CalendarOccurrence = {
  /** Unique per appearance: the event id, plus "@occurrence" for repeats */
  key: string;
  eventId: string;
  /** For repeating events: which appearance (its original start) */
  occurrence: string | null;
  title: string;
  description: string;
  location: string;
  color: string | null;
  allDay: boolean;
  /** ISO instant for timed events, YYYY-MM-DD for all-day (end exclusive) */
  start: string;
  end: string;
  timezone: string;
  rrule: string | null;
  /** The first appearance, for "edit all events in the series" */
  seriesStart: string;
  seriesEnd: string;
  syncState: CalendarEventRow['sync_state'];
};

/** What the editor sends to create or change an event. */
export type CalendarEventInput = {
  title: string;
  description: string;
  location: string;
  color: string | null;
  allDay: boolean;
  start: string;
  end: string;
  timezone: string;
  rrule: string | null;
};

/** Which appearances of a repeating event a change applies to. */
export type EditScope = 'this' | 'following' | 'all';

export type CalendarSyncStatus = {
  /** Service account credentials are set in the environment */
  credentialsSet: boolean;
  serviceAccountEmail: string | null;
  calendarId: string | null;
  /** Public link to the Google Calendar, when one is connected */
  calendarUrl: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  pendingEvents: number;
};

/** Google Calendar's event colors, by its colorId. null is the calendar's own color. */
export const EVENT_COLORS: { id: string | null; name: string; hex: string; text: string }[] = [
  { id: null, name: 'Calendar color', hex: '#2a3fd6', text: '#ffffff' },
  { id: '11', name: 'Tomato', hex: '#d50000', text: '#ffffff' },
  { id: '4', name: 'Flamingo', hex: '#e67c73', text: '#ffffff' },
  { id: '6', name: 'Tangerine', hex: '#f4511e', text: '#ffffff' },
  { id: '5', name: 'Banana', hex: '#f6bf26', text: '#1c1e22' },
  { id: '2', name: 'Sage', hex: '#33b679', text: '#ffffff' },
  { id: '10', name: 'Basil', hex: '#0b8043', text: '#ffffff' },
  { id: '7', name: 'Peacock', hex: '#039be5', text: '#ffffff' },
  { id: '9', name: 'Blueberry', hex: '#3f51b5', text: '#ffffff' },
  { id: '1', name: 'Lavender', hex: '#7986cb', text: '#ffffff' },
  { id: '3', name: 'Grape', hex: '#8e24aa', text: '#ffffff' },
  { id: '8', name: 'Graphite', hex: '#616161', text: '#ffffff' },
];

export function colorFor(id: string | null | undefined) {
  return EVENT_COLORS.find((c) => c.id === (id ?? null)) ?? EVENT_COLORS[0];
}

export const MAX_TITLE = 200;
export const MAX_LOCATION = 300;
export const MAX_DESCRIPTION = 8000;
