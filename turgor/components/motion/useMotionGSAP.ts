'use client';
import type { RefObject } from 'react';
import { gsap, useGSAP } from '@/lib/gsap';

type Setup = (reduced: boolean, ctx: gsap.Context) => void | (() => void);
type Options = {
  /** Run the setup in an idle slot instead of during hydration. Use for sections below the fold. */
  defer?: boolean;
};

/** Calls fn once the browser is idle (or after `timeout` ms). Returns a cancel function. */
export function whenIdle(fn: () => void, timeout = 1200) {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 1);
  return () => window.clearTimeout(id);
}

/**
 * useGSAP + gsap.matchMedia on prefers-reduced-motion. The setup runs once for the current
 * mode and is reverted and re-run when the user flips the setting, without a reload
 * (ANIMATION_STYLE.md section 9). Return a cleanup to restore anything GSAP can't revert
 * (text written by counters, for example).
 */
export function useMotionGSAP(setup: Setup, scope: RefObject<HTMLElement | null>, dependencies: unknown[] = [], { defer = false }: Options = {}) {
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      const run = () => {
        mm.add(
          { reduce: '(prefers-reduced-motion: reduce)', motion: '(prefers-reduced-motion: no-preference)' },
          (ctx) => setup(!!ctx.conditions?.reduce, ctx),
          scope.current ?? undefined,
        );
      };
      const cancel = defer ? whenIdle(run) : (run(), () => {});
      return () => { cancel(); mm.revert(); };
    },
    { scope, dependencies },
  );
}

/** Counts an element's text from 0 to `to` (sap), formatted en-IN, tabular digits in CSS. */
export function countUp(el: Element, to: number, vars: gsap.TweenVars = {}) {
  const o = { v: 0 };
  const write = () => { el.textContent = Math.round(o.v).toLocaleString('en-IN'); };
  write();
  return gsap.to(o, { v: to, duration: 1.2, ease: 'sap', ...vars, onUpdate: write });
}
