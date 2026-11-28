'use client';
// "Turn on alerts": notifications for urgent and warning alerts (Water now, Too hot, Kit offline…).
// Permission is only asked when the user taps, never on page load.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import { currentSubscription, disablePush, enablePush, pushSupported } from './pwa';

type State = 'loading' | 'unsupported' | 'off' | 'on' | 'denied' | 'error' | 'ios-install';
const noop = () => () => {};
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function PushToggle({ compact = false }: { compact?: boolean }) {
  const supported = useSyncExternalStore(noop, pushSupported, () => null);
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (supported === null) return;
    let alive = true;
    (async () => {
      let s: State;
      if (!supported) s = isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
      else if (Notification.permission === 'denied') s = 'denied';
      else s = (await currentSubscription()) && Notification.permission === 'granted' ? 'on' : 'off';
      if (alive) setState(s);
    })();
    return () => { alive = false; };
  }, [supported]);

  async function toggle() {
    setBusy(true);
    try {
      if (state === 'on') { await disablePush(); setState('off'); }
      else setState(await enablePush());
    } finally { setBusy(false); }
  }

  if (state === 'loading' || (compact && (state === 'on' || state === 'unsupported'))) return null;

  const text: Record<Exclude<State, 'loading'>, string> = {
    off: 'Get a notification when a plant needs water, gets too hot, or the kit goes offline.',
    on: 'Alerts are on for this device.',
    denied: 'Notifications are blocked for this site. Allow them in your browser settings, then come back.',
    error: "That didn't work. Check your connection and try again.",
    unsupported: "This browser can't show notifications. Try Chrome on Android, or install the app.",
    'ios-install': 'On iPhone, tap Share, then Add to Home Screen. Open Turgor from there to turn on alerts.',
  };

  return (
    <div className={`app-card push-card${compact ? ' compact' : ''}`} role="status">
      <div>
        <h2 className="app-h3">{state === 'on' ? 'Alerts on this phone' : 'Turn on alerts'}</h2>
        <p className="app-small" style={{ margin: '4px 0 0' }}>{text[state]}</p>
      </div>
      {(state === 'off' || state === 'on' || state === 'error') && (
        <motion.button whileTap={{ scale: 0.97 }} type="button" className={`app-btn ${state === 'on' ? 'app-btn-ghost' : 'app-btn-accent'}`} onClick={toggle} disabled={busy}>
          {busy ? 'One moment…' : state === 'on' ? 'Turn off' : 'Turn on alerts'}
        </motion.button>
      )}
    </div>
  );
}
