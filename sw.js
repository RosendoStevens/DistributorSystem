/* Network first, cached copy only when offline. */
const V = 'tpms-v1';
const FILES = ['./', 'index.html', 'css/style.css', 'js/api.js', 'js/app.js', 'js/views.js', 'js/money.js', 'js/admin.js', 'js/start.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES).catch(() => {})).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || u.pathname.endsWith('/config.js')) return;
  e.respondWith(fetch(e.request).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(e.request, c)).catch(() => {}); return res; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
