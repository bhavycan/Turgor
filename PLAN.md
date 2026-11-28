# Turgor: Build Plan

> A plant health tracking web app for an ESP32 sensor kit, with AI that compares each plant with its species data, predicts the next watering, reads leaf photos, and answers questions in plain words.
>
> **How to use this file:** give it to Claude Code together with `ANIMATION_STYLE.md` and the `turgor-prototype/` folder (its full source is in `PROTOTYPE_CODE.md`). Build one phase at a time (section 12). Each phase ends with acceptance checks. Don't start a phase until the previous one passes.
>
> - Design canvas (all screens): https://claude.ai/artifact/MdpRQ4bWeteaPc4KxnFyP3
> - Live prototype (3D plant, scroll and chart animation): https://claude.ai/artifact/B2gVdxHKPnfxMqRKoAx2eV

---

## 1. The product in one paragraph

**Turgor** is the water pressure inside a plant's cells. It's what holds the leaves up. When the soil dries, turgor falls and the leaves droop, usually a day or two after the plant actually needed water. The Turgor app reads soil moisture, soil temperature, air temperature and humidity, and light from a ₹450 sensor kit on an ESP32. It compares those readings with the ideal ranges for the plant's species and tells the owner what to do today.

**Who it's for:** home growers and students in India with 1 to 10 pots (tulsi, money plant, aloe, snake plant, tomatoes, chillies, herbs).

**The one job:** answer "what does my plant need right now?" before the plant has to show it.

**Signature element (the thing people remember):** *the plant's posture is the health readout.* Everywhere in the product, the plant is a **real-time 3D model** (React Three Fiber) whose leaf angle, stem bend, leaf colour and soil colour are driven by real soil moisture. Wet soil means upright leaves. Soil near the dry line means drooping leaves. The display type does the same thing: the headline font's width axis "inflates" as the plant is watered. Charts never just appear: they draw themselves, morph when data changes, and extend live as new readings arrive.

```
wiltLine = dryLine * 0.4
droop    = clamp((wetLine - moisture) / (wetLine - wiltLine), 0, 1)
leafAngle      = lerp(uprightAngle, wiltedAngle, droop)
headline wdth  = lerp(58, 108, 1 - droop)   // Anybody variable font
headline wght  = lerp(300, 800, 1 - droop)
```

---

## 2. Hardware (already decided)

| ESP32 pin | Sensor | Reads | Approx. price |
|---|---|---|---|
| GPIO 34 (ADC1) | Capacitive soil moisture v2.0 | Soil water (raw ADC, calibrated to %) | ₹50–90 |
| GPIO 21 SDA / 22 SCL | AHT10 (I2C, 0x38) | Air temperature, relative humidity | ₹100–120 |
| GPIO 21 SDA / 22 SCL | BH1750 (I2C, 0x23) | Light in lux | ₹90–140 |
| GPIO 4 + 4.7 kΩ pull-up to 3V3 | DS18B20 waterproof | Soil (root) temperature | ₹80–120 |

Rules:
- The soil sensor must be on an **ADC1 pin (32–39)**. ADC2 stops working when Wi-Fi is on.
- Calibrate each moisture probe: record raw value in dry air (0%) and in water or soaked soil (100%). Store both per device so the server can convert raw to %.
- Optional later: mini pump plus relay for auto-watering (about ₹150–200), and a float switch for the tank.

---

## 3. Architecture

```
┌──────────────┐  HTTPS POST /api/ingest (every 60 s, or 5 min with deep sleep)
│  ESP32 + 4   │ ─────────────────────────────────────────────┐
│  sensors     │  JSON + device token                          │
└──────────────┘                                               ▼
                                                   ┌──────────────────────┐
                                                   │ Next.js 16 app        │
┌──────────────┐  species ranges (cached daily)    │  • App Router (TS)    │
│ Open Plantbook│ ◄────────────────────────────────│  • Route handlers     │
└──────────────┘                                   │  • Health engine (TS) │
┌──────────────┐  species ID from photo (optional) │  • Forecast (TS)      │
│ Pl@ntNet API │ ◄────────────────────────────────│  • Alerts             │
└──────────────┘                                   └─────────┬────────────┘
┌──────────────┐  "plant doctor" answers                     │ SQL + Realtime
│ Claude API   │ ◄───────────────────────────────────────────┤
└──────────────┘                                   ┌─────────▼────────────┐
                                                   │ Supabase (Postgres,   │
   Browser: onnxruntime-web runs the leaf          │ Auth, Realtime,       │
   disease model locally (no server GPU)           │ Storage for photos)   │
                                                   └──────────────────────┘
```

### Stack (versions checked November 2026)

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16** (App Router, TypeScript, Turbopack) | API routes and UI in one repo. Free Vercel deploy. |
| UI animation | **Motion** (`motion/react`, the renamed Framer Motion) | Component enter/exit, layout animations, gestures. |
| Scroll and timelines | **GSAP 3** with **ScrollTrigger**, **SplitText**, **DrawSVG**, **Flip** | Every GSAP plugin is now free, commercial use included. |
| Smooth scroll | **Lenis** (`lenis`, with `lenis/react`) | Locomotive Scroll v5 is a thin wrapper around Lenis. Use Lenis directly so ScrollTrigger owns the scroll timing. Use one or the other, never both. |
| 3D | **React Three Fiber v9** + **drei** + **three** | R3F v9 pairs with React 19. The procedural plant in `turgor-prototype/src/plant.js` is the reference model. |
| Data | **Supabase** (Postgres, Auth, Realtime, Storage) | SQL for time series, realtime push to the dashboard, free tier. |
| Charts | Hand-built SVG + GSAP DrawSVG (or `visx` if needed) | Charts animate in the house motion style. |
| Leaf model | PyTorch training (Kaggle/Colab GPU) → ONNX → **onnxruntime-web** | Runs in the browser, so it costs nothing per scan. |
| LLM | **Claude API** (check docs.claude.com for the current model names) | Plant doctor chat, grounded in the plant's own data. |

> **About "Locomotive":** if you specifically want Locomotive Scroll, v5 works, because it runs Lenis underneath. Wire ScrollTrigger to it the same way as section 3 of `ANIMATION_STYLE.md`. Don't add a third scroll library.

---

## 4. Data model (Postgres / Supabase)

```sql
create table devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  name text not null,
  token_hash text not null,               -- device posts with a bearer token
  moisture_raw_dry int,                   -- calibration: raw in dry air
  moisture_raw_wet int,                   -- calibration: raw in water
  last_seen_at timestamptz
);

create table species_profiles (           -- cached from Open Plantbook
  pid text primary key,                   -- e.g. 'ocimum tenuiflorum'
  display_name text,
  min_soil_moist int, max_soil_moist int,
  min_light_lux int,  max_light_lux int,
  min_temp numeric,   max_temp numeric,
  min_env_humid int,  max_env_humid int,
  min_soil_ec int,    max_soil_ec int,
  image_url text,
  fetched_at timestamptz default now()
);

create table plants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users not null,
  device_id uuid references devices,
  name text not null,                     -- 'Tulsi'
  species_pid text references species_profiles,
  location text,                          -- 'Balcony, east window'
  dry_line int,                           -- % override, default = species min_soil_moist
  wet_line int,                           -- % override, default = species max_soil_moist
  created_at timestamptz default now()
);

create table readings (                   -- one row per device post
  id bigint generated always as identity primary key,
  device_id uuid references devices not null,
  taken_at timestamptz not null,
  moisture_raw int, moisture_pct numeric,
  soil_temp_c numeric, air_temp_c numeric, air_rh numeric, lux numeric,
  rssi int, battery_v numeric
);
create index on readings (device_id, taken_at desc);

create table waterings (                  -- detected from a moisture jump, or logged by hand
  id bigint generated always as identity primary key,
  plant_id uuid references plants not null,
  at timestamptz not null,
  source text check (source in ('detected','manual','pump')),
  moisture_before numeric, moisture_after numeric
);

create table alerts (
  id bigint generated always as identity primary key,
  plant_id uuid references plants not null,
  kind text,                              -- 'water_now','overwatered','low_light','heat','fungal_risk','root_cold','sensor_offline'
  severity text check (severity in ('info','warn','urgent')),
  message text not null,                  -- plain words, see section 9
  opened_at timestamptz default now(),
  cleared_at timestamptz
);

create table leaf_scans (
  id bigint generated always as identity primary key,
  plant_id uuid references plants,
  image_path text,                        -- Supabase Storage
  species_guess text, disease_label text, confidence numeric,
  top3 jsonb, created_at timestamptz default now()
);

create table doctor_messages (
  id bigint generated always as identity primary key,
  plant_id uuid references plants not null,
  role text check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz default now()
);
```

Row Level Security: every table filters on `owner_id = auth.uid()`, directly or through `plants`/`devices`. `/api/ingest` uses the service role key server side only, after checking the device token.

---

## 5. ESP32 firmware spec

- Libraries: `WiFi.h`, `HTTPClient.h`, `Wire.h`, `Adafruit_AHTX0` (works with AHT10/20), `BH1750` (claws), `OneWire` + `DallasTemperature`, `ArduinoJson`.
- Every **60 s** while plugged in (or every 5 min with deep sleep on battery): read all sensors and average 10 ADC samples for moisture.
- POST to `https://<app>/api/ingest` with header `Authorization: Bearer <DEVICE_TOKEN>`:

```json
{
  "taken_at": "2026-11-28T08:30:00Z",
  "moisture_raw": 1840,
  "soil_temp_c": 23.9,
  "air_temp_c": 27.1,
  "air_rh": 58.2,
  "lux": 3204,
  "rssi": -61,
  "fw": "0.3.0"
}
```

- If Wi-Fi drops, keep up to 60 readings in RTC memory or SPIFFS and send them as a batch (`{"batch":[...]}`) on reconnect.
- Sync time with NTP (`pool.ntp.org`, IST offset handled server side; store UTC).
- First-run setup: WiFiManager captive portal for SSID, password and device token.

---

## 6. The AI: what it does and how

The AI has five parts. Build them in this order, because each one feeds the next.

### 6.1 Calibrate and clean

```
moisture_pct = clamp((raw_dry - raw) / (raw_dry - raw_wet) * 100, 0, 100)
```
(The capacitive sensor reads lower when wetter.) Drop impossible values: lux < 0, RH > 100, a moisture jump > 40% in 1 minute without a watering. Smooth display values with a 5-reading median.

### 6.2 Compare with the species dataset (the "is it healthy?" engine)

**Data source:** Open Plantbook (free account, `client_id` and `secret`). It returns per-species `min/max_soil_moist`, `min/max_light_lux`, `min/max_temp`, `min/max_env_humid`, `min/max_soil_ec`. Cache each species in `species_profiles` and refresh weekly. When a species is missing, fall back to a category default (succulent, tropical foliage, herb, fruiting vegetable) stored in a small JSON file in the repo.

**Per metric score** (0 = perfect, 1 = far outside):
```ts
function deviation(v: number, min: number, max: number) {
  const span = max - min;
  if (v < min) return Math.min(1, (min - v) / (span * 0.5));
  if (v > max) return Math.min(1, (v - max) / (span * 0.5));
  return 0;
}
```
**Health score** (0 to 100), weighted, using 1-hour medians:
```
score = 100 - 40*dev(moisture) - 20*dev(light_DLI) - 15*dev(air_temp) - 10*dev(humidity) - 10*dev(soil_temp) - 5*leafPenalty
```
Show the breakdown ("Why 74": each line that took points off). Use **hysteresis** so alerts don't flicker: a metric enters "problem" when it crosses its threshold and clears only when it's back inside by 5% of the range.

**Light is judged per day, not per reading.** Convert lux to an approximate PPFD (sunlight: PPFD ≈ lux ÷ 54 µmol/m²/s), integrate over the day to get the Daily Light Integral (mol/m²/day), and compare with the species range converted the same way. Also count "good light hours" (hours above the species' `min_light_lux`).

### 6.3 Detect waterings

A watering is a rise of **8% or more within 15 minutes**. Store it in `waterings` with before and after values. Manual "Log a watering" button too, for when the sensor misses one.

### 6.4 Predict the next watering (the forecast)

**v1 (TypeScript, no ML server):** after each watering, soil dries roughly exponentially. Fit the readings since the last watering:
```
m(t) = m_floor + (m0 - m_floor) * e^(-k t)
```
Fit `k` with least squares on log-transformed data (use `m_floor` = the lowest reading in the last 30 days, or 5%). Solve for the time `m(t) = dryLine`. Show it as a friendly time ("This evening", "In about 2 days", "Thursday evening"). Show uncertainty from the fit residuals; if fewer than 6 hours of data since watering, say "Learning this pot's drying speed".

**v2 (Python, optional):** a LightGBM model per plant type trained on your own logged cycles, with features: hours since watering, moisture now, slope over the last 3 h, air temp, RH, VPD (vapour pressure deficit, from temp + RH), daily light, pot size, season. Target: hours until the dry line. Evaluate with mean absolute error in hours. Only switch to v2 when it beats v1 on your own data.

### 6.5 Stress and risk rules (explainable, no black box)

| Rule | Condition (use 1 h medians) | Alert copy (verbatim) |
|---|---|---|
| Water now | moisture ≤ dry line | "Water {plant} now. Soil is at {m}%." |
| Water soon | forecast crosses dry line within 12 h | "Water {plant} this evening. Soil is at {m}% and falling about {rate}% a day." |
| Overwatered | moisture > wet line for 72 h | "Skip watering {plant}. The soil has stayed wet for {d} days." |
| Fungal risk | RH > 85% and 20–30 °C and moisture > wet line, for 48 h | "Damp and warm around {plant}. Give it more air and let the soil dry." |
| Heat stress | air > species max + 3 °C for 2 h while lux > 20,000 | "{plant} is too hot. Move it out of direct afternoon sun." |
| Cold roots | soil temp < 15 °C and moisture > wet line | "Roots are cold and wet. Water less until it warms up." |
| Low light | good-light hours < target for 3 days in a row | "{plant} got {h} hours of good light today. Move it closer to the window." |
| Sensor offline | no reading for 15 min | "Your kit stopped sending readings at {time}. Check power and Wi-Fi." |

### 6.6 Leaf photo diagnosis (image model)

**Datasets**
- **PlantVillage:** 54,303 leaf images in 38 classes, by species and disease. Shot in a lab with plain backgrounds.
- **PlantDoc:** 2,598 real-world images, 13 species, 27 classes (17 diseases, 10 healthy). Made at IIT Gandhinagar. Lab-only models do badly on real photos, and fine-tuning on PlantDoc cut the error by up to 31% in the paper.

**Training recipe (Kaggle or Colab GPU, about 1–2 hours):**
1. Merge the class names of both datasets into one label map (keep the PlantVillage names; map PlantDoc labels onto them).
2. Model: `EfficientNet-B0` or `MobileNetV3-Large`, ImageNet weights, 224×224 input.
3. Stage 1: train on PlantVillage with strong augmentation (random crops, colour jitter, blur, random backgrounds pasted behind the leaf).
4. Stage 2: fine-tune on PlantDoc's train split with a lower learning rate. Report accuracy and per-class F1 on the PlantDoc **test** split, never on PlantVillage (it's too easy).
5. Export to ONNX, quantize to int8 (`onnxruntime.quantization`), aim for under 10 MB.
6. Run in the browser with `onnxruntime-web` (WebGPU, falling back to WASM).

**Product rules:**
- First check the species. If the plant's species isn't one of the 14 crops the model knows, don't run the disease model. Say so, and let the plant doctor use readings instead. (Optional: Pl@ntNet API to identify the species from the photo; the free plan allows 500 identifications a day.)
- Show the top result only if confidence ≥ 0.6, otherwise show "Not sure" with the top 3.
- Every diagnosis comes with 2 or 3 plain steps (stored in a `diseases.json` care table you write once).

### 6.7 The plant doctor (LLM chat)

Route: `POST /api/doctor` → streams the Claude API response.

Context sent with every question (built server side, **never** raw rows):
```json
{
  "plant": {"name":"Tulsi","species":"Ocimum tenuiflorum","location":"Balcony, east window"},
  "species_range": {"soil_moist":[30,55],"light_lux":[2500,9000],"temp":[18,35],"humidity":[40,80]},
  "now": {"moisture":31,"air_temp":27.1,"rh":58,"lux":3200,"soil_temp":23.9},
  "last_7_days": {"moisture_min":29,"moisture_max":64,"avg_good_light_hours":2.4,"waterings":["2026-11-23T18:10"]},
  "forecast": {"dry_line_at":"2026-11-28T19:00+05:30","confidence":"medium"},
  "health": {"score":74,"penalties":[["moisture near dry line",-18],["light below target",-8]]},
  "latest_leaf_scan": {"date":"2026-11-24","result":"healthy","confidence":0.91},
  "open_alerts": ["water_soon"]
}
```
System prompt rules:
- Answer in 2 to 4 short sentences, plain words, no jargon unless asked.
- Use only the numbers in the context. If something isn't in the context, say you don't know.
- Give one clear action first, then the reason.
- Never diagnose disease from readings alone. Suggest a leaf scan instead.
- Answer in the user's language (Hindi and English both fine).

Rate-limit to 20 questions per plant per day.

### 6.8 How you'll know the AI works

| Part | Test | Pass mark |
|---|---|---|
| Health score | Unit tests with fixed readings for 4 species | Same input, same score; each penalty explained |
| Watering detection | Replay a recorded day with 2 waterings | Both found, no false ones |
| Forecast v1 | Replay 5 past drying cycles | Median error under 12 hours |
| Leaf model | PlantDoc test split | Report accuracy honestly; show "Not sure" below 0.6 |
| Doctor | 20 scripted questions | No invented numbers; refuses disease guesses without a scan |

---

## 7. Pages and routes

| Route | Screen | Notes |
|---|---|---|
| `/` | Landing page | Scroll story; see `ANIMATION_STYLE.md` section 5 |
| `/login` | Sign in | Supabase Auth (email magic link + Google) |
| `/app` | Dashboard | Plant cards with posture, moisture chart (24 h / 7 d / 30 d), "Today" alerts |
| `/app/plants/new` | Add a plant | Species search (Open Plantbook), pick device, location |
| `/app/plants/[id]` | Plant detail | 3D plant, species bands, "Why {score}", next watering, 7-day chart, doctor chat |
| `/app/scan` | Leaf scan | Camera or upload, in-browser model, result sheet |
| `/app/alerts` | Alerts | Open and cleared alerts |
| `/app/kit` | Sensor kit | Device token, calibration wizard (dry air, then water), live raw values |
| `POST /api/ingest` | Device endpoint | Token check, calibrate, store, run rules, push realtime |
| `GET /api/species?q=` | Species search | Proxies Open Plantbook, caches |
| `POST /api/doctor` | Doctor chat | Builds context, streams Claude |
| `POST /api/scans` | Save scan | Stores image + result |

---

## 8. Design system

### 8.1 Color tokens (all text pairs checked for contrast)

```css
:root{
  --canvas:#0F2620;        /* chlorophyll night; tinted, never pure black */
  --panel:#163329;         /* raised surfaces */
  --panel-2:#1D4034;       /* emphasis surfaces */
  --line:#2C5446;          /* borders, tracks, empty bands */
  --line-strong:#4E7565;   /* outlined buttons */
  --text:#E8EFE6;          /* 13.6:1 on canvas */
  --text-2:#A9C2B5;        /* 8.4:1 on canvas */
  --text-3:#8FAA9C;        /* 6.4:1, captions only */
  --accent:#FF6B8E;        /* safranin stain: CTA, "needs water", focus. Rare doses only. */
  --accent-ink:#C2185B;    /* accent on light surfaces (5.0:1 on --paper) */
  --paper:#E8EFE6;         /* light sections and chat bubbles */
  /* data series: one color per sensor, used everywhere that sensor appears */
  --moisture:#6FD3E0;      /* xylem water */
  --light:#F2C14E;         /* sun */
  --air-temp:#F59E6B;
  --humidity:#B9A6FF;
  --soil-temp:#D9A47A;
  --ok:#7FE0B0;            /* healthy status only */
  --leaf:#A8DB8F; --leaf-wilt:#C9B76A; --vein:#5E9E62;
}
```

Why these: the palette comes from plant histology. Safranin is the red-pink stain biologists use to show xylem, the plant's water pipes, which is exactly what this app watches. The accent marks thirst and calls to action, nothing else.

### 8.2 Type

| Role | Family | Axes used | Notes |
|---|---|---|---|
| Display | **Anybody** | `wdth` 50–150 (we use 58–108), `wght` 100–900 | The width axis "inflates" with turgor (signature): thin and narrow when dry, wide and bold when watered |
| Body / UI | **Instrument Sans** | `wght` 400–600 | 16–19 px body, line-height 1.5 |
| Readings | **Martian Mono** | `wght` 300–500 | Numbers only: %, lux, °C, scores |

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@50..150,100..900&family=Instrument+Sans:wdth,wght@75..100,400..700&family=Martian+Mono:wdth,wght@75..112.5,300..500&display=swap" rel="stylesheet">
```
In Next.js use `next/font/google` with `axes: ['wdth']` instead of the link.

Scale (perfect fourth, 1.333): 12 · 14 · 16 · 17/19 body · 22 · 28 · 40 · 56 · 72 · 96 · 124 px (hero uses `clamp(56px, 8.4vw, 124px)`).

Never: all-caps labels, an eyebrow label above every heading, one word recoloured inside a headline, `→` glued to buttons.

### 8.3 Shape and space
- Radii: 999 px pills for buttons and chips, 28–32 px for big panels, 16–24 px for cards, 12 px for nav items. Radius goes down as things get smaller.
- Spacing: 4 px base; section padding 96–120 px desktop, 64 px phone.
- Containers: `max-width: 1280px` (marketing), 1320 px (app).
- Touch targets ≥ 44 px. Focus ring: 2 px `--accent`, 3 px offset.

### 8.4 Components to build
`Plant3D` (R3F; props `droop`, `wet`, `interactive`; spec in `ANIMATION_STYLE.md` section 7), `PlantStill` (pre-rendered posture image, used as the no-WebGL fallback and in small cards), `ReadingChip`, `SpeciesBand` (range bar with dot), `HealthRing`, `ForecastCurve`, `MoistureChart` (multi-series + range toggle), `AlertCard`, `DoctorChat`, `LeafScanner`, `HoldToWater` (the interactive moment), `KitTable`, `Nav`, `AppSidebar`.

The design canvas has the reference screens: https://claude.ai/artifact/MdpRQ4bWeteaPc4KxnFyP3

---

## 9. Copy deck (ship these lines verbatim)

**Landing**
- Hero headline: **Keep every leaf standing.**
- Hero body: Turgor is the water pressure inside a plant's cells. It holds the leaves up. When the soil dries, it falls, and so do they. A small sensor kit on your ESP32 watches the soil, air and light, and tells you what your plant needs before it wilts.
- Hero body on phones (shorter): A ₹450 ESP32 kit that tells you what your plant needs before it wilts.
- Buttons: **Open the dashboard** / **See the ₹450 kit**
- Hero status words (change with moisture): Wilting · Drooping · Recovering · Fully turgid
- Scroll cue: Scroll down to water it. The leaves rise as the soil gets wet.
- Section 2: **Your plant shows thirst late. The soil shows it early.** Leaves droop only after turgor has already dropped. Soil moisture starts falling days before that. Turgor watches the fall and warns you while the plant still looks fine.
- Wilt line labels: 12% Wilting · 20% Drooping · 30% Turgor warns you here · 40% Comfortable · 50% Fully turgid
- Kit: **Four sensors. One ESP32. About ₹450.** Two sensors share the same two I2C pins. The soil probe sits on an ADC1 pin, so it keeps working while Wi-Fi is on.
- Outputs: **Readings in. One clear answer out.**
  - Health score: Every reading is checked against your plant's own species range. The score drops for the one thing that's off, and names it.
  - Next watering in about 2 days: Turgor learns how fast this pot dries in this spot, then projects the curve forward to the moment it crosses your plant's dry line.
  - Alerts that say what to do.
- AI: **The AI compares your plant with what it should be.**
  1. Against its species: Ideal ranges per species come from Open Plantbook. The dot is today. The band is where tulsi likes to live.
  2. From a leaf photo: A model trained on PlantVillage and PlantDoc leaf images looks for spots, blight and mildew.
  3. Ask the plant doctor: A language model reads the last 7 days of sensor data and the leaf scan, then answers in plain words.
- Dashboard preview: **Every pot, one screen.** Range pills: 24 hours · 7 days · 30 days
- Final CTA: **Plug in the kit. Meet your plant.** It got thirsty while you were reading. Flash the ESP32, pick your plant's species, and the first reading shows up in under a minute.
- Hold button: **Hold to water** / Press and hold. Soil moisture {m}%
- After completing: button reads **Watered**, then: Watered. Turgor tells you when it needs this again.
- Footer: Turgor is a student project concept. Readings shown are sample data. Species ranges from Open Plantbook. Leaf model trained on PlantVillage and PlantDoc.

**App microcopy**
- Empty dashboard: **No plants yet.** Add your first plant, then plug in the kit. Button: **Add a plant**.
- Kit offline: Your kit stopped sending readings at {time}. Check power and Wi-Fi.
- Forecast learning: Learning this pot's drying speed. Check back after the next watering.
- Scan not supported: This model knows 14 crops, like tomato and potato. For {plant}, ask the plant doctor instead.
- Scan unsure: Not sure. Here are the 3 closest matches. Try a sharper photo in daylight.
- Logged watering toast: **Watering logged.**

Copy gate before shipping: no em dashes in UI copy; none of these words: leverage, seamless, empower, unlock, robust, actionable, data-driven, solutions, elevate, delve, testament, landscape.

---

## 10. Repo structure

```
turgor/
├─ app/
│  ├─ (marketing)/page.tsx            # landing
│  ├─ (app)/app/page.tsx              # dashboard
│  ├─ (app)/app/plants/[id]/page.tsx
│  ├─ (app)/app/plants/new/page.tsx
│  ├─ (app)/app/scan/page.tsx
│  ├─ (app)/app/kit/page.tsx
│  ├─ api/ingest/route.ts
│  ├─ api/species/route.ts
│  ├─ api/doctor/route.ts
│  └─ layout.tsx                      # fonts, <SmoothScroll>, <MotionConfig reducedMotion="user">
├─ components/
│  ├─ motion/                         # SmoothScroll, Reveal, SplitHeadline, Magnetic, PageTransition
│  ├─ three/                          # Plant3D, Scene, LeafMaterial, useTurgor
│  ├─ plant/                          # PlantFigure (SVG), HealthRing, SpeciesBand, ForecastCurve
│  ├─ charts/                         # MoistureChart
│  └─ ui/                             # Button, Chip, Card, Sheet, Toast
├─ lib/
│  ├─ gsap.ts                         # registers plugins once
│  ├─ health.ts                       # score + rules (pure functions, unit tested)
│  ├─ forecast.ts                     # exponential fit
│  ├─ light.ts                        # lux → PPFD → DLI
│  ├─ openplantbook.ts
│  ├─ supabase/{client,server}.ts
│  └─ motion-tokens.ts                # easing + durations (from ANIMATION_STYLE.md)
├─ ml/                                # Python: training notebook, export, eval
│  ├─ train_leaf_model.ipynb
│  ├─ labels.json
│  └─ diseases.json                   # care steps per class
├─ public/models/leaf-v1.onnx
├─ public/plant-stills/              # droop-000.webp … droop-100.webp (fallback renders)
├─ turgor-prototype/                 # vanilla reference: index.html, styles.css, src/plant.js, src/main.js
├─ firmware/turgor-esp32/turgor-esp32.ino
├─ supabase/migrations/0001_init.sql
└─ tests/ (vitest: health, forecast, light)
```

---

## 11. Environment variables

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=          # server only
OPENPLANTBOOK_CLIENT_ID=
OPENPLANTBOOK_CLIENT_SECRET=
PLANTNET_API_KEY=                   # optional
ANTHROPIC_API_KEY=                  # server only
```

---

## 12. Build phases (give Claude Code one at a time)

### Phase 0: Setup (half a day)
- `npx create-next-app@latest turgor --ts --app --eslint` ; install `gsap lenis motion three @react-three/fiber @react-three/drei @supabase/supabase-js @supabase/ssr zod`.
- Add fonts, color tokens (8.1) as CSS variables, `lib/motion-tokens.ts`, `lib/gsap.ts`, `<SmoothScroll>` provider.
- **Done when:** a blank page scrolls smoothly with Lenis, a GSAP ScrollTrigger test marker moves in sync, and reduced motion turns smoothing off.

### Phase 1: Landing page (2–3 days)
- Build every section from the design canvas and the copy deck, with the choreography in `ANIMATION_STYLE.md` section 5.
- Port the vanilla prototype (`turgor-prototype/`) into React: `src/plant.js` → `components/three/Plant3D.tsx`, `src/main.js` choreography → section components with `useGSAP`.
- The hero uses `Plant3D` (procedural first; swap in a GLB later). Scroll waters the plant.
- Every chart draws in, and the dashboard preview morphs between ranges (`ANIMATION_STYLE.md` sections 5 and 6).
- `HoldToWater` interactive moment.
- **Done when:** Lighthouse performance ≥ 85 on desktop, no layout shift from fonts, all text readable at 375 px, reduced motion shows final states, zero console errors.

### Phase 2: Database + ingest (1 day)
- Migration `0001_init.sql` (section 4) with RLS.
- `POST /api/ingest`: zod-validate, token check, calibrate, insert, update `last_seen_at`.
- A `scripts/fake-device.ts` that posts realistic readings every 5 s (drying curve plus noise, a watering every 10 minutes) so the UI can be built before the hardware is ready.
- **Done when:** fake device rows appear in Supabase and invalid tokens get 401.

### Phase 3: Firmware (1 day)
- `firmware/turgor-esp32.ino` per section 5, with WiFiManager setup and the batch buffer.
- Calibration mode: holding the BOOT button for 3 s sends raw values only.
- **Done when:** the real kit posts every 60 s for an hour without gaps.

### Phase 4: Dashboard + plant detail (3 days)
- Supabase Realtime subscription on `readings`; cards and plant posture update live.
- Species search + add plant flow; Open Plantbook cache.
- Moisture chart with 24 h / 7 d / 30 d: draws in once, morphs on range change, extends live on each new reading (`ANIMATION_STYLE.md` section 6).
- Plant detail: `Plant3D` with rotate-only orbit controls; dashboard cards use drei `<View>` or `PlantStill` images (never one canvas per card).
- **Done when:** pouring water on the real pot makes the 3D plant's leaves rise within 2 minutes, and the chart line extends without redrawing.

### Phase 5: Health engine + alerts + forecast (2 days)
- `lib/health.ts`, `lib/light.ts`, `lib/forecast.ts`, all pure functions with vitest tests (section 6.8).
- Rules from 6.5 run on every ingest; alerts open and clear with hysteresis.
- Web push notifications (optional) for urgent alerts.
- **Done when:** all tests pass and a replayed day produces the right alerts.

### Phase 6: Leaf model (2–3 days, mostly training time)
- `ml/train_leaf_model.ipynb` per 6.6; export `leaf-v1.onnx`.
- `/app/scan`: camera or upload, crop to square, run with onnxruntime-web, result sheet with care steps.
- **Done when:** PlantDoc test accuracy is reported in `ml/README.md`, and the "Not sure" path works.

### Phase 7: Plant doctor (1 day)
- `/api/doctor` with the context builder and system prompt from 6.7, streamed answers, history saved.
- **Done when:** the 20 scripted questions pass the rules.

### Phase 8: Polish + deploy (1–2 days)
- Page transitions, micro-interactions, empty and error states, 404.
- Deploy to Vercel; set env vars; point the firmware at the live URL.
- **Done when:** the whole self-test list in `ANIMATION_STYLE.md` section 10 passes on desktop and a real phone.

---

## 13. Prompts to paste into Claude Code

**Start:**
> Read `PLAN.md` and `ANIMATION_STYLE.md` fully. Then do Phase 0 only. Use exactly the stack and versions in section 3, the tokens in section 8, and the motion tokens in `ANIMATION_STYLE.md` section 2. Stop and show me when Phase 0's "Done when" checks pass.

**Each next phase:**
> Do Phase {N} from `PLAN.md`. Follow `ANIMATION_STYLE.md` for every animation. Use the copy deck in section 9 verbatim. Write tests where the phase asks for them. When finished, run the phase's "Done when" checks and tell me the results, including anything that failed.

**When something looks off:**
> On {page}, {what looks wrong, in plain words}. Fix it without changing the motion tokens or the copy.

---

## 14. Honest limits (say these in the app too)

- A capacitive probe measures moisture **around the probe**, not the whole pot. Place it between the stem and the pot edge, at root depth, and keep it in the same spot.
- Lux to PPFD is an approximation that assumes sunlight. Under LED grow lights the factor changes.
- Open Plantbook ranges are community data. Let users adjust the dry and wet lines.
- The leaf model only knows the crops in its training data. It must say "not sure" rather than guess.
- The doctor is advice, not a botanist. It only knows what the sensors and scans tell it.

---

## 15. Sources

- GSAP is fully free including all plugins: https://webflow.com/blog/gsap-becomes-free · https://gsap.com/blog/3-13/
- Locomotive Scroll v5 is built on Lenis: https://scroll.locomotive.ca/docs/
- Lenis + ScrollTrigger setup: https://github.com/darkroomengineering/lenis
- Motion (formerly Framer Motion), `motion/react`: https://motion.dev/docs/react-upgrade-guide
- React Three Fiber v9 + React 19: https://r3f.docs.pmnd.rs/tutorials/v9-migration-guide
- Next.js support policy (16.x active): https://nextjs.org/support-policy
- Open Plantbook API and fields: https://open.plantbook.io · https://github.com/Olen/homeassistant-plant
- PlantVillage dataset: https://www.tensorflow.org/datasets/catalog/plant_village
- PlantDoc dataset: https://arxiv.org/abs/1911.10317 · https://github.com/pratikkayal/PlantDoc-Dataset
- Pl@ntNet API (free plan 500 identifications/day): https://my.plantnet.org
