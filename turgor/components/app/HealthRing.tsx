'use client';
// Health ring: the arc sweeps from 12 o'clock while the number counts up (1.6 s sap), once.
import { useRef } from 'react';
import { gsap, useGSAP } from '@/lib/gsap';

const C = 2 * Math.PI * 50;

export function HealthRing({ score }: { score: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const color = score >= 80 ? '#7FE0B0' : score >= 60 ? '#F2C14E' : '#FF6B8E';
  useGSAP(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const num = ref.current!.querySelector('.ring-num')!;
    const o = { v: 0 };
    gsap.fromTo(ref.current!.querySelector('.ring-arc'), { drawSVG: '0%' }, { drawSVG: `${score}%`, duration: 1.6, ease: 'sap' });
    gsap.to(o, { v: score, duration: 1.6, ease: 'sap', onUpdate: () => { num.textContent = String(Math.round(o.v)); } });
  }, { scope: ref, dependencies: [score] });
  return (
    <svg ref={ref} className="ring" viewBox="0 0 120 120" role="img" aria-label={`Health score ${score} of 100`}>
      <circle cx="60" cy="60" r="50" fill="none" stroke="#2C5446" strokeWidth="10" />
      <circle className="ring-arc" cx="60" cy="60" r="50" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" transform="rotate(-90 60 60)"
        strokeDasharray={`${((C * score) / 100).toFixed(2)} ${C.toFixed(2)}`} />
      <text x="60" y="71" textAnchor="middle" className="ring-num">{score}</text>
    </svg>
  );
}
