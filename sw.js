// Offline-Cache: Netz zuerst (Updates kommen sofort an), bei Funkloch nach 3 s der Cache.
const CACHE = 'ninjatimetable-v10';
const ASSETS = ['./', 'index.html', 'style.css', 'js/boot.js', 'js/app.bundle.js', 'icon.svg', 'apple-touch-icon.png', 'manifest.webmanifest', 'fonts/exo-2-latin-400-normal.woff2', 'fonts/exo-2-latin-500-normal.woff2', 'fonts/exo-2-latin-600-normal.woff2', 'fonts/exo-2-latin-700-normal.woff2', 'fonts/rajdhani-latin-700-normal.woff2'];
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  const network = fetch(request).then(res => {
    if (res.ok) {
      const copy = res.clone();
      event.waitUntil(caches.open(CACHE).then(c => c.put(request, copy)));
    }
    return res;
  });
  const timeout = new Promise((_, reject) => setTimeout(reject, NETWORK_TIMEOUT_MS));

  event.respondWith(
    Promise.race([network, timeout])
      .catch(() => caches.match(request, { ignoreSearch: true }))
      .then(res => res || network)
  );
});
