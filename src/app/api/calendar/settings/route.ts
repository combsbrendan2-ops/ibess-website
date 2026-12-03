import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { getConnection, getSyncState, setConnection, setSyncState } from '@/lib/calendar/settings';
import { describeGoogleError, inspectCalendar, serviceAccount, syncCalendar } from '@/lib/calendar/google';
import { countPending, resetGoogleLinks } from '@/lib/calendar/store';
import type { CalendarSyncStatus } from '@/lib/calendar/types';

async function status(): Promise<CalendarSyncStatus> {
  const [connection, state, pendingEvents] = await Promise.all([getConnection(), getSyncState(), countPending()]);
  const account = serviceAccount();
  return {
    credentialsSet: !!account,
    serviceAccountEmail: account?.email ?? null,
    calendarId: connection.calendarId,
    calendarUrl: connection.calendarId
      ? `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(connection.calendarId)}`
      : null,
    lastSyncAt: state.lastSyncAt,
    lastError: state.lastError,
    pendingEvents,
  };
}

/** Sync setup and health. */
export async function GET() {
  const guard = await requireUser('calendar.manage');
  if (guard.response) return guard.response;
  try {
    return NextResponse.json(await status());
  } catch (error) {
    return serverError(error);
  }
}

/**
 * Connect a Google Calendar ({ calendarId }) or stop syncing ({ calendarId: null }).
 * Connecting sends every hub event to the calendar and brings its events in.
 */
export async function PUT(request: Request) {
  const guard = await requireUser('calendar.manage');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const raw = typeof body.calendarId === 'string' ? body.calendarId.trim() : '';
  if (raw.length > 300) return badRequest('That doesn’t look like a calendar ID.');

  try {
    const current = await getConnection();
    if (!raw) {
      await setConnection({ calendarId: null, timeZone: null, calendarName: null });
      await resetGoogleLinks();
      await setSyncState({ syncToken: null, lastError: null, lastSyncAt: null });
      await audit(user.email, 'calendar.disconnected', 'calendar', current.calendarId ?? '');
      return NextResponse.json({ status: await status(), sync: null });
    }

    if (!serviceAccount()) {
      return badRequest('Add the Google service account credentials to the server environment first (see the README).');
    }
    let info: { name: string; timeZone: string };
    try {
      info = await inspectCalendar(raw);
    } catch (error) {
      return badRequest(describeGoogleError(error));
    }

    if (raw !== current.calendarId) {
      await resetGoogleLinks();
      await setSyncState({ syncToken: null, lastError: null, lastSyncAt: null });
    }
    await setConnection({ calendarId: raw, timeZone: info.timeZone, calendarName: info.name });
    await audit(user.email, 'calendar.connected', 'calendar', raw, { name: info.name });
    const sync = await syncCalendar();
    return NextResponse.json({ status: await status(), sync, name: info.name });
  } catch (error) {
    return serverError(error);
  }
}
