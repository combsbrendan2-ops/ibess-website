import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { PageHeader, buttonClass } from '@/components/hub/ui';
import TeamWorkspace from '@/components/hub/teams/TeamWorkspace';
import CalendarLink from '@/components/hub/teams/CalendarLink';
import { getLink, googleConfigured } from '@/lib/availability-google';
import { getTeam, loadTeamDetail, teamIdsForRoles } from '@/lib/teams-db';

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await getCurrentUser())!;
  const canManage = can(user.permissions, 'teams.manage');

  // Missing teams and teams you're not on look the same
  const team = await getTeam(id);
  if (!team || !(canManage || (await teamIdsForRoles(user.roleIds)).includes(team.id))) notFound();

  const [detail, link] = await Promise.all([loadTeamDetail(team), getLink(user.email)]);

  return (
    <div className="space-y-8">
      <PageHeader
        title={team.name}
        description={team.description || undefined}
        action={<Link href="/hub/teams" className={buttonClass.secondary}>All teams</Link>}
      />
      <CalendarLink connected={!!link} configured={googleConfigured()} />
      <TeamWorkspace initial={detail} canManage={canManage} myPermissions={user.permissions} />
    </div>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: (await getTeam(id).catch(() => null))?.name ?? 'Team' };
}
