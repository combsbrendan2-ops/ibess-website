import type { ReactNode } from 'react';

/** Small shared pieces for hub pages. Server-safe (no hooks). */

export function PageHeader({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border-b border-rule pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-wide text-3xl font-bold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-2 max-w-2xl leading-relaxed text-slate">{description}</p>}
      </div>
      {action}
    </div>
  );
}

type Tone = 'neutral' | 'cobalt' | 'ledger' | 'amber' | 'alert';

const toneClass: Record<Tone, string> = {
  neutral: 'bg-mist text-graphite',
  cobalt: 'bg-cobalt-soft text-cobalt',
  ledger: 'bg-ledger-soft text-ledger',
  amber: 'bg-amber-soft text-amber',
  alert: 'bg-alert-soft text-alert',
};

export function Badge({
  tone = 'neutral',
  size = 'md',
  children,
}: {
  tone?: Tone;
  size?: 'sm' | 'md';
  children: ReactNode;
}) {
  const sizeClass = size === 'sm' ? 'px-2 py-px text-xs' : 'px-2.5 py-0.5 text-sm';
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full font-medium ${sizeClass} ${toneClass[tone]}`}>
      {children}
    </span>
  );
}

export const statusTone = {
  submitted: 'neutral',
  under_review: 'amber',
  accepted: 'ledger',
  rejected: 'alert',
  draft: 'neutral',
  applications_open: 'amber',
  voting_open: 'cobalt',
  closed: 'neutral',
  pending: 'amber',
  approved: 'ledger',
  withdrawn: 'neutral',
} as const satisfies Record<string, Tone>;

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-rule bg-panel ${className}`}>{children}</section>;
}

export function Notice({ title, children, tone = 'neutral' }: { title: string; children?: ReactNode; tone?: Tone }) {
  const border = tone === 'alert' ? 'border-alert/30' : tone === 'amber' ? 'border-amber/30' : 'border-rule';
  return (
    <div className={`rounded-xl border ${border} bg-panel px-6 py-5`}>
      <p className="font-semibold text-ink">{title}</p>
      {children && <div className="mt-1 leading-relaxed text-slate">{children}</div>}
    </div>
  );
}

export const buttonClass = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-on-ink transition-colors hover:bg-graphite disabled:cursor-not-allowed disabled:opacity-50',
  secondary:
    'inline-flex items-center justify-center gap-2 rounded-md border border-rule bg-panel px-4 py-2.5 text-sm font-semibold text-graphite transition-colors hover:border-graphite disabled:cursor-not-allowed disabled:opacity-50',
  danger:
    'inline-flex items-center justify-center gap-2 rounded-md border border-alert/40 bg-panel px-4 py-2.5 text-sm font-semibold text-alert transition-colors hover:bg-alert-soft disabled:cursor-not-allowed disabled:opacity-50',
  quiet:
    'inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate transition-colors hover:bg-mist hover:text-ink disabled:cursor-not-allowed disabled:opacity-50',
};

export const inputClass =
  'w-full rounded-md border border-rule bg-panel px-3 py-2.5 text-graphite placeholder:text-slate/60 focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20';

export const labelClass = 'block text-sm font-semibold text-graphite';

export function NoAccess({ what }: { what: string }) {
  return (
    <Notice title="Your role doesn’t include this page" tone="amber">
      {what} Ask an admin to change your role if you need access.
    </Notice>
  );
}

export function DatabaseNotice() {
  return (
    <Notice title="The database isn’t connected" tone="alert">
      Set <code className="rounded bg-mist px-1">SUPABASE_URL</code> and{' '}
      <code className="rounded bg-mist px-1">SUPABASE_SERVICE_ROLE_KEY</code>, then run{' '}
      <code className="rounded bg-mist px-1">supabase/schema.sql</code> in the Supabase SQL editor.
    </Notice>
  );
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
