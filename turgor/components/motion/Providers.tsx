'use client';
import { MotionConfig } from 'motion/react';
import { useEffect } from 'react';
import { SmoothScroll } from './SmoothScroll';

export function Providers({ children }: { children: React.ReactNode }) {
  // Pause CSS loops on hidden tabs (ANIMATION_STYLE.md section 9).
  useEffect(() => {
    const sync = () => document.body.classList.toggle('paused', document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <SmoothScroll>{children}</SmoothScroll>
    </MotionConfig>
  );
}
