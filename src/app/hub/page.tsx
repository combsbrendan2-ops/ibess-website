import Link from 'next/link';
import { getCurrentUser } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';
import { can, ROLE_INFO } from '@/lib/roles';
import type { UserRole } from '@/types/next-auth';
import { Badge, DatabaseNotice, PageHeader, Panel, buttonClass, statusTone } from '@/components/hub/ui';

type Overview = {
  openElections: { id: string; title: string; status: string }[];
  roster: { total: number; signedIn: number; pendingApplications: number } | null;
};

async function loadOverview(roles: string[]): Promise<Overview> {
  const supabase = getSupabase();
  const { data: elections, error } = await supabase
    .from('elections')
    .select('id, title, status')
    .in('status', ['applications_open', 'voting_open']);
  if (error) throw error;

  let roster: Overview['roster'] = null;
  if (can(roles, 'roster.manage')) {
    const { data: rows, error: rosterError } = await supabase.from('roster').select('email');
    if (rosterError) throw rosterError;
    const emails = (rows ?? []).map((r) => r.email);
    let signedIn = 0;
    if (emails.length) {
      const { count, error: usersError } = await supabase
        .from('users')
        .select('id', { count: 'exact', head: true })
        .in('email', emails);
      if (usersError) throw usersError;
      signedIn = count ?? 0;
    }
    const { count: pending, error: pendingError } = await supabase
      .from('join_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');
    if (pendingError) throw pendingError;
    roster = { total: emails.length, signedIn, pendingApplications: pending ?? 0 };
  }

  return { openElections: elections ?? [], roster };
}

export default async function HubOverview() {
  const user = (await getCurrentUser())!;
  const firstName = user.name.split(' ')[0] || 'there';
  const role = (['ADMIN', 'EXEC', 'MEMBER'] as UserRole[]).find((r) => user.roles.includes(r)) ?? 'MEMBER';

  let overview: Overview | null = null;
  try {
    overview = await loadOverview(user.roles);
  } catch (error) {
    console.error('Hub overview failed to load:', error);
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Hi, ${firstName}`}
        description={`Signed in as ${user.email}. Your access: ${ROLE_INFO[role].label.toLowerCase()}.`}
      />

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
            <Link href="/hub/elections" className={`${buttonClass.primary} mt-6`}>
              Go to board elections
            </Link>
          </Panel>

          {overview.roster && (
            <Panel className="p-6">
              <h2 className="text-lg font-semibold text-ink">Cohort roster</h2>
              <p className="font-wide mt-2 text-4xl font-bold text-ink">{overview.roster.total}</p>
              <p className="text-sm text-slate">
                on the roster, {overview.roster.signedIn} signed in so far
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {overview.roster.pendingApplications > 0 && (
                  <Link href="/hub/admin/applications" className={buttonClass.primary}>
                    Review {overview.roster.pendingApplications} application
                    {overview.roster.pendingApplications === 1 ? '' : 's'}
                  </Link>
                )}
                <Link href="/hub/admin/roster" className={buttonClass.secondary}>
                  Manage the roster
                </Link>
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
