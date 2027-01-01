const CACHE_PREFIX = 'waghor-aquaquest-admin-';
const CACHE_NAME = 'waghor-aquaquest-admin-v1.2.3-gh1-aa2936c2';

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './WAGHOR_AQUA_QUEST_Admin.html',
  './manifest.json',
  '../shared/aquaquest/aquaquest_core.css?v=20270101',
  '../shared/aquaquest/aquaquest_core.js?v=20261231',
  '../shared/aquaquest/aquaquest_admin.js?v=20261231',
  '../shared/auth/waghor_auth.css?v=20270101',
  '../shared/auth/waghor_auth.js?v=20270101c',
  'https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js',
  '../shared/aquaquest/wg-splash.webp?v=1',
  '../shared/aquaquest/logo.webp?v=1',
  '../shared/aquaquest/s4_sun.webp?v=1',
  '../shared/aquaquest/hab_seagrass.webp?v=1',
  '../shared/aquaquest/hab_mangrove.webp?v=1',
  '../shared/aquaquest/hab_coral.webp?v=1',
  '../shared/aquaquest/s3_rabbitfish.webp?v=1',
  '../shared/aquaquest/s3_stonefish.webp?v=1',
  '../shared/aquaquest/s3_lionfish.webp?v=1',
  '../shared/aquaquest/s3_stingray.webp?v=1',
  '../shared/aquaquest/s3_puffer.webp?v=1',
  '../shared/aquaquest/aid_shuffle.webp?v=1',
  '../shared/aquaquest/aid_noeat.webp?v=1',
  '../shared/aquaquest/s4_algae.webp?v=1',
  '../shared/aquaquest/s4_phyto.webp?v=1',
  '../shared/aquaquest/s4_krill.webp?v=1',
  '../shared/aquaquest/coral.webp?v=1',
  '../shared/aquaquest/moray.webp?v=1',
  '../shared/aquaquest/squid.webp?v=1',
  '../shared/aquaquest/jellyfish.webp?v=1',
  '../shared/aquaquest/waka-rest.webp?v=1',
  '../shared/aquaquest/waka-point.webp?v=1',
  '../shared/aquaquest/waka-idea.webp?v=1',
  '../shared/aquaquest/waka-ok.webp?v=1',
  '../shared/aquaquest/waka-think.webp?v=1',
  '../shared/aquaquest/waka-thumb.webp?v=1',
  '../shared/aquaquest/cert-template.webp?v=1',
  '../shared/aquaquest/s4_striped_snakehead.webp?v=20261221',
  '../shared/aquaquest/s4_fusilier.webp?v=20261221',
  '../shared/aquaquest/shark.webp?v=20261221',
  '../shared/aquaquest/puffer.webp?v=20261221',
  '../shared/aquaquest/mahseer.webp?v=20261221',
  '../shared/aquaquest/hab_waterfall.webp?v=20261221',
  '../shared/aquaquest/s2_featherback.webp?v=20261221',
  '../shared/aquaquest/hab_river.webp?v=20261221',
  '../shared/aquaquest/mudskipper.webp?v=20261221',
  '../shared/aquaquest/clownfish.webp?v=20261221',
  '../shared/aquaquest/whaleshark.webp?v=20261221',
  '../shared/aquaquest/hab_opensea.webp?v=20261221',
  '../shared/aquaquest/s3_jellyfish.webp?v=20261221',
  '../shared/aquaquest/aid_vinegar.webp?v=20261221',
  '../shared/aquaquest/aid_hotwater.webp?v=20261221',
  '../shared/aquaquest/g1_snakehead.webp?v=20261221',
  '../shared/aquaquest/g1_parrot.webp?v=20261221',
  '../shared/aquaquest/g1_blackchin.webp?v=20261221',
  '../shared/aquaquest/g1_guppy.webp?v=20261221',
  '../shared/aquaquest/g1_pacu.webp?v=20261221',
  '../shared/aquaquest/g1_featherback.webp?v=20261221',
  '../shared/aquaquest/g1_silverbarb.webp?v=20261221',
  '../shared/aquaquest/g1_alligatorgar.webp?v=20261221',
  '../shared/aquaquest/batfish.webp?v=20261221',
  '../shared/aquaquest/dolphin.webp?v=20261221',
  '../shared/aquaquest/dugong.webp?v=20261221',
  '../shared/aquaquest/grouper.webp?v=20261221',
  '../shared/aquaquest/seacucumber.webp?v=20261221',
  '../shared/aquaquest/seahorse.webp?v=20261221',
  '../shared/aquaquest/seastar.webp?v=20261221',
  '../shared/aquaquest/stingray.webp?v=20261221',
  '../shared/aquaquest/turtleside.webp?v=20261221',
  '../shared/aquaquest/plasticbag.webp?v=20261221',
  '../shared/aquaquest/bottle.webp?v=20261221',
  '../shared/aquaquest/can.webp?v=20261221',
  '../shared/aquaquest/battery.webp?v=20261221',
  '../shared/aquaquest/fruit.webp?v=20261221',
  '../shared/aquaquest/bulb.webp?v=20261221',
  '../shared/aquaquest/foam.webp?v=20261221',
  '../shared/aquaquest/leaves.webp?v=20261221',
  '../shared/aquaquest/mask.webp?v=20261221',
  '../shared/aquaquest/milkbox.webp?v=20261221',
  '../shared/aquaquest/bin_hazard.webp?v=20261221',
  '../shared/aquaquest/bin_organic.webp?v=20261221',
  '../shared/aquaquest/bin_hard.webp?v=20261221',
  '../shared/aquaquest/bin_easy.webp?v=20261221',
  '../shared/aquaquest/ear-ok_1.mp3?v=1',
  '../shared/aquaquest/ear-ok_2.mp3?v=1',
  '../shared/aquaquest/ear-ok_3.mp3?v=1',
  '../shared/aquaquest/ear-win.mp3?v=1',
  '../shared/aquaquest/ear-lose.mp3?v=1',
  '../shared/aquaquest/ear-admin_reset.mp3?v=1',
  '../shared/aquaquest/ear-ambience_underwater.mp3?v=1',
  '../shared/aquaquest/ear-admin_open.mp3?v=1',
  '../shared/aquaquest/ear-admin_save.mp3?v=1',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js',
  'https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=Prompt:wght@400;600;700;800&family=Sarabun:wght@400;600;700&display=swap'
];

const ALLOWED_CDN_ORIGINS = new Set([
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://cdn.jsdelivr.net'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          ASSETS_TO_CACHE.map((asset) =>
            cache.add(asset).catch((err) => {
              console.warn('AquaQuest Admin SW pre-cache notice:', asset, err);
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
      '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ออฟไลน์ - WAGHOR AQUA QUEST (Admin)</title></head><body><h1>ไม่สามารถเชื่อมต่อเครือข่ายได้</h1><p>กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p></body></html>',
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

  if (url.hostname === 'script.google.com' || url.hostname === 'script.googleusercontent.com') {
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
          caches.match(request)
            .then((cached) => cached || caches.match('./WAGHOR_AQUA_QUEST_Admin.html'))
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
