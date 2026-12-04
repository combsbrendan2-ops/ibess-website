'use client';
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { SITE } from '@/lib/site';
import { fitCanvas } from '@/components/landing/pointer';

// The finale's timeline, in ms from when it starts
const GATHER = 1500; // the cohort streams into the ring
const ROTATE_AT = 2500; // after a one-second hold, the ring starts to turn
const ROTATE_RAMP = 1100; // how long the turn takes to reach full speed
const SPIN = 0.85; // full turning speed, in radians a second
const SPREAD_AT = 4000; // the ring opens and the hub fades in, if the hub is ready
const SPREAD = 1800; // how long the ring takes to open past the edges
const FEATHER = 120; // px of soft edge on the opening the hub shows through
const MAX_HOLD = 1500; // how much longer the ring may keep turning while the hub loads
const LINK = 110; // px between two nodes for them to connect

/** Once the ring starts opening: when the hub's entrance starts, and the overlay's last fade (delay and length), in s. */
export const FINALE_REVEAL_AT = 0.3;
export const FINALE_FADE_DELAY = 1.2;
export const FINALE_FADE = 0.8;

type Node = { sx: number; sy: number; angle: number; radius: number; delay: number; seed: number };

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * The end of onboarding. The cohort (one point per member, as on the landing
 * page) streams in and gathers into a ring around "Welcome to IBESS", holds
 * for a second and starts to turn. Then the ring opens outward and the black
 * clears from the middle behind it, so the hub shows through the opening.
 * Calls onLift as the ring opens.
 */
export default function WelcomeFinale({ isHubReady, onLift }: { isHubReady: () => boolean; onLift: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [spreading, setSpreading] = useState(false);
  const spreadStart = useRef<number | null>(null);
  const liftRef = useRef(onLift);
  liftRef.current = onLift;
  const readyRef = useRef(isHubReady);
  readyRef.current = isHubReady;

  // Open the ring once the moment has played and the hub is ready, or after the longest hold
  useEffect(() => {
    const start = performance.now();
    const at = reduced ? 1000 : SPREAD_AT;
    let timer = 0;
    const check = () => {
      const t = performance.now() - start;
      if ((t >= at && readyRef.current()) || t >= at + MAX_HOLD) {
        spreadStart.current = performance.now();
        setSpreading(true);
        liftRef.current();
      } else timer = window.setTimeout(check, 50);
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
    let turn = 0; // radians the ring has turned so far
    const start = performance.now();
    let last = start;

    const draw = (now: number) => {
      const { ctx, width, height } = fitCanvas(canvas);
      const cx = width / 2;
      const cy = height / 2;
      const ring = Math.min(width, height) * 0.34;
      if (!nodes) {
        let s = 11;
        const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
        const far = Math.hypot(width, height) * 0.6;
        nodes = Array.from({ length: SITE.cohortSize }, (_, i) => {
          const angle = (i / SITE.cohortSize) * Math.PI * 2 + rand() * 0.12;
          const from = angle + (rand() - 0.5) * 1.4;
          return {
            sx: cx + Math.cos(from) * far,
            sy: cy + Math.sin(from) * far,
            angle,
            radius: 0.86 + rand() * 0.3,
            delay: rand() * 350,
            seed: rand(),
          };
        });
      }
      const t = now - start;
      const dt = Math.min(64, now - last) / 1000;
      last = now;

      // The turn eases in from a standstill, then keeps going through the spread
      const speed = SPIN * easeInOut(clamp01((t - ROTATE_AT) / ROTATE_RAMP));
      turn += speed * dt;

      // The spread: the ring widens past the edges and fades as the hub comes through
      const sp = spreadStart.current === null ? 0 : easeInOut(clamp01((now - spreadStart.current) / SPREAD));
      const fade = 1 - sp * 0.6;
      // The black opens from the middle just behind the ring, so the hub shows through it
      // It starts a beat after the ring, once the welcome text has mostly faded
      const open = spreadStart.current === null ? 0 : easeInOut(clamp01((now - spreadStart.current - 350) / (SPREAD - 350)));
      const hole = ring * open * 3.3;
      const layer = layerRef.current;
      if (layer && open > 0) {
        const mask = `radial-gradient(circle at 50% 50%, transparent ${Math.max(0, hole - FEATHER)}px, black ${hole}px)`;
        layer.style.maskImage = mask;
        layer.style.webkitMaskImage = mask;
      }

      ctx.clearRect(0, 0, width, height);
      const pts = nodes.map((n) => {
        const p = easeOut(clamp01((t - n.delay) / GATHER));
        // A slow breathing drift once they've arrived
        const breathe = 1 + Math.sin(t / 900 + n.seed * 6) * 0.012 * p;
        // Each star rides just outside the opening, so the ring carries the edge out past the screen
        const r = ring * n.radius * breathe * (1 + sp * 0.2) * (1 - open * 0.75) + hole;
        const a = n.angle + turn;
        const tx = cx + Math.cos(a) * r;
        const ty = cy + Math.sin(a) * r * 0.82;
        return { x: n.sx + (tx - n.sx) * p, y: n.sy + (ty - n.sy) * p, p, seed: n.seed };
      });

      const linkFade = 1 - sp;
      if (linkFade > 0.01) {
        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) {
            const a = pts[i];
            const b = pts[j];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d > LINK) continue;
            const alpha = (1 - d / LINK) * 0.5 * Math.min(a.p, b.p) * linkFade;
            if (alpha < 0.02) continue;
            ctx.strokeStyle = `rgba(143, 179, 255, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      for (const q of pts) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.35 + q.p * 0.6) * fade})`;
        ctx.beginPath();
        ctx.arc(q.x, q.y, (1.4 + q.seed * 1.2 + q.p * 0.6) * (1 + sp * 0.6), 0, Math.PI * 2);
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
      ref={layerRef}
      className="fixed inset-0 z-20 flex items-center justify-center overflow-hidden bg-ink text-white"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduced ? 0.15 : 0.45, ease: 'easeOut' }}
      role="status"
      aria-live="polite"
    >
      {!reduced && <canvas ref={canvasRef} aria-hidden className="absolute inset-0 size-full" />}
      <motion.h2
        className="relative text-center"
        aria-label="Welcome to IBESS"
        animate={spreading && !reduced ? { opacity: 0, scale: 1.08 } : { opacity: 1, scale: 1 }}
        transition={{ duration: 0.9, ease: [0.4, 0, 0.2, 1] }}
      >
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
      </motion.h2>
    </motion.div>
  );
}
