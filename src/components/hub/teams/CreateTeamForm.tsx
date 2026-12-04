'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import { MAX_TEAM_DESCRIPTION, MAX_TEAM_NAME } from '@/lib/teams';
import { Panel, buttonClass, inputClass, labelClass } from '../ui';

export default function CreateTeamForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { team } = await api<{ team: { id: string } }>('/api/teams', {
        method: 'POST',
        body: JSON.stringify({ name, description }),
      });
      router.push(`/hub/teams/${team.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <Panel className="px-6 py-5">
      <form onSubmit={submit} className="space-y-4">
        <h2 className="font-semibold text-ink">Create a team</h2>
        <div>
          <label htmlFor="team-name" className={labelClass}>Team name</label>
          <input id="team-name" className={`${inputClass} mt-1`} value={name} maxLength={MAX_TEAM_NAME}
            onChange={(e) => setName(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="team-description" className={labelClass}>Description (optional)</label>
          <input id="team-description" className={`${inputClass} mt-1`} value={description}
            maxLength={MAX_TEAM_DESCRIPTION} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {error && <p role="alert" className="text-sm text-alert">{error}</p>}
        <button type="submit" className={buttonClass.primary} disabled={saving || !name.trim()}>
          {saving ? 'Creating…' : 'Create team'}
        </button>
      </form>
    </Panel>
  );
}
