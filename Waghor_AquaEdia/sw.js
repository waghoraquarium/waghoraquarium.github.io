const CACHE_NAME = 'waghor-aquaedia-v1.3.0-digital-gh1-be386260';
const SHELL_ASSETS = [
  './index.html',
  './manifest.json',
  './app-aquaedia.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url;
  if (
    event.request.method !== 'GET' ||
    url.includes('script.google.com') ||
    url.includes('script.googleusercontent.com') ||
    url.includes('googleapis.com') ||
    url.includes('workers.dev')
  ) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() =>
        caches.match(event.request)
          .then((hit) => hit || caches.match(event.request, { ignoreSearch: true }))
          .then((hit) => hit || (event.request.mode === 'navigate' ? caches.match('./index.html', { ignoreSearch: true }) : undefined))
      )
  );
});
