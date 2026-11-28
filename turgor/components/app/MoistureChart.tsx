'use client';
// Moisture chart (ANIMATION_STYLE.md section 6):
// 1. draws in once, left to right; axes and gridlines never animate
// 2. range changes morph the same lines (0.9 s turgor, stagger 0.04); every series has the same point count
// 3. a live reading extends the line (0.6 s sap), the head dot moves with it and pulses once
// 4. the threshold (dry line) is drawn before the data
// 6. hover: crosshair follows the pointer with no easing; the tooltip eases 0.18 s
// 8. loading: axes and threshold show at once with a calm label, no shimmer
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { gsap } from '@/lib/gsap';
import { SPRING, STAGGER } from '@/lib/motion-tokens';
import { RANGES, type RangeId } from '@/lib/plant-status';

export type ChartLine = { id: string; name: string; color: string; values: (number | null)[] };

const W = 900, H = 300, TOP = 10, BOTTOM = 290;
const y = (v: number) => BOTTOM - (Math.max(0, Math.min(100, v)) / 100) * (BOTTOM - TOP);
const x = (i: number, n: number) => (n <= 1 ? 0 : (i * W) / (n - 1));
/**
 * Same number of points for every series (so ranges can morph), but no invented history: buckets
 * before the first reading collapse onto the first real point, so the line starts where data starts.
 */
function points(values: (number | null)[]) {
  const firstIdx = Math.max(0, values.findIndex((v) => v != null));
  const first = values[firstIdx] ?? 0;
  let last = first;
  return values.map((v, i) => {
    if (v != null) last = v;
    const xi = i < firstIdx ? firstIdx : i;
    return `${x(xi, values.length).toFixed(1)},${y(last).toFixed(1)}`;
  }).join(' ');
}
const lastVal = (vals: (number | null)[]) => [...vals].reverse().find((v) => v != null) ?? null;
const reduced = () => typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function MoistureChart({ lines, range, onRange, ranges = ['24h', '7d', '30d'], dryLine, loading = false, since, until, label }: {
  lines: ChartLine[];
  range: RangeId;
  onRange?: (r: RangeId) => void;
  ranges?: RangeId[];
  dryLine?: { value: number; label: string } | null;
  loading?: boolean;
  since: number;
  until: number;
  label: string;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const anim = useRef<{ drawn: boolean; range: RangeId | null; key: string; intro: gsap.core.Timeline | null }>({ drawn: false, range: null, key: '', intro: null });
  const [hover, setHover] = useState<{ i: number; px: number; w: number } | null>(null);
  const visible = lines.filter((l) => l.values.some((v) => v != null));
  const n = visible[0]?.values.length ?? RANGES[range].buckets;
  const key = visible.map((l) => l.id + ':' + l.values.join(',')).join('|');
  const headY = visible[0] ? y(lastVal(visible[0].values) ?? 0) : 0;

  // GSAP alone owns the line geometry (points, head cy): React renders the elements, never their coordinates.
  useLayoutEffect(() => {
    const root = svg.current!;
    const a = anim.current;
    const polys = [...root.querySelectorAll<SVGPolylineElement>('[data-series]')];
    const head = root.querySelector('.head'), ring = root.querySelector('.head-ring');
    const fresh = polys.filter((p) => !p.hasAttribute('points'));
    for (const p of fresh) p.setAttribute('points', p.dataset.target!);
    if (head && !head.hasAttribute('cy')) { head.setAttribute('cy', String(headY)); ring?.setAttribute('cy', String(headY)); }

    if (!a.drawn) {
      // 1. draw in once, when the chart first enters the viewport
      if (polys.length) {
        a.drawn = true;
        if (!reduced()) {
          a.intro = gsap.timeline({ scrollTrigger: { trigger: root, start: 'top 85%', once: true } })
            .from(polys, { drawSVG: '0%', duration: 1.6, ease: 'sap', stagger: STAGGER.series })
            .from(head, { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2)' }, '-=0.5')
            .add(() => { gsap.set(polys, { clearProps: 'strokeDasharray,strokeDashoffset' }); });
        }
      }
    } else if (a.key !== key) {
      // 2 + 3. a range change morphs slowly; a live reading extends quickly and pulses the head
      const live = a.range === range;
      const d = reduced() ? 0 : live ? 0.6 : 0.9;
      const ease = live ? 'sap' : 'turgor';
      polys.filter((p) => !fresh.includes(p)).forEach((p, i) => {
        gsap.to(p, { attr: { points: p.dataset.target! }, duration: d, ease, delay: live || !d ? 0 : i * 0.04, overwrite: 'auto' });
      });
      if (head) gsap.to([head, ring], { attr: { cy: headY }, duration: d, ease, overwrite: 'auto' });
      if (live && d && ring) gsap.fromTo(ring, { attr: { r: 6 }, opacity: 0.9 }, { attr: { r: 20 }, opacity: 0, duration: 0.9, ease: 'sap' });
    }
    a.key = key;
    a.range = range;
  }, [key, range, headY]);

  // Unmount (or React StrictMode's test unmount, or Next hiding the page): an unfinished draw-in is
  // reverted so the next mount can play it; a finished one never replays.
  useEffect(() => () => {
    const a = anim.current;
    if (a.intro && a.intro.progress() < 1) {
      a.intro.scrollTrigger?.kill();
      a.intro.revert();
      a.intro = null;
      a.drawn = false;
    }
  }, []);

  const onMove = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    setHover({ i: Math.max(0, Math.min(n - 1, Math.round(fx * (n - 1)))), px: e.clientX - r.left, w: r.width });
  };
  const atIndex = (i: number) => new Date(since + ((until - since) * (i + 0.5)) / n);
  const fmt = new Intl.DateTimeFormat('en-IN', range === '24h'
    ? { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }
    : { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', hour12: true });

  return (
    <div>
      {onRange && (
        <div className="seg" role="group" aria-label="Time range" style={{ marginBottom: 16 }}>
          {ranges.map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => onRange(r)}>
              {range === r && <motion.span layoutId={`range-pill-${label}`} className="seg-pill" transition={SPRING} />}
              <span className="seg-label">{RANGES[r].label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="chart-wrap">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          <g stroke="#1D4034" strokeWidth="1">
            {[20, 40, 60, 80].map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} />)}
          </g>
          <g fill="#8FAA9C" fontSize="12">
            {[20, 40, 60, 80].map((v) => <text key={v} x="4" y={y(v) - 6}>{v}%</text>)}
          </g>
          {dryLine && (
            <g>
              <line x1="0" x2={W} y1={y(dryLine.value)} y2={y(dryLine.value)} stroke="#FF6B8E" strokeWidth="1.4" strokeDasharray="4 7" />
              <text x={W - 4} y={y(dryLine.value) - 8} textAnchor="end" fill="#FF6B8E" fontSize="13" paintOrder="stroke" stroke="#163329" strokeWidth="6" strokeLinejoin="round">{dryLine.label}</text>
            </g>
          )}
          {visible.map((l, i) => {
            const p = points(l.values);
            return <polyline key={l.id} data-series={i} data-target={p} fill="none" stroke={l.color} strokeWidth={i === 0 ? 3.5 : 2.5} strokeLinejoin="round" strokeLinecap="round" />;
          })}
          {visible[0] && (
            <g>
              <circle className="head-ring" cx={W} r="6" fill="none" stroke={visible[0].color} strokeWidth="2" opacity="0" />
              <circle className="head" cx={W} r="6" fill={visible[0].color} />
            </g>
          )}
          {hover && visible.length > 0 && <line x1={x(hover.i, n)} x2={x(hover.i, n)} y1={TOP} y2={BOTTOM} stroke="#4E7565" strokeWidth="1" />}
        </svg>
        {(loading || visible.length === 0) && <div className="chart-loading">{loading ? 'Loading readings' : 'No readings yet'}</div>}
        {hover && visible.length > 0 && (
          <div className="chart-tip" style={{ transform: `translateX(${Math.min(hover.px + 14, hover.w - 170)}px)` }}>
            <div className="app-small">{fmt.format(atIndex(hover.i))}</div>
            {visible.map((l) => <div key={l.id}><span style={{ color: l.color }}>{l.name}</span> <b>{l.values[hover.i] == null ? '–' : `${Math.round(l.values[hover.i]!)}%`}</b></div>)}
          </div>
        )}
      </div>
      <div className="chart-legend">
        {visible.map((l) => <span key={l.id}><i style={{ background: l.color }} />{l.name}<b>{lastVal(l.values) == null ? '–' : `${Math.round(lastVal(l.values)!)}%`}</b></span>)}
      </div>
    </div>
  );
}
