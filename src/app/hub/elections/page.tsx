import { getCurrentUser } from '@/lib/session';
import { isMember } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import ElectionsBoard from '@/components/hub/ElectionsBoard';

export const metadata = { title: 'Board elections' };

export default async function ElectionsPage() {
  const user = (await getCurrentUser())!;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Board elections"
        description="Run for an executive board position, or vote for the candidates on the ballot. Ballots are private: only totals are shown."
      />
      {isMember(user.roles) ? (
        <ElectionsBoard />
      ) : (
        <NoAccess what="Elections are open to accepted members." />
      )}
    </div>
  );
}
