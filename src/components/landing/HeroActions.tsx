'use client';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { FaGoogle } from 'react-icons/fa';
import { SITE } from '@/lib/site';
import { playHubEntrance } from './hub-entrance';

/**
 * The one action on the landing page: sign in (or open the hub when already
 * signed in). Each concept passes its own styling.
 */
export function SignInAction({ className, label }: { className: string; label?: string }) {
  const { status } = useSession();
  const signedIn = status === 'authenticated';
  return (
    <Link
      href={signedIn ? '/hub' : '/auth/signin?callbackUrl=/hub'}
      onClick={signedIn ? playHubEntrance : undefined}
      className={className}
    >
      {!signedIn && !label && <FaGoogle aria-hidden className="shrink-0" />}
      {signedIn ? 'Launch' : label ?? 'Sign in with Google'}
    </Link>
  );
}

export function ContactLink({ className, prefix = 'Contact' }: { className: string; prefix?: string }) {
  if (!SITE.contactEmail) return null;
  return (
    <a href={`mailto:${SITE.contactEmail}`} className={`inline-block py-2 ${className}`}>
      {prefix ? `${prefix} ` : ''}
      <span className="underline decoration-current/30 underline-offset-4">{SITE.contactEmail}</span>
    </a>
  );
}
