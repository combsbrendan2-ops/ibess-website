import { notFound } from 'next/navigation';
import Link from 'next/link';
import { guardPanel } from '@/lib/panel-guard';
import { can } from '@/lib/roles';
import { PageHeader, buttonClass } from '@/components/hub/ui';
import TeamWorkspace from '@/components/hub/teams/TeamWorkspace';
import { Badge, Panel } from '@/components/hub/ui';
import { listPolls } from '@/lib/polls-db';
import { getTeam, loadTeamDetail, teamIdsForRoles } from '@/lib/teams-db';

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await guardPanel('teams');
  const canManage = can(user.permissions, 'teams.manage');

  // Missing teams and teams you're not on look the same
  const team = await getTeam(id);
  if (!team || !(canManage || (await teamIdsForRoles(user.roleIds)).includes(team.id))) notFound();

  const canPoll = can(user.permissions, 'scheduling.manage');
  const [detail, allPolls] = await Promise.all([loadTeamDetail(team), listPolls(user.email, canPoll)]);
  const polls = allPolls.filter((p) => p.teamId === team.id);

  return (
    <div className="space-y-8">
      <PageHeader
        title={team.name}
        description={team.description || undefined}
        action={<Link href="/hub/teams" className={buttonClass.secondary}>All teams</Link>}
      />
      <Panel>
        <div className="flex items-center justify-between gap-4 border-b border-rule px-6 py-4">
          <h2 className="font-semibold text-ink">Scheduling</h2>
          {canPoll && (
            <Link href={`/hub/schedule/new?team=${team.id}`} className={buttonClass.secondary}>
              New poll for this team
            </Link>
          )}
        </div>
        {polls.length === 0 ? (
          <p className="px-6 py-5 text-slate">No polls for this team yet.</p>
        ) : (
          <ul className="divide-y divide-rule">
            {polls.map((p) => (
              <li key={p.id}>
                <Link href={`/hub/schedule/${p.id}`} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-mist">
                  <span>
                    <span className="block font-medium text-ink">{p.title}</span>
                    <span className="text-sm text-slate">{p.responded} of {p.invited} answered</span>
                  </span>
                  {p.closed ? <Badge size="sm">Closed</Badge> : p.mine.invited && !p.mine.responded ? <Badge size="sm" tone="amber">Needs your answer</Badge> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <TeamWorkspace initial={detail} canManage={canManage} myPermissions={user.permissions} />
    </div>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: (await getTeam(id).catch(() => null))?.name ?? 'Team' };
}
