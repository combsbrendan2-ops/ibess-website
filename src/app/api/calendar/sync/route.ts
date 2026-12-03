import { NextResponse } from 'next/server';
import { requireUser, serverError } from '@/lib/session';
import { syncCalendar } from '@/lib/calendar/google';

/** Sync with Google Calendar now. */
export async function POST() {
  const guard = await requireUser('calendar.manage');
  if (guard.response) return guard.response;
  try {
    return NextResponse.json(await syncCalendar());
  } catch (error) {
    return serverError(error);
  }
}
