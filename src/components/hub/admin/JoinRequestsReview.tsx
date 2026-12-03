'use client';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import type { JoinRequest } from '@/lib/types';
import { Badge, Notice, Panel, buttonClass, formatDate } from '../ui';

type Decision = 'approve' | 'deny';

export default function JoinRequestsReview() {
  const [requests, setRequests] = useState<JoinRequest[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ requests: JoinRequest[] }>('/api/admin/join-requests');
      setRequests(data.requests);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(req: JoinRequest, decision: Decision) {
    const name = `${req.first_name} ${req.last_name}`;
    setBusy(req.id);
    try {
      const data = await api<{ request: JoinRequest }>(`/api/admin/join-requests/${req.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setRequests((list) => list?.map((r) => (r.id === req.id ? data.request : r)) ?? null);
      toast.success(decision === 'approve' ? `${name} approved and added to the roster` : `${name} denied`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  if (loadError) return <Notice title="Applications couldn’t load" tone="alert">{loadError}</Notice>;
  if (!requests) return <p className="text-slate">Loading applications…</p>;

  const pending = requests.filter((r) => r.status === 'pending');
  const reviewed = requests.filter((r) => r.status !== 'pending');

  return (
    <div className="space-y-10">
      <section aria-labelledby="pending-heading" className="space-y-4">
        <h2 id="pending-heading" className="text-lg font-semibold text-ink">
          {pending.length === 0 ? 'Nothing waiting' : `${pending.length} waiting for review`}
        </h2>
        {pending.length === 0 ? (
          <Notice title="No applications to review">
            Share <span className="font-medium text-ink">/apply</span> with the cohort. New applications show up here.
          </Notice>
        ) : (
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-rule">
              {pending.map((req) => (
                <li key={req.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">
                      {req.first_name} {req.last_name}
                    </p>
                    <p className="truncate text-sm text-slate">
                      {req.email}, applied {formatDate(req.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => decide(req, 'deny')}
                      disabled={busy !== null}
                      className={buttonClass.danger}
                      aria-label={`Deny ${req.first_name} ${req.last_name}`}
                    >
                      Deny
                    </button>
                    <button
                      type="button"
                      onClick={() => decide(req, 'approve')}
                      disabled={busy !== null}
                      className={buttonClass.primary}
                      aria-label={`Approve ${req.first_name} ${req.last_name}`}
                    >
                      {busy === req.id ? 'Saving…' : 'Approve'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </section>

      {reviewed.length > 0 && (
        <section aria-labelledby="reviewed-heading" className="space-y-4">
          <h2 id="reviewed-heading" className="text-lg font-semibold text-ink">Reviewed</h2>
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-rule">
              {reviewed.map((req) => (
                <li key={req.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">
                      {req.first_name} {req.last_name}
                    </p>
                    <p className="truncate text-sm text-slate">
                      {req.email}
                      {req.reviewed_by ? `, by ${req.reviewed_by}` : ''} {formatDate(req.reviewed_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {req.status === 'approved' ? <Badge tone="ledger">Approved</Badge> : <Badge tone="alert">Denied</Badge>}
                    {req.status === 'denied' && (
                      <button
                        type="button"
                        onClick={() => decide(req, 'approve')}
                        disabled={busy !== null}
                        className={buttonClass.quiet}
                      >
                        {busy === req.id ? 'Saving…' : 'Approve instead'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      )}
    </div>
  );
}
