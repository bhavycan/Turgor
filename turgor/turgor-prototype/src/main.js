import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { SplitText } from 'gsap/SplitText';
import { CustomEase } from 'gsap/CustomEase';
import Lenis from 'lenis';
import { createPlant } from './plant.js';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, SplitText, CustomEase);

// ---- motion tokens (mirror ANIMATION_STYLE.md section 2) ----
CustomEase.create('sap', '0.22,1,0.36,1');       // arrivals: fast start, long soft settle
CustomEase.create('turgor', '0.65,0,0.35,1');    // state changes: inflate / deflate
const DUR = { micro: 0.18, ui: 0.45, reveal: 0.9, story: 1.4 };
const STAGGER = { words: 0.06, items: 0.08 };

const RM = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = RM.matches;
RM.addEventListener('change', () => location.reload());

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = gsap.utils.clamp(0, 1);
let holdP = 0, holdDone = false;

// ---- smooth scroll: Lenis drives, ScrollTrigger listens ----
let lenis = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const id = a.getAttribute('href');
  const el = id.length > 1 && $(id);
  if (!el) return;
  e.preventDefault();
  if (lenis) lenis.scrollTo(el, { duration: 1.4, easing: (t) => 1 - Math.pow(1 - t, 4) });
  else el.scrollIntoView();
}));

// ---- nav: hide on the way down, return on the way up ----
const nav = $('.nav');
let lastY = 0;
ScrollTrigger.create({
  start: 0, end: 'max',
  onUpdate: (self) => {
    const y = self.scroll();
    nav.classList.toggle('scrolled', y > 40);
    if (Math.abs(y - lastY) > 6) { nav.classList.toggle('hide', y > lastY && y > 400); lastY = y; }
  }
});

// pause CSS loops on hidden tabs
document.addEventListener('visibilitychange', () => document.body.classList.toggle('paused', document.hidden));

// ---- the 3D plant ----
const plant = createPlant($('#gl'), { reduced });
const glCanvas = $('#gl');
const flood = $('.flood');

// type that inflates with turgor: write CSS vars only when they change
const typeEls = { hero: $('[data-turgor="hero"]'), finale: $('[data-turgor="finale"]') };
const lastType = {};
function setTurgorType(which, droop) {
  const wd = Math.round(58 + 50 * (1 - droop));
  const wg = Math.round(300 + 500 * (1 - droop));
  const key = wd + '/' + wg;
  if (lastType[which] === key) return;
  lastType[which] = key;
  typeEls[which].style.setProperty('--wdth', wd);
  typeEls[which].style.setProperty('--wght', wg);
}
const bind = (k) => $(`[data-bind="${k}"]`);
const moistEl = bind('moist'), moistBar = bind('moist-bar'), stateEl = bind('state'), finMoistEl = bind('finale-moist');
let lastMoist = -1, lastState = '';
function stateWord(d) { return d > 0.72 ? 'Wilting' : d > 0.45 ? 'Drooping' : d > 0.16 ? 'Recovering' : 'Fully turgid'; }

// hero: scroll is watering
const HERO_DRY = 0.92;
function heroAt(p) {
  const e = gsap.parseEase('turgor')(p);
  const droop = HERO_DRY - (HERO_DRY - 0.04) * e;
  const moist = Math.round(12 + 36 * e);
  plant.setDroop(droop);
  plant.setWet(0.1 + 0.85 * e);
  setTurgorType('hero', droop);
  if (moist !== lastMoist) { lastMoist = moist; moistEl.textContent = moist; moistBar.style.transform = `scaleY(${(moist / 60).toFixed(3)})`; }
  const w = stateWord(droop);
  if (w !== lastState) { lastState = w; stateEl.textContent = w; }
  gsap.set(flood, { scaleY: e * 0.35 });
}

let heroProg = 0;
if (reduced) {
  heroAt(1);
} else {
  heroAt(0);
  ScrollTrigger.create({
    trigger: '.hero', start: 'top top', end: 'bottom bottom',
    onUpdate: (self) => {
      const d = self.progress - heroProg;
      heroProg = self.progress;
      heroAt(heroProg);
      if (d > 0) plant.emitDrops(Math.min(8, Math.ceil(d * 260)));
    }
  });
}

// show the WebGL layer only where the plant lives (hero + finale)
let inHero = true, inFinale = false;
function syncGL() {
  const on = inHero || inFinale;
  plant.setVisible(on);
  glCanvas.style.opacity = on ? 1 : 0;
}
ScrollTrigger.create({ trigger: '.hero', start: 'top bottom', end: 'bottom top', onToggle: (s) => { inHero = s.isActive; syncGL(); } });
ScrollTrigger.create({
  trigger: '.finale', start: 'top 70%', end: 'bottom top',
  onToggle: (s) => {
    inFinale = s.isActive; syncGL();
    if (s.isActive && !holdDone) { plant.setDroop(0.8 - 0.8 * holdP); plant.setWet(0.15 + 0.8 * holdP); setTurgorType('finale', 0.8 - 0.8 * holdP); gsap.set(flood, { scaleY: holdP * 0.6 }); }
    if (!s.isActive && s.direction < 0) heroAt(heroProg);
  }
});

// ---- intro on load ----
function intro() {
  const tl = gsap.timeline({ defaults: { ease: 'sap' } });
  const split = SplitText.create('.hero-title', { type: 'words', mask: 'words', wordsClass: 'w' });
  tl.from(split.words, { yPercent: 115, duration: DUR.story, stagger: STAGGER.words })
    .from('.lede', { y: 24, autoAlpha: 0, duration: DUR.reveal }, '-=1.0')
    .from('.cta-row .btn', { y: 18, autoAlpha: 0, duration: DUR.reveal, stagger: STAGGER.items }, '-=0.75')
    .from(glCanvas, { autoAlpha: 0, y: 40, duration: 1.6 }, 0.2)
    .from('.hero-hud .chip', { x: 30, autoAlpha: 0, duration: DUR.reveal, stagger: STAGGER.items }, 0.7)
    .from('.nav', { y: -30, autoAlpha: 0, duration: DUR.reveal }, 0.1)
    .from('.scroll-cue', { autoAlpha: 0, duration: DUR.reveal }, 1.2);
}

// ---- headings: words rise out of a mask, once ----
function headings() {
  $$('.reveal-words').forEach((h) => {
    const split = SplitText.create(h, { type: 'words', mask: 'words', wordsClass: 'w' });
    gsap.from(split.words, { yPercent: 115, duration: DUR.reveal + 0.2, ease: 'sap', stagger: STAGGER.words, scrollTrigger: { trigger: h, start: 'top 82%', once: true } });
  });
}

// ---- chart 1: the soil knows first (scrubbed with scroll) ----
function earlyChart() {
  const tl = gsap.timeline({ scrollTrigger: { trigger: '.early-chart', start: 'top 78%', end: 'bottom 52%', scrub: 0.8 }, defaults: { ease: 'none' } });
  tl.from('.early-chart .dry-line', { drawSVG: '0%', duration: 0.6 }, 0)
    .from('.early-chart .dry-label', { autoAlpha: 0, duration: 0.2 }, 0.3)
    .from('.early-chart .line-moist', { drawSVG: '0%', duration: 1.6 }, 0.2)
    .from('.early-chart .line-droop', { drawSVG: '0%', duration: 1.6 }, 0.45)
    .from('.early-chart .mark-alert', { scale: 0, autoAlpha: 0, transformOrigin: '50% 50%', ease: 'back.out(2)', duration: 0.25 }, 0.95)
    .from('.early-chart .mark-notice', { scale: 0, autoAlpha: 0, transformOrigin: '50% 50%', ease: 'back.out(2)', duration: 0.25 }, 1.55)
    .from('.early-chart .gap-band', { scaleX: 0, transformOrigin: '0% 50%', duration: 0.45, ease: 'sap' }, 1.7)
    .from('.early-chart .gap-label', { y: 12, autoAlpha: 0, duration: 0.3 }, 1.9);
}

// ---- count-up helper ----
function countUp(el, to, opts = {}) {
  const o = { v: 0 };
  return gsap.to(o, { v: to, duration: opts.duration || 1.2, ease: 'sap', onUpdate: () => { el.textContent = Math.round(o.v).toLocaleString('en-IN'); }, ...opts.tween });
}

// ---- kit table ----
function kit() {
  const rows = $$('.kit-table tbody tr');
  gsap.from(rows, {
    y: 26, autoAlpha: 0, duration: DUR.reveal, ease: 'sap', stagger: STAGGER.items,
    scrollTrigger: { trigger: '.kit-table', start: 'top 80%', once: true },
    onStart: () => $$('.kit-table [data-count]').forEach((el, i) => countUp(el, +el.dataset.count, { duration: 1, tween: { delay: i * STAGGER.items } }))
  });
}

// ---- outputs: ring, forecast, alerts ----
function outputs() {
  const ring = gsap.timeline({ scrollTrigger: { trigger: '.score-panel', start: 'top 78%', once: true } });
  ring.fromTo('.ring-arc', { drawSVG: '0%' }, { drawSVG: '82%', duration: 1.6, ease: 'sap' })
    .add(countUp($('.ring-num'), 82, { duration: 1.6 }), 0);

  const fc = gsap.timeline({ scrollTrigger: { trigger: '.forecast', start: 'top 80%', once: true }, defaults: { ease: 'sap' } });
  fc.from('.fc-past', { drawSVG: '0%', duration: 1.3 })
    .from('.fc-now', { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.2)' }, '-=0.2')
    .to('.proj-clip', { attr: { width: 170 }, duration: 1.2, ease: 'turgor' })
    .from('.fc-target', { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.2)' }, '-=0.15');

  gsap.from('.alerts li', { x: -24, autoAlpha: 0, duration: DUR.reveal, ease: 'sap', stagger: 0.12, scrollTrigger: { trigger: '.alerts', start: 'top 85%', once: true } });
}

// ---- AI section ----
function ai() {
  $$('.band-row').forEach((row) => {
    const band = $('.band', row), dot = $('.dot', row);
    gsap.set(band, { left: row.dataset.l + '%', width: row.dataset.w + '%' });
  });
  const bandsTl = gsap.timeline({ scrollTrigger: { trigger: '.bands', start: 'top 80%', once: true } });
  bandsTl.from('.band-row .band', { scaleX: 0, duration: 0.9, ease: 'sap', stagger: 0.1 })
    .fromTo('.band-row .dot', { left: '0%', scale: 0.4 }, { left: (i, el) => el.closest('.band-row').dataset.dot + '%', scale: 1, duration: 1.1, ease: 'back.out(1.4)', stagger: 0.1 }, 0.25);

  // leaf scan: sweeping line, then the spots ring up, then the verdict
  const scan = gsap.timeline({ paused: true });
  scan.fromTo('.scanline', { y: 0 }, { y: 213, duration: 1.4, ease: 'turgor' })
    .from('.spot-ring', { scale: 0, autoAlpha: 0, duration: 0.5, ease: 'back.out(2.4)', stagger: 0.18 }, 0.6)
    .from('.scan-result', { y: 10, autoAlpha: 0, duration: 0.6, ease: 'sap' }, '-=0.2')
    .add(() => gsap.to('.scanline', { y: 0, duration: 2.4, ease: 'turgor', repeat: -1, yoyo: true }));
  ScrollTrigger.create({ trigger: '.scanner', start: 'top 80%', once: true, onEnter: () => scan.play() });

  // chat: question, typing dots, answer
  gsap.set(['.bubble.me', '.bubble.typing', '.bubble.bot'], { autoAlpha: 0, y: 12 });
  const chat = gsap.timeline({ scrollTrigger: { trigger: '.chat', start: 'top 75%', once: true } });
  chat.to('.bubble.me', { autoAlpha: 1, y: 0, duration: 0.5, ease: 'sap' })
    .to('.bubble.typing', { autoAlpha: 1, y: 0, duration: 0.4, ease: 'sap' }, '+=0.3')
    .to('.bubble.typing', { autoAlpha: 0, height: 0, paddingTop: 0, paddingBottom: 0, marginTop: -12, duration: 0.3 }, '+=1.1')
    .to('.bubble.bot', { autoAlpha: 1, y: 0, duration: 0.6, ease: 'sap' }, '-=0.1');
}

// ---- dashboard chart: draws in, then morphs between ranges ----
const SERIES = {
  '24h': [[46, 44, 43, 41, 40, 38, 37, 36, 35, 34, 33, 32, 31], [55, 54, 54, 53, 52, 52, 51, 50, 50, 49, 49, 48, 48], [66, 66, 65, 65, 65, 64, 64, 64, 63, 63, 63, 63, 63], [25, 25, 24, 24, 24, 23, 23, 23, 23, 22, 22, 22, 22]],
  '7d': [[52, 49, 45, 41, 38, 64, 60, 55, 50, 45, 40, 35, 31], [60, 58, 56, 54, 52, 51, 50, 49, 49, 48, 48, 48, 48], [48, 46, 72, 70, 69, 68, 67, 66, 65, 64, 64, 63, 63], [30, 29, 28, 28, 27, 26, 26, 25, 24, 24, 23, 22, 22]],
  '30d': [[50, 38, 62, 48, 36, 60, 44, 33, 58, 46, 35, 52, 31], [62, 55, 50, 63, 56, 51, 60, 54, 50, 58, 52, 49, 48], [55, 50, 46, 42, 70, 66, 62, 58, 55, 52, 72, 66, 63], [40, 36, 33, 30, 28, 48, 44, 40, 36, 32, 28, 25, 22]]
};
const pts = (arr) => arr.map((v, i) => `${(i * 900 / (arr.length - 1)).toFixed(1)},${(300 - v * 3).toFixed(1)}`).join(' ');
function dash() {
  const lines = $$('.dl'), head = $('.dl-head'), lasts = $$('[data-last]');
  let range = '24h';
  lines.forEach((l, i) => l.setAttribute('points', pts(SERIES[range][i])));
  const tail = (r) => { const a = SERIES[r][0]; return { cx: 900, cy: 300 - a[a.length - 1] * 3 }; };
  gsap.set(head, { attr: tail(range) });
  const tl = gsap.timeline({ scrollTrigger: { trigger: '.dash-chart', start: 'top 78%', once: true } });
  tl.from(lines, { drawSVG: '0%', duration: 1.6, ease: 'sap', stagger: 0.14 })
    .from(head, { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(2.4)' }, '-=0.5')
    .add(() => gsap.set(lines, { clearProps: 'strokeDasharray,strokeDashoffset' }));
  $$('.seg button').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.range === range) return;
    range = b.dataset.range;
    $$('.seg button').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    lines.forEach((l, i) => gsap.to(l, { attr: { points: pts(SERIES[range][i]) }, duration: reduced ? 0 : 0.9, ease: 'turgor', delay: reduced ? 0 : i * 0.04 }));
    gsap.to(head, { attr: tail(range), duration: reduced ? 0 : 0.9, ease: 'turgor' });
    lasts.forEach((el, i) => { const a = SERIES[range][i]; el.textContent = a[a.length - 1] + '%'; });
  }));
}

// ---- finale: hold to water (the one interactive moment) ----
function finale() {
  const btn = $('.hold'), arc = $('.hold-arc'), label = $('.hold-label'), done = $('.done-msg');
  const FILL_S = 2.2;   // seconds of holding to fully water
  let holding = false, raf = 0, last = 0, lastM = -1;
  gsap.set(arc, { drawSVG: '0%' });
  function apply() {
    const e = gsap.parseEase('turgor')(holdP);
    const d = 0.8 - 0.8 * e;
    plant.setDroop(d); plant.setWet(0.15 + 0.8 * e);
    setTurgorType('finale', d);
    gsap.set(arc, { drawSVG: (holdP * 100).toFixed(1) + '%' });
    gsap.set(flood, { scaleY: e * 0.6 });
    const m = Math.round(18 + 32 * e);
    if (m !== lastM) { lastM = m; finMoistEl.textContent = m; }
  }
  function loop(now) {
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    if (holding) { holdP = Math.min(1, holdP + dt / FILL_S); plant.emitDrops(2); }
    else holdP = Math.max(0, holdP - dt / (FILL_S * 0.8) * (0.4 + holdP));   // eases back, never snaps
    apply();
    if (holdP >= 1 && !holdDone) return complete();
    if (holding || holdP > 0) raf = requestAnimationFrame(loop); else { raf = 0; last = 0; }
  }
  function complete() {
    holdDone = true; holding = false; raf = 0;
    label.textContent = 'Watered';
    done.textContent = 'Watered. Turgor tells you when it needs this again.';
    gsap.from(done, { y: 10, autoAlpha: 0, duration: 0.6, ease: 'sap' });
    gsap.to(btn, { scale: 1.06, duration: 0.25, ease: 'sap', yoyo: true, repeat: 1 });
  }
  const startHold = (e) => {
    if (holdDone) return;
    if (reduced) { holdP = 1; apply(); return complete(); }
    if (e && e.pointerId != null) btn.setPointerCapture(e.pointerId);
    holding = true;
    if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
  };
  const endHold = () => { holding = false; };
  btn.addEventListener('pointerdown', startHold);
  btn.addEventListener('pointerup', endHold);
  btn.addEventListener('pointercancel', endHold);
  btn.addEventListener('lostpointercapture', endHold);
  btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); startHold(); } });
  btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') endHold(); });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());

  if (!reduced) gsap.from(SplitText.create('.finale-title', { type: 'words', mask: 'words', wordsClass: 'w' }).words, { yPercent: 115, duration: DUR.story, ease: 'sap', stagger: STAGGER.words, scrollTrigger: { trigger: '.finale', start: 'top 60%', once: true } });
  setTurgorType('finale', 0.8);
}

// ---- reduced motion: final states, no scroll-driven drives ----
function finalStates() {
  gsap.set('.ring-arc', { drawSVG: '82%' });
  $('.ring-num').textContent = '82';
  $$('.band-row').forEach((row) => {
    gsap.set($('.band', row), { left: row.dataset.l + '%', width: row.dataset.w + '%' });
    gsap.set($('.dot', row), { left: row.dataset.dot + '%' });
  });
  gsap.set('.proj-clip', { attr: { width: 170 } });
  const lines = $$('.dl');
  lines.forEach((l, i) => l.setAttribute('points', pts(SERIES['24h'][i])));
  gsap.set('.dl-head', { attr: { cx: 900, cy: 300 - 31 * 3 } });
  $$('.seg button').forEach((b) => b.addEventListener('click', () => {
    const r = b.dataset.range;
    $$('.seg button').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    lines.forEach((l, i) => l.setAttribute('points', pts(SERIES[r][i])));
    $$('[data-last]').forEach((el, i) => { const a = SERIES[r][i]; el.textContent = a[a.length - 1] + '%'; });
  }));
  $('.typing').style.display = 'none';
}

document.fonts.ready.then(() => {
  if (reduced) {
    finalStates();
    finale();
    plant.setDroop(0.04, true);
    plant.render();
    return;
  }
  intro();
  headings();
  earlyChart();
  kit();
  outputs();
  ai();
  dash();
  finale();
  ScrollTrigger.refresh();
});
