import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import HubTabsEditor from '@/components/hub/admin/HubTabsEditor';

export const metadata = { title: 'Hub tabs' };

export default async function HubTabsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = (await getCurrentUser())!;
  const { tab } = await searchParams;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Hub tabs"
        description="Post announcements and links on Overview or on tabs you create, and choose which roles see each tab."
      />
      {can(user.permissions, 'hub.tabs.edit') ? (
        <HubTabsEditor initialTab={typeof tab === 'string' ? tab : undefined} />
      ) : (
        <NoAccess what="Editing hub tabs needs the “Edit hub tabs” permission." />
      )}
    </div>
  );
}
