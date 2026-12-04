import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { loadSettings } from '@/lib/members-db';
import { DatabaseNotice, NoAccess, PageHeader } from '@/components/hub/ui';
import OnboardingAdmin from '@/components/hub/admin/OnboardingAdmin';

export const metadata = { title: 'Onboarding' };

export default async function OnboardingAdminPage() {
  const user = (await getCurrentUser())!;
  if (!can(user.permissions, 'roster.edit')) return <NoAccess what="Onboarding settings are for board members who edit the roster." />;

  const settings = await loadSettings().catch((error) => {
    console.error('Could not load onboarding settings:', error);
    return null;
  });
  if (!settings) return <DatabaseNotice />;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Onboarding"
        description="New members answer these one at a time the first time they open the hub. Their answers fill in their directory profile."
      />
      <OnboardingAdmin initial={settings} />
    </div>
  );
}
