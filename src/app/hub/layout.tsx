import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import HubNav from '@/components/hub/HubNav';
import PreviewBanner from '@/components/hub/PreviewBanner';
import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { Notice } from '@/components/hub/ui';
import { visibleTabsFor } from '@/lib/hub-tabs-db';
import ProfileBanner from '@/components/members/ProfileBanner';
import { loadOnboarding } from '@/lib/onboarding';
import { onboardingGate } from '@/lib/profile';

export const metadata = { title: { default: 'Member hub', template: '%s | IBESS' } };

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/auth/signin?callbackUrl=/hub');

  // The banner sits above the access check, so Exit preview works even when the previewed role can't open the hub
  const banner = user.preview ? <PreviewBanner roleName={user.preview.roleName} /> : null;

  // Someone removed from the roster mid-session lands here
  if (!can(user.permissions, 'hub.access')) {
    return (
      <>
        {banner}
        <main className="mx-auto max-w-xl px-5 py-16 sm:px-8">
          <Notice title="This account isn’t on the IBE cohort roster" tone="amber">
            {user.email} can’t open the member hub. If you’re in the cohort, ask an executive board member to add
            this email to the roster, or sign out and use your other Google account.
          </Notice>
        </main>
      </>
    );
  }

  const { mode, missing } = await loadOnboarding(user.email);
  const pathname = (await headers()).get('x-pathname') ?? '';
  const gate = onboardingGate({ mode, missing, pathname, canEditRoster: can(user.permissions, 'roster.edit') });
  if (gate === 'redirect') redirect('/hub/profile?required=1');
  const onProfilePage = pathname === '/hub/profile' || pathname.startsWith('/hub/profile/');

  const tabs = await visibleTabsFor(user.roleIds).catch((error) => {
    console.error('Could not load hub tabs:', error);
    return [];
  });

  return (
    <>
      {banner}
      <div className="mx-auto grid grid-cols-[minmax(0,1fr)] gap-8 px-5 py-8 sm:px-8 lg:px-12 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12 lg:py-12">
        {/* The sidebar plays once when the hub first loads; it stays mounted between hub pages */}
        <HubNav
          tabs={tabs.map((t) => ({ id: t.id, title: t.title }))}
          roleNames={user.roleNames}
          permissions={user.permissions}
          name={user.name}
          email={user.email}
          isAdmin={user.isAdmin}
        />
        {/* Each section's entrance runs from hub/template.tsx, so it replays on every switch */}
        <main className="min-w-0">
          {gate === 'banner' && !onProfilePage && <ProfileBanner missing={missing} />}
          {children}
        </main>
      </div>
    </>
  );
}
