// Online: fetch the latest files. Offline or slow: use the saved copy.
const CACHE = 'facet-v1';
const FILES = ['./', 'style.css', 'fonts/manrope.woff2', 'portal.js', 'audio.js', 'core.js', 'myth.js', 'ui.js', 'tactics.js', 'tactics-ui.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('facet-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.url.endsWith('/version.json')) return; // update checks must never see a saved copy
  const key = req.mode === 'navigate' ? './' : req;
  // no-cache: ask the server every time, so a restart after an update always gets the new files
  const fresh = fetch(req.url, { cache: 'no-cache' }).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith((async () => {
    const saved = await caches.match(key, { ignoreSearch: true });
    if (!saved) return fresh;
    const slow = new Promise(r => setTimeout(r, 2500, saved));
    return Promise.race([fresh.catch(() => saved), slow]);
  })());
});
