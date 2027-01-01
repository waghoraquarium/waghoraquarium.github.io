const CACHE_PREFIX = 'waghor-aquacare-';
const CACHE_NAME = 'waghor-aquacare-v1.1.12-auth401-gh1-4e3d9d9e';

const ASSETS_TO_CACHE = [
  './manifest.json',
  './index.html',
  './waka-mascot.webp',
  './apple-touch-icon.png',
  '../shared/auth/waghor_auth.css?v=20270101',
  '../shared/auth/waghor_auth.js?v=20270101-auth401',
  '../shared/splash/waghor_splash.css?v=20261223',
  '../shared/splash/waghor_splash.js?v=20261221',
  '/WaghorHub/icons/splash-dolphin-emblem.webp',
  '../shared/ui/waghor_design_tokens.css?v=20261219',
  '../shared/ui/waghor_senior_ui.css?v=20261219',
  '../shared/ui/waghor_senior_ui.js?v=20261219',
  '../shared/ui/waghor_micro_ux.js?v=20261231',
  'https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js',
  'https://fonts.googleapis.com/css2?family=Anuphan:wght@400;500;600;700&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap'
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

function matchWithFallback(request, cache) {
  const target = cache || caches;
  return target.match(request).then((hit) => hit || target.match(request, { ignoreSearch: true }));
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
        matchWithFallback(request, cache).then((cached) => {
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
          matchWithFallback(request)
            .then((cached) => cached || caches.match('./index.html', { ignoreSearch: true }))
            .then((cached) => cached || caches.match('./', { ignoreSearch: true }))
            .then((cached) => cached || offlineFallbackResponse(true))
            .catch(() => offlineFallbackResponse(true))
        )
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

// Overdrive: Background Sync API handler backed by IndexedDB
const IDB_SYNC_DB = 'waghor_aquacare_bg_sync_db';
const IDB_SYNC_VER = 1;

function openSwSyncDb_() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { resolve(null); return; }
    try {
      const req = indexedDB.open(IDB_SYNC_DB, IDB_SYNC_VER);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function flushOutboxInBackground_() {
  const db = await openSwSyncDb_();
  if (!db) return;

  const readAll = (storeName) => new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch (_) {
      resolve([]);
    }
  });

  const rows = await readAll('outbox');
  if (!rows.length) return;
  const metaRows = await readAll('meta');
  const cfg = metaRows.find((m) => m && m.id === 'sync_config');
  if (!cfg || !cfg.gasUrl || !cfg.sessionToken) return;

  let flushedCount = 0;
  const remaining = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !row.payload) continue;
    try {
      const res = await fetch(cfg.gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'saveLogsBatch',
          sessionToken: cfg.sessionToken,
          payloads: [row.payload]
        })
      });
      if (!res.ok) {
        if (res.status >= 500) remaining.push(row);
        continue;
      }
      const json = await res.json();
      if (json && json.ok) {
        flushedCount++;
      } else {
        remaining.push(row);
      }
    } catch (_) {
      remaining.push(...rows.slice(i));
      break;
    }
  }

  try {
    await new Promise((resolve) => {
      const tx = db.transaction('outbox', 'readwrite');
      const store = tx.objectStore('outbox');
      store.clear();
      remaining.forEach((r) => store.put(r));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_) {}

  if (flushedCount > 0) {
    const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
    clients.forEach((client) => {
      client.postMessage({
        type: 'AQUACARE_BG_SYNC_DONE',
        flushedCount,
        remaining: remaining.map((r) => r.payload)
      });
    });
  }
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'waghor-aquacare-sync') {
    event.waitUntil(flushOutboxInBackground_());
  }
});
