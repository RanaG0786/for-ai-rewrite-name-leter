const CACHE = 'circuitlens-shell-v18';
const SHELL = ['./', './index.html', './styles.css', './app.js', './views.js', './chart.js', './manifest.webmanifest', './icon.svg', './src/units.js', './src/model.js', './src/validate.js', './src/parser.js', './src/examples.js', './src/layout.js', './src/general-router.js', './src/part-geometry.js', './src/wire-semantics.js', './src/symbols.js', './src/render.js', './src/roundtrip.js', './src/calculations.js', './src/export.js', './src/manual.js', './src/tscircuit-catalog.js', './src/tscircuit.js', './src/tscircuit-render.js'];
self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const apiPath = new URL('./api/', self.registration.scope).pathname;
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith(apiPath)) return;
  // Prefer fresh preview assets; keep the cache as an offline fallback.
  event.respondWith(fetch(request).then((response) => {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy));
    return response;
  }).catch(() => caches.match(request).then((cached) => cached || (request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
