'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { api } from '@/lib/api-client';
import { ONBOARDING_MODES, REQUIRED_FIELD_KEYS } from '@/lib/profile';
import type { DirectorySettings, RequiredField } from '@/lib/types';
import { Panel, buttonClass } from '@/components/hub/ui';

const MODE_HINTS: Record<DirectorySettings['onboarding_mode'], string> = {
  nudge: 'Members see a banner in the hub until the required fields are filled.',
  required: 'Members go to My profile and can’t use the rest of the hub until the required fields are filled. Board members who edit the roster are never blocked.',
  optional: 'No banner and no redirect. Members fill in what they like.',
};

/** The directory's onboarding mode and required fields. Shown with roster.edit. */
export default function OnboardingSettings({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [settings, setSettings] = useState<DirectorySettings | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    api<{ settings: DirectorySettings }>('/api/admin/directory-settings')
      .then((d) => live && setSettings(d.settings))
      .catch((err) => live && setLoadError(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
    };
  }, []);

  const toggleField = (key: RequiredField, on: boolean) =>
    setSettings((s) =>
      s && {
        ...s,
        // Keep the list order, so saved settings stay stable
        required_fields: REQUIRED_FIELD_KEYS.map((f) => f.key).filter((k) =>
          k === key ? on : s.required_fields.includes(k)
        ),
      }
    );

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSaveError('');
    try {
      const res = await api<{ settings: DirectorySettings }>('/api/admin/directory-settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      toast.success('Settings saved');
      // The hub layout shows the profile banner, so let it pick up the new rules
      router.refresh();
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'The settings weren’t saved. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel className="p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-ink">Directory settings</h2>
      <p className="mt-1 text-sm text-slate">Choose how the hub asks members to fill in their profile.</p>

      {loadError ? (
        <p role="alert" className="mt-4 text-sm text-alert">
          The settings didn’t load. {loadError}
        </p>
      ) : !settings ? (
        <p className="mt-4 text-sm text-slate" role="status">
          Loading settings…
        </p>
      ) : (
        <form onSubmit={save} className="mt-5 space-y-6">
          <fieldset>
            <legend className="text-sm font-semibold text-graphite">Profile reminders</legend>
            <div className="mt-2 space-y-2">
              {ONBOARDING_MODES.map((m) => (
                <label
                  key={m.value}
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-rule px-3 py-2.5 hover:border-graphite has-[:checked]:border-ink has-[:checked]:bg-mist has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/30"
                >
                  <input
                    type="radio"
                    name="onboarding-mode"
                    value={m.value}
                    checked={settings.onboarding_mode === m.value}
                    onChange={() => setSettings({ ...settings, onboarding_mode: m.value })}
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

          <fieldset>
            <legend className="text-sm font-semibold text-graphite">Required fields</legend>
            <p className="mt-1 text-sm text-slate">
              {settings.onboarding_mode === 'optional'
                ? 'Nothing is required while reminders are off. These apply if you turn them back on.'
                : 'A profile counts as done once these are filled.'}
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {REQUIRED_FIELD_KEYS.map((f) => (
                <label
                  key={f.key}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-rule px-3 py-2 text-sm text-graphite hover:border-graphite has-[:checked]:border-ink has-[:checked]:bg-mist has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cobalt/30"
                >
                  <input
                    type="checkbox"
                    checked={settings.required_fields.includes(f.key)}
                    onChange={(e) => toggleField(f.key, e.target.checked)}
                    className="size-4 shrink-0 accent-ink"
                  />
                  {f.label}
                </label>
              ))}
            </div>
          </fieldset>

          {saveError && (
            <p role="alert" className="text-sm text-alert">
              {saveError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={saving} className={buttonClass.primary}>
              {saving ? 'Saving…' : 'Save settings'}
            </button>
            <button type="button" onClick={onClose} className={buttonClass.quiet}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </Panel>
  );
}
