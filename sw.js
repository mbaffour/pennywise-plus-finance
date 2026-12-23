const PREFIX = 'pwfinance-';
const CACHE = `${PREFIX}v10`;
// The receipt reader is 7 MB and rarely changes, so it is stored on first use, in a
// cache of its own that an update to the app leaves alone.
const READER = `${PREFIX}reader-1`;
const SHELL = [
  './', './index.html', './blog.html', './style.css', './app.js', './store.js', './gamify.js', './icons.js', './receipt.js', './receipt.css', './charts.js', './charts.css', './art.js', './art.css', './manifest.json',
  './icon-192.png', './icon-512.png', './vendor/inter-latin.woff2', './vendor/inter-latin-ext.woff2', './sample_transactions.csv',
  './art/coin-penny.webp', './art/coin-nickel.webp', './art/coin-dime.webp', './art/coin-quarter.webp', './art/coin-half-dollar.webp', './art/coin-silver-dollar.webp', './art/coin-gold-eagle.webp', './art/coin-platinum.webp', './art/medal-bronze.webp', './art/medal-silver.webp', './art/medal-gold.webp', './art/medal-platinum.webp',
];

self.addEventListener('install', (e) => {
  // `reload` skips the browser's HTTP cache. GitHub Pages lets files be reused
  // for ten minutes, so without it the previous release could be stored as this one.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  // Other apps on the same github.io address keep their caches here too, so only
  // ever delete our own: this prefix, and the name used before version 7.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => (k.startsWith(PREFIX) && ![CACHE, READER].includes(k)) || k.startsWith('pennywise-plus-shell-')).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  if (e.request.url.includes('/vendor/ocr/')) {
    e.respondWith(caches.open(READER).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((res) => { if (res.ok) e.waitUntil(c.put(e.request, res.clone())); return res; })));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, { ignoreSearch: true }))
    || fetch(e.request).catch((err) => { if (e.request.mode === 'navigate') return c.match('./index.html'); throw err; })));
});
