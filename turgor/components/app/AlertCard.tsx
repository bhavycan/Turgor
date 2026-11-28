'use client';
// New alerts enter at the top with `layout` so the others shift; urgent ones pulse the border once.
import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { gsap } from '@/lib/gsap';
import { SPRING } from '@/lib/motion-tokens';
import { clock, timeAgo } from './format';

export type AlertView = { id: number; severity: 'info' | 'warn' | 'urgent'; message: string; opened_at: string; cleared_at?: string | null; plantName?: string };

export function AlertCard({ alert, fresh = false }: { alert: AlertView; fresh?: boolean }) {
  const glow = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!fresh || alert.severity !== 'urgent' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(glow.current, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'sap', yoyo: true, repeat: 1 });
  }, [fresh, alert.severity]);
  return (
    <motion.li layout transition={SPRING} initial={fresh ? { opacity: 0, y: -12 } : false} animate={{ opacity: 1, y: 0 }}
      className={`alert-card ${alert.severity}${alert.cleared_at ? ' cleared' : ''}`}>
      <span className="dot" aria-hidden="true" />
      <div>
        <div>{alert.message}</div>
        <div className="when">
          {alert.plantName ? `${alert.plantName} · ` : ''}{timeAgo(alert.opened_at)}
          {alert.cleared_at ? ` · resolved ${clock(alert.cleared_at)}` : ''}
        </div>
      </div>
      <span className="glow" ref={glow} aria-hidden="true" />
    </motion.li>
  );
}
