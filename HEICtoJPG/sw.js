const CACHE_PREFIX = 'waghor-heictojpg-';
const CACHE_NAME = 'waghor-heictojpg-v1.2.0-gh1-674576cd';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

const ENGINE_ASSETS = [
  'https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/csp/heic-to.min.js',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'
];

const ALLOWED_CDN_ORIGINS = new Set([
  'https://cdn.jsdelivr.net'
]);

const BYPASS_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
  'www.googleapis.com',
  'accounts.google.com',
  'apis.google.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.allSettled(
          CORE_ASSETS.map((asset) =>
            cache.add(asset).catch((err) => {
              console.warn('[HEICtoJPG SW] core pre-cache notice:', asset, err);
            })
          )
        );
        // Pre-cache CSP-safe HEIC decoder & ZIP library for reliable offline conversion
        await Promise.allSettled(
          ENGINE_ASSETS.map((asset) =>
            fetch(new Request(asset, { mode: 'cors', credentials: 'omit' }))
              .then((res) => {
                if (res && res.ok) return cache.put(asset, res);
              })
              .catch((err) => {
                console.warn('[HEICtoJPG SW] engine pre-cache notice:', asset, err);
              })
          )
        );
      })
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

function isCacheableResponse(response) {
  if (!response || response.type === 'opaque') return false;
  return (
    response.ok &&
    response.status !== 206 &&
    response.type !== 'error' &&
    response.type !== 'opaqueredirect'
  );
}

function offlineFallbackResponse(isNavigate) {
  if (isNavigate) {
    return new Response(
      '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ออฟไลน์ - HEIC to JPG</title></head><body style="font-family:system-ui,sans-serif;padding:24px;text-align:center;color:#0f172a"><h1>ไม่สามารถเชื่อมต่อเครือข่ายได้</h1><p>กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p></body></html>',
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
  if (BYPASS_HOSTS.has(url.hostname)) return;
  if (url.origin !== self.location.origin && !ALLOWED_CDN_ORIGINS.has(url.origin)) return;

  // Network-first for HTML navigation so updates propagate immediately
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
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

  // Cache-first for static assets & pinned CDN engines
  event.respondWith(
    caches.match(request)
      .then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkResponse) => {
          if (isCacheableResponse(networkResponse)) {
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
  if (event.data && event.data.type === 'SKIP_WAITING') {
    const p = self.skipWaiting();
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(p);
    }
  }
});
