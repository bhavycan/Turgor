'use client';
// Dashboard: plant cards whose posture follows live moisture, "Today" alerts, and the moisture
// chart (24 h / 7 d / 30 d) that draws in once, morphs on range change and extends live.
import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence } from 'motion/react';
import { createClient } from '@/lib/supabase/client';
import { droopFrom } from '@/lib/turgor';
import { fillSeries, RANGES, type RangeId } from '@/lib/plant-status';
import type { AlertRow, DeviceRow, LatestReading, PlantRow, Series } from '@/lib/data';
import { stillSrc } from '@/components/plant/still-src';
import { PlantCard, type CardStatus } from './PlantCard';
import { AlertCard } from './AlertCard';
import { MoistureChart } from './MoistureChart';
import { useReadingsFeed, type LiveReading } from './useReadingsFeed';
import { useAlertsFeed } from './useAlertsFeed';
import { isOffline, SERIES_COLORS } from './format';
import { useNow } from './useNow';

const linesOf = (p: PlantRow) => ({ dry: p.dry_line ?? p.species?.min_soil_moist ?? 30, wet: p.wet_line ?? p.species?.max_soil_moist ?? 55 });

function statusOf(open: AlertRow[], offline: boolean, hasDevice: boolean): CardStatus {
  const kinds = new Set(open.map((a) => a.kind));
  if (!hasDevice) return { label: 'No kit yet', tone: 'quiet' };
  if (kinds.has('sensor_offline') || offline) return { label: 'Kit offline', tone: 'quiet' };
  if (kinds.has('water_now')) return { label: 'Needs water', tone: 'urgent' };
  if (kinds.has('heat')) return { label: 'Too hot', tone: 'urgent' };
  if (kinds.has('water_soon')) return { label: 'Water soon', tone: 'warn' };
  if (kinds.has('overwatered')) return { label: 'Too wet', tone: 'warn' };
  if (open.length) return { label: 'Check it', tone: 'warn' };
  return { label: 'Doing fine', tone: 'ok' };
}

export function LiveDashboard({ plants, devices, alerts: initialAlerts, latest: initialLatest, series: initialSeries }: {
  plants: PlantRow[]; devices: DeviceRow[]; alerts: AlertRow[]; latest: LatestReading[]; series: Series;
}) {
  const [latest, setLatest] = useState(() => Object.fromEntries(initialLatest.map((r) => [r.device_id, r])) as Record<string, LatestReading>);
  const [series, setSeries] = useState(initialSeries);
  const [range, setRange] = useState<RangeId>('24h');
  const [loading, setLoading] = useState(false);
  const [alerts, setAlerts] = useState(initialAlerts);
  const [freshAlerts, setFresh] = useState<Set<number>>(new Set());
  const now = useNow();
  const deviceIds = useMemo(() => [...new Set(plants.map((p) => p.device_id).filter((x): x is string => !!x))], [plants]);
  const plantIds = useMemo(() => plants.map((p) => p.id), [plants]);

  // A live reading: update the card, and extend the chart (shift by one bucket when time moves on).
  const onReading = useCallback((r: LiveReading) => {
    setLatest((m) => ({ ...m, [r.device_id]: { ...m[r.device_id], ...r } }));
    if (r.moisture_pct == null) return;
    setSeries((s) => {
      const vals = s.byDevice[r.device_id];
      if (!vals) return s;
      const bucketMs = (s.until - s.since) / vals.length;
      const t = Date.parse(r.taken_at);
      const m = Number(r.moisture_pct);
      if (t < s.until) return { ...s, byDevice: { ...s.byDevice, [r.device_id]: [...vals.slice(0, -1), m] } };
      const steps = Math.min(vals.length, Math.max(1, Math.ceil((t - s.until) / bucketMs)));
      const byDevice = Object.fromEntries(Object.entries(s.byDevice).map(([id, v]) => {
        const next = [...v.slice(steps), ...Array(steps).fill(v[v.length - 1])];
        if (id === r.device_id) next[next.length - 1] = m;
        return [id, next];
      }));
      return { ...s, since: s.since + steps * bucketMs, until: s.until + steps * bucketMs, byDevice };
    });
  }, []);
  useReadingsFeed(deviceIds, onReading);

  useAlertsFeed(plantIds, (a, event) => {
    setAlerts((list) => {
      const rest = list.filter((x) => x.id !== a.id);
      return event === 'INSERT' || !a.cleared_at ? [a, ...rest] : rest;
    });
    if (event === 'INSERT') setFresh((s) => new Set(s).add(a.id));
  });

  async function changeRange(r: RangeId) {
    if (r === range) return;
    setRange(r);
    setLoading(true);
    const { ms, buckets } = RANGES[r];
    const until = Date.now(), since = until - ms;
    const { data } = await createClient().rpc('moisture_series', {
      p_devices: deviceIds, p_since: new Date(since).toISOString(), p_until: new Date(until + 1000).toISOString(), p_buckets: buckets,
    });
    const rows = (data ?? []) as { device_id: string; bucket: number; moisture: number | null }[];
    setSeries({ range: r, since, until, byDevice: Object.fromEntries(deviceIds.map((id) => [id, fillSeries(rows.filter((x) => x.device_id === id), buckets)])) });
    setLoading(false);
  }

  if (!plants.length) {
    return (
      <div className="app-panel empty">
        <div className="thumb">
          {/* eslint-disable-next-line @next/next/no-img-element -- a wilted posture still; nothing loops in the empty state */}
          <img src={stillSrc(1)} alt="A wilted plant in a pot" width={400} height={400} style={{ width: '100%', height: 'auto' }} />
        </div>
        <div>
          <h2 className="app-h1">No plants yet.</h2>
          <p className="app-muted">Add your first plant, then plug in the kit.</p>
          <p style={{ marginTop: 20 }}><Link href="/app/plants/new" className="app-btn app-btn-accent">Add a plant</Link></p>
        </div>
      </div>
    );
  }

  const deviceById = Object.fromEntries(devices.map((d) => [d.id, d]));
  const chartLines = plants.filter((p) => p.device_id).map((p, i) => ({
    id: p.id, name: p.name, color: SERIES_COLORS[i % SERIES_COLORS.length], values: series.byDevice[p.device_id!] ?? [],
  }));
  const first = plants.find((p) => p.device_id);

  return (
    <>
      <section className="app-section" style={{ marginTop: 0 }}>
        <h2 className="app-h2">Today</h2>
        {alerts.length ? (
          <ul className="alert-list">
            <AnimatePresence initial={false}>
              {alerts.map((a) => <AlertCard key={a.id} alert={{ ...a, plantName: plants.find((p) => p.id === a.plant_id)?.name }} fresh={freshAlerts.has(a.id)} />)}
            </AnimatePresence>
          </ul>
        ) : <p className="app-muted">Nothing needs doing right now.</p>}
      </section>

      <section className="app-section">
        <div className="plant-grid">
          {plants.map((p) => {
            const r = p.device_id ? latest[p.device_id] : undefined;
            const lines = linesOf(p);
            const m = r?.moisture_pct == null ? null : Number(r.moisture_pct);
            const offline = !p.device_id || isOffline(deviceById[p.device_id]?.last_seen_at ?? r?.taken_at ?? null, now);
            return (
              <PlantCard key={p.id} id={p.id} name={p.name} location={p.location}
                droop={m == null ? 0.6 : droopFrom(m, lines.wet, lines.dry)} moisture={m} offline={offline}
                status={statusOf(alerts.filter((a) => a.plant_id === p.id), offline, !!p.device_id)} />
            );
          })}
        </div>
      </section>

      {chartLines.length > 0 && (
        <section className="app-section app-panel">
          <h2 className="app-h2">Soil moisture</h2>
          <div style={{ marginTop: 16 }}>
            <MoistureChart label="Soil moisture for every pot" lines={chartLines} range={range} onRange={changeRange} loading={loading}
              since={series.since} until={series.until}
              dryLine={first ? { value: linesOf(first).dry, label: `${first.name} dry line` } : null} />
          </div>
        </section>
      )}
    </>
  );
}
