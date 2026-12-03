'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import type { RosterEntry } from '@/lib/types';
import { Badge, Notice, Panel, buttonClass, formatDate, inputClass, labelClass } from '../ui';

type AddResult = { roster: RosterEntry[]; added: number; updated: number; skipped: string[] };

export default function RosterManager({ currentEmail }: { currentEmail: string }) {
  const [roster, setRoster] = useState<RosterEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ roster: RosterEntry[] }>('/api/admin/roster');
      setRoster(data.roster);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (roster ?? []).filter((r) => !q || r.email.includes(q) || r.name.toLowerCase().includes(q));
  }, [roster, query]);

  const signedInCount = roster?.filter((r) => r.signedIn).length ?? 0;

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    setAdding(true);
    setAddError(null);
    setSkipped([]);
    try {
      const result = await api<AddResult>('/api/admin/roster', { method: 'POST', body: JSON.stringify({ text }) });
      setRoster(result.roster);
      setSkipped(result.skipped);
      setText(result.skipped.join('\n'));
      const parts = [
        result.added && `${result.added} added`,
        result.updated && `${result.updated} already on the roster`,
      ].filter(Boolean);
      toast.success(parts.join(', ') || 'Roster saved');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  }

  async function remove(entry: RosterEntry) {
    const self = entry.email === currentEmail;
    const message = self
      ? 'Remove yourself from the roster? You keep access only if you are an admin or on the executive board.'
      : `Remove ${entry.name || entry.email} from the roster? They won’t be able to sign in.`;
    if (!window.confirm(message)) return;
    setRemoving(entry.email);
    try {
      const data = await api<{ roster: RosterEntry[] }>(
        `/api/admin/roster?email=${encodeURIComponent(entry.email)}`,
        { method: 'DELETE' }
      );
      setRoster(data.roster);
      toast.success(`${entry.name || entry.email} removed`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section aria-labelledby="roster-heading" className="space-y-4 xl:order-1">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="roster-heading" className="text-lg font-semibold text-ink">
              {roster ? `${roster.length} in the cohort` : 'The cohort'}
            </h2>
            {roster && roster.length > 0 && (
              <p className="text-sm text-slate">{signedInCount} have signed in</p>
            )}
          </div>
          <label className="sm:w-72">
            <span className="sr-only">Search the roster</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or email"
              className={inputClass}
            />
          </label>
        </div>

        {loadError ? (
          <Notice title="The roster couldn’t load" tone="alert">{loadError}</Notice>
        ) : !roster ? (
          <p className="text-slate">Loading the roster…</p>
        ) : roster.length === 0 ? (
          <Notice title="The roster is empty">
            Paste the cohort’s emails in the form to let them sign in. Until then, only admins can sign in.
          </Notice>
        ) : (
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-rule">
              {visible.map((entry) => (
                <li key={entry.email} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{entry.name || entry.email}</p>
                    <p className="truncate text-sm text-slate">
                      {entry.name ? `${entry.email}, ` : ''}added {formatDate(entry.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {entry.signedIn ? <Badge tone="ledger">Signed in</Badge> : <Badge>Not yet</Badge>}
                    <button
                      type="button"
                      onClick={() => remove(entry)}
                      disabled={removing !== null}
                      className={buttonClass.quiet}
                      aria-label={`Remove ${entry.name || entry.email}`}
                    >
                      {removing === entry.email ? 'Removing…' : 'Remove'}
                    </button>
                  </div>
                </li>
              ))}
              {visible.length === 0 && <li className="px-5 py-8 text-slate">No one matches that search.</li>}
            </ul>
          </Panel>
        )}
      </section>

      <form onSubmit={handleAdd} className="xl:order-2 xl:sticky xl:top-24 xl:self-start">
        <Panel className="space-y-4 p-6">
          <h2 className="text-lg font-semibold text-ink">Add people</h2>
          <div>
            <label htmlFor="roster-text" className={labelClass}>
              One person per line
            </label>
            <textarea
              id="roster-text"
              rows={9}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setAddError(null);
              }}
              placeholder={'uniqname@umich.edu\nJordan Lee, jlee@umich.edu\nPriya Raman <praman@umich.edu>'}
              className={`${inputClass} mt-1.5 font-mono text-sm leading-relaxed`}
            />
            <p className="mt-1.5 text-sm text-slate">
              Paste a column from a spreadsheet or a CSV. Names are optional.
            </p>
          </div>
          {skipped.length > 0 && (
            <p className="text-sm text-amber">
              {skipped.length} line{skipped.length === 1 ? '' : 's'} had no valid email and {skipped.length === 1 ? 'was' : 'were'} left in the box.
            </p>
          )}
          <p role="alert" className="text-sm text-alert empty:hidden">{addError}</p>
          <button type="submit" disabled={adding || !text.trim()} className={`${buttonClass.primary} w-full`}>
            {adding ? 'Adding…' : 'Add to roster'}
          </button>
        </Panel>
      </form>
    </div>
  );
}
