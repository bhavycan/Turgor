'use client';
// Reading chip (ANIMATION_STYLE.md section 8): on a new value the number counts (0.6 s sap) and a
// cyan ring pulses once. Offline: fades to 60% and the dot stops. No shaking.
import { useEffect, useRef } from 'react';
import { gsap } from '@/lib/gsap';

export function ReadingChip({ label, value, unit, color, decimals = 0, offline = false, live = false }: {
  label: string; value: number | null; unit: string; color: string; decimals?: number; offline?: boolean; live?: boolean;
}) {
  const num = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(value);
  const fmt = (v: number) => v.toLocaleString('en-IN', { maximumFractionDigits: decimals, minimumFractionDigits: decimals });

  useEffect(() => {
    const el = num.current;
    if (!el) return;
    const from = shown.current;
    shown.current = value;
    if (value == null) { el.textContent = '–'; return; }
    if (from == null || from === value || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(value); return; }
    const o = { v: from };
    const t = gsap.to(o, { v: value, duration: 0.6, ease: 'sap', onUpdate: () => { el.textContent = fmt(o.v); } });
    gsap.fromTo(ring.current, { opacity: 0.9, scale: 1 }, { opacity: 0, scale: 1.12, duration: 0.9, ease: 'sap' });
    return () => { t.kill(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className={`reading-chip${offline ? ' offline' : ''}${live && !offline ? ' live' : ''}`} style={{ ['--c' as string]: color }}>
      <span className="label"><i />{label}</span>
      <span className="value"><span ref={num}>{value == null ? '–' : fmt(value)}</span><small>{unit}</small></span>
      <span className="pulse" ref={ring} aria-hidden="true" />
    </div>
  );
}
