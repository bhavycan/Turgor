'use client';
import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { useTurgor } from '@/lib/turgor';

const Plant3D = dynamic(() => import('@/components/three/Plant3D'), { ssr: false });

declare global {
  interface Window { __still?: (droop: number) => Promise<string> }
}

const frames = (n: number) => new Promise<void>((r) => {
  const step = () => (n-- <= 0 ? r() : requestAnimationFrame(step));
  requestAnimationFrame(step);
});

export function StillsRig() {
  useEffect(() => {
    window.__still = async (droop: number) => {
      useTurgor.getState().setTurgor(droop, Math.min(0.95, Math.max(0.1, 1 - droop)));
      await frames(4);
      const c = document.querySelector<HTMLCanvasElement>('canvas[data-plant="webgl"][data-ready]')!;
      return c.toDataURL('image/webp', 0.86);
    };
  }, []);
  return (
    <div style={{ width: 800, height: 800, position: 'relative' }}>
      <Plant3D layout="center" reduced active={false} preserveDrawingBuffer />
    </div>
  );
}
