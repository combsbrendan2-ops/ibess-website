import { guardPanel } from '@/lib/panel-guard';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import ElectionsBoard from '@/components/hub/ElectionsBoard';

export const metadata = { title: 'Board elections' };

export default async function ElectionsPage() {
  const user = await guardPanel('elections');

  return (
    <div className="space-y-8">
      <PageHeader
        title="Board elections"
        description="Run for an executive board position, or vote for the candidates on the ballot. Ballots are private: only totals are shown."
      />
      {can(user.permissions, 'elections.participate') ? (
        <ElectionsBoard />
      ) : (
        <NoAccess what="Elections are open to accepted members." />
      )}
    </div>
  );
}
