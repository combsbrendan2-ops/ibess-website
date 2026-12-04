import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { loadProfile, loadSettings } from '@/lib/members-db';
import { DatabaseNotice, NoAccess, PageHeader } from '@/components/hub/ui';
import OnboardingAdmin from '@/components/hub/admin/OnboardingAdmin';
import type { DirectoryPerson } from '@/lib/types';

export const metadata = { title: 'Onboarding' };

export default async function OnboardingAdminPage() {
  const user = (await getCurrentUser())!;
  if (!can(user.permissions, 'roster.edit')) return <NoAccess what="Onboarding settings are for board members who edit the roster." />;

  const loaded = await Promise.all([loadSettings(), loadProfile(user.email)]).catch((error) => {
    console.error('Could not load onboarding settings:', error);
    return null;
  });
  if (!loaded) return <DatabaseNotice />;
  const [settings, me] = loaded;

  // The preview starts from the admin's own profile, or a blank one if they aren't on the roster
  const previewPerson: DirectoryPerson = me ?? {
    email: user.email,
    name: user.name || user.email,
    photo_url: user.image,
    has_uploaded_photo: false,
    grad_year: null,
    alumni: false,
    hidden: false,
    majors: [],
    major_other: '',
    clubs: [],
    field_interests: [],
    field_other: '',
    linkedin_url: '',
    show_email: true,
    show_linkedin: true,
    experiences: [],
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Onboarding"
        description="New members answer these one at a time the first time they open the hub. Their answers fill in their directory profile."
      />
      <OnboardingAdmin initial={settings} previewPerson={previewPerson} />
    </div>
  );
}
