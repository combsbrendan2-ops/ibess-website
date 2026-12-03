import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { cleanEventInput, occurrenceKey } from '@/lib/calendar/events';
import { deleteEvent, getEvent, updateEvent } from '@/lib/calendar/store';
import type { EditScope } from '@/lib/calendar/types';

function scopeOf(value: unknown): EditScope {
  return value === 'this' || value === 'following' ? value : 'all';
}

const gone = () => NextResponse.json({ error: 'That event no longer exists. Refresh the calendar.' }, { status: 404 });

/**
 * Change an event. Body: { event, scope?, occurrence? }. For repeating
 * events, `occurrence` is the appearance that was edited.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('calendar.edit');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => null);
  const cleaned = cleanEventInput(body?.event);
  if (cleaned.error !== undefined) return badRequest(cleaned.error);

  try {
    const row = await getEvent(id);
    if (!row) return gone();
    const occurrence = row.rrule && body?.occurrence ? occurrenceKey(String(body.occurrence), row.all_day) : null;
    if (row.rrule && body?.occurrence && !occurrence) return badRequest('That date isn’t part of this event.');
    const scope = scopeOf(body?.scope);
    const result = await updateEvent(row, cleaned.fields, scope, occurrence, user.email);
    await audit(user.email, 'calendar.event_updated', 'calendar_event', id, {
      title: cleaned.fields.title,
      ...(row.rrule ? { scope, occurrence } : {}),
    });
    return NextResponse.json(result);
  } catch (error) {
    return serverError(error);
  }
}

/** Delete an event. ?scope=this|following|all&occurrence= for repeating events. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('calendar.edit');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;
  const url = new URL(request.url);

  try {
    const row = await getEvent(id);
    if (!row) return gone();
    const raw = url.searchParams.get('occurrence');
    const occurrence = row.rrule && raw ? occurrenceKey(raw, row.all_day) : null;
    const scope = scopeOf(url.searchParams.get('scope'));
    const result = await deleteEvent(row, scope, occurrence, user.email);
    await audit(user.email, 'calendar.event_deleted', 'calendar_event', id, {
      title: row.title,
      ...(row.rrule ? { scope, occurrence } : {}),
    });
    return NextResponse.json(result);
  } catch (error) {
    return serverError(error);
  }
}
