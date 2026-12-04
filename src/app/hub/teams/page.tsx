import Link from 'next/link';
import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { Badge, DatabaseNotice, Notice, PageHeader, Panel } from '@/components/hub/ui';
import CreateTeamForm from '@/components/hub/teams/CreateTeamForm';
import { listTeams, teamIdsForRoles } from '@/lib/teams-db';

export const metadata = { title: 'Teams' };

export default async function TeamsPage() {
  const user = (await getCurrentUser())!;
  const canManage = can(user.permissions, 'teams.manage');

  try {
    const [teams, mine] = await Promise.all([listTeams(), teamIdsForRoles(user.roleIds)]);
    const visible = canManage ? teams : teams.filter((t) => mine.includes(t.id));

    return (
      <div className="space-y-8">
        <PageHeader
          title="Teams"
          description="Your teams. Find a time to meet from Scheduling."
        />
        {visible.length === 0 ? (
          <Notice title="You’re not on a team yet">
            {canManage ? 'Create the first team below.' : 'A board member can add you to one.'}
          </Notice>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {visible.map((team) => (
              <li key={team.id}>
                <Link href={`/hub/teams/${team.id}`} className="block h-full">
                  <Panel className="h-full px-6 py-5 transition-colors hover:border-graphite">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-ink">{team.name}</p>
                      {mine.includes(team.id) && <Badge size="sm" tone="cobalt">You’re on this team</Badge>}
                    </div>
                    {team.description && <p className="mt-1 text-sm text-slate">{team.description}</p>}
                  </Panel>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {canManage && <CreateTeamForm />}
      </div>
    );
  } catch (error) {
    console.error('Could not load teams:', error);
    return (
      <div className="space-y-8">
        <PageHeader title="Teams" />
        <DatabaseNotice />
      </div>
    );
  }
}
