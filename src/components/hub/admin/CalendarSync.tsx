'use client';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import type { CalendarSyncStatus } from '@/lib/calendar/types';
import { Badge, Notice, Panel, buttonClass, inputClass, labelClass } from '../ui';

type SyncResult = { ok: boolean; pushed: number; pulled: number; error: string | null };

function ago(iso: string | null) {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function summary(result: SyncResult | null) {
  if (!result) return 'Synced';
  return `Synced: sent ${result.pushed} change${result.pushed === 1 ? '' : 's'} to Google, received ${result.pulled}.`;
}

export default function CalendarSync() {
  const [status, setStatus] = useState<CalendarSyncStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [calendarId, setCalendarId] = useState('');
  const [busy, setBusy] = useState<'connect' | 'sync' | 'disconnect' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<CalendarSyncStatus>('/api/calendar/settings');
      setStatus(data);
      setCalendarId((id) => id || data.calendarId || '');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy('connect');
    setError(null);
    try {
      const data = await api<{ status: CalendarSyncStatus; sync: SyncResult | null; name?: string }>('/api/calendar/settings', {
        method: 'PUT',
        body: JSON.stringify({ calendarId }),
      });
      setStatus(data.status);
      if (data.sync?.error) setError(data.sync.error);
      else toast.success(`Connected to ${data.name ?? 'the calendar'}. ${summary(data.sync)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function disconnect() {
    if (!window.confirm('Stop syncing with this Google Calendar? Events stay in the hub and in Google, but changes stop flowing between them.')) return;
    setBusy('disconnect');
    setError(null);
    try {
      const data = await api<{ status: CalendarSyncStatus }>('/api/calendar/settings', {
        method: 'PUT',
        body: JSON.stringify({ calendarId: null }),
      });
      setStatus(data.status);
      setCalendarId('');
      toast.success('Sync turned off');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function syncNow() {
    setBusy('sync');
    setError(null);
    try {
      const result = await api<SyncResult>('/api/calendar/sync', { method: 'POST' });
      if (result.error) setError(result.error);
      else toast.success(summary(result));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  if (loadError) return <Notice title="Sync settings couldn’t load" tone="alert">{loadError}</Notice>;
  if (!status) return <p className="text-slate">Loading sync settings…</p>;

  const connected = !!status.calendarId && status.credentialsSet;

  return (
    <div className="space-y-6">
      <Panel className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">Status</h2>
          {connected ? (
            status.lastError ? <Badge tone="amber">Needs attention</Badge> : <Badge tone="ledger">Syncing</Badge>
          ) : (
            <Badge>Not connected</Badge>
          )}
        </div>
        {connected ? (
          <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="font-semibold text-graphite">Google Calendar</dt>
            <dd className="break-all text-slate">{status.calendarId}</dd>
            <dt className="font-semibold text-graphite">Last sync</dt>
            <dd className="text-slate">{ago(status.lastSyncAt)}</dd>
            <dt className="font-semibold text-graphite">Waiting to send</dt>
            <dd className="text-slate">
              {status.pendingEvents === 0 ? 'Nothing' : `${status.pendingEvents} event${status.pendingEvents === 1 ? '' : 's'}`}
            </dd>
          </dl>
        ) : (
          <p className="mt-2 text-sm text-slate">
            The member calendar works on its own. Connect a Google Calendar to keep them in sync both ways.
          </p>
        )}
        {status.lastError && <p className="mt-4 text-sm text-amber">{status.lastError}</p>}
        <p role="alert" className="mt-4 text-sm text-alert empty:hidden">{error}</p>
        {connected && (
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={syncNow} disabled={!!busy} className={buttonClass.primary}>
              {busy === 'sync' ? 'Syncing…' : 'Sync now'}
            </button>
            <a href="/calendar" target="_blank" rel="noopener" className={buttonClass.secondary}>Open the calendar</a>
            <button type="button" onClick={disconnect} disabled={!!busy} className={buttonClass.danger}>
              {busy === 'disconnect' ? 'Turning off…' : 'Turn off sync'}
            </button>
          </div>
        )}
      </Panel>

      <Panel className="p-6">
        <h2 className="text-lg font-semibold text-ink">{connected ? 'Switch calendars' : 'Connect a Google Calendar'}</h2>
        {!status.credentialsSet ? (
          <div className="mt-3 space-y-2 text-sm leading-relaxed text-slate">
            <p>
              Sync needs a Google Cloud service account. Whoever hosts the site sets it up once: create a service account
              with the Google Calendar API turned on, download its JSON key, and put the key in the{' '}
              <code className="rounded bg-mist px-1">GOOGLE_SERVICE_ACCOUNT_JSON</code> environment variable. The README
              has the steps.
            </p>
          </div>
        ) : (
          <form onSubmit={connect} className="mt-3 space-y-4">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate">
              <li>In Google Calendar, open the calendar’s <strong className="text-graphite">Settings and sharing</strong>.</li>
              <li>
                Under <strong className="text-graphite">Share with specific people</strong>, add{' '}
                <code className="break-all rounded bg-mist px-1 text-graphite">{status.serviceAccountEmail}</code> with{' '}
                <strong className="text-graphite">Make changes to events</strong>.
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(status.serviceAccountEmail ?? '');
                    toast.success('Email copied');
                  }}
                  className="ml-2 text-sm font-semibold text-cobalt hover:underline"
                >
                  Copy email
                </button>
              </li>
              <li>
                Copy the <strong className="text-graphite">Calendar ID</strong> from <strong className="text-graphite">Integrate calendar</strong> and paste it below.
              </li>
            </ol>
            <div>
              <label htmlFor="calendar-id" className={labelClass}>Calendar ID</label>
              <input
                id="calendar-id"
                value={calendarId}
                onChange={(e) => {
                  setCalendarId(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. abc123@group.calendar.google.com"
                className={`${inputClass} mt-1.5`}
                required
              />
              {connected && calendarId.trim() !== status.calendarId && (
                <p className="mt-1.5 text-sm text-amber">
                  Switching copies every hub event to the new calendar and brings its events in. The old calendar keeps
                  its copies.
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={!!busy || !calendarId.trim() || calendarId.trim() === status.calendarId}
              className={buttonClass.primary}
            >
              {busy === 'connect' ? 'Connecting…' : connected ? 'Switch calendar' : 'Connect calendar'}
            </button>
          </form>
        )}
      </Panel>

      <p className="text-sm text-slate">
        Who can add and edit events is set on the{' '}
        <a href="/hub/admin/roles" className="font-semibold text-cobalt hover:underline">Roles</a> page, with the
        “Edit the calendar” permission.
      </p>
    </div>
  );
}
