'use client';
// Doctor chat (ANIMATION_STYLE.md section 8): typing dots until the first token, then tokens appear as
// they stream (no fake typewriter); new messages `layout` into place.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SPRING } from '@/lib/motion-tokens';
import type { DoctorMessage } from '@/lib/data';

type Msg = { id: string; role: 'user' | 'assistant'; content: string; pending?: boolean };

export function DoctorChat({ plantId, plantName, initial, enabled }: { plantId: string; plantName: string; initial: DoctorMessage[]; enabled: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>(() => initial.map((m) => ({ id: String(m.id), role: m.role, content: m.content })));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [msgs]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    setText(''); setError(null); setBusy(true);
    const aid = `a${Date.now()}`;
    setMsgs((m) => [...m, { id: `u${Date.now()}`, role: 'user', content: q }, { id: aid, role: 'assistant', content: '', pending: true }]);
    try {
      const res = await fetch('/api/doctor', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plant_id: plantId, message: q }) });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        setMsgs((m) => m.filter((x) => x.id !== aid));
        setError(j.error ?? 'The plant doctor is busy. Try again in a minute.');
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        setMsgs((m) => m.map((x) => (x.id === aid ? { ...x, content: x.content + chunk, pending: false } : x)));
      }
    } catch {
      setError('The connection dropped. Try again.');
    } finally {
      setMsgs((m) => m.map((x) => (x.id === aid ? { ...x, pending: false } : x)).filter((x) => x.role === 'user' || x.content || x.pending));
      setBusy(false);
    }
  }

  return (
    <section className="app-card doctor">
      <h2 className="app-h3">Ask the plant doctor</h2>
      <p className="app-small" style={{ margin: '4px 0 12px' }}>Answers come from Google Gemini, using {plantName}&apos;s last 7 days of readings and its latest leaf scan. Advice, not a botanist.</p>
      <div className="doctor-list" ref={list} data-lenis-prevent aria-live="polite">
        {msgs.length === 0 && <p className="app-small">Try: &ldquo;When should I water {plantName} next?&rdquo; or &ldquo;Why is it drooping?&rdquo;</p>}
        <AnimatePresence initial={false}>
          {msgs.map((m) => (
            <motion.div key={m.id} layout transition={SPRING} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className={`bubble ${m.role === 'user' ? 'me' : 'bot'}`}>
              {m.pending && !m.content ? <span className="typing" aria-label="The doctor is typing"><i /><i /><i /></span> : m.content}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {enabled ? (
        <form onSubmit={ask} className="doctor-form">
          <label htmlFor="ask" className="visually-hidden">Your question</label>
          <input id="ask" className="app-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={`Ask about ${plantName}`} disabled={busy} />
          <motion.button whileTap={{ scale: 0.97 }} className="app-btn app-btn-accent" disabled={busy || !text.trim()}>Ask</motion.button>
        </form>
      ) : <p className="app-note">The plant doctor needs a Gemini API key. Add <code>GEMINI_API_KEY</code> to <code>.env.local</code>.</p>}
      {error && <p className="app-error" role="alert">{error}</p>}
    </section>
  );
}
