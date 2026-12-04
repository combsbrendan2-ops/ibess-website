'use client';
import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { useFocusTrap } from '@/components/calendar/overlays';

/** A panel that slides over the page from the right, with a close button and a scrolling body. */
export default function SlideOver({
  labelledBy,
  onClose,
  wide = false,
  closeLabel = 'Close',
  closeOnBackdrop = true,
  children,
}: {
  /** Id of the heading that names the panel */
  labelledBy: string;
  onClose: () => void;
  /** Room for a form rather than a profile */
  wide?: boolean;
  closeLabel?: string;
  /** Off while there are unsaved changes, so a stray click outside can't discard them */
  closeOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, onClose);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex justify-end bg-night/50"
      onPointerDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`flex h-full w-full flex-col bg-panel shadow-[0_20px_60px_rgba(0,0,0,0.25)] focus:outline-none ${
          wide ? 'max-w-2xl' : 'max-w-md'
        }`}
      >
        <div className="flex justify-end px-4 pt-4">
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            title={`${closeLabel} (Esc)`}
            data-autofocus
            className="inline-flex size-9 items-center justify-center rounded-full text-slate hover:bg-mist hover:text-ink"
          >
            <XMarkIcon className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-8">{children}</div>
      </div>
    </div>,
    document.body
  );
}
