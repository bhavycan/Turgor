'use client';
// Plant detail: the 3D plant (posture = live moisture), readings, "Why {score}", species bands,
// next watering, the 7-day chart and "Log a watering".
import { useCallback, useRef, useState, useTransition } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'motion/react';
import { droopFrom } from '@/lib/turgor';
import { friendlyTime } from '@/lib/forecast';
import { median } from '@/lib/health';
import type { PlantStatus } from '@/lib/plant-status';
import type { AlertRow, DeviceRow, PlantRow, Series } from '@/lib/data';
import { logWatering } from '@/app/app/actions';
import { usePrefersReducedMotion } from '@/components/motion/usePrefersReducedMotion';
import { ReadingChip } from './ReadingChip';
import { AlertCard } from './AlertCard';
import { MoistureChart } from './MoistureChart';
import { HealthRing } from './HealthRing';
import { SpeciesBands } from './SpeciesBands';
import { useReadingsFeed, type LiveReading } from './useReadingsFeed';
import { clock, isOffline, timeAgo } from './format';
import { useNow } from './useNow';
import { SPRING } from '@/lib/motion-tokens';

const Plant3D = dynamic(() => import('@/components/three/Plant3D'), { ssr: false });

export function PlantDetail({ plant, device, alerts, status, series: initialSeries, lastWateringAt, latestScan, children }: {
  plant: PlantRow; device: DeviceRow | null; alerts: AlertRow[]; status: PlantStatus; series: Series;
  lastWateringAt: number | null; latestScan: { disease_label: string | null; confidence: number | null; created_at: string } | null;
  now: number; children?: React.ReactNode;
}) {
  const now = useNow();
  const reduced = usePrefersReducedMotion();
  const [recent, setRecent] = useState<LiveReading[]>([]);
  const [series, setSeries] = useState(initialSeries);
  const [preview, setPreview] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toastTimer = useRef(0);

  const onReading = useCallback((r: LiveReading) => {
    setRecent((list) => [...list.filter((x) => Date.parse(x.taken_at) > Date.now() - 3_600_000), r]);
    if (r.moisture_pct == null || !plant.device_id) return;
    setSeries((s) => {
      const vals = s.byDevice[plant.device_id!] ?? [];
      if (!vals.length) return s;
      const t = Date.parse(r.taken_at), bucketMs = (s.until - s.since) / vals.length;
      if (t < s.until) return { ...s, byDevice: { [plant.device_id!]: [...vals.slice(0, -1), Number(r.moisture_pct)] } };
      const steps = Math.min(vals.length, Math.max(1, Math.ceil((t - s.until) / bucketMs)));
      return { ...s, since: s.since + steps * bucketMs, until: s.until + steps * bucketMs, byDevice: { [plant.device_id!]: [...vals.slice(steps), ...Array(steps - 1).fill(vals[vals.length - 1]), Number(r.moisture_pct)] } };
    });
  }, [plant.device_id]);
  useReadingsFeed(plant.device_id ? [plant.device_id] : [], onReading);

  // Live values: a 5-reading median of what arrived since the page loaded (PLAN.md 6.1), falling back
  // to the server's 1-hour median. Five readings smooth noise but follow a watering within ~15 s.
  const liveMed = (k: keyof LiveReading, fallback: number | null) => {
    const v = median(recent.slice(-5).map((r) => (r[k] == null ? null : Number(r[k]))));
    return v ?? fallback;
  };
  const m = liveMed('moisture_pct', status.now.moisture);
  const live = {
    moisture: m,
    lux: liveMed('lux', status.now.lux),
    airTemp: liveMed('air_temp_c', status.now.airTemp),
    rh: liveMed('air_rh', status.now.rh),
    soilTemp: liveMed('soil_temp_c', status.now.soilTemp),
  };
  const lastSeen = recent.length ? Date.parse(recent[recent.length - 1].taken_at) : status.lastReadingAt;
  const offline = !device || isOffline(lastSeen, now);
  const shownMoisture = preview ?? m;
  const droop = shownMoisture == null ? 0.6 : droopFrom(shownMoisture, status.lines.wet, status.lines.dry);
  const wet = shownMoisture == null ? 0.3 : Math.min(0.95, Math.max(0.1, (shownMoisture - status.lines.dry * 0.4) / (status.lines.wet - status.lines.dry * 0.4)));

  function onLogWatering() {
    start(async () => {
      const r = await logWatering(plant.id);
      setToast(r.ok ? 'Watering logged.' : r.error);
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 3500);
    });
  }

  const fc = status.forecast;
  const sp = plant.species;
  return (
    <>
      <header className="app-head">
        <div>
          <h1 className="app-h1">{plant.name}</h1>
          <p className="app-muted">{[sp?.display_name, plant.location].filter(Boolean).join(' · ') || 'No species picked yet'}</p>
        </div>
        <motion.button whileTap={{ scale: 0.97 }} className="app-btn app-btn-quiet" onClick={onLogWatering} disabled={pending}>Log a watering</motion.button>
      </header>

      <div className="detail">
        <div className="viewer">
          <div className="viewer-canvas">
            <Plant3D droop={droop} wet={wet} layout="center" orbit reduced={reduced} active />
          </div>
          <div className="viewer-foot">
            <label htmlFor="preview">Preview moisture {preview == null ? '' : `${preview}%`}</label>
            <input id="preview" type="range" min={5} max={70} value={preview ?? Math.round(m ?? 40)}
              onChange={(e) => setPreview(Number(e.target.value))} onDoubleClick={() => setPreview(null)} aria-describedby="previewHint" />
            <span id="previewHint" className="app-small">{preview == null ? 'Drag to see how the plant would look. Drag the plant to turn it.' : 'Showing a preview. Double-click the slider to go back to live.'}</span>
          </div>
        </div>

        <div className="detail-col">
          <div className="chips">
            <ReadingChip label="Soil moisture" value={live.moisture == null ? null : Math.round(live.moisture)} unit="%" color="var(--moisture)" offline={offline} live />
            <ReadingChip label="Light" value={live.lux == null ? null : Math.round(live.lux)} unit=" lx" color="var(--light)" offline={offline} />
            <ReadingChip label="Air" value={live.airTemp} unit=" °C" decimals={1} color="var(--air-temp)" offline={offline} />
            <ReadingChip label="Humidity" value={live.rh == null ? null : Math.round(live.rh)} unit="%" color="var(--humidity)" offline={offline} />
            <ReadingChip label="Roots" value={live.soilTemp} unit=" °C" decimals={1} color="var(--soil-temp)" offline={offline} />
          </div>
          <p className="app-small" style={{ margin: 0 }}>
            {device ? `${device.name} · last reading ${timeAgo(lastSeen, now)}` : 'No kit linked to this plant.'}
            {lastWateringAt ? ` · watered ${timeAgo(lastWateringAt, now)}` : ''}
          </p>

          {alerts.length > 0 && <ul className="alert-list">{alerts.map((a) => <AlertCard key={a.id} alert={a} />)}</ul>}

          <section className="app-card">
            <div className="why">
              <HealthRing score={status.health.score} />
              <div>
                <h2 className="app-h3">Why {status.health.score}</h2>
                {status.health.penalties.length ? (
                  <ul>{status.health.penalties.map((p) => <li key={p.metric}><span>{p.label}</span><b>−{Math.round(p.points)}</b></li>)}</ul>
                ) : <p className="app-muted">Every reading is inside {sp?.display_name ?? 'its'} range.</p>}
              </div>
            </div>
          </section>

          <section className="app-card">
            <h2 className="app-h3">Next watering</h2>
            {fc.status === 'ok' ? (
              <div className="forecast-line" style={{ marginTop: 8 }}>
                <span className="big">{friendlyTime(fc.dryLineAt, now)}</span>
                <span className="app-small">{clock(fc.dryLineAt)} · between {friendlyTime(fc.earliest, now).toLowerCase()} and {friendlyTime(fc.latest, now).toLowerCase()} · drying about {Math.max(1, fc.ratePerDay)}% a day</span>
              </div>
            ) : <p className="app-muted">{fc.message}</p>}
          </section>

          <section className="app-card">
            <h2 className="app-h3" style={{ marginBottom: 14 }}>Against its species</h2>
            <SpeciesBands status={status} live={live} />
            {latestScan && <p className="app-small" style={{ marginTop: 14 }}>Last leaf scan {timeAgo(latestScan.created_at, now)}: {latestScan.disease_label ?? 'not sure'}.</p>}
          </section>

          <section className="app-card">
            <h2 className="app-h3" style={{ marginBottom: 14 }}>The last 7 days</h2>
            <MoistureChart label={`Soil moisture for ${plant.name} over 7 days`} range="7d" since={series.since} until={series.until}
              lines={plant.device_id ? [{ id: plant.id, name: plant.name, color: '#6FD3E0', values: series.byDevice[plant.device_id] ?? [] }] : []}
              dryLine={{ value: status.lines.dry, label: 'Dry line' }} />
          </section>

          {children}
        </div>
      </div>

      <div className="toast-wrap" aria-live="polite">
        <AnimatePresence>
          {toast && (
            <motion.div className="toast" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>{toast}</motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
