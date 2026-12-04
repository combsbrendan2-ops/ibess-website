import Link from 'next/link';
import { guardPanel } from '@/lib/panel-guard';
import { can } from '@/lib/roles';
import { Badge, DatabaseNotice, Notice, PageHeader, Panel, buttonClass } from '@/components/hub/ui';
import { listPolls, type PollSummary } from '@/lib/polls-db';

export const metadata = { title: 'Scheduling' };

const range = (p: PollSummary) => {
  const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const at = (d: string) => fmt.format(new Date(`${d}T12:00:00Z`));
  return p.dates.length === 1 ? at(p.dates[0]) : `${at(p.dates[0])} – ${at(p.dates[p.dates.length - 1])}`;
};

function PollList({ polls, manage }: { polls: PollSummary[]; manage: boolean }) {
  return (
    <ul className="space-y-3">
      {polls.map((p) => (
        <li key={p.id}>
          <Link href={`/hub/schedule/${p.id}`} className="block">
            <Panel className="flex flex-col gap-2 px-6 py-4 transition-colors hover:border-graphite sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-ink">{p.title}</p>
                <p className="text-sm text-slate">{range(p)} · {p.responded} of {p.invited} answered</p>
              </div>
              <div className="flex gap-2">
                {p.closed && <Badge size="sm">Closed</Badge>}
                {p.mine.invited && !p.closed && !p.mine.responded && <Badge size="sm" tone="amber">Needs your answer</Badge>}
                {p.mine.responded && <Badge size="sm" tone="ledger">You answered</Badge>}
                {manage && !p.mine.invited && <Badge size="sm">Not assigned to you</Badge>}
              </div>
            </Panel>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function SchedulePage() {
  const user = await guardPanel('scheduling');
  const manage = can(user.permissions, 'scheduling.manage');
  try {
    const polls = await listPolls(user.email, manage);
    const todo = polls.filter((p) => p.mine.invited && !p.closed && !p.mine.responded);
    const rest = polls.filter((p) => !todo.includes(p));
    return (
      <div className="space-y-8">
        <PageHeader
          title="Scheduling"
          description="Polls to find a time that works for everyone. Mark when you’re free; we remember your answers so the next one starts filled in."
          action={manage ? <Link href="/hub/schedule/new" className={buttonClass.primary}>New poll</Link> : undefined}
        />
        {polls.length === 0 && (
          <Notice title="Nothing to answer right now">
            {manage ? 'Create a poll and assign it to a team or a few people.' : 'When a board member sends you a poll, it will show up here.'}
          </Notice>
        )}
        {todo.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-semibold text-ink">Waiting for your answer</h2>
            <PollList polls={todo} manage={manage} />
          </section>
        )}
        {rest.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-semibold text-ink">{todo.length > 0 ? 'Other polls' : 'Polls'}</h2>
            <PollList polls={rest} manage={manage} />
          </section>
        )}
      </div>
    );
  } catch (error) {
    console.error('Could not load polls:', error);
    return (
      <div className="space-y-8">
        <PageHeader title="Scheduling" />
        <DatabaseNotice />
      </div>
    );
  }
}
