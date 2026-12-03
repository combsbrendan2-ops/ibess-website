import { getSupabase } from '../supabase';

/** Small key/value settings the app keeps in the app_settings table. */

export type CalendarConnection = {
  /** The Google Calendar id events sync with, or null when sync is off */
  calendarId: string | null;
  /** The Google Calendar's own time zone, read when it was connected */
  timeZone: string | null;
  calendarName: string | null;
};

export type CalendarSyncState = {
  syncToken: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
};

const CONNECTION_KEY = 'calendar.connection';
const SYNC_KEY = 'calendar.sync';

async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const { data, error } = await getSupabase().from('app_settings').select('value').eq('key', key).maybeSingle();
  if (error) throw error;
  return { ...fallback, ...((data?.value as Partial<T> | null) ?? {}) };
}

async function writeSetting(key: string, value: unknown) {
  const { error } = await getSupabase()
    .from('app_settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw error;
}

export async function getConnection(): Promise<CalendarConnection> {
  const saved = await readSetting<CalendarConnection>(CONNECTION_KEY, {
    calendarId: null,
    timeZone: null,
    calendarName: null,
  });
  // GOOGLE_CALENDAR_ID works as a default until someone picks one in the hub
  if (!saved.calendarId && process.env.GOOGLE_CALENDAR_ID) {
    return { ...saved, calendarId: process.env.GOOGLE_CALENDAR_ID.trim() };
  }
  return saved;
}

export async function setConnection(connection: CalendarConnection) {
  await writeSetting(CONNECTION_KEY, connection);
}

export async function getSyncState(): Promise<CalendarSyncState> {
  return readSetting<CalendarSyncState>(SYNC_KEY, { syncToken: null, lastSyncAt: null, lastError: null });
}

export async function setSyncState(patch: Partial<CalendarSyncState>) {
  const current = await getSyncState();
  await writeSetting(SYNC_KEY, { ...current, ...patch });
}
