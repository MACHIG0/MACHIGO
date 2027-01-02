// Guarda los archivos de la app para que abra rápido aunque la señal sea mala.
// Los datos (Supabase) siempre se piden a internet; el mapa se guarda para verse sin señal.
const VERSION = 'machigo-v189';
// Mosaicos del mapa (calles y satélite): caché aparte que sobrevive a las actualizaciones de la app
const TILES = 'machigo-tiles-v1', TILE_MAX = 2500, TILE_AGE = 7 * 864e5;
const TILE_HOST = /(^|\.)tile\.openstreetmap\.org$|^server\.arcgisonline\.com$|^tiles\.openfreemap\.org$/;
// Fotos de tiendas y productos: cada teléfono las baja una sola vez (no se gasta Supabase ni datos de más)
const FOTOS = 'machigo-fotos-v1', FOTO_MAX = 500;
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'visita.js', 'historias.js', 'pv/lista.js', 'portadas.js', 'vitrina.js', 'ingles-data.js', 'ingles.js', 'premios.js', 'terminal.js', 'reto.js', 'intercom.js', 'programar.js', 'reparto.js', 'ruta.js', 'conducir.js', 'giftcards.js', 'config.js', 'places.js', 'calles.js', 'manifest.webmanifest',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/supabase.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('machigo-') && k !== VERSION && k !== TILES && k !== FOTOS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'GET' && TILE_HOST.test(url.hostname)) { e.respondWith(tile(e)); return; }
  if (e.request.method === 'GET' && e.request.destination === 'image' && (/\/object\/public\/(business-media|avatars|promo)\//.test(url.pathname) || (url.origin === location.origin && /\/pv\/[^/]+\.webp$/.test(url.pathname)))) { e.respondWith(foto(e)); return; }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Primero internet (para recibir actualizaciones); si falla, la copia guardada.
  e.respondWith(
    // no-cache: siempre pregunta a GitHub si hay versión nueva (si no cambió, la respuesta es mínima)
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      const copy = res.clone();
      if (res.ok) caches.open(VERSION).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});

/* Mosaicos: primero la copia guardada (se ve sin señal y no gasta datos); si tiene más de 7 días
   se muestra igual y se renueva por detrás (stale-while-revalidate). */
let tilePuts = 0;
async function tile(e) {
  const c = await caches.open(TILES), hit = await c.match(e.request.url);
  const net = () => fetch(e.request.url, { mode: 'cors', credentials: 'omit' }).then(async res => {
    if (!res.ok) return res;
    const body = await res.blob();
    await c.put(e.request.url, new Response(body, { headers: { 'Content-Type': res.headers.get('Content-Type') || 'image/png', 'sw-at': String(Date.now()) } }));
    if (++tilePuts % 40 === 0) c.keys().then(k => k.length > TILE_MAX && Promise.all(k.slice(0, k.length - TILE_MAX).map(r => c.delete(r))));
    return new Response(body, { status: 200, headers: { 'Content-Type': res.headers.get('Content-Type') || 'image/png' } });
  });
  if (hit) {
    if (Date.now() - +(hit.headers.get('sw-at') || 0) > TILE_AGE) e.waitUntil(net().catch(() => {}));
    return hit;
  }
  return net().catch(() => new Response('', { status: 504 }));
}

/* Fotos: cada una tiene su propia dirección (si la tienda la cambia, cambia la dirección), así que la guardada siempre sirve. */
let fotoPuts = 0;
async function foto(e) {
  const c = await caches.open(FOTOS), u = e.request.url, hit = await c.match(u); if (hit) return hit;
  let res; try { res = await fetch(u, { mode: 'cors', credentials: 'omit' }); } catch (err) { return fetch(e.request); }
  if (res.ok) { const copy = res.clone(); e.waitUntil(c.put(u, copy).then(async () => { if (++fotoPuts % 40 === 0) { const k = await c.keys(); await Promise.all(k.slice(0, Math.max(0, k.length - FOTO_MAX)).map(x => c.delete(x))); } }).catch(() => {})); }
  return res;
}

// Notificaciones push: llegan aunque la app esté cerrada
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  if (/^prog-/.test(d.tag || '')) e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.forEach(c => c.postMessage({ type: 'machigo-prog' }))));
  if (d.tag === 'disponible') e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.forEach(c => c.postMessage({ type: 'machigo-avail' }))));
  e.waitUntil(self.registration.showNotification(d.title || 'MachiGo', {
    body: d.body || '', icon: 'icons/icon-192.png', tag: d.tag || 'machigo', renotify: true,
    vibrate: d.horn ? [500, 150, 500, 150, 500, 150, 500] : [300, 120, 300, 120, 300], requireInteraction: d.kind === 'new_trip',
    data: { url: /^amigo-\d/.test(d.tag || '') ? './?v=am' : /^order-/.test(d.tag || '') && d.url === './?v=d' ? './?v=orders' : d.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(w => w.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ type: 'machigo-refresh', url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
