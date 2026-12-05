// Minimal offline support: network-first for the page, cache-first for hashed
// assets, models and images (music streams straight from the network). Bump CACHE to invalidate.
const CACHE = 'goc-v4';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './models/greyhound-realistic.glb', './brand/logo.webp'])).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Music streams with range requests; let the browser handle it (no caching partial audio).
  if (req.headers.has('range') || new URL(req.url).pathname.includes('/music/')) return;
  // Manifests change when new recordings land: always ask the network first.
  if (req.mode === 'navigate' || new URL(req.url).pathname.endsWith('manifest.json')) {
    e.respondWith(fetch(req).then((res) => {
      caches.open(CACHE).then((c) => c.put(req, res.clone()));
      return res;
    }).catch(() => caches.match(req).then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  })));
});
