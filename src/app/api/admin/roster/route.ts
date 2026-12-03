import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, forbidden, requireUser, serverError } from '@/lib/session';
import { cleanRosterEdit, parseRosterText } from '@/lib/roster';
import { audit } from '@/lib/audit';
import { deleteMemberData } from '@/lib/members-db';
import { listRoles, loadAssignments } from '@/lib/access';
import { ALUMNI_ROLE_ID, ALUMNI_ROLE_MESSAGE, MEMBER_ROLE_ID, canAssignRole } from '@/lib/roles';
import type { OffRosterPerson, RosterEntry } from '@/lib/types';

const MAX_ENTRIES = 500;

/**
 * The roster with each person's roles and sign-in status, plus people who
 * hold a role but aren't on the roster (e.g. admins), so they stay visible.
 */
async function listRoster(): Promise<{ roster: RosterEntry[]; others: OffRosterPerson[] }> {
  const supabase = getSupabase();
  const [rosterRes, assignments] = await Promise.all([
    supabase
      .from('roster')
      .select('email, name, grad_year, added_by, created_at')
      .order('name', { ascending: true }),
    loadAssignments(undefined, supabase),
  ]);
  if (rosterRes.error) throw rosterRes.error;
  const roster = rosterRes.data ?? [];

  const onRoster = new Set(roster.map((r) => r.email));
  const offRosterEmails = [...assignments.keys()].filter((email) => !onRoster.has(email));
  const emails = [...onRoster, ...offRosterEmails];

  const users = new Map<string, string>();
  if (emails.length) {
    const { data, error } = await supabase.from('users').select('email, name').in('email', emails);
    if (error) throw error;
    for (const u of data ?? []) users.set(u.email, u.name ?? '');
  }

  return {
    roster: roster.map((r) => ({
      ...r,
      signedIn: users.has(r.email),
      roleIds: assignments.get(r.email) ?? [],
    })),
    others: offRosterEmails
      .map((email) => ({
        email,
        name: users.get(email) ?? '',
        signedIn: users.has(email),
        roleIds: assignments.get(email) ?? [],
      }))
      .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email)),
  };
}

/** The cohort roster, with roles and whether each person has signed in yet. */
export async function GET() {
  const guard = await requireUser('roster.view');
  if (guard.response) return guard.response;
  try {
    return NextResponse.json(await listRoster());
  } catch (error) {
    return serverError(error);
  }
}

/**
 * Add people from pasted text (one per line). Existing emails get their name
 * updated. Optional roleIds are given to everyone in the paste.
 */
export async function POST(request: Request) {
  const guard = await requireUser('roster.edit');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const { entries, skipped } = parseRosterText(String(body.text ?? ''));
  if (entries.length === 0) {
    return badRequest(
      skipped.length
        ? `None of those lines had a valid email. First one skipped: “${skipped[0]}”.`
        : 'Paste at least one email.'
    );
  }
  if (entries.length > MAX_ENTRIES) return badRequest(`Add at most ${MAX_ENTRIES} people at a time.`);

  const roleIds = [
    ...new Set((Array.isArray(body.roleIds) ? body.roleIds : []).filter((id: unknown) => typeof id === 'string')),
  ].filter((id) => id !== MEMBER_ROLE_ID) as string[];
  if (roleIds.includes(ALUMNI_ROLE_ID)) return badRequest(ALUMNI_ROLE_MESSAGE);

  try {
    const supabase = getSupabase();

    const roles = roleIds.length ? await listRoles(supabase) : [];
    for (const id of roleIds) {
      const role = roles.find((r) => r.id === id);
      if (!role) return NextResponse.json({ error: 'One of those roles no longer exists.' }, { status: 404 });
      if (!canAssignRole(user.permissions, role)) {
        return forbidden(`You can’t give people ${role.name}: it has permissions you don’t have.`);
      }
    }
    const { data: existing, error: findError } = await supabase
      .from('roster')
      .select('email, name')
      .in('email', entries.map((e) => e.email));
    if (findError) throw findError;
    const existingNames = new Map((existing ?? []).map((e) => [e.email, e.name]));

    // Keep a stored name when the pasted line didn't include one
    const rows = entries.map((e) => ({
      email: e.email,
      name: e.name || existingNames.get(e.email) || '',
      added_by: user.email,
    }));
    const { error } = await supabase.from('roster').upsert(rows, { onConflict: 'email' });
    if (error) throw error;

    if (roleIds.length) {
      const assignmentRows = entries.flatMap((e) =>
        roleIds.map((role_id) => ({ email: e.email, role_id, assigned_by: user.email }))
      );
      const { error: assignError } = await supabase
        .from('role_assignments')
        .upsert(assignmentRows, { onConflict: 'email,role_id', ignoreDuplicates: true });
      if (assignError) throw assignError;
    }

    const added = entries.filter((e) => !existingNames.has(e.email)).length;
    await audit(user.email, 'roster.added', 'roster', 'bulk', {
      added,
      updated: entries.length - added,
      emails: entries.map((e) => e.email),
      ...(roleIds.length ? { roles: roleIds.map((id) => roles.find((r) => r.id === id)?.name ?? id) } : {}),
    });

    return NextResponse.json({ ...(await listRoster()), added, updated: entries.length - added, skipped });
  } catch (error) {
    return serverError(error);
  }
}

/**
 * Change one person's name and/or class year. Email can't change here.
 * Body: { name?: string, grad_year?: number | null }
 */
export async function PATCH(request: Request) {
  const guard = await requireUser('roster.edit');
  if (guard.response) return guard.response;
  const { user } = guard;

  const email = (new URL(request.url).searchParams.get('email') ?? '').toLowerCase();
  if (!email) return badRequest('Choose someone to edit.');

  const body = await request.json().catch(() => ({}));
  const clean = cleanRosterEdit(body && typeof body === 'object' ? body : {});
  if ('error' in clean) return badRequest(clean.error);
  if (Object.keys(clean).length === 0) return badRequest('Change a name or class year first.');

  try {
    const supabase = getSupabase();
    const { data: current, error: findError } = await supabase
      .from('roster')
      .select('email, name, grad_year')
      .eq('email', email)
      .maybeSingle();
    if (findError) throw findError;
    if (!current) return NextResponse.json({ error: 'That person is no longer on the roster.' }, { status: 404 });

    const { error } = await supabase.from('roster').update(clean).eq('email', email);
    if (error) throw error;

    const changed = Object.fromEntries(
      Object.keys(clean).map((key) => [key, { from: current[key as keyof typeof current], to: clean[key as keyof typeof clean] }])
    );
    await audit(user.email, 'roster.updated', 'roster', email, { changed });

    return NextResponse.json(await listRoster());
  } catch (error) {
    return serverError(error);
  }
}

/**
 * Remove one person from the roster. They lose the Member role on their next
 * page load; any other roles they hold stay until someone takes them away.
 */
export async function DELETE(request: Request) {
  const guard = await requireUser('roster.edit');
  if (guard.response) return guard.response;
  const { user } = guard;

  const email = (new URL(request.url).searchParams.get('email') ?? '').toLowerCase();
  if (!email) return badRequest('Choose someone to remove.');

  try {
    const { error } = await getSupabase().from('roster').delete().eq('email', email);
    if (error) throw error;
    await deleteMemberData(email);
    await audit(user.email, 'roster.removed', 'roster', email);
    return NextResponse.json(await listRoster());
  } catch (error) {
    return serverError(error);
  }
}
