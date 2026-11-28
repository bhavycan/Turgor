'use client';
// Species bands (ANIMATION_STYLE.md 5.5): each band grows from its left edge, then the dot travels
// to today's value. The reader sees "where it should be" before "where it is".
import { useRef } from 'react';
import { gsap, useGSAP } from '@/lib/gsap';
import type { PlantStatus } from '@/lib/plant-status';

type Row = { label: string; color: string; value: number | null; fmt: (v: number) => string; range: [number, number]; scale: [number, number] };

export function SpeciesBands({ status, live }: { status: PlantStatus; live: { moisture: number | null; lux: number | null; airTemp: number | null; rh: number | null } }) {
  const ref = useRef<HTMLDivElement>(null);
  const r = status.ranges;
  const rows: Row[] = [
    { label: 'Soil moisture', color: '#6FD3E0', value: live.moisture, fmt: (v) => `${Math.round(v)}%`, range: r.moisture, scale: [0, 100] },
    { label: 'Light', color: '#F2C14E', value: live.lux, fmt: (v) => `${Math.round(v).toLocaleString('en-IN')} lx`, range: r.lux, scale: [0, Math.max(r.lux[1] * 1.4, 1000)] },
    { label: 'Air temperature', color: '#F59E6B', value: live.airTemp, fmt: (v) => `${v.toFixed(1)} °C`, range: r.airTemp, scale: [0, 50] },
    { label: 'Air humidity', color: '#B9A6FF', value: live.rh, fmt: (v) => `${Math.round(v)}%`, range: r.humidity, scale: [0, 100] },
  ];
  const pct = (v: number, [a, b]: [number, number]) => Math.max(0, Math.min(100, ((v - a) / (b - a)) * 100));

  useGSAP(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tracks = gsap.utils.toArray<HTMLElement>('.track', ref.current);
    const tl = gsap.timeline({ scrollTrigger: { trigger: ref.current, start: 'top 85%', once: true } });
    tl.from(tracks.map((t) => t.querySelector('.band')), { scaleX: 0, duration: 0.9, ease: 'sap', stagger: 0.1 })
      .fromTo(tracks.map((t) => t.querySelector('.dot')).filter(Boolean),
        { x: (i: number, el: Element) => -(tracks[0].offsetWidth * Number((el as HTMLElement).dataset.pct)) / 100, scale: 0.4 },
        { x: 0, scale: 1, duration: 1.1, ease: 'back.out(1.4)', stagger: 0.1 }, 0.25);
  }, { scope: ref });

  return (
    <div className="bands" ref={ref}>
      {rows.map((row) => {
        const lo = pct(row.range[0], row.scale), hi = pct(row.range[1], row.scale);
        const dot = row.value == null ? null : pct(row.value, row.scale);
        return (
          <div key={row.label} style={{ ['--c' as string]: row.color }}>
            <div className="band-top"><span>{row.label}</span><span className="reading">{row.value == null ? '–' : row.fmt(row.value)}</span></div>
            <div className="track" aria-label={`${row.label}: ideal ${row.fmt(row.range[0])} to ${row.fmt(row.range[1])}`}>
              <i className="band" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
              {dot != null && <b className="dot" data-pct={dot} style={{ left: `${dot}%` }} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
