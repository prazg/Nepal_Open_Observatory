/**
 * Prakriti Nepal · Offline service worker
 *
 * App files (pages, scripts, styles, curated data) are cached together when the worker
 * installs, so the whole site works without a signal after one visit and never mixes old
 * and new files. The deploy workflow replaces VERSION with a hash of those files, so a new
 * worker installs only when one of them has changed, not on every daily data sync.
 *
 * Daily snapshots go to the network first and fall back to the last copy seen.
 * Other sites' APIs are left alone: the pages show their own messages when one fails.
 */

const VERSION = 'dev';
const APP_CACHE = `prakriti-app-${VERSION}`;
const SNAPSHOT_CACHE = 'prakriti-snapshots';
const SNAPSHOT_TIMEOUT_MS = 6000;

// scripts/build_sw.py checks these two lists against the files in the repository.
const APP_FILES = [
  './',
  './css/style.css',
  './data/agriculture/crop_calendar_varieties.json',
  './data/agriculture/heirloom_seeds.json',
  './data/agriculture/kalimati_markets.json',
  './data/agriculture/pest_ipm.json',
  './data/biodiversity/birds_ibas.json',
  './data/biodiversity/butterflies.json',
  './data/biodiversity/wildlife_corridors.json',
  './data/catalog/datasets_tools.json',
  './data/geo/districts.json',
  './data/geo/local_units.json',
  './data/geo/nepal_outline.json',
  './data/monsoon/fire_aqi.json',
  './data/monsoon/landslides_highways.json',
  './data/monsoon/microclimate_cryosphere.json',
  './data/monsoon/monsoon_hydrology.json',
  './data/observatory/ethnobiology_rosetta.json',
  './data/observatory/invasives.json',
  './data/observatory/phenology.json',
  './data/observatory/pollinators.json',
  './data/observatory/soundscapes.json',
  './data/observatory/springsheds.json',
  './data/observatory/transects.json',
  './icons/icon-192.png',
  './index.html',
  './js/app.js',
  './js/core/charts.js',
  './js/core/hazardLogic.js',
  './js/core/mapEngine.js',
  './js/core/nepalCore.js',
  './js/core/priceLogic.js',
  './js/modules/agriculture.js',
  './js/modules/biodiversity.js',
  './js/modules/catalog.js',
  './js/modules/livewatch.js',
  './js/modules/monsoon.js',
  './js/modules/observatory.js',
  './js/modules/transect.js',
  './manifest.webmanifest',
];

const SNAPSHOT_FILES = [
  './data/agriculture/kalimati_history.json',
  './data/agriculture/live_kalimati_snapshot.json',
  './data/biodiversity/live_occurrences_snapshot.json',
  './data/monsoon/live_hazards_snapshot.json',
  './data/monsoon/live_weather_snapshot.json',
];

const asUrl = (path) => new URL(path, self.registration.scope).href;
const SNAPSHOT_URLS = new Set(SNAPSHOT_FILES.map(asUrl));

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const app = await caches.open(APP_CACHE);
      // no-cache: check with the server, so an old copy in the browser cache is not kept.
      // One missing file fails the install, and the previous worker carries on.
      await app.addAll(APP_FILES.map((path) => new Request(asUrl(path), { cache: 'no-cache' })));
      const snapshots = await caches.open(SNAPSHOT_CACHE);
      await Promise.allSettled(SNAPSHOT_FILES.map((path) => snapshots.add(asUrl(path))));
      // The first release (December 2026) kept visitors on old files and its pages cannot
      // offer an update, so replace it at once.
      if ((await caches.keys()).includes('prakriti-nepal-v1')) self.skipWaiting();
    })()
  );
});

// The page asks for this when the reader accepts an update.
self.addEventListener('message', (event) => {
  if (event.data === 'activate-update') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n !== APP_CACHE && n !== SNAPSHOT_CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

async function snapshotFirstFromNetwork(request, url) {
  const cache = await caches.open(SNAPSHOT_CACHE);
  try {
    const response = await fetch(request, { signal: AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS) });
    if (response.ok) await cache.put(url, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(url);
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  url.search = '';
  url.hash = '';

  if (SNAPSHOT_URLS.has(url.href)) {
    event.respondWith(snapshotFirstFromNetwork(request, url.href));
    return;
  }
  event.respondWith(
    (async () => {
      const app = await caches.open(APP_CACHE);
      return (await app.match(url.href)) || fetch(request);
    })()
  );
});
