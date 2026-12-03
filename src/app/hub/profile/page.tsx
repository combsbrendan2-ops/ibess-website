import { PageHeader } from '@/components/hub/ui';
import MyProfile from '@/components/members/MyProfile';

export const metadata = { title: 'My profile' };

/**
 * The signed-in member's own profile. The hub layout already checks sign-in and
 * hub access, and this page always renders so onboarding can't trap anyone.
 */
export default function ProfilePage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="My profile"
        description="Members see this in the directory. Add a photo, your class year, and where you’ve worked."
      />
      <MyProfile />
    </div>
  );
}
