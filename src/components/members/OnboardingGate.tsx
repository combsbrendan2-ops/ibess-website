'use client';
import { usePathname } from 'next/navigation';
import { onboardingGate } from '@/lib/profile';
import type { DirectorySettings, RequiredField } from '@/lib/types';
import ProfileBanner from './ProfileBanner';

/**
 * The profile reminder banner. It's a client component so it follows soft
 * navigation (the hub layout doesn't re-render between pages). The layout
 * supplies the mode and missing fields and refreshes them after a profile save.
 */
export default function OnboardingGate({ mode, missing }: { mode: DirectorySettings['onboarding_mode']; missing: RequiredField[] }) {
  const pathname = usePathname() ?? '';
  const onProfilePage = pathname === '/hub/profile' || pathname.startsWith('/hub/profile/');
  if (onboardingGate({ mode, missing }) === 'none' || onProfilePage) return null;
  return <ProfileBanner missing={missing} />;
}
