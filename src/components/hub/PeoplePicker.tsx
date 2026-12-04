'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api-client';
import type { Person } from '@/lib/people-search';
import { inputClass } from './ui';

/**
 * Type a name or email, pick from the matches that drop down (like the "To"
 * field of an email). Calls onPick once per choice and clears itself, so the
 * parent decides what a pick means (usually: show a chip, or save right away).
 */
export default function PeoplePicker({
  onPick,
  exclude = [],
  disabled,
  placeholder = 'Type a name or email',
  label = 'Add people',
}: {
  onPick: (person: Person) => void;
  /** Emails already chosen, left out of the matches. */
  exclude?: readonly string[];
  disabled?: boolean;
  placeholder?: string;
  label?: string;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Person[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      return;
    }
    const ticket = ++latest.current;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await api<{ people: Person[] }>(`/api/admin/people?q=${encodeURIComponent(q)}`);
        if (ticket !== latest.current) return; // a newer search is in flight
        setResults(data.people);
        setFailed(false);
        setActive(0);
      } catch {
        if (ticket === latest.current) setFailed(true);
      } finally {
        if (ticket === latest.current) setLoading(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const shown = results.filter((p) => !exclude.includes(p.email));

  function choose(person: Person) {
    onPick(person);
    setQuery('');
    setResults([]);
    setOpen(false);
  }

  const showList = open && query.trim().length > 0;

  return (
    <div ref={box} className="relative">
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={showList && shown.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && shown[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        disabled={disabled}
        value={query}
        placeholder={placeholder}
        className={inputClass}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, Math.max(shown.length - 1, 0)));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter') {
            // Never submit the surrounding form from the picker
            e.preventDefault();
            if (showList && shown[active]) choose(shown[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {showList && shown.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border border-rule bg-panel py-1 shadow-lg"
        >
          {shown.map((person, i) => (
            <li
              key={person.email}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(person);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 ${i === active ? 'bg-mist' : ''}`}
            >
              <span className="block font-medium text-ink">{person.name || person.email}</span>
              {person.name && <span className="block text-sm text-slate">{person.email}</span>}
            </li>
          ))}
        </ul>
      )}
      {showList && shown.length === 0 && (
        <p role="status" className="absolute z-20 mt-1 w-full rounded-md border border-rule bg-panel px-3 py-2 text-sm text-slate shadow-lg">
          {loading ? 'Searching…' : failed ? 'Search failed. Try again.' : 'No one on the roster matches.'}
        </p>
      )}
    </div>
  );
}
