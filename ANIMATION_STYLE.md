# Turgor: Animation Style Guide

> Give this file to Claude Code with `PLAN.md`. Every animation in the product follows it. When something isn't covered here, pick the closest pattern instead of inventing a new one.
>
> **Live reference:** https://claude.ai/artifact/B2gVdxHKPnfxMqRKoAx2eV (vanilla prototype of the landing page; its full source is in `PROTOTYPE_CODE.md`, which recreates the `turgor-prototype/` folder).
> **Design canvas:** https://claude.ai/artifact/MdpRQ4bWeteaPc4KxnFyP3

---

## 1. The idea: motion is water pressure

Turgor is the water pressure that holds a plant up. The whole motion system copies it.

- **Things that arrive _settle_**, like water soaking in: a fast start and a long, soft finish. Called **sap**.
- **Things that change state _inflate or deflate_**, like a cell filling with water: slow start, firm middle, slow finish. Called **turgor**.
- **Dryness is thin, wetness is full.** The plant's leaves, the headline's width and weight, and the blue "flood" layer all move together from one number: `turgor` (0 = wilted, 1 = full).
- **Nothing snaps.** Everything eases, including releasing a button early.
- **One loud moment per page.** On the landing page it's the 3D plant being watered by your scroll. Everything else stays quiet so that moment reads.

What we never do: bounce on everything, parallax every image, slide every section up from the bottom, spin things, glitch effects, fast flashes, animate colour for decoration.

---

## 2. Motion tokens

Put these in `lib/motion-tokens.ts` and use only these.

### 2.1 Easing

| Token | Curve | GSAP | Use for |
|---|---|---|---|
| `sap` | `cubic-bezier(.22, 1, .36, 1)` | `CustomEase.create('sap','0.22,1,0.36,1')` | Arrivals: reveals, line draws, counters, panels opening |
| `turgor` | `cubic-bezier(.65, 0, .35, 1)` | `CustomEase.create('turgor','0.65,0,0.35,1')` | State changes: plant posture, type swelling, chart morphs, scrubbed scenes |
| `pop` | `back.out(1.6–2.4)` | built in | Small markers landing: chart dots, map pins, the "now" point |
| `spring` | Motion `{ type: 'spring', stiffness: 260, damping: 26, mass: 1 }` | n/a | Interactive UI in React: sheets, toggles, drag release |
| `none` | linear | `'none'` | Only inside scrubbed timelines (the scroll is the easing) |

### 2.2 Duration

| Token | Seconds | Use |
|---|---|---|
| `micro` | 0.18 | Hover colour, focus, pressed state |
| `ui` | 0.45 | Buttons, tabs, toasts, small panels |
| `reveal` | 0.9 | Headings, rows, cards entering |
| `story` | 1.4 | Hero headline, big chart draws, plant transitions |
| `ambient` | 4 s and up | Background drift (64 s), idle sway (9 s), pulses (2.4–2.8 s) |

### 2.3 Stagger and distance

| Token | Value |
|---|---|
| Words in a heading | 0.06 s |
| Items in a list or table | 0.08 s |
| Chart series | 0.14 s |
| Reveal distance | 24 px (never more than 40 px) |
| Hover lift | −4 px |
| Press scale | 0.96–0.97 |

```ts
// lib/motion-tokens.ts
import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
gsap.registerPlugin(CustomEase);
CustomEase.create('sap', '0.22,1,0.36,1');
CustomEase.create('turgor', '0.65,0,0.35,1');

export const EASE = { sap: [0.22, 1, 0.36, 1], turgor: [0.65, 0, 0.35, 1] } as const; // for Motion
export const DUR = { micro: 0.18, ui: 0.45, reveal: 0.9, story: 1.4 } as const;
export const STAGGER = { words: 0.06, items: 0.08, series: 0.14 } as const;
export const SPRING = { type: 'spring', stiffness: 260, damping: 26, mass: 1 } as const;
```

---

## 3. Which library does what

One owner per property. Never animate the same element's same property with two libraries.

| Library | Owns | Never use it for |
|---|---|---|
| **Lenis** | Smooth scrolling (the scroll position itself) | Animating anything |
| **GSAP + ScrollTrigger** | Anything tied to scroll position, timelines, SVG chart drawing (DrawSVG), text splitting (SplitText), counters | React component mount/unmount |
| **Motion** (`motion/react`) | React UI state: mount/exit (`AnimatePresence`), layout changes (`layout`, `layoutId`), gestures (hover, tap, drag), springs | Scroll-scrubbed scenes |
| **React Three Fiber** | The 3D plant, every frame, in `useFrame` | DOM animation |
| **CSS** | Hover colour, focus rings, ambient loops (drift, pulse, typing dots) | Anything that needs to reverse with scroll |

> **Locomotive Scroll:** v5 is built on Lenis. If you want it, use it *instead of* Lenis and wire it to ScrollTrigger the same way. Never run both. Our default is plain Lenis.

### 3.1 Smooth scroll provider (Next.js App Router)

```tsx
// components/motion/SmoothScroll.tsx
'use client';
import { ReactLenis, useLenis } from 'lenis/react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useEffect, useRef } from 'react';
gsap.registerPlugin(ScrollTrigger);

export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const lenisRef = useRef<any>(null);
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    if (reduce.matches) lenisRef.current?.lenis?.destroy();
    const update = (t: number) => lenisRef.current?.lenis?.raf(t * 1000);
    gsap.ticker.add(update);
    gsap.ticker.lagSmoothing(0);
    return () => gsap.ticker.remove(update);
  }, []);
  useLenis(ScrollTrigger.update);           // ScrollTrigger reads Lenis's position
  return <ReactLenis root options={{ autoRaf: false, lerp: 0.1 }} ref={lenisRef}>{children}</ReactLenis>;
}
```

Use `@gsap/react`'s `useGSAP()` for every GSAP block in a component, so timelines are cleaned up on unmount. Register plugins once in `lib/gsap.ts`.

Nested scroll areas (chat, modals): `data-lenis-prevent`.

---

## 4. The turgor value (one number drives everything)

```ts
// lib/turgor.ts
// moisture % → droop (0 upright … 1 wilted)
export const wiltLine = (dryLine: number) => dryLine * 0.4;
export const droopFrom = (m: number, wetLine: number, dryLine: number) =>
  Math.min(1, Math.max(0, (wetLine - m) / (wetLine - wiltLine(dryLine))));
```

Keep it in a tiny store (zustand) so the 3D plant, the type and the flood layer read the same value:

| Driven by `1 - droop` | Range |
|---|---|
| Leaf pitch per leaf | `lerp(up, down, droop × (1.18 − 0.09 × nodeIndex))` (lower, older leaves droop more) |
| Leaf tip curl (vertex shader) | `0.04 + 0.5 × droop` |
| Stem bend | `droop² × 0.9 + droop × 0.15` along the top half |
| Leaf colour | `#5AA94C` → `#A3973F` with `droop^1.6 × 0.85` |
| Soil colour | `#7A5E48` dry → `#2B1D15` wet |
| Display font width (`wdth`) | 58 → 108 |
| Display font weight | 300 → 800 |
| Flood layer `scaleY` | 0 → 0.35 (hero) / 0.6 (finale) |

The displayed value always chases the target: `shown += (target − shown) × (1 − (1 − 0.07)^(dt×60))`. That keeps it frame-rate independent and makes it feel like liquid, not a switch. Write CSS variables only when the rounded value changes.

---

## 5. Landing page choreography

### 5.0 Load (once, about 1.8 s total)

| t (s) | What | How |
|---|---|---|
| 0.0 | Nav fades down from −30 px | `sap`, 0.9 s |
| 0.2 | 3D canvas fades up 40 px | `sap`, 1.6 s |
| 0.0–0.5 | Hero headline words rise out of a mask | SplitText `type:'words', mask:'words'`, `yPercent:115→0`, `sap`, 1.4 s, stagger 0.06 |
| 0.4 | Body copy | y 24 → 0, fade, 0.9 s |
| 0.65 | Buttons | stagger 0.08 |
| 0.7 | Reading chips slide in from the right | x 30 → 0, stagger 0.08 |
| 1.2 | "Scroll down to water it" cue fades in; its arrow bobs 6 px every 2.4 s | CSS |

Masked text needs room for descenders: give the mask wrapper `padding-bottom: .16em; margin-bottom: -.16em`.

### 5.1 Hero: scrolling waters the plant (signature)

- Section height **300vh**, inner stage `position: sticky; top: 0; height: 100vh`.
- One ScrollTrigger: `trigger: '.hero', start: 'top top', end: 'bottom bottom'`, read `self.progress` (p).
- `e = turgorEase(p)`; `droop = 0.92 − 0.88e`; `moisture = round(12 + 36e)`.
- On every update: set plant droop, soil wetness `0.1 + 0.85e`, headline `wdth/wght`, moisture number, the vertical moisture bar (`scaleY(m/60)`), the state word (Wilting → Drooping → Recovering → Fully turgid), flood `scaleY(e × 0.35)`.
- **Water drops:** only while scrolling *down*: `emit(min(8, ceil(Δp × 260)))` drops from above the pot. Drops fall with gravity, stretch with speed (`scaleY = 1 + |v| × 0.35`), and each one that lands darkens the soil a little.
- Scrolling back up dries the plant again. Fully reversible, no drops.
- The plant keeps living while idle: stem sway ±0.012 rad on a 9 s cycle, leaves flutter in the vertex shader, slow turn ±0.25 rad, and it turns toward the pointer (±0.45 rad, eased).

### 5.2 "The soil shows it early" chart (scrubbed)

`scrub: 0.8`, `start: 'top 78%'`, `end: 'bottom 52%'`, defaults `ease: 'none'`:

| Position | Tween |
|---|---|
| 0.00 | Dry line draws (DrawSVG 0 → 100%) |
| 0.20 | Soil moisture line draws (1.6) |
| 0.30 | "Dry line, 30%" label fades in |
| 0.45 | Leaf droop line draws (1.6), deliberately behind the moisture line |
| 0.95 | "Turgor alerts" marker pops (`back.out(2)`) where moisture crosses the dry line |
| 1.55 | "You'd notice" marker pops |
| 1.70 | The 2-day gap band grows from left (`scaleX`, `sap`) |
| 1.90 | "About 2 days earlier" rises in |

The chart tells its story at the speed the reader scrolls. Scrolling up rewinds it.

### 5.3 Kit table
Rows rise 26 px with fade, stagger 0.08, once at `top 80%`. Each price counts up from 0 (`sap`, 1 s, `toLocaleString('en-IN')`).

### 5.4 Outputs
- **Health ring:** arc draws 0 → 82% while the number counts 0 → 82 (both 1.6 s `sap`).
- **Forecast:** past line draws (1.3 s) → "now" dot pops → the dotted projection is *wiped* in through a clip rect (1.2 s `turgor`) → target ring pops → it keeps pinging (scale 1 → 3.2, fade, every 2.8 s).
- **Alerts:** pills slide in from −24 px, stagger 0.12.

### 5.5 AI section
- **Species bands:** each band grows from its left edge (stagger 0.1), then the dot travels from 0 to today's value with `back.out(1.4)`. The reader sees "where it should be" before "where it is".
- **Leaf scan:** one full scan sweep (1.4 s `turgor`), then the 3 spot rings pop in one by one (stagger 0.18), then the verdict rises. After that the scan line keeps sweeping slowly (2.4 s yoyo).
- **Chat:** question bubble → typing dots (1.1 s) → dots collapse → answer rises. Once.

### 5.6 Dashboard preview chart
- On enter: 4 lines draw left to right (1.6 s `sap`, stagger 0.14), then the head dot on tulsi's line pops.
- After the draw, clear `stroke-dasharray` so the lines can morph.
- Range toggle (24 h / 7 d / 30 d): tween each line's `points` attribute to the new series (0.9 s `turgor`, stagger 0.04). **Every series must have the same number of points**, or GSAP can't interpolate. Resample if needed. The selected pill moves with Motion `layoutId` in React.
- Legend numbers update to the new last value.

### 5.7 Finale: hold to water (the one interactive moment)
- As the section enters, the plant has "dried while you were reading": droop eases to 0.8, moisture shows 18%.
- **Press and hold** the round button: progress fills over 2.2 s, the ring around the button draws (DrawSVG), drops fall, the plant lifts, the title inflates, the blue flood rises.
- **Release early:** progress drains back smoothly (never snaps to 0).
- **Complete:** label changes to "Watered", button pulses once (1.06 scale, yoyo), and the line "Watered. Turgor tells you when it needs this again." rises in.
- Keyboard: holding Space or Enter does the same. Reduced motion: one click completes it.
- Use `setPointerCapture` and handle `pointercancel` and `lostpointercapture`. Block the context menu on long-press.

### 5.8 Global
- **Nav:** hides on scroll down past 400 px, returns on scroll up; gets a blurred background after 40 px.
- **Environment layer:** one fixed radial glow behind everything, drifting over 64 s (CSS). It's the only always-moving background.
- **Anchor links** scroll with Lenis (`duration: 1.4`, ease-out quart).
- **WebGL canvas** is fixed behind the content and only renders while the hero or finale is on screen. Other sections have solid backgrounds and slide over it.

---

## 6. Chart animation rules (app and landing)

1. **Draw in once** when a chart first enters the viewport: lines draw left to right (DrawSVG or `pathLength="1"` + `stroke-dashoffset`), bars grow from their baseline, rings sweep from 12 o'clock, numbers count up. Axes and gridlines never animate.
2. **Data changes morph**, never redraw: tween the path or points from old to new (0.9 s `turgor`). Same point count.
3. **New live reading** (Supabase realtime): the line extends to the new point (0.6 s `sap`), the head dot moves with it and gives one pulse ring. The number in the chip counts to the new value. No full redraw.
4. **Thresholds** (dry line, species band) are drawn *before* the data, so the reader sees the rule first.
5. **Markers and events** (watering detected, alert) pop with `back.out(2)` after the line passes them.
6. **Hover:** a vertical crosshair follows the pointer (no easing on the crosshair itself), the tooltip moves with a 0.18 s ease, and values in the tooltip don't animate.
7. **Projected or uncertain data** is dashed and wiped in through a clip, never drawn the same way as measured data.
8. **Loading:** show the axes and the threshold lines immediately with a calm "Loading readings" label. No shimmering skeletons on charts.
9. Numbers use `font-variant-numeric: tabular-nums` (Martian Mono) so counting doesn't jitter.

```tsx
// components/charts/useDrawIn.ts
export function useDrawIn(scope: React.RefObject<SVGSVGElement>) {
  useGSAP(() => {
    const lines = scope.current!.querySelectorAll('[data-series]');
    gsap.from(lines, {
      drawSVG: '0%', duration: 1.6, ease: 'sap', stagger: 0.14,
      scrollTrigger: { trigger: scope.current, start: 'top 80%', once: true },
      onComplete: () => gsap.set(lines, { clearProps: 'strokeDasharray,strokeDashoffset' })
    });
  }, { scope });
}
```

---

## 7. The 3D plant (`Plant3D`)

Port `turgor-prototype/src/plant.js` into React Three Fiber. Same geometry, same numbers.

### 7.1 Scene
- `<Canvas dpr={[1, 1.75]} gl={{ antialias: true, alpha: true }} camera={{ fov: 30, position: [0, 2.05, 8.6] }}>`; look at y 1.6.
- Tone mapping ACES Filmic, exposure 1.08, sRGB output.
- Environment: `RoomEnvironment` through PMREM at intensity 0.32 (or drei `<Environment preset="apartment" environmentIntensity={0.3} />`).
- Lights: hemisphere `#E4F7EA` / `#0F2620` 0.85; key directional warm `#FFF0D8` 2.6 at (3.2, 5.5, 4); rim directional cyan `#6FD3E0` 2.2 at (−4.5, 3.2, −3.5); back accent `#FF6B8E` 0.55.
- Contact shadow: a plane with a radial gradient texture (or drei `<ContactShadows opacity={0.55} blur={2.4} />`). No real-time shadow maps.

### 7.2 Model (procedural first, GLB later)
| Part | Build | Material |
|---|---|---|
| Pot | `LatheGeometry`, 72 segments | Physical, `#DDE6DA`, roughness 0.34, clearcoat 0.7 |
| Pot band | Torus r 0.632 at y 0.62 | `#2C5446` |
| Soil | Circle r 0.615 at y 0.905, speckle texture | Standard, lerps dry → wet colour |
| Moisture probe | Box 0.11 × 0.52 × 0.022, cyan LED, cable `TubeGeometry` | `#24456E` |
| Stem | `CatmullRomCurve3` (5 points) → `TubeGeometry` 56 × 10, tapered to 32% at the tip; rebuilt only when droop changes by > 0.002 | `#5F8F4E` |
| Leaves | Plane 24 × 8 bent into a leaf: width `0.46·sin(π·u^0.72)^0.85`, cupped `y = 1.5z²`; vein texture on a canvas; **decussate pairs** (each pair turned 90° from the last, like real tulsi), 5 nodes + 4 crown leaves | Physical, `#5AA94C`, sheen 0.6 `#D8FFD0`, double-sided |
| Flower spike | Thin cylinder + 6 whorls of tiny spheres | `#6B4F73` / `#B48CCB` |
| Water drops | `InstancedMesh` of 90 small spheres | Physical, `#7FD8E4`, opacity 0.72 |

Leaf tip curl and flutter live in the vertex shader (`onBeforeCompile`):
```glsl
transformed.y -= uCurl * transformed.x * transformed.x;
transformed.y += sin(uTime * 1.7 + phase + transformed.x * 3.0) * 0.012 * transformed.x;
```
When a real model exists, export a rigged GLB (one bone per leaf), keep the same `droop → bone rotation` mapping, and load it with `useGLTF` + Draco.

### 7.3 Where the plant appears
| Place | Layout | Notes |
|---|---|---|
| Landing hero | Right ~23% of the visible width, full height | Driven by scroll |
| Landing finale | Same spot | Driven by hold |
| Plant detail page | Centre of the left panel, `OrbitControls` (rotate only, damping, polar angle locked between 60° and 100°) | Driven by live moisture; a "preview moisture" slider for demos |
| Dashboard cards | Small `<View>` per card (drei `View` shares one WebGL context) **or** a pre-rendered posture image per 5% step | Never one `<Canvas>` per card |
| Phones | Lower half, scale 0.62 | Text stays on top |

### 7.4 Performance budget
- 60 fps on a mid-range laptop, 30+ fps on a mid-range Android phone.
- `frameloop="demand"` with `invalidate()` when the plant is off-screen or idle on battery; render continuously only while visible.
- Pause on `visibilitychange`.
- Under 150 draw calls; the drops are one instanced call.
- Dispose old stem geometry on every rebuild.
- **No WebGL** (or context lost): show the pre-rendered posture image that matches the current droop. The page must work without the canvas.

---

## 8. App UI micro-interactions (Motion for React)

| Element | Motion |
|---|---|
| Button | Hover: background colour 0.18 s. Press: `whileTap={{ scale: 0.97 }}`. No lift. |
| Plant card | Hover: y −4 px and panel lightens, 0.5 s `sap`. The posture thumbnail tilts ±2° toward the pointer. |
| Range pills / tabs | Active pill slides with `layoutId="range-pill"` using `SPRING` |
| Page change | Old page fades 0.2 s; new page: opacity 0 → 1 and y 8 → 0, 0.45 s `sap` (`AnimatePresence mode="wait"`) |
| Sheet / dialog | Slides up with `SPRING`; backdrop fades 0.3 s; drag down to close |
| Toast ("Watering logged.") | Enters from bottom 16 px, `SPRING`; leaves after 3.5 s with fade |
| New alert | Card enters at top with `layout` so the others shift smoothly; urgent alerts get one soft pulse of the accent border |
| Reading chip on a new value | Number counts (0.6 s `sap`); a cyan ring pulses once around the chip |
| Sensor offline | Chip fades to 60% and its dot stops pulsing. No shaking. |
| Leaf scan | Camera frame corners breathe (scale 1 → 1.03, 2.4 s); scan line sweeps until the model returns; result sheet springs up |
| Doctor chat | Typing dots while streaming; tokens appear as they stream (no fake typewriter); new messages `layout` into place |
| Empty state | The 3D plant (or its image) sits wilted at rest; "Add a plant" button. Nothing loops. |

---

## 9. Accessibility and performance rules

- **Animate only `transform` and `opacity`** (and SVG stroke-dashoffset for line drawing). Never animate `width`, `height`, `top`, `filter` or box-shadow directly. For glows, animate the opacity of a pseudo-element that already has the shadow.
- **Reduced motion, honoured completely and live:**
  - No Lenis, no pinned hero (the hero becomes a normal section showing the watered plant).
  - Every chart shows its final drawn state; counters show final numbers.
  - The 3D plant renders one still frame (no idle sway, no drops).
  - Hold to water completes on a single click.
  - Listen to the media query's `change` event and switch modes without a reload.
- Masked or clipped text gets descender room (see 5.0).
- No more than 3 flashes per second anywhere.
- Pause CSS loops on hidden tabs: `body.paused *, body.paused *::before, body.paused *::after { animation-play-state: paused !important }`.
- Font loading: `next/font` with `display: 'swap'` and size-adjusted fallbacks so the headline doesn't jump. Run SplitText only after `document.fonts.ready`, and re-split on resize (SplitText `autoSplit: true`).
- Touch targets ≥ 44 px. Focus ring visible on every control.
- `overflow-x: clip` on `html` and `body`.
- Lighthouse: performance ≥ 85 desktop, CLS < 0.05, no long tasks over 200 ms after load.

---

## 10. Self-test before showing anyone

1. Load the landing page: the intro plays once, nothing jumps when fonts load.
2. Scroll the hero slowly, then flick fast, then scroll back up: the plant, number, type and drops stay in sync and fully reverse.
3. Every chart draws once and never redraws on scroll-back (except the scrubbed early chart, which should rewind).
4. Switch the dashboard range 10 times quickly: lines morph without breaking or flickering.
5. Hold to water: release at 50% (drains back), then hold to completion.
6. Turn on reduced motion *while the page is open*: everything jumps to its final state, the plant stops moving. Turn it off: animations come back.
7. Test at 1440 × 900, 1280 × 800, 390 × 844 and 375 × 667. Nothing overlaps the plant's action area; no sideways scroll.
8. Block WebGL (Chrome flag or `?nogl`): the static plant image shows and the page still works.
9. Check the console: zero errors, zero warnings from React.
10. Fresh-eyes pass: does any section feel like a template? Does the plant moment feel like the one big thing on the page?

---

## 11. Prompt for Claude Code

> Read `ANIMATION_STYLE.md` and `PLAN.md`. Use the tokens in section 2 exactly, the library ownership in section 3, and the turgor mapping in section 4. Port `turgor-prototype/src/plant.js` into a React Three Fiber component `Plant3D` with the props `droop` (0–1), `wet` (0–1), `interactive` (pointer turn) and `onReady`, following section 7. Then build the landing page choreography in section 5 one section at a time. After each section, run the self-test items that apply from section 10 and tell me what passed and what didn't.
