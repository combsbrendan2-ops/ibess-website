import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { isAlumni, type AlumniOverride } from './alumni';
import { normalizeQuestions } from './onboarding-flow';
import type { DirectoryPerson, DirectorySettings, Experience, MemberProfile, QuestionKey, RequiredField, SkipMode } from './types';

const BUCKET = 'headshots';

export type RosterRow = { email: string; name: string | null; grad_year: number | null; alumni_override: string | null };
export type UserRow = { email: string; name: string | null; image: string | null };
export type ProfileRow = {
  email: string;
  photo_path?: string | null;
  majors?: string[] | null;
  major_other?: string | null;
  clubs?: string[] | null;
  field_interests?: string[] | null;
  field_other?: string | null;
  linkedin_url?: string | null;
  show_email?: boolean | null;
  show_linkedin?: boolean | null;
  hidden?: boolean | null;
};
export type ExperienceRow = {
  id: string;
  email: string;
  kind: string;
  company: string;
  role: string | null;
  term: string | null;
  is_current: boolean | null;
  sort_order: number | null;
};

export type DirectoryRows = {
  roster: RosterRow[];
  users: UserRow[];
  profiles: ProfileRow[];
  experiences: ExperienceRow[];
};

const PROFILE_COLUMNS =
  'email, photo_path, majors, major_other, clubs, field_interests, field_other, linkedin_url, show_email, show_linkedin, hidden';
const EXPERIENCE_COLUMNS = 'id, email, kind, company, role, term, is_current, sort_order';

/** Public URL of an uploaded headshot, or null when there isn't one. */
export function publicPhotoUrl(path: string | null): string | null {
  if (!path) return null;
  return getSupabase().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Join the rows into directory people. Pure, so it can be tested without a database.
 * Name: users.name, else roster.name, else the email. Photo: the uploaded
 * headshot, else the Google image.
 */
export function assembleDirectory(
  rows: DirectoryRows,
  photoUrl: (path: string) => string = (path) => publicPhotoUrl(path) ?? '',
  now: Date = new Date(),
): DirectoryPerson[] {
  const users = new Map(rows.users.map((u) => [u.email, u]));
  const profiles = new Map(rows.profiles.map((p) => [p.email, p]));
  const experiences = new Map<string, ExperienceRow[]>();
  for (const e of rows.experiences) {
    const list = experiences.get(e.email) ?? [];
    list.push(e);
    experiences.set(e.email, list);
  }

  const people = rows.roster.map((r): DirectoryPerson => {
    const user = users.get(r.email);
    const profile = profiles.get(r.email);
    const override: AlumniOverride | null =
      r.alumni_override === 'alumni' || r.alumni_override === 'member' ? r.alumni_override : null;
    const gradYear = r.grad_year ?? null;
    const exps: Experience[] = (experiences.get(r.email) ?? [])
      .slice()
      .sort((a, b) => Number(!!b.is_current) - Number(!!a.is_current) || (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((e) => ({
        id: e.id,
        kind: e.kind === 'internship' ? 'internship' : 'job',
        company: e.company,
        role: e.role ?? '',
        term: e.term ?? '',
        is_current: !!e.is_current,
      }));
    return {
      email: r.email,
      name: user?.name || r.name || r.email,
      photo_url: profile?.photo_path ? photoUrl(profile.photo_path) : user?.image || null,
      has_uploaded_photo: !!profile?.photo_path,
      grad_year: gradYear,
      alumni: isAlumni(gradYear, override, now),
      alumni_override: override,
      hidden: !!profile?.hidden,
      majors: profile?.majors ?? [],
      major_other: profile?.major_other ?? '',
      clubs: profile?.clubs ?? [],
      field_interests: profile?.field_interests ?? [],
      field_other: profile?.field_other ?? '',
      linkedin_url: profile?.linkedin_url ?? '',
      show_email: profile?.show_email ?? true,
      show_linkedin: profile?.show_linkedin ?? true,
      experiences: exps,
    };
  });

  const byName = (a: DirectoryPerson, b: DirectoryPerson) => a.name.localeCompare(b.name);
  const members = people
    .filter((p) => !p.alumni)
    .sort((a, b) => {
      if (a.grad_year !== b.grad_year) {
        if (a.grad_year === null) return 1;
        if (b.grad_year === null) return -1;
        return a.grad_year - b.grad_year;
      }
      return byName(a, b);
    });
  const alumni = people
    .filter((p) => p.alumni)
    .sort((a, b) => {
      if (a.grad_year !== b.grad_year) {
        if (a.grad_year === null) return 1;
        if (b.grad_year === null) return -1;
        return b.grad_year - a.grad_year;
      }
      return byName(a, b);
    });
  return [...members, ...alumni];
}

/** Everyone on the roster with their profile, unredacted. Redact before sending to a member. */
export async function listDirectory(): Promise<DirectoryPerson[]> {
  const supabase = getSupabase();
  const [rosterRes, usersRes, profilesRes, expRes] = await Promise.all([
    supabase.from('roster').select('email, name, grad_year, alumni_override').range(0, 9999),
    supabase.from('users').select('email, name, image').range(0, 9999),
    supabase.from('member_profiles').select(PROFILE_COLUMNS).range(0, 9999),
    supabase
      .from('member_experiences')
      .select(EXPERIENCE_COLUMNS)
      .order('is_current', { ascending: false })
      .order('sort_order', { ascending: true })
      .range(0, 9999),
  ]);
  for (const res of [rosterRes, usersRes, profilesRes, expRes]) if (res.error) throw res.error;
  const rosterEmails = new Set((rosterRes.data ?? []).map((r) => r.email));
  return assembleDirectory({
    roster: rosterRes.data ?? [],
    users: (usersRes.data ?? []).filter((u) => rosterEmails.has(u.email)),
    profiles: profilesRes.data ?? [],
    experiences: expRes.data ?? [],
  });
}

/** One person's directory entry, or null when they aren't on the roster. */
export async function loadProfile(email: string): Promise<DirectoryPerson | null> {
  const supabase = getSupabase();
  const [rosterRes, userRes, profileRes, expRes] = await Promise.all([
    supabase.from('roster').select('email, name, grad_year, alumni_override').eq('email', email).maybeSingle(),
    supabase.from('users').select('email, name, image').eq('email', email).maybeSingle(),
    supabase.from('member_profiles').select(PROFILE_COLUMNS).eq('email', email).maybeSingle(),
    supabase
      .from('member_experiences')
      .select(EXPERIENCE_COLUMNS)
      .eq('email', email)
      .order('is_current', { ascending: false })
      .order('sort_order', { ascending: true }),
  ]);
  for (const res of [rosterRes, userRes, profileRes, expRes]) if (res.error) throw res.error;
  if (!rosterRes.data) return null;
  const [person] = assembleDirectory({
    roster: [rosterRes.data],
    users: userRes.data ? [userRes.data] : [],
    profiles: profileRes.data ? [profileRes.data] : [],
    experiences: expRes.data ?? [],
  });
  return person ?? null;
}

/**
 * Save a profile: upsert the profile row, replace the experiences, and update
 * roster fields that were given. Photo and hidden are left alone unless `hidden` is passed.
 */
export async function saveProfile(
  email: string,
  profile: MemberProfile,
  extra: { grad_year?: number | null; hidden?: boolean; alumni_override?: AlumniOverride | null } = {},
): Promise<void> {
  const supabase = getSupabase();

  const { data: existing, error: findError } = await supabase
    .from('member_profiles')
    .select('completed_at')
    .eq('email', email)
    .maybeSingle();
  if (findError) throw findError;

  const now = new Date().toISOString();
  const row: Record<string, unknown> = {
    email,
    majors: profile.majors,
    major_other: profile.major_other,
    clubs: profile.clubs,
    field_interests: profile.field_interests,
    field_other: profile.field_other,
    linkedin_url: profile.linkedin_url,
    show_email: profile.show_email,
    show_linkedin: profile.show_linkedin,
    completed_at: existing?.completed_at ?? now,
    updated_at: now,
  };
  if (extra.hidden !== undefined) row.hidden = extra.hidden;
  const { error: upsertError } = await supabase.from('member_profiles').upsert(row, { onConflict: 'email' });
  if (upsertError) throw upsertError;

  const { error: deleteError } = await supabase.from('member_experiences').delete().eq('email', email);
  if (deleteError) throw deleteError;
  if (profile.experiences.length) {
    const { error: insertError } = await supabase.from('member_experiences').insert(
      profile.experiences.map((e, i) => ({
        email,
        kind: e.kind,
        company: e.company,
        role: e.role,
        term: e.term,
        is_current: e.is_current,
        sort_order: i,
      })),
    );
    if (insertError) throw insertError;
  }

  const rosterUpdate: Record<string, unknown> = {};
  if (extra.grad_year !== undefined) rosterUpdate.grad_year = extra.grad_year;
  if (extra.alumni_override !== undefined) rosterUpdate.alumni_override = extra.alumni_override;
  if (Object.keys(rosterUpdate).length) {
    const { error } = await supabase.from('roster').update(rosterUpdate).eq('email', email);
    if (error) throw error;
  }
}

/**
 * Update only hidden / alumni_override / grad_year, leaving the profile fields,
 * experiences and completed_at alone.
 */
export async function saveMemberStatus(
  email: string,
  extra: { grad_year?: number | null; hidden?: boolean; alumni_override?: AlumniOverride | null },
): Promise<void> {
  const supabase = getSupabase();
  if (extra.hidden !== undefined) {
    const { error } = await supabase
      .from('member_profiles')
      .upsert({ email, hidden: extra.hidden, updated_at: new Date().toISOString() }, { onConflict: 'email' });
    if (error) throw error;
  }
  const rosterUpdate: Record<string, unknown> = {};
  if (extra.grad_year !== undefined) rosterUpdate.grad_year = extra.grad_year;
  if (extra.alumni_override !== undefined) rosterUpdate.alumni_override = extra.alumni_override;
  if (Object.keys(rosterUpdate).length) {
    const { error } = await supabase.from('roster').update(rosterUpdate).eq('email', email);
    if (error) throw error;
  }
}

const MODES: DirectorySettings['onboarding_mode'][] = ['nudge', 'required', 'optional'];
const SKIP: SkipMode[] = ['optional', 'any', 'none'];

export async function loadSettings(): Promise<DirectorySettings> {
  const { data, error } = await getSupabase()
    .from('directory_settings')
    .select('onboarding_mode, required_fields, onboarding_questions, onboarding_skip_mode')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw error;
  const mode = data?.onboarding_mode as DirectorySettings['onboarding_mode'] | undefined;
  const skip = data?.onboarding_skip_mode as SkipMode | undefined;
  return {
    onboarding_mode: mode && MODES.includes(mode) ? mode : 'nudge',
    required_fields: (data?.required_fields as RequiredField[] | undefined) ?? ['photo', 'majors', 'grad_year'],
    onboarding_questions: normalizeQuestions(data?.onboarding_questions),
    onboarding_skip_mode: skip && SKIP.includes(skip) ? skip : 'optional',
  };
}

/** Writes only the settings given, leaving the rest as they are. */
export async function saveSettings(s: Partial<DirectorySettings>): Promise<void> {
  const row: Record<string, unknown> = { id: 1 };
  for (const k of ['onboarding_mode', 'required_fields', 'onboarding_questions', 'onboarding_skip_mode'] as const) {
    if (s[k] !== undefined) row[k] = s[k];
  }
  const { error } = await getSupabase().from('directory_settings').upsert(row, { onConflict: 'id' });
  if (error) throw error;
}

/** When the person finished onboarding (null if not yet) and the flow questions they've answered or skipped. */
export async function loadOnboardingState(email: string): Promise<{ onboarded_at: string | null; seen: string[] }> {
  const { data, error } = await getSupabase()
    .from('member_profiles')
    .select('onboarded_at, onboarding_seen')
    .eq('email', email)
    .maybeSingle();
  if (error) throw error;
  return { onboarded_at: (data?.onboarded_at as string | null) ?? null, seen: (data?.onboarding_seen as string[] | null) ?? [] };
}

/** Records a flow question as answered or skipped, so a refresh doesn't ask it again. */
export async function markSeen(email: string, key: QuestionKey): Promise<void> {
  const { seen } = await loadOnboardingState(email);
  if (seen.includes(key)) return;
  const { error } = await getSupabase()
    .from('member_profiles')
    .upsert({ email, onboarding_seen: [...seen, key] }, { onConflict: 'email' });
  if (error) throw error;
}

/** Marks the flow finished. Keeps the first finish time. */
export async function markOnboarded(email: string): Promise<void> {
  const { onboarded_at } = await loadOnboardingState(email);
  if (onboarded_at) return;
  const { error } = await getSupabase()
    .from('member_profiles')
    .upsert({ email, onboarded_at: new Date().toISOString() }, { onConflict: 'email' });
  if (error) throw error;
}

const PHOTO_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** First 16 hex characters of the email's sha256: a stable folder name that doesn't expose the email. */
export function emailHash(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 16);
}

/** Bucket-relative key for a new headshot, e.g. `3f2a.../<uuid>.jpg`. */
export function photoObjectKey(email: string, contentType: string, id: string = randomUUID()): string {
  return `${emailHash(email)}/${id}.${PHOTO_EXT[contentType] ?? 'jpg'}`;
}

async function currentPhotoPath(supabase: SupabaseClient, email: string): Promise<string | null> {
  const { data, error } = await supabase.from('member_profiles').select('photo_path').eq('email', email).maybeSingle();
  if (error) throw error;
  return (data?.photo_path as string | null | undefined) ?? null;
}

/** Best effort: a leftover object is harmless, so a failed removal is logged, not thrown. */
async function removeObject(supabase: SupabaseClient, path: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) console.error(`Could not remove headshot ${path}:`, error);
}

/**
 * Store a new headshot and return its public URL. Order matters so nothing is
 * lost or orphaned: upload the new object, point the profile at it, and only then
 * remove the previous object. If the profile update fails, the new object is removed.
 */
export async function savePhoto(
  email: string,
  bytes: Buffer,
  contentType: string,
  supabase: SupabaseClient = getSupabase(),
): Promise<string> {
  const previous = await currentPhotoPath(supabase, email);
  const key = photoObjectKey(email, contentType);

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(key, bytes, { contentType, upsert: false, cacheControl: '31536000' });
  if (uploadError) throw uploadError;

  const { error: updateError } = await supabase
    .from('member_profiles')
    .upsert({ email, photo_path: key, updated_at: new Date().toISOString() }, { onConflict: 'email' });
  if (updateError) {
    await removeObject(supabase, key);
    throw updateError;
  }

  if (previous && previous !== key) await removeObject(supabase, previous);
  return supabase.storage.from(BUCKET).getPublicUrl(key).data.publicUrl;
}

/** Clear a person's headshot: the profile stops pointing at it, then the object is removed. */
export async function deletePhoto(email: string, supabase: SupabaseClient = getSupabase()): Promise<void> {
  const previous = await currentPhotoPath(supabase, email);
  if (!previous) return;
  const { error } = await supabase
    .from('member_profiles')
    .update({ photo_path: null, updated_at: new Date().toISOString() })
    .eq('email', email);
  if (error) throw error;
  await removeObject(supabase, previous);
}

/**
 * Remove a person's profile, experiences and headshot (e.g. when they leave the roster).
 * Rows go first so nothing is orphaned if storage fails; the photo object is removed best effort.
 */
export async function deleteMemberData(email: string): Promise<void> {
  const supabase = getSupabase();
  const photoPath = await currentPhotoPath(supabase, email);
  const { error: expError } = await supabase.from('member_experiences').delete().eq('email', email);
  if (expError) throw expError;
  const { error: profError } = await supabase.from('member_profiles').delete().eq('email', email);
  if (profError) throw profError;
  if (photoPath) await removeObject(supabase, photoPath);
}
