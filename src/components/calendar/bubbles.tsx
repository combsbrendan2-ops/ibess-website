'use client';
import { useState } from 'react';
import {
  ArrowPathIcon,
  Bars3BottomLeftIcon,
  CalendarDaysIcon,
  MapPinIcon,
  PencilIcon,
  TrashIcon,
  XMarkIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/20/solid';
import { describeRRule } from '@/lib/calendar/recurrence';
import { googleTemplateUrl } from '@/lib/calendar/events';
import { colorFor, type CalendarEventInput, type CalendarOccurrence, type EditScope } from '@/lib/calendar/types';
import { localCivil } from '@/lib/calendar/time';
import { buttonClass } from '@/components/hub/ui';
import { Dialog, IconButton, Popover } from './overlays';
import { bounds, timeRangeLabel, whenLabel } from './lib';

/** Google Calendar's click-to-create bubble: a title and Save, or More options. */
export function QuickCreate({
  anchor,
  draft,
  saving,
  onSave,
  onMore,
  onClose,
}: {
  anchor: DOMRect | null;
  draft: CalendarEventInput;
  saving: boolean;
  onSave: (input: CalendarEventInput) => void;
  onMore: (input: CalendarEventInput) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(draft.title);
  const when = whenLabel({
    ...draft,
    key: 'draft',
    eventId: '',
    occurrence: null,
    seriesStart: draft.start,
    seriesEnd: draft.end,
    syncState: 'pending',
  });
  return (
    <Popover anchor={anchor} onClose={onClose} label="New event" width={380}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...draft, title });
        }}
        className="p-5"
      >
        <div className="flex items-start gap-2">
          <label htmlFor="qc-title" className="sr-only">Title</label>
          <input
            id="qc-title"
            data-autofocus
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add title"
            className="min-w-0 flex-1 border-0 border-b-2 border-rule bg-transparent px-0 pb-1.5 text-xl font-semibold text-ink placeholder:font-normal placeholder:text-slate/60 focus:border-cobalt focus:outline-none"
          />
          <IconButton label="Close" shortcut="Escape" onClick={onClose}>
            <XMarkIcon className="size-5" aria-hidden />
          </IconButton>
        </div>
        <p className="mt-3 flex items-center gap-2 text-sm text-graphite">
          <CalendarDaysIcon aria-hidden className="size-4 shrink-0 text-slate" />
          {when}
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={() => onMore({ ...draft, title })} className={buttonClass.quiet}>
            More options
          </button>
          <button type="submit" disabled={saving} className={buttonClass.primary}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Popover>
  );
}

/** The bubble that opens when you click an event. */
export function EventDetails({
  anchor,
  event,
  canEdit,
  onEdit,
  onDelete,
  onClose,
}: {
  anchor: DOMRect | null;
  event: CalendarOccurrence;
  canEdit: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const color = colorFor(event.color);
  const firstDay = event.allDay ? event.seriesStart : localCivil(new Date(event.seriesStart));
  return (
    <Popover anchor={anchor} onClose={onClose} label={event.title} width={420}>
      <div className="flex justify-end gap-0.5 px-2 pt-2">
        {canEdit && (
          <>
            <IconButton label="Edit event" shortcut="E" onClick={onEdit}>
              <PencilIcon className="size-[18px]" aria-hidden />
            </IconButton>
            <IconButton label="Delete event" shortcut="Delete" onClick={onDelete}>
              <TrashIcon className="size-[18px]" aria-hidden />
            </IconButton>
          </>
        )}
        <IconButton label="Close" shortcut="Escape" onClick={onClose}>
          <XMarkIcon className="size-5" aria-hidden />
        </IconButton>
      </div>
      <div className="space-y-3 px-5 pb-5">
        <div className="flex gap-3">
          <span aria-hidden className="mt-2 size-3.5 shrink-0 rounded" style={{ background: color.hex }} />
          <div className="min-w-0">
            <h2 className="break-words text-xl font-semibold text-ink">{event.title}</h2>
            <p className="mt-0.5 text-sm text-graphite">{whenLabel(event)}</p>
          </div>
        </div>
        {event.rrule && (
          <p className="flex gap-3 text-sm text-graphite">
            <ArrowPathIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-slate" />
            {describeRRule(event.rrule, firstDay, event.timezone)}
          </p>
        )}
        {event.location && (
          <p className="flex gap-3 text-sm text-graphite">
            <MapPinIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-slate" />
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="break-words hover:underline"
            >
              {event.location}
            </a>
          </p>
        )}
        {event.description && (
          <div className="flex gap-3 text-sm text-graphite">
            <Bars3BottomLeftIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-slate" />
            <p className="min-w-0 whitespace-pre-wrap break-words">{event.description}</p>
          </div>
        )}
        {canEdit && event.syncState === 'error' && (
          <p className="flex gap-3 text-sm text-amber">
            <ExclamationTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            This change hasn’t reached Google Calendar yet. The next sync will try again.
          </p>
        )}
        <div className="border-t border-rule pt-3">
          <a
            href={googleTemplateUrl(event)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-cobalt hover:underline"
          >
            Add to my Google Calendar
          </a>
        </div>
      </div>
    </Popover>
  );
}

/** Google Calendar's "Edit recurring event" question. */
export function ScopeDialog({
  action,
  isFirst,
  onChoose,
  onCancel,
}: {
  action: 'save' | 'delete';
  isFirst: boolean;
  onChoose: (scope: EditScope) => void;
  onCancel: () => void;
}) {
  const [scope, setScope] = useState<EditScope>('this');
  const options: { value: EditScope; label: string }[] = [
    { value: 'this', label: 'This event' },
    ...(!isFirst ? [{ value: 'following' as const, label: 'This and following events' }] : []),
    { value: 'all', label: 'All events' },
  ];
  const heading = action === 'save' ? 'Edit repeating event' : 'Delete repeating event';
  return (
    <Dialog onClose={onCancel} label={heading} width="max-w-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onChoose(scope);
        }}
        className="p-6"
      >
        <h2 className="text-lg font-semibold text-ink">{heading}</h2>
        <fieldset className="mt-4 space-y-3">
          <legend className="sr-only">Which events</legend>
          {options.map((o, i) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-3 text-graphite">
              <input
                type="radio"
                name="scope"
                value={o.value}
                checked={scope === o.value}
                onChange={() => setScope(o.value)}
                data-autofocus={i === 0 ? true : undefined}
                className="size-4 accent-ink"
              />
              {o.label}
            </label>
          ))}
        </fieldset>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={buttonClass.quiet}>Cancel</button>
          <button type="submit" className={action === 'delete' ? buttonClass.danger : buttonClass.primary}>
            {action === 'delete' ? 'Delete' : 'Save'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Confirmation for deleting a one-off event. */
export function ConfirmDelete({ event, onConfirm, onCancel }: { event: CalendarOccurrence; onConfirm: () => void; onCancel: () => void }) {
  const { start, end } = bounds(event);
  return (
    <Dialog onClose={onCancel} label="Delete event" width="max-w-sm">
      <div className="p-6">
        <h2 className="text-lg font-semibold text-ink">Delete “{event.title}”?</h2>
        <p className="mt-2 text-sm text-slate">
          {event.allDay ? whenLabel(event) : `${whenLabel(event).split(' · ')[0]}, ${timeRangeLabel(start, end)}`}. It’s
          removed for everyone, and from the synced Google Calendar.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={buttonClass.quiet} data-autofocus>Cancel</button>
          <button type="button" onClick={onConfirm} className={buttonClass.danger}>Delete event</button>
        </div>
      </div>
    </Dialog>
  );
}
