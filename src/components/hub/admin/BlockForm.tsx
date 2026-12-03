'use client';
import { useState } from 'react';
import {
  MAX_ANNOUNCEMENT_BODY,
  MAX_ANNOUNCEMENT_TITLE,
  MAX_LINK_DESCRIPTION,
  MAX_LINK_LABEL,
  normalizeUrl,
  type BlockType,
} from '@/lib/hub-tabs';
import { Panel, buttonClass, inputClass, labelClass } from '../ui';

export type BlockDraft = { title: string; body: string; url: string };

/** Write or edit an announcement or a link. Calls onSave with the draft; the parent talks to the server. */
export default function BlockForm({
  type,
  initial,
  submitLabel,
  onSave,
  onCancel,
}: {
  type: BlockType;
  initial?: BlockDraft;
  submitLabel: string;
  onSave: (draft: BlockDraft) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<BlockDraft>(initial ?? { title: '', body: '', url: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [urlTouched, setUrlTouched] = useState(false);
  const id = initial ? 'edit' : 'new';

  const urlInvalid = type === 'link' && urlTouched && draft.url.trim() !== '' && !normalizeUrl(draft.url);
  const canSave =
    type === 'announcement'
      ? draft.body.trim().length > 0
      : draft.title.trim().length > 0 && !!normalizeUrl(draft.url);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(type === 'link' ? { ...draft, url: normalizeUrl(draft.url) ?? draft.url } : draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <Panel className="border-ink/40 p-5">
      <form onSubmit={submit} className="space-y-4">
        {type === 'announcement' ? (
          <>
            <div>
              <label htmlFor={`${id}-title`} className={labelClass}>
                Title <span className="font-normal text-slate">(optional)</span>
              </label>
              <input
                id={`${id}-title`}
                value={draft.title}
                maxLength={MAX_ANNOUNCEMENT_TITLE}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className={`${inputClass} mt-1.5`}
                autoFocus
              />
            </div>
            <div>
              <label htmlFor={`${id}-body`} className={labelClass}>Announcement</label>
              <textarea
                id={`${id}-body`}
                value={draft.body}
                maxLength={MAX_ANNOUNCEMENT_BODY}
                rows={6}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                className={`${inputClass} mt-1.5 resize-y`}
                required
              />
              <p className="mt-1.5 text-sm text-slate">
                Leave a blank line between paragraphs. Web addresses become links.
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-label`} className={labelClass}>Label</label>
                <input
                  id={`${id}-label`}
                  value={draft.title}
                  maxLength={MAX_LINK_LABEL}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className={`${inputClass} mt-1.5`}
                  autoFocus
                  required
                />
              </div>
              <div>
                <label htmlFor={`${id}-url`} className={labelClass}>Web address</label>
                <input
                  id={`${id}-url`}
                  value={draft.url}
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://"
                  onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                  onBlur={() => setUrlTouched(true)}
                  aria-invalid={urlInvalid || undefined}
                  aria-describedby={urlInvalid ? `${id}-url-error` : undefined}
                  className={`${inputClass} mt-1.5`}
                  required
                />
                {urlInvalid && (
                  <p id={`${id}-url-error`} className="mt-1.5 text-sm text-alert">
                    Enter a web address like https://forms.gle/…
                  </p>
                )}
              </div>
            </div>
            <div>
              <label htmlFor={`${id}-desc`} className={labelClass}>
                Description <span className="font-normal text-slate">(optional)</span>
              </label>
              <input
                id={`${id}-desc`}
                value={draft.body}
                maxLength={MAX_LINK_DESCRIPTION}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                className={`${inputClass} mt-1.5`}
              />
            </div>
          </>
        )}

        <p role="alert" className="text-sm text-alert empty:hidden">{error}</p>

        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving || !canSave} className={buttonClass.primary}>
            {saving ? 'Saving…' : submitLabel}
          </button>
          <button type="button" onClick={onCancel} disabled={saving} className={buttonClass.quiet}>
            Cancel
          </button>
        </div>
      </form>
    </Panel>
  );
}
