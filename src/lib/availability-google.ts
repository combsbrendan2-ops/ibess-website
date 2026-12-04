/**
 * Reading when members are busy, through Google's free/busy API. Each member
 * grants the single scope below themselves; we keep their refresh token
 * (encrypted) and never read event titles or details.
 */
import { google } from 'googleapis';
import { getSupabase } from './supabase';
import { decryptToken, encryptToken } from './token-crypto';
import type { Interval } from './availability';

export const FREEBUSY_SCOPE = 'https://www.googleapis.com/auth/calendar.freebusy';

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export function redirectUri() {
  const base = (process.env.NEXTAUTH_URL || 'http://localhost:3001').replace(/\/$/, '');
  return `${base}/api/availability/callback`;
}

export function oauthClient() {
  return new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, redirectUri());
}

export async function saveLink(email: string, refreshToken: string) {
  const { error } = await getSupabase()
    .from('member_calendar_links')
    .upsert({ email, refresh_token: encryptToken(refreshToken), connected_at: new Date().toISOString() });
  if (error) throw error;
}

export async function getLink(email: string) {
  const { data, error } = await getSupabase()
    .from('member_calendar_links')
    .select('connected_at')
    .eq('email', email)
    .maybeSingle();
  if (error) throw error;
  return data ? { connectedAt: data.connected_at as string } : null;
}

/** Forget a member's connection and ask Google to revoke the token. */
export async function removeLink(email: string) {
  const supabase = getSupabase();
  const { data } = await supabase.from('member_calendar_links').select('refresh_token').eq('email', email).maybeSingle();
  const { error } = await supabase.from('member_calendar_links').delete().eq('email', email);
  if (error) throw error;
  if (data?.refresh_token) {
    try {
      await oauthClient().revokeToken(decryptToken(data.refresh_token as string));
    } catch (revokeError) {
      console.warn('Could not revoke a calendar token with Google:', revokeError);
    }
  }
}

export type BusyResult = {
  busy: Record<string, Interval[]>;
  /** People who haven't connected a calendar. */
  notConnected: string[];
  /** Connected people Google wouldn't answer for (e.g. they revoked access). */
  failed: string[];
};

/** Busy intervals for each person between two instants. */
export async function fetchBusy(emails: string[], from: number, to: number): Promise<BusyResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('member_calendar_links')
    .select('email, refresh_token')
    .in('email', emails);
  if (error) throw error;
  const links = new Map((data ?? []).map((r) => [r.email as string, r.refresh_token as string]));

  const result: BusyResult = { busy: {}, notConnected: emails.filter((e) => !links.has(e)), failed: [] };
  await Promise.all(
    [...links].map(async ([email, stored]) => {
      try {
        const auth = oauthClient();
        auth.setCredentials({ refresh_token: decryptToken(stored) });
        const calendar = google.calendar({ version: 'v3', auth });
        const res = await calendar.freebusy.query({
          requestBody: { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id: 'primary' }] },
        });
        const calendarResult = res.data.calendars?.primary;
        if (calendarResult?.errors?.length) throw new Error(calendarResult.errors[0].reason ?? 'calendar error');
        result.busy[email] = (calendarResult?.busy ?? [])
          .filter((b) => b.start && b.end)
          .map((b) => ({ start: Date.parse(b.start as string), end: Date.parse(b.end as string) }));
      } catch (queryError) {
        const message = String((queryError as { message?: string })?.message ?? queryError);
        console.warn('Free/busy lookup failed for a member:', message);
        // Access revoked in their Google account: drop the dead link so they can reconnect
        if (/invalid_grant/.test(message)) await supabase.from('member_calendar_links').delete().eq('email', email);
        result.failed.push(email);
      }
    })
  );
  return result;
}
