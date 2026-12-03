'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { api } from '@/lib/api-client';
import { searchClubs } from '@/lib/club-search';
import { FIELD_INTERESTS, LINKEDIN_RE, MAJORS, MAX_CLUBS, canonicalClub, checkPhotoUpload } from '@/lib/profile';
import type { DirectoryPerson, Experience } from '@/lib/types';
import { Panel, buttonClass, inputClass, labelClass } from '@/components/hub/ui';
import Avatar from './Avatar';
import HeadshotCropper from './HeadshotCropper';
import MemberCard from './MemberCard';
import ProfilePanel from './ProfilePanel';

type Row = Experience & { key: string };
type Draft = {
  grad_year: string;
  majors: string[];
  major_other: string;
  clubs: string[];
  field_interests: string[];
  field_other: string;
  linkedin_url: string;
  show_email: boolean;
  show_linkedin: boolean;
  experiences: Row[];
};
type Errors = Record<string, string>;

const MAX_EXPERIENCES = 20;
const LOCKED_HINT = 'Set by the board. Ask a board member to change it.';

let rowSeq = 0;
const rowKey = () => `exp${++rowSeq}`;

function toDraft(p: DirectoryPerson): Draft {
  return {
    grad_year: p.grad_year === null ? '' : String(p.grad_year),
    majors: p.majors,
    major_other: p.major_other,
    clubs: p.clubs,
    field_interests: p.field_interests,
    field_other: p.field_other,
    linkedin_url: p.linkedin_url,
    show_email: p.show_email,
    show_linkedin: p.show_linkedin,
    experiences: p.experiences.map((e) => ({ ...e, key: rowKey() })),
  };
}

/** A row as the API takes it, trimmed and without the local key. */
const toExperience = (r: Row): Experience => ({
  ...(r.id ? { id: r.id } : {}),
  kind: r.kind,
  company: r.company.trim(),
  role: r.role.trim(),
  term: r.term.trim(),
  is_current: r.is_current,
});

const withoutKey = (e: Errors, key: string): Errors => {
  const next = { ...e };
  delete next[key];
  return next;
};

const blankRow = (r: Row) => !r.company.trim() && !r.role.trim() && !r.term.trim();

/** A draft as comparable text: no local row keys, blank rows ignored. */
const draftSignature = (d: Draft) =>
  JSON.stringify({
    ...d,
    experiences: d.experiences.filter((r) => !blankRow(r)).map((r) => ({ ...r, key: undefined })),
  });

const tooLong = (v: string, max: number) => (v.trim().length > max ? `Shorten this to ${max} characters or fewer.` : '');

/** The error for one field key, or '' when it's fine. */
function fieldError(key: string, d: Draft): string {
  if (key === 'major_other') return d.majors.includes('Other') ? tooLong(d.major_other, 60) : '';
  if (key === 'field_other') return d.field_interests.includes('Other') ? tooLong(d.field_other, 60) : '';
  if (key === 'linkedin_url') {
    const v = d.linkedin_url.trim();
    if (!v) return '';
    if (v.length > 200) return 'Shorten the link to 200 characters or fewer.';
    return LINKEDIN_RE.test(v) ? '' : 'Use a link that starts with https://www.linkedin.com/';
  }
  const m = key.match(/^(exp\d+)-(company|role|term)$/);
  const row = m && d.experiences.find((r) => r.key === m[1]);
  if (!m || !row || blankRow(row)) return '';
  const value = row[m[2] as 'company' | 'role' | 'term'];
  if (m[2] === 'company') return value.trim() ? tooLong(value, 80) : 'Add the company.';
  if (m[2] === 'role') return value.trim() ? tooLong(value, 80) : 'Add the role.';
  return tooLong(value, 40);
}

function allErrors(d: Draft): Errors {
  const keys = ['major_other', 'field_other', 'linkedin_url'];
  for (const r of d.experiences) keys.push(`${r.key}-company`, `${r.key}-role`, `${r.key}-term`);
  const out: Errors = {};
  for (const k of keys) {
    const e = fieldError(k, d);
    if (e) out[k] = e;
  }
  return out;
}

/** DOM id for a field key. */
const fieldId = (key: string) => `pf-${key}`;

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Panel className="p-5 sm:p-6">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {description && <p className="mt-1 text-sm text-slate">{description}</p>}
      <div className="mt-4">{children}</div>
    </Panel>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={`${id}-error`} className="mt-1.5 text-sm text-alert">
      {message}
    </p>
  );
}

function CheckOption({
  checked,
  onChange,
  title,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <label
      title={title}
      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-rule px-3 py-2 text-sm text-graphite hover:border-graphite has-[:checked]:border-ink has-[:checked]:bg-mist has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/30"
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 shrink-0 accent-ink"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/**
 * The profile editor with a live card preview. Members use it on My profile;
 * the board reuses it to edit anyone (`adminFields`), which always unlocks class year.
 * Saves send the full profile, since the admin endpoint treats a save as a full replace.
 */
export default function ProfileForm({
  initial,
  gradYearLocked,
  saveUrl,
  photoUrl,
  adminFields = false,
  showPreview = true,
  onSaved,
  onDirtyChange,
}: {
  initial: DirectoryPerson;
  gradYearLocked: boolean;
  /** PUT endpoint for the profile, e.g. /api/profile */
  saveUrl: string;
  /** POST/DELETE endpoint for the headshot, e.g. /api/profile/photo */
  photoUrl: string;
  adminFields?: boolean;
  /** The live card preview beside the form. Off where the form sits in a narrow panel. */
  showPreview?: boolean;
  onSaved?: (person: DirectoryPerson) => void;
  /** Called when the form gains or loses unsaved changes, so a host panel can guard closing. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [person, setPerson] = useState(initial);
  const [draft, setDraft] = useState(() => toDraft(initial));
  const [locked, setLocked] = useState(gradYearLocked);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [clubText, setClubText] = useState('');
  const [clubError, setClubError] = useState('');
  const [clubOpen, setClubOpen] = useState(false);
  const [clubActive, setClubActive] = useState(-1);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const focusAfterAdd = useRef<string | null>(null);

  const yearDisabled = locked && !adminFields;

  useEffect(() => {
    if (serverError) alertRef.current?.focus();
  }, [serverError]);

  // Unsaved changes: the draft differs from the last saved profile, or a club is typed but not added
  const dirty = useMemo(
    () => clubText.trim() !== '' || draftSignature(draft) !== draftSignature(toDraft(person)),
    [draft, person, clubText]
  );
  const reportDirty = useRef(onDirtyChange);
  reportDirty.current = onDirtyChange;
  // Layout effect, so a host reading the flag in a key handler right after typing sees it
  useLayoutEffect(() => {
    reportDirty.current?.(dirty);
  }, [dirty]);

  useEffect(() => {
    if (!focusAfterAdd.current) return;
    document.getElementById(focusAfterAdd.current)?.focus();
    focusAfterAdd.current = null;
  });

  const years = useMemo(() => {
    const now = new Date().getUTCFullYear();
    const list = Array.from({ length: 7 }, (_, i) => now - 1 + i);
    // Keep a stored year outside the range (an alum's, say) selectable
    if (person.grad_year !== null && !list.includes(person.grad_year)) list.push(person.grad_year);
    return list.sort((a, b) => a - b);
  }, [person.grad_year]);

  const preview: DirectoryPerson = useMemo(
    () => ({
      ...person,
      grad_year: draft.grad_year ? Number(draft.grad_year) : null,
      majors: draft.majors,
      major_other: draft.major_other.trim(),
      clubs: draft.clubs,
      field_interests: draft.field_interests,
      field_other: draft.field_other.trim(),
      linkedin_url: draft.linkedin_url.trim(),
      show_email: draft.show_email,
      show_linkedin: draft.show_linkedin,
      experiences: draft.experiences
        .filter((r) => r.company.trim())
        .map(toExperience),
    }),
    [person, draft],
  );

  /** Update the draft and clear the error on the field being edited. */
  const edit = (patch: Partial<Draft>, clearKey?: string) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (clearKey && errors[clearKey]) setErrors((e) => withoutKey(e, clearKey));
  };
  const blur = (key: string) => {
    const message = fieldError(key, draft);
    setErrors((e) => (message ? { ...e, [key]: message } : withoutKey(e, key)));
  };
  const describedBy = (key: string) => (errors[key] ? `${fieldId(key)}-error` : undefined);

  const toggle = (list: string[], value: string, on: boolean) =>
    on ? [...list.filter((v) => v !== value), value] : list.filter((v) => v !== value);

  const editRow = (key: string, patch: Partial<Experience>, field?: string) =>
    edit(
      { experiences: draft.experiences.map((r) => (r.key === key ? { ...r, ...patch } : r)) },
      field ? `${key}-${field}` : undefined,
    );

  const addRow = () => {
    const key = rowKey();
    focusAfterAdd.current = fieldId(`${key}-company`);
    edit({
      experiences: [...draft.experiences, { key, kind: 'internship', company: '', role: '', term: '', is_current: false }],
    });
  };
  const removeRow = (key: string) => {
    edit({ experiences: draft.experiences.filter((r) => r.key !== key) });
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith(`${key}-`))));
  };

  /** Add the typed club. Returns the new list, or null when it can't be added. */
  const addClub = (): string[] | null => {
    const text = clubText.trim();
    if (!text) return draft.clubs;
    const name = canonicalClub(text);
    if (!name) {
      setClubError('Pick a club from the MaizePages list. Start typing to see matches.');
      return null;
    }
    if (draft.clubs.some((c) => c === name)) {
      setClubText('');
      return draft.clubs;
    }
    if (draft.clubs.length >= MAX_CLUBS) {
      setClubError(`You can list up to ${MAX_CLUBS} clubs. Remove one to add another.`);
      return null;
    }
    const clubs = [...draft.clubs, name];
    edit({ clubs });
    setClubText('');
    setClubError('');
    return clubs;
  };

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    const problem = checkPhotoUpload(file.type, 0);
    if (problem) {
      setPhotoError('Choose a JPEG, PNG or WebP photo.');
      return;
    }
    setPhotoError('');
    setCropFile(file);
  };

  const applyPhoto = (photo_url: string | null, has_uploaded_photo: boolean) => {
    const next = { ...person, photo_url, has_uploaded_photo };
    setPerson(next);
    onSaved?.(next);
  };

  const uploadPhoto = async (blob: Blob) => {
    const form = new FormData();
    form.append('photo', blob, 'headshot.jpg');
    let response: Response;
    try {
      response = await fetch(photoUrl, { method: 'POST', body: form });
    } catch {
      throw new Error('The photo didn’t upload. Check your connection and try again.');
    }
    const data = (await response.json().catch(() => ({}))) as { photo_url?: string; error?: string };
    if (!response.ok) throw new Error(data.error || 'The photo didn’t upload. Try again.');
    setCropFile(null);
    setPhotoError('');
    applyPhoto(data.photo_url ?? null, true);
    toast.success('Photo updated');
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    setPhotoError('');
    try {
      const response = await fetch(photoUrl, { method: 'DELETE' }).catch(() => null);
      if (!response) throw new Error('The photo wasn’t removed. Check your connection and try again.');
      const data = (await response.json().catch(() => ({}))) as { photo_url?: string | null; error?: string };
      if (!response.ok) throw new Error(data.error || 'The photo wasn’t removed. Try again.');
      applyPhoto(data.photo_url ?? null, false);
      toast.success('Photo removed');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'The photo wasn’t removed. Try again.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const clubs = addClub();
    const found = allErrors(draft);
    if (draft.clubs.some((c) => !canonicalClub(c))) {
      found.clubs = 'Remove the clubs marked “not on list” and add each one from the MaizePages list.';
    }
    setErrors(found);
    const first = Object.keys(found)[0] ?? (clubs ? null : 'clubs');
    if (first) {
      document.getElementById(fieldId(first))?.focus();
      return;
    }

    const body: Record<string, unknown> = {
      majors: draft.majors,
      major_other: draft.majors.includes('Other') ? draft.major_other.trim() : '',
      clubs,
      field_interests: draft.field_interests,
      field_other: draft.field_interests.includes('Other') ? draft.field_other.trim() : '',
      linkedin_url: draft.linkedin_url.trim(),
      show_email: draft.show_email,
      show_linkedin: draft.show_linkedin,
      experiences: draft.experiences
        .filter((r) => !blankRow(r))
        .map(toExperience),
    };
    if (!yearDisabled) body.grad_year = draft.grad_year ? Number(draft.grad_year) : null;

    setSaving(true);
    setServerError('');
    try {
      const res = await api<{ person: DirectoryPerson; gradYearLocked?: boolean }>(saveUrl, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      setPerson(res.person);
      setDraft(toDraft(res.person));
      setLocked(typeof res.gradYearLocked === 'boolean' ? res.gradYearLocked : res.person.grad_year !== null);
      setErrors({});
      toast.success('Profile saved');
      onSaved?.(res.person);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : adminFields ? 'The profile wasn’t saved. Try again.' : 'Your profile wasn’t saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const hasUpload = person.has_uploaded_photo;
  const clubMatches = useMemo(() => searchClubs(clubText, draft.clubs), [clubText, draft.clubs]);
  const clubListId = `${fieldId('clubs')}-listbox`;
  const clubOptionId = (i: number) => `${fieldId('clubs')}-option-${i}`;
  const clubListShown = clubOpen && clubText.trim() !== '';
  const clubActiveId = clubListShown && clubActive >= 0 && clubActive < clubMatches.length ? clubOptionId(clubActive) : undefined;

  /** Add a club picked from the dropdown. */
  const chooseClub = (name: string) => {
    if (draft.clubs.length >= MAX_CLUBS) {
      setClubError(`You can list up to ${MAX_CLUBS} clubs. Remove one to add another.`);
      return;
    }
    edit({ clubs: [...draft.clubs, name] });
    setClubText('');
    setClubError('');
    setClubOpen(false);
    setClubActive(-1);
  };

  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)] gap-8 ${showPreview ? 'lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start' : ''}`}
    >
      {showPreview && (
        <aside aria-labelledby="pf-preview-title" className="lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1">
          <h2 id="pf-preview-title" className="text-sm font-semibold text-graphite">
            Preview
          </h2>
          <p className="mt-1 text-sm text-slate">Your card in the directory. Select it to see your full profile.</p>
          <div className="mx-auto mt-3 max-w-[240px]">
            <MemberCard person={preview} onOpen={() => setPreviewOpen(true)} />
          </div>
        </aside>
      )}

      {/* A size container, so the field grids fit both the page and the board's narrow edit panel */}
      <form noValidate onSubmit={submit} className="@container min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
        {serverError && (
          <div
            ref={alertRef}
            role="alert"
            tabIndex={-1}
            className="rounded-xl border border-alert/30 bg-alert-soft px-5 py-4 text-sm text-alert focus:outline-none"
          >
            <p className="font-semibold">{adminFields ? 'The profile wasn’t saved' : 'Your profile wasn’t saved'}</p>
            <p className="mt-1">{serverError}</p>
          </div>
        )}

        <Section title="Photo" description="A clear headshot helps the cohort put names to faces.">
          <div className="flex flex-wrap items-center gap-4">
            <Avatar name={person.name} photoUrl={person.photo_url} size={72} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={buttonClass.secondary}
                onClick={() => fileRef.current?.click()}
                disabled={photoBusy}
              >
                Upload photo
              </button>
              {hasUpload && (
                <button type="button" className={buttonClass.quiet} onClick={removePhoto} disabled={photoBusy}>
                  {photoBusy ? 'Removing…' : 'Remove photo'}
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              id={fieldId('photo')}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Upload photo"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
          <p className="mt-3 text-sm text-slate">JPEG, PNG or WebP. You’ll crop it to a circle next.</p>
          {photoError && (
            <p role="alert" className="mt-2 text-sm text-alert">
              {photoError}
            </p>
          )}
        </Section>

        <Section title="Class year">
          <label htmlFor={fieldId('grad_year')} className={labelClass}>
            Graduation year
          </label>
          <select
            id={fieldId('grad_year')}
            value={draft.grad_year}
            disabled={yearDisabled}
            aria-describedby={`${fieldId('grad_year')}-hint`}
            onChange={(e) => edit({ grad_year: e.target.value })}
            className={`${inputClass} mt-1.5 max-w-xs disabled:cursor-not-allowed disabled:bg-mist disabled:text-slate`}
          >
            <option value="">Not set</option>
            {years.map((y) => (
              <option key={y} value={y}>
                Class of {y}
              </option>
            ))}
          </select>
          <p id={`${fieldId('grad_year')}-hint`} className="mt-1.5 text-sm text-slate">
            {yearDisabled
              ? LOCKED_HINT
              : adminFields
                ? 'Members can set this once. After that, only the board can change it.'
                : 'You can set this once. After that, a board member changes it.'}
          </p>
        </Section>

        <Section title="Majors" description="Choose all that apply.">
          <fieldset>
            <legend className="sr-only">Majors</legend>
            <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2">
              {MAJORS.map((m) => (
                <CheckOption
                  key={m.value}
                  title={m.long}
                  checked={draft.majors.includes(m.value)}
                  onChange={(on) => edit({ majors: toggle(draft.majors, m.value, on) })}
                >
                  <span className="font-semibold">{m.label}</span>
                  {m.long !== m.label && <span className="text-slate"> · {m.long}</span>}
                </CheckOption>
              ))}
            </div>
          </fieldset>
          {draft.majors.includes('Other') && (
            <div className="mt-4">
              <label htmlFor={fieldId('major_other')} className={labelClass}>
                Other major
              </label>
              <input
                id={fieldId('major_other')}
                value={draft.major_other}
                onChange={(e) => edit({ major_other: e.target.value }, 'major_other')}
                onBlur={() => blur('major_other')}
                aria-invalid={!!errors.major_other}
                aria-describedby={describedBy('major_other')}
                className={`${inputClass} mt-1.5`}
              />
              <FieldError id={fieldId('major_other')} message={errors.major_other} />
            </div>
          )}
        </Section>

        <Section title="Field interests" description={adminFields ? 'Where they’d like to work. Choose all that apply.' : 'Where you’d like to work. Choose all that apply.'}>
          <fieldset>
            <legend className="sr-only">Field interests</legend>
            <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2">
              {FIELD_INTERESTS.map((f) => (
                <CheckOption
                  key={f}
                  checked={draft.field_interests.includes(f)}
                  onChange={(on) => edit({ field_interests: toggle(draft.field_interests, f, on) })}
                >
                  {f}
                </CheckOption>
              ))}
            </div>
          </fieldset>
          {draft.field_interests.includes('Other') && (
            <div className="mt-4">
              <label htmlFor={fieldId('field_other')} className={labelClass}>
                Other field
              </label>
              <input
                id={fieldId('field_other')}
                value={draft.field_other}
                onChange={(e) => edit({ field_other: e.target.value }, 'field_other')}
                onBlur={() => blur('field_other')}
                aria-invalid={!!errors.field_other}
                aria-describedby={describedBy('field_other')}
                className={`${inputClass} mt-1.5`}
              />
              <FieldError id={fieldId('field_other')} message={errors.field_other} />
            </div>
          )}
        </Section>

        <Section title="Clubs" description={adminFields ? 'Other clubs and teams they’re part of.' : 'Other clubs and teams you’re part of.'}>
          <label htmlFor={fieldId('clubs')} className={labelClass}>
            Add a club from the MaizePages list
          </label>
          <div className="relative mt-1.5 flex gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                id={fieldId('clubs')}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={clubListShown && clubMatches.length > 0}
                aria-controls={clubListId}
                aria-activedescendant={clubActiveId}
                autoComplete="off"
                value={clubText}
                placeholder="Start typing, then pick a club from the list"
                onChange={(e) => {
                  setClubText(e.target.value);
                  setClubOpen(true);
                  setClubActive(0);
                  if (clubError) setClubError('');
                }}
                onFocus={() => setClubOpen(true)}
                onBlur={() => setClubOpen(false)}
                onKeyDown={(e) => {
                  const count = clubListShown ? clubMatches.length : 0;
                  if (e.key === 'ArrowDown' && count > 0) {
                    e.preventDefault();
                    setClubActive((i) => (i + 1) % count);
                  } else if (e.key === 'ArrowUp' && count > 0) {
                    e.preventDefault();
                    setClubActive((i) => (i <= 0 ? count - 1 : i - 1));
                  } else if (e.key === 'Escape' && clubListShown) {
                    e.preventDefault();
                    e.stopPropagation();
                    setClubOpen(false);
                    setClubActive(-1);
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (count > 0 && clubActive >= 0 && clubActive < count) chooseClub(clubMatches[clubActive]);
                    else addClub();
                  }
                }}
                aria-invalid={!!clubError || !!errors.clubs}
                aria-describedby={clubError || errors.clubs ? `${fieldId('clubs')}-error` : undefined}
                className={`${inputClass} w-full`}
              />
              {clubListShown && clubMatches.length > 0 && (
                <ul
                  id={clubListId}
                  role="listbox"
                  aria-label="Matching clubs"
                  className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-rule bg-white py-1 shadow-md"
                >
                  {clubMatches.map((name, i) => (
                    <li
                      key={name}
                      id={clubOptionId(i)}
                      role="option"
                      aria-selected={i === clubActive}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setClubActive(i)}
                      onClick={() => chooseClub(name)}
                      className={`cursor-pointer px-3 py-2 text-sm ${i === clubActive ? 'bg-mist text-ink' : 'text-graphite'}`}
                    >
                      {name}
                    </li>
                  ))}
                </ul>
              )}
              {clubListShown && clubMatches.length === 0 && (
                <p role="status" className="absolute z-20 mt-1 w-full rounded-md border border-rule bg-white px-3 py-2 text-sm text-slate shadow-md">
                  No clubs match. Try another word from the name.
                </p>
              )}
            </div>
            <button type="button" className={buttonClass.secondary} onClick={addClub}>
              Add
            </button>
          </div>
          <FieldError id={fieldId('clubs')} message={clubError || errors.clubs || ''} />
          {draft.clubs.length > 0 && (
            <ul aria-label={adminFields ? 'Clubs' : 'Your clubs'} className="mt-3 flex flex-wrap gap-2">
              {draft.clubs.map((c) => {
                const listed = !!canonicalClub(c);
                return (
                <li
                  key={c}
                  className={`inline-flex max-w-full items-center gap-1 rounded-full py-1 pl-3 pr-1 text-sm ${listed ? 'bg-mist text-graphite' : 'bg-rule text-ink'}`}
                >
                  <span className="min-w-0 truncate">{c}</span>
                  {!listed && <span className="shrink-0 text-xs text-slate">(not on list)</span>}
                  <button
                    type="button"
                    aria-label={`Remove ${c}`}
                    title={`Remove ${c}`}
                    onClick={() => edit({ clubs: draft.clubs.filter((x) => x !== c) })}
                    className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-slate hover:bg-rule hover:text-ink"
                  >
                    <XMarkIcon className="size-4" />
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="Experience" description={
            adminFields
              ? 'Internships and jobs. Mark the one they’re in now as current.'
              : 'Internships and jobs. Mark the one you’re in now as current.'
          }>
          {draft.experiences.length === 0 && <p className="text-sm text-slate">No experience added yet.</p>}
          <ul className="space-y-4">
            {draft.experiences.map((r, i) => {
              const id = (f: string) => fieldId(`${r.key}-${f}`);
              return (
                <li key={r.key} className="rounded-lg border border-rule p-4">
                  <p className="sr-only">Experience {i + 1}</p>
                  <div className="grid grid-cols-1 gap-3 @xl:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)]">
                    <div>
                      <label htmlFor={id('kind')} className={labelClass}>
                        Type
                      </label>
                      <select
                        id={id('kind')}
                        value={r.kind}
                        onChange={(e) => editRow(r.key, { kind: e.target.value === 'job' ? 'job' : 'internship' })}
                        className={`${inputClass} mt-1.5`}
                      >
                        <option value="internship">Internship</option>
                        <option value="job">Job</option>
                      </select>
                    </div>
                    {(['company', 'role'] as const).map((f) => (
                      <div key={f} className="min-w-0">
                        <label htmlFor={id(f)} className={labelClass}>
                          {f === 'company' ? 'Company' : 'Role'}
                        </label>
                        <input
                          id={id(f)}
                          value={r[f]}
                          placeholder={f === 'company' ? 'Ford Motor Co.' : 'Product intern'}
                          onChange={(e) => editRow(r.key, { [f]: e.target.value }, f)}
                          onBlur={() => blur(`${r.key}-${f}`)}
                          aria-invalid={!!errors[`${r.key}-${f}`]}
                          aria-describedby={describedBy(`${r.key}-${f}`)}
                          className={`${inputClass} mt-1.5`}
                        />
                        <FieldError id={id(f)} message={errors[`${r.key}-${f}`]} />
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-3">
                    <div className="w-full min-w-0 @lg:w-56">
                      <label htmlFor={id('term')} className={labelClass}>
                        Term
                      </label>
                      <input
                        id={id('term')}
                        value={r.term}
                        placeholder="Summer 2026"
                        onChange={(e) => editRow(r.key, { term: e.target.value }, 'term')}
                        onBlur={() => blur(`${r.key}-term`)}
                        aria-invalid={!!errors[`${r.key}-term`]}
                        aria-describedby={describedBy(`${r.key}-term`)}
                        className={`${inputClass} mt-1.5`}
                      />
                      <FieldError id={id('term')} message={errors[`${r.key}-term`]} />
                    </div>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-graphite">
                      <input
                        type="checkbox"
                        checked={r.is_current}
                        onChange={(e) => editRow(r.key, { is_current: e.target.checked })}
                        className="size-4 accent-ink"
                      />
                      Current
                    </label>
                    <button
                      type="button"
                      className={`${buttonClass.quiet} ml-auto`}
                      onClick={() => removeRow(r.key)}
                      aria-label={`Remove experience ${i + 1}${r.company.trim() ? ` at ${r.company.trim()}` : ''}`}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className={`${buttonClass.secondary} mt-4`}
            onClick={addRow}
            disabled={draft.experiences.length >= MAX_EXPERIENCES}
          >
            Add experience
          </button>
          {draft.experiences.length >= MAX_EXPERIENCES && (
            <p className="mt-2 text-sm text-slate">You’ve added the most experiences a profile can hold.</p>
          )}
        </Section>

        <Section title="Contact">
          <label htmlFor={fieldId('linkedin_url')} className={labelClass}>
            LinkedIn URL
          </label>
          <input
            id={fieldId('linkedin_url')}
            type="url"
            inputMode="url"
            autoComplete="url"
            value={draft.linkedin_url}
            placeholder="https://www.linkedin.com/in/your-name"
            onChange={(e) => edit({ linkedin_url: e.target.value }, 'linkedin_url')}
            onBlur={() => blur('linkedin_url')}
            aria-invalid={!!errors.linkedin_url}
            aria-describedby={describedBy('linkedin_url')}
            className={`${inputClass} mt-1.5`}
          />
          <FieldError id={fieldId('linkedin_url')} message={errors.linkedin_url} />
          <div className="mt-4 space-y-1">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-graphite">
              <input
                type="checkbox"
                checked={draft.show_email}
                onChange={(e) => edit({ show_email: e.target.checked })}
                className="size-4 accent-ink"
              />
              {adminFields ? 'Show their email to members' : 'Show my email to members'}
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-graphite">
              <input
                type="checkbox"
                checked={draft.show_linkedin}
                onChange={(e) => edit({ show_linkedin: e.target.checked })}
                className="size-4 accent-ink"
              />
              {adminFields ? 'Show their LinkedIn to members' : 'Show my LinkedIn to members'}
            </label>
          </div>
          <p className="mt-2 text-sm text-slate">{adminFields ? 'The board can always see their email.' : 'The board can always see your email.'}</p>
        </Section>

        <div className="flex justify-end">
          <button type="submit" className={`${buttonClass.primary} w-full sm:w-auto`} disabled={saving}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>

      {cropFile && <HeadshotCropper file={cropFile} onCancel={() => setCropFile(null)} onUse={uploadPhoto} />}
      {previewOpen && <ProfilePanel person={preview} onClose={() => setPreviewOpen(false)} />}
    </div>
  );
}
