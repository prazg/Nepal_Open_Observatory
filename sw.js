/**
 * Prakriti Nepal · Offline-First Service Worker (PWA)
 * Precaches core shell, Nepal 77-district GeoJSON boundaries, and curated static datasets
 * so rural field workers, farmers, and students retain full access without cellular signal.
 */

const CACHE_NAME = 'prakriti-nepal-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/core/nepalCore.js',
  './js/core/mapEngine.js',
  './js/core/charts.js',
  './js/modules/transect.js',
  './js/modules/agriculture.js',
  './js/modules/monsoon.js',
  './js/modules/biodiversity.js',
  './js/modules/observatory.js',
  './js/modules/catalog.js',
  './data/geo/nepal_outline.json',
  './data/geo/districts.json',
  './data/geo/local_units.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  // Network-first for external live APIs; cache-first with background refresh for same-origin static assets
  if (url.origin !== self.location.origin) {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(event.request))
    );
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
