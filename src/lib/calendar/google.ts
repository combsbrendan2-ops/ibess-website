/**
 * Two-way sync with one Google Calendar, through a Google Cloud service
 * account the calendar is shared with ("Make changes to events").
 *
 * - Changes made in the hub are pushed right away (and retried on the next
 *   sync if Google was unreachable).
 * - Changes made in Google Calendar are pulled with Google's incremental
 *   sync tokens, at most once a minute when someone opens the calendar, or
 *   on demand from the Calendar sync page.
 */
import { google, type calendar_v3 } from 'googleapis';
import { getSupabase } from '../supabase';
import { normalizeRRule } from './recurrence';
import { DEFAULT_TIMEZONE, icalLocal, isValidTimeZone, parseIcalValue } from './time';
import type { CalendarEventRow } from './types';
import { getConnection, getSyncState, setSyncState } from './settings';

type Credentials = { email: string; key: string };

/** Service account credentials from the environment, or null when unset. */
export function serviceAccount(): Credentials | null {
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (json) {
    try {
      const parsed = JSON.parse(json);
      if (parsed.client_email && parsed.private_key) return { email: parsed.client_email, key: parsed.private_key };
    } catch {
      console.error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
  }
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (email && key) return { email, key: key.replace(/\\n/g, '\n') };
  return null;
}

let cachedClient: { email: string; client: calendar_v3.Calendar } | null = null;

function calendarClient(): calendar_v3.Calendar | null {
  const creds = serviceAccount();
  if (!creds) return null;
  if (cachedClient?.email === creds.email) return cachedClient.client;
  const auth = new google.auth.JWT({
    email: creds.email,
    key: creds.key,
    scopes: ['https://www.googleapis.com/auth/calendar'],
  });
  const client = google.calendar({ version: 'v3', auth });
  cachedClient = { email: creds.email, client };
  return client;
}

/** The client and calendar id, when sync is set up. */
export async function activeSync() {
  const client = calendarClient();
  if (!client) return null;
  const connection = await getConnection();
  if (!connection.calendarId) return null;
  return { client, calendarId: connection.calendarId, timeZone: connection.timeZone ?? DEFAULT_TIMEZONE };
}

function statusOf(error: unknown): number | undefined {
  const e = error as { code?: number | string; status?: number; response?: { status?: number } };
  const code = Number(e?.response?.status ?? e?.status ?? e?.code);
  return Number.isFinite(code) ? code : undefined;
}

/** A sentence an admin can act on. */
export function describeGoogleError(error: unknown): string {
  const status = statusOf(error);
  const email = serviceAccount()?.email ?? 'the service account';
  if (status === 404) {
    return `Google couldn’t find that calendar. Check the calendar ID, and share the calendar with ${email}.`;
  }
  if (status === 401 || status === 403) {
    return `Google refused access. Share the calendar with ${email} and give it “Make changes to events”.`;
  }
  if (status === 429) return 'Google is rate-limiting requests. The next sync will try again.';
  const message = error instanceof Error ? error.message : String(error);
  return `Google Calendar returned an error: ${message}`;
}

// ---------------------------------------------------------------------------
// Hub -> Google
// ---------------------------------------------------------------------------

/** Exdates as iCalendar EXDATE lines, in the event's own zone. */
export function exdateLines(row: CalendarEventRow, skip: Set<string>) {
  const keys = (row.exdates ?? []).filter((k) => !skip.has(k));
  if (!keys.length) return [];
  if (row.all_day) return [`EXDATE;VALUE=DATE:${keys.map((k) => k.replace(/-/g, '')).join(',')}`];
  return [`EXDATE;TZID=${row.timezone}:${keys.map((k) => icalLocal(Date.parse(k), row.timezone)).join(',')}`];
}

async function instanceKeysOf(googleId: string | null) {
  if (!googleId) return new Set<string>();
  const { data, error } = await getSupabase()
    .from('calendar_events')
    .select('original_start')
    .eq('google_recurring_event_id', googleId)
    .is('deleted_at', null);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.original_start).filter(Boolean) as string[]);
}

async function toGoogle(row: CalendarEventRow): Promise<calendar_v3.Schema$Event> {
  const event: calendar_v3.Schema$Event = {
    summary: row.title,
    description: row.description || undefined,
    location: row.location || undefined,
    colorId: row.color ?? undefined,
    extendedProperties: { private: { hubEventId: row.id } },
  };
  if (row.all_day) {
    event.start = { date: row.start_date! };
    event.end = { date: row.end_date! };
  } else {
    event.start = { dateTime: new Date(row.start_at!).toISOString(), timeZone: row.timezone };
    event.end = { dateTime: new Date(row.end_at!).toISOString(), timeZone: row.timezone };
  }
  if (row.rrule && !row.google_recurring_event_id) {
    // Appearances changed in Google are their own rows; excluding them here would delete them there
    const skip = await instanceKeysOf(row.google_event_id);
    event.recurrence = [`RRULE:${row.rrule}`, ...exdateLines(row, skip)];
  }
  return event;
}

async function markRow(id: string, patch: Partial<CalendarEventRow>) {
  const { error } = await getSupabase().from('calendar_events').update(patch).eq('id', id);
  if (error) throw error;
}

/**
 * Send one row to Google (create, update or delete) and record the result
 * on the row. Never throws for Google errors: the row is marked instead.
 * Returns an error sentence if the push failed.
 */
export async function pushRow(row: CalendarEventRow): Promise<string | null> {
  const sync = await activeSync();
  if (!sync) return null; // stays pending until a calendar is connected
  const { client, calendarId } = sync;
  const supabase = getSupabase();

  try {
    if (row.deleted_at) {
      if (row.google_event_id) {
        try {
          await client.events.delete({ calendarId, eventId: row.google_event_id, sendUpdates: 'none' });
        } catch (error) {
          const status = statusOf(error);
          if (status !== 404 && status !== 410) throw error; // already gone is fine
        }
      }
      const { error } = await supabase.from('calendar_events').delete().eq('id', row.id);
      if (error) throw error;
      return null;
    }

    const body = await toGoogle(row);
    let googleId = row.google_event_id;
    if (googleId) {
      try {
        await client.events.update({ calendarId, eventId: googleId, requestBody: body, sendUpdates: 'none' });
      } catch (error) {
        const status = statusOf(error);
        if (status !== 404 && status !== 410) throw error;
        googleId = null; // deleted in Google meanwhile: create it again
      }
    }
    if (!googleId) {
      const created = await client.events.insert({ calendarId, requestBody: body, sendUpdates: 'none' });
      googleId = created.data.id ?? null;
    }
    await markRow(row.id, { google_event_id: googleId, sync_state: 'synced', sync_error: null });
    return null;
  } catch (error) {
    const message = describeGoogleError(error);
    console.error('Google Calendar push failed:', error);
    await markRow(row.id, { sync_state: 'error', sync_error: message }).catch(() => {});
    return message;
  }
}

// ---------------------------------------------------------------------------
// Google -> Hub
// ---------------------------------------------------------------------------

/** Parse Google's recurrence lines into our rule and exdate keys. */
export function fromRecurrence(lines: string[] | null | undefined, allDay: boolean, timeZone: string) {
  let rrule: string | null = null;
  const exdates: string[] = [];
  for (const line of lines ?? []) {
    const [head, ...rest] = line.split(':');
    const value = rest.join(':');
    const name = head.split(';')[0].toUpperCase();
    if (name === 'RRULE' && !rrule) rrule = normalizeRRule(value);
    if (name === 'EXDATE') {
      const tzid = /TZID=([^;:]+)/i.exec(head)?.[1];
      const zone = tzid && isValidTimeZone(tzid) ? tzid : timeZone;
      for (const part of value.split(',')) {
        const parsed = parseIcalValue(part, zone);
        if (!parsed) continue;
        if ('date' in parsed) exdates.push(parsed.date);
        else exdates.push(allDay ? new Date(parsed.instant).toISOString().slice(0, 10) : new Date(parsed.instant).toISOString());
      }
    }
  }
  return { rrule, exdates };
}

function originalStartKey(event: calendar_v3.Schema$Event) {
  const o = event.originalStartTime;
  if (!o) return null;
  if (o.date) return o.date;
  return o.dateTime ? new Date(o.dateTime).toISOString() : null;
}

function rowFromGoogle(event: calendar_v3.Schema$Event, calendarZone: string): Partial<CalendarEventRow> {
  const allDay = !!event.start?.date;
  const zone = [event.start?.timeZone, calendarZone].find((z) => isValidTimeZone(z)) ?? DEFAULT_TIMEZONE;
  const { rrule, exdates } = fromRecurrence(event.recurrence, allDay, zone);
  const color = event.colorId && /^(?:[1-9]|1[01])$/.test(event.colorId) ? event.colorId : null;
  const base: Partial<CalendarEventRow> = {
    title: (event.summary ?? '').slice(0, 200) || '(No title)',
    description: (event.description ?? '').slice(0, 8000),
    location: (event.location ?? '').slice(0, 300),
    color,
    timezone: zone,
    rrule,
    exdates,
    all_day: allDay,
    google_event_id: event.id ?? null,
    google_recurring_event_id: event.recurringEventId ?? null,
    original_start: originalStartKey(event),
    sync_state: 'synced',
    sync_error: null,
    deleted_at: null,
    updated_at: event.updated ?? new Date().toISOString(),
  };
  if (allDay) {
    return { ...base, start_date: event.start!.date!, end_date: event.end?.date ?? event.start!.date!, start_at: null, end_at: null };
  }
  const start = new Date(event.start?.dateTime ?? Date.now()).toISOString();
  const end = new Date(event.end?.dateTime ?? event.start?.dateTime ?? Date.now()).toISOString();
  return { ...base, start_at: start, end_at: end, start_date: null, end_date: null };
}

async function addParentExdate(parentGoogleId: string, key: string) {
  const supabase = getSupabase();
  const { data: parent, error } = await supabase
    .from('calendar_events')
    .select('id, exdates')
    .eq('google_event_id', parentGoogleId)
    .maybeSingle();
  if (error) throw error;
  if (!parent || (parent.exdates ?? []).includes(key)) return;
  await markRow(parent.id, { exdates: [...(parent.exdates ?? []), key] });
}

/** Apply one changed Google event to the database. */
async function applyRemote(event: calendar_v3.Schema$Event, calendarZone: string) {
  const supabase = getSupabase();
  if (!event.id) return;
  const { data: existing, error } = await supabase
    .from('calendar_events')
    .select('id, sync_state, deleted_at')
    .eq('google_event_id', event.id)
    .maybeSingle();
  if (error) throw error;

  // A change made in the hub that hasn't reached Google yet wins
  const localPending = existing && existing.sync_state !== 'synced';

  if (event.status === 'cancelled') {
    if (event.recurringEventId) {
      const key = originalStartKey(event);
      if (key) await addParentExdate(event.recurringEventId, key);
    }
    if (existing && !localPending) {
      await supabase.from('calendar_events').delete().eq('id', existing.id);
    }
    if (!event.recurringEventId) {
      // The whole series is gone, along with its changed appearances
      await supabase.from('calendar_events').delete().eq('google_recurring_event_id', event.id);
    }
    return;
  }

  if (localPending) return;
  const fields = rowFromGoogle(event, calendarZone);

  // Google leaves changed appearances out of EXDATE; keep them hidden on the series here
  if (fields.rrule) {
    const changed = await instanceKeysOf(event.id);
    fields.exdates = [...new Set([...(fields.exdates ?? []), ...changed])];
  }

  if (event.recurringEventId && fields.original_start) {
    await addParentExdate(event.recurringEventId, fields.original_start);
  }

  if (existing) {
    const { error: updateError } = await supabase.from('calendar_events').update(fields).eq('id', existing.id);
    if (updateError) throw updateError;
    return;
  }

  // An event created in the hub whose Google id we never stored
  const hubId = event.extendedProperties?.private?.hubEventId;
  if (hubId && /^[0-9a-f-]{36}$/i.test(hubId)) {
    const { data: mine } = await supabase.from('calendar_events').select('id').eq('id', hubId).maybeSingle();
    if (mine) {
      await supabase.from('calendar_events').update(fields).eq('id', hubId);
      return;
    }
  }

  const { error: insertError } = await supabase
    .from('calendar_events')
    .insert({ ...fields, created_by: event.creator?.email ?? 'Google Calendar', updated_by: 'Google Calendar' });
  if (insertError) throw insertError;
}

async function pullChanges(client: calendar_v3.Calendar, calendarId: string, calendarZone: string) {
  const state = await getSyncState();
  let syncToken = state.syncToken;
  const events: calendar_v3.Schema$Event[] = [];
  let nextSyncToken: string | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    events.length = 0;
    let pageToken: string | undefined;
    try {
      do {
        const res = await client.events.list({
          calendarId,
          pageToken,
          maxResults: 250,
          singleEvents: false,
          showDeleted: !!syncToken,
          ...(syncToken ? { syncToken } : {}),
        });
        events.push(...(res.data.items ?? []));
        pageToken = res.data.nextPageToken ?? undefined;
        nextSyncToken = res.data.nextSyncToken ?? null;
      } while (pageToken);
      break;
    } catch (error) {
      if (statusOf(error) === 410 && syncToken) {
        syncToken = null; // token expired: start over with a full sync
        continue;
      }
      throw error;
    }
  }

  // Series before their changed appearances, so exdates find their parent
  events.sort((a, b) => Number(!!a.recurringEventId) - Number(!!b.recurringEventId));
  for (const event of events) await applyRemote(event, calendarZone);
  await setSyncState({ syncToken: nextSyncToken });
  return events.length;
}

let running: Promise<SyncResult> | null = null;

export type SyncResult = { ok: boolean; pushed: number; pulled: number; error: string | null };

/**
 * Push everything waiting, then pull what changed in Google.
 * `maxAgeMs` skips the sync when the last one is newer than that.
 */
export async function syncCalendar({ maxAgeMs = 0 }: { maxAgeMs?: number } = {}): Promise<SyncResult> {
  const sync = await activeSync();
  if (!sync) return { ok: false, pushed: 0, pulled: 0, error: null };
  if (maxAgeMs > 0) {
    const state = await getSyncState();
    if (state.lastSyncAt && Date.now() - Date.parse(state.lastSyncAt) < maxAgeMs) {
      return { ok: true, pushed: 0, pulled: 0, error: null };
    }
  }
  if (running) return running;

  running = (async () => {
    // Claim this sync window first, so parallel page loads don't all sync
    await setSyncState({ lastSyncAt: new Date().toISOString() });
    let pushed = 0;
    let firstError: string | null = null;
    try {
      const { data: waiting, error } = await getSupabase()
        .from('calendar_events')
        .select('*')
        .neq('sync_state', 'synced')
        .order('google_recurring_event_id', { ascending: true, nullsFirst: true })
        .limit(200);
      if (error) throw error;
      for (const row of (waiting ?? []) as CalendarEventRow[]) {
        const failed = await pushRow(row);
        if (failed) firstError ??= failed;
        else pushed++;
      }
      const pulled = await pullChanges(sync.client, sync.calendarId, sync.timeZone);
      await setSyncState({ lastError: firstError });
      return { ok: !firstError, pushed, pulled, error: firstError };
    } catch (error) {
      const message = describeGoogleError(error);
      console.error('Google Calendar sync failed:', error);
      await setSyncState({ lastError: message }).catch(() => {});
      return { ok: false, pushed, pulled: 0, error: message };
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Check a calendar id works for the service account. Returns its name and zone. */
export async function inspectCalendar(calendarId: string) {
  const client = calendarClient();
  if (!client) throw new Error('Set the service account credentials in the environment first.');
  // Proves read access. Write access shows up on the first push, as a sync error naming the fix.
  const res = await client.calendars.get({ calendarId });
  return { name: res.data.summary ?? calendarId, timeZone: res.data.timeZone ?? DEFAULT_TIMEZONE };
}
