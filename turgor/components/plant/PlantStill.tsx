// Pre-rendered posture image, one per 5% droop step (public/plant-stills/droop-000.webp … droop-100.webp).
// Used as the no-WebGL fallback and in small cards (never one <Canvas> per card).
import styles from './PlantStill.module.css';

import { stillSrc } from './still-src';
export { stillSrc };

export function PlantStill({ droop, layout = 'center', className = '', alt = '' }: { droop: number; layout?: 'side' | 'center'; className?: string; alt?: string }) {
  return (
    <div className={`${styles.wrap} ${layout === 'side' ? styles.side : styles.center} ${className}`} data-plant="still">
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny local stills swapped per droop step */}
      <img src={stillSrc(droop)} alt={alt} width={800} height={800} decoding="async" />
    </div>
  );
}
