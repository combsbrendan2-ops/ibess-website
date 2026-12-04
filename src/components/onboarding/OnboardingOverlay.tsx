'use client';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { api } from '@/lib/api-client';
import { canSkip } from '@/lib/onboarding-flow';
import type { DirectoryPerson, OnboardingQuestion, RequiredField, SkipMode } from '@/lib/types';
import { buttonClass } from '@/components/hub/ui';
import { QuestionInput, profileBody, toAnswers, validate, type Answers } from './questions';
import WelcomeFinale, { FINALE_FADE, FINALE_FADE_DELAY, FINALE_REVEAL_AT } from './WelcomeFinale';

const EASE = [0.22, 1, 0.36, 1] as const;
const SHIFT = 40; // px a question travels as it enters or leaves

type Phase = 'questions' | 'finale' | 'leaving';

/**
 * The full-screen, one-question-at-a-time onboarding flow. Each answer saves
 * before the next question slides in. A first run ends with the welcome finale;
 * a Require visit just closes. In preview, nothing is saved.
 */
export default function OnboardingOverlay({
  kind,
  questions,
  person: initialPerson,
  skipMode,
  requiredFields,
  canFinishLater,
  preview = false,
  isHubReady = () => true,
  onReveal,
  onClose,
}: {
  kind: 'first-run' | 'require';
  questions: OnboardingQuestion[];
  person: DirectoryPerson;
  skipMode: SkipMode;
  requiredFields: RequiredField[];
  canFinishLater: boolean;
  preview?: boolean;
  isHubReady?: () => boolean;
  /** The overlay starts leaving: let the hub play its entrance. */
  onReveal: () => void;
  /** The overlay is gone. `finished` is false for Finish later and the escape link. */
  onClose: (finished: boolean) => void;
}) {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [answers, setAnswers] = useState<Answers>(() => toAnswers(initialPerson));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState(false);
  const [failures, setFailures] = useState(0);
  const [phase, setPhase] = useState<Phase>('questions');
  const [finished, setFinished] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const q = questions[index];
  const total = questions.length;
  const skippable = q ? canSkip(q, kind, skipMode, requiredFields) : false;
  const inputId = q ? `ob-${q.key}` : 'ob';

  // Keep the page behind still while the overlay is up
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Each new question gets focus on its heading, so screen readers announce it
  useEffect(() => {
    if (phase === 'questions') headingRef.current?.focus({ preventScroll: true });
  }, [index, phase]);

  // A "pending" label only after a beat, so quick saves don't flicker
  useEffect(() => {
    if (!saving) return setPending(false);
    const t = window.setTimeout(() => setPending(true), 300);
    return () => window.clearTimeout(t);
  }, [saving]);

  const set = (patch: Partial<Answers>) => {
    setAnswers((a) => ({ ...a, ...patch }));
    if (error) setError('');
  };

  const leave = (done: boolean) => {
    setFinished(done);
    setPhase('leaving');
    // After the finale, the hub's entrance starts once the ring has begun to open, so it plays where it can be seen
    if (done && kind === 'first-run' && !reduced) window.setTimeout(onReveal, FINALE_REVEAL_AT * 1000);
    else onReveal();
  };

  const next = async () => {
    if (index + 1 < total) {
      setDirection(1);
      setIndex(index + 1);
      return;
    }
    if (kind === 'require') return leave(true);
    if (!preview) await api('/api/onboarding/complete', { method: 'POST' }).catch(() => undefined);
    setPhase('finale');
  };

  /** Run a save; two failures in a row reveal the way out. */
  const attempt = async (work: () => Promise<void>) => {
    setSaving(true);
    setError('');
    try {
      await work();
      setFailures(0);
      await next();
    } catch (err) {
      setFailures((f) => f + 1);
      setError(err instanceof Error ? err.message : 'Your answer wasn’t saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const markSeen = async () => {
    if (!preview) await api('/api/onboarding/seen', { method: 'POST', body: JSON.stringify({ key: q.key }) });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (saving || !q) return;
    const problem = validate(q.key, answers);
    if (problem) {
      setError(problem);
      document.getElementById(inputId)?.focus();
      return;
    }
    void attempt(async () => {
      if (!preview && q.key !== 'photo') {
        const res = await api<{ person: DirectoryPerson }>('/api/profile', { method: 'PUT', body: JSON.stringify(profileBody(answers, q.key)) });
        // Keep saved experience ids, so later saves don't duplicate rows
        setAnswers((a) => ({ ...a, experiences: toAnswers(res.person).experiences }));
      }
      await markSeen();
    });
  };

  const skip = () => {
    if (saving) return;
    void attempt(markSeen);
  };

  const back = () => {
    if (index === 0 || saving) return;
    setError('');
    setDirection(-1);
    setIndex(index - 1);
  };

  const uploadPhoto = async (blob: Blob) => {
    if (preview) {
      set({ photo_url: URL.createObjectURL(blob), has_uploaded_photo: true });
      return;
    }
    const form = new FormData();
    form.append('photo', blob, 'headshot.jpg');
    const response = await fetch('/api/profile/photo', { method: 'POST', body: form }).catch(() => null);
    if (!response) throw new Error('The photo didn’t upload. Check your connection and try again.');
    const data = (await response.json().catch(() => ({}))) as { photo_url?: string; error?: string };
    if (!response.ok) throw new Error(data.error || 'The photo didn’t upload. Try again.');
    set({ photo_url: data.photo_url ?? null, has_uploaded_photo: true });
  };

  // Keep Tab inside the overlay; Esc does nothing here on purpose
  const trapTab = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !rootRef.current) return;
    const focusable = Array.from(
      rootRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select, textarea, [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const slide = {
    enter: (dir: number) => ({ opacity: 0, x: reduced ? 0 : dir * SHIFT }),
    center: { opacity: 1, x: 0 },
    exit: (dir: number) => ({ opacity: 0, x: reduced ? 0 : -dir * SHIFT }),
  };
  const timing = { duration: reduced ? 0.15 : 0.32, ease: EASE };
  const rise = (i: number) => ({
    initial: { opacity: 0, y: reduced ? 0 : 10 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: reduced ? 0 : 0.08 + i * 0.04, duration: reduced ? 0.15 : 0.4, ease: EASE },
  });

  const progress = phase === 'questions' ? index / total : 1;

  return (
    <motion.div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={preview ? 'Onboarding preview' : 'Set up your profile'}
      onKeyDown={trapTab}
      className={`onboarding-overlay fixed inset-0 z-[100] overflow-y-auto ${phase === 'leaving' && finished && kind === 'first-run' ? '' : 'bg-paper'}`}
      style={{ animation: 'none' }}
      initial={false}
      animate={phase === 'leaving' ? { opacity: 0 } : { opacity: 1 }}
      transition={
        phase === 'leaving'
          ? finished && kind === 'first-run' && !reduced
            ? { delay: FINALE_FADE_DELAY, duration: FINALE_FADE, ease: [0.4, 0, 0.2, 1] }
            : { duration: reduced ? 0.2 : 0.3, ease: [0.4, 0, 0.2, 1] }
          : { duration: 0 }
      }
      onAnimationComplete={() => {
        if (phase === 'leaving') onClose(finished);
      }}
    >
      {/* Progress along the top */}
      <div className={`fixed inset-x-0 top-0 z-10 h-1 bg-rule/60 transition-opacity duration-300 ${phase === 'questions' ? '' : 'opacity-0'}`} aria-hidden>
        <motion.div
          className="h-full origin-left bg-ink"
          initial={false}
          animate={{ scaleX: Math.max(progress, 0.02) }}
          transition={{ duration: reduced ? 0 : 0.5, ease: EASE }}
        />
      </div>

      <div className="flex min-h-full flex-col px-5 pb-10 pt-8 sm:px-8">
        <div className={`mx-auto flex w-full max-w-xl items-center justify-between gap-4 text-sm text-slate ${phase === 'questions' ? '' : 'invisible'}`}>
          <span>
            {preview && <span className="mr-2 rounded bg-amber-soft px-2 py-0.5 font-semibold text-amber">Preview</span>}
            {phase === 'questions' && `${index + 1} of ${total}`}
          </span>
          {(canFinishLater || preview) && phase === 'questions' && (
            <button type="button" className={buttonClass.quiet} onClick={() => leave(false)}>
              {preview ? 'Close preview' : 'Finish later'}
            </button>
          )}
        </div>

        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center py-10">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            {q && phase === 'questions' && (
              <motion.form
                key={q.key}
                custom={direction}
                variants={slide}
                initial="enter"
                animate="center"
                exit="exit"
                transition={timing}
                onSubmit={submit}
                noValidate
              >
                <motion.h1
                  {...rise(0)}
                  ref={headingRef}
                  tabIndex={-1}
                  style={{ outline: 'none' }}
                  className="font-wide text-3xl font-bold leading-tight tracking-tight text-ink sm:text-4xl"
                >
                  {q.title}
                </motion.h1>
                {q.help && (
                  <motion.p {...rise(1)} className="mt-3 text-base leading-relaxed text-slate">
                    {q.help}
                  </motion.p>
                )}
                <motion.div {...rise(2)} className="mt-8">
                  <QuestionInput qkey={q.key} inputId={inputId} answers={answers} set={set} person={initialPerson} uploadPhoto={uploadPhoto} />
                </motion.div>

                <div aria-live="polite" className="min-h-6">
                  {error && (
                    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 text-sm text-alert">
                      {error}
                    </motion.p>
                  )}
                </div>

                <motion.div {...rise(3)} className="mt-6 flex flex-wrap items-center gap-2">
                  <button type="submit" disabled={saving} className={`${buttonClass.primary} min-w-32 px-6 py-3 text-base`}>
                    {pending ? 'Saving…' : index + 1 === total ? 'Finish' : 'Continue'}
                  </button>
                  {skippable && (
                    <button type="button" disabled={saving} onClick={skip} className={buttonClass.quiet}>
                      {q.key === 'photo' ? 'Add later' : 'Skip'}
                    </button>
                  )}
                  {index > 0 && (
                    <button type="button" disabled={saving} onClick={back} className={`${buttonClass.quiet} ml-auto`}>
                      Back
                    </button>
                  )}
                </motion.div>

                {failures >= 2 && (
                  <p className="mt-6 text-sm text-slate">
                    Saving isn’t working right now.{' '}
                    <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => leave(false)}>
                      Continue to the hub
                    </button>{' '}
                    and we’ll pick up here next time.
                  </p>
                )}
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      </div>

      {(phase === 'finale' || (phase === 'leaving' && finished && kind === 'first-run')) && (
        <WelcomeFinale isHubReady={isHubReady} onLift={() => phase === 'finale' && leave(true)} />
      )}
    </motion.div>
  );
}
