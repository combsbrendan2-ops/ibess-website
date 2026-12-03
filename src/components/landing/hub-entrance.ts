'use client';
import type { MouseEvent } from 'react';

/**
 * Lets any "open the hub" link on the landing page hand off to the landing
 * animation instead of navigating straight away. The landing hero registers
 * a handler while it's on screen; elsewhere links behave normally.
 */
let handler: (() => void) | null = null;

export function registerHubEntrance(fn: () => void) {
  handler = fn;
  return () => {
    if (handler === fn) handler = null;
  };
}

/** onClick for links to /hub. Plain left clicks play the entrance; modified clicks open normally. */
export function playHubEntrance(event: MouseEvent) {
  if (!handler || event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  handler();
}
