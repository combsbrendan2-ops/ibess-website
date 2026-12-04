'use client';
import type { ReactNode } from 'react';

/** One hub panel in the role editor: a Visible switch, and its detail permissions beneath when it's on. */
export default function PanelCard({
  title,
  description,
  visible,
  locked,
  lockedReason,
  onToggle,
  children,
}: {
  title: string;
  description?: string;
  visible: boolean;
  locked: boolean;
  lockedReason?: string;
  onToggle: () => void;
  children?: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-rule">
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <div className="min-w-0">
          <h3 className="font-medium text-ink">{title}</h3>
          {description && <p className="text-sm text-slate">{description}</p>}
          {locked && lockedReason && <p className="mt-1 text-sm text-amber">{lockedReason}</p>}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={visible}
          aria-label={`${title} visible`}
          disabled={locked}
          onClick={onToggle}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
            visible ? 'bg-ink' : 'bg-rule'
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-panel shadow transition-transform ${
              visible ? 'translate-x-5' : ''
            }`}
          />
        </button>
      </div>
      {visible && children && <div className="space-y-2 border-t border-rule bg-paper/60 px-4 py-3">{children}</div>}
    </section>
  );
}
