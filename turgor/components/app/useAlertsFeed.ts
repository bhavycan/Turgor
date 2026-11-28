'use client';
// Supabase Realtime: alerts opening and clearing for the given plants (RLS applies).
import { useEffect, useRef } from 'react';
import type { AlertRow } from '@/lib/data';
import { subscribeAsUser } from './realtime';

export function useAlertsFeed(plantIds: string[], onAlert: (a: AlertRow, event: 'INSERT' | 'UPDATE') => void) {
  const cb = useRef(onAlert);
  useEffect(() => { cb.current = onAlert; });
  const key = [...plantIds].sort().join(',');
  useEffect(() => {
    if (!key) return;
    return subscribeAsUser<AlertRow>(`alerts:${key}`, { table: 'alerts', event: '*', filter: `plant_id=in.(${key})` }, (p) => {
      if (p.eventType === 'INSERT' || p.eventType === 'UPDATE') cb.current(p.new as AlertRow, p.eventType);
    });
  }, [key]);
}
