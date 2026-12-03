'use client';
import { useEffect, useRef, type RefObject } from 'react';

export type PointerState = {
  /** Smoothed position in px, relative to the tracked element */
  x: number;
  y: number;
  /** Same position as 0..1 of the element's width and height */
  px: number;
  py: number;
  width: number;
  height: number;
  /** No pointer movement recently, so the position drifts on its own */
  idle: boolean;
  reducedMotion: boolean;
};

type Options = {
  /** 0..1, how quickly the smoothed position catches up with the pointer */
  ease?: number;
  /** ms without movement before the idle drift starts */
  idleAfter?: number;
};

/**
 * Runs `onFrame` every animation frame with a smoothed pointer position.
 * When nobody is moving a pointer (touch screens, or a still mouse), the
 * position drifts on a slow loop so the effect still reads. With
 * prefers-reduced-motion, there is no drift and no easing: the effect only
 * follows the pointer directly.
 */
export function useCursorLoop<T extends HTMLElement>(
  ref: RefObject<T | null>,
  onFrame: (pointer: PointerState, now: number) => void,
  { ease = 0.12, idleAfter = 2500 }: Options = {}
) {
  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rect = el.getBoundingClientRect();
    const state: PointerState = {
      x: rect.width / 2,
      y: rect.height / 2,
      px: 0.5,
      py: 0.5,
      width: rect.width,
      height: rect.height,
      idle: true,
      reducedMotion,
    };
    let targetX = state.x;
    let targetY = state.y;
    let lastMove = -Infinity;

    const onMove = (event: PointerEvent) => {
      const r = el.getBoundingClientRect();
      targetX = event.clientX - r.left;
      targetY = event.clientY - r.top;
      lastMove = performance.now();
      if (reducedMotion) step(performance.now());
    };
    const onResize = () => {
      const r = el.getBoundingClientRect();
      state.width = r.width;
      state.height = r.height;
      if (reducedMotion) step(performance.now());
    };

    const step = (now: number) => {
      state.idle = now - lastMove > idleAfter;
      if (state.idle && !reducedMotion) {
        const t = now / 1000;
        targetX = state.width * (0.5 + 0.32 * Math.sin(t * 0.37));
        targetY = state.height * (0.5 + 0.26 * Math.sin(t * 0.53 + 1.2));
      }
      const k = reducedMotion ? 1 : state.idle ? ease * 0.35 : ease;
      state.x += (targetX - state.x) * k;
      state.y += (targetY - state.y) * k;
      state.px = state.width ? state.x / state.width : 0.5;
      state.py = state.height ? state.y / state.height : 0.5;
      frameRef.current(state, now);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    window.addEventListener('resize', onResize);

    let raf = 0;
    if (reducedMotion) {
      step(performance.now());
    } else {
      const loop = (now: number) => {
        step(now);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      window.removeEventListener('resize', onResize);
    };
  }, [ref, ease, idleAfter]);
}

/** Size a canvas to its element at device pixel ratio. Returns a 2D context in CSS pixels. */
export function fitCanvas(canvas: HTMLCanvasElement) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { width, height } = canvas.getBoundingClientRect();
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}
