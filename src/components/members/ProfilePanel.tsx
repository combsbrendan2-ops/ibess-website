'use client';
import type { ReactNode } from 'react';
import { ArrowTopRightOnSquareIcon, EnvelopeIcon } from '@heroicons/react/20/solid';
import type { DirectoryPerson } from '@/lib/types';
import { LINKEDIN_RE, MAJORS } from '@/lib/profile';
import { Badge } from '@/components/hub/ui';
import Avatar from './Avatar';
import SlideOver from './SlideOver';
import { classLine } from './format';

const majorLong = new Map(MAJORS.map((m) => [m.value, m.long]));

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-rule pt-5">
      <h3 className="text-sm font-semibold text-graphite">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** A slide-over from the right with someone's full profile. `children` is the slot for admin controls. */
export default function ProfilePanel({
  person,
  onClose,
  children,
}: {
  person: DirectoryPerson;
  onClose: () => void;
  children?: ReactNode;
}) {
  const cls = classLine(person);
  const majors = person.majors.map((m) =>
    m === 'Other' ? person.major_other || 'Other' : `${majorLong.get(m) ?? m} (${m})`
  );
  const interests = person.field_interests.map((f) => (f === 'Other' && person.field_other ? person.field_other : f));
  // Current roles first, keeping the stored order otherwise
  const experiences = [...person.experiences].sort((a, b) => Number(b.is_current) - Number(a.is_current));
  const titleId = 'profile-panel-title';
  const linkedin = LINKEDIN_RE.test(person.linkedin_url) ? person.linkedin_url : '';

  return (
    <SlideOver labelledBy={titleId} onClose={onClose} closeLabel="Close profile">
      <div className="space-y-5">
      <div className="flex flex-col items-center text-center">
        <Avatar name={person.name} photoUrl={person.photo_url} size={128} />
        <h2 id={titleId} className="mt-4 break-words font-wide text-xl font-bold tracking-tight text-ink">
          {person.name}
        </h2>
        {cls && <p className="mt-1 text-slate">{cls}</p>}
        {(person.email || linkedin) && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {person.email && (
              <a
                href={`mailto:${person.email}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-rule px-3 py-2 text-sm font-semibold text-graphite hover:border-graphite"
              >
                <EnvelopeIcon className="size-4 text-slate" aria-hidden />
                <span className="break-all">{person.email}</span>
              </a>
            )}
            {linkedin && (
              <a
                href={linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-rule px-3 py-2 text-sm font-semibold text-graphite hover:border-graphite"
              >
                LinkedIn
                <ArrowTopRightOnSquareIcon className="size-4 text-slate" aria-hidden />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
          </div>
        )}
      </div>

      {majors.length > 0 && (
        <Section title={majors.length > 1 ? 'Majors' : 'Major'}>
          <ul className="space-y-1 text-graphite">
            {majors.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Section>
      )}

      {interests.length > 0 && (
        <Section title="Field interests">
          <div className="flex flex-wrap gap-1.5">
            {interests.map((f) => (
              <Badge key={f} size="sm">
                {f}
              </Badge>
            ))}
          </div>
        </Section>
      )}

      {person.clubs.length > 0 && (
        <Section title="Clubs">
          <ul className="space-y-1 text-graphite">
            {person.clubs.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Section>
      )}

      {experiences.length > 0 && (
        <Section title="Experience">
          <ul className="space-y-2">
            {experiences.map((e, i) => (
              <li key={e.id ?? i} className="text-graphite">
                {[e.role, e.company, e.term].filter(Boolean).join(' · ')}
                {e.is_current && (
                  <span className="ml-2 align-middle">
                    <Badge size="sm" tone="ledger">
                      Current
                    </Badge>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {children}
      </div>
    </SlideOver>
  );
}
