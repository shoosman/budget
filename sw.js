/* Service worker: офлайн-кэш приложения.
   ВАЖНО: при каждой загрузке новой версии index.html на GitHub меняйте номер VERSION —
   иначе телефон и компьютер будут показывать старую версию из кэша. */
const VERSION = 'schitalka-month-v21';
const APP_FILES = [
  './',
  './index.html',
  './app-theme.css?v=21',
  './credit-engine.js?v=20',
  './credit-sync.js?v=20',
  './credit-ui.js?v=20',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(APP_FILES.map(path => new Request(path, {cache: 'reload'}))))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('schitalka-month-') && k !== VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') event.waitUntil(self.skipWaiting());
});

const files = new Set(APP_FILES.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (event.request.mode === 'navigate') url.search = '';
  if (!files.has(url.href)) return;
  event.respondWith(caches.open(VERSION).then(async cache =>
    (await cache.match(url.href)) || fetch(event.request)
  ));
});
