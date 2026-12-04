'use client';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import { SKIP_MODES } from '@/lib/onboarding-flow';
import type { SkipMode } from '@/lib/types';
import { Panel } from '@/components/hub/ui';

/** Which onboarding questions members can skip. Saves as soon as it changes. */
export default function SkipModePicker({ initial }: { initial: SkipMode }) {
  const [mode, setMode] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function choose(next: SkipMode) {
    const prev = mode;
    setMode(next);
    setSaving(true);
    setError('');
    try {
      await api('/api/admin/onboarding/skip-mode', { method: 'PUT', body: JSON.stringify({ skip_mode: next }) });
      toast.success('Skip setting saved');
    } catch (err) {
      setMode(prev);
      setError(err instanceof Error ? err.message : 'The setting wasn’t saved. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel className="p-5 sm:p-6">
      <fieldset disabled={saving}>
        <legend className="text-lg font-semibold text-ink">Onboarding skips</legend>
        <p className="mt-1 text-sm text-slate">Which questions new members can skip during onboarding. The photo always offers Add later.</p>
        <div className="mt-4 space-y-2">
          {SKIP_MODES.map((m) => (
            <label
              key={m.value}
              className="flex cursor-pointer items-start gap-3 rounded-md border border-rule px-3 py-2.5 hover:border-graphite has-[:checked]:border-ink has-[:checked]:bg-mist has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/30"
            >
              <input
                type="radio"
                name="skip-mode"
                value={m.value}
                checked={mode === m.value}
                onChange={() => choose(m.value)}
                className="mt-0.5 size-4 shrink-0 accent-ink"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{m.label}</span>
                <span className="block text-sm text-slate">{m.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-3 text-sm text-alert">
          {error}
        </p>
      )}
    </Panel>
  );
}
