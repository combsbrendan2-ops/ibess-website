import { NextResponse, type NextRequest } from 'next/server';

/** Passes the request path (and the onboarding preview flag) to server layouts, which can't read them themselves. */
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set('x-pathname', request.nextUrl.pathname);
  headers.set('x-onboarding-preview', request.nextUrl.searchParams.get('onboarding-preview') === '1' ? '1' : '');
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/hub/:path*'] };
