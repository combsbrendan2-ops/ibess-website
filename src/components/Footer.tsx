import Link from 'next/link';
import { SITE } from '@/lib/site';

export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-rule bg-panel text-sm text-slate">
      <div className="mx-auto flex flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
        <p>
          © {year} {SITE.fullName}
        </p>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/privacy" className="inline-block py-2 hover:text-ink">
            Privacy policy
          </Link>
          <Link href="/terms" className="inline-block py-2 hover:text-ink">
            Terms of use
          </Link>
          {SITE.contactEmail && (
            <a href={`mailto:${SITE.contactEmail}`} className="inline-block py-2 hover:text-ink">
              Contact
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}
