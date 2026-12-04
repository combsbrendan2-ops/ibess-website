'use client';
import { useMemo, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { searchClubs } from '@/lib/club-search';
import { MAX_CLUBS, canonicalClub } from '@/lib/profile';
import { inputClass } from '@/components/hub/ui';

/**
 * A combobox over the MaizePages club list, as a controlled value. The same
 * behaviour as the club section on My profile, sized for the onboarding flow.
 */
export default function ClubPicker({
  id,
  clubs,
  onChange,
  describedBy,
}: {
  id: string;
  clubs: string[];
  onChange: (clubs: string[]) => void;
  describedBy?: string;
}) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState('');

  const matches = useMemo(() => searchClubs(text, clubs), [text, clubs]);
  const shown = open && text.trim() !== '';
  const listId = `${id}-listbox`;
  const optionId = (i: number) => `${id}-option-${i}`;

  const add = (name: string | null) => {
    if (!name) {
      setError('Pick a club from the MaizePages list. Start typing to see matches.');
      return;
    }
    if (!clubs.includes(name)) {
      if (clubs.length >= MAX_CLUBS) {
        setError(`You can list up to ${MAX_CLUBS} clubs. Remove one to add another.`);
        return;
      }
      onChange([...clubs, name]);
    }
    setText('');
    setError('');
    setActive(-1);
  };

  return (
    <div>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={shown && matches.length > 0}
          aria-controls={listId}
          aria-activedescendant={shown && active >= 0 && active < matches.length ? optionId(active) : undefined}
          aria-describedby={[error ? `${id}-error` : '', describedBy ?? ''].filter(Boolean).join(' ') || undefined}
          aria-invalid={!!error}
          autoComplete="off"
          value={text}
          placeholder="Start typing a club name"
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
            if (error) setError('');
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            const count = shown ? matches.length : 0;
            if (e.key === 'ArrowDown' && count > 0) {
              e.preventDefault();
              setActive((i) => (i + 1) % count);
            } else if (e.key === 'ArrowUp' && count > 0) {
              e.preventDefault();
              setActive((i) => (i <= 0 ? count - 1 : i - 1));
            } else if (e.key === 'Escape' && shown) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
            } else if (e.key === 'Enter' && text.trim()) {
              // Enter adds the club here instead of moving to the next question
              e.preventDefault();
              add(count > 0 && active >= 0 && active < count ? matches[active] : canonicalClub(text));
            }
          }}
          className={`${inputClass} text-base`}
        />
        {shown && matches.length > 0 && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Matching clubs"
            className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border border-rule bg-panel py-1 shadow-md"
          >
            {matches.map((name, i) => (
              <li
                key={name}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => add(name)}
                className={`cursor-pointer px-3 py-2 text-sm ${i === active ? 'bg-mist text-ink' : 'text-graphite'}`}
              >
                {name}
              </li>
            ))}
          </ul>
        )}
        {shown && matches.length === 0 && (
          <p role="status" className="absolute z-20 mt-1 w-full rounded-md border border-rule bg-panel px-3 py-2 text-sm text-slate shadow-md">
            No clubs match. Try another word from the name.
          </p>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-alert">
          {error}
        </p>
      )}
      {clubs.length > 0 && (
        <ul aria-label="Your clubs" className="mt-4 flex flex-wrap gap-2">
          {clubs.map((c) => (
            <li key={c} className="inline-flex max-w-full items-center gap-1 rounded-full bg-mist py-1 pl-3 pr-1 text-sm text-graphite">
              <span className="min-w-0 truncate">{c}</span>
              <button
                type="button"
                aria-label={`Remove ${c}`}
                title={`Remove ${c}`}
                onClick={() => onChange(clubs.filter((x) => x !== c))}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-slate hover:bg-rule hover:text-ink"
              >
                <XMarkIcon className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
