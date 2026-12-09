/* VolleyScout · service worker
   Salva sul dispositivo la app e le sue immagini, così funziona in palestra senza rete.
   Strategia: risponde subito dalla copia salvata e, se c'è rete, scarica in background la versione nuova,
   che viene usata alla prossima apertura. Per pubblicare un aggiornamento basta cambiare VERSION. */
const VERSION = 'v2';
const CACHE = `volleyscout-${VERSION}`;
const FILES = [
  './',
  './index.html',
  './demo-volleyscout-diretta.html',
  './manifest.webmanifest',
  './assets/rosa-volley-logo.png',
  './assets/avversari-logo.svg',
  './assets/favicon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('volleyscout-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      const fresh = await network;
      if (fresh) return fresh;
      // Senza rete e senza copia: per una pagina apre comunque la app salvata.
      if (request.mode === 'navigate') return cache.match('./demo-volleyscout-diretta.html');
      return Response.error();
    }),
  );
});
