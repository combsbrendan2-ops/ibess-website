'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MagnifyingGlassIcon } from '@heroicons/react/20/solid';
import { api } from '@/lib/api-client';
import type { Permission } from '@/lib/roles';
import type { DirectoryPerson } from '@/lib/types';
import { FIELD_INTERESTS, MAJORS, matchesQuery } from '@/lib/profile';
import { Notice, buttonClass, inputClass, labelClass } from '@/components/hub/ui';
import MemberCard from './MemberCard';
import ProfilePanel from './ProfilePanel';

type DirectoryData = { people: DirectoryPerson[]; clubs: string[]; companies: string[] };
type Filters = { cls: string; major: string; field: string; club: string; company: string };

const ALL = '';
const ALUMNI = 'alumni';
const NO_FILTERS: Filters = { cls: ALL, major: ALL, field: ALL, club: ALL, company: ALL };

/** Toolbar controls share one height and text size */
const control = `${inputClass.replace('py-2.5', 'py-0')} h-10 text-sm`;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function matchesFilters(p: DirectoryPerson, f: Filters): boolean {
  if (f.cls === ALUMNI && !p.alumni) return false;
  if (f.cls && f.cls !== ALUMNI && (p.alumni || String(p.grad_year) !== f.cls)) return false;
  if (f.major && !p.majors.includes(f.major)) return false;
  if (f.field && !p.field_interests.includes(f.field)) return false;
  if (f.club && !p.clubs.some((c) => same(c, f.club))) return false;
  if (f.company && !p.experiences.some((e) => same(e.company, f.company))) return false;
  return true;
}

function SkeletonGrid() {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex flex-col items-center rounded-xl border border-rule bg-panel px-3 pb-5 pt-6">
          <div className="size-20 rounded-full bg-mist motion-safe:animate-pulse" />
          <div className="mt-3 h-4 w-24 max-w-full rounded bg-mist motion-safe:animate-pulse" />
          <div className="mt-2 h-3 w-32 max-w-full rounded bg-mist motion-safe:animate-pulse" />
          <div className="mt-2 h-3 w-16 max-w-full rounded bg-mist motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

function Select({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; title?: string }[];
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={`${labelClass} mb-1`}>
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={control}>
        <option value={ALL}>All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value} title={o.title}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The member directory: search, filters, a photo grid and a profile slide-over. */
export default function MembersDirectory({
  currentEmail,
  permissions,
}: {
  currentEmail: string;
  permissions: Permission[];
}) {
  // Reserved for the admin layer (roles, hide, edit)
  void currentEmail;
  void permissions;

  const [data, setData] = useState<DirectoryData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // People are identified by their index in the loaded list: hidden emails come back as '', so email isn't unique
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const cardRef = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setData(await api<DirectoryData>('/api/members'));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const people = useMemo(() => data?.people ?? [], [data]);

  const classOptions = useMemo(() => {
    const years = [...new Set(people.filter((p) => !p.alumni && p.grad_year !== null).map((p) => p.grad_year!))].sort((a, b) => a - b);
    const options = years.map((y) => ({ value: String(y), label: `Class of ${y}` }));
    if (people.some((p) => p.alumni)) options.push({ value: ALUMNI, label: 'Alumni' });
    return options;
  }, [people]);

  const shown = useMemo(
    () =>
      people
        .map((person, index) => ({ person, index }))
        .filter(({ person }) => matchesFilters(person, filters) && matchesQuery(person, query)),
    [people, filters, query]
  );

  const filtering = query.trim() !== '' || Object.values(filters).some(Boolean);
  const setFilter = (key: keyof Filters) => (value: string) => setFilters((f) => ({ ...f, [key]: value }));
  const clearFilters = () => {
    setQuery('');
    setFilters(NO_FILTERS);
  };

  const open = openIndex === null ? null : (people[openIndex] ?? null);
  const closePanel = useCallback(() => {
    setOpenIndex(null);
    // The focus trap restores focus too; this covers browsers that don't focus a button on click
    requestAnimationFrame(() => {
      if (cardRef.current && document.contains(cardRef.current)) cardRef.current.focus();
    });
  }, []);

  if (loadError) {
    return (
      <Notice title="The directory didn’t load" tone="alert">
        <p>{loadError}</p>
        <button type="button" onClick={load} className={`${buttonClass.secondary} mt-3`}>
          Try again
        </button>
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div>
          <label htmlFor="member-search" className={`${labelClass} mb-1`}>
            Search members
          </label>
          <div className="relative">
            <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate" />
            <input
              id="member-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, company, role, club or major"
              autoComplete="off"
              className={`${control} pl-9`}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Select id="filter-class" label="Class" value={filters.cls} onChange={setFilter('cls')} options={classOptions} />
          <Select
            id="filter-major"
            label="Major"
            value={filters.major}
            onChange={setFilter('major')}
            options={MAJORS.map((m) => ({ value: m.value, label: m.label, title: m.long }))}
          />
          <Select
            id="filter-field"
            label="Field interest"
            value={filters.field}
            onChange={setFilter('field')}
            options={FIELD_INTERESTS.map((f) => ({ value: f, label: f }))}
          />
          <Select
            id="filter-club"
            label="Club"
            value={filters.club}
            onChange={setFilter('club')}
            options={(data?.clubs ?? []).map((c) => ({ value: c, label: c }))}
          />
          <Select
            id="filter-company"
            label="Company"
            value={filters.company}
            onChange={setFilter('company')}
            options={(data?.companies ?? []).map((c) => ({ value: c, label: c }))}
          />
        </div>
        {data && (
          <div className="flex min-h-9 items-center justify-between gap-3">
            <p className="text-sm text-slate" aria-live="polite">
              {shown.length} {shown.length === 1 ? 'member' : 'members'}
            </p>
            {filtering && (
              <button type="button" onClick={clearFilters} className={buttonClass.quiet}>
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {!data ? (
        <>
          <p className="sr-only" role="status">
            Loading members
          </p>
          <SkeletonGrid />
        </>
      ) : people.length === 0 ? (
        <Notice title="No one is on the roster yet." />
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-rule px-6 py-10 text-center">
          <p className="font-semibold text-ink">No members match.</p>
          <p className="mt-1 text-slate">Try a shorter search or fewer filters.</p>
          <button type="button" onClick={clearFilters} className={`${buttonClass.secondary} mt-4`}>
            Clear filters
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map(({ person, index }) => (
            <li key={index} className="min-w-0">
              <MemberCard
                person={person}
                onOpen={(_, card) => {
                  cardRef.current = card;
                  setOpenIndex(index);
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {open && <ProfilePanel person={open} onClose={closePanel} />}
    </div>
  );
}
