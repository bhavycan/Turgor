// The turgor value: one number drives the plant, the type and the flood (ANIMATION_STYLE.md section 4).
import { create } from 'zustand';

// moisture % → droop (0 upright … 1 wilted)
export const wiltLine = (dryLine: number) => dryLine * 0.4;
export const droopFrom = (m: number, wetLine: number, dryLine: number) =>
  Math.min(1, Math.max(0, (wetLine - m) / (wetLine - wiltLine(dryLine))));

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Frame-rate independent chase: shown += (target − shown) × (1 − (1 − 0.07)^(dt×60)). */
export const chaseK = (dt: number) => 1 - Math.pow(1 - 0.07, dt * 60);

/** Display font axes for a droop value: wdth 58 → 108, wght 300 → 800 as the plant fills. */
export const typeAxes = (droop: number) => ({
  wdth: Math.round(lerp(58, 108, 1 - droop)),
  wght: Math.round(lerp(300, 800, 1 - droop)),
});

/** Hero status words (copy deck): Wilting · Drooping · Recovering · Fully turgid */
export const stateWord = (d: number) =>
  d > 0.72 ? 'Wilting' : d > 0.45 ? 'Drooping' : d > 0.16 ? 'Recovering' : 'Fully turgid';

/** Writes --wdth/--wght on an element only when the rounded values change. */
export function makeTypeWriter(el: HTMLElement | null) {
  let last = '';
  return (droop: number) => {
    if (!el) return;
    const { wdth, wght } = typeAxes(droop);
    const key = `${wdth}/${wght}`;
    if (key === last) return;
    last = key;
    el.style.setProperty('--wdth', String(wdth));
    el.style.setProperty('--wght', String(wght));
  };
}

type TurgorState = {
  /** target droop, 0 upright … 1 wilted */
  droop: number;
  /** target soil wetness, 0 dry … 1 soaked */
  wet: number;
  /** water drops waiting to be spawned by the 3D plant */
  drops: number;
  /** which scenes want the WebGL plant rendered */
  scenes: Record<string, boolean>;
  setTurgor: (droop: number, wet: number) => void;
  emitDrops: (n: number) => void;
  takeDrops: () => number;
  setScene: (name: string, on: boolean) => void;
};

export const useTurgor = create<TurgorState>()((set, get) => ({
  droop: 0.9,
  wet: 0.1,
  drops: 0,
  scenes: {},
  setTurgor: (droop, wet) => {
    const s = get();
    if (s.droop !== droop || s.wet !== wet) set({ droop: clamp01(droop), wet: clamp01(wet) });
  },
  emitDrops: (n) => set((s) => ({ drops: Math.min(90, s.drops + n) })),
  takeDrops: () => {
    const n = get().drops;
    if (n) set({ drops: 0 });
    return n;
  },
  setScene: (name, on) => {
    if (!!get().scenes[name] === on) return;
    set((s) => ({ scenes: { ...s.scenes, [name]: on } }));
  },
}));

export const anySceneActive = (s: TurgorState) => Object.values(s.scenes).some(Boolean);

// Dev-only handle for the self-test scripts (scripts/ and the browser console).
if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
  (window as unknown as { __turgor?: typeof useTurgor }).__turgor = useTurgor;
}
