/**
 * Waghor Shared Service Worker Core (v1.0.0)
 * Centralizes prefix-scoped cache cleanup, safe response validation,
 * network-first navigation with timeout, and offline fallback across Waghor apps.
 *
 * Usage inside <app>/sw.js:
 *   importScripts('../shared/sw/waghor_sw_core.js');
 *   self.WaghorSwCore.init({
 *     cachePrefix: 'waghor-aqualab-',
 *     cacheName: 'waghor-aqualab-v1.1.0',
 *     appShell: ['./index.html', './manifest.json'],
 *     networkFirstPrefixes: ['/model/'],
 *     navTimeoutMs: 4000
 *   });
 */
(function (global) {
  'use strict';

  function isCacheableResponse(res) {
    if (!res) return false;
    if (res.type === 'error' || res.type === 'opaqueredirect') return false;
    if (res.status === 206) return false;
    return res.ok;
  }

  function fetchWithTimeout(req, timeoutMs) {
    if (typeof AbortController === 'undefined' || !timeoutMs) {
      return fetch(req);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(req, { signal: controller.signal }).finally(() => clearTimeout(timer));
  }

  function init(config) {
    if (!config || !config.cachePrefix || !config.cacheName) {
      throw new Error('[WaghorSwCore] cachePrefix and cacheName are required');
    }
    const cachePrefix = String(config.cachePrefix);
    const cacheName = String(config.cacheName);
    const appShell = Array.isArray(config.appShell) ? config.appShell : ['./index.html', './manifest.json'];
    const navTimeoutMs = Number(config.navTimeoutMs || 4000);
    const bypassHosts = Array.isArray(config.bypassHosts)
      ? config.bypassHosts
      : ['workers.dev', 'script.google.com', 'script.googleusercontent.com'];
    const networkFirstPrefixes = Array.isArray(config.networkFirstPrefixes) ? config.networkFirstPrefixes : [];

    global.addEventListener('install', (event) => {
      event.waitUntil(
        caches.open(cacheName)
          .then((cache) => cache.addAll(appShell))
          .then(() => global.skipWaiting())
      );
    });

    global.addEventListener('activate', (event) => {
      event.waitUntil(
        caches.keys()
          .then((keys) => Promise.all(
            keys
              .filter((k) => k.startsWith(cachePrefix) && k !== cacheName)
              .map((k) => caches.delete(k))
          ))
          .then(() => global.clients.claim())
      );
    });

    global.addEventListener('fetch', (event) => {
      const req = event.request;
      if (req.method !== 'GET') return;

      let url;
      try {
        url = new URL(req.url);
      } catch (_) {
        return;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

      if (bypassHosts.some((host) => url.hostname.includes(host))) {
        event.respondWith(fetch(req).catch(() => caches.match(req)));
        return;
      }

      if (req.mode === 'navigate') {
        event.respondWith(
          fetchWithTimeout(req, navTimeoutMs)
            .then((res) => {
              if (isCacheableResponse(res)) {
                const copy = res.clone();
                caches.open(cacheName).then((c) => c.put('./index.html', copy))
                  .catch((err) => console.warn('[WaghorSwCore] nav cache put failed:', err));
              }
              return res;
            })
            .catch(() =>
              caches.match('./index.html', { ignoreSearch: true })
                .then((hit) => hit || caches.match('./', { ignoreSearch: true }))
            )
        );
        return;
      }

      if (url.origin !== global.location.origin) return;

      const isNetworkFirst = networkFirstPrefixes.some((p) => url.pathname.includes(p));
      if (isNetworkFirst) {
        event.respondWith(
          fetchWithTimeout(req, navTimeoutMs)
            .then((res) => {
              if (isCacheableResponse(res)) {
                const copy = res.clone();
                caches.open(cacheName).then((c) => c.put(req, copy)).catch(() => {});
              }
              return res;
            })
            .catch(() => caches.match(req, { ignoreSearch: true }))
        );
        return;
      }

      event.respondWith(
        caches.match(req)
          .then((hit) => hit || caches.match(req, { ignoreSearch: true }))
          .then((cached) => {
            const net = fetch(req).then((res) => {
              if (isCacheableResponse(res)) {
                const copy = res.clone();
                caches.open(cacheName).then((c) => c.put(req, copy)).catch(() => {});
              }
              return res;
            }).catch(() => cached);
            return cached || net;
          })
      );
    });
  }

  global.WaghorSwCore = { init: init, isCacheableResponse: isCacheableResponse };
})(self);
