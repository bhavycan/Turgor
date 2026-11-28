'use client';
import { useRef } from 'react';
import { gsap, ScrollTrigger } from '@/lib/gsap';
import { useMotionGSAP } from '@/components/motion/useMotionGSAP';

const BANDS = [
  { label: 'Soil moisture', value: '31%', l: 30, w: 35, dot: 31, c: '#6FD3E0' },
  { label: 'Light', value: '3,200 lx', l: 22, w: 48, dot: 44, c: '#F2C14E' },
  { label: 'Air temperature', value: '27 °C', l: 38, w: 40, dot: 58, c: '#F59E6B' },
  { label: 'Air humidity', value: '58%', l: 40, w: 35, dot: 58, c: '#B9A6FF' },
];

export function AiSection() {
  const ref = useRef<HTMLElement>(null);

  useMotionGSAP((reduced) => {
    if (reduced) return; // markup is the final state: bands, dots, rings and answer all shown

    // Species bands: each band grows from its left edge, then the dot travels to today's value.
    const rows = gsap.utils.toArray<HTMLElement>('.band-row');
    const bands = gsap.timeline({ scrollTrigger: { trigger: '.bands', start: 'top 80%', once: true } });
    bands.from(rows.map((r) => r.querySelector('.band')), { scaleX: 0, duration: 0.9, ease: 'sap', stagger: 0.1 })
      .fromTo(rows.map((r) => r.querySelector('.dot')),
        { x: (i: number) => -(rows[i].querySelector<HTMLElement>('.track')!.offsetWidth * BANDS[i].dot) / 100, scale: 0.4 },
        { x: 0, scale: 1, duration: 1.1, ease: 'back.out(1.4)', stagger: 0.1 }, 0.25);

    // Leaf scan: one sweep, then spot rings pop one by one, then the verdict; then a slow idle sweep.
    const scanner = ref.current!.querySelector<HTMLElement>('.scanner')!;
    const travel = () => scanner.offsetHeight - 3;
    const scan = gsap.timeline({ paused: true });
    scan.fromTo('.scanline', { y: 0 }, { y: travel, duration: 1.4, ease: 'turgor' })
      .from('.spot-ring', { scale: 0, autoAlpha: 0, duration: 0.5, ease: 'back.out(2.4)', stagger: 0.18 }, 0.6)
      .from('.scan-result', { y: 10, autoAlpha: 0, duration: 0.6, ease: 'sap' }, '-=0.2')
      .to('.scanline', { y: 0, duration: 2.4, ease: 'turgor', repeat: -1, yoyo: true });
    ScrollTrigger.create({ trigger: scanner, start: 'top 80%', once: true, onEnter: () => { scan.play(); } });

    // Chat: question bubble → typing dots (1.1 s) → dots go → answer rises. Once.
    gsap.set(['.bubble.me', '.bubble.bot'], { autoAlpha: 0, y: 12 });
    gsap.set('.bubble.typing', { autoAlpha: 0, y: 12 });
    const chat = gsap.timeline({ scrollTrigger: { trigger: '.chat', start: 'top 75%', once: true } });
    chat.to('.bubble.me', { autoAlpha: 1, y: 0, duration: 0.5, ease: 'sap' })
      .to('.bubble.typing', { autoAlpha: 1, y: 0, duration: 0.4, ease: 'sap' }, '+=0.3')
      .to('.bubble.typing', { autoAlpha: 0, scale: 0.9, transformOrigin: '0% 100%', duration: 0.3, ease: 'turgor' }, '+=1.1')
      .to('.bubble.bot', { autoAlpha: 1, y: 0, duration: 0.6, ease: 'sap' }, '-=0.1');
  }, ref, [], { defer: true });

  return (
    <section className="ai" id="ai" ref={ref}>
      <div className="wrap">
        <h2 className="h2 reveal-words narrow">The AI compares your plant with what it should be.</h2>
        <div className="ai-row">
          <article className="panel dark">
            <h3 className="h3">1. Against its species</h3>
            <p className="muted small-p">Ideal ranges per species come from Open Plantbook. The dot is today. The band is where tulsi likes to live.</p>
            <div className="bands">
              {BANDS.map((b) => (
                <div className="band-row" key={b.label} style={{ ['--c' as string]: b.c }}>
                  <div className="band-top"><span>{b.label}</span><span className="reading">{b.value}</span></div>
                  <div className="track">
                    <i className="band" style={{ left: `${b.l}%`, width: `${b.w}%` }} />
                    <b className="dot" style={{ left: `${b.dot}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </article>
          <article className="panel dark">
            <h3 className="h3">2. From a leaf photo</h3>
            <p className="muted small-p">Gemini, Google&apos;s vision model, looks at a leaf photo for spots, blight, mildew and pests, and says when it isn&apos;t sure.</p>
            <div className="scanner">
              <svg viewBox="0 0 220 140" aria-hidden="true">
                <path d="M10 70 C 50 8, 150 0, 210 70 C 150 132, 50 128, 10 70 Z" fill="#7CB86E" />
                <path d="M14 70 C 80 66, 150 66, 206 70" stroke="#4E8A4C" strokeWidth="2.5" fill="none" />
                <path d="M60 69 L80 42 M100 68 L118 38 M140 68 L156 44 M80 70 L98 98 M120 70 L136 100" stroke="#5C9A58" strokeWidth="1.5" fill="none" />
                <circle cx="78" cy="48" r="9" fill="#6B4A2A" /><circle cx="78" cy="48" r="4" fill="#3A2A21" />
                <circle cx="126" cy="92" r="7" fill="#6B4A2A" /><circle cx="150" cy="54" r="5" fill="#8A6A32" />
                <circle className="spot-ring" cx="78" cy="48" r="15" fill="none" stroke="#FF6B8E" strokeWidth="2" />
                <circle className="spot-ring" cx="126" cy="92" r="13" fill="none" stroke="#FF6B8E" strokeWidth="2" />
                <circle className="spot-ring" cx="150" cy="54" r="11" fill="none" stroke="#FF6B8E" strokeWidth="2" />
              </svg>
              <div className="scanline" />
            </div>
            <div className="scan-result"><span>Early blight, likely</span><span className="reading small">3 spots, lower leaves</span></div>
          </article>
          <article className="panel dark chat">
            <h3 className="h3">3. Ask the plant doctor</h3>
            <p className="muted small-p">A language model reads the last 7 days of sensor data and the leaf scan, then answers in plain words.</p>
            <div className="bubble me">Why are the lower leaves yellow?</div>
            <div className="answer-slot">
              <div className="bubble typing" aria-hidden="true"><i /><i /><i /></div>
              <div className="bubble bot">The soil stayed above 60% for four days after Sunday&apos;s watering, and the roots run cool at 21 °C. That points to overwatering. Let it dry to 35% before you water again.</div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
