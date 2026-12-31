// Opens the app without a connection. Put the new version in CACHE with every release, and list any new file in SHELL.
//
// The whole app is saved in one go, and always opened from that saved copy. So airplane mode and a weak signal work the
// same as being online, and files from two versions never mix. A new version is fetched in the background, and
// news.js then offers to switch to it.
const PREFIX = 'resolutions-';
const CACHE = `${PREFIX}2.5.0`; // the version at the top of versions.js
const SHELL = ['./', 'index.html', 'styles.css', 'theme.js', 'versions.js', 'app.js', 'store.js', 'access.js', 'gate.js', 'core.js', 'scripture.js', 'reading.js', 'categories.js', 'news.js', 'sources.js', 'github.js', 'ui.js', 'charts.js', 'board.js', 'goals.js', 'update.js', 'month.js', 'plan.js', 'share.js', 'insight.js', 'gallery.js', 'sample.js', 'settings.js', 'celebrate.js', 'family.html', 'family.js',
  'fonts/hanken-grotesk.woff2', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const OURS = new Set(SHELL.map((u) => new URL(u, self.registration.scope).pathname));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// Other apps share this address, so remove only this app's own old caches.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Anything that is not a file of this app goes to the network untouched: GitHub, and Oakey LTM's page.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !OURS.has(url.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(url.pathname);
    if (hit) return hit;
    // Another app on this address may have cleared the saved copy. Repair it.
    const res = await fetch(e.request);
    if (res.ok) e.waitUntil(cache.put(url.pathname, res.clone()));
    return res;
  })());
});

// Settings asks whether everything is saved for offline use.
self.addEventListener('message', (e) => {
  if (e.data !== 'offline?') return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const missing = (await Promise.all([...OURS].map(async (p) => ((await cache.match(p)) ? null : p)))).filter(Boolean);
    if (missing.length) await cache.addAll(missing).then(() => (missing.length = 0)).catch(() => {});
    e.ports[0].postMessage(missing.length === 0);
  })());
});
