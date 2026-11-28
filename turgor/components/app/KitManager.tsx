'use client';
// Kits: create one (token shown once), see when it last reported, and calibrate the moisture probe
// with live raw values (dry air = 0%, water = 100%).
import { useState, useTransition } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { DeviceRow } from '@/lib/data';
import { createDevice, saveCalibration } from '@/app/app/actions';
import { median } from '@/lib/health';
import { SPRING } from '@/lib/motion-tokens';
import { useReadingsFeed } from './useReadingsFeed';
import { isOffline, timeAgo } from './format';
import { useNow } from './useNow';

export function KitManager({ devices }: { devices: DeviceRow[] }) {
  const now = useNow();
  const [name, setName] = useState('');
  const [created, setCreated] = useState<{ token: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [calibrating, setCalibrating] = useState<string | null>(null);

  function add(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await createDevice(name);
      if (r.ok) { setCreated({ token: r.token, name: name || 'My kit' }); setName(''); setError(null); } else setError(r.error);
    });
  }

  return (
    <div className="kit-list">
      <AnimatePresence>
        {created && (
          <motion.section className="app-card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
            <h2 className="app-h3">{created.name} is ready</h2>
            <p className="app-muted">Copy this token now. Only its fingerprint is stored, so it can&apos;t be shown again.</p>
            <div className="token-box"><span>{created.token}</span>
              <button type="button" className="app-btn app-btn-quiet" onClick={() => navigator.clipboard?.writeText(created.token)}>Copy</button>
            </div>
            <ol className="steps">
              <li>Flash <code>firmware/turgor-esp32</code> to the ESP32.</li>
              <li>Join the <b>Turgor-Setup</b> Wi-Fi from your phone, pick your home Wi-Fi, and paste the app URL and this token.</li>
              <li>The first reading shows up here in under a minute. Then calibrate the probe below.</li>
            </ol>
          </motion.section>
        )}
      </AnimatePresence>

      {devices.length === 0 && !created && (
        <section className="app-card">
          <h2 className="app-h3">No kit yet.</h2>
          <p className="app-muted">Create one below. You&apos;ll get a token to type into the ESP32 the first time it starts.</p>
        </section>
      )}

      {devices.map((d) => {
        const off = isOffline(d.last_seen_at, now);
        return (
          <section key={d.id} className="app-card">
            <div className="kit-row">
              <div>
                <h2 className="app-h3">{d.name}</h2>
                <p className="app-small" style={{ margin: '4px 0 0' }}>
                  {d.last_seen_at ? `Last reading ${timeAgo(d.last_seen_at, now)}` : 'No readings yet'}
                  {d.fw_version ? ` · firmware ${d.fw_version}` : ''}
                  {' · '}{d.moisture_raw_dry != null ? `calibrated (dry ${d.moisture_raw_dry}, wet ${d.moisture_raw_wet})` : 'not calibrated'}
                </p>
                {off && d.last_seen_at && <p className="app-note">Your kit stopped sending readings at {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(Date.parse(d.last_seen_at))}. Check power and Wi-Fi.</p>}
              </div>
              <button type="button" className="app-btn app-btn-ghost" onClick={() => setCalibrating(calibrating === d.id ? null : d.id)}>
                {calibrating === d.id ? 'Close' : 'Calibrate the probe'}
              </button>
            </div>
            <AnimatePresence>{calibrating === d.id && <Calibration device={d} onDone={() => setCalibrating(null)} />}</AnimatePresence>
          </section>
        );
      })}

      <section className="app-card">
        <h2 className="app-h3">Add a kit</h2>
        <form onSubmit={add} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 240px' }}>
            <label className="app-label" htmlFor="kitname">Name</label>
            <input id="kitname" className="app-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Balcony kit" maxLength={40} />
          </div>
          <motion.button whileTap={{ scale: 0.97 }} className="app-btn app-btn-accent" disabled={pending}>Create kit</motion.button>
        </form>
        {error && <p className="app-error">{error}</p>}
      </section>
    </div>
  );
}

function Calibration({ device, onDone }: { device: DeviceRow; onDone: () => void }) {
  const [raws, setRaws] = useState<number[]>([]);
  const [dry, setDry] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useReadingsFeed([device.id], (r) => { if (r.moisture_raw != null) setRaws((l) => [...l.slice(-9), Number(r.moisture_raw)]); });
  const current = median(raws);
  const step = dry == null ? 1 : 2;

  function save() {
    if (current == null) return;
    if (step === 1) { setDry(current); return; }
    start(async () => {
      const r = await saveCalibration(device.id, dry!, current);
      if (r.ok) { setMsg('Calibration saved.'); setTimeout(onDone, 1200); } else setMsg(r.error);
    });
  }

  return (
    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} style={{ overflow: 'hidden' }}>
      <div style={{ marginTop: 18, display: 'grid', gap: 10 }}>
        <p className="app-muted">Hold <b>BOOT</b> on the ESP32 for 3 seconds. It sends the raw value every 2 seconds for 2 minutes.</p>
        <p><b>Step {step} of 2.</b> {step === 1 ? 'Hold the probe in dry air, then save.' : 'Stand the probe in a glass of water up to the line, wait for the number to settle, then save.'}</p>
        <div className="raw-big" aria-live="polite">{current == null ? '…' : Math.round(current)}</div>
        <p className="app-small">{raws.length ? `Median of the last ${raws.length} raw readings.` : 'Waiting for raw readings from the kit.'}{dry != null ? ` Dry air: ${Math.round(dry)}.` : ''}</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <motion.button whileTap={{ scale: 0.97 }} type="button" className="app-btn app-btn-accent" disabled={current == null || pending} onClick={save}>
            {step === 1 ? 'Save dry value' : 'Save wet value'}
          </motion.button>
          {dry != null && <button type="button" className="app-btn app-btn-plain" onClick={() => setDry(null)}>Start over</button>}
        </div>
        {msg && <p className={msg.startsWith('Calibration') ? 'app-ok' : 'app-error'}>{msg}</p>}
      </div>
    </motion.div>
  );
}
