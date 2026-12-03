import { getCurrentUser } from '@/lib/session';
import { listRolesWithCounts } from '@/lib/access';
import { ADMIN_ROLE_ID } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import ViewAsPicker from '@/components/hub/admin/ViewAsPicker';

export const metadata = { title: 'Dev' };

export default async function DevPage() {
  const user = (await getCurrentUser())!;
  // isAdmin is the real signed-in person, so this page still opens during a preview
  if (!user.isAdmin) return <NoAccess what="The Dev section is for admins." />;

  const roles = (await listRolesWithCounts()).filter((r) => r.id !== ADMIN_ROLE_ID);
  return (
    <div className="space-y-8">
      <PageHeader
        title="Dev"
        description="View the hub as a role. Pages, menus and saves follow that role’s permissions until you exit the preview."
      />
      <ViewAsPicker
        roles={roles.map((r) => ({ id: r.id, name: r.name, description: r.description, holders: r.holders }))}
        activeRoleId={user.preview?.roleId ?? null}
      />
    </div>
  );
}
