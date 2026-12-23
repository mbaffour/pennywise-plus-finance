const PREFIX = 'pwfinance-';
const CACHE = `${PREFIX}v7`;
const SHELL = [
  './', './index.html', './blog.html', './style.css', './app.js', './store.js', './gamify.js', './icons.js', './manifest.json',
  './icon-192.png', './icon-512.png', './vendor/inter-latin.woff2', './vendor/inter-latin-ext.woff2', './sample_transactions.csv',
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
    .then((keys) => Promise.all(keys.filter((k) => (k.startsWith(PREFIX) && k !== CACHE) || k.startsWith('pennywise-plus-shell-')).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, { ignoreSearch: true }))
    || fetch(e.request).catch((err) => { if (e.request.mode === 'navigate') return c.match('./index.html'); throw err; })));
});
