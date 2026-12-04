import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { markSeen } from '@/lib/members-db';
import { QUESTION_KEYS } from '@/lib/onboarding-flow';
import type { QuestionKey } from '@/lib/types';

/** Body: { key }. Marks a flow question answered or skipped. */
export async function POST(request: Request) {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  const body = (await request.json().catch(() => null)) as { key?: unknown } | null;
  const key = body?.key;
  if (typeof key !== 'string' || !QUESTION_KEYS.includes(key as QuestionKey)) return badRequest('Choose a question from the list.');
  try {
    await markSeen(guard.user.email, key as QuestionKey);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error);
  }
}
