// Turgor service worker: alert notifications, and a friendly page when there's no connection.
// It deliberately caches nothing else, so readings and pages are never shown stale.
const CACHE = 'turgor-offline-v2';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/icons/badge-96.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Page loads go to the network; only if that fails do we show the offline page. The offline page's
// own icons come from the cache, so it looks right with no connection.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()));
    return;
  }
  const url = new URL(req.url);
  if (req.method === 'GET' && url.origin === self.location.origin && PRECACHE.includes(url.pathname)) {
    event.respondWith(fetch(req).catch(async () => (await caches.match(url.pathname)) || Response.error()));
  }
});

// A push from the server: { title, body, url, tag, urgent }
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'Turgor';
  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag,                 // a newer alert of the same kind replaces the older one
      renotify: !!data.tag,
      requireInteraction: !!data.urgent,
      vibrate: data.urgent ? [120, 60, 120] : [80],
      data: { url: data.url || '/app' },
    });
    // let open pages know (used by tests and to refresh alert lists)
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'push', title, body: data.body });
  })());
});

// Tapping a notification opens (or focuses) the plant it is about.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data && event.notification.data.url || '/app', self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const same = wins.find((w) => w.url === url);
    if (same) return same.focus();
    if (wins[0]) { await wins[0].focus(); return wins[0].navigate(url); }
    return self.clients.openWindow(url);
  })());
});
