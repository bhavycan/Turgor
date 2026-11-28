'use client';
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { gsap } from '@/lib/gsap';
import { SPRING, STAGGER } from '@/lib/motion-tokens';
import { useMotionGSAP } from '@/components/motion/useMotionGSAP';
import { usePrefersReducedMotion } from '@/components/motion/usePrefersReducedMotion';

type Range = '24h' | '7d' | '30d';
const RANGES: { id: Range; label: string }[] = [
  { id: '24h', label: '24 hours' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
];
const PLANTS = [
  { name: 'Tulsi', color: '#6FD3E0', width: 3.5 },
  { name: 'Money plant', color: '#F2C14E', width: 2.5 },
  { name: 'Aloe vera', color: '#B9A6FF', width: 2.5 },
  { name: 'Snake plant', color: '#D9A47A', width: 2.5 },
];
// Every series has the same number of points (13) so GSAP can morph between ranges.
const SERIES: Record<Range, number[][]> = {
  '24h': [[46, 44, 43, 41, 40, 38, 37, 36, 35, 34, 33, 32, 31], [55, 54, 54, 53, 52, 52, 51, 50, 50, 49, 49, 48, 48], [66, 66, 65, 65, 65, 64, 64, 64, 63, 63, 63, 63, 63], [25, 25, 24, 24, 24, 23, 23, 23, 23, 22, 22, 22, 22]],
  '7d': [[52, 49, 45, 41, 38, 64, 60, 55, 50, 45, 40, 35, 31], [60, 58, 56, 54, 52, 51, 50, 49, 49, 48, 48, 48, 48], [48, 46, 72, 70, 69, 68, 67, 66, 65, 64, 64, 63, 63], [30, 29, 28, 28, 27, 26, 26, 25, 24, 24, 23, 22, 22]],
  '30d': [[50, 38, 62, 48, 36, 60, 44, 33, 58, 46, 35, 52, 31], [62, 55, 50, 63, 56, 51, 60, 54, 50, 58, 52, 49, 48], [55, 50, 46, 42, 70, 66, 62, 58, 55, 52, 72, 66, 63], [40, 36, 33, 30, 28, 48, 44, 40, 36, 32, 28, 25, 22]],
};
const W = 900, H = 300;
const pts = (arr: number[]) => arr.map((v, i) => `${((i * W) / (arr.length - 1)).toFixed(1)},${(H - v * 3).toFixed(1)}`).join(' ');
const last = (arr: number[]) => arr[arr.length - 1];

export function DashPreview() {
  const ref = useRef<HTMLElement>(null);
  const [range, setRange] = useState<Range>('24h');
  const shown = useRef<Range>('24h');
  const reduced = usePrefersReducedMotion();

  // 5.6: on enter, lines draw left to right, then tulsi's head dot pops; dasharray is cleared after.
  useMotionGSAP((isReduced) => {
    if (isReduced) return;
    const lines = gsap.utils.toArray<SVGPolylineElement>('.dl');
    const tl = gsap.timeline({ scrollTrigger: { trigger: '.dash-chart', start: 'top 78%', once: true } });
    tl.from(lines, { drawSVG: '0%', duration: 1.6, ease: 'sap', stagger: STAGGER.series })
      .from('.dl-head', { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.4)' }, '-=0.5')
      .add(() => { gsap.set(lines, { clearProps: 'strokeDasharray,strokeDashoffset' }); });
  }, ref, [], { defer: true });

  // Range change morphs the existing lines (0.9 s turgor, stagger 0.04). Never a redraw.
  useEffect(() => {
    if (shown.current === range) return;
    shown.current = range;
    const root = ref.current!;
    const lines = root.querySelectorAll<SVGPolylineElement>('.dl');
    const head = root.querySelector('.dl-head');
    const d = reduced ? 0 : 0.9;
    lines.forEach((l, i) => {
      gsap.to(l, { attr: { points: pts(SERIES[range][i]) }, duration: d, ease: 'turgor', delay: reduced ? 0 : i * 0.04, overwrite: 'auto' });
    });
    gsap.to(head, { attr: { cy: H - last(SERIES[range][0]) * 3 }, duration: d, ease: 'turgor', overwrite: 'auto' });
  }, [range, reduced]);

  return (
    <section className="dash" id="dash" ref={ref}>
      <div className="wrap">
        <div className="dash-head">
          <h2 className="h2 reveal-words narrow">Every pot, one screen.</h2>
          <div className="seg" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button key={r.id} type="button" aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
                {range === r.id && <motion.span layoutId="range-pill" className="seg-pill" transition={SPRING} />}
                <span className="seg-label">{r.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="panel dash-chart">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Soil moisture lines for tulsi, money plant, aloe vera and snake plant, with tulsi's dry line at 30 percent">
            <g stroke="#1D4034" strokeWidth="1">
              <line x1="0" y1="60" x2="900" y2="60" /><line x1="0" y1="120" x2="900" y2="120" /><line x1="0" y1="180" x2="900" y2="180" /><line x1="0" y1="240" x2="900" y2="240" />
            </g>
            <line x1="0" y1="210" x2="900" y2="210" stroke="#FF6B8E" strokeWidth="1.4" strokeDasharray="4 7" />
            <text x="896" y="200" textAnchor="end" fill="#FF6B8E" fontSize="13" paintOrder="stroke" stroke="#163329" strokeWidth="6" strokeLinejoin="round">Tulsi dry line</text>
            {PLANTS.map((p, i) => (
              <polyline key={p.name} className="dl" data-series={i} points={pts(SERIES['24h'][i])} fill="none" stroke={p.color} strokeWidth={p.width} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            <circle className="dl-head" cx={W} cy={H - last(SERIES['24h'][0]) * 3} r="6" fill="#6FD3E0" />
          </svg>
          <div className="legend dark-legend">
            {PLANTS.map((p, i) => (
              <span key={p.name}><i style={{ background: p.color }} />{p.name} <b className="reading">{last(SERIES[range][i])}%</b></span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
