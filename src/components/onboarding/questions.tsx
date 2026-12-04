'use client';
import { useRef, useState, type ReactNode } from 'react';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { FIELD_INTERESTS, LINKEDIN_RE, MAJORS, checkPhotoUpload } from '@/lib/profile';
import type { DirectoryPerson, Experience, QuestionKey } from '@/lib/types';
import { buttonClass, inputClass, labelClass } from '@/components/hub/ui';
import Avatar from '@/components/members/Avatar';
import HeadshotCropper from '@/components/members/HeadshotCropper';
import ClubPicker from './ClubPicker';

export type ExpRow = Experience & { key: string };

/** Everything the flow can fill, as the member edits it. */
export type Answers = {
  photo_url: string | null;
  has_uploaded_photo: boolean;
  grad_year: string;
  majors: string[];
  major_other: string;
  clubs: string[];
  field_interests: string[];
  field_other: string;
  experiences: ExpRow[];
  linkedin_url: string;
  show_email: boolean;
  show_linkedin: boolean;
};

let seq = 0;
const rowKey = () => `ob-exp${++seq}`;
const blankRow = (): ExpRow => ({ key: rowKey(), kind: 'internship', company: '', role: '', term: '', is_current: false });
const isBlank = (r: ExpRow) => !r.company.trim() && !r.role.trim() && !r.term.trim();

export function toAnswers(p: DirectoryPerson): Answers {
  return {
    photo_url: p.photo_url,
    has_uploaded_photo: p.has_uploaded_photo,
    grad_year: p.grad_year === null ? '' : String(p.grad_year),
    majors: p.majors,
    major_other: p.major_other,
    clubs: p.clubs,
    field_interests: p.field_interests,
    field_other: p.field_other,
    experiences: p.experiences.length ? p.experiences.map((e) => ({ ...e, key: rowKey() })) : [blankRow()],
    linkedin_url: p.linkedin_url,
    show_email: p.show_email,
    show_linkedin: p.show_linkedin,
  };
}

/** The message that keeps someone on a question, or '' when the answer can be saved. */
export function validate(key: QuestionKey, a: Answers): string {
  switch (key) {
    case 'photo':
      return a.has_uploaded_photo ? '' : 'Upload a photo, or choose Add later.';
    case 'grad_year':
      return a.grad_year ? '' : 'Choose your graduation year.';
    case 'majors':
      if (!a.majors.length) return 'Choose at least one major.';
      if (a.majors.includes('Other') && !a.major_other.trim()) return 'Type your other major.';
      return a.major_other.trim().length > 60 ? 'Shorten the other major to 60 characters or fewer.' : '';
    case 'clubs':
      return a.clubs.length ? '' : 'Add at least one club from the list.';
    case 'field_interests':
      if (!a.field_interests.length) return 'Choose at least one field.';
      if (a.field_interests.includes('Other') && !a.field_other.trim()) return 'Type your other field.';
      return a.field_other.trim().length > 60 ? 'Shorten the other field to 60 characters or fewer.' : '';
    case 'experiences': {
      const rows = a.experiences.filter((r) => !isBlank(r));
      if (!rows.length) return 'Add a company and role.';
      if (rows.some((r) => !r.company.trim() || !r.role.trim())) return 'Add a company and role for each experience.';
      if (rows.some((r) => r.company.trim().length > 80 || r.role.trim().length > 80)) return 'Shorten company and role to 80 characters or fewer.';
      return rows.some((r) => r.term.trim().length > 40) ? 'Shorten the term to 40 characters or fewer.' : '';
    }
    case 'linkedin': {
      const v = a.linkedin_url.trim();
      if (!v) return 'Paste your LinkedIn link.';
      if (v.length > 200) return 'Shorten the link to 200 characters or fewer.';
      return LINKEDIN_RE.test(v) ? '' : 'Use a link that starts with https://www.linkedin.com/';
    }
    case 'privacy':
      return '';
  }
}

/**
 * The full profile for PUT /api/profile (a full replace), with the answers so
 * far. Class year is only sent from its own question, since it can be set once.
 */
export function profileBody(a: Answers, key: QuestionKey): Record<string, unknown> {
  const body: Record<string, unknown> = {
    majors: a.majors,
    major_other: a.majors.includes('Other') ? a.major_other.trim() : '',
    clubs: a.clubs,
    field_interests: a.field_interests,
    field_other: a.field_interests.includes('Other') ? a.field_other.trim() : '',
    linkedin_url: a.linkedin_url.trim(),
    show_email: a.show_email,
    show_linkedin: a.show_linkedin,
    experiences: a.experiences
      .filter((r) => !isBlank(r))
      .map((r) => ({
        ...(r.id ? { id: r.id } : {}),
        kind: r.kind,
        company: r.company.trim(),
        role: r.role.trim(),
        term: r.term.trim(),
        is_current: r.is_current,
      })),
  };
  if (key === 'grad_year') body.grad_year = Number(a.grad_year);
  return body;
}

function Chip({ checked, onChange, title, children }: { checked: boolean; onChange: (on: boolean) => void; title?: string; children: ReactNode }) {
  return (
    <label
      title={title}
      className="inline-flex min-h-11 cursor-pointer select-none items-center rounded-full border border-rule bg-panel px-4 py-2 text-sm text-graphite transition-[background-color,border-color,color,transform] duration-150 hover:border-graphite active:scale-[0.97] has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/40"
    >
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only" />
      {children}
    </label>
  );
}

const toggle = (list: string[], value: string, on: boolean) => (on ? [...list.filter((v) => v !== value), value] : list.filter((v) => v !== value));

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (on: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-rule bg-panel px-4 py-3.5 hover:border-graphite has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/40">
      <span className="min-w-0">
        <span className="block font-medium text-ink">{label}</span>
        <span className="block text-sm text-slate">{hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full bg-rule transition-colors duration-200 peer-checked:bg-ink">
        <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? 'translate-x-5' : ''}`} />
      </span>
    </label>
  );
}

function PhotoInput({
  name,
  answers,
  upload,
}: {
  name: string;
  answers: Answers;
  upload: (blob: Blob) => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  return (
    <div className="flex flex-col items-center gap-5 py-2">
      <Avatar name={name} photoUrl={answers.photo_url} size={128} />
      <button type="button" className={buttonClass.secondary} onClick={() => fileRef.current?.click()}>
        {answers.has_uploaded_photo ? 'Choose a different photo' : 'Upload a photo'}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Upload a photo"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          if (checkPhotoUpload(f.type, 0)) {
            setError('Choose a JPEG, PNG or WebP photo.');
            return;
          }
          setError('');
          setFile(f);
        }}
      />
      <p className="text-sm text-slate">JPEG, PNG or WebP. You’ll crop it to a circle next.</p>
      {error && (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}
      {file && (
        <HeadshotCropper
          file={file}
          onCancel={() => setFile(null)}
          onUse={async (blob) => {
            await upload(blob);
            setFile(null);
          }}
        />
      )}
    </div>
  );
}

/** The input for one question. */
export function QuestionInput({
  qkey,
  inputId,
  answers,
  set,
  person,
  uploadPhoto,
}: {
  qkey: QuestionKey;
  inputId: string;
  answers: Answers;
  set: (patch: Partial<Answers>) => void;
  person: DirectoryPerson;
  uploadPhoto: (blob: Blob) => Promise<void>;
}) {
  switch (qkey) {
    case 'photo':
      return <PhotoInput name={person.name} answers={answers} upload={uploadPhoto} />;

    case 'grad_year': {
      const now = new Date().getUTCFullYear();
      const years = Array.from({ length: 7 }, (_, i) => now - 1 + i);
      return (
        <div>
          <label htmlFor={inputId} className="sr-only">
            Graduation year
          </label>
          <select id={inputId} value={answers.grad_year} onChange={(e) => set({ grad_year: e.target.value })} className={`${inputClass} text-base`}>
            <option value="">Choose a year</option>
            {years.map((y) => (
              <option key={y} value={y}>
                Class of {y}
              </option>
            ))}
          </select>
        </div>
      );
    }

    case 'majors':
    case 'field_interests': {
      const isMajor = qkey === 'majors';
      const list = isMajor ? answers.majors : answers.field_interests;
      const options = isMajor ? MAJORS.map((m) => ({ value: m.value, label: m.long, title: m.label })) : FIELD_INTERESTS.map((f) => ({ value: f, label: f, title: undefined }));
      const otherKey = isMajor ? 'major_other' : 'field_other';
      return (
        <div>
          <fieldset>
            <legend className="sr-only">{isMajor ? 'Majors' : 'Field interests'}</legend>
            <div className="flex flex-wrap gap-2">
              {options.map((o) => (
                <Chip
                  key={o.value}
                  title={o.title}
                  checked={list.includes(o.value)}
                  onChange={(on) => set(isMajor ? { majors: toggle(list, o.value, on) } : { field_interests: toggle(list, o.value, on) })}
                >
                  {o.label}
                </Chip>
              ))}
            </div>
          </fieldset>
          {list.includes('Other') && (
            <div className="mt-5">
              <label htmlFor={inputId} className={labelClass}>
                {isMajor ? 'Other major' : 'Other field'}
              </label>
              <input id={inputId} value={answers[otherKey]} onChange={(e) => set({ [otherKey]: e.target.value })} className={`${inputClass} mt-1.5`} />
            </div>
          )}
        </div>
      );
    }

    case 'clubs':
      return <ClubPicker id={inputId} clubs={answers.clubs} onChange={(clubs) => set({ clubs })} />;

    case 'experiences': {
      const rows = answers.experiences;
      const edit = (key: string, patch: Partial<ExpRow>) => set({ experiences: rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });
      return (
        <div className="space-y-4">
          {rows.map((r, i) => (
            <fieldset key={r.key} className="rounded-xl border border-rule bg-panel p-4">
              <legend className="sr-only">Experience {i + 1}</legend>
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1 rounded-md bg-mist p-1" role="radiogroup" aria-label="Type">
                  {(['internship', 'job'] as const).map((k) => (
                    <label key={k} className="cursor-pointer rounded px-3 py-1.5 text-sm text-graphite has-[:checked]:bg-panel has-[:checked]:font-semibold has-[:checked]:text-ink has-[:checked]:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/40">
                      <input type="radio" name={`${r.key}-kind`} checked={r.kind === k} onChange={() => edit(r.key, { kind: k })} className="sr-only" />
                      {k === 'internship' ? 'Internship' : 'Job'}
                    </label>
                  ))}
                </div>
                {rows.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove experience ${i + 1}`}
                    title="Remove"
                    onClick={() => set({ experiences: rows.filter((x) => x.key !== r.key) })}
                    className="inline-flex size-9 items-center justify-center rounded-md text-slate hover:bg-mist hover:text-ink"
                  >
                    <XMarkIcon className="size-5" />
                  </button>
                )}
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={i === 0 ? inputId : `${r.key}-company`} className={labelClass}>
                    Company
                  </label>
                  <input id={i === 0 ? inputId : `${r.key}-company`} value={r.company} onChange={(e) => edit(r.key, { company: e.target.value })} className={`${inputClass} mt-1.5`} />
                </div>
                <div>
                  <label htmlFor={`${r.key}-role`} className={labelClass}>
                    Role
                  </label>
                  <input id={`${r.key}-role`} value={r.role} onChange={(e) => edit(r.key, { role: e.target.value })} className={`${inputClass} mt-1.5`} />
                </div>
                <div>
                  <label htmlFor={`${r.key}-term`} className={labelClass}>
                    When
                  </label>
                  <input id={`${r.key}-term`} value={r.term} placeholder="e.g. Summer 2026" onChange={(e) => edit(r.key, { term: e.target.value })} className={`${inputClass} mt-1.5`} />
                </div>
                <label className="flex items-center gap-2 self-end pb-2.5 text-sm text-graphite">
                  <input type="checkbox" checked={r.is_current} onChange={(e) => edit(r.key, { is_current: e.target.checked })} className="size-4 accent-ink" />
                  I work here now
                </label>
              </div>
            </fieldset>
          ))}
          {rows.length < 20 && (
            <button type="button" className={buttonClass.quiet} onClick={() => set({ experiences: [...rows, blankRow()] })}>
              + Add another
            </button>
          )}
        </div>
      );
    }

    case 'linkedin':
      return (
        <div>
          <label htmlFor={inputId} className="sr-only">
            LinkedIn link
          </label>
          <input
            id={inputId}
            type="url"
            inputMode="url"
            autoComplete="url"
            value={answers.linkedin_url}
            placeholder="https://www.linkedin.com/in/your-name"
            onChange={(e) => set({ linkedin_url: e.target.value })}
            className={`${inputClass} text-base`}
          />
        </div>
      );

    case 'privacy':
      return (
        <div className="space-y-3">
          <Toggle checked={answers.show_email} onChange={(on) => set({ show_email: on })} label="Show my email" hint="Members can email you from the directory." />
          <Toggle checked={answers.show_linkedin} onChange={(on) => set({ show_linkedin: on })} label="Show my LinkedIn" hint="Your card links to your LinkedIn profile." />
        </div>
      );
  }
}
