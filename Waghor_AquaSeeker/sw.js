const CACHE_PREFIX = 'waghor-aquaseeker-';
const CACHE_NAME = 'waghor-aquaseeker-v1.6.0-telemetry-gh1-df5b0341';

const ASSETS_TO_CACHE = [
  './manifest.json',
  './index.html',
  './assets/cert-template-default.jpg?v=1',
  './assets/target-eagle-ray.jpg?v=2',
  './assets/target-moon-jelly.jpg?v=2',
  './assets/target-pacu.jpg?v=2',
  './assets/target-sand-goby.jpg?v=2',
  './assets/target-stone-fish.jpg?v=2',
  './assets/target-turtle.jpg?v=3',
  './assets/target-yellow-wrasse.jpg?v=2',
  './assets/sfx-cert.mp3?v=1',
  './assets/sfx-boot-grant.mp3?v=1',
  '../shared/auth/waghor_auth.css?v=20270101',
  '../shared/auth/waghor_auth.js?v=20270101-auth401',
  '../shared/ui/waghor_design_tokens.css?v=20261219',
  './model/model.json',
  './model/metadata.json',
  './model/weights.bin',
  'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js',
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap'
];

const ALLOWED_CDN_ORIGINS = new Set([
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://cdn.jsdelivr.net',
  'https://unpkg.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          ASSETS_TO_CACHE.map((asset) =>
            cache.add(asset).catch((err) => {
              console.warn('AquaSeeker SW pre-cache notice:', asset, err);
              throw err;
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isCacheableResponse(response, url) {
  if (!response) return false;
  if (response.type === 'opaque') {
    return url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';
  }
  return response.ok && response.status !== 206 && response.type !== 'error' && response.type !== 'opaqueredirect';
}

function matchWithFallback(request) {
  return caches.match(request).then((hit) => hit || caches.match(request, { ignoreSearch: true }));
}

function offlineFallbackResponse(isNavigate) {
  if (isNavigate) {
    return new Response(
      '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ออฟไลน์ - Waghor AquaSeeker</title></head><body><h1>ไม่สามารถเชื่อมต่อเครือข่ายได้</h1><p>กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p></body></html>',
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      }
    );
  }
  return new Response('', { status: 503, statusText: 'Service Unavailable' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (
    url.hostname === 'script.google.com' ||
    url.hostname === 'script.googleusercontent.com' ||
    url.hostname.endsWith('.workers.dev')
  ) {
    return;
  }
  if (url.origin !== self.location.origin && !ALLOWED_CDN_ORIGINS.has(url.origin)) {
    return;
  }

  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response, url)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          matchWithFallback(request)
            .then((cached) => cached || caches.match('./index.html', { ignoreSearch: true }))
            .then((cached) => cached || caches.match('./', { ignoreSearch: true }))
            .then((cached) => cached || offlineFallbackResponse(true))
            .catch(() => offlineFallbackResponse(true))
        )
    );
    return;
  }

  if (url.origin === self.location.origin && url.pathname.includes('/model/')) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (isCacheableResponse(response, url)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => matchWithFallback(request).then((cached) => cached || offlineFallbackResponse(false)))
    );
    return;
  }

  event.respondWith(
    matchWithFallback(request)
      .then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkResponse) => {
          if (isCacheableResponse(networkResponse, url)) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return networkResponse;
        });
      })
      .catch(() => offlineFallbackResponse(false))
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    const p = self.skipWaiting();
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(p);
    }
  }
});
