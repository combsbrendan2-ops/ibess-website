import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import JoinRequestsReview from '@/components/hub/admin/JoinRequestsReview';

export const metadata = { title: 'Applications' };

export default async function ApplicationsPage() {
  const user = (await getCurrentUser())!;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Applications"
        description="People who applied at /apply to join the cohort roster. Approving adds their email to the roster so they can sign in right away."
      />
      {can(user.permissions, 'applications.review') ? (
        <JoinRequestsReview />
      ) : (
        <NoAccess what="Reviewing applications is limited to roles with “Review applications”." />
      )}
    </div>
  );
}
