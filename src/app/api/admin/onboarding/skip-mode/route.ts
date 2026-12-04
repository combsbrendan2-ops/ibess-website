import { NextResponse } from 'next/server';
import { badRequest, forbidden, getRealUser, serverError } from '@/lib/session';
import { loadSettings, saveSettings } from '@/lib/members-db';
import { SKIP_MODES } from '@/lib/onboarding-flow';
import { audit } from '@/lib/audit';
import type { SkipMode } from '@/lib/types';

/** Body: { skip_mode }. Admins only, from the Dev tab. */
export async function PUT(request: Request) {
  const user = await getRealUser();
  if (!user) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
  if (!user.isAdmin) return forbidden('Only admins can change this.');
  const body = (await request.json().catch(() => null)) as { skip_mode?: unknown } | null;
  const mode = body?.skip_mode;
  if (!SKIP_MODES.some((m) => m.value === mode)) return badRequest('Choose a skip mode from the list.');
  try {
    const before = await loadSettings();
    await saveSettings({ onboarding_skip_mode: mode as SkipMode });
    await audit(user.email, 'onboarding.skip_mode_update', 'directory_settings', '1', { from: before.onboarding_skip_mode, to: mode });
    return NextResponse.json({ skip_mode: mode });
  } catch (error) {
    return serverError(error);
  }
}
