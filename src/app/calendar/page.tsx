import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { Notice } from '@/components/hub/ui';
import CalendarApp from '@/components/calendar/CalendarApp';

export const metadata = { title: 'Calendar' };

/**
 * The full member calendar. It lives outside the hub layout so it can use
 * the whole window; the hub's Calendar panel opens it in a new tab.
 */
export default async function CalendarPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/auth/signin?callbackUrl=/calendar');

  if (!can(user.permissions, 'hub.access')) {
    return (
      <main className="mx-auto max-w-xl px-5 py-16 sm:px-8">
        <Notice title="This account isn’t on the IBE cohort roster" tone="amber">
          {user.email} can’t open the member calendar. If you’re in the cohort, ask an executive board member to add
          this email to the roster.
        </Notice>
      </main>
    );
  }

  return <CalendarApp canEdit={can(user.permissions, 'calendar.edit')} canManage={can(user.permissions, 'calendar.manage')} />;
}
