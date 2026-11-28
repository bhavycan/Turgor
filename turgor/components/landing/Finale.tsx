'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gsap, ScrollTrigger, SplitText } from '@/lib/gsap';
import { DUR, STAGGER } from '@/lib/motion-tokens';
import { makeTypeWriter, useTurgor } from '@/lib/turgor';
import { useMotionGSAP } from '@/components/motion/useMotionGSAP';

const FILL_S = 2.2; // seconds of holding to fully water
const ARC_C = 2 * Math.PI * 84;
const reducedNow = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

type HoldState = { p: number; done: boolean; holding: boolean; raf: number; last: number; lastM: number };

/** Hold progress fills over 2.2 s while held and drains back smoothly when released. */
function createHoldLoop(h: HoldState, apply: () => void, complete: () => void) {
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - (h.last || now)) / 1000);
    h.last = now;
    if (h.holding) {
      h.p = Math.min(1, h.p + dt / FILL_S);
      useTurgor.getState().emitDrops(2);
    } else {
      h.p = Math.max(0, h.p - (dt / (FILL_S * 0.8)) * (0.4 + h.p)); // never snaps to 0
    }
    apply();
    if (h.p >= 1 && !h.done) return complete();
    if (h.holding || h.p > 0) h.raf = requestAnimationFrame(loop);
    else { h.raf = 0; h.last = 0; }
  };
  return loop;
}

export function Finale() {
  const ref = useRef<HTMLElement>(null);
  const hold = useRef<HoldState>({ p: 0, done: false, holding: false, raf: 0, last: 0, lastM: -1 });
  const setType = useRef<(d: number) => void>(() => {});
  const [done, setDone] = useState(false);

  // Applies hold progress to plant, soil, type, ring, flood and the reading.
  const apply = useCallback(() => {
    const root = ref.current;
    if (!root) return;
    const h = hold.current;
    const e = gsap.parseEase('turgor')(h.p);
    const d = 0.8 - 0.8 * e;
    useTurgor.getState().setTurgor(d, 0.15 + 0.8 * e);
    setType.current(d);
    gsap.set(root.querySelector('.hold-arc'), { drawSVG: `${(h.p * 100).toFixed(1)}%` });
    gsap.set(document.querySelector('.landing .flood'), { scaleY: e * 0.6 });
    const m = Math.round(18 + 32 * e);
    if (m !== h.lastM) { h.lastM = m; root.querySelector('[data-bind="finale-moist"]')!.textContent = String(m); }
  }, []);

  const complete = useCallback(() => {
    const h = hold.current;
    h.done = true; h.holding = false; h.p = 1;
    cancelAnimationFrame(h.raf); h.raf = 0;
    apply();
    setDone(true);
    const btn = ref.current!.querySelector('.hold');
    if (!reducedNow()) {
      gsap.fromTo(btn, { scale: 1 }, { scale: 1.06, duration: 0.25, ease: 'sap', yoyo: true, repeat: 1, overwrite: true });
    }
  }, [apply]);

  // Rise in the completion line once it exists.
  useEffect(() => {
    if (!done || reducedNow()) return;
    gsap.from(ref.current!.querySelector('.done-msg'), { y: 10, autoAlpha: 0, duration: 0.6, ease: 'sap' });
  }, [done]);

  const loop = useRef<((now: number) => void) | null>(null);
  useEffect(() => { loop.current = createHoldLoop(hold.current, apply, complete); }, [apply, complete]);

  const press = (down: boolean) => {
    if (reducedNow()) return;
    gsap.to(ref.current!.querySelector('.hold'), { scale: down ? 0.96 : 1, duration: DUR.ui, ease: 'sap', overwrite: 'auto' });
  };

  const startHold = (e?: React.PointerEvent<HTMLButtonElement>) => {
    const h = hold.current;
    if (h.done) return;
    if (reducedNow()) return complete(); // reduced motion: one click completes it
    if (e) e.currentTarget.setPointerCapture(e.pointerId);
    h.holding = true;
    press(true);
    if (!h.raf && loop.current) { h.last = 0; h.raf = requestAnimationFrame(loop.current); }
  };
  const endHold = () => {
    const h = hold.current;
    if (!h.holding) return;
    h.holding = false;
    press(false);
  };

  useEffect(() => () => cancelAnimationFrame(hold.current.raf), []);

  useMotionGSAP((reduced, ctx) => {
    const el = ref.current!;
    setType.current = makeTypeWriter(el.querySelector('.finale-title'));
    const h = hold.current;
    const { setScene } = useTurgor.getState();

    // As the section enters, the plant has dried while you were reading.
    const st = ScrollTrigger.create({
      trigger: el, start: 'top 70%', end: 'bottom top',
      onToggle: (s) => { setScene('finale', s.isActive); if (s.isActive) apply(); },
    });
    setScene('finale', st.isActive);
    if (st.isActive) apply(); else setType.current(h.done ? 0 : 0.8);
    if (!h.done) gsap.set(el.querySelector('.hold-arc'), { drawSVG: `${h.p * 100}%` });

    if (!reduced) {
      let cancelled = false;
      document.fonts.ready.then(() => {
        if (cancelled) return;
        ctx.add(() => {
          const split = SplitText.create(el.querySelector('.finale-title'), { type: 'words', mask: 'words', wordsClass: 'w' });
          gsap.from(split.words, { yPercent: 115, duration: DUR.story, ease: 'sap', stagger: STAGGER.words, scrollTrigger: { trigger: el, start: 'top 60%', once: true } });
        });
      });
      return () => { cancelled = true; setScene('finale', false); };
    }
    return () => setScene('finale', false);
  }, ref, [], { defer: true });

  return (
    <section className="finale" id="water" ref={ref}>
      <div className="wrap finale-grid">
        <div className="finale-copy">
          <h2 className="finale-title turgid-type">Plug in the kit. Meet your plant.</h2>
          <p className="muted">It got thirsty while you were reading. Flash the ESP32, pick your plant&apos;s species, and the first reading shows up in under a minute.</p>
          <div className="hold-wrap">
            <button
              type="button"
              className="hold"
              aria-describedby="holdHint"
              aria-disabled={done}
              onPointerDown={startHold}
              onPointerUp={endHold}
              onPointerCancel={endHold}
              onLostPointerCapture={endHold}
              onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); startHold(); } }}
              onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') endHold(); }}
              onContextMenu={(e) => e.preventDefault()}
            >
              <svg viewBox="0 0 180 180" aria-hidden="true">
                <circle cx="90" cy="90" r="84" fill="none" stroke="#2C5446" strokeWidth="4" />
                <circle className="hold-arc" cx="90" cy="90" r="84" fill="none" stroke="#6FD3E0" strokeWidth="4" strokeLinecap="round" transform="rotate(-90 90 90)" strokeDasharray={`0 ${ARC_C.toFixed(2)}`} />
              </svg>
              <span className="hold-label">{done ? 'Watered' : 'Hold to water'}</span>
            </button>
            <p id="holdHint" className="hold-hint">Press and hold. Soil moisture <b className="reading" data-bind="finale-moist">18</b>%</p>
          </div>
          <p className="done-msg" aria-live="polite">{done ? 'Watered. Turgor tells you when it needs this again.' : ''}</p>
        </div>
      </div>
    </section>
  );
}
