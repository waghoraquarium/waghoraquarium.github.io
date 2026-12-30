'use strict';

const CACHE_NAME = 'aquavoice-v20261230c-gh1-2e611774';
const SHELL_ASSETS = [
  './',
  './index.html',
  './hero-logo.webp'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(SHELL_ASSETS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (key) { return key !== CACHE_NAME; })
          .map(function (key) { return caches.delete(key); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function shouldBypass(request, url) {
  if (request.method !== 'GET') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  if (url.hostname === 'script.google.com' || url.hostname === 'script.googleusercontent.com') return true;
  if (url.pathname.endsWith('/dashboard.html') || url.pathname === '/dashboard.html') return true;
  if (url.origin !== self.location.origin) return true;
  return false;
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  const url = new URL(request.url);

  if (shouldBypass(request, url)) {
    return;
  }

  const accept = request.headers.get('accept') || '';
  const isHtml = request.mode === 'navigate' ||
    accept.includes('text/html') ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isHtml) {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(request, copy);
            }).catch(function (err) { console.warn('[AquaVoice SW] Cache update failed:', err); });
          }
          return response;
        })
        .catch(function () {
          return caches.match(request).then(function (cached) {
            return cached || caches.match('./index.html');
          });
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      const networkFetch = fetch(request)
        .then(function (response) {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(request, copy);
            }).catch(function (err) { console.warn('[AquaVoice SW] Cache update failed:', err); });
          }
          return response;
        })
        .catch(function () {
          return cached;
        });
      return cached || networkFetch;
    })
  );
});
