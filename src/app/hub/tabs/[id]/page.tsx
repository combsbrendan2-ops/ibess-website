import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/session';
import { can } from '@/lib/roles';
import { getVisibleTab, listBlocks } from '@/lib/hub-tabs-db';
import HubBlocks from '@/components/hub/HubBlocks';
import { PageHeader, buttonClass } from '@/components/hub/ui';

export default async function HubTabPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await getCurrentUser())!;

  // Missing and hidden tabs look the same, so hidden ones can't be found by guessing
  const tab = await getVisibleTab(id, user.roleIds);
  if (!tab) notFound();
  const blocks = await listBlocks(tab.id);

  return (
    <div className="space-y-8">
      <PageHeader
        title={tab.title}
        action={
          can(user.permissions, 'hub.tabs.edit') ? (
            <Link href={`/hub/admin/tabs?tab=${tab.id}`} className={buttonClass.secondary}>
              Edit this tab
            </Link>
          ) : undefined
        }
      />
      {blocks.length === 0 ? (
        <p className="text-slate">Nothing has been posted here yet.</p>
      ) : (
        <HubBlocks blocks={blocks} />
      )}
    </div>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const tab = user ? await getVisibleTab(id, user.roleIds).catch(() => null) : null;
  return { title: tab?.title ?? 'Member hub' };
}
