'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { whenIdle } from '@/components/motion/useMotionGSAP';
import { anySceneActive, useTurgor } from '@/lib/turgor';
import { usePrefersReducedMotion } from '@/components/motion/usePrefersReducedMotion';

// three.js stays out of the first-load bundle; the page works before (and without) it.
const Plant3D = dynamic(() => import('@/components/three/Plant3D'), { ssr: false });

/** Fixed WebGL layer behind the content. Renders only while the hero or the finale is on screen. */
export function PlantStage() {
  const on = useTurgor(anySceneActive);
  const reduced = usePrefersReducedMotion();
  // Fetch and start three.js only after the page has loaded and gone idle.
  const [go, setGo] = useState(false);
  useEffect(() => {
    let cancel = () => {};
    const start = () => { cancel = whenIdle(() => setGo(true), 1500); };
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
    return () => { window.removeEventListener('load', start); cancel(); };
  }, []);
  return (
    <div className="plant-stage" data-on={on} aria-hidden="true">
      <div className="plant-intro" data-intro>
        {go && <Plant3D interactive active={on} reduced={reduced} layout="side" />}
      </div>
    </div>
  );
}
