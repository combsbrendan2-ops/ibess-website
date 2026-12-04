import { getCurrentUser } from '@/lib/session';
import { listRolesWithCounts } from '@/lib/access';
import { ADMIN_ROLE_ID } from '@/lib/roles';
import { NoAccess, PageHeader } from '@/components/hub/ui';
import ViewAsPicker from '@/components/hub/admin/ViewAsPicker';
import SkipModePicker from '@/components/hub/admin/SkipModePicker';
import { loadSettings } from '@/lib/members-db';

export const metadata = { title: 'Dev' };

export default async function DevPage() {
  const user = (await getCurrentUser())!;
  // isAdmin is the real signed-in person, so this page still opens during a preview
  if (!user.isAdmin) return <NoAccess what="The Dev section is for admins." />;

  const [allRoles, skipMode] = await Promise.all([
    listRolesWithCounts(),
    loadSettings()
      .then((s) => s.onboarding_skip_mode)
      .catch(() => 'optional' as const),
  ]);
  const roles = allRoles.filter((r) => r.id !== ADMIN_ROLE_ID);
  return (
    <div className="space-y-8">
      <PageHeader
        title="Dev"
        description="View the hub as a role, and choose which onboarding questions members can skip. While you preview a role, pages, menus and saves follow its permissions until you exit."
      />
      <ViewAsPicker
        roles={roles.map((r) => ({ id: r.id, name: r.name, description: r.description, holders: r.holders }))}
        activeRoleId={user.preview?.roleId ?? null}
      />
      <SkipModePicker initial={skipMode} />
    </div>
  );
}
