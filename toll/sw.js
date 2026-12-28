// Offline copy of Scroll Toll. VERSION is a hash of the files below: run `node toll/tools/stamp.mjs` after changing any of them.
const VERSION = 'toll-05ff19f3ac';
const SHELL = ['./', './toll.css', './ui.js', './engine.js', './store.js', './shortcuts.js', './tracker.js', './figure.js', './deck.js', './packs/core-1.json', './packs/cp.json', './packs/bb.json', './packs/ps.json', './packs/sets.json', './packs/cars.json', '../outline.js', '../icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('toll-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, {ignoreSearch: true})).then(hit => hit || fetch(e.request)));
});
