// Motion tokens: ANIMATION_STYLE.md section 2. Use only these.
import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
gsap.registerPlugin(CustomEase);
CustomEase.create('sap', '0.22,1,0.36,1');      // arrivals: fast start, long soft settle
CustomEase.create('turgor', '0.65,0,0.35,1');   // state changes: inflate / deflate

export const EASE = { sap: [0.22, 1, 0.36, 1], turgor: [0.65, 0, 0.35, 1] } as const; // for Motion
export const DUR = { micro: 0.18, ui: 0.45, reveal: 0.9, story: 1.4 } as const;
export const STAGGER = { words: 0.06, items: 0.08, series: 0.14 } as const;
export const SPRING = { type: 'spring', stiffness: 260, damping: 26, mass: 1 } as const;

// 2.1 `pop` is back.out(1.6–2.4); 2.3 distances; 2.2 ambient loops (seconds).
export const POP = { soft: 'back.out(1.6)', marker: 'back.out(2)', ring: 'back.out(2.4)' } as const;
export const DIST = { reveal: 24, revealMax: 40, hoverLift: -4, press: 0.97, pressHold: 0.96 } as const;
export const AMBIENT = { drift: 64, sway: 9, pulse: 2.4, ping: 2.8 } as const;
