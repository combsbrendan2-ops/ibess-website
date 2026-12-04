'use client';
import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { SITE } from '@/lib/site';
import { fitCanvas } from '@/components/landing/pointer';

const GATHER = 1500; // ms for the cohort to stream into the ring
const LIFT_AT = 2200; // ms when the overlay starts lifting, if the hub is ready
const MAX_HOLD = 1500; // ms the welcome may wait on a hub that's still loading
const LINK = 110; // px between two nodes for them to connect

type Node = { sx: number; sy: number; tx: number; ty: number; delay: number; seed: number };

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * The end of onboarding: the cohort (one point per member, as on the landing
 * page) streams in and gathers into a ring around "Welcome to IBESS". Calls
 * onLift when it's time to reveal the hub.
 */
export default function WelcomeFinale({ isHubReady, onLift }: { isHubReady: () => boolean; onLift: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const liftRef = useRef(onLift);
  liftRef.current = onLift;
  const readyRef = useRef(isHubReady);
  readyRef.current = isHubReady;

  // Lift once the moment has played and the hub is ready, or after the longest hold
  useEffect(() => {
    const start = performance.now();
    const at = reduced ? 1000 : LIFT_AT;
    let timer = 0;
    const check = () => {
      const t = performance.now() - start;
      if ((t >= at && readyRef.current()) || t >= at + MAX_HOLD) liftRef.current();
      else timer = window.setTimeout(check, 100);
    };
    timer = window.setTimeout(check, at);
    return () => window.clearTimeout(timer);
  }, [reduced]);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let nodes: Node[] | null = null;
    let frame = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const { ctx, width, height } = fitCanvas(canvas);
      if (!nodes) {
        let s = 11;
        const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
        const cx = width / 2;
        const cy = height / 2;
        const radius = Math.min(width, height) * 0.34;
        const far = Math.hypot(width, height) * 0.6;
        nodes = Array.from({ length: SITE.cohortSize }, (_, i) => {
          const angle = (i / SITE.cohortSize) * Math.PI * 2 + rand() * 0.12;
          const from = angle + (rand() - 0.5) * 1.4;
          const r = radius * (0.86 + rand() * 0.3);
          return {
            sx: cx + Math.cos(from) * far,
            sy: cy + Math.sin(from) * far,
            tx: cx + Math.cos(angle) * r,
            ty: cy + Math.sin(angle) * r * 0.82,
            delay: rand() * 350,
            seed: rand(),
          };
        });
      }
      const t = now - start;
      ctx.clearRect(0, 0, width, height);
      const pts = nodes.map((n) => {
        const p = easeOut(Math.min(1, Math.max(0, (t - n.delay) / GATHER)));
        // A slow breathing drift once they've arrived
        const drift = Math.sin(t / 900 + n.seed * 6) * 2.5 * p;
        return { x: n.sx + (n.tx - n.sx) * p + drift, y: n.sy + (n.ty - n.sy) * p - drift, p, seed: n.seed };
      });
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i];
          const b = pts[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > LINK) continue;
          const alpha = (1 - d / LINK) * 0.5 * Math.min(a.p, b.p);
          if (alpha < 0.02) continue;
          ctx.strokeStyle = `rgba(143, 179, 255, ${alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      for (const q of pts) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + q.p * 0.6})`;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 1.4 + q.seed * 1.2 + q.p * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  const word = 'IBESS';
  return (
    <motion.div
      className="fixed inset-0 z-20 flex items-center justify-center overflow-hidden bg-ink text-white"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduced ? 0.15 : 0.45, ease: 'easeOut' }}
      role="status"
      aria-live="polite"
    >
      {!reduced && <canvas ref={canvasRef} aria-hidden className="absolute inset-0 size-full" />}
      <h2 className="relative text-center" aria-label="Welcome to IBESS">
        <motion.span
          aria-hidden
          className="block text-sm font-semibold uppercase tracking-[0.3em] text-white/70 sm:text-base"
          initial={{ opacity: 0, y: reduced ? 0 : 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: reduced ? 0 : 0.55, duration: reduced ? 0.15 : 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          Welcome to
        </motion.span>
        <span aria-hidden className="font-wide mt-3 block text-6xl font-bold tracking-tight sm:text-8xl">
          {word.split('').map((ch, i) => (
            <motion.span
              key={i}
              className="inline-block"
              initial={{ opacity: 0, y: reduced ? 0 : 28, scale: reduced ? 1 : 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: reduced ? 0 : 0.8 + i * 0.08, duration: reduced ? 0.15 : 0.7, ease: [0.22, 1, 0.36, 1] }}
            >
              {ch}
            </motion.span>
          ))}
        </span>
      </h2>
    </motion.div>
  );
}
