'use client';
import { useEffect, useState } from 'react';

/** The current time, refreshed every `everyMs` (keeps render pure; "12 min ago" stays fresh). */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}
