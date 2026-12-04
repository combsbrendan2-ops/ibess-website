import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { isAlumni, type AlumniOverride } from './alumni';
import { getTeam, loadTeamDetail } from './teams-db';
import type { Poll, Responses } from './polls';

const COLUMNS = 'id, title, description, dates, start_hour, end_hour, time_zone, team_id, closed, created_at';

const toPoll = (row: Record<string, unknown>): Poll => ({
  id: String(row.id),
  title: String(row.title ?? ''),
  description: String(row.description ?? ''),
  dates: ((row.dates as string[] | null) ?? []).map(String).sort(),
  startHour: Number(row.start_hour),
  endHour: Number(row.end_hour),
  timeZone: String(row.time_zone ?? 'America/Detroit'),
  teamId: row.team_id ? String(row.team_id) : null,
  closed: !!row.closed,
  createdAt: String(row.created_at ?? ''),
});

export type PollSummary = Poll & { invited: number; responded: number; mine: { invited: boolean; responded: boolean } };

/** Polls someone can open: the ones they're assigned, or all of them for a poll manager. */
export async function listPolls(email: string, canManage: boolean, supabase: SupabaseClient = getSupabase()): Promise<PollSummary[]> {
  const [pollsRes, inviteesRes, responsesRes] = await Promise.all([
    supabase.from('meeting_polls').select(COLUMNS).order('created_at', { ascending: false }),
    supabase.from('meeting_poll_invitees').select('poll_id, email'),
    supabase.from('meeting_poll_responses').select('poll_id, email'),
  ]);
  for (const res of [pollsRes, inviteesRes, responsesRes]) if (res.error) throw res.error;

  const invited = new Map<string, Set<string>>();
  for (const r of inviteesRes.data ?? []) invited.set(r.poll_id, (invited.get(r.poll_id) ?? new Set()).add(r.email));
  const responded = new Map<string, Set<string>>();
  for (const r of responsesRes.data ?? []) responded.set(r.poll_id, (responded.get(r.poll_id) ?? new Set()).add(r.email));

  return (pollsRes.data ?? [])
    .map((row) => {
      const poll = toPoll(row);
      const inv = invited.get(poll.id) ?? new Set<string>();
      const resp = responded.get(poll.id) ?? new Set<string>();
      return {
        ...poll,
        invited: inv.size,
        responded: [...resp].filter((e) => inv.has(e)).length,
        mine: { invited: inv.has(email), responded: resp.has(email) },
      };
    })
    .filter((p) => canManage || p.mine.invited);
}

/** A poll, if it exists and this person is assigned to it (or manages polls). */
export async function getPoll(id: string, email: string, canManage: boolean, supabase: SupabaseClient = getSupabase()) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase.from('meeting_polls').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (!canManage) {
    const { data: invite, error: inviteError } = await supabase
      .from('meeting_poll_invitees')
      .select('email')
      .eq('poll_id', id)
      .eq('email', email)
      .maybeSingle();
    if (inviteError) throw inviteError;
    if (!invite) return null;
  }
  return toPoll(data);
}

export type PollPerson = { email: string; name: string; responded: boolean };

/** Everyone assigned to a poll, who has answered, and the answers. */
export async function loadPollPeople(pollId: string, supabase: SupabaseClient = getSupabase()) {
  const [inviteesRes, responsesRes] = await Promise.all([
    supabase.from('meeting_poll_invitees').select('email').eq('poll_id', pollId),
    supabase.from('meeting_poll_responses').select('email, slots').eq('poll_id', pollId),
  ]);
  if (inviteesRes.error) throw inviteesRes.error;
  if (responsesRes.error) throw responsesRes.error;
  const emails = (inviteesRes.data ?? []).map((r) => r.email as string);
  const { data: roster, error } = emails.length
    ? await supabase.from('roster').select('email, name').in('email', emails)
    : { data: [], error: null };
  if (error) throw error;
  const names = new Map((roster ?? []).map((r) => [r.email as string, (r.name as string) || '']));

  const invitedSet = new Set(emails);
  const responses: Responses = {};
  for (const r of responsesRes.data ?? []) if (invitedSet.has(r.email)) responses[r.email as string] = (r.slots as string[]) ?? [];

  const people: PollPerson[] = emails
    .map((email) => ({ email, name: names.get(email) || email, responded: email in responses }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { people, responses };
}

export async function getResponse(pollId: string, email: string, supabase: SupabaseClient = getSupabase()) {
  const { data, error } = await supabase.from('meeting_poll_responses').select('slots').eq('poll_id', pollId).eq('email', email).maybeSingle();
  if (error) throw error;
  return data ? ((data.slots as string[]) ?? []) : null;
}

/** The weekly pattern remembered from someone's earlier answers. */
export async function getDefaults(email: string, supabase: SupabaseClient = getSupabase()): Promise<string[] | null> {
  const { data, error } = await supabase.from('member_availability_defaults').select('slots').eq('email', email).maybeSingle();
  if (error) throw error;
  return data ? ((data.slots as string[]) ?? []) : null;
}

export async function saveDefaults(email: string, slots: string[], supabase: SupabaseClient = getSupabase()) {
  const { error } = await supabase
    .from('member_availability_defaults')
    .upsert({ email, slots, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function forgetDefaults(email: string, supabase: SupabaseClient = getSupabase()) {
  const { error } = await supabase.from('member_availability_defaults').delete().eq('email', email);
  if (error) throw error;
}

export async function saveResponse(pollId: string, email: string, slots: string[], supabase: SupabaseClient = getSupabase()) {
  const { error } = await supabase
    .from('meeting_poll_responses')
    .upsert({ poll_id: pollId, email, slots, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/**
 * Turn "a team, some emails, or everyone" into roster emails.
 * Returns the emails not on the roster as `unknown` so the caller can say so.
 */
export async function resolveInvitees(
  input: { teamId?: string | null; emails?: string[]; everyone?: boolean },
  supabase: SupabaseClient = getSupabase()
): Promise<{ error: string } | { emails: string[]; unknown: string[] }> {
  const found = new Set<string>();
  if (input.teamId) {
    const team = await getTeam(input.teamId, supabase);
    if (!team) return { error: 'That team no longer exists.' };
    for (const m of (await loadTeamDetail(team, supabase)).members) found.add(m.email);
  }
  if (input.everyone) {
    const { data, error } = await supabase.from('roster').select('email, grad_year, alumni_override');
    if (error) throw error;
    const now = new Date();
    for (const r of data ?? []) {
      if (!isAlumni(r.grad_year ?? null, (r.alumni_override as AlumniOverride | null) ?? null, now)) found.add(r.email as string);
    }
  }
  const unknown: string[] = [];
  const extra = [...new Set((input.emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (extra.length) {
    const { data, error } = await supabase.from('roster').select('email').in('email', extra);
    if (error) throw error;
    const onRoster = new Set((data ?? []).map((r) => r.email as string));
    for (const e of extra) {
      if (onRoster.has(e)) found.add(e);
      else unknown.push(e);
    }
  }
  return { emails: [...found], unknown };
}

export async function addInvitees(pollId: string, emails: string[], supabase: SupabaseClient = getSupabase()) {
  if (emails.length === 0) return;
  const { error } = await supabase
    .from('meeting_poll_invitees')
    .upsert(emails.map((email) => ({ poll_id: pollId, email })), { onConflict: 'poll_id,email', ignoreDuplicates: true });
  if (error) throw error;
}
