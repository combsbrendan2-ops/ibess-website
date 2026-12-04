import { guardPanel } from '@/lib/panel-guard';
import { can } from '@/lib/roles';
import CalendarApp from '@/components/calendar/CalendarApp';

export const metadata = { title: 'Calendar' };

/** The member calendar, a section of the hub. The hub layout already checks sign-in and access. */
export default async function CalendarPage() {
  const user = await guardPanel('calendar');
  return <CalendarApp canEdit={can(user.permissions, 'calendar.edit')} canManage={can(user.permissions, 'calendar.manage')} />;
}
