import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { can } from '@/lib/roles';
import { DAY_MS } from '@/lib/calendar/time';
import { cleanEventInput } from '@/lib/calendar/events';
import { createEvent, listOccurrences } from '@/lib/calendar/store';
import { syncCalendar } from '@/lib/calendar/google';
import { getConnection } from '@/lib/calendar/settings';

const MAX_RANGE_DAYS = 120;

/** Events overlapping ?from=&to= (ISO instants), for anyone in the hub. */
export async function GET(request: Request) {
  const guard = await requireUser('view.calendar');
  if (guard.response) return guard.response;

  const url = new URL(request.url);
  const from = Date.parse(url.searchParams.get('from') ?? '');
  const to = Date.parse(url.searchParams.get('to') ?? '');
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return badRequest('Ask for a date range.');
  if (to - from > MAX_RANGE_DAYS * DAY_MS) return badRequest(`Ask for at most ${MAX_RANGE_DAYS} days at a time.`);

  try {
    // Pick up changes made in Google Calendar, at most once a minute
    await syncCalendar({ maxAgeMs: 60_000 }).catch((error) => console.error('Calendar sync failed:', error));
    const [events, connection] = await Promise.all([listOccurrences(from, to), getConnection()]);
    return NextResponse.json({
      events,
      canEdit: can(guard.user.permissions, 'calendar.edit'),
      // Lets members add the synced Google Calendar to their own (if they can see it)
      subscribeUrl: connection.calendarId
        ? `https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(connection.calendarId)}`
        : null,
    });
  } catch (error) {
    return serverError(error);
  }
}

/** Create an event. */
export async function POST(request: Request) {
  const guard = await requireUser('calendar.edit');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => null);
  const cleaned = cleanEventInput(body);
  if (cleaned.error !== undefined) return badRequest(cleaned.error);

  try {
    const result = await createEvent(cleaned.fields, user.email);
    await audit(user.email, 'calendar.event_created', 'calendar_event', result.id!, { title: cleaned.fields.title });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
