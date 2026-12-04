'use client';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import { Notice, Panel, buttonClass } from '../ui';

const FLASH: Record<string, { title: string; tone: 'ledger' | 'amber' | 'alert' }> = {
  connected: { title: 'Calendar connected. Your teams can now include you when finding a time.', tone: 'ledger' },
  declined: { title: 'You didn’t share your calendar, so nothing was connected.', tone: 'amber' },
  failed: { title: 'Google didn’t finish connecting your calendar. Try again.', tone: 'alert' },
  unconfigured: { title: 'Calendar sharing isn’t set up yet. Ask an admin to add the Google credentials.', tone: 'alert' },
};

/** Lets a member share when they're busy (never event details) so teams can find a meeting time. */
export default function CalendarLink({
  connected: initial,
  configured,
  flash,
}: {
  connected: boolean;
  configured: boolean;
  flash?: string;
}) {
  const [connected, setConnected] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const message = flash ? FLASH[flash] : undefined;

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      await api('/api/availability/connection', { method: 'DELETE' });
      setConnected(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {message && <Notice title={message.title} tone={message.tone === 'ledger' ? 'neutral' : message.tone} />}
      <Panel className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-ink">
            {connected ? 'Your calendar is connected' : 'Connect your Google Calendar'}
          </p>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate">
            {connected
              ? 'Your teams see only when you’re free or busy on your main calendar, never event titles or details. You can disconnect any time.'
              : 'Share when you’re free or busy so your teams can find a time everyone can meet. Google asks only for free/busy access: no event titles, guests or details.'}
          </p>
          {error && <p role="alert" className="mt-2 text-sm text-alert">{error}</p>}
        </div>
        {connected ? (
          <button type="button" className={buttonClass.secondary} onClick={disconnect} disabled={busy}>
            {busy ? 'Disconnecting…' : 'Disconnect'}
          </button>
        ) : configured ? (
          <a href="/api/availability/connect" className={buttonClass.primary}>
            Connect calendar
          </a>
        ) : (
          <span className="text-sm text-slate">Not set up yet</span>
        )}
      </Panel>
    </div>
  );
}
