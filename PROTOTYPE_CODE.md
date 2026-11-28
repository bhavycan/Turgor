# Turgor prototype code

> This file replaces `turgor-prototype.zip`. It holds the full source of the live prototype (https://claude.ai/artifact/B2gVdxHKPnfxMqRKoAx2eV).
>
> **Claude Code:** save each code block below to the path in its heading, exactly as written. That recreates the `turgor-prototype/` folder that `PLAN.md` and `ANIMATION_STYLE.md` refer to. It is reference code: port `src/plant.js` to a React Three Fiber component and `src/main.js` to `useGSAP` blocks, as `ANIMATION_STYLE.md` describes.

## How to run the prototype on its own

```bash
cd turgor-prototype
npm init -y
npm i three gsap lenis esbuild
npx esbuild src/main.js --bundle --minify --format=esm --outfile=main.js
npx http-server .    # then open http://localhost:8080
```

What each file does:

- `index.html`, `styles.css`: the landing page markup and styles.
- `src/plant.js`: the procedural 3D tulsi (three.js). `droop` 0 = upright, 1 = wilted.
- `src/main.js`: Lenis + GSAP ScrollTrigger + DrawSVG + SplitText choreography, chart animations, hold to water.

## `turgor-prototype/index.html`

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Turgor: keep every leaf standing</title>
<meta name="description" content="A ₹450 ESP32 sensor kit and an AI that compares your plant with its species, predicts the next watering and reads leaf photos.">
<meta name="theme-color" content="#0F2620">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 26'%3E%3Cpath d='M13 24V11' stroke='%23A8DB8F' stroke-width='2.4' stroke-linecap='round'/%3E%3Cpath d='M13 13C13 6 18 2 24 2c0 7-5 11-11 11z' fill='%23A8DB8F'/%3E%3Cpath d='M13 16c0-6-5-9-11-9 0 6 5 9 11 9z' fill='%236FD3E0'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@50..150,100..900&family=Instrument+Sans:wdth,wght@75..100,400..700&family=Martian+Mono:wdth,wght@75..112.5,300..500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>

<div class="env" aria-hidden="true"><div class="env-glow"></div></div>
<canvas id="gl" aria-hidden="true"></canvas>
<div class="flood" aria-hidden="true"></div>

<nav class="nav">
  <a href="#top" class="brand"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M13 24 V11" stroke="#A8DB8F" stroke-width="2.4" stroke-linecap="round"/><path d="M13 13 C 13 6, 18 2, 24 2 C 24 9, 19 13, 13 13 Z" fill="#A8DB8F"/><path d="M13 16 C 13 10, 8 7, 2 7 C 2 13, 7 16, 13 16 Z" fill="#6FD3E0"/></svg>turgor</a>
  <div class="nav-links">
    <a href="#kit">The kit</a>
    <a href="#ai">How the AI works</a>
    <a href="#dash">Dashboard</a>
    <a href="#dash" class="btn btn-accent">Open the dashboard</a>
  </div>
</nav>

<main id="main" tabindex="-1">

<section class="hero" id="top">
  <div class="hero-pin">
    <div class="hero-copy">
      <h1 class="hero-title turgid-type" data-turgor="hero">Keep every leaf standing.</h1>
      <p class="lede">Turgor is the water pressure inside a plant's cells. It holds the leaves up. When the soil dries, it falls, and so do they. A small sensor kit on your ESP32 watches the soil, air and light, and tells you what your plant needs before it wilts.</p>
      <p class="lede-short">A ₹450 ESP32 kit that tells you what your plant needs before it wilts.</p>
      <div class="cta-row">
        <a href="#dash" class="btn btn-accent btn-lg">Open the dashboard</a>
        <a href="#kit" class="btn btn-ghost btn-lg">See the ₹450 kit</a>
      </div>
    </div>
    <div class="hero-hud" aria-live="off">
      <div class="chip chip-moist">
        <div class="vbar"><i data-bind="moist-bar"></i></div>
        <div><div class="chip-label">Soil moisture</div><div class="reading moist"><span data-bind="moist">12</span>%</div></div>
      </div>
      <div class="chip chip-state"><div class="chip-label">Plant</div><div class="state-word" data-bind="state">Wilting</div></div>
    </div>
    <div class="scroll-cue" aria-hidden="true"><span>Scroll down to water it</span><svg width="14" height="22" viewBox="0 0 14 22"><path d="M7 1v18M1 14l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
  </div>
</section>

<section class="paper" id="early">
  <div class="wrap">
    <div class="split-head">
      <h2 class="h2 reveal-words">Your plant shows thirst late. The soil shows it early.</h2>
      <p class="paper-lede">Leaves droop only after turgor has already dropped. Soil moisture starts falling days before that. Turgor watches the fall and warns you while the plant still looks fine.</p>
    </div>
    <figure class="early-chart">
      <svg viewBox="0 0 1000 400" role="img" aria-labelledby="earlyTitle">
        <title id="earlyTitle">Over five days soil moisture falls steadily from 55 to 15 percent. Visible leaf droop stays flat until day four and a half. Turgor alerts at day two and a half, when moisture crosses the 30 percent dry line, about two days before you would notice the leaves.</title>
        <g class="grid" stroke="#C9D6CC" stroke-width="1">
          <line x1="60" y1="80" x2="980" y2="80"/><line x1="60" y1="140" x2="980" y2="140"/><line x1="60" y1="200" x2="980" y2="200"/><line x1="60" y1="260" x2="980" y2="260"/><line x1="60" y1="340" x2="980" y2="340"/>
        </g>
        <rect class="gap-band" x="405" y="80" width="460" height="260" fill="#FF6B8E" opacity="0.13"/>
        <line class="dry-line" x1="60" y1="200" x2="980" y2="200" stroke="#C2185B" stroke-width="2" stroke-dasharray="6 8"/>
        <text class="dry-label" x="64" y="222" fill="#C2185B" font-size="18">Dry line, 30%</text>
        <path class="line-moist" d="M60 92 C 180 110, 300 160, 405 200 S 680 270, 980 312" fill="none" stroke="#0B7285" stroke-width="5" stroke-linecap="round"/>
        <path class="line-droop" d="M60 330 L 640 328 C 740 326, 800 300, 865 250 S 940 150, 980 118" fill="none" stroke="#8A6A32" stroke-width="4" stroke-linecap="round"/>
        <g class="mark mark-alert"><line x1="405" y1="48" x2="405" y2="186" stroke="#C2185B" stroke-width="1.5"/><circle cx="405" cy="200" r="11" fill="#E8EFE6" stroke="#C2185B" stroke-width="4"/><text x="417" y="44" fill="#0F2620" font-size="20" font-weight="600">Turgor alerts</text></g>
        <g class="mark mark-notice"><line x1="865" y1="48" x2="865" y2="236" stroke="#8A6A32" stroke-width="1.5"/><circle cx="865" cy="250" r="11" fill="#E8EFE6" stroke="#8A6A32" stroke-width="4"/><text x="853" y="44" text-anchor="end" fill="#0F2620" font-size="20" font-weight="600">You'd notice</text></g>
        <text class="gap-label" x="635" y="300" text-anchor="middle" fill="#C2185B" font-size="20" font-weight="700">About 2 days earlier</text>
        <g fill="#2C5446" font-size="16"><text x="60" y="372">Day 1</text><text x="290" y="372" text-anchor="middle">Day 2</text><text x="520" y="372" text-anchor="middle">Day 3</text><text x="750" y="372" text-anchor="middle">Day 4</text><text x="980" y="372" text-anchor="end">Day 5</text></g>
      </svg>
      <figcaption class="legend"><span><i style="background:#0B7285"></i>Soil moisture</span><span><i style="background:#8A6A32"></i>Leaf droop you can see</span></figcaption>
    </figure>
  </div>
</section>

<section class="kit" id="kit">
  <div class="wrap kit-grid">
    <div>
      <h2 class="h2 reveal-words">Four sensors. One ESP32. About ₹450.</h2>
      <p class="muted kit-note">Two sensors share the same two I2C pins. The soil probe sits on an ADC1 pin, so it keeps working while Wi-Fi is on.</p>
    </div>
    <div class="table-scroll">
      <table class="kit-table">
        <thead><tr><th>ESP32 pin</th><th>Sensor</th><th>What it reads</th><th class="num">Price</th></tr></thead>
        <tbody>
          <tr><td class="pin" style="color:#6FD3E0">GPIO 34</td><td>Capacitive soil moisture v2.0</td><td class="muted">Water in the root zone</td><td class="num">₹<span data-count="50">50</span>–90</td></tr>
          <tr><td class="pin" style="color:#B9A6FF">GPIO 21, 22</td><td>AHT10</td><td class="muted">Air temperature and humidity</td><td class="num">₹<span data-count="100">100</span>–120</td></tr>
          <tr><td class="pin" style="color:#F2C14E">GPIO 21, 22</td><td>BH1750</td><td class="muted">Light in lux, and daily light hours</td><td class="num">₹<span data-count="90">90</span>–140</td></tr>
          <tr><td class="pin" style="color:#D9A47A">GPIO 4</td><td>DS18B20 waterproof probe</td><td class="muted">Root temperature</td><td class="num">₹<span data-count="80">80</span>–120</td></tr>
          <tr><td class="pin" style="color:#8FAA9C">3V3, GND</td><td>Wires and a 4.7 kΩ resistor</td><td class="muted">Pull-up for the probe</td><td class="num">₹<span data-count="30">30</span>–50</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</section>

<section class="outputs">
  <div class="wrap">
    <h2 class="h2 reveal-words narrow">Readings in. One clear answer out.</h2>
    <div class="out-row">
      <article class="panel score-panel">
        <svg class="ring" viewBox="0 0 120 120" role="img" aria-label="Health score 82 of 100">
          <circle cx="60" cy="60" r="50" fill="none" stroke="#2C5446" stroke-width="10"/>
          <circle class="ring-arc" cx="60" cy="60" r="50" fill="none" stroke="#7FE0B0" stroke-width="10" stroke-linecap="round" transform="rotate(-90 60 60)"/>
          <text x="60" y="71" text-anchor="middle" class="ring-num" data-count="82">0</text>
        </svg>
        <h3 class="h3">Health score</h3>
        <p class="muted">Every reading is checked against your plant's own species range. The score drops for the one thing that's off, and names it.</p>
      </article>
      <article class="panel forecast-panel">
        <div class="forecast-copy">
          <h3 class="h3">Next watering in about 2 days</h3>
          <p class="muted">Turgor learns how fast this pot dries in this spot, then projects the curve forward to the moment it crosses your plant's dry line.</p>
        </div>
        <svg class="forecast" viewBox="0 0 420 180" role="img" aria-label="Soil moisture falling from 52 percent toward the 30 percent dry line, crossing it on Thursday evening">
          <defs><clipPath id="projClip"><rect class="proj-clip" x="252" y="0" width="0" height="180"/></clipPath></defs>
          <line x1="0" y1="128" x2="420" y2="128" stroke="#FF6B8E" stroke-width="1.5" stroke-dasharray="4 6"/>
          <text x="0" y="148" fill="#FF6B8E" font-size="13">Dry line, 30%</text>
          <path class="fc-past" d="M0 30 L18 22 C 60 30, 120 52, 170 66 C 200 74, 230 82, 252 88" fill="none" stroke="#6FD3E0" stroke-width="3" stroke-linecap="round"/>
          <path clip-path="url(#projClip)" d="M252 88 C 290 99, 330 114, 372 128" fill="none" stroke="#6FD3E0" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round"/>
          <circle class="fc-now" cx="252" cy="88" r="6" fill="#6FD3E0"/>
          <circle class="fc-target" cx="372" cy="128" r="7" fill="none" stroke="#FF6B8E" stroke-width="2.5"/>
          <circle class="fc-ping" cx="372" cy="128" r="7" fill="none" stroke="#FF6B8E" stroke-width="1.5"/>
          <text x="252" y="164" text-anchor="middle" fill="#A9C2B5" font-size="13">Now</text>
          <text x="372" y="164" text-anchor="middle" fill="#E8EFE6" font-size="13">Thu evening</text>
        </svg>
      </article>
    </div>
    <div class="panel alerts-panel">
      <h3 class="h3 small">Alerts that say what to do</h3>
      <ul class="alerts">
        <li><b style="color:#6FD3E0">Tulsi</b> is at 31%. Water it this evening.</li>
        <li><b style="color:#F2C14E">Money plant</b> got 2 hours of good light today. Move it closer to the window.</li>
        <li><b style="color:#B9A6FF">Aloe</b> soil has been wet for 3 days. Skip the next watering.</li>
      </ul>
    </div>
  </div>
</section>

<section class="ai" id="ai">
  <div class="wrap">
    <h2 class="h2 reveal-words narrow">The AI compares your plant with what it should be.</h2>
    <div class="ai-row">
      <article class="panel dark">
        <h3 class="h3">1. Against its species</h3>
        <p class="muted small-p">Ideal ranges per species come from Open Plantbook. The dot is today. The band is where tulsi likes to live.</p>
        <div class="bands">
          <div class="band-row" data-l="30" data-w="35" data-dot="31" style="--c:#6FD3E0"><div class="band-top"><span>Soil moisture</span><span class="reading">31%</span></div><div class="track"><i class="band"></i><b class="dot"></b></div></div>
          <div class="band-row" data-l="22" data-w="48" data-dot="44" style="--c:#F2C14E"><div class="band-top"><span>Light</span><span class="reading">3,200 lx</span></div><div class="track"><i class="band"></i><b class="dot"></b></div></div>
          <div class="band-row" data-l="38" data-w="40" data-dot="58" style="--c:#F59E6B"><div class="band-top"><span>Air temperature</span><span class="reading">27 °C</span></div><div class="track"><i class="band"></i><b class="dot"></b></div></div>
          <div class="band-row" data-l="40" data-w="35" data-dot="58" style="--c:#B9A6FF"><div class="band-top"><span>Air humidity</span><span class="reading">58%</span></div><div class="track"><i class="band"></i><b class="dot"></b></div></div>
        </div>
      </article>
      <article class="panel dark">
        <h3 class="h3">2. From a leaf photo</h3>
        <p class="muted small-p">A model trained on PlantVillage and PlantDoc leaf images looks for spots, blight and mildew.</p>
        <div class="scanner">
          <svg viewBox="0 0 220 140" aria-hidden="true"><path d="M10 70 C 50 8, 150 0, 210 70 C 150 132, 50 128, 10 70 Z" fill="#7CB86E"/><path d="M14 70 C 80 66, 150 66, 206 70" stroke="#4E8A4C" stroke-width="2.5" fill="none"/><path d="M60 69 L80 42 M100 68 L118 38 M140 68 L156 44 M80 70 L98 98 M120 70 L136 100" stroke="#5C9A58" stroke-width="1.5" fill="none"/><circle cx="78" cy="48" r="9" fill="#6B4A2A"/><circle cx="78" cy="48" r="4" fill="#3A2A21"/><circle cx="126" cy="92" r="7" fill="#6B4A2A"/><circle cx="150" cy="54" r="5" fill="#8A6A32"/>
            <circle class="spot-ring" cx="78" cy="48" r="15" fill="none" stroke="#FF6B8E" stroke-width="2"/><circle class="spot-ring" cx="126" cy="92" r="13" fill="none" stroke="#FF6B8E" stroke-width="2"/><circle class="spot-ring" cx="150" cy="54" r="11" fill="none" stroke="#FF6B8E" stroke-width="2"/></svg>
          <div class="scanline"></div>
        </div>
        <div class="scan-result"><span>Early blight, likely</span><span class="reading small">3 spots, lower leaves</span></div>
      </article>
      <article class="panel dark chat">
        <h3 class="h3">3. Ask the plant doctor</h3>
        <p class="muted small-p">A language model reads the last 7 days of sensor data and the leaf scan, then answers in plain words.</p>
        <div class="bubble me">Why are the lower leaves yellow?</div>
        <div class="bubble typing" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="bubble bot">The soil stayed above 60% for four days after Sunday's watering, and the roots run cool at 21 °C. That points to overwatering. Let it dry to 35% before you water again.</div>
      </article>
    </div>
  </div>
</section>

<section class="dash" id="dash">
  <div class="wrap">
    <div class="dash-head">
      <h2 class="h2 reveal-words narrow">Every pot, one screen.</h2>
      <div class="seg" role="group" aria-label="Time range">
        <button type="button" class="on" data-range="24h" aria-pressed="true">24 hours</button>
        <button type="button" data-range="7d" aria-pressed="false">7 days</button>
        <button type="button" data-range="30d" aria-pressed="false">30 days</button>
      </div>
    </div>
    <div class="panel dash-chart">
      <svg viewBox="0 0 900 300" role="img" aria-label="Soil moisture lines for tulsi, money plant, aloe vera and snake plant, with tulsi's dry line at 30 percent">
        <g stroke="#1D4034" stroke-width="1"><line x1="0" y1="60" x2="900" y2="60"/><line x1="0" y1="120" x2="900" y2="120"/><line x1="0" y1="180" x2="900" y2="180"/><line x1="0" y1="240" x2="900" y2="240"/></g>
        <line x1="0" y1="210" x2="900" y2="210" stroke="#FF6B8E" stroke-width="1.4" stroke-dasharray="4 7"/>
        <text x="896" y="200" text-anchor="end" fill="#FF6B8E" font-size="13" paint-order="stroke" stroke="#163329" stroke-width="6" stroke-linejoin="round">Tulsi dry line</text>
        <polyline class="dl" data-i="0" fill="none" stroke="#6FD3E0" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>
        <polyline class="dl" data-i="1" fill="none" stroke="#F2C14E" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
        <polyline class="dl" data-i="2" fill="none" stroke="#B9A6FF" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
        <polyline class="dl" data-i="3" fill="none" stroke="#D9A47A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
        <circle class="dl-head" data-i="0" r="6" fill="#6FD3E0"/>
      </svg>
      <div class="legend dark-legend"><span><i style="background:#6FD3E0"></i>Tulsi <b class="reading" data-last="0">31%</b></span><span><i style="background:#F2C14E"></i>Money plant <b class="reading" data-last="1">48%</b></span><span><i style="background:#B9A6FF"></i>Aloe vera <b class="reading" data-last="2">63%</b></span><span><i style="background:#D9A47A"></i>Snake plant <b class="reading" data-last="3">22%</b></span></div>
    </div>
  </div>
</section>

<section class="finale" id="water">
  <div class="wrap finale-grid">
    <div class="finale-copy">
      <h2 class="finale-title turgid-type" data-turgor="finale">Plug in the kit. Meet your plant.</h2>
      <p class="muted">It got thirsty while you were reading. Flash the ESP32, pick your plant's species, and the first reading shows up in under a minute.</p>
      <div class="hold-wrap">
        <button type="button" class="hold" aria-describedby="holdHint">
          <svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="84" fill="none" stroke="#2C5446" stroke-width="4"/><circle class="hold-arc" cx="90" cy="90" r="84" fill="none" stroke="#6FD3E0" stroke-width="4" stroke-linecap="round" transform="rotate(-90 90 90)"/></svg>
          <span class="hold-label">Hold to water</span>
        </button>
        <p id="holdHint" class="hold-hint">Press and hold. Soil moisture <b class="reading" data-bind="finale-moist">18</b>%</p>
      </div>
      <p class="done-msg" aria-live="polite"></p>
    </div>
  </div>
</section>
</main>

<footer class="foot">
  <div class="wrap foot-row">
    <span>Turgor is a student project concept. Readings shown are sample data.</span>
    <span>Species ranges from Open Plantbook. Leaf model trained on PlantVillage and PlantDoc.</span>
  </div>
</footer>

<script type="module" src="main.js"></script>
</body>
</html>
```

## `turgor-prototype/styles.css`

```css
:root{
  --canvas:#0F2620;--panel:#163329;--panel-2:#1D4034;--line:#2C5446;--line-strong:#4E7565;
  --text:#E8EFE6;--text-2:#A9C2B5;--text-3:#8FAA9C;--accent:#FF6B8E;--accent-ink:#C2185B;--paper:#E8EFE6;
  --moisture:#6FD3E0;--light:#F2C14E;--air-temp:#F59E6B;--humidity:#B9A6FF;--soil-temp:#D9A47A;--ok:#7FE0B0;
  --ease-sap:cubic-bezier(.22,1,.36,1);      /* settle: things arriving */
  --ease-turgor:cubic-bezier(.65,0,.35,1);   /* inflate/deflate: state changes */
  --dur-1:.18s;--dur-2:.45s;--dur-3:.9s;
  --wdth:58;--wght:300;
}
*{box-sizing:border-box}
html{overflow-x:hidden;overflow-x:clip;background:var(--canvas)}
body{margin:0;overflow-x:hidden;overflow-x:clip;background:var(--canvas);color:var(--text);font-family:'Instrument Sans',system-ui,sans-serif;font-size:17px;line-height:1.55;-webkit-font-smoothing:antialiased}
html.lenis,html.lenis body{height:auto}
.lenis.lenis-smooth{scroll-behavior:auto!important}
.lenis.lenis-stopped{overflow:hidden}
a{color:inherit}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:6px}
.skip{position:absolute;left:-999px;top:8px;z-index:50;background:var(--accent);color:var(--canvas);padding:10px 16px;border-radius:999px}
.skip:focus{left:12px}
main{display:block;outline:none}
.wrap{max-width:1280px;margin:0 auto;padding:0 32px}
.reading{font-family:'Martian Mono',ui-monospace,monospace;font-weight:400;font-variant-numeric:tabular-nums}
.muted{color:var(--text-2)}

/* environment: one fixed layer behind everything */
.env{position:fixed;inset:0;z-index:0;pointer-events:none}
.env-glow{position:absolute;width:62vmax;height:62vmax;right:-8vmax;top:50%;margin-top:-31vmax;border-radius:50%;background:radial-gradient(circle at 50% 50%,#1B4033 0%,#163329 38%,rgba(15,38,32,0) 70%);animation:drift 64s ease-in-out infinite alternate;animation-delay:-20s}
@keyframes drift{from{transform:translate3d(0,-4vh,0) scale(1)}to{transform:translate3d(-6vw,5vh,0) scale(1.08)}}
#gl{position:fixed;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;opacity:1;transition:opacity .6s var(--ease-sap)}
.flood{position:fixed;left:0;right:0;bottom:0;height:100vh;z-index:0;pointer-events:none;background:linear-gradient(to top,rgba(111,211,224,.18) 0%,rgba(111,211,224,.07) 55%,rgba(111,211,224,0) 100%);transform-origin:50% 100%;transform:scaleY(0)}
main,.nav,.foot{position:relative;z-index:2}

/* nav */
.nav{position:fixed;top:0;left:0;right:0;z-index:20;display:flex;flex-wrap:wrap;gap:12px 28px;align-items:center;justify-content:space-between;padding:18px 32px;transition:background-color .4s var(--ease-sap),transform .5s var(--ease-sap)}
.nav.scrolled{background:rgba(15,38,32,.82);backdrop-filter:blur(12px)}
.nav.hide{transform:translateY(-110%)}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;font-family:'Anybody',sans-serif;font-size:24px;font-weight:700;letter-spacing:-.02em}
.nav-links{display:flex;flex-wrap:wrap;gap:8px 26px;align-items:center;font-size:15px}
.nav-links a:not(.btn){text-decoration:none;color:var(--text-2);transition:color var(--dur-1)}
.nav-links a:not(.btn):hover{color:var(--text)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:600;font:inherit;font-weight:600;cursor:pointer;border:0;transition:transform var(--dur-2) var(--ease-sap),background-color var(--dur-1),border-color var(--dur-1)}
.btn-accent{background:var(--accent);color:var(--canvas)}
.btn-accent:hover{background:#FF8AA6}
.btn-ghost{border:1.5px solid var(--line-strong);color:var(--text)}
.btn-ghost:hover{border-color:var(--text-2)}
.btn-lg{padding:15px 26px;font-size:17px}

/* hero (pinned; scroll waters the plant) */
.hero{height:300vh;position:relative}
.hero-pin{position:sticky;top:0;height:100vh;display:flex;align-items:center;max-width:1280px;margin:0 auto;padding:96px 32px 48px}
.hero-copy{width:min(620px,52%)}
.turgid-type{font-family:'Anybody',sans-serif;font-variation-settings:"wdth" var(--wdth);font-weight:var(--wght);line-height:.92;margin:0;letter-spacing:calc((var(--wdth) - 58) * -0.0006em)}
.hero-title{font-size:clamp(56px,8.4vw,124px);max-width:9.4ch}
.lede{margin:30px 0 0;max-width:46ch;color:var(--text-2);font-size:19px}
.lede-short{display:none}
.cta-row{margin-top:34px;display:flex;flex-wrap:wrap;gap:14px}
.hero-hud{position:absolute;right:32px;bottom:56px;display:flex;flex-direction:column;gap:12px;align-items:flex-end}
.chip{background:rgba(22,51,41,.82);backdrop-filter:blur(10px);border:1px solid var(--line);border-radius:16px;padding:12px 16px;display:flex;gap:12px;align-items:center}
.chip-label{font-size:13px;color:var(--text-2)}
.reading.moist{font-size:28px;color:var(--moisture);line-height:1.2}
.vbar{width:8px;height:52px;border-radius:4px;background:#24456E;overflow:hidden;display:flex;align-items:flex-end}
.vbar i{display:block;width:100%;height:100%;background:var(--moisture);transform-origin:50% 100%;transform:scaleY(.12)}
.state-word{font-family:'Anybody',sans-serif;font-size:22px;font-weight:700}
.scroll-cue{position:absolute;left:32px;bottom:28px;display:flex;gap:10px;align-items:center;color:var(--text-3);font-size:14px}
.scroll-cue svg{animation:cue 2.4s var(--ease-turgor) infinite;animation-delay:-.6s}
@keyframes cue{0%,100%{transform:translateY(0)}50%{transform:translateY(6px)}}

/* type */
.h2{font-family:'Anybody',sans-serif;font-size:clamp(40px,5vw,72px);line-height:1;letter-spacing:-.03em;font-weight:700;margin:0}
.h2.narrow{max-width:16ch}
.h3{font-family:'Anybody',sans-serif;font-size:26px;line-height:1.1;font-weight:700;margin:0}
.h3.small{font-size:22px}
.w-mask{padding-bottom:.16em;margin-bottom:-.16em}

/* paper section */
.paper{background:var(--paper);color:var(--canvas);padding:120px 0}
.split-head{display:flex;flex-wrap:wrap;gap:24px 64px;align-items:flex-end;justify-content:space-between}
.split-head .h2{max-width:14ch}
.paper-lede{margin:0;max-width:40ch;color:#2C5446;font-size:18px}
.early-chart{margin:56px 0 0}
.early-chart svg{width:100%;height:auto;display:block;font-family:'Instrument Sans',sans-serif}
.legend{margin-top:14px;display:flex;flex-wrap:wrap;gap:8px 24px;font-size:14px;color:#2C5446}
.legend i{display:inline-block;width:16px;height:4px;border-radius:2px;margin-right:8px;vertical-align:middle}
.dark-legend{color:var(--text-2)}
.dark-legend b{font-weight:400;margin-left:6px;color:var(--text)}

/* kit */
.kit{background:var(--canvas);padding:120px 0}
.kit-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:56px}
.kit-note{margin:22px 0 0;max-width:38ch}
.table-scroll{overflow-x:auto}
.kit-table{width:100%;border-collapse:collapse;min-width:560px;font-size:16px}
.kit-table th{text-align:left;font-weight:500;font-size:14px;color:var(--text-3);padding:0 16px 14px 0}
.kit-table td{padding:18px 16px 18px 0;border-top:1px solid var(--line)}
.kit-table tr:last-child td{border-bottom:1px solid var(--line)}
.kit-table td:nth-child(2){font-weight:600}
.pin,.num{font-family:'Martian Mono',monospace;font-size:15px}
.num{text-align:right;padding-right:0!important}

/* outputs */
.outputs{background:var(--canvas);padding:0 0 120px}
.outputs .h2{margin-bottom:40px}
.out-row{display:flex;flex-wrap:wrap;gap:20px}
.panel{background:var(--panel);border-radius:28px;padding:32px}
.panel.dark{background:var(--canvas)}
.score-panel{flex:1 1 300px;display:flex;flex-direction:column;gap:18px}
.ring{width:132px;height:132px}
.ring-num{fill:var(--text);font-family:'Martian Mono',monospace;font-size:30px}
.forecast-panel{flex:2 1 620px;display:flex;flex-wrap:wrap;gap:28px}
.forecast-copy{flex:1 1 260px}
.forecast-copy p{max-width:34ch}
.forecast{flex:1 1 360px;min-width:0;height:auto;font-family:'Instrument Sans',sans-serif}
.fc-ping{transform-box:fill-box;transform-origin:center;animation:ping 2.8s var(--ease-sap) infinite;animation-delay:-1s}
@keyframes ping{from{transform:scale(1);opacity:.9}to{transform:scale(3.2);opacity:0}}
.alerts-panel{margin-top:20px;background:var(--panel-2);display:flex;flex-wrap:wrap;gap:16px 40px;align-items:center;padding:26px 32px}
.alerts{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:12px;flex:1 1 520px}
.alerts li{background:var(--canvas);border-radius:999px;padding:10px 18px;font-size:15px}
.alerts b{font-weight:600}

/* ai */
.ai{background:var(--panel);padding:120px 0}
.ai-row{margin-top:56px;display:flex;flex-wrap:wrap;gap:24px}
.ai-row .panel{flex:1 1 360px;min-width:0}
.small-p{font-size:16px;margin:10px 0 24px}
.bands{display:flex;flex-direction:column;gap:18px;font-size:14px}
.band-top{display:flex;justify-content:space-between}
.band-top .reading{color:var(--c)}
.track{margin-top:8px;height:10px;border-radius:5px;background:var(--panel-2);position:relative}
.track .band{position:absolute;top:0;bottom:0;border-radius:5px;background:var(--line);transform-origin:0 50%}
.track .dot{position:absolute;top:-4px;left:0;width:18px;height:18px;margin-left:-9px;border-radius:50%;background:var(--c);border:3px solid var(--canvas)}
.scanner{position:relative;height:216px;border-radius:18px;background:var(--panel-2);overflow:hidden;display:flex;align-items:center;justify-content:center}
.scanner svg{width:260px;height:auto}
.scanline{position:absolute;left:0;right:0;top:0;height:3px;background:var(--accent);box-shadow:0 0 18px 2px rgba(255,107,142,.55)}
.spot-ring{transform-box:fill-box;transform-origin:center}
.scan-result{margin-top:18px;display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;font-weight:600}
.scan-result .small{font-size:14px;color:var(--text-2);font-weight:400}
.chat{display:flex;flex-direction:column;gap:12px}
.chat .small-p{margin-bottom:10px}
.bubble{border-radius:18px;padding:12px 16px;font-size:15px;max-width:88%}
.bubble.me{align-self:flex-end;background:var(--line);border-bottom-right-radius:4px}
.bubble.bot{align-self:flex-start;background:var(--paper);color:var(--canvas);border-bottom-left-radius:4px}
.bubble.typing{align-self:flex-start;background:var(--paper);display:flex;gap:5px;padding:14px 16px}
.bubble.typing i{width:7px;height:7px;border-radius:50%;background:#4E7565;animation:dot 1s var(--ease-turgor) infinite}
.bubble.typing i:nth-child(2){animation-delay:.15s}.bubble.typing i:nth-child(3){animation-delay:.3s}
@keyframes dot{0%,100%{transform:translateY(0);opacity:.5}50%{transform:translateY(-4px);opacity:1}}

/* dashboard preview */
.dash{background:var(--canvas);padding:120px 0}
.dash-head{display:flex;flex-wrap:wrap;gap:20px;justify-content:space-between;align-items:flex-end;margin-bottom:28px}
.seg{display:flex;gap:4px;background:var(--panel);border-radius:999px;padding:4px}
.seg button{font:inherit;font-size:14px;border:0;border-radius:999px;padding:9px 16px;min-height:40px;background:transparent;color:var(--text-2);cursor:pointer;transition:background-color var(--dur-2) var(--ease-sap),color var(--dur-1)}
.seg button.on{background:var(--line);color:var(--text)}
.dash-chart svg{width:100%;height:auto;display:block;font-family:'Instrument Sans',sans-serif;overflow:visible}

/* finale with hold-to-water */
.finale{min-height:100vh;display:flex;align-items:center;padding:120px 0}
.finale-grid{width:100%}
.finale-copy{width:min(600px,52%)}
.finale-title{font-size:clamp(48px,6.4vw,96px);max-width:10ch}
.finale-copy>p{margin:26px 0 0;max-width:42ch}
.hold-wrap{margin-top:40px;display:flex;align-items:center;gap:24px;flex-wrap:wrap}
.hold{position:relative;width:180px;height:180px;border-radius:50%;border:0;background:var(--accent);color:var(--canvas);cursor:pointer;padding:0;touch-action:none;-webkit-user-select:none;user-select:none;transition:transform var(--dur-2) var(--ease-sap)}
.hold:active{transform:scale(.96)}
.hold svg{position:absolute;inset:-14px;width:208px;height:208px;pointer-events:none}
.hold-label{font-family:'Anybody',sans-serif;font-size:22px;font-weight:700}
.hold-hint{margin:0;color:var(--text-3);font-size:15px}
.hold-hint b{color:var(--moisture);font-weight:400}
.done-msg{min-height:1.6em;margin:22px 0 0;font-weight:600;color:var(--ok)}

.foot{border-top:1px solid var(--line);background:var(--canvas)}
.foot-row{display:flex;flex-wrap:wrap;gap:12px 32px;justify-content:space-between;padding-top:28px;padding-bottom:28px;font-size:14px;color:var(--text-3)}

@media (pointer:coarse){.btn,.seg button{min-height:44px}}
@media (max-width:900px){
  .kit-grid{grid-template-columns:1fr}
  .hero-copy,.finale-copy{width:100%}
  .hero-pin{align-items:flex-start;padding-top:96px}
  .hero-title{font-size:clamp(44px,12vw,84px)}
  .lede{font-size:17px}
  .hero-hud{left:20px;right:auto;bottom:24px;flex-direction:row;align-items:flex-end}
  .scroll-cue{display:none}
  .wrap,.hero-pin{padding-left:20px;padding-right:20px}
  .nav{padding:14px 20px}
  .nav-links a:not(.btn){display:none}
  .finale{align-items:flex-start}
}
@media (max-width:600px){
  .hero .lede,.hero .btn-ghost,.chip-state{display:none}
  .lede-short{display:block;margin:18px 0 0;color:var(--text-2);font-size:17px;max-width:30ch}
  .cta-row{margin-top:22px}
  .hero-hud{bottom:20px}
  .chip{padding:10px 12px}
  .reading.moist{font-size:22px}
}
@media (max-height:620px) and (min-width:901px){.hero-hud{display:none}}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation:none!important;transition:none!important}
  .hero{height:auto}
  .hero-pin{position:relative;height:auto;min-height:100vh}
}
body.paused *,body.paused *::before,body.paused *::after{animation-play-state:paused!important}
```

## `turgor-prototype/src/plant.js`

```js
// Turgor 3D plant: a procedural tulsi whose posture follows soil moisture.
// droop 0 = fully turgid (leaves up), 1 = wilted (leaves hang, stem bends, colour fades).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

function leafTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f6fff2'; g.fillRect(0, 0, 512, 256);
  // soft darker edge toward the margin
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#d9ead2'); grd.addColorStop(0.5, '#ffffff'); grd.addColorStop(1, '#d9ead2');
  g.globalAlpha = 0.55; g.fillStyle = grd; g.fillRect(0, 0, 512, 256); g.globalAlpha = 1;
  // midrib along the length (u axis)
  g.strokeStyle = '#c3d9b9'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 128); g.quadraticCurveTo(256, 124, 505, 128); g.stroke();
  // lateral veins
  g.strokeStyle = '#d3e5cb'; g.lineWidth = 3;
  for (let i = 1; i < 9; i++) {
    const x = i * 54;
    g.beginPath(); g.moveTo(x, 127); g.quadraticCurveTo(x + 40, 80, x + 70, 18); g.stroke();
    g.beginPath(); g.moveTo(x, 129); g.quadraticCurveTo(x + 40, 176, x + 70, 238); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function soilTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const v = 150 + Math.floor(rnd() * 105);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(4,14,11,0.85)'); grd.addColorStop(0.55, 'rgba(4,14,11,0.35)'); grd.addColorStop(1, 'rgba(4,14,11,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Leaf: length along +X (base at origin), width along Z, cupped upward (+Y).
function leafGeometry() {
  const geo = new THREE.PlaneGeometry(1, 1, 24, 8);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;           // 0..1 along length
    const v = p.getY(i);                 // -0.5..0.5 across
    const w = 0.46 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.85) + 0.012;
    const z = v * w;
    const y = 1.5 * z * z + 0.06 * u;    // cup + slight lift
    p.setXYZ(i, u, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createPlant(canvas, { reduced = false, center = false, preserve = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: preserve });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  camera.position.set(0, 2.05, 8.6);
  const lookY = 1.6;
  camera.lookAt(0, lookY, 0);

  scene.add(new THREE.HemisphereLight(0xe4f7ea, 0x0f2620, 0.85));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.6); key.position.set(3.2, 5.5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x6fd3e0, 2.2); rim.position.set(-4.5, 3.2, -3.5); scene.add(rim);
  const back = new THREE.DirectionalLight(0xff6b8e, 0.55); back.position.set(3, 1.5, -4); scene.add(back);

  const root = new THREE.Group();          // whole specimen (pot + plant), moved for layout
  const spin = new THREE.Group();          // turns with pointer + idle
  root.add(spin);
  scene.add(root);

  // contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; root.add(shadow);

  // pot: glazed pale ceramic so it reads on the dark canvas
  const potPts = [[0, 0], [0.5, 0], [0.55, 0.035], [0.66, 0.84], [0.715, 0.88], [0.72, 0.97], [0.69, 0.99], [0.64, 0.97], [0.61, 0.9], [0.0, 0.9]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 72),
    new THREE.MeshPhysicalMaterial({ color: 0xdde6da, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.25 }));
  spin.add(pot);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.632, 0.012, 8, 96),
    new THREE.MeshStandardMaterial({ color: 0x2c5446, roughness: 0.5 }));
  band.rotation.x = Math.PI / 2; band.position.y = 0.62; band.scale.set(1, 1, 1); spin.add(band);

  // soil darkens as it gets wet
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x6b5240, roughness: 1, map: soilTexture() });
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.615, 48), soilMat);
  soil.rotation.x = -Math.PI / 2; soil.position.y = 0.905; spin.add(soil);
  const soilDry = new THREE.Color(0x7a5e48), soilWet = new THREE.Color(0x2b1d15);

  // capacitive moisture probe + cable
  const probe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.022), new THREE.MeshStandardMaterial({ color: 0x24456e, roughness: 0.45, metalness: 0.1 }));
  probe.position.set(0.33, 1.02, 0.18); probe.rotation.y = -0.5; spin.add(probe);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.01), new THREE.MeshBasicMaterial({ color: 0x6fd3e0 }));
  led.position.set(0, 0.2, 0.014); probe.add(led);
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.36, 1.28, 0.16), new THREE.Vector3(0.52, 1.42, 0.05), new THREE.Vector3(0.86, 1.2, -0.2), new THREE.Vector3(0.98, 0.55, -0.35), new THREE.Vector3(1.15, 0.02, -0.5)]);
  spin.add(new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 48, 0.012, 6), new THREE.MeshStandardMaterial({ color: 0x8faa9c, roughness: 0.6 })));

  // stem (rebuilt when droop changes)
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5f8f4e, roughness: 0.6 });
  const stem = new THREE.Mesh(new THREE.BufferGeometry(), stemMat);
  spin.add(stem);
  let curve = null;
  function buildStem(d) {
    const bend = d * d * 0.9 + d * 0.15;
    curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.88, 0),
      new THREE.Vector3(0.01, 1.45, 0),
      new THREE.Vector3(bend * 0.28, 2.1, 0.03),
      new THREE.Vector3(bend * 0.72, 2.72 - bend * 0.22, 0.06),
      new THREE.Vector3(bend * 1.05, 3.08 - bend * 0.62, 0.08)
    ]);
    const segs = 56, radial = 10;
    const geo = new THREE.TubeGeometry(curve, segs, 0.05, radial, false);
    const pos = geo.attributes.position;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, c = curve.getPointAt(t), k = 1 - 0.68 * t;
      for (let j = 0; j <= radial; j++) {
        const idx = i * (radial + 1) + j;
        pos.setXYZ(idx, c.x + (pos.getX(idx) - c.x) * k, c.y + (pos.getY(idx) - c.y) * k, c.z + (pos.getZ(idx) - c.z) * k);
      }
    }
    geo.computeVertexNormals();
    stem.geometry.dispose();
    stem.geometry = geo;
  }

  // leaves: decussate pairs like real tulsi
  const leafGeo = leafGeometry();
  const leafMat = new THREE.MeshPhysicalMaterial({
    map: leafTexture(), color: 0x5aa94c, roughness: 0.52, side: THREE.DoubleSide,
    sheen: 0.6, sheenColor: new THREE.Color(0xd8ffd0), sheenRoughness: 0.55, clearcoat: 0.12
  });
  const uni = { uCurl: { value: 0.05 }, uTime: { value: 0 } };
  leafMat.onBeforeCompile = (sh) => {
    sh.uniforms.uCurl = uni.uCurl; sh.uniforms.uTime = uni.uTime;
    sh.vertexShader = 'uniform float uCurl;\nuniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       float ph = modelMatrix[3].x * 7.0 + modelMatrix[3].y * 11.0;
       transformed.y -= uCurl * transformed.x * transformed.x;
       transformed.y += sin(uTime * 1.7 + ph + transformed.x * 3.0) * 0.012 * transformed.x;`);
  };
  const leafHealthy = new THREE.Color(0x5aa94c), leafWilt = new THREE.Color(0xa3973f);

  const nodes = [0.24, 0.41, 0.57, 0.71, 0.83];
  const sizes = [0.98, 0.88, 0.75, 0.6, 0.46];
  const leaves = [];
  nodes.forEach((t, n) => {
    for (let s = 0; s < 2; s++) {
      const holder = new THREE.Group();
      const yaw = (n % 2 ? Math.PI / 2 : 0) + s * Math.PI + (n * 0.21);
      const pitchGroup = new THREE.Group();
      holder.add(pitchGroup);
      const m = new THREE.Mesh(leafGeo, leafMat);
      const L = sizes[n] * (0.95 + 0.1 * ((n + s) % 2));
      m.scale.set(L, L, L * 1.05);
      pitchGroup.add(m);
      spin.add(holder);
      leaves.push({ holder, pitchGroup, t, yaw, n, up: 0.62 - n * 0.06, down: -1.0 + n * 0.1, seed: n * 1.7 + s * 2.3 });
    }
  });
  // crown: four small young leaves pointing up
  for (let k = 0; k < 4; k++) {
    const holder = new THREE.Group(), pitchGroup = new THREE.Group(); holder.add(pitchGroup);
    const m = new THREE.Mesh(leafGeo, leafMat); m.scale.setScalar(0.3); pitchGroup.add(m); spin.add(holder);
    leaves.push({ holder, pitchGroup, t: 0.96, yaw: k * Math.PI / 2 + 0.4, n: 5, up: 1.05, down: -0.2, seed: 9 + k });
  }
  // tulsi flower spike
  const spike = new THREE.Group();
  spike.add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.42, 6), new THREE.MeshStandardMaterial({ color: 0x6b4f73, roughness: 0.6 })));
  spike.children[0].position.y = 0.21;
  const budMat = new THREE.MeshStandardMaterial({ color: 0xb48ccb, roughness: 0.5 });
  for (let k = 0; k < 6; k++) {
    for (let q = 0; q < 4; q++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), budMat);
      const a = q * Math.PI / 2 + k * 0.5;
      b.position.set(Math.cos(a) * 0.03, 0.08 + k * 0.06, Math.sin(a) * 0.03);
      spike.add(b);
    }
  }
  spin.add(spike);

  // water drops
  const MAXD = 90;
  const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.021, 10, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x7fd8e4, roughness: 0.05, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.72, emissive: 0x0e4b55, emissiveIntensity: 0.25 }), MAXD);
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  spin.add(dropMesh);
  const drops = Array.from({ length: MAXD }, () => ({ alive: false, x: 0, y: 0, z: 0, v: 0 }));
  let dropCursor = 0;
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();

  // state
  let droopTarget = 0.9, droop = 0.9, builtDroop = -1;
  let pointerX = 0, spinY = -0.35, visible = true, rafId = 0, last = 0, time = 0;
  let layoutX = 0.2, layoutY = 0, layoutS = 1;
  let wetTarget = 0.1, wet = 0.1;

  function pose() {
    if (Math.abs(droop - builtDroop) > 0.002) { buildStem(droop); builtDroop = droop; }
    uni.uCurl.value = 0.04 + 0.5 * droop;
    leafMat.color.copy(leafHealthy).lerp(leafWilt, Math.pow(droop, 1.6) * 0.85);
    const tan = new THREE.Vector3();
    for (const L of leaves) {
      const p = curve.getPointAt(Math.min(0.999, L.t));
      L.holder.position.copy(p);
      curve.getTangentAt(Math.min(0.999, L.t), tan);
      L.holder.rotation.set(0, L.yaw, 0);
      const dl = clamp(droop * (1.18 - 0.09 * L.n), 0, 1);
      L.pitchGroup.rotation.z = lerp(L.up, L.down, dl) - Math.asin(clamp(tan.x, -0.9, 0.9)) * 0.6 * Math.cos(L.yaw);
    }
    const tip = curve.getPointAt(1), tipT = curve.getTangentAt(1);
    spike.position.copy(tip);
    spike.rotation.z = -Math.atan2(tipT.x, tipT.y) * 0.65;
    soilMat.color.copy(soilDry).lerp(soilWet, wet);
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const visW = visH * camera.aspect;
    if (center) { layoutX = 0; layoutY = 0.12; layoutS = 0.98; }
    else if (camera.aspect < 0.8) { layoutX = 0.2 * visW; layoutY = -0.62; layoutS = 0.62; }
    else if (camera.aspect < 1.2) { layoutX = 0.24 * visW; layoutY = -0.2; layoutS = 0.85; }
    else { layoutX = 0.23 * visW; layoutY = -0.05; layoutS = 1; }
    root.position.set(layoutX, layoutY, 0);
    root.scale.setScalar(layoutS);
    render();
  }

  function stepDrops(dt) {
    let any = false;
    for (let i = 0; i < MAXD; i++) {
      const d = drops[i];
      if (d.alive) {
        d.v -= 6.5 * dt; d.y += d.v * dt;
        if (d.y < 0.93) { d.alive = false; wetTarget = Math.min(1, wetTarget + 0.004); }
      }
      if (d.alive) {
        any = true;
        tmpP.set(d.x, d.y, d.z); tmpS.set(0.8, 1 + Math.min(2.2, Math.abs(d.v) * 0.35), 0.8);
        tmpM.compose(tmpP, tmpQ, tmpS);
      } else {
        tmpM.makeScale(0, 0, 0);
      }
      dropMesh.setMatrixAt(i, tmpM);
    }
    dropMesh.instanceMatrix.needsUpdate = true;
    return any;
  }

  function render() { pose(); renderer.render(scene, camera); }

  function tick(now) {
    rafId = 0;
    if (!visible) return;
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    time += dt;
    const k = 1 - Math.pow(1 - 0.07, dt * 60);
    droop += (droopTarget - droop) * k;
    wet += (wetTarget - wet) * k * 0.6;
    spinY += ((-0.35 + pointerX * 0.45 + Math.sin(time * 0.12) * 0.25) - spinY) * k;
    spin.rotation.y = spinY;
    spin.rotation.z = Math.sin(time * 0.7) * 0.012 * (1 + droop);
    uni.uTime.value = time;
    stepDrops(dt);
    render();
    rafId = requestAnimationFrame(tick);
  }

  function start() { if (!rafId && visible && !reduced) { last = 0; rafId = requestAnimationFrame(tick); } }
  function stop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }

  window.addEventListener('pointermove', (e) => { pointerX = (e.clientX / window.innerWidth) * 2 - 1; }, { passive: true });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });

  buildStem(droop);
  resize();
  start();

  return {
    setDroop(v, instant = false) {
      droopTarget = clamp(v, 0, 1);
      if (instant || reduced) { droop = droopTarget; if (reduced) render(); }
    },
    setWet(v, instant = false) { wetTarget = clamp(v, 0, 1); if (instant || reduced) { wet = wetTarget; if (reduced) render(); } },
    emitDrops(n) {
      if (reduced) return;
      for (let i = 0; i < n; i++) {
        const d = drops[dropCursor]; dropCursor = (dropCursor + 1) % MAXD;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.5;
        d.alive = true; d.x = Math.cos(a) * r; d.z = Math.sin(a) * r; d.y = 3.3 + Math.random() * 0.9; d.v = -0.4 - Math.random() * 0.6;
      }
    },
    setVisible(v) { visible = v; if (v) { start(); if (reduced) render(); } else stop(); },
    get droop() { return droop; },
    setSpin(v) { spinY = v; spin.rotation.y = v; },
    render, resize
  };
}
```

## `turgor-prototype/src/main.js`

```js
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
```

