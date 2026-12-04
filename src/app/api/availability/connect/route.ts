import { NextResponse } from 'next/server';
import { getRealUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { FREEBUSY_SCOPE, googleConfigured, oauthClient } from '@/lib/availability-google';
import { signState } from '@/lib/token-crypto';

/** Send the member to Google to share when they're busy (free/busy only). */
export async function GET(request: Request) {
  const user = await getRealUser();
  const origin = new URL(request.url).origin;
  if (!user || !can(user.permissions, 'hub.access')) return NextResponse.redirect(`${origin}/auth/signin?callbackUrl=/hub/teams`);
  if (!googleConfigured()) return NextResponse.redirect(`${origin}/hub/teams?calendar=unconfigured`);

  const url = oauthClient().generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [FREEBUSY_SCOPE],
    state: signState(user.email),
    login_hint: user.email,
  });
  return NextResponse.redirect(url);
}
