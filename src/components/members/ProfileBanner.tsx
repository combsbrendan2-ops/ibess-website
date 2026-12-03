import Link from 'next/link';
import { bannerFields } from '@/lib/profile';
import { buttonClass } from '@/components/hub/ui';
import type { RequiredField } from '@/lib/types';

/** Reminder above hub pages while required profile fields are empty. */
export default function ProfileBanner({ missing }: { missing: RequiredField[] }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber/30 bg-panel px-6 py-4">
      <p className="text-graphite">Finish your profile: add {bannerFields(missing)}.</p>
      <Link href="/hub/profile" className={buttonClass.secondary}>
        Finish profile
      </Link>
    </div>
  );
}
