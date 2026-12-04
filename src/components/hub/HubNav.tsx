'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Avatar from '@/components/members/Avatar';
import type { Permission } from '@/lib/roles';
import { visiblePanels } from '@/lib/panels';

type Item = { href: string; label: string };

export default function HubNav({
  tabs,
  roleNames,
  permissions,
  name,
  email,
  photoUrl,
  isAdmin,
}: {
  tabs: { id: string; title: string }[];
  roleNames: string[];
  permissions: Permission[];
  name: string;
  email: string;
  /** Their uploaded headshot, else their Google picture */
  photoUrl: string | null;
  /** The real signed-in person is an admin (not affected by a view-as preview). */
  isAdmin: boolean;
}) {
  const pathname = usePathname();

  const panels = visiblePanels(permissions);
  const toItem = (p: { href: string; label: string }): Item => ({ href: p.href, label: p.label });
  const hubPanels = panels.filter((p) => p.section === 'hub').map(toItem);
  // My profile is always there; custom tabs follow the built-in panels
  const memberItems: Item[] = [
    ...hubPanels,
    { href: '/hub/profile', label: 'My profile' },
    ...tabs.map((tab) => ({ href: `/hub/tabs/${tab.id}`, label: tab.title })),
  ];

  const adminItems: Item[] = [
    ...panels.filter((p) => p.section === 'board').map(toItem),
    ...(isAdmin ? [{ href: '/hub/admin/dev', label: 'Dev' }] : []),
  ];

  const link = (item: Item) => {
    const active = item.href === '/hub' ? pathname === '/hub' : pathname?.startsWith(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        className={`block shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors ${
          active ? 'bg-ink text-white' : 'text-graphite hover:bg-mist'
        }`}
      >
        {item.label}
      </Link>
    );
  };

  return (
    <aside className="hub-enter min-w-0 lg:sticky lg:top-24 lg:self-start">
      <div className="hidden border-b border-rule pb-5 lg:block">
        <Link href="/hub/profile" className="flex items-center gap-3 rounded-md hover:text-graphite">
          <Avatar name={name || email} photoUrl={photoUrl} size={40} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-ink">{name || email}</span>
            <span className="block truncate text-sm text-slate">{email}</span>
          </span>
        </Link>
        {roleNames.length > 0 && <p className="mt-2 text-sm text-slate">{roleNames.join(', ')}</p>}
      </div>

      <nav aria-label="Member hub" className="-mx-5 overflow-x-auto px-5 lg:mx-0 lg:overflow-visible lg:px-0">
        <div className="flex gap-1 lg:mt-5 lg:flex-col">
          {memberItems.map(link)}
          {adminItems.length > 0 && (
            <>
              <p className="hidden px-3 pb-1 pt-5 text-sm text-slate lg:block">Board tools</p>
              <span aria-hidden className="mx-1 w-px shrink-0 bg-rule lg:hidden" />
              {adminItems.map(link)}
            </>
          )}
        </div>
      </nav>
    </aside>
  );
}
