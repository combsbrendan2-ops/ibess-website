'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import { buttonClass } from '@/components/hub/ui';

/** Shown above the hub while an admin views it as another role. Exit preview always works. */
export default function PreviewBanner({ roleName }: { roleName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exit() {
    setBusy(true);
    setError(null);
    try {
      await api('/api/admin/preview', { method: 'DELETE' });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not exit the preview. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      className="mx-auto mt-4 flex max-w-6xl flex-col gap-3 rounded-xl border border-amber/40 bg-amber-soft px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8"
    >
      <p className="text-sm text-graphite">
        Viewing the hub as <strong className="font-semibold text-ink">{roleName}</strong>. Buttons and saves follow this
        role’s permissions.
      </p>
      <div className="flex flex-col items-start gap-2 sm:items-end">
        <button type="button" onClick={exit} disabled={busy} className={buttonClass.secondary}>
          {busy ? 'Exiting…' : 'Exit preview'}
        </button>
        {error && <p className="text-sm text-alert">{error}</p>}
      </div>
    </div>
  );
}
