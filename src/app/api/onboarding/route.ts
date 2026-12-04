import { NextResponse } from 'next/server';
import { requireUser, serverError } from '@/lib/session';
import { loadFlow } from '@/lib/onboarding';

/** The signed-in member's onboarding plan, profile and the rules the overlay needs. */
export async function GET() {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  try {
    const { plan, person, settings } = await loadFlow(guard.user.email);
    return NextResponse.json({
      plan,
      person,
      skipMode: settings?.onboarding_skip_mode ?? 'optional',
      requiredFields: settings?.required_fields ?? [],
    });
  } catch (error) {
    return serverError(error);
  }
}
