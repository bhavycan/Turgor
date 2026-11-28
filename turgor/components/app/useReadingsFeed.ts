'use client';
// Supabase Realtime: new rows in `readings` for the given devices. RLS applies to realtime too,
// so a user only ever receives their own devices' readings.
import { useEffect, useRef } from 'react';
import { subscribeAsUser } from './realtime';

export type LiveReading = {
  device_id: string; taken_at: string; moisture_pct: number | null; moisture_raw: number | null;
  air_temp_c: number | null; air_rh: number | null; lux: number | null; soil_temp_c: number | null;
};

export function useReadingsFeed(deviceIds: string[], onReading: (r: LiveReading) => void) {
  const cb = useRef(onReading);
  useEffect(() => { cb.current = onReading; });
  const key = [...deviceIds].sort().join(',');
  useEffect(() => {
    if (!key) return;
    return subscribeAsUser<LiveReading>(`readings:${key}`, { table: 'readings', event: 'INSERT', filter: `device_id=in.(${key})` },
      (p) => { if (p.eventType === 'INSERT') cb.current(p.new as LiveReading); });
  }, [key]);
}
