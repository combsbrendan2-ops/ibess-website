import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { requireUser, serverError } from '@/lib/session';
import { loadAssignments } from '@/lib/access';
import { can } from '@/lib/roles';
import { listDirectory } from '@/lib/members-db';
import { redactForViewer } from '@/lib/profile';

const distinctSorted = (values: string[]) => {
  const seen = new Map<string, string>();
  for (const v of values) {
    const key = v.toLowerCase();
    if (v && !seen.has(key)) seen.set(key, v);
  }
  return [...seen.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
};

/** The member directory. Hidden people, roles and sign-in status need roster.view. */
export async function GET() {
  const guard = await requireUser('view.members');
  if (guard.response) return guard.response;
  const { user } = guard;

  try {
    const canSeeAdmin = can(user.permissions, 'roster.view');
    let people = await listDirectory();

    if (canSeeAdmin) {
      const supabase = getSupabase();
      const [assignments, usersRes] = await Promise.all([
        loadAssignments(undefined, supabase),
        supabase.from('users').select('email').range(0, 9999),
      ]);
      if (usersRes.error) throw usersRes.error;
      const signedIn = new Set((usersRes.data ?? []).map((u) => u.email));
      people = people.map((p) => ({ ...p, roleIds: assignments.get(p.email) ?? [], signedIn: signedIn.has(p.email) }));
    }

    const visible = redactForViewer(people, canSeeAdmin);
    return NextResponse.json({
      people: visible,
      clubs: distinctSorted(visible.flatMap((p) => p.clubs)),
      companies: distinctSorted(visible.flatMap((p) => p.experiences.map((e) => e.company))),
    });
  } catch (error) {
    return serverError(error);
  }
}
