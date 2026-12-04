'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { FlowPlan } from '@/lib/onboarding-flow';
import type { DirectoryPerson, OnboardingQuestion, RequiredField, SkipMode } from '@/lib/types';
import OnboardingOverlay from './OnboardingOverlay';

const ReadyContext = createContext<() => void>(() => {});

/** Rendered inside the hub's Suspense boundary: mounting means the hub has streamed in. */
export function HubReadySignal() {
  const signal = useContext(ReadyContext);
  useEffect(() => signal(), [signal]);
  return null;
}

/**
 * Wraps the hub. While the onboarding overlay is up, the hub behind it is
 * inert and its entrance animations wait; they play as the overlay leaves.
 */
export default function OnboardingShell({
  plan,
  person,
  skipMode,
  requiredFields,
  canFinishLater,
  preview,
  children,
}: {
  plan: FlowPlan;
  person: DirectoryPerson | null;
  skipMode: SkipMode;
  requiredFields: RequiredField[];
  canFinishLater: boolean;
  /** Set when the board opens /hub?onboarding-preview=1: shows every enabled question and saves nothing. */
  preview?: { questions: OnboardingQuestion[]; person: DirectoryPerson } | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const previewing = !!preview && preview.questions.length > 0;
  const [open, setOpen] = useState(previewing || (plan.kind !== 'none' && !!person));
  const [held, setHeld] = useState(open);
  const ready = useRef(false);
  const signal = useCallback(() => {
    ready.current = true;
  }, []);

  return (
    <ReadyContext.Provider value={signal}>
      {open && previewing && (
        <OnboardingOverlay
          kind="first-run"
          questions={preview.questions}
          person={preview.person}
          skipMode={skipMode}
          requiredFields={requiredFields}
          canFinishLater
          preview
          isHubReady={() => ready.current}
          onReveal={() => setHeld(false)}
          onClose={() => {
            setOpen(false);
            // Drop the preview flag so a refresh doesn't start it again
            router.replace(window.location.pathname);
          }}
        />
      )}
      {open && !previewing && person && plan.kind !== 'none' && (
        <OnboardingOverlay
          kind={plan.kind}
          questions={plan.questions}
          person={person}
          skipMode={skipMode}
          requiredFields={requiredFields}
          canFinishLater={canFinishLater}
          isHubReady={() => ready.current}
          onReveal={() => setHeld(false)}
          onClose={(finished) => {
            setOpen(false);
            // Pick up the saved profile for the banner; skip it for Finish later, which comes back next visit
            if (finished) router.refresh();
          }}
        />
      )}
      <div inert={held} aria-hidden={held || undefined} className={held ? 'onboarding-pending' : undefined}>
        {children}
      </div>
    </ReadyContext.Provider>
  );
}
