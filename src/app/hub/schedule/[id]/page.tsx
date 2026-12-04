import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/session';
import { guardPanel } from '@/lib/panel-guard';
import { can } from '@/lib/roles';
import { Badge, PageHeader, buttonClass } from '@/components/hub/ui';
import PollView from '@/components/hub/schedule/PollView';
import PollAdminBar from '@/components/hub/schedule/PollAdminBar';
import { cleanSlots, prefillFromDefaults } from '@/lib/polls';
import { getDefaults, getPoll, getResponse, loadPollPeople } from '@/lib/polls-db';
import { listTeams } from '@/lib/teams-db';

export default async function PollPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await guardPanel('scheduling');
  const manage = can(user.permissions, 'scheduling.manage');

  // Missing polls and polls you're not assigned to look the same
  const poll = await getPoll(id, user.email, manage);
  if (!poll) notFound();

  const { people, responses } = await loadPollPeople(poll.id);
  const invited = people.some((p) => p.email === user.email);

  // Start from this poll's own answers; otherwise from the pattern saved last time
  let initial: string[] = [];
  let prefilled = false;
  let hasSaved = false;
  if (invited) {
    const mine = await getResponse(poll.id, user.email);
    const saved = await getDefaults(user.email);
    hasSaved = saved !== null;
    if (mine) initial = cleanSlots(poll, mine);
    else if (saved) {
      initial = prefillFromDefaults(saved, poll);
      prefilled = initial.length > 0;
    }
  }

  const teams = manage ? await listTeams().catch(() => []) : [];

  return (
    <div className="space-y-8">
      <PageHeader
        title={poll.title}
        description={poll.description || undefined}
        action={<Link href="/hub/schedule" className={buttonClass.secondary}>All polls</Link>}
      />
      {poll.closed && <Badge tone="amber">Closed</Badge>}
      <PollView
        poll={poll}
        people={people}
        responses={responses}
        me={invited ? user.email : null}
        initialSelected={initial}
        prefilled={prefilled}
        hasSavedPattern={hasSaved}
      />
      {manage && <PollAdminBar pollId={poll.id} closed={poll.closed} teams={teams} />}
    </div>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const poll = user ? await getPoll(id, user.email, can(user.permissions, 'scheduling.manage')).catch(() => null) : null;
  return { title: poll?.title ?? 'Poll' };
}
