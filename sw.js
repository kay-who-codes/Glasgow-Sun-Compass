const cacheName = 'astronomical-explorer-6';
const assets = ['./', './index.html', './styles.css', './model.js', './app.js',
  './upgrade.js', './interface.js', './vendor/tz-lookup.js', './manifest.json', './icon.svg'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key !== cacheName && (key.startsWith('astronomical-explorer-') || key === 'sky-v4-2'))
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(cacheName).then(cache =>
    cache.match(event.request).then(cached => cached || fetch(event.request))));
});
