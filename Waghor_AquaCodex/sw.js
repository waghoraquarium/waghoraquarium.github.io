const CACHE_PREFIX = 'waghor-aquacodex-';
const CACHE_NAME = `${CACHE_PREFIX}v1.1.13`;
const APP_SHELL = [
  './index.html',
  './manifest.json',
  './icons/app-aquacodex-192.png',
  './icons/app-aquacodex.png',
  '../shared/data/aquacodex_fallback.js?v=20261231'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Bypass live API calls (always network-first)
  if (url.hostname.includes('script.google.com') || url.hostname.includes('script.googleusercontent.com') || url.hostname.endsWith('.workers.dev')) {
    return;
  }

  // Navigation requests: network-first with cache fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() =>
          caches.match(req)
            .then((hit) => hit || caches.match(req, { ignoreSearch: true }))
            .then((hit) => hit || caches.match('./index.html', { ignoreSearch: true }))
        )
    );
    return;
  }

  // Static assets & images: stale-while-revalidate with ignoreSearch fallback
  event.respondWith(
    caches.match(req)
      .then((hit) => hit || caches.match(req, { ignoreSearch: true }))
      .then((cached) => {
        const netFetch = fetch(req).then((res) => {
          if (res && res.ok && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        }).catch(() => cached);
        return cached || netFetch;
      })
  );
});
