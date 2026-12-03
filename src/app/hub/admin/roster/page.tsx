import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import RosterManager from '@/components/hub/admin/RosterManager';

export const metadata = { title: 'Cohort roster' };

export default async function RosterPage() {
  const user = (await getCurrentUser())!;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Cohort roster"
        description="Only emails on this list can sign in, and everyone on it is a cohort member. Give people more roles here. Changes apply on their next page load."
      />
      {can(user.permissions, 'roster.view') ? (
        <RosterManager currentEmail={user.email} permissions={user.permissions} />
      ) : (
        <NoAccess what="Seeing the roster needs the “See the roster” permission." />
      )}
    </div>
  );
}
