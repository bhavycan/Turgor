'use client';
import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { createPlant } from '@/app/app/actions';

type Hit = { pid: string; display_name: string; source: string };

export function AddPlantForm({ devices }: { devices: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createPlant, undefined);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [picked, setPicked] = useState<Hit | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (picked && picked.display_name === q) return;
    const ctrl = new AbortController();
    const id = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/species?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (r.ok) setHits((await r.json()).results ?? []);
      } catch { /* typing faster than the network */ }
    }, 250);
    return () => { ctrl.abort(); window.clearTimeout(id); };
  }, [q, picked]);

  async function pick(h: Hit) {
    setChecking(true);
    const r = await fetch(`/api/species?pid=${encodeURIComponent(h.pid)}`); // caches its ranges
    setChecking(false);
    if (r.ok) { setPicked(h); setQ(h.display_name); setHits([]); }
  }

  return (
    <form action={action} className="app-card" style={{ maxWidth: 640 }}>
      <label className="app-label" htmlFor="name">Name</label>
      <input id="name" name="name" className="app-input" required maxLength={40} placeholder="Tulsi" />

      <label className="app-label" htmlFor="species">Species</label>
      <input id="species" className="app-input" value={q} autoComplete="off" placeholder="Search, for example ocimum or basil"
        onChange={(e) => { setQ(e.target.value); setPicked(null); }} aria-describedby="speciesHint" />
      <input type="hidden" name="species_pid" value={picked?.pid ?? ''} />
      <p id="speciesHint" className="app-small" style={{ margin: '6px 0 0' }}>
        {picked ? `Using ranges for ${picked.display_name}.` : 'Ranges come from Open Plantbook. If yours is missing, pick a general group.'}
      </p>
      {hits.length > 0 && !picked && (
        <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 6 }} data-lenis-prevent>
          {hits.slice(0, 10).map((h) => (
            <li key={h.pid}>
              <button type="button" className="app-btn app-btn-quiet" style={{ width: '100%', justifyContent: 'flex-start' }} disabled={checking} onClick={() => pick(h)}>
                {h.display_name}{h.source === 'openplantbook' ? <span className="app-small" style={{ marginLeft: 8 }}>{h.pid}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className="app-label" htmlFor="device">Kit</label>
      {devices.length ? (
        <select id="device" name="device_id" className="app-select" defaultValue={devices[0].id}>
          {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          <option value="">No kit yet</option>
        </select>
      ) : <p className="app-small" style={{ margin: 0 }}>No kits yet. <Link href="/app/kit">Create one</Link>, or add the plant now and link it later.</p>}

      <label className="app-label" htmlFor="location">Where it lives</label>
      <input id="location" name="location" className="app-input" maxLength={60} placeholder="Balcony, east window" />

      <div style={{ marginTop: 22, display: 'flex', gap: 10 }}>
        <motion.button whileTap={{ scale: 0.97 }} className="app-btn app-btn-accent" disabled={pending}>Add the plant</motion.button>
        <Link href="/app" className="app-btn app-btn-plain">Cancel</Link>
      </div>
      {state && !state.ok && <p className="app-error">{state.error}</p>}
    </form>
  );
}
