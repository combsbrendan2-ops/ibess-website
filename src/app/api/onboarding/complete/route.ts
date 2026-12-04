import { NextResponse } from 'next/server';
import { requireUser, serverError } from '@/lib/session';
import { markOnboarded } from '@/lib/members-db';

/** Marks the signed-in member's onboarding as finished. */
export async function POST() {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  try {
    await markOnboarded(guard.user.email);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error);
  }
}
