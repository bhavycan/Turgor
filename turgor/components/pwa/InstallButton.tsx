'use client';
// "Install app": shown only when Chrome says Turgor can be installed (Android, desktop Chrome/Edge).
import { useSyncExternalStore } from 'react';
import { installAvailable, onInstallChange, promptInstall } from './pwa';

export function InstallButton() {
  const available = useSyncExternalStore(onInstallChange, installAvailable, () => false);
  if (!available) return null;
  return (
    <button type="button" className="app-btn app-btn-quiet" onClick={() => { void promptInstall(); }} style={{ width: '100%' }}>
      Install app
    </button>
  );
}
