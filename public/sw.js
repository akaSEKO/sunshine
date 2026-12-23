// Service worker de Sunshine: notificaciones push y consulta sin conexión.
const CACHE = 'sunshine-v4';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // La app: la última versión si llega rápido; si internet va lento o está bloqueado (días de fútbol),
  // a los 2,5 s se abre la guardada y la nueva se guarda para la próxima vez.
  if (req.mode === 'navigate') {
    const net = fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('/', copy));
      }
      return res;
    });
    e.waitUntil(net.catch(() => undefined));
    e.respondWith(
      caches.match('/').then((hit) => {
        if (!hit) return net;
        const slow = new Promise((r) => setTimeout(() => r(hit), 2500));
        return Promise.race([net.catch(() => hit), slow]);
      }),
    );
    return;
  }
  // Archivos con huella (no cambian): de la caché si están
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { title: 'Sunshine', body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'Sunshine', {
      body: d.body || '',
      tag: d.tag,
      renotify: !!d.tag, // si sustituye a otro aviso, que vuelva a sonar
      data: { url: d.url || '/' },
      icon: '/sol-192.png',
      badge: '/sol-192.png',
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) {
        if ('focus' in w) {
          await w.focus();
          w.postMessage({ type: 'open', url });
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
