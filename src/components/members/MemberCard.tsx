'use client';
import type { DirectoryPerson } from '@/lib/types';
import Avatar from './Avatar';
import { classLine, currentJob, jobLine, majorLabels } from './format';

/** One person in the directory grid. The whole card is a button that opens their profile. */
export default function MemberCard({
  person,
  onOpen,
}: {
  person: DirectoryPerson;
  onOpen: (person: DirectoryPerson, card: HTMLButtonElement) => void;
}) {
  const cls = classLine(person);
  const majors = majorLabels(person).join(' / ');
  const job = currentJob(person);

  return (
    <button
      type="button"
      onClick={(e) => onOpen(person, e.currentTarget)}
      aria-haspopup="dialog"
      className="flex h-full w-full min-w-0 flex-col items-center rounded-xl border border-rule bg-panel px-3 pb-5 pt-6 text-center hover:border-graphite"
    >
      <Avatar name={person.name} photoUrl={person.photo_url} size={80} />
      <span className="mt-3 w-full break-words font-semibold leading-snug text-ink">{person.name}</span>
      {cls && <span className="mt-1 w-full text-sm text-slate">{cls}</span>}
      {majors && <span className="mt-0.5 w-full truncate text-sm text-slate">{majors}</span>}
      {job && <span className="mt-2 line-clamp-2 w-full text-sm text-graphite">{jobLine(job)}</span>}
    </button>
  );
}
