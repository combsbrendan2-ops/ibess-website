'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import type { DirectoryPerson } from '@/lib/types';
import { Notice, buttonClass } from '@/components/hub/ui';
import ProfileForm from './ProfileForm';

type ProfileData = { person: DirectoryPerson; gradYearLocked: boolean };

function Skeleton() {
  return (
    <div aria-hidden className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_240px]">
      <div className="space-y-6 lg:col-start-1 lg:row-start-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-40 rounded-xl border border-rule bg-panel p-6">
            <div className="h-4 w-32 rounded bg-mist motion-safe:animate-pulse" />
            <div className="mt-4 h-10 w-full rounded bg-mist motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
      <div className="mx-auto h-56 w-full max-w-[240px] rounded-xl border border-rule bg-panel lg:col-start-2 lg:row-start-1" />
    </div>
  );
}

/** Loads the signed-in member's profile and shows the editor. */
export default function MyProfile() {
  const router = useRouter();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await api<ProfileData>('/api/profile'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your profile didn’t load. Try again.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <Notice title="Your profile didn’t load" tone="amber">
        <p>{error}</p>
        <button type="button" className={`${buttonClass.secondary} mt-3`} onClick={load}>
          Try again
        </button>
      </Notice>
    );
  }
  if (!data) return <Skeleton />;

  return (
    <ProfileForm
      initial={data.person}
      gradYearLocked={data.gradYearLocked}
      saveUrl="/api/profile"
      photoUrl="/api/profile/photo"
      // Refresh server-rendered parts of the hub (e.g. the onboarding banner) after a save
      onSaved={() => router.refresh()}
    />
  );
}
