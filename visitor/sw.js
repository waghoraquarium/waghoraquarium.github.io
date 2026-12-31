/**
 * WaghorHub Visitor Portal — Isolated Service Worker (Offline Cache)
 * Strictly separated from staff WaghorHub caches (prefix: waghor-visitor-).
 * NEVER caches POST requests, SSO endpoints, or staff stats endpoints.
 */
const CACHE_PREFIX = 'waghor-visitor-';
const CACHE_NAME = 'waghor-visitor-v1.1.1-gh1-d94869e7';

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  'https://waghoraquarium.github.io/WaghorHub/icons/Logo.png?v=5',
  'https://waghoraquarium.github.io/WaghorHub/icons/app-aquacodex.png?v=1',
  'https://waghoraquarium.github.io/WaghorHub/icons/app-aqua-seeker.png?v=1',
  'https://waghoraquarium.github.io/WaghorHub/icons/app-aqua-quest.png?v=5',
  'https://waghoraquarium.github.io/WaghorHub/icons/app-best-tank.png?v=5',
  'https://waghoraquarium.github.io/WaghorHub/icons/app-aqua-voice.png?v=2',
  'https://fonts.googleapis.com/css2?family=Anuphan:wght@500;600;700&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        ASSETS_TO_CACHE.map((asset) =>
          cache.add(asset).catch((err) => {
            console.warn('[Visitor SW] Pre-cache skipped:', asset, err);
          })
        )
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isCacheable(response, url) {
  if (!response) return false;
  if (response.type === 'opaque') {
    return url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';
  }
  return response.ok && response.status !== 206 && response.type !== 'error' && response.type !== 'opaqueredirect';
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isGoogleFont = url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';
  if (url.origin !== self.location.origin && !isGoogleFont) return;

  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheable(response, url)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match('./index.html'))
            .then((cached) => cached || caches.match('./'))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (isCacheable(response, url)) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      });
    })
  );
});
