import Link from 'next/link';
import { guardPanel } from '@/lib/panel-guard';
import { getSupabase } from '@/lib/supabase';
import { can, type Permission } from '@/lib/roles';
import { isAlumni, type AlumniOverride } from '@/lib/alumni';
import HubBlocks from '@/components/hub/HubBlocks';
import { listBlocks } from '@/lib/hub-tabs-db';
import type { HubBlock } from '@/lib/hub-tabs';
import { Badge, DatabaseNotice, PageHeader, Panel, buttonClass, statusTone } from '@/components/hub/ui';
import WeekAhead from '@/components/calendar/WeekAhead';
import { listPolls } from '@/lib/polls-db';

type Overview = {
  openElections: { id: string; title: string; status: string }[];
  roster: { total: number; signedIn: number } | null;
  pendingApplications: number | null;
};

async function loadOverview(permissions: Permission[]): Promise<Overview> {
  const supabase = getSupabase();
  const { data: elections, error } = await supabase
    .from('elections')
    .select('id, title, status')
    .in('status', ['applications_open', 'voting_open']);
  if (error) throw error;

  let roster: Overview['roster'] = null;
  if (can(permissions, 'roster.view')) {
    const { data: rows, error: rosterError } = await supabase.from('roster').select('email, grad_year, alumni_override');
    if (rosterError) throw rosterError;
    // Current members only: alumni stay on the roster but aren't counted here
    const now = new Date();
    const emails = (rows ?? [])
      .filter((r) => !isAlumni(r.grad_year ?? null, (r.alumni_override as AlumniOverride | null) ?? null, now))
      .map((r) => r.email);
    let signedIn = 0;
    if (emails.length) {
      const { count, error: usersError } = await supabase
        .from('users')
        .select('id', { count: 'exact', head: true })
        .in('email', emails);
      if (usersError) throw usersError;
      signedIn = count ?? 0;
    }
    roster = { total: emails.length, signedIn };
  }

  let pendingApplications: number | null = null;
  if (can(permissions, 'applications.review')) {
    const { count: pending, error: pendingError } = await supabase
      .from('join_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');
    if (pendingError) throw pendingError;
    pendingApplications = pending ?? 0;
  }

  return { openElections: elections ?? [], roster, pendingApplications };
}

export default async function HubOverview() {
  const user = await guardPanel('overview');
  const firstName = user.name.split(' ')[0] || 'there';

  let overview: Overview | null = null;
  try {
    overview = await loadOverview(user.permissions);
  } catch (error) {
    console.error('Hub overview failed to load:', error);
  }

  let posts: HubBlock[] = [];
  try {
    posts = await listBlocks(null);
  } catch (error) {
    console.error('Overview posts failed to load:', error);
  }

  // A failure here (e.g. the scheduling tables aren't created yet) just hides the reminder
  const waiting = await listPolls(user.email, false)
    .then((polls) => polls.filter((p) => p.mine.invited && !p.closed && !p.mine.responded))
    .catch(() => []);

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Hi, ${firstName}`}
        description={`Signed in as ${user.email}.${
          user.roleNames.length ? ` Your roles: ${user.roleNames.join(', ')}.` : ''
        }`}
        action={
          can(user.permissions, 'hub.tabs.edit') ? (
            <Link href="/hub/admin/tabs" className={buttonClass.secondary}>
              Post on Overview
            </Link>
          ) : undefined
        }
      />

      {waiting.length > 0 && (
        <Panel className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-ink">
              {waiting.length === 1 ? `${waiting[0].title} needs your availability` : `${waiting.length} scheduling polls need your availability`}
            </p>
            <p className="text-sm text-slate">It takes a minute, and your answers are remembered for next time.</p>
          </div>
          <Link href={waiting.length === 1 ? `/hub/schedule/${waiting[0].id}` : '/hub/schedule'} className={buttonClass.primary}>
            Fill it out
          </Link>
        </Panel>
      )}

      {posts.length > 0 && <HubBlocks blocks={posts} />}

      {can(user.permissions, 'view.calendar') && <WeekAhead canEdit={can(user.permissions, 'calendar.edit')} />}

      {!overview ? (
        <DatabaseNotice />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <Panel className="p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-ink">Board elections</h2>
            {overview.openElections.length === 0 ? (
              <p className="mt-3 leading-relaxed text-slate">
                No election is running right now. When the board opens one, you can run for a position or vote here.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-rule">
                {overview.openElections.map((election) => (
                  <li key={election.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="font-medium text-graphite">{election.title}</span>
                    <Badge tone={statusTone[election.status as keyof typeof statusTone] ?? 'neutral'}>
                      {election.status === 'voting_open' ? 'Vote now' : 'Taking candidates'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            {can(user.permissions, 'elections.participate') && (
              <Link href="/hub/elections" className={`${buttonClass.primary} mt-6`}>
                Go to board elections
              </Link>
            )}
          </Panel>

          {(overview.roster || overview.pendingApplications !== null) && (
            <Panel className="p-6">
              <h2 className="text-lg font-semibold text-ink">
                <Link href="/hub/members" className="hover:underline">
                  Members
                </Link>
              </h2>
              {overview.roster && (
                <>
                  <p className="font-wide mt-2 text-4xl font-bold text-ink">{overview.roster.total}</p>
                  <p className="text-sm text-slate">current members, {overview.roster.signedIn} signed in so far</p>
                </>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                {!!overview.pendingApplications && (
                  <Link href="/hub/admin/applications" className={buttonClass.primary}>
                    Review {overview.pendingApplications} application
                    {overview.pendingApplications === 1 ? '' : 's'}
                  </Link>
                )}
                {overview.pendingApplications === 0 && !overview.roster && (
                  <p className="text-sm text-slate">No applications are waiting.</p>
                )}
                {overview.roster && (
                  <Link href="/hub/members" className={buttonClass.secondary}>
                    {can(user.permissions, 'roster.edit') || can(user.permissions, 'roles.assign')
                      ? 'Manage members'
                      : 'See members'}
                  </Link>
                )}
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
