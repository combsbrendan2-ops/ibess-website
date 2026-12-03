import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import RolesManager from '@/components/hub/admin/RolesManager';

export const metadata = { title: 'Roles' };

export default async function RolesPage() {
  const user = (await getCurrentUser())!;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Roles"
        description="Each role is a set of permissions. Give people roles from the cohort roster. Changes apply on each person’s next page load."
      />
      {can(user.permissions, 'roles.manage') ? (
        <RolesManager permissions={user.permissions} />
      ) : (
        <NoAccess what="Editing roles needs the “Manage roles” permission." />
      )}
    </div>
  );
}
