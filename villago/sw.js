// Guarda los archivos de la app para que abra rápido aunque la señal sea mala.
// Los datos (Supabase) y el mapa siempre se piden a internet.
const VERSION = 'villago-v3';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'vitrina.js', 'premios.js', 'config.js', 'places.js', 'calles.js', 'manifest.webmanifest',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/supabase.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('villago-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Primero internet (para recibir actualizaciones); si falla, la copia guardada.
  e.respondWith(
    // no-cache: siempre pregunta a GitHub si hay versión nueva (si no cambió, la respuesta es mínima)
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      const copy = res.clone();
      if (res.ok) caches.open(VERSION).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.open(VERSION).then(c => c.match(e.request).then(r => r || c.match('index.html'))))
  );
});

// Notificaciones push: llegan aunque la app esté cerrada
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'VillaGo', {
    body: d.body || '', icon: 'icons/icon-192.png', tag: d.tag || 'villago', renotify: true,
    vibrate: [300, 120, 300, 120, 300], requireInteraction: d.kind === 'new_trip',
    data: { url: d.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(w => w.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ type: 'villago-refresh', url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
