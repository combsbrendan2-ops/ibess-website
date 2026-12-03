import { redirect } from 'next/navigation';
import HubNav from '@/components/hub/HubNav';
import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { Notice } from '@/components/hub/ui';

export const metadata = { title: { default: 'Member hub', template: '%s | IBESS' } };

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/auth/signin?callbackUrl=/hub');

  // Someone removed from the roster mid-session lands here
  if (!can(user.permissions, 'hub.access')) {
    return (
      <main className="mx-auto max-w-xl px-5 py-16 sm:px-8">
        <Notice title="This account isn’t on the IBE cohort roster" tone="amber">
          {user.email} can’t open the member hub. If you’re in the cohort, ask an executive board member to add
          this email to the roster, or sign out and use your other Google account.
        </Notice>
      </main>
    );
  }

  return (
    <div className="mx-auto grid max-w-[100rem] grid-cols-[minmax(0,1fr)] gap-8 px-5 py-8 sm:px-8 lg:px-12 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12 lg:py-12">
      {/* Plays once when the hub first loads; the layout stays mounted between hub pages */}
      <HubNav roleNames={user.roleNames} permissions={user.permissions} name={user.name} email={user.email} />
      <main className="hub-enter min-w-0" style={{ '--enter-delay': '90ms' } as React.CSSProperties}>
        {children}
      </main>
    </div>
  );
}
