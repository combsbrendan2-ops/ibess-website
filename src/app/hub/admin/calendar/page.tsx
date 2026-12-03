import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import CalendarSync from '@/components/hub/admin/CalendarSync';

export const metadata = { title: 'Calendar sync' };

export default async function CalendarSyncPage() {
  const user = (await getCurrentUser())!;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Calendar sync"
        description="Keep the member calendar in two-way sync with a Google Calendar. Events added or changed in either place show up in both."
      />
      {can(user.permissions, 'calendar.manage') ? (
        <CalendarSync />
      ) : (
        <NoAccess what="Setting up sync needs the “Connect Google Calendar” permission." />
      )}
    </div>
  );
}
