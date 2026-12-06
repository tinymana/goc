// Minimal offline support: network-first for the page, cache-first for hashed build files, and
// stale-while-revalidate for everything else (art, models, voices), so a replaced image shows up on the
// next visit. Music streams straight from the network. CACHE is stamped with the build by
// scripts/assembleSite.mjs, so every deploy starts a fresh cache.
const CACHE = 'goc-__BUILD__';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './models/greyhound-realistic.glb', './menu/logo.webp'])).catch(() => {}));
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
  const save = (res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  };
  // Hashed build files never change under the same name.
  if (new URL(req.url).pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then(save)));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => {
    const fresh = fetch(req).then(save).catch(() => hit);
    return hit || fresh;
  }));
});
