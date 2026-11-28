'use client';
import { useRef } from 'react';
import { gsap } from '@/lib/gsap';
import { DUR } from '@/lib/motion-tokens';
import { countUp, useMotionGSAP } from '@/components/motion/useMotionGSAP';

const RING_C = 2 * Math.PI * 50; // r = 50
const SCORE = 82;

export function Outputs() {
  const ref = useRef<HTMLElement>(null);

  useMotionGSAP((reduced) => {
    if (reduced) return; // markup holds the final drawn state
    const num = ref.current!.querySelector('.ring-num')!;

    // Health ring: arc draws 0 → 82% while the number counts 0 → 82 (1.6 s sap).
    const ring = gsap.timeline({ scrollTrigger: { trigger: '.score-panel', start: 'top 78%', once: true } });
    ring.fromTo('.ring-arc', { drawSVG: '0%' }, { drawSVG: `${SCORE}%`, duration: 1.6, ease: 'sap' })
      .add(countUp(num, SCORE, { duration: 1.6 }), 0);

    // Forecast: past line draws → now dot pops → projection wiped in through a clip → target pops.
    const fc = gsap.timeline({ scrollTrigger: { trigger: '.forecast', start: 'top 80%', once: true }, defaults: { ease: 'sap' } });
    fc.from('.fc-past', { drawSVG: '0%', duration: 1.3 })
      .from('.fc-now', { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.2)' }, '-=0.2')
      .fromTo('.proj-clip', { attr: { width: 0 } }, { attr: { width: 170 }, duration: 1.2, ease: 'turgor' })
      .from('.fc-target', { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.2)' }, '-=0.15')
      .fromTo('.fc-ping', { visibility: 'hidden' }, { visibility: 'visible', duration: 0.01 }, '<'); // CSS owns its opacity pulse

    // Alerts: pills slide in from −24 px, stagger 0.12.
    gsap.from('.alerts li', { x: -24, autoAlpha: 0, duration: DUR.reveal, ease: 'sap', stagger: 0.12, scrollTrigger: { trigger: '.alerts', start: 'top 85%', once: true } });

    return () => { num.textContent = String(SCORE); };
  }, ref, [], { defer: true });

  return (
    <section className="outputs" ref={ref}>
      <div className="wrap">
        <h2 className="h2 reveal-words narrow">Readings in. One clear answer out.</h2>
        <div className="out-row">
          <article className="panel score-panel">
            <svg className="ring" viewBox="0 0 120 120" role="img" aria-label={`Health score ${SCORE} of 100`}>
              <circle cx="60" cy="60" r="50" fill="none" stroke="#2C5446" strokeWidth="10" />
              <circle className="ring-arc" cx="60" cy="60" r="50" fill="none" stroke="#7FE0B0" strokeWidth="10" strokeLinecap="round" transform="rotate(-90 60 60)"
                strokeDasharray={`${((RING_C * SCORE) / 100).toFixed(2)} ${RING_C.toFixed(2)}`} />
              <text x="60" y="71" textAnchor="middle" className="ring-num">{SCORE}</text>
            </svg>
            <h3 className="h3">Health score</h3>
            <p className="muted">Every reading is checked against your plant&apos;s own species range. The score drops for the one thing that&apos;s off, and names it.</p>
          </article>
          <article className="panel forecast-panel">
            <div className="forecast-copy">
              <h3 className="h3">Next watering in about 2 days</h3>
              <p className="muted">Turgor learns how fast this pot dries in this spot, then projects the curve forward to the moment it crosses your plant&apos;s dry line.</p>
            </div>
            <svg className="forecast" viewBox="0 0 420 180" role="img" aria-label="Soil moisture falling from 52 percent toward the 30 percent dry line, crossing it on Thursday evening">
              <defs><clipPath id="projClip"><rect className="proj-clip" x="252" y="0" width="170" height="180" /></clipPath></defs>
              <line x1="0" y1="128" x2="420" y2="128" stroke="#FF6B8E" strokeWidth="1.5" strokeDasharray="4 6" />
              <text x="0" y="148" fill="#FF6B8E" fontSize="13">Dry line, 30%</text>
              <path className="fc-past" d="M0 30 L18 22 C 60 30, 120 52, 170 66 C 200 74, 230 82, 252 88" fill="none" stroke="#6FD3E0" strokeWidth="3" strokeLinecap="round" />
              <path clipPath="url(#projClip)" d="M252 88 C 290 99, 330 114, 372 128" fill="none" stroke="#6FD3E0" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" />
              <circle className="fc-now" cx="252" cy="88" r="6" fill="#6FD3E0" />
              <circle className="fc-target" cx="372" cy="128" r="7" fill="none" stroke="#FF6B8E" strokeWidth="2.5" />
              <circle className="fc-ping" cx="372" cy="128" r="7" fill="none" stroke="#FF6B8E" strokeWidth="1.5" />
              <text x="252" y="164" textAnchor="middle" fill="#A9C2B5" fontSize="13">Now</text>
              <text x="372" y="164" textAnchor="middle" fill="#E8EFE6" fontSize="13">Thu evening</text>
            </svg>
          </article>
        </div>
        <div className="panel alerts-panel">
          <h3 className="h3 small">Alerts that say what to do</h3>
          <ul className="alerts">
            <li><b style={{ color: '#6FD3E0' }}>Tulsi</b> is at 31%. Water it this evening.</li>
            <li><b style={{ color: '#F2C14E' }}>Money plant</b> got 2 hours of good light today. Move it closer to the window.</li>
            <li><b style={{ color: '#B9A6FF' }}>Aloe</b> soil has been wet for 3 days. Skip the next watering.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
