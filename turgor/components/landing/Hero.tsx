'use client';
import { useRef } from 'react';
import { gsap, ScrollTrigger, SplitText } from '@/lib/gsap';
import { DUR, STAGGER } from '@/lib/motion-tokens';
import { makeTypeWriter, stateWord, useTurgor } from '@/lib/turgor';
import { useMotionGSAP } from '@/components/motion/useMotionGSAP';

const HERO_DRY = 0.92;
let introPlayed = false; // the load intro plays once per page view, even if reduced motion flips

export function Hero() {
  const ref = useRef<HTMLElement>(null);

  useMotionGSAP((reduced, ctx) => {
    const el = ref.current!;
    const landing = el.closest('.landing')!;
    const q = <T extends Element = HTMLElement>(s: string) => el.querySelector<T>(s)!;
    const title = q('.hero-title'), moistEl = q('[data-bind="moist"]'), bar = q('[data-bind="moist-bar"]'), stateEl = q('[data-bind="state"]');
    const flood = document.querySelector('.landing .flood');
    const setType = makeTypeWriter(title);
    const { setTurgor, emitDrops, setScene } = useTurgor.getState();
    const turgorEase = gsap.parseEase('turgor');
    let lastM = -1, lastS = '', prog = reduced ? 1 : 0;

    // Scroll is watering: one progress value drives plant, soil, type, readings and flood.
    const heroAt = (p: number) => {
      const e = turgorEase(p);
      const droop = HERO_DRY - (HERO_DRY - 0.04) * e;
      const m = Math.round(12 + 36 * e);
      setTurgor(droop, 0.1 + 0.85 * e);
      setType(droop);
      if (m !== lastM) { lastM = m; moistEl.textContent = String(m); bar.style.transform = `scaleY(${(m / 60).toFixed(3)})`; }
      const w = stateWord(droop);
      if (w !== lastS) { lastS = w; stateEl.textContent = w; }
      gsap.set(flood, { scaleY: e * 0.35 });
    };

    // The WebGL layer renders only while the hero is on screen; coming back restores the hero's state.
    const vis = ScrollTrigger.create({
      trigger: el, start: 'top bottom', end: 'bottom top',
      onToggle: (s) => { setScene('hero', s.isActive); if (s.isActive) heroAt(prog); },
    });
    setScene('hero', vis.isActive);
    heroAt(prog);

    if (reduced) {
      landing.classList.add('intro-ready');
      return () => setScene('hero', false);
    }

    ScrollTrigger.create({
      trigger: el, start: 'top top', end: 'bottom bottom',
      onUpdate: (self) => {
        const d = self.progress - prog;
        prog = self.progress;
        heroAt(prog);
        if (d > 0) emitDrops(Math.min(8, Math.ceil(d * 260))); // drops only while scrolling down
      },
    });

    if (introPlayed) {
      landing.classList.add('intro-ready');
    } else {
      // Load intro (5.0): runs after fonts so the split matches the final glyphs.
      let cancelled = false;
      document.fonts.ready.then(() => {
        if (cancelled) return;
        ctx.add(() => {
          introPlayed = true;
          const split = SplitText.create(title, { type: 'words', mask: 'words', wordsClass: 'w' });
          const tl = gsap.timeline({ defaults: { ease: 'sap' } });
          tl.from(document.querySelector('.landing .nav'), { y: -30, autoAlpha: 0, duration: DUR.reveal }, 0)
            .from(document.querySelector('.landing .plant-intro'), { y: 40, autoAlpha: 0, duration: 1.6 }, 0.2)
            .from(split.words, { yPercent: 115, duration: DUR.story, stagger: STAGGER.words }, 0)
            .from(el.querySelectorAll('.lede, .lede-short'), { y: 24, autoAlpha: 0, duration: DUR.reveal }, 0.4)
            .from(el.querySelectorAll('.cta-row .btn'), { y: 18, autoAlpha: 0, duration: DUR.reveal, stagger: STAGGER.items }, 0.65)
            .from(el.querySelectorAll('.hero-hud .chip'), { x: 30, autoAlpha: 0, duration: DUR.reveal, stagger: STAGGER.items }, 0.7)
            .from(el.querySelector('.scroll-cue'), { autoAlpha: 0, duration: DUR.reveal }, 1.2);
          landing.classList.add('intro-ready'); // start states are applied; safe to unhide
        });
      });
      return () => { cancelled = true; setScene('hero', false); };
    }
    return () => setScene('hero', false);
  }, ref);

  return (
    <section className="hero" id="top" ref={ref}>
      <div className="hero-pin">
        <div className="hero-copy">
          <h1 className="hero-title turgid-type" data-intro>Keep every leaf standing.</h1>
          <p className="lede" data-intro>Turgor is the water pressure inside a plant&apos;s cells. It holds the leaves up. When the soil dries, it falls, and so do they. A small sensor kit on your ESP32 watches the soil, air and light, and tells you what your plant needs before it wilts.</p>
          <p className="lede-short" data-intro>A ₹450 ESP32 kit that tells you what your plant needs before it wilts.</p>
          <div className="cta-row" data-intro>
            <a href="/app" className="btn btn-accent btn-lg">Open the dashboard</a>
            <a href="#kit" className="btn btn-ghost btn-lg">See the ₹450 kit</a>
          </div>
        </div>
        <div className="hero-hud" data-intro>
          <div className="chip chip-moist">
            <div className="vbar"><i data-bind="moist-bar" /></div>
            <div>
              <div className="chip-label">Soil moisture</div>
              <div className="reading moist"><span data-bind="moist">12</span>%</div>
            </div>
          </div>
          <div className="chip chip-state">
            <div className="chip-label">Plant</div>
            <div className="state-word" data-bind="state">Wilting</div>
          </div>
        </div>
        <div className="scroll-cue" data-intro>
          <span>Scroll down to water it. The leaves rise as the soil gets wet.</span>
          <svg width="14" height="22" viewBox="0 0 14 22" aria-hidden="true">
            <path d="M7 1v18M1 14l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
    </section>
  );
}
