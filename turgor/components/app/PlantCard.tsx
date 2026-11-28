'use client';
// Plant card (ANIMATION_STYLE.md section 8): hover lifts 4 px and the panel lightens (0.5 s sap);
// the posture thumbnail tilts ±2° toward the pointer. The posture is the health readout.
import Link from 'next/link';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { stillSrc } from '@/components/plant/still-src';
import { EASE } from '@/lib/motion-tokens';
import { ReadingChip } from './ReadingChip';

export type CardStatus = { label: string; tone: 'urgent' | 'warn' | 'ok' | 'quiet' };

export function PlantCard({ id, name, location, droop, moisture, offline, status }: {
  id: string; name: string; location: string | null; droop: number; moisture: number | null; offline: boolean; status: CardStatus;
}) {
  const px = useMotionValue(0);
  const tilt = useSpring(useTransform(px, [-1, 1], [-2, 2]), { stiffness: 200, damping: 22 });
  return (
    <motion.div whileHover={{ y: -4 }} transition={{ duration: 0.5, ease: EASE.sap }}
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); px.set(((e.clientX - r.left) / r.width) * 2 - 1); }}
      onPointerLeave={() => px.set(0)}>
      <Link href={`/app/plants/${id}`} className="plant-card">
        <div className="thumb">
          <motion.img src={stillSrc(droop)} alt={`${name}, ${droop > 0.6 ? 'drooping' : droop > 0.3 ? 'a little limp' : 'standing up'}`} style={{ rotate: tilt }} width={400} height={400} />
        </div>
        <div className="meta">
          <div>
            <div className="app-h3">{name}</div>
            {location && <div className="app-small">{location}</div>}
          </div>
          <span className={`status ${status.tone}`}>{status.label}</span>
        </div>
        <ReadingChip label="Soil moisture" value={moisture} unit="%" color="var(--moisture)" offline={offline} live />
      </Link>
    </motion.div>
  );
}
