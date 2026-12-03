'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import { Badge, Panel, buttonClass } from '@/components/hub/ui';

type Choice = { id: string; name: string; description: string; holders: number };

/** One row per role; "View as" starts the preview and opens the hub. */
export default function ViewAsPicker({ roles, activeRoleId }: { roles: Choice[]; activeRoleId: string | null }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function viewAs(roleId: string) {
    setBusyId(roleId);
    setError(null);
    try {
      await api('/api/admin/preview', { method: 'POST', body: JSON.stringify({ roleId }) });
      router.push('/hub');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the preview. Try again.');
      setBusyId(null);
    }
  }

  return (
    <Panel className="divide-y divide-rule">
      {roles.map((role) => (
        <div key={role.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-semibold text-ink">{role.name}</p>
            {role.description && <p className="mt-1 text-sm text-slate">{role.description}</p>}
            <p className="mt-1 text-sm text-slate">
              {role.holders} {role.holders === 1 ? 'holder' : 'holders'}
            </p>
          </div>
          {activeRoleId === role.id ? (
            <Badge tone="cobalt">Viewing now</Badge>
          ) : (
            <button
              type="button"
              onClick={() => viewAs(role.id)}
              disabled={busyId !== null}
              className={buttonClass.primary}
            >
              {busyId === role.id ? 'Starting…' : 'View as'}
            </button>
          )}
        </div>
      ))}
      {error && <p className="p-5 text-sm text-alert">{error}</p>}
    </Panel>
  );
}
