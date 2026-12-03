import { NextResponse } from 'next/server';
import { ALL_PERMISSIONS, PERMISSIONS, type Permission } from './roles';

export const MAX_ROLE_NAME = 40;
export const MAX_ROLE_DESCRIPTION = 200;

/** Validate a role name and description from a request body. Returns an error message or the clean values. */
export function cleanRoleText(body: { name?: unknown; description?: unknown }) {
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : undefined;
  const description = typeof body.description === 'string' ? body.description.trim() : undefined;
  if (name !== undefined && (name.length === 0 || name.length > MAX_ROLE_NAME)) {
    return { error: `Give the role a name of 1 to ${MAX_ROLE_NAME} characters.` };
  }
  if (description !== undefined && description.length > MAX_ROLE_DESCRIPTION) {
    return { error: `Keep the description under ${MAX_ROLE_DESCRIPTION} characters.` };
  }
  return { name, description };
}

/** Permissions in `changed` that the actor doesn't hold, as readable labels. */
export function missingPermissions(actor: readonly string[], changed: Permission[]) {
  return changed.filter((p) => !actor.includes(p)).map((p) => PERMISSIONS[p].label);
}

/** Permissions that differ between two sets. */
export function changedPermissions(before: Permission[], after: Permission[]): Permission[] {
  return ALL_PERMISSIONS.filter((p) => before.includes(p) !== after.includes(p));
}

export function escalationError(missing: string[]) {
  return NextResponse.json(
    {
      error: `You can only grant or remove permissions you have yourself. You don’t have: ${missing.join(', ')}.`,
    },
    { status: 403 }
  );
}

export function isUniqueViolation(error: unknown) {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}
