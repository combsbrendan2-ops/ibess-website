import { guardPanel } from '@/lib/panel-guard';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import CreatePollForm from '@/components/hub/schedule/CreatePollForm';
import { listTeams } from '@/lib/teams-db';

export const metadata = { title: 'New poll' };

export default async function NewPollPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const user = await guardPanel('scheduling');
  const { team } = await searchParams;
  if (!can(user.permissions, 'scheduling.manage')) {
    return (
      <div className="space-y-8">
        <PageHeader title="New poll" />
        <NoAccess what="Creating polls needs the “Run scheduling polls” permission." />
      </div>
    );
  }
  const teams = await listTeams().catch(() => []);
  return (
    <div className="space-y-8">
      <PageHeader title="New poll" description="Pick the days and hours to consider, then assign the people who should answer." />
      <CreatePollForm teams={teams} defaultTeamId={teams.find((t) => t.id === team)?.id} />
    </div>
  );
}
