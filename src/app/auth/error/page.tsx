'use client';

import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Suspense } from 'react';

const messages: Record<string, { title: string; body: string }> = {
  NotOnRoster: {
    title: 'That account isn’t on the cohort roster',
    body: 'IBESS is for the IBE cohort only. If you’re in the cohort, apply to join and the executive board will add you. Already approved? Sign in with the Google account you applied with.',
  },
  AccessDenied: {
    title: 'That account can’t sign in',
    body: 'IBESS is for the IBE cohort only. Sign in with the Google account on the cohort roster.',
  },
  OAuthSignin: {
    title: 'Google sign-in didn’t open',
    body: 'If you opened this link inside another app, open it in Safari, Chrome, or Firefox and try again.',
  },
  OAuthCallback: {
    title: 'Google sign-in didn’t finish',
    body: 'If you opened this link inside another app, open it in Safari, Chrome, or Firefox and try again.',
  },
  Callback: {
    title: 'Sign-in didn’t finish',
    body: 'Your account could not be saved. Try again in a minute.',
  },
};

function AuthErrorContent() {
  const code = useSearchParams()?.get('error') ?? '';
  const message = messages[code] ?? {
    title: 'Sign-in didn’t work',
    body: 'Try again. If it keeps happening, contact the executive board.',
  };

  return (
    <main className="grid min-h-[calc(100vh-4rem)] place-items-center px-5 py-16">
      <div className="w-full max-w-md rounded-xl border border-rule bg-panel p-8 sm:p-10">
        <h1 className="font-wide text-2xl font-bold tracking-tight text-ink">{message.title}</h1>
        <p className="mt-3 leading-relaxed text-graphite">{message.body}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          {code === 'NotOnRoster' && (
            <Link
              href="/apply"
              className="rounded-md bg-ink px-5 py-3 font-semibold text-on-ink transition-colors hover:bg-graphite"
            >
              Apply to join
            </Link>
          )}
          <Link
            href="/auth/signin"
            className={
              code === 'NotOnRoster'
                ? 'rounded-md border border-rule px-5 py-3 font-semibold text-graphite transition-colors hover:border-graphite'
                : 'rounded-md bg-ink px-5 py-3 font-semibold text-on-ink transition-colors hover:bg-graphite'
            }
          >
            Try signing in again
          </Link>
          <Link href="/" className="rounded-md px-5 py-3 font-medium text-graphite hover:bg-mist">
            Go to the home page
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function AuthError() {
  return (
    <Suspense fallback={<main className="min-h-[calc(100vh-4rem)]" />}>
      <AuthErrorContent />
    </Suspense>
  );
}
