/* Marvel Tracker service worker: offline app shell.
   Bump CACHE_NAME whenever index.html, data.js, hero.js or other shell files change. */
const CACHE_NAME = 'marvel-tracker-v15';
const SHELL = ['./', './index.html', './data.js', './hero.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only handle our own files. Sheet sync (script.google.com), Wikipedia, fonts and posters go straight to the network.
  if (url.origin !== self.location.origin) return;
  // Network-first for the page and its data so edits to index.html / data.js / hero.js always show up (cache is only the offline fallback).
  if(req.mode === 'navigate' || /\/(data\.js|hero\.js|index\.html)$/.test(url.pathname)) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then(res => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then(c => c || caches.match('./index.html')))
    );
    return;
  }  // Stale-while-revalidate: instant load from cache, refreshed in the background.
  event.respondWith(
    caches.open(CACHE_NAME).then(cache =>
      cache.match(req, { ignoreSearch: true }).then(cached => {
        const network = fetch(req).then(res => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => cached || (req.mode === 'navigate' ? cache.match('./index.html') : undefined));
        return cached || network;
      })
    )
  );
});
