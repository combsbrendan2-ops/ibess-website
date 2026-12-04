import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { loadSettings, saveSettings } from '@/lib/members-db';
import { ONBOARDING_MODES, REQUIRED_FIELD_KEYS } from '@/lib/profile';
import { audit } from '@/lib/audit';
import type { DirectorySettings, RequiredField } from '@/lib/types';

export async function GET() {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  try {
    return NextResponse.json({ settings: await loadSettings() });
  } catch (error) {
    return serverError(error);
  }
}

/** Body: { onboarding_mode, required_fields } */
export async function PUT(request: Request) {
  const guard = await requireUser('roster.edit');
  if (guard.response) return guard.response;
  const { user } = guard;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return badRequest('Send the settings as an object.');
  const { onboarding_mode, required_fields } = body as Record<string, unknown>;

  if (!ONBOARDING_MODES.some((m) => m.value === onboarding_mode)) {
    return badRequest('Choose a reminder mode from the list.');
  }
  const keys = REQUIRED_FIELD_KEYS.map((k) => k.key as string);
  if (!Array.isArray(required_fields) || required_fields.some((f) => typeof f !== 'string' || !keys.includes(f))) {
    return badRequest('Choose required fields from the list.');
  }
  const patch = {
    onboarding_mode: onboarding_mode as DirectorySettings['onboarding_mode'],
    required_fields: [...new Set(required_fields as RequiredField[])],
  };

  try {
    const before = await loadSettings();
    await saveSettings(patch);
    await audit(user.email, 'directory.settings_update', 'directory_settings', '1', {
      from: { onboarding_mode: before.onboarding_mode, required_fields: before.required_fields },
      to: patch,
    });
    return NextResponse.json({ settings: { ...before, ...patch } });
  } catch (error) {
    return serverError(error);
  }
}
