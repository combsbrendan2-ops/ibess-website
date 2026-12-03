'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { can, isMember, ROLE_INFO } from '@/lib/roles';
import type { UserRole } from '@/types/next-auth';

type Item = { href: string; label: string };

export default function HubNav({ roles, name, email }: { roles: UserRole[]; name: string; email: string }) {
  const pathname = usePathname();

  const memberItems: Item[] = [
    { href: '/hub', label: 'Overview' },
    ...(isMember(roles) ? [{ href: '/hub/elections', label: 'Board elections' }] : []),
  ];

  const adminItems: Item[] = [
    ...(can(roles, 'roster.manage')
      ? [
          { href: '/hub/admin/applications', label: 'Applications' },
          { href: '/hub/admin/roster', label: 'Cohort roster' },
        ]
      : []),
    ...(can(roles, 'elections.manage') ? [{ href: '/hub/admin/elections', label: 'Run elections' }] : []),
    ...(can(roles, 'permissions.manage') ? [{ href: '/hub/admin/permissions', label: 'Permissions' }] : []),
  ];

  const highestRole = (['ADMIN', 'EXEC', 'MEMBER', 'USER'] as UserRole[]).find((r) => roles.includes(r)) ?? 'USER';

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
    <aside className="lg:sticky lg:top-24 lg:self-start">
      <div className="hidden border-b border-rule pb-5 lg:block">
        <p className="truncate font-semibold text-ink">{name || email}</p>
        <p className="truncate text-sm text-slate">{email}</p>
        <p className="mt-2 text-sm text-slate">{ROLE_INFO[highestRole].label}</p>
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
