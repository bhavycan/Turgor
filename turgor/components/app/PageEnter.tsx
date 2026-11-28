'use client';
import { motion } from 'motion/react';
import { DUR, EASE } from '@/lib/motion-tokens';

export function PageEnter({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.ui, ease: EASE.sap }}>
      {children}
    </motion.div>
  );
}
