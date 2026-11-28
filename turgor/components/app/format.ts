// Small formatting helpers shared by app components (Indian time and number style).
export function timeAgo(t: number | string | null, now = Date.now()) {
  if (t == null) return 'never';
  const ms = now - (typeof t === 'string' ? Date.parse(t) : t);
  const m = Math.round(ms / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function clock(t: number | string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(typeof t === 'string' ? Date.parse(t) : t);
}

export const SERIES_COLORS = ['#6FD3E0', '#F2C14E', '#B9A6FF', '#D9A47A', '#F59E6B', '#7FE0B0'];
export const OFFLINE_MS = 15 * 60_000;
export const isOffline = (lastSeen: string | number | null, now = Date.now()) =>
  lastSeen == null || now - (typeof lastSeen === 'string' ? Date.parse(lastSeen) : lastSeen) > OFFLINE_MS;
