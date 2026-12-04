'use client';
import { useMemo, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import { DEFAULT_QUESTIONS, HELP_MAX, TITLE_MAX, questionField } from '@/lib/onboarding-flow';
import { ONBOARDING_MODES, REQUIRED_FIELD_KEYS } from '@/lib/profile';
import type { DirectoryPerson, DirectorySettings, OnboardingQuestion, RequiredField } from '@/lib/types';
import { Badge, Panel, buttonClass, inputClass, labelClass } from '@/components/hub/ui';
import SortableList, { DragHandle } from './SortableList';
import OnboardingOverlay from '@/components/onboarding/OnboardingOverlay';

const FIELD_LABEL: Record<OnboardingQuestion['key'], string> = {
  ...(Object.fromEntries(REQUIRED_FIELD_KEYS.map((f) => [f.key, f.label])) as Record<RequiredField, string>),
  privacy: 'Contact privacy',
};

const MODE_HINTS: Record<DirectorySettings['onboarding_mode'], string> = {
  nudge: 'Members who have finished onboarding see a banner in the hub until the required fields are filled.',
  required:
    'Members who have finished onboarding are asked again for any missing required field, with no skipping. Board members who edit the roster can always finish later.',
  optional: 'No banner and no follow-up. New members still go through onboarding once.',
};

type Row = OnboardingQuestion & { id: string };
const toRows = (qs: OnboardingQuestion[]): Row[] => qs.map((q) => ({ ...q, id: q.key }));
const signature = (rows: Row[], mode: string, required: string[]) =>
  JSON.stringify([rows.map(({ key, enabled, title, help }) => [key, enabled, title.trim(), help.trim()]), mode, required]);

/** The board's editor for the onboarding questions, reminder mode and required fields. */
export default function OnboardingAdmin({ initial, previewPerson }: { initial: DirectorySettings; previewPerson: DirectoryPerson }) {
  const [rows, setRows] = useState(() => toRows(initial.onboarding_questions));
  const [mode, setMode] = useState(initial.onboarding_mode);
  const [required, setRequired] = useState<RequiredField[]>(initial.required_fields);
  const [saved, setSaved] = useState(() =>
    signature(toRows(initial.onboarding_questions), initial.onboarding_mode, initial.required_fields),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState(false);

  const dirty = useMemo(() => signature(rows, mode, required) !== saved, [rows, mode, required, saved]);
  const enabled = rows.filter((r) => r.enabled);

  const edit = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const toggleRequired = (key: RequiredField, on: boolean) =>
    setRequired((list) => REQUIRED_FIELD_KEYS.map((f) => f.key).filter((k) => (k === key ? on : list.includes(k))));

  async function save(e: FormEvent) {
    e.preventDefault();
    const tooLong = rows.find((r) => r.title.trim().length > TITLE_MAX || r.help.trim().length > HELP_MAX);
    if (tooLong) {
      setError(`Shorten “${FIELD_LABEL[tooLong.key]}”: questions can be ${TITLE_MAX} characters and hints ${HELP_MAX}.`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api<{ settings: DirectorySettings }>('/api/admin/onboarding', {
        method: 'PUT',
        body: JSON.stringify({
          questions: rows.map(({ key, enabled, title, help }) => ({ key, enabled, title, help })),
          onboarding_mode: mode,
          required_fields: required,
        }),
      });
      const next = toRows(res.settings.onboarding_questions);
      setRows(next);
      setMode(res.settings.onboarding_mode);
      setRequired(res.settings.required_fields);
      setSaved(signature(next, res.settings.onboarding_mode, res.settings.required_fields));
      toast.success('Onboarding saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The settings weren’t saved. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <form onSubmit={save} className="space-y-8">
        <Panel className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-ink">Questions</h2>
              <p className="mt-1 text-sm text-slate">
                Drag to reorder. Members only see questions their profile doesn’t already answer. {enabled.length} of {rows.length} on.
              </p>
            </div>
            <button type="button" className={buttonClass.secondary} disabled={enabled.length === 0} onClick={() => setPreviewing(true)}>
              Preview the flow
            </button>
          </div>

          <SortableList items={rows} onReorder={setRows} className="mt-5 space-y-3">
            {(row, handle, dragging) => {
              const d = DEFAULT_QUESTIONS.find((q) => q.key === row.key)!;
              const field = questionField(row.key);
              const isRequired = field !== null && required.includes(field);
              const changed = row.title.trim() !== d.title || row.help.trim() !== d.help;
              return (
                <div
                  className={`rounded-xl border bg-panel p-4 transition-shadow ${dragging ? 'border-graphite shadow-lg' : 'border-rule'} ${row.enabled ? '' : 'bg-mist/50'}`}
                >
                  <div className="flex items-center gap-3">
                    <DragHandle handle={handle} label={`Move ${FIELD_LABEL[row.key]}`} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-graphite">{FIELD_LABEL[row.key]}</span>
                    {isRequired && <Badge tone="amber">Required</Badge>}
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-graphite">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={row.enabled}
                        onChange={(e) => edit(row.key, { enabled: e.target.checked })}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden
                        className="relative h-5 w-9 rounded-full bg-rule transition-colors peer-checked:bg-ink peer-focus-visible:ring-2 peer-focus-visible:ring-cobalt/40"
                      >
                        <span
                          className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow transition-transform ${row.enabled ? 'translate-x-4' : ''}`}
                        />
                      </span>
                      <span className="w-6">{row.enabled ? 'On' : 'Off'}</span>
                    </label>
                  </div>
                  {row.enabled && (
                    <div className="mt-3 grid gap-3 pl-11">
                      <div>
                        <label htmlFor={`q-${row.key}-title`} className={labelClass}>
                          Question
                        </label>
                        <input
                          id={`q-${row.key}-title`}
                          value={row.title}
                          maxLength={TITLE_MAX}
                          placeholder={d.title}
                          onChange={(e) => edit(row.key, { title: e.target.value })}
                          className={`${inputClass} mt-1.5`}
                        />
                      </div>
                      <div>
                        <label htmlFor={`q-${row.key}-help`} className={labelClass}>
                          Hint
                        </label>
                        <input
                          id={`q-${row.key}-help`}
                          value={row.help}
                          maxLength={HELP_MAX}
                          placeholder={d.help}
                          onChange={(e) => edit(row.key, { help: e.target.value })}
                          className={`${inputClass} mt-1.5`}
                        />
                      </div>
                      {changed && (
                        <button
                          type="button"
                          className={`${buttonClass.quiet} justify-self-start`}
                          onClick={() => edit(row.key, { title: d.title, help: d.help })}
                        >
                          Reset to default wording
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            }}
          </SortableList>
          {required.some((f) => !rows.find((r) => r.key === f)?.enabled) && (
            <p className="mt-4 text-sm text-slate">
              A required field whose question is off isn’t asked during onboarding. Under “Require before using the hub” it’s still asked
              afterwards.
            </p>
          )}
        </Panel>

        <Panel className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">After onboarding</h2>
          <p className="mt-1 text-sm text-slate">How the hub follows up when a member’s profile is missing a required field.</p>
          <fieldset className="mt-4">
            <legend className="sr-only">Reminder mode</legend>
            <div className="space-y-2">
              {ONBOARDING_MODES.map((m) => (
                <label
                  key={m.value}
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-rule px-3 py-2.5 hover:border-graphite has-[:checked]:border-ink has-[:checked]:bg-mist has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/30"
                >
                  <input
                    type="radio"
                    name="onboarding-mode"
                    value={m.value}
                    checked={mode === m.value}
                    onChange={() => setMode(m.value)}
                    className="mt-0.5 size-4 shrink-0 accent-ink"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{m.label}</span>
                    <span className="block text-sm text-slate">{MODE_HINTS[m.value]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="text-sm font-semibold text-graphite">Required fields</legend>
            <p className="mt-1 text-sm text-slate">
              Required questions can’t be skipped during onboarding unless skipping is set to “any” in Dev.
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {REQUIRED_FIELD_KEYS.map((f) => (
                <label
                  key={f.key}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-rule px-3 py-2 text-sm text-graphite hover:border-graphite has-[:checked]:border-ink has-[:checked]:bg-mist has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/30"
                >
                  <input
                    type="checkbox"
                    checked={required.includes(f.key)}
                    onChange={(e) => toggleRequired(f.key, e.target.checked)}
                    className="size-4 shrink-0 accent-ink"
                  />
                  {f.label}
                </label>
              ))}
            </div>
          </fieldset>
        </Panel>

        {error && (
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
        )}
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving || !dirty} className={`${buttonClass.primary} shadow-sm`}>
            {saving ? 'Saving…' : 'Save onboarding'}
          </button>
          {dirty && !saving && <span className="text-sm text-slate">Unsaved changes</span>}
        </div>
      </form>

      {previewing && (
        <OnboardingOverlay
          kind="first-run"
          questions={enabled}
          person={previewPerson}
          skipMode={initial.onboarding_skip_mode}
          requiredFields={required}
          canFinishLater
          preview
          onReveal={() => {}}
          onClose={() => setPreviewing(false)}
        />
      )}
    </>
  );
}
