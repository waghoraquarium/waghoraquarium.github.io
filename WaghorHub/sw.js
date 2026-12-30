const CACHE_PREFIX = 'waghor-hub-';
const CACHE_NAME = 'waghor-hub-v2.9.7-gh1-67507e67';
const PUSH_GATEWAY_URL = 'https://waghor-push-gateway.waghoraquarium.workers.dev';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icons/waka-wave.webp',
  './icons/waka-tablet.webp',
  './icons/waka-thinking.webp',
  './icons/waka-happy.webp',
  './icons/waka-surprised.webp',
  './audio/waka/manifest.json',
  './audio/waka/greet_ready.mp3',
  './audio/waka/listen_ready.mp3',
  './audio/waka/listen_urgent.mp3',
  './audio/waka/walkthrough_on.mp3',
  './audio/waka/ack_checking.mp3',
  './audio/waka/ack_working.mp3',
  './audio/waka/draft_single.mp3',
  './audio/waka/draft_multi.mp3',
  './audio/waka/draft_appended.mp3',
  './audio/waka/draft_urgent_lock.mp3',
  './audio/waka/draft_mortality.mp3',
  './audio/waka/walkthrough_confirm.mp3',
  './audio/waka/ask_tank.mp3',
  './audio/waka/ask_detail.mp3',
  './audio/waka/intro_briefing.mp3',
  './audio/waka/intro_data.mp3',
  './audio/waka/data_clear.mp3',
  './audio/waka/undo_start.mp3',
  './audio/waka/undo_cancelled.mp3',
  './audio/waka/save_ok.mp3',
  './audio/waka/save_urgent_ok.mp3',
  './audio/waka/save_partial.mp3',
  './audio/waka/offline_saved.mp3',
  './audio/waka/perm_blocked.mp3',
  '../shared/ui/waghor_design_tokens.css',
  '../shared/auth/waghor_auth.css',
  '../shared/auth/waghor_auth.js',
  '../shared/splash/waghor_splash.css',
  '../shared/splash/waghor_splash.js',
  './icons/Logo.png?v=5',
  './icons/icon-192.png?v=5',
  './icons/icon-512.png?v=5',
  './icons/apple-touch-icon-v5.png',
  './icons/splash-waghor.webp',
  './icons/splash-dolphin-emblem.webp',
  './icons/splash-waghor.png',
  './icons/favicon.png?v=5',
  './icons/app-aqua-quest.png?v=5',
  './icons/app-daily-check.png?v=5',
  './icons/app-maintenance.png?v=2',
  './icons/app-schedule.png?v=5',
  './icons/app-best-tank.png?v=5',
  './icons/app-saraban.png?v=5',
  './icons/app-heic-jpg.png?v=1',
  './icons/app-fish-manager.png?v=1',
  './icons/app-aqua-tag.png?v=1',
  './icons/app-aqua-care.png?v=2',
  './icons/app-aqua-breed.png?v=2',
  './icons/app-aqua-seeker.png?v=1',
  './icons/app-aqua-voice.png?v=2',
  './icons/app-aqua-lab.png?v=1',
  './icons/app-monthly-report.png?v=2',
  './icons/app-aquaedia.png?v=2',
  './icons/app-aquacodex.png?v=1',
  'https://fonts.googleapis.com/css2?family=Anuphan:wght@500;600;700&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        ASSETS_TO_CACHE.map((asset) =>
          cache.add(asset).catch((err) => {
            console.warn('SW pre-cache notice:', asset, err);
            throw err;
          })
        )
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
            .map((key) => {
              console.log('Deleting old cache:', key);
              return caches.delete(key);
            })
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
      '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ออฟไลน์ - Waghor Hub</title></head><body><h1>ไม่สามารถเชื่อมต่อเครือข่ายได้</h1><p>กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p></body></html>',
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      }
    );
  }
  return new Response('', { status: 503, statusText: 'Service Unavailable' });
}

async function handleRangeRequest_(request, cachedResponse) {
  const rangeHeader = request.headers.get('range') || '';
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return cachedResponse;

  const buf = await cachedResponse.arrayBuffer();
  const total = buf.byteLength;
  if (total === 0) {
    return new Response(null, {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'Content-Range': 'bytes */0' }
    });
  }

  let start;
  let end;
  if (match[1] === '' && match[2] === '') {
    return new Response(null, {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'Content-Range': 'bytes */' + total }
    });
  } else if (match[1] === '') {
    const suffixLen = Number(match[2]);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
      return new Response(null, {
        status: 416,
        statusText: 'Range Not Satisfiable',
        headers: { 'Content-Range': 'bytes */' + total }
      });
    }
    start = Math.max(0, total - suffixLen);
    end = total - 1;
  } else {
    start = Number(match[1]);
    end = match[2] !== '' ? Math.min(Number(match[2]), total - 1) : total - 1;
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
    return new Response(null, {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'Content-Range': 'bytes */' + total }
    });
  }

  const chunk = buf.slice(start, end + 1);
  return new Response(chunk, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cachedResponse.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Length': String(chunk.byteLength),
      'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
      'Accept-Ranges': 'bytes'
    }
  });
}

// Network-First for HTML navigation (always get freshest content), Stale-While-Revalidate for waghor_auth.*, Cache-First for static assets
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
  if (url.pathname.includes('/survey/') || url.pathname.includes('/visitor/')) return;

  const isGoogleFont = url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';
  const isCrossOriginApi = url.origin !== self.location.origin && !isGoogleFont;
  if (isCrossOriginApi || url.hostname === 'script.google.com' || url.hostname === 'script.googleusercontent.com') {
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

  if (request.headers.has('range')) {
    event.respondWith(
      caches.match(request.url)
        .then((cached) => (cached ? handleRangeRequest_(request, cached) : fetch(request)))
        .catch(() => offlineFallbackResponse(false))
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
    return;
  }
  if (event.data.type === 'SYNC_BADGE') {
    const p = syncAppBadge_(event.data.unread_count);
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(p);
    }
  }
});

async function syncAppBadge_(count) {
  try {
    const n = Number(count);
    if (!Number.isFinite(n)) return;
    if (n > 0 && typeof self.navigator?.setAppBadge === 'function') {
      await self.navigator.setAppBadge(Math.min(99, Math.floor(n)));
    } else if (n <= 0 && typeof self.navigator?.clearAppBadge === 'function') {
      await self.navigator.clearAppBadge();
    }
  } catch (err) {
    console.warn('App badge sync skipped:', err);
  }
}

async function broadcastToClients_(msg) {
  try {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of list) {
      client.postMessage(msg);
    }
  } catch (err) {
    console.warn('Client broadcast error:', err);
  }
}

function resolvePushTargetUrl_(rawUrl) {
  const base = self.registration && self.registration.scope
    ? self.registration.scope
    : self.location.origin + '/WaghorHub/';
  try {
    const u = new URL(String(rawUrl || './'), base);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
  } catch {}
  return base;
}

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      try {
        data = { body: event.data.text() };
      } catch {
        data = {};
      }
    }
  }

  const title = String(data.title || 'Waghor Hub');
  const body = String(data.body || 'มีการแจ้งเตือนใหม่');
  const targetUrl = resolvePushTargetUrl_(data.url || './');
  const notifId = String(data.notification_id || '');
  const staffId = String(data.staff_id || '');
  const appId = String(data.app_id || 'waghorhub');
  const unreadCount = Number(data.unread_count);

  const options = {
    body,
    icon: './icons/icon-192.png?v=5',
    badge: './icons/favicon.png?v=5',
    tag: String(data.tag || notifId || ('waghor-' + appId)),
    renotify: true,
    data: {
      url: targetUrl,
      notification_id: notifId,
      staff_id: staffId,
      app_id: appId
    }
  };

  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    if (Number.isFinite(unreadCount)) {
      await syncAppBadge_(unreadCount);
    }
    await broadcastToClients_({
      type: 'WAGHOR_PUSH_RECEIVED',
      payload: {
        id: notifId,
        app_id: appId,
        title,
        body,
        target_url: targetUrl,
        unread_count: Number.isFinite(unreadCount) ? unreadCount : undefined
      }
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = (event.notification && event.notification.data) || {};
  const targetUrl = resolvePushTargetUrl_(notifData.url || './');
  const notifId = String(notifData.notification_id || '').trim();
  const staffId = String(notifData.staff_id || '').trim();

  event.waitUntil((async () => {
    if (notifId) {
      try {
        const resp = await fetch(PUSH_GATEWAY_URL + '/api/inbox/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notification_id: notifId, staff_id: staffId })
        });
        if (resp.ok) {
          const resJson = await resp.json().catch(() => null);
          if (resJson && resJson.unread_count !== null && resJson.unread_count !== undefined) {
            await syncAppBadge_(resJson.unread_count);
            await broadcastToClients_({
              type: 'WAGHOR_PUSH_READ',
              notification_id: notifId,
              unread_count: resJson.unread_count
            });
          }
        }
      } catch (err) {
        console.warn('Auto mark-read on click failed:', err);
      }
    }

    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      if (client.url === targetUrl && 'focus' in client) {
        return client.focus();
      }
    }
    if (self.clients.openWindow) {
      return self.clients.openWindow(targetUrl);
    }
  })());
});
