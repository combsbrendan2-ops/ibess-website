'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import { Panel, buttonClass, inputClass, labelClass } from '@/components/hub/ui';

type AddResult = { added: number; updated: number; skipped: string[] };

/** Paste emails (optionally with names) to add people to the roster. Needs roster.edit. */
export default function AddPeopleForm({ onAdded, onCancel }: { onAdded: () => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textRef.current?.focus();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAdding(true);
    setError(null);
    setSkipped([]);
    try {
      const result = await api<AddResult>('/api/admin/roster', { method: 'POST', body: JSON.stringify({ text }) });
      setSkipped(result.skipped);
      setText(result.skipped.join('\n'));
      const parts = [
        result.added && `${result.added} added`,
        result.updated && `${result.updated} already on the roster`,
      ].filter(Boolean);
      toast.success(parts.join(', ') || 'Roster saved');
      onAdded();
      if (result.skipped.length === 0) onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Panel className="p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">Add people</h2>
          <p className="hidden text-sm text-slate sm:block">Paste a column from a spreadsheet or a CSV. Names are optional.</p>
        </div>
        <div className="mt-4">
          <label htmlFor="roster-text" className={labelClass}>
            Emails, one per line
          </label>
          <textarea
            ref={textRef}
            id="roster-text"
            rows={4}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            placeholder={'uniqname@umich.edu\nJordan Lee, jlee@umich.edu\nPriya Raman <praman@umich.edu>'}
            className={`${inputClass} mt-1.5 resize-y font-mono text-sm leading-relaxed`}
          />
        </div>
        {skipped.length > 0 && (
          <p className="mt-3 text-sm text-amber">
            {skipped.length} line{skipped.length === 1 ? '' : 's'} had no valid email and{' '}
            {skipped.length === 1 ? 'was' : 'were'} left in the box.
          </p>
        )}
        <p role="alert" className="mt-3 text-sm text-alert empty:hidden">
          {error}
        </p>
        <div className="mt-4 flex items-center gap-2">
          <button type="submit" disabled={adding || !text.trim()} className={buttonClass.primary}>
            {adding ? 'Adding…' : 'Add to roster'}
          </button>
          <button type="button" onClick={onCancel} className={buttonClass.quiet}>
            Cancel
          </button>
        </div>
      </Panel>
    </form>
  );
}
