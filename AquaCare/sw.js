const CACHE_PREFIX = 'waghor-aquacare-';
const CACHE_NAME = 'waghor-aquacare-v1.1.0';

const ASSETS_TO_CACHE = [
  './manifest.json',
  './',
  './index.html',
  '../shared/auth/waghor_auth.css',
  '../shared/auth/waghor_auth.js',
  '../shared/splash/waghor_splash.css',
  '../shared/splash/waghor_splash.js',
  'https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Thai:wght@400;500;600;700&display=swap'
];

const ALLOWED_CDN_ORIGINS = new Set([
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://cdn.jsdelivr.net',
  'https://unpkg.com',
  'https://cdnjs.cloudflare.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          ASSETS_TO_CACHE.map((asset) =>
            cache.add(asset).catch((err) => {
              console.warn('AquaCare SW pre-cache notice:', asset, err);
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

function offlineFallbackResponse(isNavigate) {
  if (isNavigate) {
    return new Response(
      '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ออฟไลน์ - Waghor AquaCare</title></head><body><h1>ไม่สามารถเชื่อมต่อเครือข่ายได้</h1><p>กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p></body></html>',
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

  if (url.pathname.includes('waghor_auth.')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const networkPromise = fetch(request)
            .then((response) => {
              if (isCacheableResponse(response, url)) {
                cache.put(request, response.clone()).catch(() => {});
              }
              return response;
            })
            .catch(() => null);

          if (cached) {
            event.waitUntil(networkPromise);
            return cached;
          }
          return networkPromise.then((res) => res || offlineFallbackResponse(false));
        })
      )
    );
    return;
  }

  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response, url)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, clone.clone()).catch(() => {});
              cache.put('./index.html', clone).catch(() => {});
            }).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.match(request)
            .then((cached) => cached || caches.match('./index.html'))
            .then((cached) => cached || caches.match('./'))
            .then((cached) => cached || offlineFallbackResponse(true))
            .catch(() => offlineFallbackResponse(true))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request)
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
