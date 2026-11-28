'use client';
import { useRef } from 'react';
import { gsap, SplitText } from '@/lib/gsap';
import { DUR, STAGGER } from '@/lib/motion-tokens';
import { useMotionGSAP } from '@/components/motion/useMotionGSAP';
import { useSmoothScroller } from '@/components/motion/SmoothScroll';
import './landing.css';
import { Nav } from './Nav';
import { PlantStage } from './PlantStage';
import { Hero } from './Hero';
import { EarlyChart } from './EarlyChart';
import { Kit } from './Kit';
import { Outputs } from './Outputs';
import { AiSection } from './AiSection';
import { DashPreview } from './DashPreview';
import { Finale } from './Finale';
import { Footer } from './Footer';

const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const lenis = useSmoothScroller();

  // Section headings: words rise out of a mask, once (ANIMATION_STYLE.md 5.0 / 5.x).
  useMotionGSAP((reduced, ctx) => {
    if (reduced) return;
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (cancelled) return;
      ctx.add(() => {
        gsap.utils.toArray<HTMLElement>('.reveal-words', root.current).forEach((h) => {
          const split = SplitText.create(h, { type: 'words', mask: 'words', wordsClass: 'w' });
          gsap.from(split.words, {
            yPercent: 115, duration: DUR.reveal + 0.2, ease: 'sap', stagger: STAGGER.words,
            scrollTrigger: { trigger: h, start: 'top 82%', once: true },
          });
        });
      });
    });
    return () => { cancelled = true; };
  }, root, [], { defer: true });

  // Anchor links scroll with Lenis (1.4 s, ease-out quart); native jump when smoothing is off.
  const onClickCapture = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href')!;
    const el = id.length > 1 ? document.querySelector<HTMLElement>(id) : null;
    if (!el) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(el, { duration: 1.4, easing: easeOutQuart });
    else el.scrollIntoView();
    history.replaceState(null, '', id);
  };

  return (
    <div className="landing" ref={root} onClickCapture={onClickCapture}>
      <a className="skip" href="#main">Skip to content</a>
      <div className="env" aria-hidden="true"><div className="env-glow" /></div>
      <PlantStage />
      <div className="flood" aria-hidden="true" />
      <Nav />
      <main id="main" tabIndex={-1}>
        <Hero />
        <EarlyChart />
        <Kit />
        <Outputs />
        <AiSection />
        <DashPreview />
        <Finale />
      </main>
      <Footer />
    </div>
  );
}
