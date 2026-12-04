import { NextResponse } from 'next/server';
import { getRealUser } from '@/lib/session';
import { FREEBUSY_SCOPE, oauthClient, saveLink } from '@/lib/availability-google';
import { verifyState } from '@/lib/token-crypto';
import { audit } from '@/lib/audit';

/** Google sends the member back here after they say yes or no. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const back = (status: string) => NextResponse.redirect(`${url.origin}/hub/teams?calendar=${status}`);

  const user = await getRealUser();
  if (!user) return NextResponse.redirect(`${url.origin}/auth/signin?callbackUrl=/hub/teams`);
  if (url.searchParams.get('error')) return back('declined');

  const code = url.searchParams.get('code');
  const stateEmail = verifyState(url.searchParams.get('state') ?? '');
  if (!code || !stateEmail || stateEmail !== user.email) return back('failed');

  try {
    const { tokens } = await oauthClient().getToken(code);
    if (!tokens.scope?.includes(FREEBUSY_SCOPE)) return back('declined');
    if (!tokens.refresh_token) return back('failed');
    await saveLink(user.email, tokens.refresh_token);
    await audit(user.email, 'calendar.link.connected', 'member', user.email);
    return back('connected');
  } catch (error) {
    console.error('Calendar connection failed:', error);
    return back('failed');
  }
}
