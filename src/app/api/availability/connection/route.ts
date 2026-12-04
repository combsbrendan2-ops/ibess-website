import { NextResponse } from 'next/server';
import { requireUser, serverError } from '@/lib/session';
import { getLink, googleConfigured, removeLink } from '@/lib/availability-google';
import { audit } from '@/lib/audit';

export async function GET() {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  try {
    const link = await getLink(guard.user.email);
    return NextResponse.json({ configured: googleConfigured(), connected: !!link, connectedAt: link?.connectedAt ?? null });
  } catch (error) {
    return serverError(error);
  }
}

/** Disconnect: forget the token and revoke it with Google. */
export async function DELETE() {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  try {
    await removeLink(guard.user.email);
    await audit(guard.user.email, 'calendar.link.removed', 'member', guard.user.email);
    return NextResponse.json({ connected: false });
  } catch (error) {
    return serverError(error);
  }
}
