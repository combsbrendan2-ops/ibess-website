'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Keep keyboard focus inside `root` while it's open, and give it back on close. */
/** Open traps, newest last. Only the newest one handles keys, so Escape closes just the top overlay. */
const openTraps: symbol[] = [];

export function useFocusTrap(root: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const token = Symbol('focus-trap');
    openTraps.push(token);
    const previous = document.activeElement as HTMLElement | null;
    const el = root.current;
    const focusable = () =>
      Array.from(
        el?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((n) => n.offsetParent !== null);

    if (el && !el.contains(document.activeElement)) {
      const auto = el.querySelector<HTMLElement>('[data-autofocus]');
      (auto ?? el).focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (openTraps[openTraps.length - 1] !== token) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      openTraps.splice(openTraps.indexOf(token), 1);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [root]);
}

/**
 * A small card next to `anchor` (a rect on screen), like Google Calendar's
 * event bubbles. On narrow screens it becomes a sheet at the bottom.
 */
export function Popover({
  anchor,
  onClose,
  label,
  children,
  width = 400,
}: {
  anchor: DOMRect | null;
  onClose: () => void;
  label: string;
  children: ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [narrow, setNarrow] = useState(false);
  useFocusTrap(ref, onClose);

  useLayoutEffect(() => {
    const place = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isNarrow = vw < 640;
      setNarrow(isNarrow);
      if (isNarrow || !ref.current) return;
      const h = ref.current.offsetHeight;
      const a = anchor ?? new DOMRect(vw / 2, vh / 3, 0, 0);
      const gap = 8;
      let left = a.right + gap;
      if (left + width > vw - 16) left = a.left - width - gap;
      if (left < 16) left = Math.max(16, Math.min(vw - width - 16, a.left + a.width / 2 - width / 2));
      let top = a.top;
      if (top + h > vh - 16) top = vh - h - 16;
      setPos({ left, top: Math.max(16, top) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor, width]);

  // Close when clicking outside
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(() => document.addEventListener('pointerdown', onDown), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      className={
        narrow
          ? 'fixed inset-x-0 bottom-0 z-[70] max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-rule bg-panel shadow-[0_-8px_30px_rgba(0,0,0,0.12)] focus:outline-none'
          : 'fixed z-[70] max-h-[calc(100vh-32px)] overflow-y-auto rounded-xl border border-rule bg-panel shadow-[0_12px_40px_rgba(0,0,0,0.16)] focus:outline-none'
      }
      style={narrow ? undefined : { width, left: pos?.left ?? -9999, top: pos?.top ?? 0 }}
    >
      {children}
    </div>,
    document.body
  );
}

/** A centered modal dialog with a dimmed backdrop. */
export function Dialog({
  onClose,
  label,
  children,
  width = 'max-w-lg',
}: {
  onClose: () => void;
  label: string;
  children: ReactNode;
  width?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, onClose);
  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-night/50 sm:items-center sm:p-6"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`max-h-[100dvh] w-full overflow-y-auto rounded-t-2xl bg-panel shadow-[0_20px_60px_rgba(0,0,0,0.25)] focus:outline-none sm:max-h-[90vh] sm:rounded-xl ${width}`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Square icon button with a tooltip-style label. */
export function IconButton({
  label,
  onClick,
  children,
  shortcut,
  className = '',
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  shortcut?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full text-slate transition-colors hover:bg-mist hover:text-ink ${className}`}
    >
      {children}
    </button>
  );
}
