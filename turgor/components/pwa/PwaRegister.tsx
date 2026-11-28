'use client';
// Registers the service worker once the page has loaded (never competes with first paint).
import { useEffect } from 'react';
import { swRegistration } from './pwa';

export function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const go = () => { swRegistration().catch((e) => console.error('service worker', e)); };
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
    return () => window.removeEventListener('load', go);
  }, []);
  return null;
}
