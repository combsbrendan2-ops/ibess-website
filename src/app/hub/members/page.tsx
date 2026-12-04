import { guardPanel } from '@/lib/panel-guard';
import { PageHeader } from '@/components/hub/ui';
import MembersDirectory from '@/components/members/MembersDirectory';

export const metadata = { title: 'Members' };

/** The member directory. The hub layout already checks sign-in and hub access. */
export default async function MembersPage() {
  const user = await guardPanel('members');
  return (
    <div className="space-y-8">
      <PageHeader title="Members" description="Search the cohort and alumni. Click anyone to see their full profile." />
      <MembersDirectory currentEmail={user.email} permissions={user.permissions} />
    </div>
  );
}
