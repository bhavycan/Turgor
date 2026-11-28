'use client';
import { ReactLenis, useLenis } from 'lenis/react';
import { useEffect } from 'react';
import { gsap, ScrollTrigger } from '@/lib/gsap';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

/**
 * Lenis owns the scroll position; GSAP's ticker drives it so ScrollTrigger and Lenis
 * share one clock (ANIMATION_STYLE.md section 3.1).
 *
 * Reduced motion: no Lenis at all (native scroll). The provider stays mounted so the page
 * tree never remounts; toggling the media query rebuilds or destroys the instance live.
 */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const reduced = usePrefersReducedMotion();
  const lenis = useLenis(ScrollTrigger.update); // ScrollTrigger reads Lenis's position

  useEffect(() => {
    if (!lenis) return;
    if (reduced) {
      lenis.destroy();
      ScrollTrigger.refresh();
      return;
    }
    const update = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(update);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(update);
      gsap.ticker.lagSmoothing(500, 33);
    };
  }, [lenis, reduced]);

  // `smoothWheel` is part of the options key, so flipping `reduced` makes ReactLenis
  // create a fresh instance (which the effect above then keeps or destroys).
  return (
    <ReactLenis root options={{ autoRaf: false, lerp: 0.1, smoothWheel: !reduced }}>
      {children}
    </ReactLenis>
  );
}

/** The live Lenis instance, or null when reduced motion has turned smoothing off. */
export function useSmoothScroller() {
  const lenis = useLenis();
  const reduced = usePrefersReducedMotion();
  return reduced ? null : lenis ?? null;
}
