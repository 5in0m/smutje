// Service worker: keeps the built app in a cache so that Smutje starts without network (ADR-017).
// No imports: the build bundles it alone and fills in the two marks below (scripts/vite-sw.ts).
// It never calls skipWaiting by itself; a new version waits until the person taps "Jetzt laden".
// `export {}` makes the file a module, so that `self` below does not clash with the lib declaration;
// the build checks that sw.js ends up without imports and exports.
export {};
declare const self: ServiceWorkerGlobalScope;

const PRECACHE: string[] = ['__SMUTJE_PRECACHE__'];
const VERSION = '__SMUTJE_VERSION__';
const CACHE = `smutje-${VERSION}`;

self.addEventListener('install', (event) => {
  // `reload` skips the HTTP cache of the browser, so that no file of an older version gets in.
  // If one file fails, the installation fails and the old version stays.
  const requests = PRECACHE.map((url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('smutje-') && name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // The interface data never goes through the cache.
  if (url.pathname.startsWith('/api/')) return;
  event.respondWith(
    (async () => {
      // Only the own cache: a newer version waiting next to it must not mix in its files.
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request.mode === 'navigate' ? '/index.html' : request);
      return cached ?? fetch(request);
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data: unknown = event.data;
  if (
    typeof data === 'object' &&
    data !== null &&
    'type' in data &&
    data.type === 'activate-update'
  ) {
    void self.skipWaiting();
  }
});
