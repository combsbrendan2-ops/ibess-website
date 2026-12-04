'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, QuestionMarkCircleIcon } from '@heroicons/react/20/solid';
import { api } from '@/lib/api-client';
import { addDays, civilToDayNumber, daysInMonth, isCivilString, parseCivil, weekdayOf } from '@/lib/calendar/time';
import type { CalendarEventInput, CalendarOccurrence, EditScope } from '@/lib/calendar/types';
import { buttonClass } from '@/components/hub/ui';
import { browserTimeZone, inputFromOccurrence, longDate, monthYear, shiftedInput, todayCivil, useCalendarEvents, type Shift } from './lib';
import { ConfirmDelete, EventDetails, QuickCreate, ScopeDialog } from './bubbles';
import EventEditor from './EventEditor';
import MonthView from './MonthView';
import TimeGridView from './TimeGridView';
import ScheduleView, { nextHour } from './ScheduleView';
import MiniMonth from './MiniMonth';
import { Dialog } from './overlays';
import type { DraftRange } from './view-types';

type View = 'day' | 'week' | 'month' | 'schedule';
const VIEWS: { id: View; label: string; key: string }[] = [
  { id: 'day', label: 'Day', key: 'D' },
  { id: 'week', label: 'Week', key: 'W' },
  { id: 'month', label: 'Month', key: 'M' },
  { id: 'schedule', label: 'Schedule', key: 'A' },
];
const SCHEDULE_DAYS = 30;

/** Fills the hub's content area down to the bottom of the window (header, page padding and, on phones, the tab row above it). */
const SHELL = 'h-[calc(100dvh-12rem)] min-h-[520px] overflow-hidden rounded-xl border border-rule lg:h-[calc(100dvh-10rem)]';

type UI =
  | { kind: 'none' }
  | { kind: 'quick'; draft: DraftRange; anchor: DOMRect | null }
  | { kind: 'details'; event: CalendarOccurrence; anchor: DOMRect | null }
  | { kind: 'editor'; input: CalendarEventInput; event: CalendarOccurrence | null }
  | { kind: 'scope'; action: 'save' | 'delete'; event: CalendarOccurrence; input?: CalendarEventInput }
  | { kind: 'confirm'; event: CalendarOccurrence }
  | { kind: 'shortcuts' };

type WriteResult = { syncError: string | null; id?: string };

function rangeFor(view: View, cursor: string) {
  if (view === 'day') return { from: cursor, to: addDays(cursor, 1) };
  if (view === 'week') {
    const from = addDays(cursor, -weekdayOf(cursor));
    return { from, to: addDays(from, 7) };
  }
  if (view === 'schedule') return { from: cursor, to: addDays(cursor, SCHEDULE_DAYS) };
  const { y, m } = parseCivil(cursor);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const from = addDays(first, -weekdayOf(first));
  const weeks = Math.ceil((weekdayOf(first) + daysInMonth(y, m)) / 7);
  return { from, to: addDays(from, weeks * 7) };
}

function step(view: View, cursor: string, dir: 1 | -1) {
  if (view === 'day') return addDays(cursor, dir);
  if (view === 'week') return addDays(cursor, 7 * dir);
  if (view === 'schedule') return addDays(cursor, SCHEDULE_DAYS * dir);
  const { y, m } = parseCivil(cursor);
  const d = new Date(Date.UTC(y, m - 1 + dir, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function titleFor(view: View, range: { from: string; to: string }, cursor: string) {
  if (view === 'day') return longDate(cursor);
  if (view === 'month') return monthYear(cursor);
  const last = addDays(range.to, -1);
  const a = parseCivil(range.from);
  const b = parseCivil(last);
  const fmt = (c: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${c}T12:00:00`).toLocaleDateString('en-US', opts);
  if (view === 'schedule') return `${fmt(range.from, { month: 'short', day: 'numeric' })} – ${fmt(last, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  if (a.m === b.m) return monthYear(range.from);
  if (a.y === b.y) return `${fmt(range.from, { month: 'short' })} – ${fmt(last, { month: 'short', year: 'numeric' })}`;
  return `${fmt(range.from, { month: 'short', year: 'numeric' })} – ${fmt(last, { month: 'short', year: 'numeric' })}`;
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

function reportSync(result: WriteResult, success: string) {
  if (result.syncError) toast.error(`${success}, but it didn’t reach Google Calendar yet. ${result.syncError}`, { duration: 8000 });
  else toast.success(success);
}

export default function CalendarApp({ canEdit, canManage }: { canEdit: boolean; canManage: boolean }) {
  const [view, setView] = useState<View>('week');
  const [cursor, setCursor] = useState(() => todayCivil());
  const [ui, setUi] = useState<UI>({ kind: 'none' });
  const [saving, setSaving] = useState(false);
  const pendingOpen = useRef<string | null>(null);
  const [ready, setReady] = useState(false);

  // Read ?view=&date=&event=&create= once, on first load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view') as View | null;
    if (v && VIEWS.some((x) => x.id === v)) setView(v);
    else if (window.innerWidth < 640) setView('schedule');
    const date = params.get('date');
    if (date && isCivilString(date)) setCursor(date);
    pendingOpen.current = params.get('event');
    if (params.get('create') && canEdit) {
      const when = nextHour(todayCivil());
      setUi({ kind: 'editor', input: blankInput({ allDay: false, ...when }), event: null });
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the address bar in step, so reloading or sharing keeps the view
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    url.searchParams.set('view', view);
    url.searchParams.set('date', cursor);
    url.searchParams.delete('event');
    url.searchParams.delete('create');
    window.history.replaceState(null, '', url.toString());
  }, [view, cursor, ready]);

  const range = useMemo(() => rangeFor(view, cursor), [view, cursor]);
  const { events, setEvents, error, loading, subscribeUrl, reload } = useCalendarEvents(range.from, range.to);

  // Open the event a link pointed at, once it has loaded
  useEffect(() => {
    if (!events || !pendingOpen.current) return;
    const found = events.find((o) => o.key === pendingOpen.current);
    pendingOpen.current = null;
    if (found) setUi({ kind: 'details', event: found, anchor: null });
  }, [events]);

  const close = useCallback(() => setUi({ kind: 'none' }), []);

  function blankInput(range_: DraftRange): CalendarEventInput {
    return { title: '', description: '', location: '', color: null, rrule: null, timezone: browserTimeZone(), ...range_ };
  }

  function startCreate() {
    if (!canEdit) return;
    const day = civilToDayNumber(todayCivil()) >= civilToDayNumber(range.from) && civilToDayNumber(todayCivil()) < civilToDayNumber(range.to) ? todayCivil() : view === 'month' ? cursor : range.from;
    setUi({ kind: 'editor', input: blankInput({ allDay: false, ...nextHour(day) }), event: null });
  }

  // ---------------------------------------------------------------------
  // Saving
  // ---------------------------------------------------------------------

  async function create(input: CalendarEventInput) {
    setSaving(true);
    try {
      const result = await api<WriteResult>('/api/calendar/events', { method: 'POST', body: JSON.stringify(input) });
      close();
      reportSync(result, 'Event saved');
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function patch(event: CalendarOccurrence, input: CalendarEventInput, scope: EditScope, undo?: CalendarEventInput) {
    setSaving(true);
    try {
      const result = await api<WriteResult>(`/api/calendar/events/${event.eventId}`, {
        method: 'PATCH',
        body: JSON.stringify({ event: input, scope, occurrence: event.occurrence }),
      });
      close();
      if (undo && !result.syncError) {
        toast.success(
          (t) => (
            <span className="flex items-center gap-3">
              Event moved
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => {
                  toast.dismiss(t.id);
                  patch({ ...event, start: input.start, end: input.end, occurrence: null }, undo, 'all');
                }}
              >
                Undo
              </button>
            </span>
          ),
          { duration: 6000 }
        );
      } else reportSync(result, 'Event saved');
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      await reload();
    } finally {
      setSaving(false);
    }
  }

  async function remove(event: CalendarOccurrence, scope: EditScope) {
    setSaving(true);
    const params = new URLSearchParams({ scope });
    if (event.occurrence) params.set('occurrence', event.occurrence);
    try {
      const result = await api<WriteResult>(`/api/calendar/events/${event.eventId}?${params}`, { method: 'DELETE' });
      close();
      setEvents((list) => list?.filter((o) => (scope === 'this' ? o.key !== event.key : o.eventId !== event.eventId)) ?? list);
      if (result.syncError) reportSync(result, 'Event deleted');
      else if (!event.rrule) {
        toast.success(
          (t) => (
            <span className="flex items-center gap-3">
              Event deleted
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => {
                  toast.dismiss(t.id);
                  create(inputFromOccurrence(event));
                }}
              >
                Undo
              </button>
            </span>
          ),
          { duration: 6000 }
        );
      } else toast.success('Event deleted');
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  function askDelete(event: CalendarOccurrence) {
    setUi(event.rrule && event.occurrence ? { kind: 'scope', action: 'delete', event } : { kind: 'confirm', event });
  }

  function saveEdit(event: CalendarOccurrence, input: CalendarEventInput) {
    if (event.rrule && event.occurrence) setUi({ kind: 'scope', action: 'save', event, input });
    else patch(event, input, 'all');
  }

  function onShift(event: CalendarOccurrence, shift: Shift, mode: 'move' | 'resize') {
    const input = shiftedInput(event, shift, mode);
    if (event.rrule && event.occurrence) {
      setUi({ kind: 'scope', action: 'save', event, input });
      return;
    }
    // Show it in the new place right away
    setEvents((list) => list?.map((o) => (o.key === event.key ? { ...o, start: input.start, end: input.end } : o)) ?? list);
    patch(event, input, 'all', inputFromOccurrence(event));
  }

  // ---------------------------------------------------------------------
  // Keyboard shortcuts, as in Google Calendar
  // ---------------------------------------------------------------------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const key = e.key.toLowerCase();
      if (ui.kind === 'details') {
        if (canEdit && key === 'e') {
          e.preventDefault();
          setUi({ kind: 'editor', input: inputFromOccurrence(ui.event), event: ui.event });
        } else if (canEdit && (e.key === 'Delete' || e.key === 'Backspace')) {
          e.preventDefault();
          askDelete(ui.event);
        }
        return;
      }
      if (ui.kind !== 'none') return;
      const views: Record<string, View> = { d: 'day', w: 'week', m: 'month', a: 'schedule' };
      if (views[key]) setView(views[key]);
      else if (key === 't') setCursor(todayCivil());
      else if (key === 'j' || key === 'n') setCursor((c) => step(view, c, 1));
      else if (key === 'k' || key === 'p') setCursor((c) => step(view, c, -1));
      else if (key === 'c' && canEdit) {
        e.preventDefault();
        startCreate();
      } else if (e.key === '?') setUi({ kind: 'shortcuts' });
      else if (key === 'r') reload();
      else return;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------

  const viewProps = {
    events: events ?? [],
    canEdit,
    draft: ui.kind === 'quick' ? ui.draft : null,
    onCreate: (draft: DraftRange, anchor: DOMRect) => canEdit && setUi({ kind: 'quick', draft, anchor }),
    onOpen: (event: CalendarOccurrence, anchor: DOMRect) => setUi({ kind: 'details', event, anchor }),
    onShift,
    onPickDay: (day: string) => {
      setCursor(day);
      setView('day');
    },
  };

  const weekDays = useMemo(
    () => (view === 'day' ? [cursor] : Array.from({ length: 7 }, (_, i) => addDays(range.from, i))),
    [view, cursor, range.from]
  );

  // Dates depend on the viewer's time zone, so nothing is drawn on the server
  if (!ready) return <div className={`${SHELL} bg-panel`} aria-busy="true" />;

  return (
    <div className={`${SHELL} flex flex-col bg-panel`}>
      {/* Toolbar */}
      <header className="flex flex-wrap items-center gap-2 border-b border-rule px-3 py-2 sm:gap-3 sm:px-4">
        <h1 className="sr-only">Calendar</h1>
        {canEdit && (
          <button
            type="button"
            onClick={startCreate}
            title="Create (C)"
            aria-keyshortcuts="C"
            className={`${buttonClass.primary} rounded-full px-3 sm:px-4 xl:hidden`}
          >
            <PlusIcon className="size-5" aria-hidden />
            <span className="sr-only sm:not-sr-only">Create</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setCursor(todayCivil())}
          title="Today (T)"
          aria-keyshortcuts="T"
          className={`${buttonClass.secondary} rounded-full px-4 py-2`}
        >
          Today
        </button>
        <div className="flex">
          <button
            type="button"
            onClick={() => setCursor((c) => step(view, c, -1))}
            aria-label="Previous"
            title="Previous (K)"
            className="inline-flex size-9 items-center justify-center rounded-full text-slate hover:bg-mist hover:text-ink"
          >
            <ChevronLeftIcon className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setCursor((c) => step(view, c, 1))}
            aria-label="Next"
            title="Next (J)"
            className="inline-flex size-9 items-center justify-center rounded-full text-slate hover:bg-mist hover:text-ink"
          >
            <ChevronRightIcon className="size-5" aria-hidden />
          </button>
        </div>
        <p className="min-w-0 flex-1 truncate text-lg font-semibold text-ink sm:text-xl" aria-live="polite">
          {titleFor(view, range, cursor)}
        </p>

        <label htmlFor="cal-view" className="sr-only">View</label>
        <select
          id="cal-view"
          value={view}
          onChange={(e) => setView(e.target.value as View)}
          className="rounded-full border border-rule bg-panel px-3 py-2 text-sm font-semibold text-graphite md:hidden"
        >
          {VIEWS.map((v) => (
            <option key={v.id} value={v.id}>{v.label}</option>
          ))}
        </select>
        <div role="group" aria-label="View" className="hidden rounded-full border border-rule p-0.5 md:flex">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setView(v.id)}
              aria-pressed={view === v.id}
              title={`${v.label} (${v.key})`}
              aria-keyshortcuts={v.key}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                view === v.id ? 'bg-ink text-on-ink' : 'text-graphite hover:bg-mist'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        {subscribeUrl && (
          <a
            href={subscribeUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Add this calendar to your own Google Calendar"
            className="inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-md border border-rule bg-panel text-sm font-semibold text-graphite transition-colors hover:border-graphite xl:px-4"
          >
            <CalendarDaysIcon className="size-5 text-cobalt" aria-hidden />
            <span className="sr-only xl:not-sr-only">Add to Google Calendar</span>
          </a>
        )}
        <button
          type="button"
          onClick={() => setUi({ kind: 'shortcuts' })}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className="hidden size-9 items-center justify-center rounded-full text-slate hover:bg-mist hover:text-ink sm:inline-flex"
        >
          <QuestionMarkCircleIcon className="size-5" aria-hidden />
        </button>
      </header>

      <div className="relative h-0.5 overflow-hidden" aria-hidden>
        {loading && events && <div className="absolute inset-y-0 w-1/3 animate-[cal-load_1s_ease-in-out_infinite] bg-cobalt" />}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Sidebar */}
        <aside className="hidden w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r border-rule p-4 xl:flex">
          {canEdit && (
            <button
              type="button"
              onClick={startCreate}
              title="Create (C)"
              aria-keyshortcuts="C"
              className="inline-flex items-center gap-3 self-start rounded-2xl border border-rule bg-panel px-5 py-3.5 text-sm font-semibold text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-shadow hover:shadow-[0_4px_12px_rgba(0,0,0,0.14)]"
            >
              <PlusIcon className="size-6 text-cobalt" aria-hidden />
              Create
            </button>
          )}
          <MiniMonth
            selected={cursor}
            range={range}
            onPick={(day) => {
              setCursor(day);
              if (view === 'schedule') setView('week');
            }}
          />
          {canManage && (
            <div className="border-t border-rule pt-4 text-sm">
              <Link href="/hub/admin/calendar" className="block text-slate hover:text-ink hover:underline">Google Calendar sync</Link>
            </div>
          )}
          {!canEdit && (
            <p className="text-sm text-slate">
              The executive board keeps this calendar up to date. Click an event for details.
            </p>
          )}
        </aside>

        {/* Main view */}
        <main className="relative min-w-0 flex-1">
          {error && !events ? (
            <div className="p-6">
              <p className="font-semibold text-ink">The calendar couldn’t load</p>
              <p className="mt-1 text-sm text-slate">{error}</p>
              <button type="button" onClick={() => reload()} className={`${buttonClass.secondary} mt-4`}>Try again</button>
            </div>
          ) : !events ? (
            <div className="space-y-3 p-6" aria-label="Loading events">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="h-10 animate-pulse rounded-md bg-mist" />
              ))}
            </div>
          ) : view === 'month' ? (
            <MonthView cursor={cursor} {...viewProps} />
          ) : view === 'schedule' ? (
            <ScheduleView from={range.from} days={SCHEDULE_DAYS} {...viewProps} />
          ) : (
            <TimeGridView days={weekDays} {...viewProps} />
          )}
        </main>
      </div>

      {/* Overlays */}
      {ui.kind === 'quick' && (
        <QuickCreate
          anchor={ui.anchor}
          draft={blankInput(ui.draft)}
          saving={saving}
          onClose={close}
          onSave={create}
          onMore={(input) => setUi({ kind: 'editor', input, event: null })}
        />
      )}
      {ui.kind === 'details' && (
        <EventDetails
          anchor={ui.anchor}
          event={ui.event}
          canEdit={canEdit}
          onClose={close}
          onEdit={() => setUi({ kind: 'editor', input: inputFromOccurrence(ui.event), event: ui.event })}
          onDelete={() => askDelete(ui.event)}
        />
      )}
      {ui.kind === 'editor' && (
        <EventEditor
          heading={ui.event ? 'Edit event' : 'New event'}
          initial={ui.input}
          saving={saving}
          onCancel={close}
          onSave={(input) => (ui.event ? saveEdit(ui.event, input) : create(input))}
          onDelete={ui.event ? () => askDelete(ui.event!) : undefined}
        />
      )}
      {ui.kind === 'scope' && (
        <ScopeDialog
          action={ui.action}
          isFirst={
            !ui.event.occurrence ||
            (ui.event.allDay
              ? ui.event.occurrence === ui.event.seriesStart
              : Date.parse(ui.event.occurrence) <= Date.parse(ui.event.seriesStart))
          }
          onCancel={() => {
            close();
            reload(); // undo any drag preview
          }}
          onChoose={(scope) => (ui.action === 'delete' ? remove(ui.event, scope) : patch(ui.event, ui.input!, scope))}
        />
      )}
      {ui.kind === 'confirm' && (
        <ConfirmDelete event={ui.event} onCancel={close} onConfirm={() => remove(ui.event, 'all')} />
      )}
      {ui.kind === 'shortcuts' && <ShortcutsDialog canEdit={canEdit} onClose={close} />}
    </div>
  );
}

function ShortcutsDialog({ canEdit, onClose }: { canEdit: boolean; onClose: () => void }) {
  const rows: [string, string][] = [
    ['T', 'Go to today'],
    ['J or N', 'Next period'],
    ['K or P', 'Previous period'],
    ['D / W / M / A', 'Day, week, month or schedule view'],
    ['R', 'Refresh'],
    ...(canEdit
      ? ([
          ['C', 'Create an event'],
          ['E', 'Edit the open event'],
          ['Delete', 'Delete the open event'],
          ['Ctrl + Enter', 'Save in the event editor'],
        ] as [string, string][])
      : []),
    ['Esc', 'Close'],
    ['?', 'Show these shortcuts'],
  ];
  return (
    <Dialog onClose={onClose} label="Keyboard shortcuts" width="max-w-md">
      <div className="p-6">
        <h2 className="text-lg font-semibold text-ink">Keyboard shortcuts</h2>
        {canEdit && (
          <p className="mt-1 text-sm text-slate">
            Drag across the grid to create an event. Drag an event to move it, or its bottom edge to change its length.
          </p>
        )}
        <dl className="mt-4 divide-y divide-rule">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-2 text-sm">
              <dt className="text-graphite">{v}</dt>
              <dd>
                <kbd className="rounded border border-rule bg-paper px-1.5 py-0.5 font-mono text-xs text-ink">{k}</kbd>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className={buttonClass.secondary} data-autofocus>Close</button>
        </div>
      </div>
    </Dialog>
  );
}

