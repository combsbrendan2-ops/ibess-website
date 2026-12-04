import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { headers } from 'next/headers';
import HubNav from '@/components/hub/HubNav';
import PreviewBanner from '@/components/hub/PreviewBanner';
import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { Notice } from '@/components/hub/ui';
import { visibleTabsFor } from '@/lib/hub-tabs-db';
import OnboardingGate from '@/components/members/OnboardingGate';
import { blankPerson, loadFlow } from '@/lib/onboarding';
import { missingRequired } from '@/lib/profile';
import OnboardingShell, { HubReadySignal } from '@/components/onboarding/OnboardingShell';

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

  const flow = await loadFlow(user.email);
  const mode = flow.settings?.onboarding_mode ?? 'optional';
  const missing = flow.person && flow.settings ? missingRequired(flow.person, flow.settings.required_fields) : [];
  const canEditRoster = can(user.permissions, 'roster.edit');
  // Onboarding page's "Preview the flow": the real first-run experience over the hub, with every enabled question and no saving
  const wantsPreview = canEditRoster && (await headers()).get('x-onboarding-preview') === '1';
  const preview =
    wantsPreview && flow.settings
      ? {
          questions: flow.settings.onboarding_questions.filter((q) => q.enabled),
          person: flow.person ?? blankPerson(user.email, user.name, user.image),
        }
      : null;

  const tabs = await visibleTabsFor(user.roleIds).catch((error) => {
    console.error('Could not load hub tabs:', error);
    return [];
  });

  return (
    <>
      {banner}
      {/* The onboarding overlay paints first; the hub streams in behind it, inert and waiting to play its entrance */}
      <OnboardingShell
        plan={flow.plan}
        person={flow.person}
        skipMode={flow.settings?.onboarding_skip_mode ?? 'optional'}
        requiredFields={flow.settings?.required_fields ?? []}
        canFinishLater={canEditRoster}
        preview={preview}
      >
        <div className="mx-auto grid grid-cols-[minmax(0,1fr)] gap-8 px-5 py-8 sm:px-8 lg:px-12 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12 lg:py-12">
          {/* The sidebar plays once when the hub first loads; it stays mounted between hub pages */}
          <HubNav
            tabs={tabs.map((t) => ({ id: t.id, title: t.title }))}
            roleNames={user.roleNames}
            permissions={user.permissions}
            name={user.name}
            email={user.email}
            photoUrl={flow.person?.photo_url ?? user.image}
            isAdmin={user.isAdmin}
          />
          {/* Each section's entrance runs from hub/template.tsx, so it replays on every switch */}
          <main className="min-w-0">
            <OnboardingGate mode={mode} missing={missing} />
            <Suspense fallback={null}>
              {children}
              <HubReadySignal />
            </Suspense>
          </main>
        </div>
      </OnboardingShell>
    </>
  );
}
