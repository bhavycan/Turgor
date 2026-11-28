'use client';
import { useRef } from 'react';
import { gsap } from '@/lib/gsap';
import { useMotionGSAP } from '@/components/motion/useMotionGSAP';

export function EarlyChart() {
  const ref = useRef<HTMLElement>(null);

  // 5.2: scrubbed, tells its story at the reader's scroll speed and rewinds on the way up.
  useMotionGSAP((reduced) => {
    if (reduced) return; // markup is the final drawn state
    const tl = gsap.timeline({
      scrollTrigger: { trigger: '.early-chart', start: 'top 78%', end: 'bottom 52%', scrub: 0.8 },
      defaults: { ease: 'none' },
    });
    // the dry line is dashed, so it wipes in with scaleX (DrawSVG would replace its dash pattern)
    tl.from('.dry-line', { scaleX: 0, transformOrigin: '0% 50%', duration: 0.6 }, 0)
      .from('.line-moist', { drawSVG: '0%', duration: 1.6 }, 0.2)
      .from('.dry-label', { autoAlpha: 0, duration: 0.2 }, 0.3)
      .from('.line-droop', { drawSVG: '0%', duration: 1.6 }, 0.45)
      .from('.mark-alert', { scale: 0, autoAlpha: 0, transformOrigin: '50% 100%', ease: 'back.out(2)', duration: 0.25 }, 0.95)
      .from('.mark-notice', { scale: 0, autoAlpha: 0, transformOrigin: '50% 100%', ease: 'back.out(2)', duration: 0.25 }, 1.55)
      .from('.gap-band', { scaleX: 0, transformOrigin: '0% 50%', duration: 0.45, ease: 'sap' }, 1.7)
      .from('.gap-label', { y: 12, autoAlpha: 0, duration: 0.3 }, 1.9);
  }, ref, [], { defer: true });

  return (
    <section className="paper" id="early" ref={ref}>
      <div className="wrap">
        <div className="split-head">
          <h2 className="h2 reveal-words">Your plant shows thirst late. The soil shows it early.</h2>
          <p className="paper-lede">Leaves droop only after turgor has already dropped. Soil moisture starts falling days before that. Turgor watches the fall and warns you while the plant still looks fine.</p>
        </div>
        <figure className="early-chart">
          <svg viewBox="0 0 1000 400" role="img" aria-labelledby="earlyTitle">
            <title id="earlyTitle">Over five days soil moisture falls steadily from 55 to 15 percent. Visible leaf droop stays flat until day four and a half. Turgor alerts at day two and a half, when moisture crosses the 30 percent dry line, about two days before you would notice the leaves.</title>
            <g stroke="#C9D6CC" strokeWidth="1">
              <line x1="60" y1="80" x2="980" y2="80" /><line x1="60" y1="140" x2="980" y2="140" /><line x1="60" y1="200" x2="980" y2="200" /><line x1="60" y1="260" x2="980" y2="260" /><line x1="60" y1="340" x2="980" y2="340" />
            </g>
            <rect className="gap-band" x="405" y="80" width="460" height="260" fill="#FF6B8E" opacity="0.13" />
            <line className="dry-line" x1="60" y1="200" x2="980" y2="200" stroke="#C2185B" strokeWidth="2" strokeDasharray="6 8" />
            <text className="dry-label" x="64" y="222" fill="#C2185B" fontSize="18">Dry line, 30%</text>
            <path className="line-moist" d="M60 92 C 180 110, 300 160, 405 200 S 680 270, 980 312" fill="none" stroke="#0B7285" strokeWidth="5" strokeLinecap="round" />
            <path className="line-droop" d="M60 330 L 640 328 C 740 326, 800 300, 865 250 S 940 150, 980 118" fill="none" stroke="#8A6A32" strokeWidth="4" strokeLinecap="round" />
            <g className="mark mark-alert">
              <line x1="405" y1="48" x2="405" y2="186" stroke="#C2185B" strokeWidth="1.5" />
              <circle cx="405" cy="200" r="11" fill="#E8EFE6" stroke="#C2185B" strokeWidth="4" />
              <text x="417" y="44" fill="#0F2620" fontSize="20" fontWeight="600">Turgor alerts</text>
            </g>
            <g className="mark mark-notice">
              <line x1="865" y1="48" x2="865" y2="236" stroke="#8A6A32" strokeWidth="1.5" />
              <circle cx="865" cy="250" r="11" fill="#E8EFE6" stroke="#8A6A32" strokeWidth="4" />
              <text x="853" y="44" textAnchor="end" fill="#0F2620" fontSize="20" fontWeight="600">You&apos;d notice</text>
            </g>
            <text className="gap-label" x="635" y="300" textAnchor="middle" fill="#C2185B" fontSize="20" fontWeight="700">About 2 days earlier</text>
            <g fill="#2C5446" fontSize="16">
              <text x="60" y="372">Day 1</text><text x="290" y="372" textAnchor="middle">Day 2</text><text x="520" y="372" textAnchor="middle">Day 3</text><text x="750" y="372" textAnchor="middle">Day 4</text><text x="980" y="372" textAnchor="end">Day 5</text>
            </g>
          </svg>
          <figcaption className="legend">
            <span><i style={{ background: '#0B7285' }} />Soil moisture</span>
            <span><i style={{ background: '#8A6A32' }} />Leaf droop you can see</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
