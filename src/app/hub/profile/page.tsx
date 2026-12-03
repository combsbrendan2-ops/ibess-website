import { PageHeader, Notice } from '@/components/hub/ui';
import MyProfile from '@/components/members/MyProfile';
import { getCurrentUser } from '@/lib/session';
import { loadOnboarding } from '@/lib/onboarding';
import { bannerFields } from '@/lib/profile';

export const metadata = { title: 'My profile' };

/**
 * The signed-in member's own profile. The hub layout already checks sign-in and
 * hub access, and this page always renders so onboarding can't trap anyone.
 */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ required?: string }> }) {
  const { required } = await searchParams;
  const user = required === '1' ? await getCurrentUser() : null;
  const { missing } = user ? await loadOnboarding(user.email) : { missing: [] };

  return (
    <div className="space-y-8">
      <PageHeader
        title="My profile"
        description="Members see this in the directory. Add a photo, your class year, and where you’ve worked."
      />
      {missing.length > 0 && (
        <Notice title={`Finish these to open the rest of the hub: ${bannerFields(missing)}`} tone="amber" />
      )}
      <MyProfile />
    </div>
  );
}
