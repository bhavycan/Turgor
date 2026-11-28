'use client';
// Leaf scan (PLAN.md 6.6, ANIMATION_STYLE.md section 8): camera or upload → centre square crop →
// Gemini vision on the server → result sheet. Frame corners breathe, the scan line sweeps until
// the answer comes back, and the result sheet springs up (drag down to close).
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { gsap } from '@/lib/gsap';
import { SPRING } from '@/lib/motion-tokens';
import { centerSquare, type Diagnosis } from '@/lib/leaf';

type Plant = { id: string; name: string; species: { pid: string; display_name: string | null } | null };
const SIDE = 896; // sent to the server: plenty for spots, small enough to upload fast

export function LeafScanner({ plants, enabled }: { plants: Plant[]; enabled: boolean }) {
  const [plantId, setPlantId] = useState(plants[0]?.id ?? '');
  const plant = plants.find((p) => p.id === plantId) ?? null;
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Diagnosis | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => () => camera?.getTracks().forEach((t) => t.stop()), [camera]);
  useEffect(() => { if (video.current && camera) video.current.srcObject = camera; }, [camera]);

  useEffect(() => {
    if (!frame.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.to('.scan-corners', { scale: 1.03, duration: 1.2, ease: 'turgor', yoyo: true, repeat: -1 });
      if (busy) gsap.fromTo('.scan-line', { yPercent: 0 }, { yPercent: 100, duration: 1.4, ease: 'turgor', yoyo: true, repeat: -1 });
    }, frame);
    return () => ctx.revert();
  }, [busy, camera, photo]);

  async function startCamera() {
    setNote(null);
    try {
      setCamera(await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }));
      setPhoto(null); setResult(null);
    } catch {
      setNote('The camera is blocked or missing. Upload a photo instead.');
    }
  }

  async function analyse(source: CanvasImageSource, w: number, h: number) {
    if (!plant) return;
    setBusy(true); setResult(null); setNote(null);
    try {
      const [sx, sy, side] = centerSquare(w, h);
      const c = document.createElement('canvas');
      c.width = c.height = Math.min(side, SIDE);
      c.getContext('2d')!.drawImage(source, sx, sy, side, side, 0, 0, c.width, c.height);
      setPhoto(c.toDataURL('image/jpeg', 0.85));
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
      if (!blob) throw new Error('could not encode photo');
      const body = new FormData();
      body.set('plant_id', plant.id);
      body.set('image', blob, 'leaf.jpg');
      const res = await fetch('/api/scans', { method: 'POST', body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setNote(json.error ?? 'The scan failed. Try again.'); return; }
      setResult(json.diagnosis as Diagnosis);
    } catch (e) {
      console.error(e);
      setNote('The scan failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function capture() {
    const v = video.current;
    if (!v) return;
    camera?.getTracks().forEach((t) => t.stop());
    setCamera(null);
    void analyse(v, v.videoWidth, v.videoHeight);
  }

  async function upload(file: File) {
    const img = await createImageBitmap(file);
    setCamera(null);
    await analyse(img, img.width, img.height);
  }

  if (!plants.length) return <p className="app-muted">Add a plant first, then scan its leaves. <Link href="/app/plants/new">Add a plant</Link></p>;

  return (
    <div className="scan">
      <div className="app-card" style={{ display: 'grid', gap: 12 }}>
        <label className="app-label" htmlFor="scanplant" style={{ margin: 0 }}>Which plant?</label>
        <select id="scanplant" className="app-select" value={plantId} onChange={(e) => { setPlantId(e.target.value); setResult(null); }}>
          {plants.map((p) => <option key={p.id} value={p.id}>{p.name}{p.species?.display_name ? ` (${p.species.display_name})` : ''}</option>)}
        </select>
        {enabled
          ? <p className="app-small" style={{ margin: 0 }}>Photograph one leaf, filling the frame, in daylight. The photo is sent to Google Gemini to be checked.</p>
          : <p className="app-note" role="status">Leaf scans need a Gemini API key. Add <code>GEMINI_API_KEY</code> to <code>.env.local</code>.</p>}
      </div>

      {enabled && (
        <>
          <div className="scan-frame" ref={frame}>
            {camera ? <video ref={video} autoPlay playsInline muted /> : photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- a local data URL of the photo being scanned
              <img src={photo} alt="The leaf being scanned" />
            ) : <p className="app-small">Use the camera or upload a photo of one leaf.</p>}
            <div className="scan-corners" aria-hidden="true"><i /><i /><i /><i /></div>
            {busy && <div className="scan-line" aria-hidden="true" />}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {camera
              ? <motion.button whileTap={{ scale: 0.97 }} className="app-btn app-btn-accent" onClick={capture}>Scan this leaf</motion.button>
              : <motion.button whileTap={{ scale: 0.97 }} className="app-btn app-btn-accent" onClick={startCamera} disabled={busy}>Use the camera</motion.button>}
            <label className="app-btn app-btn-ghost">
              Upload a photo
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
            </label>
          </div>
          {busy && <p className="app-small" role="status">Looking at the leaf…</p>}
        </>
      )}
      {note && <p className="app-error" role="alert">{note}</p>}

      <AnimatePresence>
        {result && (
          <motion.div className="sheet" role="dialog" aria-label="Scan result" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={SPRING}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => { if (i.offset.y > 120) setResult(null); }}>
            <span className="sheet-grip" aria-hidden="true" />
            {result.kind === 'sure' && (
              <>
                <h2 className="app-h2">{result.title}</h2>
                <p className="app-small">{Math.round(result.top.p * 100)}% confident</p>
                {result.steps.length > 0 && <ol className="steps">{result.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
              </>
            )}
            {result.kind === 'not-sure' && (
              <>
                <h2 className="app-h2">{result.message}</h2>
                <ul className="steps">{result.top3.map((m) => <li key={m.label}>{m.label} <span className="app-small">{Math.round(m.p * 100)}%</span></li>)}</ul>
              </>
            )}
            {result.kind === 'unusable' && <h2 className="app-h2">{result.message}</h2>}
            {plant && result.kind !== 'unusable' && <p className="app-small" style={{ marginTop: 12 }}>Ask the plant doctor on <Link href={`/app/plants/${plant.id}`}>{plant.name}&apos;s page</Link> for more.</p>}
            <button type="button" className="app-btn app-btn-quiet" style={{ marginTop: 16 }} onClick={() => setResult(null)}>Done</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
