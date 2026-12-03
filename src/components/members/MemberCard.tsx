'use client';
import type { ReactNode } from 'react';
import { ADMIN_ROLE_ID } from '@/lib/roles';
import type { DirectoryPerson } from '@/lib/types';
import { Badge } from '@/components/hub/ui';
import Avatar from './Avatar';
import { classLine, currentJob, jobLine, majorLabels } from './format';

const cardClass =
  'relative flex h-full w-full min-w-0 flex-col items-center rounded-xl border border-rule bg-panel px-3 pb-5 pt-6 text-center hover:border-graphite';

/**
 * One person in the directory grid. The whole card is a button that opens their profile.
 * In select mode (`selection`) the whole card is instead a checkbox label.
 * `roleNames` and the sign-in and hidden tags show only for viewers who get that data (roster.view).
 */
export default function MemberCard({
  person,
  onOpen,
  roleNames,
  selection,
}: {
  person: DirectoryPerson;
  onOpen: (person: DirectoryPerson, card: HTMLButtonElement) => void;
  roleNames?: { id: string; name: string }[];
  selection?: { checked: boolean; onChange: (checked: boolean) => void };
}) {
  const cls = classLine(person);
  const majors = majorLabels(person).join(' / ');
  const job = currentJob(person);
  const tags =
    (roleNames?.length ?? 0) > 0 || person.signedIn === false || person.hidden ? (
      <span className="mt-3 flex w-full flex-wrap justify-center gap-1">
        {person.hidden && (
          <Badge size="sm" tone="amber">
            Hidden
          </Badge>
        )}
        {person.signedIn === false && <Badge size="sm">Not signed in yet</Badge>}
        {roleNames?.map((r) => (
          <Badge key={r.id} size="sm" tone={r.id === ADMIN_ROLE_ID ? 'cobalt' : 'neutral'}>
            {r.name}
          </Badge>
        ))}
      </span>
    ) : null;

  const body: ReactNode = (
    <>
      <Avatar name={person.name} photoUrl={person.photo_url} size={80} />
      <span className="mt-3 w-full break-words font-semibold leading-snug text-ink">{person.name}</span>
      {cls && <span className="mt-1 w-full text-sm text-slate">{cls}</span>}
      {majors && <span className="mt-0.5 w-full truncate text-sm text-slate">{majors}</span>}
      {job && <span className="mt-2 line-clamp-2 w-full text-sm text-graphite">{jobLine(job)}</span>}
      {tags}
    </>
  );

  if (selection) {
    return (
      <label
        className={`${cardClass} cursor-pointer has-[:checked]:border-ink has-[:checked]:bg-mist has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/30`}
      >
        <input
          type="checkbox"
          checked={selection.checked}
          onChange={(e) => selection.onChange(e.target.checked)}
          aria-label={`Select ${person.name}`}
          className="absolute left-3 top-3 size-4 accent-ink"
        />
        {body}
      </label>
    );
  }

  return (
    <button type="button" onClick={(e) => onOpen(person, e.currentTarget)} aria-haspopup="dialog" className={cardClass}>
      {body}
    </button>
  );
}
