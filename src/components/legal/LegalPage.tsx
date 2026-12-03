import type { ReactNode } from 'react';
import { SITE } from '@/lib/site';

export const LEGAL_UPDATED = 'December 3, 2026';

/** Shared frame for the privacy policy and terms: one heading, a date, and prose sections. */
export default function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
      <h1 className="font-wide text-4xl font-bold tracking-tight text-ink">{title}</h1>
      <p className="mt-3 text-sm text-slate">Last updated {LEGAL_UPDATED}</p>

      <div className="mt-10 space-y-6 leading-relaxed text-graphite [&_h2]:mt-10 [&_h2]:font-wide [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 [&_a]:font-medium [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-4">
        {children}
      </div>

      <p className="mt-12 border-t border-rule pt-6 text-sm text-slate">
        Questions about this page? Email{' '}
        <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>.
      </p>
    </main>
  );
}
