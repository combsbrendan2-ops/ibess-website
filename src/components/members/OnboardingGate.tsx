'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { onboardingGate } from '@/lib/profile';
import type { DirectorySettings, RequiredField } from '@/lib/types';
import ProfileBanner from './ProfileBanner';

/**
 * Applies the onboarding rules on the client so they follow soft navigation
 * (the hub layout doesn't re-render between pages). The layout supplies the
 * mode and missing fields and refreshes them after a profile save.
 */
export default function OnboardingGate({
  mode,
  missing,
  canEditRoster,
}: {
  mode: DirectorySettings['onboarding_mode'];
  missing: RequiredField[];
  canEditRoster: boolean;
}) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const gate = onboardingGate({ mode, missing, pathname, canEditRoster });
  const onProfilePage = pathname === '/hub/profile' || pathname.startsWith('/hub/profile/');

  useEffect(() => {
    if (gate === 'redirect') router.replace('/hub/profile?required=1');
  }, [gate, router]);

  if (gate === 'none' || onProfilePage) return null;
  return <ProfileBanner missing={missing} />;
}
