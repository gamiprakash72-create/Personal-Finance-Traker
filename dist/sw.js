/* Personal Finance Tracker - service worker
 *
 * PRIVACY: this worker only ever stores the fixed list of static app files below (HTML, CSS, JS, PDF.js,
 * icons). It never caches anything else. Bank statements are read from the file picker and kept in
 * IndexedDB by the app itself; they never pass through fetch(), so they can never enter this cache.
 * Non-GET requests, other origins and every URL not in ASSETS are left alone (plain network).
 *
 * UPDATES: change VERSION on every release. A new worker installs its own cache, then WAITS. The app
 * shows an "Update" button; nothing is replaced under the user's feet. Old caches are removed only
 * after the new version takes over. IndexedDB/LocalStorage (the user's data) are never touched here.
 */
const VERSION = '1.3.5+17973118';
const CACHE_PREFIX = 'pft-static-';
const CACHE = CACHE_PREFIX + VERSION;

/* Relative to this file's folder. All-or-nothing: if any file is missing, install fails and the app
   simply keeps working online as before (no half-cached app). */
const ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'css/style.css',
  'config.js',
  'js/store-core.js',
  'js/store.js',
  'js/cloud-core.js',
  'js/cloud.js',
  'js/xlsx-import.js',
  'js/notes-core.js',
  'js/daily-core.js',
  'js/notes-ui.js',
  'js/daily-ui.js',
  'js/app.js',
  'js/pwa.js',
  'libs/pdfjs-bundle.js',
  'assets/favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-192.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png'
];

const BASE = new URL('./', self.registration.scope).pathname;
const PATHS = new Set(ASSETS.map(a => new URL(a, self.registration.scope).pathname));
const SHELL = BASE + 'index.html';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' }))))
      .catch(err => caches.delete(CACHE).then(() => { throw err; }))   /* never leave a half-filled cache behind */
  );
  /* no skipWaiting(): the page asks for it when the user taps Update */
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  const d = event.data || {};
  if (d.type === 'SKIP_WAITING') self.skipWaiting();
  else if (d.type === 'GET_VERSION' && event.source) event.source.postMessage({ type: 'VERSION', version: VERSION });
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    if (url.pathname === BASE || url.pathname === SHELL) {
      event.respondWith(
        caches.open(CACHE).then(c => c.match(SHELL)).then(hit => hit || fetch(req))
      );
    }
    return;
  }
  if (!PATHS.has(url.pathname)) return;
  event.respondWith(
    caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true })).then(hit => hit || fetch(req))
  );
});

/* Tapping a notification focuses the open app, or opens it. */
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow(BASE);
  }));
});
