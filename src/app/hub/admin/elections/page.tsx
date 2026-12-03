import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import ElectionsAdmin from '@/components/hub/admin/ElectionsAdmin';

export const metadata = { title: 'Run elections' };

export default async function ElectionsAdminPage() {
  const user = (await getCurrentUser())!;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Run elections"
        description="Create an election, approve candidates for the ballot, then open and close voting. Members can’t see an election while it’s a draft."
      />
      {can(user.permissions, 'elections.manage') ? (
        <ElectionsAdmin />
      ) : (
        <NoAccess what="Running elections needs the “Run elections” permission." />
      )}
    </div>
  );
}
