import { NextResponse, type NextRequest } from 'next/server';

/** Passes the request path to server layouts, which can't read it themselves. */
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set('x-pathname', request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/hub/:path*'] };
