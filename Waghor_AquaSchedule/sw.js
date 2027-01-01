const CACHE_PREFIX = 'waghor-aquaschedule-';
const CACHE_NAME = 'waghor-aquaschedule-v1.2.12-auth401-gh1-47c1ffa5';
const FETCH_TIMEOUT_MS = 4000;

const ASSETS_TO_CACHE = [
  './manifest.json',
  './index.html',
  './assets/logo.webp',
  './assets/calendar-icon.webp',
  './assets/waka-mascot.webp',
  '../shared/splash/waghor_splash.css?v=20261223',
  '../shared/splash/waghor_splash.js?v=20261221',
  '/WaghorHub/icons/splash-dolphin-emblem.webp',
  '../shared/auth/waghor_auth.css?v=20270101',
  '../shared/auth/waghor_auth.js?v=20270101-auth401',
  '../shared/ui/waghor_design_tokens.css?v=20261219',
  '../shared/ui/waghor_senior_ui.css',
  '../shared/ui/waghor_senior_ui.js',
  '../shared/ui/waghor_micro_ux_v2.js?v=20261231',
  'https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js',
  'https://fonts.googleapis.com/css2?family=Anuphan:wght@600;700&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&display=swap'
];

const ALLOWED_CDN_ORIGINS = new Set([
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://cdn.jsdelivr.net',
  'https://unpkg.com'
]);

function fetchWithTimeout(request, timeoutMs = FETCH_TIMEOUT_MS, fetchInit = {}) {
  if (typeof AbortController === 'undefined') {
    return fetch(request, fetchInit);
  }
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, Object.assign({}, fetchInit, { signal: controller.signal })).finally(() => {
    clearTimeout(timerId);
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          ASSETS_TO_CACHE.map((asset) => {
            const req = (asset === './index.html' || asset === './manifest.json')
              ? new Request(asset, { cache: 'reload' })
              : asset;
            return cache.add(req).catch((err) => {
              console.warn('AquaSchedule SW pre-cache notice:', asset, err);
              throw err;
            });
          })
        )
      )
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
      '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ออฟไลน์ - ตารางนำชม หว้ากอ</title></head><body><h1>ไม่สามารถเชื่อมต่อเครือข่ายได้</h1><p>กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p></body></html>',
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      }
    );
  }
  return new Response('', { status: 503, statusText: 'Service Unavailable' });
}

function matchWithFallback(request) {
  return caches.match(request).then((hit) => hit || caches.match(request, { ignoreSearch: true }));
}

async function matchNavigateFallback(request) {
  const cachedExact = await matchWithFallback(request);
  if (cachedExact) return cachedExact;
  const cachedIndex = await caches.match('./index.html', { ignoreSearch: true });
  if (cachedIndex) return cachedIndex;
  const cachedRoot = await caches.match('./', { ignoreSearch: true });
  if (cachedRoot) return cachedRoot;
  return offlineFallbackResponse(true);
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

  // Network-first with HTTP revalidation & timeout fallback for HTML navigations
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetchWithTimeout(request, FETCH_TIMEOUT_MS, { cache: 'no-cache' })
        .then((response) => {
          if (isCacheableResponse(response, url)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => matchNavigateFallback(request).catch(() => offlineFallbackResponse(true)))
    );
    return;
  }

  // Cache-first with timeout-bounded network fill for static & allowed CDN assets
  event.respondWith(
    matchWithFallback(request)
      .then((cached) => {
        if (cached) return cached;
        return fetchWithTimeout(request, FETCH_TIMEOUT_MS).then((networkResponse) => {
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
