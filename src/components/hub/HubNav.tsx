'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { can, type Permission } from '@/lib/roles';

type Item = { href: string; label: string };

export default function HubNav({
  tabs,
  roleNames,
  permissions,
  name,
  email,
  isAdmin,
}: {
  tabs: { id: string; title: string }[];
  roleNames: string[];
  permissions: Permission[];
  name: string;
  email: string;
  /** The real signed-in person is an admin (not affected by a view-as preview). */
  isAdmin: boolean;
}) {
  const pathname = usePathname();

  const memberItems: Item[] = [
    { href: '/hub', label: 'Overview' },
    { href: '/hub/calendar', label: 'Calendar' },
    { href: '/hub/members', label: 'Members' },
    { href: '/hub/teams', label: 'Teams' },
    { href: '/hub/schedule', label: 'Scheduling' },
    { href: '/hub/profile', label: 'My profile' },
    ...(can(permissions, 'elections.participate') ? [{ href: '/hub/elections', label: 'Board elections' }] : []),
    ...tabs.map((tab) => ({ href: `/hub/tabs/${tab.id}`, label: tab.title })),
  ];

  const adminItems: Item[] = [
    ...(can(permissions, 'applications.review') ? [{ href: '/hub/admin/applications', label: 'Applications' }] : []),
    ...(can(permissions, 'elections.manage') ? [{ href: '/hub/admin/elections', label: 'Run elections' }] : []),
    ...(can(permissions, 'calendar.manage') ? [{ href: '/hub/admin/calendar', label: 'Calendar sync' }] : []),
    ...(can(permissions, 'roles.manage') ? [{ href: '/hub/admin/roles', label: 'Roles' }] : []),
    ...(can(permissions, 'hub.tabs.edit') ? [{ href: '/hub/admin/tabs', label: 'Hub tabs' }] : []),
    ...(can(permissions, 'roster.edit') ? [{ href: '/hub/admin/onboarding', label: 'Onboarding' }] : []),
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
        <Link href="/hub/profile" className="block rounded-md hover:text-graphite">
          <p className="truncate font-semibold text-ink">{name || email}</p>
          <p className="truncate text-sm text-slate">{email}</p>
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
