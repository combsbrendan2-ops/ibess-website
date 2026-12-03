import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import PermissionsManager from '@/components/hub/admin/PermissionsManager';

export const metadata = { title: 'Permissions' };

export default async function PermissionsPage() {
  const user = (await getCurrentUser())!;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Permissions"
        description="Everyone who has signed in appears here. Roles decide what each person can do, and changes apply on their next page load."
      />
      {can(user.roles, 'permissions.manage') ? (
        <PermissionsManager currentEmail={user.email} />
      ) : (
        <NoAccess what="Only admins can change roles." />
      )}
    </div>
  );
}
