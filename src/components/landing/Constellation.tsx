'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SITE } from '@/lib/site';
import { fitCanvas, useCursorLoop } from './pointer';
import { ContactLink, SignInAction } from './HeroActions';
import { registerHubEntrance } from './hub-entrance';

type Node = { x: number; y: number; vx: number; vy: number; seed: number };

const REACH = 190; // px around the cursor that pulls the cohort together
const LINK = 120; // px between two nodes for them to connect

// Hub entrance: the cohort streams upward, then the black hero rises into the
// header like a curtain, leaving the hub's own frame (black header, paper page).
const CURTAIN_DELAY = 280; // ms, matches .hub-curtain in globals.css
const CURTAIN_LENGTH = 720;
const NAVIGATE_AT = CURTAIN_DELAY + CURTAIN_LENGTH - 60;

/** Sixty drifting points, one per cohort member. The cursor gathers and connects them. */
export default function Constellation() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<Node[] | null>(null);
  const leavingRef = useRef<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const router = useRouter();

  useEffect(() => {
    return registerHubEntrance(() => {
      if (leavingRef.current !== null) return;
      router.prefetch('/hub');
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        router.push('/hub');
        return;
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      leavingRef.current = performance.now();
      setLeaving(true);
      window.setTimeout(() => {
        setWaiting(true);
        router.push('/hub');
      }, NAVIGATE_AT);
    });
  }, [router]);

  useCursorLoop(rootRef, (p, now) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { ctx, width, height } = fitCanvas(canvas);

    if (!nodesRef.current) {
      // Deterministic layout so the first frame is the same every load
      let s = 7;
      const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      nodesRef.current = Array.from({ length: SITE.cohortSize }, () => ({
        x: rand() * width,
        y: rand() * height,
        vx: (rand() - 0.5) * 0.35,
        vy: (rand() - 0.5) * 0.35,
        seed: rand(),
      }));
    }
    const nodes = nodesRef.current;

    ctx.clearRect(0, 0, width, height);

    const leaveStart = leavingRef.current;
    if (leaveStart !== null) {
      drawEntrance(ctx, nodes, width, Math.max(0, now - leaveStart));
      return;
    }

    for (const n of nodes) {
      if (!p.reducedMotion) {
        n.x += n.vx;
        n.y += n.vy;
        const dx = p.x - n.x;
        const dy = p.y - n.y;
        const d = Math.hypot(dx, dy);
        if (d < REACH && d > 30) {
          n.x += (dx / d) * 0.55;
          n.y += (dy / d) * 0.55;
        }
        if (n.x < -20) n.x = width + 20;
        if (n.x > width + 20) n.x = -20;
        if (n.y < -20) n.y = height + 20;
        if (n.y > height + 20) n.y = -20;
      }
    }

    // Links between members near the cursor
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const da = Math.hypot(a.x - p.x, a.y - p.y);
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > LINK) continue;
        const near = Math.min(da, Math.hypot(b.x - p.x, b.y - p.y));
        const glow = near < REACH ? 1 - near / REACH : 0;
        const alpha = (1 - d / LINK) * (0.06 + glow * 0.6);
        if (alpha < 0.02) continue;
        ctx.strokeStyle = `rgba(143, 179, 255, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      // Line to the cursor itself
      if (da < REACH) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - da / REACH) * 0.35})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }

    for (const n of nodes) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      const lit = d < REACH ? 1 - d / REACH : 0;
      ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + lit * 0.65})`;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 1.4 + lit * 1.8 + n.seed * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  return (
    <>
    <div
      ref={rootRef}
      className={`relative h-[calc(100svh-4rem)] min-h-[560px] overflow-hidden bg-ink text-white ${
        leaving ? 'hub-curtain' : ''
      }`}
    >
      <canvas ref={canvasRef} aria-hidden className="absolute inset-0 size-full" />
      {/* On phones the text sits over the network; a dark fade keeps it readable */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-ink via-ink/80 to-transparent sm:hidden" />

      <div
        className={`pointer-events-none relative mx-auto flex h-full flex-col justify-end px-5 pb-16 transition-[opacity,transform] duration-300 ease-in sm:px-8 lg:px-12 sm:pb-20 ${
          leaving ? '-translate-y-6 opacity-0' : ''
        }`}
      >
        <h1 className="font-wide text-[clamp(4.5rem,17vw,13rem)] font-extrabold leading-[0.85] tracking-[-0.04em]">
          IBESS
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/70 sm:text-xl">{SITE.tagline}</p>
        <p className="mt-3 max-w-xl text-base leading-relaxed text-white/60">{SITE.mission}</p>
        <div className="pointer-events-auto mt-9 flex flex-wrap items-center gap-x-8 gap-y-5">
          <SignInAction className="inline-flex items-center gap-3 rounded-full bg-white px-6 py-3.5 font-semibold text-ink transition-colors hover:bg-white/85" />
          <ContactLink className="text-sm text-white/60 transition-colors hover:text-white" />
        </div>
      </div>
    </div>
    {/* Shown only if the hub takes a moment to load after the curtain is up */}
    {waiting && <div aria-hidden className="hub-progress fixed inset-x-0 top-16 z-40 h-0.5 origin-left bg-cobalt" />}
    <span role="status" className="sr-only">{leaving ? 'Opening the member hub' : ''}</span>
    </>
  );
}

/**
 * One frame of the hub entrance: every member accelerates upward and drifts
 * toward the centre line, drawn as a short streak, brighter as it speeds up.
 */
function drawEntrance(ctx: CanvasRenderingContext2D, nodes: Node[], width: number, elapsed: number) {
  const t = Math.min(elapsed / (CURTAIN_DELAY + CURTAIN_LENGTH), 1);
  ctx.lineCap = 'round';
  for (const n of nodes) {
    n.vy -= 0.18 + n.seed * 0.22 + t * 0.6;
    n.vx += (width / 2 - n.x) * 0.0016;
    n.vx *= 0.94;
    n.x += n.vx;
    n.y += n.vy;

    const speed = Math.hypot(n.vx, n.vy);
    const alpha = Math.min(1, 0.45 + speed * 0.05);
    ctx.strokeStyle = `rgba(200, 215, 255, ${alpha})`;
    ctx.lineWidth = 1.2 + n.seed * 1.2;
    ctx.beginPath();
    ctx.moveTo(n.x, n.y);
    ctx.lineTo(n.x - n.vx * 3, n.y - n.vy * 3);
    ctx.stroke();
  }
}
