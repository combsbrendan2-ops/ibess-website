import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, forbidden, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';
import { countOtherAdmins, listRoles, loadAssignments } from '@/lib/access';
import { isValidEmail } from '@/lib/roster';
import { ADMIN_ROLE_ID, ALUMNI_ROLE_ID, ALUMNI_ROLE_MESSAGE, MEMBER_ROLE_ID, canAssignRole } from '@/lib/roles';

const MAX_PEOPLE = 500;

function idList(value: unknown): string[] {
  return [...new Set((Array.isArray(value) ? value : []).filter((v): v is string => typeof v === 'string'))];
}

/**
 * Give and/or take away roles for one or more people.
 * Body: { emails: string[], add?: roleId[], remove?: roleId[] }
 */
export async function POST(request: Request) {
  const guard = await requireUser('roles.assign');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const emails = [...new Set(idList(body.emails).map((e) => e.trim().toLowerCase()))];
  const add = idList(body.add);
  const remove = idList(body.remove);

  if (emails.length === 0) return badRequest('Choose at least one person.');
  if (emails.length > MAX_PEOPLE) return badRequest(`Change at most ${MAX_PEOPLE} people at a time.`);
  const invalid = emails.find((e) => !isValidEmail(e));
  if (invalid) return badRequest(`“${invalid}” isn’t a valid email.`);
  if (add.length === 0 && remove.length === 0) return badRequest('Choose a role to give or take away.');
  if (add.some((id) => remove.includes(id))) return badRequest('A role can’t be given and taken away at once.');

  try {
    const supabase = getSupabase();
    const roles = await listRoles(supabase);
    const byId = new Map(roles.map((r) => [r.id, r]));

    for (const id of [...add, ...remove]) {
      const role = byId.get(id);
      if (!role) return NextResponse.json({ error: 'One of those roles no longer exists.' }, { status: 404 });
      if (id === MEMBER_ROLE_ID) {
        return badRequest(`${role.name} comes from the roster. Add or remove the person from the roster instead.`);
      }
      if (id === ALUMNI_ROLE_ID) return badRequest(ALUMNI_ROLE_MESSAGE);
      if (!canAssignRole(user.permissions, role)) {
        return forbidden(`You can’t give or take away ${role.name}: it has permissions you don’t have.`);
      }
    }

    if (remove.includes(ADMIN_ROLE_ID) && (await countOtherAdmins(emails, supabase)) === 0) {
      return NextResponse.json(
        { error: 'That would leave nobody as admin. Make someone else an admin first.' },
        { status: 409 }
      );
    }

    if (add.length) {
      const rows = emails.flatMap((email) => add.map((role_id) => ({ email, role_id, assigned_by: user.email })));
      const { error } = await supabase
        .from('role_assignments')
        .upsert(rows, { onConflict: 'email,role_id', ignoreDuplicates: true });
      if (error) throw error;
    }
    if (remove.length) {
      const { error } = await supabase
        .from('role_assignments')
        .delete()
        .in('email', emails)
        .in('role_id', remove);
      if (error) throw error;
    }

    await audit(user.email, 'roles.assigned', 'role_assignment', emails.length === 1 ? emails[0] : 'bulk', {
      emails,
      added: add.map((id) => byId.get(id)?.name ?? id),
      removed: remove.map((id) => byId.get(id)?.name ?? id),
    });

    const assignments = await loadAssignments(emails, supabase);
    return NextResponse.json({
      assignments: Object.fromEntries(emails.map((email) => [email, assignments.get(email) ?? []])),
    });
  } catch (error) {
    return serverError(error);
  }
}
