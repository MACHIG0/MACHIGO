(() => {
'use strict';

/* ================= Utilidades ================= */
const C = window.MACHIGO_CONFIG;
// Si el servidor queda en pausa (402: límite del plan), se avisa, no se insiste y NO se cierra la sesión de nadie:
// a la librería se le responde 503 («intenta luego») y se comprueba cada minuto si ya volvió.
const PAUSA = { on: false, t: 0 };
const pausaRes = () => new Response(JSON.stringify({ message: 'MachiGo está en pausa por un momento. Tu cuenta y tus datos están a salvo.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
function pausaSet(on) {
  if (on === PAUSA.on) return;
  PAUSA.on = on;
  let b = document.getElementById('pausabar');
  if (!b) { b = document.createElement('div'); b.id = 'pausabar'; b.setAttribute('role', 'status'); document.body.append(b); }
  b.innerHTML = '<b>MachiGo está en pausa por un momento</b><span>Estamos trabajando para volver. Tu cuenta y tus datos están a salvo.</span><a href="emergencia.html">Pedir por mensaje mientras tanto</a>'; b.hidden = !on;
  clearTimeout(PAUSA.t);
  if (on) { const again = () => { PAUSA.t = setTimeout(async () => {
    if (!document.hidden) try { const r = await fetch(C.supabaseUrl + '/auth/v1/health', { headers: { apikey: C.supabaseKey }, cache: 'no-store' }); if (r.ok) { location.reload(); return; } } catch (e) { /* sin señal */ }
    again();
  }, 45000 + Math.random() * 30000); }; again(); }
}
const sbFetch = async (u, o) => {
  if (PAUSA.on) return pausaRes();
  const r = await fetch(u, o);
  if (r.status === 401 && S.session && /\/rest\/v1\//.test(String(u.url || u))) {
    const h = new Headers(o && o.headers), tk = await renew((h.get('Authorization') || '').replace(/^Bearer /, ''));
    if (tk) { h.set('Authorization', 'Bearer ' + tk); return fetch(u, { ...o, headers: h }); }
  }
  if (r.status !== 402) return r;
  pausaSet(true); return pausaRes();
};
// La sesión se venció a mitad de un viaje: se renueva una sola vez para todos y se repite lo que se pidió
let renP = null;
function renew(used) {
  return renP = renP || (async () => {
    try {
      const wait = ms => new Promise(z => setTimeout(z, ms)), q = await Promise.race([sb.auth.getSession(), wait(1500)]), cur = q && q.data && q.data.session;
      if (cur && cur.access_token !== used && cur.expires_at * 1000 > Date.now()) return cur.access_token;
      const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
      const r = await fetch(C.supabaseUrl + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.supabaseKey }, body: JSON.stringify({ refresh_token: (cur || S.session).refresh_token }), signal: c.signal });
      clearTimeout(t); if (!r.ok) return null;
      const n = await r.json(); if (!n.access_token) return null;
      S.session = { ...S.session, ...n }; sb.auth.setSession({ access_token: n.access_token, refresh_token: n.refresh_token }).catch(() => {});
      return n.access_token;
    } catch (e) { return null; } finally { setTimeout(() => { renP = null; }, 3000); }
  })();
}
const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { global: { fetch: sbFetch } });
const $ = s => document.querySelector(s);
const panel = $('#panel'), tabsEl = $('#tabs'), mapwrap = $('#mapwrap'), hint = $('#maphint');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fx = n => '$' + Number(n || 0).toFixed(2);
const bsf = (n, rate) => 'Bs ' + (Number(n || 0) * Number(rate || 0)).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kmf = n => Number(n || 0).toFixed(1).replace('.', ',') + ' km';
const VEH = { moto: 'Moto', carro: 'Carro' };
const PAY = { efectivo_usd: 'Efectivo $', efectivo_bs: 'Efectivo Bs', pago_movil: 'Pago Móvil', zelle: 'Zelle' };
const ST = { buscando: 'Buscando conductor', aceptado: 'Conductor en camino', llego: 'Conductor llegó', en_viaje: 'En viaje', completado: 'Completado', cancelado: 'Cancelado' };
const ACTIVE = ['buscando', 'aceptado', 'llego', 'en_viaje'];
const ICON = {
  moto: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="M5 17l4-7h5l3 7M12 10l-1-3h3"/></svg>',
  carro: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 16v-4l2-5h14l2 5v4H3zM3 12h18"/><circle cx="7" cy="16" r="2"/><circle cx="17" cy="16" r="2"/></svg>'
};

// Iconos propios de MachiGo: el mismo trazo en todos los teléfonos
const IK = {
  todo: '<path d="M6 8h12l1.200 12H4.800z"/><path d="M9 10V6.500a3 3 0 0 1 6 0V10"/>',
  comida: '<path d="M4 11a8 6 0 0 1 16 0z"/><path d="M3.500 14.500h17"/><path d="M5 18h14a2.500 2.500 0 0 1-2.500 2.500h-9A2.500 2.500 0 0 1 5 18z"/><path d="M9 8.200h.01M13 7.500h.01"/>',
  ropa: '<path d="M8.500 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5.500-3a3.500 3.500 0 0 1-7 0z"/>',
  calzado: '<path d="M3 8v8.500h18v-1.500c0-2-1.500-2.700-4-3.200-2.500-.5-4-1.800-5-4.300C9.500 9.500 6 9.500 3 8z"/><path d="M3 19.500h18"/><path d="m12 11 1.500-1M14.500 12.500 16 11.300"/>',
  farmacia: '<rect x="3.500" y="3.500" width="17" height="17" rx="5"/><path d="M12 8v8M8 12h8"/>',
  supermercado: '<path d="M2.500 4H5l2.200 10.500h10.300L20 7.500H6"/><circle cx="8.500" cy="19" r="1.500"/><circle cx="16.500" cy="19" r="1.500"/>',
  tecnologia: '<rect x="6.500" y="2.500" width="11" height="19" rx="3"/><path d="M11 18.500h2"/>',
  belleza: '<path d="M8.500 11V6.500L13 3.500V11"/><path d="M7 11h7.500v9.500H7z"/><path d="M18.500 4v3M17 5.500h3"/>',
  hogar: '<path d="m3.500 11 8.500-7 8.500 7"/><path d="M6 9.500V20h12V9.500"/><path d="M10 20v-5.500h4V20"/>',
  amigos: '<circle cx="8.500" cy="8" r="3.500"/><path d="M2 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6"/><path d="M15.500 4.800a3.500 3.500 0 0 1 0 6.400M18 14.600c2.400.9 4 2.900 4 5.400"/>',
  motos: '<circle cx="5.500" cy="16.500" r="3"/><circle cx="18.500" cy="16.500" r="3"/><path d="M8.500 16.500h5l2.500-6H8L5.500 13.500M14 7h2.500l2 9.500"/>',
  servicios: '<path d="M14.500 6.500a4 4 0 0 1 5-1.500l-2.700 2.700 1.500 1.500L21 6.500a4 4 0 0 1-5.500 5L8 19a2.100 2.100 0 0 1-3-3l7.500-7.500z"/>',
  otros: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z"/>',
  recibo: '<path d="M6 3h12v18l-2-1.500-2 1.500-2-1.500-2 1.500-2-1.500L6 21z"/><path d="M9 8h6M9 12h6"/>',
  regalo: '<path d="M4 11h16v9.500H4zM3 7.500h18V11H3zM12 7.500v13"/><path d="M12 7.500C8 7.500 7 6 7.300 4.700 7.800 2.800 11 3 12 7.500zM12 7.500c4 0 5-1.500 4.700-2.800C16.200 2.800 13 3 12 7.500z"/>',
  bus: '<rect x="4" y="4" width="16" height="13.500" rx="3"/><path d="M4 11h16M12 4v7"/><path d="M7.500 17.500V20M16.500 17.500V20M7.500 14.300h.01M16.500 14.300h.01"/>',
  tienda: '<path d="M4 9.500 5.500 4h13L20 9.500a2.700 2.700 0 0 1-5.300 0 2.700 2.700 0 0 1-5.400 0 2.700 2.700 0 0 1-5.300 0z"/><path d="M5.500 12.500V20h13v-7.500"/><path d="M10 20v-4.500h4V20"/>',
  volante: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.300"/><path d="M3.800 10.500 9.700 12M20.200 10.500 14.300 12M12 14.300v6.200"/>',
  juego: '<rect x="2.500" y="7" width="19" height="11" rx="5.500"/><path d="M8 10.500v4M6 12.500h4M15.500 11.300h.01M18 13.700h.01"/>',
  escudo: '<path d="M12 3 4.500 6v5.500c0 4.500 3 8 7.500 9.500 4.500-1.500 7.500-5 7.500-9.500V6z"/><path d="m9 12 2.200 2.200L15.300 10"/>'
};
const ico = (k, n = 24) => `<svg class="ik" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IK[k] || IK.otros}</svg>`;
window.MGK = ico;
// Pantallas vacías con el repartidor en movimiento, qué hacer y un botón
window.MGE = (t, sub, btns) => `<div class="em0"><div class="em0-a" aria-hidden="true"><i class="em0-o"></i>${ART.town}<div class="em0-r"><i></i></div><div class="em0-b">${ART.bike}</div></div><h3>${t}</h3><p class="mut">${sub}</p>${btns ? `<div class="em0-f">${btns}</div>` : ''}</div>`;

let toastT = 0;
function toast(m, kind) {
  const t = $('#toast'); t.textContent = m; t.className = 'on' + (kind ? ' ' + kind : '');
  if (kind) sfx(kind);
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200);
}
const toastErr = e => toast(errMsg(e), 'err');

/* ================= Sonidos (Web Audio API, sin archivos) ================= */
const SND_KEY = 'machigo-sonido';
let actx = null, soundOn = localStorage.getItem(SND_KEY) !== '0';
function sfx(kind) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime;
    const note = (f, at, dur, vol, type, f2) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f, t0 + at);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + at + dur);
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      o.connect(g).connect(actx.destination);
      o.start(t0 + at); o.stop(t0 + at + dur + 0.03);
    };
    if (kind === 'tap') note(620, 0, 0.06, 0.035, 'sine', 480);
    else if (kind === 'ok') { note(784, 0, 0.16, 0.05, 'triangle'); note(1175, 0.09, 0.26, 0.045, 'triangle'); }
    else if (kind === 'err') { note(330, 0, 0.12, 0.05, 'sine', 300); note(247, 0.12, 0.2, 0.05, 'sine', 220); }
    else if (kind === 'horn') { for (const at of [0, 0.5]) { note(392, at, 0.38, 0.06, 'sawtooth'); note(494, at, 0.38, 0.045, 'sawtooth'); } }
    else if (kind === 'alert') { note(880, 0, 0.12, 0.06, 'triangle'); note(1109, 0.15, 0.12, 0.06, 'triangle'); note(1319, 0.3, 0.28, 0.05, 'triangle'); }
  } catch (e) { /* sin audio */ }
}
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('button, .btn, .btn2, .btn3, label.file');
  if (b && !b.disabled) sfx('tap');
}, { passive: true });

/* ================= Ruidos del conductor (archivos de audio) ================= */
const HONK_KEY = 'machigo-ruidos';
const PAX_HONK_KEY = 'machigo-ruidos-pax'; // el conductor puede silenciar los ruidos del pasajero
// Personajes originales de MachiGo para los botones de ruidos del pasajero (sounds/pax-X.mp3 → img/ruidos/X.svg)
const honkPic = s => { const m = /sounds\/pax-([a-z-]+)\.mp3$/.exec(s.url || ''); return m ? 'img/ruidos/' + m[1] + '.svg' : ''; };
let paxHonkMute = localStorage.getItem(PAX_HONK_KEY) === '0';
const drvHonks = () => S.honks.filter(x => !x.for_pax), paxHonks = () => S.honks.filter(x => x.for_pax);
let honkMute = localStorage.getItem(HONK_KEY) === '0';
const honkBuf = {};
const audioCtx = () => (actx = actx || new (window.AudioContext || window.webkitAudioContext)());
// El navegador solo deja sonar audio después de un toque: lo "despertamos" con el primero
document.addEventListener('pointerdown', () => { try { const c = audioCtx(); if (c.state === 'suspended') c.resume(); } catch (e) { /* sin audio */ } }, { passive: true, once: true });
function honkBuffer(url) {
  if (!honkBuf[url]) {
    honkBuf[url] = fetch(url).then(r => { if (!r.ok) throw new Error('audio'); return r.arrayBuffer(); })
      .then(ab => new Promise((ok, ko) => audioCtx().decodeAudioData(ab, ok, ko)));
    honkBuf[url].catch(() => { delete honkBuf[url]; });
  }
  return honkBuf[url];
}
async function playHonk(s, vol = 1) {
  if (!s) return;
  try {
    const c = audioCtx(); if (c.state === 'suspended') await c.resume();
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = await honkBuffer(s.url); g.gain.value = vol;
    src.connect(g).connect(c.destination); src.start();
  } catch (e) {
    try { const a = new Audio(s.url); a.volume = vol; await a.play(); } catch (e2) { /* el navegador lo bloqueó */ }
  }
}

/* ================= Avisos con voz (Puck): un archivo, [inicio, duración] de cada frase ================= */
const AVC = { carrera: [0.2, 1.264], envio: [1.714, 1.235], cancelo: [3.2, 1.564], terminada: [5.014, 2.07], conductor: [7.334, 1.07], camino: [8.654, 1.246], llego: [10.15, 1.123], placa: [11.523, 1.673], gracias: [13.446, 2.282], pedido: [15.978, 1.078], pedcamino: [17.306, 1.085], /* entregado: [18.641, 0.971] suena a pregunta, se graba de nuevo */ premio: [19.862, 1.741] };
const AV_KEY = 'machigo-voz-avisos', avAt = {};
let avOn = localStorage.getItem(AV_KEY) !== '0', avSrc = [], avId = 0;
// Solo con la app en pantalla. La misma frase no se repite antes de 20 s.
async function aviso(...keys) {
  if (!soundOn || !avOn || document.hidden) return;
  const L = keys.filter(k => AVC[k]), now = Date.now(); if (!L.length || now - (avAt[L[0]] || 0) < 20000) return;
  L.forEach(k => { avAt[k] = now; }); const id = ++avId;
  try {
    const c = audioCtx(); if (c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 800))]);
    const b = await honkBuffer('voz-avisos.mp3'); if (id !== avId || c.state !== 'running' || Date.now() - now > 5000) return;
    avSrc.forEach(x => { try { x.stop(); } catch (e) { /* ya terminó */ } }); if (NAV && NAV.on()) NAV.hush();
    let at = Math.max(c.currentTime + 0.05, c.currentTime + 0.75 - (Date.now() - now) / 1000); // después del timbre
    avSrc = L.map(k => { const [o, d] = AVC[k], x = c.createBufferSource(); x.buffer = b; x.connect(c.destination); x.start(at, Math.max(0, o - 0.03), d + 0.1); at += d + 0.2; return x; });
  } catch (e) { /* queda el aviso escrito y el timbre */ }
}
window.MGAV = aviso;

/* ================= Imágenes ================= */
function loadImg(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(u); res(img); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('No pudimos leer esa imagen. Prueba con otra foto.')); };
    img.src = u;
  });
}
// Reduce la foto en el teléfono antes de subirla (ahorra datos). square = recorte cuadrado centrado.
async function toJpeg(file, max, square) {
  const img = await loadImg(file);
  let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
  if (square) { const m = Math.min(sw, sh); sx = (sw - m) / 2; sy = (sh - m) / 2; sw = sh = m; }
  const k = Math.min(1, max / Math.max(sw, sh)), w = Math.round(sw * k), h = Math.round(sh * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('No pudimos procesar la imagen.')), 'image/jpeg', 0.82));
}
const avatarIn = p => p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="" loading="lazy" decoding="async">` : esc(initials(p && p.full_name));
const SHIRT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M8 3l4 2 4-2 5 3-2 5-3-1v11H8V10l-3 1-2-5z"/></svg>';
function uniform(d) {
  const s = S.settings || {}, minR = Number(s.uniform_min_rating ?? 4.5), minT = Number(s.uniform_min_trips ?? 20);
  const trips = Number(d && d.trips_done || 0), rating = Number(d && d.rating || 0), rated = Number(d && d.rating_count || 0);
  return { minR, minT, trips, rating, rated, earned: rated > 0 && trips >= minT && rating >= minR, delivered: !!(d && d.uniform_delivered) };
}
const uniBadge = d => { const u = uniform(d); return u.earned || u.delivered ? `<span class="badge uni">${SHIRT} Uniforme MachiGo${u.delivered ? ' · entregado' : ''}</span>` : ''; };
const stars1 = d => '★ ' + Number(d.rating).toFixed(1).replace('.', ',') + (d.rating_count ? ` <span class="mut small">(${d.rating_count})</span>` : '');
const KIND = { comida: 'Comida', ropa: 'Ropa', paquete: 'Paquete', documentos: 'Documentos', otro: 'Otro' };
const KIND_PH = { comida: 'Ej. 2 hamburguesas de la arepera de la plaza', ropa: 'Ej. Bolsa con 3 franelas, tienda del centro', paquete: 'Ej. Caja mediana, frágil', documentos: 'Ej. Sobre con papeles', otro: 'Describe qué llevamos' };
const isEnv = t => t && t.service === 'envio';
const refHTML = t => (t.origin_note ? `<div class="refbox"><b>🏠 ${isEnv(t) ? 'Dónde recoger' : 'Dónde está el pasajero'}</b><span>${esc(t.origin_note)}</span></div>` : '')
  + (t.dest_note ? `<div class="refbox d"><b>🏠 ${isEnv(t) ? 'Casa donde entregar' : 'Referencia del destino'}</b><span>${esc(t.dest_note)}</span></div>` : '');

/* ================= Buscador de direcciones ================= */
const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const OSM_PLACES = (window.MACHIGO_PLACES || []).map(([n, k, lat, lng]) => ({ n, k, ll: [lat, lng], key: norm(n) }));
const CALLES = window.GO_CALLES || [];
const ESQ = (window.GO_ESQUINAS || []).map(([n, lat, lng]) => ({ n, k: 'Esquina', ll: [lat, lng], key: norm(n), esq: true }));
const allPlaces = () => {
  const seen = new Set();
  return OSM_PLACES.concat(ESQ, myPts().map(p => ({ n: p.n, k: '⭐ Mi punto', ll: p.ll, key: norm(p.n), mypt: true })), (S.places || []).concat(S.bizPlaces || []).map(p => ({ n: p.name, k: p.kind, ll: [p.lat, p.lng], key: norm(p.name), mine: true })))
    .filter(p => !p.mine || (seen.has(p.key) ? false : (seen.add(p.key), true)));
};
const LS_SAVED = 'machigo-lugares', LS_RECENT = 'machigo-recientes';
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const saved = () => lsGet(LS_SAVED, {});
const LS_PTS = LS_SAVED.split('-')[0] + '-puntos', LS_NOTES = LS_SAVED.split('-')[0] + '-referencias', LS_MAP = LS_SAVED.split('-')[0] + '-mapa';
const myPts = () => lsGet(LS_PTS, []);
// Calle más cercana y esquina cercana, con los datos de OpenStreetMap que vienen en calles.js (sin internet)
function segKm(p, a, b) {
  const k = Math.cos(p[0] * Math.PI / 180) * 111.32, ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * 110.57, bx = (b[1] - p[1]) * k, by = (b[0] - p[0]) * 110.57;
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
function nearInfo(ll) {
  let street = null, sd = 0.07, corner = null, cd = 0.09;
  for (const [n, , pts] of CALLES) for (let i = 1; i < pts.length; i++) { const d = segKm(ll, pts[i - 1], pts[i]); if (d < sd) { sd = d; street = n; } }
  for (const c of ESQ) { const d = distKm(ll, c.ll); if (d < cd) { cd = d; corner = c.n; } }
  return { street, corner, cd };
}
function nearText(ll) {
  const i = nearInfo(ll);
  if (i.corner && i.cd < 0.035) return 'Esquina de ' + i.corner;
  if (i.street) {
    const other = i.corner ? i.corner.split(' con ').find(x => x !== i.street) : '';
    return i.street + (other && i.corner.includes(i.street) ? ' · cerca de la esquina con ' + other : '');
  }
  return '';
}
// Recuerda la referencia de la casa que el usuario escribió para un punto (para no escribirla otra vez)
function noteNear(ll) { let best = '', bd = 0.04; for (const x of lsGet(LS_NOTES, [])) { const d = distKm(ll, x.ll); if (d < bd) { bd = d; best = x.t; } } return best; }
function rememberNote(ll, t) {
  if (!ll || !t || t.trim().length < 3) return;
  const r = lsGet(LS_NOTES, []).filter(x => distKm(ll, x.ll) > 0.02); r.unshift({ ll, t: t.trim() });
  localStorage.setItem(LS_NOTES, JSON.stringify(r.slice(0, 15)));
}
function addRecent(it) {
  if (!it || !it.ll || it.gps) return;
  const r = lsGet(LS_RECENT, []).filter(x => x.n !== it.n);
  r.unshift({ n: it.n, k: it.k || '', ll: it.ll });
  localStorage.setItem(LS_RECENT, JSON.stringify(r.slice(0, 6)));
}
function localSearch(q) {
  const toks = norm(q).split(' ').filter(Boolean); if (!toks.length) return [];
  const here = S.origin || C.center;
  return allPlaces().map(p => {
    const words = p.key.split(' ');
    let score = 0;
    for (const t of toks) {
      if (words.some(w => w === t)) score += 0;
      else if (words.some(w => w.startsWith(t))) score += 1;
      else if (t.length >= 3 && p.key.includes(t)) score += 2;
      else return null;
    }
    if (p.key.startsWith(norm(q))) score -= 1;
    if (p.mine) score -= 0.5;
    return { ...p, score: score + distKm(here, p.ll) / 50 };
  }).filter(Boolean).sort((a, b) => a.score - b.score).slice(0, 7);
}
// Photon (OpenStreetMap): buscador gratuito pensado para "escribir y sugerir"
const phCache = new Map();
async function photon(q) {
  const k = norm(q); if (phCache.has(k)) return phCache.get(k);
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q + ' Machiques')}&lat=${C.center[0]}&lon=${C.center[1]}&limit=6&bbox=-73.0,9.7,-72.1,10.5`, { signal: ctl.signal });
    const j = await r.json();
    const out = (j.features || []).map(f => {
      const p = f.properties || {};
      const n = p.name || [p.street, p.housenumber].filter(Boolean).join(' ');
      const sub = [p.name && p.street ? p.street : '', p.district || p.locality || '', p.city || p.county || ''].filter(Boolean).join(', ');
      return { n, k: sub || 'Mapa', ll: [f.geometry.coordinates[1], f.geometry.coordinates[0]], web: true };
    }).filter(x => x.n);
    phCache.set(k, out); return out;
  } catch (e) { return []; } finally { clearTimeout(to); }
}
async function reverseName(ll) {
  let best = null, bd = 0.3;
  for (const p of allPlaces()) { const d = distKm(ll, p.ll) / 1.25; if (d < bd) { bd = d; best = p; } }
  const ni = nearInfo(ll);
  if (ni.corner && ni.cd < 0.035) return 'Esquina de ' + ni.corner;
  if (best && bd < 0.12 && !best.esq) return 'Cerca de ' + best.n;
  if (ni.street) return ni.street;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(`https://photon.komoot.io/reverse?lat=${ll[0]}&lon=${ll[1]}&limit=1`, { signal: ctl.signal });
    const p = ((await r.json()).features || [])[0];
    if (p && p.properties) { const pr = p.properties, n = pr.name || pr.street; if (n) return (pr.name && pr.street && pr.name !== pr.street ? pr.name + ', ' + pr.street : n); }
  } catch (e) { /* sin internet */ } finally { clearTimeout(to); }
  return best ? 'Cerca de ' + best.n : '';
}
// Pone un nombre automático si el usuario no escribió uno
async function autoLabel(which) {
  const ll = which === 'o' ? S.origin : S.dest, f = which === 'o' ? 'oref' : 'dref';
  if (!ll || (S[f] && !S[which + 'auto'])) return;
  const n = await reverseName(ll);
  if (!n || (which === 'o' ? S.origin : S.dest) !== ll || (S[f] && !S[which + 'auto'])) return;
  S[f] = n; S[which + 'auto'] = true;
  const i = $('#q-' + which); if (i && document.activeElement !== i) i.value = n;
}
const PIN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>';
const ICO = {
  gps: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
  casa: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  trabajo: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>',
  rec: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  map: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>'
};
const sugItems = { o: [], d: [] };
let sugSeq = 0, sugT = 0;
function sugHTML(which, items, loading) {
  sugItems[which] = items;
  return items.map((it, i) => `<button type="button" class="sit" role="option" data-sug="${which}|${i}" id="sug-${which}-${i}"><span class="sico">${it.gps ? ICO.gps : it.save ? ICO[it.save] : it.rec ? ICO.rec : it.pickmap ? ICO.map : PIN}</span>
    <span class="stx"><b>${esc(it.n)}</b>${it.k ? `<small>${esc(it.k)}</small>` : ''}</span></button>`).join('')
    + (loading ? '<p class="sload mut small">Buscando más lugares…</p>' : '');
}
function showSug(which) {
  const box = $('#sug-' + which), inp = $('#q-' + which); if (!box || !inp) return;
  const q = inp.value.trim(), seq = ++sugSeq, env = S.svc === 'envio';
  let items = [];
  if (which === 'o') items.push({ n: 'Mi ubicación actual', k: 'Usar el GPS del teléfono', gps: true });
  if (!q) {
    const sv = saved();
    for (const k of ['casa', 'trabajo']) if (sv[k]) items.push({ ...sv[k], n: k === 'casa' ? 'Casa' : 'Trabajo', k: sv[k].n, save: k });
    items = items.concat(lsGet(LS_RECENT, []).map(r => ({ ...r, rec: true })));
  } else items = items.concat(localSearch(q));
  const pickmap = { n: 'Escoger en el mapa', k: which === 'o' ? (env ? 'Toca dónde recogemos' : 'Toca dónde te recogen') : 'Toca el destino en el mapa', pickmap: true };
  const remote = q.length >= 3;
  box.innerHTML = sugHTML(which, items.concat(remote ? [] : [pickmap]), remote);
  box.hidden = false; inp.setAttribute('aria-expanded', 'true');
  clearTimeout(sugT);
  if (remote) sugT = setTimeout(async () => {
    const web = await photon(q);
    if (seq !== sugSeq || box.hidden) return;
    const names = new Set(items.map(x => norm(x.n)));
    const extra = web.filter(x => !names.has(norm(x.n)) && distKm(C.center, x.ll) < 60).slice(0, 5);
    box.innerHTML = sugHTML(which, items.concat(extra, [pickmap]), false);
    if (!items.filter(x => !x.gps).length && !extra.length) box.insertAdjacentHTML('afterbegin', '<p class="sload mut small">No encontramos ese lugar. Escoge el punto en el mapa.</p>');
  }, 350);
}
function hideSug() {
  for (const w of ['o', 'd']) { const b = $('#sug-' + w), i = $('#q-' + w); if (b) b.hidden = true; if (i) i.setAttribute('aria-expanded', 'false'); }
}
function pickSug(which, idx) {
  const it = sugItems[which][idx]; if (!it) return;
  hideSug();
  if (S.view === 'h') { S.svc = 'viaje'; S.done = null; if (S.trip) { goView('p'); return; } goView('p'); } // eligió destino desde el inicio
  if (it.gps) { S.oref = ''; S.oauto = true; useGps(true); return; }
  if (it.pickmap) { S.pick = which === 'o' ? 'origin' : 'dest'; if (vjForm()) { S.vj = 'm'; renderPanel(); return; } setHint(pHint()); renderPanel(); mapBig(true); return; }
  const name = it.save ? it.k : it.n;
  if (which === 'o') { S.origin = it.ll; S.oref = name; S.oauto = false; S.pick = S.dest ? 'none' : 'dest'; }
  else { S.dest = it.ll; S.dref = name; S.dauto = false; S.pick = 'none'; }
  addRecent({ n: name, k: it.save ? '' : it.k, ll: it.ll }); if (S.vj === 'r' && S.origin && S.dest) S.vj = '';
  sfx('ok'); lastFit = ''; render(); requote();
  if (which === 'o' && !S.dest) { const d = $('#q-d'); if (d) d.focus(); }
}
function locLine(w, env) {
  const ll = w === 'o' ? S.origin : S.dest; if (!ll) return '';
  let near = nearText(ll);
  if (!near) { let bp = null, bd = 0.4; for (const p of allPlaces()) { if (p.esq || p.mypt) continue; const d = distKm(ll, p.ll); if (d < bd) { bd = d; bp = p; } } if (bp) near = 'cerca de ' + bp.n + ' (' + (bd < 0.1 ? 'a pasos' : Math.round(bd * 1000) + ' m') + ')'; }
  return `<div class="coord"><span class="cdot ${w}"></span><div><b>${w === 'o' ? (env ? 'Recogida' : 'Te recogen') : (env ? 'Entrega' : 'Destino')}:</b> ${esc(near || 'calle sin nombre en el mapa')}
    <small>${w === 'd' && S.origin ? 'A ' + kmf(distKm(S.origin, ll)) + ' · ' : ''}<button type="button" class="linkbtn" data-a="savept" data-v="${w}">⭐ Guardar punto</button></small></div></div>`;
}
function noteField(w, env) {
  const ll = w === 'o' ? S.origin : S.dest; if (!ll) return '';
  const f = w + 'note', k = ll[0].toFixed(5) + ll[1].toFixed(5);
  if (!S[f] && S['_' + f] !== k) { S['_' + f] = k; S[f] = noteNear(ll); }
  const req = env ? w === 'd' : w === 'o';
  const lbl = w === 'o' ? (env ? '🏪 Referencia de dónde recogemos' : '🏠 Referencia de la casa o fachada donde te recogen') : (env ? '🏠 Referencia de la casa donde entregamos' : '🏠 Referencia del destino');
  const ph = w === 'o' ? (env ? 'Ej. Local verde al lado de la farmacia' : 'Ej. Casa azul con portón negro, frente a la bodega') : (env ? 'Ej. Casa blanca de rejas negras, en la esquina' : 'Ej. Edificio de 2 pisos, al lado de la panadería');
  return `<label class="refnote${req ? ' must' : ''}"><span>${lbl}${req ? ' <b class="bad">*</b>' : ' <small class="mut">(opcional)</small>'}</span><input id="${f}" data-f="${f}" value="${esc(S[f] || '')}" maxlength="150" autocomplete="off" placeholder="${ph}"></label>`;
}
const needNote = () => S.svc === 'envio' ? ['dnote', 'Escribe una referencia de la casa donde entregamos: color, portón, esquina o negocio cercano.'] : ['onote', 'Escribe una referencia de dónde te recogen: color de la casa, portón, esquina o negocio cercano.'];
function noteOk() {
  const [f, msg] = needNote();
  if ((S[f] || '').trim().length >= 3) return true;
  if (vjForm() && S.vj !== 'd') { S.vj = 'd'; renderPanel(); }
  toast(msg, 'err'); const i = $('#' + f); if (i) { i.classList.add('need'); i.focus(); i.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  return false;
}
function routeHTML(env) {
  const sv = saved();
  const field = (w, ph, lbl) => `<div class="sbox"><input id="q-${w}" data-q="${w}" value="${esc(w === 'o' ? S.oref : S.dref)}" placeholder="${ph}" maxlength="120" autocomplete="off" autocapitalize="sentences" enterkeyhint="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sug-${w}" aria-label="${lbl}">
    ${(w === 'o' ? S.oref : S.dref) ? `<button type="button" class="qx" data-a="qclear" data-v="${w}" aria-label="Borrar">×</button>` : ''}
    <div class="sug" id="sug-${w}" role="listbox" hidden></div></div>`;
  return `<div class="route${S.origin && S.dest ? ' set' : ''}"><div class="rline" aria-hidden="true"><i class="o"></i><span></span><i class="d"></i></div><div class="rf">
    ${field('o', S.origin ? (env ? 'Dónde recogemos: punto en el mapa' : 'Mi ubicación actual') : (env ? '¿Dónde recogemos el pedido?' : '¿Dónde te recogemos?'), env ? 'Dónde recogemos' : 'Dónde te recogemos')}
    ${field('d', env ? '¿A dónde lo llevamos?' : '¿A dónde vas? Escribe calle, sitio o lugar', env ? 'Dónde entregamos' : 'A dónde vas')}</div></div>
    ${locLine('o', env)}${locLine('d', env)}
    ${S.dest && S.dref && !S.dauto ? `<p class="small mut savehint">Guardar destino como: ${['casa', 'trabajo'].map(k => `<button type="button" class="linkbtn" data-a="savepl" data-v="${k}">${sv[k] && sv[k].n === S.dref ? '✓ ' : ''}${k === 'casa' ? 'Casa' : 'Trabajo'}</button>`).join(' · ')}</p>` : ''}`;
}

/* ================= Notificaciones push ================= */
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function swReg() {
  const r = await navigator.serviceWorker.getRegistration();
  return r ? navigator.serviceWorker.ready : null;
}
// mode: 'ask' (puede preguntar y avisa), 'quiet' (puede preguntar, sin avisos), 'silent' (nunca pregunta)
async function enablePush(mode) {
  try {
    if (!pushOk()) {
      if (mode === 'ask') toast(isIOS && !standalone() ? 'En iPhone: toca Compartir → "Agregar a inicio", abre MachiGo desde el ícono y activa las notificaciones.' : 'Este navegador no permite notificaciones.', 'err');
      return false;
    }
    const key = S.settings && S.settings.vapid_public; if (!key) return false;
    let perm = Notification.permission;
    if (perm === 'default') { if (mode === 'silent') return false; perm = await Notification.requestPermission(); }
    if (perm !== 'granted') {
      if (mode === 'ask') toast('Las notificaciones están bloqueadas. Actívalas en los ajustes del navegador para MachiGo.', 'err');
      S.pushOn = false; return false;
    }
    const reg = await swReg(); if (!reg) return false;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) })
      .catch(async () => { const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe(); return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) }); });
    const j = sub.toJSON();
    const { error } = await sb.rpc('save_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
    const was = S.pushOn; S.pushOn = true;
    if (mode === 'ask') toast('¡Notificaciones activadas!', 'ok');
    sb.rpc('push_bonus').then(({ data }) => { if (data > 0) { toast(`🎉 ¡Ganaste ${data} MachiPuntos por activar los avisos!`, 'ok'); if (G) G.load(); } }, () => {});
    if (!was && S.session) renderPanel();
    return true;
  } catch (e) { console.warn('push', e); if (mode === 'ask') toast('No pudimos activar las notificaciones. Intenta de nuevo.', 'err'); return false; }
}
async function disablePush() {
  try { const reg = pushOk() && await swReg(); const sub = reg && await reg.pushManager.getSubscription(); if (sub) await sb.rpc('remove_push', { p_endpoint: sub.endpoint }); } catch (e) { /* sin conexión */ }
}
const pushRow = () => `<div class="row between"><div><p style="font-weight:600">Notificaciones</p><p class="mut small">${S.pushOn ? 'Activadas en este teléfono.' : 'Te avisamos aunque la app esté cerrada.'}</p></div>${S.pushOn ? '<span class="badge" style="flex:none">activadas</span>' : '<button type="button" class="btn3" data-a="push" style="flex:none">Activar</button>'}</div>`;
const pushCard = () => `<div class="card pushcard"><div class="row" style="justify-content:flex-start"><span class="uni-ico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></span>
  <div><h3>Activa las notificaciones</h3><p class="mut small">Te avisamos de cada pedido nuevo aunque tengas el teléfono bloqueado o la app cerrada.${isIOS && !standalone() ? ' En iPhone, primero agrega MachiGo a la pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí.' : ''}</p></div></div>
  <button type="button" class="btn" data-a="push">Activar notificaciones</button></div>`;
// Tarjeta suave para pedir los avisos o instalar la app (inicio, ruleta y reto)
let instEv = null;
// Chrome solo avisa (beforeinstallprompt) cuando de verdad se puede instalar: ahí mostramos el botón. Si no avisa, solo una ayuda corta.
const instRerender = () => { document.querySelectorAll('.instslot').forEach(x => { x.innerHTML = instLine(); }); if (S.session && S.view === 'h') renderPanel(); };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instEv = e; localStorage.removeItem('mg_installed'); instRerender(); });
addEventListener('appinstalled', () => { instEv = null; localStorage.setItem('mg_installed', '1'); instRerender(); });
const isAndroid = /Android/i.test(navigator.userAgent);
const inAppWeb = /; wv\)|FBAN|FBAV|FB_IAB|Instagram|Line\/|TikTok|musical_ly/i.test(navigator.userAgent); // navegador interno de otra app
const chromeIntent = () => `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;end`;
// Botón «Instalar MachiGo» (solo si Chrome lo permite) o ayuda breve. Nada si ya está instalada.
function instLine() {
  if (standalone()) return '';
  if (instEv) return '<button type="button" class="btn2 instbtn" data-a="install">📲 Instalar MachiGo</button>';
  if (!isAndroid || localStorage.getItem('mg_installed')) return '';
  if (inAppWeb) return `<p class="insthelp small">📲 Estás dentro de otra app. <a href="${chromeIntent()}">Ábrela en Chrome</a> para instalar MachiGo.</p>`;
  return '<p class="insthelp small">📲 Para instalarla: ábrela en <b>Chrome</b> y toca <b>⋮</b> → <b>Instalar app</b> (o «Agregar a la pantalla principal»).</p>';
}
if (new URLSearchParams(location.search).get('ref') === 'avisos') ['push', 'pushd'].forEach(k => localStorage.removeItem('mg_snz_' + k));
const snoozed = k => Number(localStorage.getItem('mg_snz_' + k) || 0) > Date.now();
const pushAskable = () => !!S.session && !S.pushOn && pushOk() && Notification.permission === 'default';
const pushAsk = txt => pushAskable() ? `<div class="card soft vpush"><p class="small">🔔 ${txt} <b>Al activarlos ganas 20 MachiPuntos.</b></p><button type="button" class="btn2" data-a="push">Activar y ganar 20 puntos</button></div>` : '';
const SHARE_IOS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="Compartir" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
function nudgeCard() {
  // Una línea: el botón directo si se puede activar de un toque; si hay que seguir pasos, se abren al tocar
  const card = (ico, t, p, btns) => /data-a="(push|install)"/.test(btns)
    ? `<div class="ndg"><span class="nd-i" aria-hidden="true">${ico}</span><span class="nd-t"><b>${t}</b><small>${p}</small></span>${btns.replace(/ style="[^"]*"/g, '').replace('Activar y ganar', 'Activar').replace('class="btn3"', 'class="nd-x" aria-label="Ahora no"').replace('>Ahora no<', '>×<')}</div>`
    : `<details class="ndg" id="ndg"${S.ndg ? ' open' : ''}><summary><span class="nd-i" aria-hidden="true">${ico}</span><span class="nd-t"><b>${t}</b><small>Toca para ver cómo</small></span><span class="chev" aria-hidden="true">›</span></summary><p class="small">${p}</p><div class="row">${btns}</div></details>`;
  if (pushAskable() && !snoozed('push')) return card('🔔', 'Activa los avisos: +20 puntos', 'Sabrás apenas llegue tu conductor',
    '<button type="button" class="btn" data-a="push" style="flex:1.4">Activar y ganar</button><button type="button" class="btn3" data-a="snz" data-v="push">Ahora no</button>');
  if (S.session && !S.pushOn && pushOk() && Notification.permission === 'denied' && !snoozed('pushd')) return card('🔕', 'Tus avisos están apagados', standalone()
    ? 'Para activarlos: mantén presionado el ícono de MachiGo → <b>ⓘ Info de la app</b> → <b>Notificaciones</b> → actívalas. Luego vuelve aquí y toca «Ya lo hice». Al activarlos ganas 20 MachiPuntos.'
    : 'Para activarlos: toca el <b>candado 🔒</b> (o ⓘ) al lado de la dirección, arriba → <b>Permisos</b> o <b>Configuración del sitio</b> → <b>Notificaciones</b> → <b>Permitir</b>. Luego toca «Ya lo hice». Al activarlos ganas 20 MachiPuntos.',
    '<button type="button" class="btn" data-a="pushfix" style="flex:1.4">Ya lo hice</button><button type="button" class="btn3" data-a="snz" data-v="pushd">Ahora no</button>');
  if (standalone() || snoozed('inst') || localStorage.getItem('mg_installed')) return '';
  if (instEv) return card('📲', 'Instala MachiGo', 'Ábrela de un toque, casi no ocupa',
    '<button type="button" class="btn" data-a="install" style="flex:1.4">Instalar</button><button type="button" class="btn3" data-a="snz" data-v="inst">Ahora no</button>');
  if (isAndroid && !localStorage.getItem('mg_installed')) return card('📲', 'Pon MachiGo en tu teléfono', inAppWeb
      ? `Estás viendo MachiGo dentro de otra app y desde aquí no se puede instalar. <a href="${chromeIntent()}"><b>Ábrela en Chrome</b></a> y luego toca <b>⋮</b> → <b>Instalar app</b>.`
      : 'Ábrela en <b>Chrome</b> y toca <b>⋮</b> (arriba a la derecha) → <b>Instalar app</b> o «Agregar a la pantalla principal».',
    '<button type="button" class="btn3" data-a="snz" data-v="inst">Entendido</button>');
  if (isIOS) return card('📲', 'Pon MachiGo en tu iPhone', `Toca ${SHARE_IOS} <b>Compartir</b> abajo y luego <b>«Agregar a inicio»</b>. Así se abre como una app y te pueden llegar los avisos.`,
    '<button type="button" class="btn3" data-a="snz" data-v="inst">Listo</button>');
  return '';
}
// Atención al cliente por Telegram (el usuario se configura en Admin → Negocios)
const TG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3.1c.9-.3 1.6.2 1.4 1.2z"/></svg>';
const tgUrl = () => S.settings && S.settings.mg_telegram ? 'https://t.me/' + S.settings.mg_telegram : null;
function helpCard() {
  const u = tgUrl(); if (!u) return '';
  return `<div class="card soft help"><div class="row between"><div><p style="font-weight:700">Atención al cliente</p><p class="mut small">¿Necesitas ayuda, tienes un reclamo o falta un lugar en el mapa? Escríbenos.</p></div>
    <a class="btn2 tg" href="${u}" target="_blank" rel="noopener" style="flex:none">${TG} Telegram</a></div></div>`;
}
const BANKS = ['0102 Banco de Venezuela', '0134 Banesco', '0105 Mercantil', '0108 Provincial', '0191 BNC', '0175 Banco Bicentenario',
  '0114 Bancaribe', '0151 BFC Fondo Común', '0172 Bancamiga', '0163 Banco del Tesoro', '0171 Banco Activo', '0174 Banplus',
  '0138 Banco Plaza', '0115 Banco Exterior', '0104 Venezolano de Crédito', '0169 R4 Mi Banco', '0177 Banfanb', '0128 Banco Caroní',
  '0137 Sofitasa', '0156 100% Banco', '0168 Bancrecer', '0157 Delsur', '0166 Banco Agrícola'];
const phoneFmt = p => p ? String(p).replace(/^(\d{4})(\d{7})$/, '$1-$2') : '';
// Campos de Pago Móvil (banco, teléfono, cédula) para formularios
function pmFields(pre, v, req) {
  const id = String(v.id || ''), kind = id ? id[0] : 'V', num = id ? id.slice(2) : '';
  return `<label>Banco<select name="${pre}_bank" ${req ? 'required' : ''}><option value="">Elige el banco</option>${BANKS.map(b => `<option ${b === v.bank ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
    <div class="grid2"><label>Teléfono del Pago Móvil<input name="${pre}_phone" type="tel" inputmode="numeric" maxlength="14" value="${esc(phoneFmt(v.phone))}" placeholder="0412-1234567" ${req ? 'required' : ''}></label>
    <label>Cédula o RIF<div class="row" style="gap:6px"><select name="${pre}_kind" style="flex:none;width:auto;padding:0 8px" aria-label="Tipo de documento">${['V', 'E', 'J', 'P', 'G'].map(k => `<option ${k === kind ? 'selected' : ''}>${k}</option>`).join('')}</select><input name="${pre}_num" inputmode="numeric" maxlength="10" value="${esc(num)}" placeholder="12345678" ${req ? 'required' : ''}></div></label></div>`;
}
// Lee y valida los campos; devuelve null si están vacíos, o lanza un error claro
function readPM(F, pre) {
  const bank = String(F.get(pre + '_bank') || ''), phone = String(F.get(pre + '_phone') || '').replace(/\D/g, ''), num = String(F.get(pre + '_num') || '').replace(/\D/g, '');
  if (!bank && !phone && !num) return null;
  if (!BANKS.includes(bank)) throw new Error('Elige el banco del Pago Móvil.');
  if (!/^04\d{9}$/.test(phone)) throw new Error('El teléfono del Pago Móvil debe ser como 0412-1234567.');
  if (!/^\d{5,10}$/.test(num)) throw new Error('Revisa el número de cédula del Pago Móvil.');
  return { bank, phone, id: String(F.get(pre + '_kind') || 'V') + '-' + num };
}
// Zelle: correo o teléfono (EE. UU.) + titular
function zelleFields(pre, v) {
  return `<div class="grid2"><label>Correo o teléfono de Zelle<input name="${pre}_zid" maxlength="80" value="${esc(v.id || '')}" placeholder="correo@ejemplo.com" autocomplete="off" autocapitalize="off"></label>
    <label>Titular de la cuenta<input name="${pre}_zname" maxlength="80" value="${esc(v.name || '')}" placeholder="Nombre como aparece en Zelle"></label></div>`;
}
function readZelle(F, pre) {
  let id = String(F.get(pre + '_zid') || '').trim(); const name = String(F.get(pre + '_zname') || '').trim().replace(/[<>]/g, '');
  if (!id && !name) return null;
  if (/@/.test(id)) { id = id.toLowerCase(); if (!/^[^@\s<>]{1,64}@[^@\s<>]+\.[^@\s<>]{2,}$/.test(id)) throw new Error('Revisa el correo de Zelle.'); }
  else { const plus = id.startsWith('+'); id = id.replace(/\D/g, ''); if (!/^\d{10,13}$/.test(id)) throw new Error('Escribe el correo de Zelle o un teléfono de 10 dígitos.'); if (plus) id = '+' + id; }
  if (name.length < 2) throw new Error('Escribe el nombre del titular de Zelle.');
  return { id, name };
}
const zelleOf = x => x && x.zelle_id && x.zelle_name ? { id: x.zelle_id, name: x.zelle_name } : null;
function zelleBox(title, v, amountUsd, extra) {
  return `<div class="pm"><p style="font-weight:700">${title}</p>
    <div class="pmrow"><span>Zelle</span><b>${esc(v.id)}</b>${copyBtn(v.id, 'Zelle')}</div>
    <div class="pmrow"><span>Titular</span><b>${esc(v.name)}</b>${copyBtn(v.name, 'titular')}</div>
    ${amountUsd != null ? `<div class="pmrow tot"><span>Monto</span><b>${fx(amountUsd)}</b>${copyBtn(Number(amountUsd).toFixed(2), 'monto')}</div>` : ''}
    ${extra || ''}</div>`;
}
const copyBtn = (v, label) => `<button type="button" class="copy" data-a="copy" data-v="${esc(v)}" aria-label="Copiar ${label}">Copiar</button>`;
function pmBox(title, v, amountUsd, rateBs, extra) {
  return `<div class="pm"><p style="font-weight:700">${title}</p>
    <div class="pmrow"><span>Banco</span><b>${esc(v.bank)}</b>${copyBtn(v.bank.slice(0, 4), 'código del banco')}</div>
    <div class="pmrow"><span>Teléfono</span><b>${esc(phoneFmt(v.phone))}</b>${copyBtn(v.phone, 'teléfono')}</div>
    <div class="pmrow"><span>Cédula</span><b>${esc(v.id)}</b>${copyBtn(v.id.replace('-', ''), 'cédula')}</div>
    ${amountUsd != null ? `<div class="pmrow tot"><span>Monto</span><b>${bsf(amountUsd, rateBs)}</b>${copyBtn((Number(amountUsd) * Number(rateBs)).toFixed(2).replace('.', ','), 'monto')}</div>` : ''}
    ${extra || ''}</div>`;
}
// Campo de contraseña con botón para verla
const pwIn = ac => `<span class="pwf"><input name="password" type="password"${ac === 'new-password' ? ' minlength="6"' : ''} required autocomplete="${ac}"><button type="button" class="pweye" data-a="pweye" aria-label="Ver la contraseña" aria-pressed="false"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="sl" d="M4 4l16 16"/></svg></button></span>`;
// Error dentro del formulario, al lado del botón (se borra al volver a escribir)
function formErr(f, m) {
  let e = f.querySelector('.ferr'); if (!e) { e = document.createElement('p'); e.className = 'ferr'; e.setAttribute('role', 'alert'); f.querySelector('button.btn').before(e); }
  e.textContent = m; f.classList.remove('shk'); void f.offsetWidth; f.classList.add('shk'); if (navigator.vibrate) navigator.vibrate(60);
  f.addEventListener('input', () => { e.remove(); f.classList.remove('shk'); }, { once: true });
}
function errMsg(e) {
  const m = (e && (e.message || e.error_description)) || '';
  if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/Email not confirmed/i.test(m)) return 'Primero confirma tu correo (revisa tu bandeja de entrada).';
  if (/already registered/i.test(m)) return 'Ese correo ya tiene una cuenta. Entra con tu contraseña.';
  if (/Password should be/i.test(m)) return 'La contraseña debe tener al menos 6 caracteres.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sin conexión. Revisa tu internet e intenta de nuevo.';
  if (/^permission denied for|JWT expired/i.test(m) && S.session) return 'Estamos reconectando tu sesión. Toca otra vez en unos segundos.';
  if (/rate limit/i.test(m)) return 'Demasiados intentos. Espera unos minutos.';
  if (/exceeded the maximum allowed size|too large|Payload too large/i.test(m)) return 'El archivo es muy pesado (máximo 5 MB).';
  if (/mime type|not supported/i.test(m)) return 'Formato no permitido. Usa una foto (JPG, PNG) o un PDF.';
  if (/row-level security/i.test(m) && /drivers/i.test(m)) return 'Faltan requisitos: sube la licencia, los papeles del vehículo y la foto del casco.';
  return m || 'Algo salió mal. Intenta de nuevo.';
}
const uid = () => S.session && S.session.user.id;
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
const phoneDigits = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '58' + d.slice(1); return d; };
const todayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const timeAgo = iso => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : new Date(iso).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }); };
function distKm(a, b) {
  const r = x => x * Math.PI / 180, dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.25;
}
// Zona de moto: fuera de estos círculos (Machiques, La Pastora, San José, Las Piedras, Los Chichíes) solo hay carro
const ZONES_DEF = [{ name: 'Machiques', lat: 10.0632, lng: -72.5512, km: 4 }, { name: 'La Pastora', lat: 10.0537, lng: -72.5069, km: 2 }];
const zones = () => { const z = S.settings && S.settings.moto_zones; return Array.isArray(z) ? z : ZONES_DEF; };
const inMotoZone = ll => !ll || !zones().length || zones().some(z => distKm(ll, [z.lat, z.lng]) / 1.25 <= z.km);
const motoOk = () => true; // sin límite de zona para motos (21/12/2026)
const NOMOTO = 'Fuera de las zonas de moto (Machiques, La Pastora, San José, Las Piedras, Los Chichíes y Calle Larga) solo hay servicio en carro.';
// Tarifa nocturna (hora de Venezuela), configurable en Admin → Tarifas
const hm = x => { const [h, m] = String(x || '0:0').split(':'); return +h * 60 + +m; };
const h12 = x => { const m = hm(x), h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
function nightPct(s = S.settings || {}) {
  const pct = Number(s.night_pct || 0); if (!pct || !s.night_from || !s.night_to) return 0;
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':');
  const n = +h * 60 + +m, a = hm(s.night_from), b = hm(s.night_to);
  return (a <= b ? n >= a && n < b : n >= a || n < b) ? pct : 0;
}
const nightTxt = (s = S.settings || {}) => { return `de ${h12(s.night_from)} a ${h12(s.night_to)}`; };
// Personas en el carro: la tarifa incluye 1; cada persona adicional de 5 años o más paga extra (niños menores de 5 no pagan)
const paxOn = () => false; // Quitado: ya no se cobra persona adicional ni se pregunta por niños
const paxRate = () => { const f = S.settings && S.settings.extra_pax_fee; return f != null ? +f : 1.5; };
const paxFee = (v = S.veh) => paxOn(v) ? (S.adults - 1) * paxRate() : 0;
const paxTxt = t => t && t.vehicle_type === 'carro' && (t.pax_adults > 1 || t.pax_kids > 0) ? `👥 ${t.pax_adults} ${t.pax_adults === 1 ? 'persona' : 'personas'}${t.pax_kids ? ` + ${t.pax_kids} ${t.pax_kids === 1 ? 'niño' : 'niños'} menor${t.pax_kids === 1 ? '' : 'es'} de 5` : ''}` : '';
function paxHTML() {
  if (!paxOn()) return '';
  const step = (k, n, lbl, sub, min, max) => `<div class="pax-r"><div><b>${lbl}</b><small>${sub}</small></div><div class="pax-s"><button type="button" class="btn3" data-a="pax" data-v="${k}-" aria-label="Quitar ${lbl}" ${n <= min ? 'disabled' : ''}>−</button><output aria-live="polite">${n}</output><button type="button" class="btn3" data-a="pax" data-v="${k}+" aria-label="Agregar ${lbl}" ${n >= max ? 'disabled' : ''}>+</button></div></div>`;
  return `<div class="card soft pax"><p style="font-weight:700">👥 ¿Cuántos van en el carro?</p>
    ${step('a', S.adults, 'Personas', 'Contándote a ti · de 5 años o más', 1, 4)}
    ${step('k', S.kids, 'Niños menores de 5', 'No pagan', 0, 3)}
    <p class="small mut">${S.adults > 1 ? `Persona adicional: ${fx(paxRate())} c/u · <b>+${fx(paxFee())}</b> al precio.` : `El precio incluye 1 persona. Cada persona adicional paga ${fx(paxRate())}.`}</p></div>`;
}
function estPrice(v, km, svc = S.svc, fares = S.fares, st = S.settings || {}) {
  const f = fares.find(x => x.vehicle_type === v);
  // envío en moto: tarifa propia por km (también con recargo nocturno)
  if (v === 'moto' && svc === 'envio' && st.envio_moto_per_km != null) return Math.max(+st.envio_moto_min || 0, +st.envio_moto_base + +st.envio_moto_per_km * km) * (1 + nightPct(st) / 100);
  if (!f) return null;
  const far = f.far_km != null && f.far_per_km != null && km > +f.far_km;
  return Math.max(+f.minimum, far ? +f.base + +f.per_km * +f.far_km + +f.far_per_km * (km - +f.far_km) : +f.base + +f.per_km * km) * (1 + nightPct(st) / 100);
}
const rate = () => Number(S.settings && S.settings.bs_rate || 0);

/* ================= Estado ================= */
// QR del conductor: ?c=<id> elige a ese conductor (se guarda para después del inicio de sesión)
try { const m = new URLSearchParams(location.search).get('amigo'); if (/^[0-9a-f]{10}$/i.test(m || '')) localStorage.setItem('mg_amigo', m.toLowerCase()); } catch (e) { /* sin almacenamiento */ } // enlace de amigo
try { const c = new URLSearchParams(location.search).get('c'); if (/^[0-9a-f-]{36}$/i.test(c || '')) localStorage.setItem('mg_pickdrv', c); } catch (e) { /* sin almacenamiento */ }
const S = {
  session: null, recovery: false, authMode: 'login', busy: false,
  profile: null, driver: null, fares: [], settings: null, view: 'h',
  // pasajero
  origin: null, dest: null, pick: 'dest', oref: '', dref: '', onote: '', dnote: '', veh: 'moto', pay: 'efectivo_usd',
  adults: 1, kids: 0, svc: 'viaje', pkgKind: 'comida', pkgDesc: '', rcpName: '', rcpPhone: '', purchase: '', notes: '',
  accOpen: false, avBusy: false, regVeh: 'moto', pushOn: false, places: [], oauto: false, dauto: false,
  aPlaces: [], aPin: null, honks: [], aHonks: [], honkLeft: null, honkTrip: null, honkWait: false,
  code: '', codeInput: '', cupMsg: '', quote: null, locErr: '',
  trip: null, tDriver: null, tDriverP: null, done: null, cst: null, cAsk: '', cWhy: '', stars: 0, history: [], sos: false,
  // conductor
  dTrip: null, dPass: null, open: [], me: null, earn: { n: 0, total: 0, com: 0 },
  // admin
  bal: null, pays: [],
  aTab: 'home', live: null, aDrivers: [], aCoupons: [], aTrips: [], aStats: null, aBal: [], aPays: [], addPay: null, editPay: null, confirm: null
};
const ch = {};      // canales de tiempo real
const timers = {};
function unsub(key) { if (ch[key]) { sb.removeChannel(ch[key]); delete ch[key]; } clearInterval(timers[key]); delete timers[key]; }

/* ================= Mapa ================= */
let map = null;
const mk = {};
let lastFit = '';
function initMap() {
  if (map) return;
  map = L.map('map', { zoomControl: true, attributionControl: true, maxZoom: 20 }).setView(C.center, C.zoom);
  setBase(mapStyle);
  new (L.Control.extend({ options: { position: 'bottomright' }, onAdd() {
    const d = L.DomUtil.create('div', 'mapsw'); L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
    d.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.st === 'ref') { showRefs = !showRefs; localStorage.setItem(LS_MAP + '-ref', showRefs ? '1' : '0'); drawRefs(true); }
      else setBase(mapStyle === 'sat' ? 'calles' : 'sat');
      updSw(); });
    return d; } }))().addTo(map);
  updSw();
  { const g = document.createElement('button'); g.type = 'button'; g.id = 'mapbig'; g.className = 'mapbig'; g.addEventListener('click', () => mapBig(!mapwrap.classList.contains('amp'))); mapwrap.appendChild(g); mapBig(false); }
  map.on('click', onMapClick);
  let ovT = 0;
  map.on('moveend zoomend', () => { clearTimeout(ovT); ovT = setTimeout(() => { drawStreets(); drawRefs(); }, 120); });
}
/* Vista "Calles": mapa vectorial con colores tipo Google (OpenFreeMap, gratis y sin clave).
   Se carga aparte la primera vez; mientras tanto, o si el teléfono no tiene WebGL, se ve OpenStreetMap.
   Vista "Satélite" (Esri) con los nombres de las calles encima. */
const OSM = () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 20, className: 'tl-calles', crossOrigin: true, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
const WEBGL = (() => { try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')) || !!c.getContext('webgl'); } catch (e) { return false; } })();
const vecReady = () => WEBGL && !!window.maplibregl && !!L.maplibreGL;
let mlP = null;
function loadVec() {
  if (!WEBGL) return Promise.reject(new Error('sin webgl'));
  if (vecReady()) return Promise.resolve();
  if (mlP) return mlP;
  const add = (tag, at) => new Promise((ok, ko) => { const e = document.createElement(tag); Object.assign(e, at); e.onload = ok; e.onerror = ko; document.head.appendChild(e); });
  add('link', { rel: 'stylesheet', href: 'vendor/maplibre-gl.css' }).catch(() => {});
  mlP = add('script', { src: 'vendor/maplibre-gl.js' }).then(() => add('script', { src: 'vendor/leaflet-maplibre-gl.js' }));
  mlP.catch(() => { mlP = null; });
  return mlP;
}
const streetLayer = () => vecReady()
  ? L.maplibreGL({ style: new URL('vendor/mapstyle.json', location.href).href, attributionControl: false, attribution: '&copy; <a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' })
  : OSM();
const BASES = {
  calles: streetLayer,
  sat: () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 20, crossOrigin: true, attribution: '&copy; Esri, Maxar · &copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>' })
};
let baseLayer = null, mapStyle = 'calles', showRefs = localStorage.getItem(LS_MAP + '-ref') !== '0';
function setBase(st) {
  mapStyle = st;
  if (baseLayer) map.removeLayer(baseLayer);
  baseLayer = BASES[st]().addTo(map); if (baseLayer.bringToBack) baseLayer.bringToBack();
  baseLayer.isVec = st === 'calles' && vecReady();
  map.getContainer().classList.toggle('sat', st === 'sat');
  drawStreets(true);
  if (st === 'calles' && !baseLayer.isVec && WEBGL) loadVec().then(() => { if (mapStyle === 'calles' && map && !(baseLayer && baseLayer.isVec)) setBase('calles'); }, () => {});
}
function updSw() {
  const d = map && map.getContainer().querySelector('.mapsw'); if (!d) return;
  // Se actualizan los botones sin reemplazarlos: si el botón tocado desaparece, Leaflet pensaría que se tocó el mapa
  if (!d.firstChild) d.innerHTML = '<button type="button" data-st="base"></button><button type="button" data-st="ref" aria-label="Mostrar puntos de referencia">📍<span>Referencias</span></button>';
  const bb = d.querySelector('[data-st=base]');
  bb.innerHTML = mapStyle === 'sat' ? '🗺️<span>Calles</span>' : '🛰️<span>Satélite</span>';
  bb.setAttribute('aria-label', 'Cambiar a vista ' + (mapStyle === 'sat' ? 'de calles' : 'satélite'));
  d.querySelector('[data-st=ref]').setAttribute('aria-pressed', showRefs);
}
let stLines = null, stLabels = null, stRend = null, stKey = '';
function drawStreets(force) {
  if (!map) return;
  const z = map.getZoom(), sat = mapStyle === 'sat';
  if (sat && z >= 14) {
    if (!stLines) { stRend = stRend || L.canvas({ padding: 0.3 }); stLines = L.layerGroup(CALLES.map(([, r, pts]) => L.polyline(pts, { renderer: stRend, color: '#fff', weight: r === 0 ? 4 : r === 1 ? 3 : 2.2, opacity: 0.6, interactive: false }))); }
    if (!map.hasLayer(stLines)) stLines.addTo(map);
  } else if (stLines && map.hasLayer(stLines)) map.removeLayer(stLines);
  const b = map.getBounds(), key = mapStyle + z + b.toBBoxString();
  if (!force && key === stKey) return; stKey = key;
  if (stLabels) { map.removeLayer(stLabels); stLabels = null; }
  if (!sat || z < 16) return; // en la vista Calles los nombres ya vienen en el mapa
  // Un nombre por calle en el tramo más largo que se ve en pantalla, sin encimarse
  const sz = map.getSize(), placed = [], marks = [], best = new Map();
  for (const [n, , pts] of CALLES) {
    for (let i = 1; i < pts.length; i++) {
      let a = map.latLngToContainerPoint(pts[i - 1]), c = map.latLngToContainerPoint(pts[i]);
      const cl = clipSeg(a.x, a.y, c.x, c.y, 30, 30, sz.x - 90, sz.y - 40); if (!cl) continue;
      const len = Math.hypot(cl[2] - cl[0], cl[3] - cl[1]), cur = best.get(n);
      if (len > n.length * 7.2 + 16 && (!cur || len > cur.len)) best.set(n, { len, s: cl });
    }
  }
  for (const [n, v] of [...best.entries()].sort((x, y) => y[1].len - x[1].len)) {
    const [x0, y0, x1, y1] = v.s, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    if (placed.some(p => Math.hypot(p[0] - mx, p[1] - my) < 70)) continue;
    placed.push([mx, my]);
    let ang = Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    marks.push(L.marker(map.containerPointToLatLng([mx, my]), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'stl-w', iconSize: [0, 0], html: `<div class="stl" style="transform:translate(-50%,-50%) rotate(${ang.toFixed(1)}deg)">${esc(n)}</div>` }) }));
    if (marks.length >= 40) break;
  }
  stLabels = L.layerGroup(marks).addTo(map);
}
function clipSeg(x0, y0, x1, y1, xa, ya, xb, yb) {
  let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0 - xa], [dx, xb - x0], [-dy, y0 - ya], [dy, yb - y0]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}
/* Puntos de referencia y esquinas: se tocan para usarlos como recogida o destino */
let refLayer = null, refKey = '';
/* Negocios de la Vitrina en el mapa (logo y nombre): tocar abre la tienda o lleva hasta ahí */
let bizList = null, bizLayer = null, bizKey = '';
const BIZ_EMO = { comida: ['🍔', 'Comida'], ropa: ['👕', 'Ropa'], calzado: ['👟', 'Calzado'], farmacia: ['💊', 'Farmacia'], supermercado: ['🛒', 'Mercado'],
  tecnologia: ['📱', 'Tecnología'], belleza: ['💅', 'Belleza'], hogar: ['🏠', 'Hogar'], motos: ['🏍️', 'Motos'], servicios: ['🛠️', 'Servicios'],
  otros: ['🛍️', 'Tienda'], centro_comercial: ['🏬', 'Centro comercial'] };
const bizCat = x => BIZ_EMO[x.category] || BIZ_EMO.otros;
async function loadBiz() {
  if (bizList) return; bizList = [];
  const { data } = await sb.from('businesses').select('id, name, lat, lng, category, logo_url').eq('status', 'activo').not('lat', 'is', null).limit(500);
  bizList = (data || []).filter(b => b.lat != null && b.lng != null); drawBiz(true);
}
/* Conductor: tiendas activas (con productos) de su zona, en el mapa y en una lista con la distancia */
const dShops = { list: null, at: 0, open: false, all: false, busy: false, err: false };
const drvIdle = () => S.view === 'd' && !S.dTrip && !!S.driver && S.driver.status === 'aprobado';
async function loadDShops() {
  if (dShops.busy || (dShops.list && Date.now() - dShops.at < 300000)) return;
  dShops.busy = true; dShops.at = Date.now();
  const { data, error } = await sb.from('businesses').select('id, name, lat, lng, category, address, hours, closed_now, is_mall, items_n, logo_url').eq('status', 'activo').eq('is_mall', false).gt('items_n', 0).order('name').limit(500);
  dShops.busy = false; dShops.err = !!error;
  if (!error) { dShops.list = data || []; drawBiz(true); }
  paintDShops();
}
// Navegar en la carrera: primero a buscar al pasajero (o el pedido) y, cuando ya va con él, al destino
function tripNav(t) {
  const env = isEnv(t), go = t.status === 'en_viaje', n = first((S.dPass || {}).full_name) || 'el pasajero', pin = pinAt(t), [oa, og] = oAt(t);
  return go ? { lat: t.dest_lat, lng: t.dest_lng, trip: t.id, k: env ? 'entrega' : 'destino', ico: env ? '📦' : '🏁', name: t.dest_label || (env ? 'Punto de entrega' : 'Destino'), intro: env ? 'Vamos a entregar el pedido' : 'Vamos al destino', fin: env ? 'Llegaste al punto de entrega' : 'Llegaste al destino', a: env ? 'al punto de entrega' : 'al destino' }
    : { lat: oa, lng: og, trip: t.id, k: env ? 'recoger' : 'pasajero', ico: env ? '📦' : '🙋', img: env ? '' : (S.dPass || {}).avatar_url, name: pin ? `Donde está ${n}` : t.origin_label || (env ? 'Punto de recogida' : n), intro: env ? 'Vamos a recoger el pedido' : `Vamos a buscar a ${n}`, fin: env ? 'Llegaste a recoger el pedido' : `Llegaste donde ${n}`, a: env ? 'a recoger el pedido' : `donde ${n}` };
}
const navOk = () => { if (!NAV.trip()) return drvIdle(); const t = S.dTrip; return S.view === 'd' && !!t && t.id === NAV.trip() && t.status !== 'llego' && NAV.at(tripNav(t)); };
const paintDShops = () => { const e = $('#dshops'); if (e) e.innerHTML = dShopsIn(); };
function dShopsIn() {
  const me = S.me, z = myZone(), full = dShops.list || [];
  const L = full.filter(b => b.lat == null ? z === 'mq' : zoneOf(b.lat, b.lng) === z)
    .map(b => ({ b, km: me && b.lat != null ? distKm(me, [b.lat, b.lng]) : null, op: V ? V.isOpen(b) : null }))
    .sort((x, y) => ((y.b.lat != null) - (x.b.lat != null)) || (me ? (x.km || 0) - (y.km || 0) : (y.op === true) - (x.op === true)) || x.b.name.localeCompare(y.b.name));
  const n = L.filter(x => x.op === true).length, vis = dShops.all ? L : L.slice(0, 6);
  return `<button type="button" class="dsh-h" data-a="dshops" aria-expanded="${dShops.open}"><span class="dsh-i" aria-hidden="true">🏪</span><span class="dsh-t"><b>Tiendas de tu zona</b><small>${!dShops.list ? (dShops.err ? 'No se pudieron cargar. Toca para reintentar' : 'Cargando…') : L.length ? `${L.length} tienda${L.length === 1 ? '' : 's'}${n ? ` · ${n} abierta${n === 1 ? '' : 's'} ahora` : ''}` : 'Todavía no hay tiendas en tu zona'}</small></span><span class="dsh-c" aria-hidden="true">${dShops.open ? '▴' : '▾'}</span></button>
    ${dShops.open && L.length ? `<p class="mut small">Conócelas y recoge más rápido los pedidos. También salen en el mapa con su logo: acércalo para ver los nombres.</p>
      <div class="dsh-l">${vis.map(({ b, km, op }) => `<div class="dsh-it"><span class="dsh-e" aria-hidden="true">${bizCat(b)[0]}</span><div><b>${esc(b.name)}</b>
        <small>${km != null ? kmf(km) + ' de ti · ' : ''}${op === true ? '<i class="ok">Abierta</i>' : op === false ? '<i class="bad">Cerrada</i>' : esc(bizCat(b)[1])}</small>${b.address ? `<small>${esc(b.address)}</small>` : ''}
        <div class="row wrap2">${b.lat != null ? `<button type="button" class="linkbtn" data-a="dshmap" data-v="${b.id}">📍 Mapa</button>${NAV ? NAV.chip('Cómo llegar', `data-a="dshnav" data-v="${b.id}"`) : ''}` : '<small>Aún no marcó su punto en el mapa</small>'}<button type="button" class="linkbtn" data-a="dshgo" data-v="${b.id}">Ver tienda</button></div></div></div>`).join('')}</div>
      ${L.length > 6 ? `<button type="button" class="btn3" data-a="dshall">${dShops.all ? 'Ver menos' : `Ver las ${L.length} tiendas`}</button>` : ''}` : ''}`;
}
function dShopsCard() { setTimeout(loadDShops, 0); return `<div class="card dsh" id="dshops">${dShopsIn()}</div>`; }
function drawBiz(force) {
  if (!map) return;
  const drv = drvIdle(), on = drv ? 'wo'.includes(CD.mode() || '-') : S.view === 'p' && !S.trip && !S.done, z = map.getZoom();
  if (on && !drv && !bizList) { loadBiz(); return; }
  if (drv && on && vjShops) loadDShops(); // el conductor ve las tiendas de una vez (se piden cada 5 minutos como mucho)
  const src = (drv ? (dShops.list || []).filter(x => x.lat != null) : bizList) || [];
  const key = on + '|' + drv + '|' + !!(NAV && NAV.on()) + '|' + z + '|' + map.getBounds().toBBoxString() + '|' + src.length + '|' + vjOn() + vjShops + !!S.dest + S.vj + (S.vjb && S.vjb.id);
  if (!force && key === bizKey) return; bizKey = key;
  if (bizLayer) { map.removeLayer(bizLayer); bizLayer = null; }
  if (drv || vjOn()) { // logos de las tiendas, sin encimarse
    const nv = drv && !!NAV && NAV.on(); if (!(drv ? on : vjForm()) || !vjShops || z < 12.5) return;
    const sm = drv ? nv : !!S.dest, lb = drv && z >= 15, R0 = lb ? 62 : sm ? 34 : 42, y0 = drv && !nv ? hudY() : 6, pt = l => map.latLngToContainerPoint(l), used = (drv ? [S.me] : [S.origin, S.dest]).filter(Boolean).map(l => { const p = pt(l); return [p.x, p.y - 28, 24 + R0 / 2]; }), out = [];
    for (const x of [...src].sort((a, b) => !!b.logo_url - !!a.logo_url)) { if (nv && NAV.at(x)) continue; const p = pt([x.lat, x.lng]); if (p.x < 6 || p.y < y0 || p.x > map.getSize().x - 6 || p.y > map.getSize().y || used.some(u => Math.hypot(u[0] - p.x, u[1] - p.y) < u[2])) continue; used.push([p.x, p.y, R0]); out.push(x); if (out.length > 40) break; }
    bizLayer = L.layerGroup(out.map(x => { const m = L.marker([x.lat, x.lng], { keyboard: false, title: x.name, zIndexOffset: -100, icon: L.divIcon({ className: '', iconSize: [44, 44], iconAnchor: [22, 22], html: `<div class="vj-bz${sm ? ' s' : ''}${!drv && S.vj === 't' && S.vjb && S.vjb.id === x.id ? ' sel' : ''}">${vjLogo(x)}${lb ? `<b>${esc(x.name)}</b>` : ''}</div>` }) });
      m.on('click', () => { if (drv) { bizPopup(x); return; } S.vjb = x; S.vj = 't'; S.confirm = null; renderPanel(); }); return m; })).addTo(map);
    return;
  }
  if (!on || z < 16) return; // al pasajero no le tapan el mapa hasta que acerca
  const b = map.getBounds().pad(0.05), out = src.filter(x => b.contains([x.lat, x.lng]) && !(NAV && NAV.at(x))).slice(0, 60);
  bizLayer = L.layerGroup(out.map(x => {
    const m = L.marker([x.lat, x.lng], { keyboard: false, zIndexOffset: -100, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<div class="bmk${z >= 16 ? ' lbl' : ''}"><span>${bizCat(x)[0]}</span><b>${esc(x.name)}</b></div>` }) });
    m.on('click', () => bizPopup(x)); return m;
  })).addTo(map);
}
const hudY = () => { const h = $('#panel .cd-top'); return h && map ? Math.max(6, h.getBoundingClientRect().bottom - map.getContainer().getBoundingClientRect().top + 14) : 6; }; // lo que tapa la barra de arriba del conductor
function bizPopup(x) {
  const pop = L.popup({ closeButton: true, autoPan: true, offset: [0, S.view === 'd' ? -14 : -10], autoPanPaddingTopLeft: S.view === 'd' ? [14, hudY()] : [52, 62], autoPanPaddingBottomRight: [70, 12] }).setLatLng([x.lat, x.lng]).setContent(`<div class="refpop"><b>${esc(x.name)}</b><small>${bizCat(x)[0]} ${esc(bizCat(x)[1])} · en la Vitrina</small>
    ${S.view === 'd' && NAV ? NAV.hero('Cómo llegar', 'data-r="g"', 'mini') : ''}<div class="row"><button type="button" class="btn3" data-r="v">🛍️ Ver tienda</button>${S.view === 'd' ? '' : '<button type="button" class="btn" data-r="d">Ir aquí</button>'}</div></div>`).openOn(map);
  const el = pop.getElement(); if (!el) return;
  el.addEventListener('click', e => {
    const r = e.target.closest('[data-r]'); if (!r) return;
    map.closePopup();
    if (r.dataset.r === 'v') { if (V && V.route('n' + x.id)) goView('v'); return; }
    if (r.dataset.r === 'g') { if (NAV) { NAV.start(x); render(); } return; }
    S.dest = [x.lat, x.lng]; S.dref = x.name; S.dauto = false; S.pick = 'none'; renderPanel(); requote();
  });
}
function drawRefs(force) {
  if (!map) return;
  drawBiz(force);
  const on = showRefs && S.view === 'p' && !S.trip && !S.done, z = map.getZoom();
  const key = on + '|' + z + '|' + map.getBounds().toBBoxString() + '|' + (S.places || []).length + '|' + myPts().length;
  if (!force && key === refKey) return; refKey = key;
  if (refLayer) { map.removeLayer(refLayer); refLayer = null; }
  map.getContainer().classList.toggle('zl', z >= 17);
  if (!on || z < 16) return;
  const b = map.getBounds().pad(0.05), out = [];
  const mine = myPts().map(p => ({ n: p.n, k: '⭐ Mi punto', ll: p.ll, mypt: true }));
  const pool = mine.concat(allPlaces().filter(p => !p.mypt && !p.esq && p.k !== 'Calle'), z >= 18 ? ESQ : []);
  for (const p of pool) { if (b.contains(p.ll)) out.push(p); if (out.length >= 70) break; }
  refLayer = L.layerGroup(out.map(p => {
    const m = L.marker(p.ll, { keyboard: false, zIndexOffset: -200, icon: L.divIcon({ className: '', iconSize: [14, 14], iconAnchor: [7, 7], html: `<div class="lmk${p.esq ? ' esq' : ''}${p.mypt ? ' mine' : ''}"><i></i><span>${esc(p.esq ? p.n.replace(' con ', ' / ') : p.n)}</span></div>` }) });
    m.on('click', () => refPopup(p, m)); return m;
  })).addTo(map);
}
function refPopup(p, m) {
  const env = S.svc === 'envio';
  const html = `<div class="refpop"><b>${esc(p.esq ? 'Esquina ' + p.n : p.n)}</b><small>${esc(p.k || '')}</small>
    <div class="row"><button type="button" class="btn3" data-r="o">${env ? 'Recoger aquí' : 'Recógeme aquí'}</button><button type="button" class="btn" data-r="d">${env ? 'Entregar aquí' : 'Ir aquí'}</button></div>
    ${p.mypt ? '<button type="button" class="linkbtn" data-r="del">Borrar este punto</button>' : ''}</div>`;
  const pop = L.popup({ closeButton: true, autoPan: true, offset: [0, -4] }).setLatLng(p.ll).setContent(html).openOn(map);
  const el = pop.getElement(); if (!el) return;
  el.addEventListener('click', e => {
    const r = e.target.closest('[data-r]'); if (!r) return;
    map.closePopup();
    if (r.dataset.r === 'del') { localStorage.setItem(LS_PTS, JSON.stringify(myPts().filter(x => !(x.n === p.n && distKm(x.ll, p.ll) < 0.005)))); drawRefs(true); toast('Punto borrado.'); return; }
    const name = p.esq ? 'Esquina de ' + p.n : p.n;
    if (r.dataset.r === 'o') { S.origin = p.ll; S.oref = name; S.oauto = false; S.pick = S.dest ? 'none' : 'dest'; }
    else { S.dest = p.ll; S.dref = name; S.dauto = false; S.pick = 'none'; }
    addRecent({ n: name, k: p.k, ll: p.ll }); sfx('ok'); render(); requote();
  });
}
/* Pin que se puede arrastrar para ubicar la casa exacta */
function dragPin(w, on) {
  const m = mk[w]; if (!m || !m.dragging) return;
  if (!on) { m.dragging.disable(); return; }
  m.dragging.enable();
  if (m._go) return; m._go = 1;
  m.on('dragstart', () => { mapHand = Date.now(); hideSug(); map.closePopup(); });
  m.on('dragend', () => {
    if (S.view !== 'p' || S.trip || S.done) return;
    const p = m.getLatLng(), ll = [p.lat, p.lng];
    if (w === 'o') S.origin = ll; else S.dest = ll;
    S[w === 'o' ? 'oref' : 'dref'] = ''; S[w + 'auto'] = true;
    localStorage.setItem(LS_MAP + '-drag', '1');
    try { navigator.vibrate && navigator.vibrate(15); } catch (e) { /* sin vibración */ } render(); requote(); autoLabel(w);
  });
}
const PIN2 = c => `<svg class="pin2" width="36" height="46" viewBox="0 0 36 46" aria-hidden="true"><path d="M18 44S33 29 33 17.5A15 15 0 0 0 3 17.5C3 29 18 44 18 44z" style="fill:${c}" stroke="#fff" stroke-width="3"/><circle cx="18" cy="17.5" r="6" fill="#fff"/></svg>`;
const pinIcon = cls => cls === 'o' || cls === 'd' ? L.divIcon({ className: '', html: PIN2(cls === 'o' ? 'var(--pri)' : 'var(--acc)'), iconSize: [36, 46], iconAnchor: [18, 44] })
  : L.divIcon({ className: '', html: `<div class="pin ${cls}"></div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
function setMarker(key, ll, cls, title) {
  if (!ll) { if (mk[key]) { map.removeLayer(mk[key]); delete mk[key]; } return; }
  if (mk[key] && mk[key]._h) { map.removeLayer(mk[key]); delete mk[key]; }
  if (mk[key]) mk[key].setLatLng(ll);
  else mk[key] = L.marker(ll, { icon: pinIcon(cls), title: title || '', keyboard: false }).addTo(map);
}
// Marcador con la foto (o iniciales) y el nombre; al conductor se le pone 🏍️ o 🚗 arriba
const VEMO = { moto: '🏍️', carro: '🚗' };
function userMk(key, ll, p, veh, title) {
  if (!ll) { setMarker(key, null); return; }
  const nm = (p && p.full_name) || title || '';
  const html = `<div class="upin${veh ? ' drv' : ''}">${veh && VEMO[veh] ? `<span class="uemo" aria-hidden="true">${VEMO[veh]}</span>` : ''}<span class="uav">${avatarIn(p && p.full_name ? p : { full_name: nm })}</span><b>${esc(first(nm) || title || '')}</b></div>`;
  const icon = L.divIcon({ className: '', html, iconSize: [44, 44], iconAnchor: [22, 22] });
  const m = mk[key];
  if (m && m._h === html) { m.setLatLng(ll); return; }
  if (m) { m.setIcon(icon); m.setLatLng(ll); m.options.title = title || ''; }
  else mk[key] = L.marker(ll, { icon, title: title || '', keyboard: false, zIndexOffset: veh ? 600 : 400 }).addTo(map);
  mk[key]._h = html;
}
function clearMarkers(keep) {
  for (const k of Object.keys(mk)) if (!keep || !keep.includes(k)) { map.removeLayer(mk[k]); delete mk[k]; }
  if (!keep || !keep.includes('route')) clearRoute();
  if (liveLines && (!keep || !keep.includes('live'))) { map.removeLayer(liveLines); liveLines = null; }
}
let liveLines = null;
/* Ruta por las calles (OSRM) con línea recta de respaldo; se actualiza mientras el conductor se mueve */
const RT = { layer: null, gen: 0, key: '', from: null, at: 0, busy: false, info: '' };
const RCOL = { pick: '#D97706', go: '#065F46', prev: '#065F46' };
function clearRoute() {
  RT.gen++; RT.key = ''; RT.from = null; RT.at = 0; RT.info = ''; RT.km = null; RT.sec = null;
  if (RT.layer && map) map.removeLayer(RT.layer);
  RT.layer = null; rInfo('');
}
function rInfo(txt) {
  let el = $('#rinfo');
  if (!el && txt) { el = document.createElement('div'); el.id = 'rinfo'; el.className = 'rinfo'; mapwrap.appendChild(el); }
  if (el) { el.hidden = !txt; el.textContent = txt; }
}
function drawRoute(pts, kind, straight) {
  if (RT.layer) map.removeLayer(RT.layer);
  const c = RCOL[kind] || RCOL.go, dash = straight ? '2 10' : null;
  RT.layer = L.layerGroup([
    L.polyline(pts, { color: '#fff', weight: 11, opacity: .9, lineCap: 'round', lineJoin: 'round', interactive: false }),
    L.polyline(pts, { color: c, weight: 6, opacity: 1, dashArray: dash, lineCap: 'round', lineJoin: 'round', interactive: false })
  ]).addTo(map);
}
const minTxt = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
function routeLabel(kind, km, sec) {
  const k = kmf(km), m = sec == null ? '' : ' · ~' + minTxt(sec);
  return kind === 'pick' ? (S.view === 'd' ? '🛵 Al pasajero: ' : '🛵 Tu conductor viene: ') + k + m
    : kind === 'go' ? '🏁 Al destino: ' + k + m : (innerWidth < 360 ? '🛣️ ' : '🛣️ Recorrido: ') + k + m;
}
function setRoute(from, to, kind) {
  if (!map || !from || !to) { clearRoute(); return; }
  const key = kind + to.join(','), same = key === RT.key;
  const moved = RT.from ? distKm(RT.from, from) / 1.25 * 1000 : 1e9;
  if (same && (RT.busy || (moved < 80 && Date.now() - RT.at < 30000))) return;
  if (!same) { RT.key = key; RT.km = null; RT.sec = null; drawRoute([from, to], kind, true); rInfo(routeLabel(kind, distKm(from, to), null)); }
  RT.busy = true; RT.from = from; RT.at = Date.now();
  const gen = RT.gen, ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
  const u = `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`;
  fetch(u, { signal: ctl.signal }).then(r => r.json()).then(j => {
    const r = j && j.code === 'Ok' && j.routes && j.routes[0];
    if (!r || gen !== RT.gen || key !== RT.key) return;
    const pts = r.geometry.coordinates.map(([x, y]) => [y, x]);
    drawRoute([from, ...pts, to], kind, false);
    RT.km = r.distance / 1000; RT.sec = r.duration * 1.15; RT.kind = kind; paintStats();
    rInfo(routeLabel(kind, r.distance / 1000, r.duration * 1.15));
  }).catch(() => {
    if (gen === RT.gen && key === RT.key) { drawRoute([from, to], kind, true); rInfo(routeLabel(kind, distKm(from, to), null)); }
  }).finally(() => { clearTimeout(tm); if (gen === RT.gen) RT.busy = false; });
}
let mapHand = 0; // última vez que movieron el mapa con el dedo
function fitOnce(key, pts) {
  const p = pts.filter(Boolean);
  if (!p.length || key === lastFit) return;
  lastFit = key;
  if (document.body.classList.contains('vj')) { if (vecReady()) map.options.zoomSnap = .5; map.fitBounds(L.latLngBounds(p), vjPad()); map.options.zoomSnap = 1; return; }
  if (p.length === 1) map.setView(p[0], Math.max(map.getZoom(), 15));
  else map.fitBounds(p, mapwrap.classList.contains('frm') ? { paddingTopLeft: [50, 112], paddingBottomRight: [64, 84], maxZoom: 17 } : { padding: [50, 50], maxZoom: 16 });
}
function showMap(on) {
  mapwrap.hidden = !on;
  if (on) { initMap(); setTimeout(() => map.invalidateSize(), 60); }
}
// Mapa ampliado: para marcar el punto con comodidad
function mapBig(on) {
  mapwrap.classList.toggle('amp', on);
  const g = $('#mapbig'); if (g) { g.innerHTML = on ? '✓ Listo' : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>Ampliar'; g.setAttribute('aria-pressed', on); }
  if (on) window.scrollTo({ top: 0, behavior: 'smooth' });
  if (map) setTimeout(() => { map.invalidateSize(); lastFit = ''; if (S.view === 'p' && (S.origin || S.dest)) drawP(); }, 280);
}
function setHint(t) { hint.hidden = !t; hint.textContent = t || ''; }
/* Zonas (igual que public.zone_of): 'sj' = San José · Las Piedras · Calle Larga · Los Chichíes; lo demás, Machiques */
const ZPTS = [[10.0137, -72.3950], [10.0493, -72.4226], [9.9412, -72.4212], [10.0404, -72.4481]];
const ZNAME = { mq: 'Machiques', sj: 'San José' };
function zoneOf(lat, lng) {
  if (lat == null || lng == null) return null;
  const d2 = (a, b) => (lat - a) ** 2 + ((lng - b) * 0.985) ** 2, sj = Math.min(...ZPTS.map(([a, b]) => d2(a, b)));
  return sj < d2(10.0596, -72.5463) && sj <= 0.0081 ? 'sj' : 'mq';
}
const myZone = () => (lastPt && zoneOf(lastPt.lat, lastPt.lng)) || (S.driver && S.driver.zone) || 'mq';
function saveHomeZone(lat, lng) {
  const k = 'mg-hz-' + uid(); if (!uid() || lsGet(k, 0)) return;
  sb.rpc('set_home_zone', { p_lat: lat, p_lng: lng }).then(r => { if (!r.error && r.data) try { localStorage.setItem(k, '1'); } catch (e) { } });
}
function locate() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Tu teléfono no permite usar el GPS aquí.'));
    navigator.geolocation.getCurrentPosition(
      p => { saveHomeZone(p.coords.latitude, p.coords.longitude); res([p.coords.latitude, p.coords.longitude]); },
      e => rej(new Error(e.code === 1 ? 'Activa el permiso de ubicación para MachiGo, o toca el mapa donde te recogen.' : 'No pudimos ubicarte. Toca el mapa donde te recogen.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
}

/* ================= Marco navideño del mapa (del 1 de diciembre al 6 de enero) ================= */
{
  const d = new Date(), on = d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6), w = $('#mapwrap');
  if (on && w) {
    const L = Array.from({ length: 18 }, (_, i) => `<i style="left:${3 + i * 5.6}%;--d:${(i % 5) * .35}s" class="c${i % 4}"></i>`).join('');
    const F = Array.from({ length: 14 }, (_, i) => `<b style="left:${(i * 37) % 100}%;--t:${7 + (i * 3) % 6}s;--d:-${(i * 1.7) % 9}s;--s:${4 + (i % 3) * 2}px"></b>`).join('');
    w.classList.add('xm');
    w.insertAdjacentHTML('beforeend', `<div class="xmas" aria-hidden="true"><div class="xm-frame"></div><div class="xm-snow">${F}</div><div class="xm-gar"></div><div class="xm-lights">${L}</div>
      <span class="xm-orn o1"><i></i></span><span class="xm-orn o2"><i></i></span><span class="xm-orn o3"><i></i></span><span class="xm-star">⭐</span></div>`);
  }
}

/* ================= Pantalla de carga ================= */
const bootAt = performance.now();
const ART = (() => { const g = c => { const e = document.querySelector('#splash ' + c); return e ? e.outerHTML : ''; }; return { town: g('.es-tw').replace(/esT/g, 'hsT'), bike: g('.es-bk'), mt: g('.es-mt'), st: g('.es-st'), fest: !!document.querySelector('#splash.fest') }; })();
// La animación se ve completa la primera vez del día; después la app abre más rápido
const splashMs = (() => { try { const d = new Date().toDateString(), k = localStorage.getItem('mg_ent') === d; localStorage.setItem('mg_ent', d); return k ? 1300 : 2700; } catch (e) { return 1300; } })();
function hideSplash() {
  const sp = $('#splash'); if (!sp || sp.dataset.out) return;
  sp.dataset.out = '1';
  // Mientras se ve la entrada, un toque solo la adelanta: nunca pasa a lo que hay detrás
  const go = () => { if (sp.dataset.go) return; sp.dataset.go = '1'; sp.classList.add('out'); setTimeout(() => sp.remove(), 620); };
  sp.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); go(); });
  setTimeout(go, Math.max(0, splashMs - (performance.now() - bootAt)));
}

/* ================= Sesión ================= */
/* ================= Visitas (cuántas personas abren el enlace) ================= */
function visitSource() {
  const q = new URLSearchParams(location.search);
  const raw = q.get('ref') || q.get('utm_source') || q.get('from') || '';
  let src = raw;
  if (!src && document.referrer) { try { const h = new URL(document.referrer).hostname; if (h !== location.hostname) src = h; } catch (e) { /* sin referencia */ } }
  src = String(src).toLowerCase();
  const map = [[/facebook|fb\.|^fb$/, 'Facebook'], [/instagram|^ig$/, 'Instagram'], [/whatsapp|wa\.me|^wa$/, 'WhatsApp'], [/tiktok/, 'TikTok'], [/t\.co$|twitter|x\.com/, 'X'], [/google/, 'Google'], [/youtube|youtu\.be/, 'YouTube'], [/telegram|t\.me/, 'Telegram']];
  if (['ref', 'utm_source', 'from'].some(k => q.has(k))) {
    ['ref', 'utm_source', 'utm_medium', 'utm_campaign', 'from'].forEach(k => q.delete(k));
    try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch (e) { /* sin cambio */ }
  }
  for (const [re, n] of map) if (re.test(src)) return n;
  return src ? src.slice(0, 40) : null;
}
function trackVisit() {
  try {
    if (sessionStorage.getItem('machigo-visita')) return;
    sessionStorage.setItem('machigo-visita', '1');
    let id = localStorage.getItem('machigo-visitante');
    if (!/^[0-9a-f-]{36}$/.test(id || '')) {
      id = crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
      localStorage.setItem('machigo-visitante', id);
    }
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    sb.rpc('log_visit', { p_visitor: id, p_source: standalone ? 'App instalada' : visitSource(), p_standalone: standalone }).then(() => {}, () => {});
  } catch (e) { /* las visitas nunca deben romper la app */ }
}
addEventListener('hashchange', () => { if (/^#clave=/.test(location.hash)) location.reload(); });   // enlace abierto con la app ya abierta
async function boot() {
  const ck = /^#clave=([\w-]{20,200})$/.exec(location.hash);
  if (ck) { S.claveTok = ck[1]; S.recovery = true; history.replaceState(null, '', location.pathname + location.search); }
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  trackVisit();
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { S.recovery = true; S.session = session; render(); return; }
    const changed = (session && session.user.id) !== (S.session && S.session.user.id);
    S.session = session;
    if (changed) setTimeout(() => { if (session) loadAll(); else { resetAll(); render(); } }, 0);
  });
  if (S.session) await loadAll(); else render();
}
function resetAll() {
  if (AM) AM.close();
  Object.keys(ch).forEach(unsub); stopGps();
  Object.assign(S, { profile: null, driver: null, trip: null, dTrip: null, amN: 0, wantMe: false, done: null, origin: null, dest: null, quote: null, history: [], open: [], view: 'h' });
  if (map) clearMarkers();
}
/* ===== Cédula de identidad (solo la ven la persona y el administrador) ===== */
const cedField = req => `<label>Cédula de identidad<span class="row" style="gap:8px"><select name="ced_l" aria-label="Nacionalidad" style="flex:none;width:76px"><option>V</option><option>E</option></select><input name="cedula" inputmode="numeric" ${req ? 'required' : ''} maxlength="11" pattern="[0-9.]{6,11}" placeholder="12345678" autocomplete="off" style="flex:1"></span><span class="mut small" style="font-weight:400">Solo la ve el administrador. No se muestra a conductores ni pasajeros.</span></label>`;
function cedCard() {
  if (!S.cedLoaded) return '';
  if (S.cedula) return `<div class="card soft"><p><b>🪪 Cédula</b> ${esc(S.cedula)} <span class="ok">✓ Perfil verificado</span></p><p class="mut small">Solo la ve el administrador. Si hay un error, escríbele para corregirla.</p></div>`;
  return `<form id="fced" class="card soft list"><p><b>🪪 Verifica tu perfil</b> <span class="req opt">Opcional</span></p><p class="mut small">Agrega tu cédula para terminar de verificar tu perfil.</p>${cedField(true)}<button class="btn2">Guardar cédula</button></form>`;
}
async function loadAll() {
  if (X) X.known();
  const id = uid();
  const [p, d, f, s, pl, ced] = await Promise.all([
    sb.from('profiles').select('id, full_name, role, created_at, avatar_url, cancel_reset_at, staff, home_zone').eq('id', id).maybeSingle(),
    sb.from('drivers').select('*').eq('id', id).maybeSingle(),
    sb.from('fares').select('*'),
    sb.from('app_settings').select('*').eq('id', 1).maybeSingle(),
    sb.from('places').select('id, name, kind, lat, lng').eq('active', true).limit(1000),
    sb.from('identity_docs').select('cedula').eq('user_id', id).maybeSingle()
  ]);
  sb.from('businesses').select('name, lat, lng, is_mall').eq('status', 'activo').not('lat', 'is', null).limit(1000)
    .then(({ data }) => { S.bizPlaces = (data || []).map(b => ({ name: b.name, kind: b.is_mall ? 'Centro comercial' : 'Negocio', lat: b.lat, lng: b.lng })); });
  sb.from('honk_sounds').select('id, name, emoji, url, for_pax').eq('active', true).order('sort').order('created_at')
    .then(({ data }) => { S.honks = data || []; });
  if (p.error) { toastErr(p.error); }
  if (p.data) p.data.phone = (await phonesOf([id]))[id] || null;
  S.profile = p.data; S.driver = d.data; S.fares = f.data || []; S.settings = s.data; S.places = pl.data || [];
  S.cedula = ced.data ? ced.data.cedula : null; S.cedLoaded = !ced.error;
  sb.rpc('my_influencer').then(({ data }) => { S.infl = data || null; if (S.view === 'u' || S.view === 'h') render(); });
  sb.rpc('my_influencer_app').then(({ data }) => { S.inflApp = data || null; if (S.view === 'u' || S.view === 'h') render(); });
  enablePush('silent');
  const pk = localStorage.getItem('mg_pickdrv');
  if (pk) { const r = await sb.rpc('driver_card', { p_driver: pk }); if (r.data && r.data.id !== uid()) { S.pickD = r.data; S.veh = r.data.vehicle_type; S.svc = 'viaje'; } else localStorage.removeItem('mg_pickdrv'); }
  const qv = new URLSearchParams(location.search).get('v');
  if (new URLSearchParams(location.search).get('chat')) S.chatOpen = true;
  const adm = isStaff();
  if (qv === 'a' && adm) S.aTab = 'live';
  if (qv === 'agc' && GC && S.profile && S.profile.role === 'admin') S.aTab = 'gc';
  S.view = B && B.pending() && qv === 'd' ? 'd' : S.pickD && !qv ? 'p' : (qv === 'a' || (qv === 'agc' && S.aTab === 'gc')) && adm ? 'a' : qv === 'd' && S.driver ? 'd' : qv === 'p' ? 'p' : qv === 'g' && G ? 'g' : T && T.route(qv) ? 't' : V && V.route(qv) ? 'v' : qv === 'u' ? 'u' : S.driver && S.driver.status === 'aprobado' ? 'd' : 'h';
  if (G) G.checkin();
  let ami = null; try { ami = localStorage.getItem('mg_amigo'); localStorage.removeItem('mg_amigo'); } catch (e) { /* sin almacenamiento */ }
  await enterView();
  if (ami) openAM({ code: ami }); else if (qv === 'am') openAM(); else { amLoad(); setTimeout(() => { if (!chatNews() && G) G.promo(); }, 900); }
}
async function enterView() {
  render();
  if (S.view === 'p') await loadPassenger();
  else if (S.view === 'h' || S.view === 'u') { if (S.view === 'h') homeLive(); await loadPassenger(); if (S.view === 'h' || S.view === 'u') render(); }
  else if (S.view === 'd') await loadDriverView();
  else if (S.view === 'v') { if (V) await V.load(); }
  else if (S.view === 'g') { if (G) await G.enter(); }
  else if (S.view === 't') { if (T) await T.enter(); }
  else await loadAdmin();
}

/* ================= Pasajero ================= */
async function loadPassenger() {
  const id = uid();
  const { data: t } = await sb.from('trips').select('*').eq('passenger_id', id).in('status', ACTIVE)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  S.trip = t || null;
  if (S.trip) await watchTrip(); else unsub('trip'), unsub('tdrv');
  const { data: h } = await sb.from('trips').select('*').eq('passenger_id', id).in('status', ['completado', 'cancelado'])
    .order('created_at', { ascending: false }).limit(5);
  S.history = h || [];
  const cs = await sb.rpc('my_cancel_status'); S.cst = cs.data || null;
  loadAct(); loadPromos(); if (R) R.load(); if (PG) PG.load();
  if (!S.trip && !S.origin) useGps(false);
  if (S.view === 'p') render();
}
function useGps(notify) {
  S.locErr = '';
  locate().then(p => {
    S.origin = p; S.pick = S.dest ? 'none' : 'dest';
    if (S.view === 'p') { lastFit = ''; render(); requote(); } else if (S.view === 'h') render(); // precios en los accesos rápidos
    autoLabel('o');
  }).catch(e => { S.locErr = e.message; S.pick = 'origin'; if (notify) toast(e.message); if (S.view === 'p') render(); });
}
async function watchTrip() {
  unsub('trip');
  const id = S.trip.id;
  ch.trip = sb.channel('trip-' + id)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: 'id=eq.' + id }, pl => onTrip(pl.new))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trip_honks', filter: 'trip_id=eq.' + id }, pl => onHonk(pl.new))
    .subscribe();
  S.honks.forEach(x => honkBuffer(x.url).catch(() => {})); // se precargan para que suenen al instante
  // Respaldo por si la conexión en tiempo real se cae (internet inestable)
  timers.trip = setInterval(async () => {
    const { data } = await sb.from('trips').select('*').eq('id', id).maybeSingle();
    if (data) onTrip(data);
    if (S.tDriver) {
      const { data: d } = await sb.from('drivers').select('*').eq('id', S.tDriver.id).maybeSingle();
      if (d) { S.tDriver = d; if (S.view === 'p') drawP(); else paintHv(); }
    }
  }, 15000);
  await loadTripDriver();
}
async function onTrip(t) {
  if (!S.trip || S.trip.id !== t.id) return;
  const prev = S.trip;
  S.trip = { ...prev, ...t };
  if (t.status === 'completado') {
    unsub('trip'); unsub('tdrv');
    S.done = { ...S.trip, driverName: S.tDriverP && S.tDriverP.full_name, driverP: S.tDriverP, driverD: S.tDriver }; S.trip = null; if (G) G.load(); if (R) R.load(true); S.stars = 0; S.sos = false;
    sfx('ok'); aviso(isEnv(t) ? 'entregado' : 'gracias');
  } else if (t.status === 'cancelado') {
    unsub('trip'); unsub('tdrv'); S.trip = null; S.sos = false;
    toast(t.cancelled_by === 'admin' ? 'MachiGo canceló el viaje.' : t.cancelled_by === 'conductor' && isEnv(t) && !/no salió|ya no va/.test(t.cancel_reason || '') ? `Tu conductor no pudo completar el envío. Motivo: ${t.cancel_reason || 'no lo dijo'}.` : t.cancelled_by === 'conductor' ? (/no salió/.test(t.cancel_reason || '') ? 'Tu conductor te esperó y no saliste, por eso canceló.' : 'Tu conductor canceló porque le avisaron que ya no ibas.') + ' Si todavía lo necesitas, pide otro.' : 'Viaje cancelado.');
  } else if (t.driver_id !== prev.driver_id) {
    await loadTripDriver();
    if (prev.driver_id && !t.driver_id) toast('El conductor no pudo ir. Buscando otro…');
    if (t.driver_id) { if (S.view !== 'p' || !acceptShow()) toast(isEnv(t) ? '¡Un repartidor aceptó tu envío!' : '¡Un conductor aceptó tu viaje!', 'ok'); buzz(); aviso('conductor', 'camino'); }
  }
  if (prev.status !== t.status && t.status === 'llego') { toast(isEnv(t) ? 'El repartidor llegó a buscar el pedido.' : '¡Tu conductor llegó!', 'ok'); buzz(); aviso('llego', isEnv(t) ? '' : 'placa'); }
  if (prev.status !== t.status && t.status === 'en_viaje' && isEnv(t)) { toast('Tu envío va en camino.', 'ok'); aviso('pedcamino'); }
  // Mientras se busca y nada cambió, no se redibuja: la escena sigue sin cortes
  if (S.trip && t.status === 'buscando' && prev.status === 'buscando' && $('.bsq') && t.driver_id === prev.driver_id && t.requested_driver === prev.requested_driver && t.requested_until === prev.requested_until && S.bsqPh === waitPh(S.trip)) return;
  if (S.view === 'p') render(); else paintHv();
}
async function onHonk(h) {
  if (!S.trip || h.trip_id !== S.trip.id || h.by_pax) return; // los ruidos propios ya sonaron al tocarlos
  let s = S.honks.find(x => x.id === h.sound_id);
  if (!s) { const { data } = await sb.from('honk_sounds').select('id, name, emoji, url, for_pax').eq('id', h.sound_id).maybeSingle(); s = data; if (s) S.honks.push(s); }
  if (!s) return;
  const who = ((S.tDriverP && S.tDriverP.full_name) || 'Tu conductor').split(' ')[0];
  if (!honkMute) playHonk(s);
  try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (e) { /* sin vibración */ }
  toast(`${s.emoji} ${who} te mandó: ${s.name}`);
  const c = $('#drvcard'); if (c) { c.classList.remove('honked'); void c.offsetWidth; c.classList.add('honked'); }
}
// Claxon: mientras haya alguien esperando conductor más de 1 minuto, suena cada minuto (conductor conectado y libre)
setInterval(() => {
  if (document.hidden || S.view !== 'd' || !S.driver || !S.driver.online || S.dTrip) return;
  if (!(S.open || []).some(t => Date.now() - new Date(t.created_at).getTime() > 55e3)) return;
  sfx('horn'); try { navigator.vibrate && navigator.vibrate([400, 150, 400]); } catch (e) { /* sin vibración */ }
}, 60000);
function buzz() { sfx('alert'); try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { /* sin vibración */ } }
async function loadTripDriver() {
  unsub('tdrv');
  S.tDriver = null; S.tDriverP = null;
  const did = S.trip && S.trip.driver_id;
  if (!did) return;
  const [d, p] = await Promise.all([
    sb.from('drivers').select('*').eq('id', did).maybeSingle(),
    sb.from('profiles').select('full_name, avatar_url').eq('id', did).maybeSingle()
  ]);
  if (p.data) p.data.phone = (await phonesOf([did]))[did] || null;
  S.tDriver = d.data; S.tDriverP = p.data;
  ch.tdrv = sb.channel('drv-' + did)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drivers', filter: 'id=eq.' + did }, pl => {
      const nd = pl.new; S.tDriver = { ...S.tDriver, ...nd };
      carGap(nd).finally(() => { if (S.view === 'p') drawP(); else paintHv(); });
    }).subscribe();
  if (S.tDriver) await carGap(S.tDriver);
  if (S.trip) warmTiles([[S.trip.origin_lat, S.trip.origin_lng], [S.trip.dest_lat, S.trip.dest_lng], S.tDriver && S.tDriver.lat != null ? [S.tDriver.lat, S.tDriver.lng] : null]);
}
/* Movimiento suave del vehículo: en vez de saltar, el marcador se anima desde donde estaba.
   Si hubo un corte de señal, se pide el recorrido guardado (trip_track) y se anima por ese camino. */
const CAR = { anim: 0, path: [], to: null, lastAt: null, trip: null };
async function carGap(nd) {
  if (!S.trip || !nd) return;
  if (CAR.trip !== S.trip.id) { CAR.trip = S.trip.id; CAR.lastAt = null; CAR.path = []; }
  const prev = CAR.lastAt; if (nd.location_at) CAR.lastAt = nd.location_at;
  if (!prev || !nd.location_at || Date.parse(nd.location_at) - Date.parse(prev) < 20000) return;
  const { data } = await sb.from('trip_track').select('lat, lng, at').eq('trip_id', S.trip.id).gt('at', prev).lt('at', nd.location_at).order('at').limit(80);
  if (data && data.length) CAR.path = data.map(x => [x.lat, x.lng]);
}
function moveCar(ll) {
  const m = mk.car;
  if (!ll) { if (!S.trip || !['aceptado', 'llego', 'en_viaje'].includes(S.trip.status)) { cancelAnimationFrame(CAR.anim); CAR.to = null; setMarker('car', null); } return; }
  const veh = (S.tDriver && S.tDriver.vehicle_type) || (S.trip && S.trip.vehicle_type);
  if (!m || !m._h) { if (m) setMarker('car', null); CAR.to = ll; userMk('car', ll, S.tDriverP, veh, 'Conductor'); return; }
  userMk('car', m.getLatLng(), S.tDriverP, veh, 'Conductor'); // por si llegó la foto o el nombre
  if (CAR.to && CAR.to[0] === ll[0] && CAR.to[1] === ll[1]) return; // ya va hacia ahí
  const cur = m.getLatLng(), from = [cur.lat, cur.lng], pts = [from, ...CAR.path, ll]; CAR.path = []; CAR.to = ll;
  let tot = 0; for (let i = 1; i < pts.length; i++) tot += distKm(pts[i - 1], pts[i]);
  if (tot < 0.002 || tot > 8 || document.hidden) { cancelAnimationFrame(CAR.anim); m.setLatLng(ll); return; }
  animAlong(m, pts, Math.min(3500, Math.max(800, tot * 1000 * 10)));
}
function animAlong(m, pts, dur) {
  cancelAnimationFrame(CAR.anim);
  const seg = []; let tot = 0;
  for (let i = 1; i < pts.length; i++) { const L = distKm(pts[i - 1], pts[i]); seg.push(L); tot += L; }
  const t0 = performance.now();
  const step = now => {
    const f = Math.min(1, (now - t0) / dur), e = f < .5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
    let left = e * tot, i = 0;
    while (i < seg.length - 1 && left > seg[i]) { left -= seg[i]; i++; }
    const k = seg[i] ? Math.min(1, left / seg[i]) : 1, a = pts[i], b = pts[i + 1] || pts[i];
    m.setLatLng([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    if (f < 1) CAR.anim = requestAnimationFrame(step);
  };
  CAR.anim = requestAnimationFrame(step);
}
/* Precarga las calles de la zona del viaje para que el mapa se vea aunque se vaya la señal */
const warmed = new Set();
function warmTiles(pts) {
  pts = (pts || []).filter(Boolean);
  if (!pts.length || !navigator.onLine || !('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return;
  if (mapStyle !== 'sat' && baseLayer && baseLayer.isVec) return; // el mapa vectorial guarda sus mosaicos solo
  const key = mapStyle + pts.map(p => p[0].toFixed(3) + p[1].toFixed(3)).join('|'); if (warmed.has(key)) return; warmed.add(key);
  const la = pts.map(p => p[0]), lo = pts.map(p => p[1]);
  const s0 = Math.min(...la) - .004, n0 = Math.max(...la) + .004, w0 = Math.min(...lo) - .004, e0 = Math.max(...lo) + .004;
  const tx = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z);
  const ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
  const urls = [];
  for (const z of [14, 15, 16]) for (let x = tx(w0, z); x <= tx(e0, z); x++) for (let y = ty(n0, z); y <= ty(s0, z); y++)
    urls.push(mapStyle === 'sat' ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}` : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`);
  const list = urls.slice(0, 90);
  let i = 0; const next = () => { if (i >= list.length || !navigator.onLine) return; fetch(list[i++], { mode: 'cors' }).catch(() => {}).finally(next); };
  for (let k = 0; k < 3; k++) next();
}
let quoteT = 0;
function requote() {
  clearTimeout(quoteT);
  nearLoad();
  S.quote = null;
  if (!S.origin || !S.dest) return;
  if (S.veh === 'moto' && !motoOk(S.origin, S.dest)) S.veh = 'carro';
  quoteT = setTimeout(async () => {
    const { data, error } = await sb.rpc('quote_trip', {
      p_vehicle: S.veh, p_origin_lat: S.origin[0], p_origin_lng: S.origin[1],
      p_dest_lat: S.dest[0], p_dest_lng: S.dest[1], p_code: S.code || null, p_service: S.svc === 'envio' ? 'envio' : 'viaje', p_adults: paxOn() ? S.adults : 1
    });
    if (error) { toastErr(error); return; }
    S.quote = data;
    if (S.code) S.cupMsg = data.coupon_error || '';
    if (S.code && data.coupon_error) S.code = '';
    if (S.view === 'p' && !S.trip) renderPanel();
  }, 250);
}
function onMapClick(e) {
  const ll = [e.latlng.lat, e.latlng.lng];
  if (S.view === 'a' && S.aTab === 'places') { S.aPin = ll; setMarker('ap', ll, 'd', 'Nuevo lugar'); const t = $('#apin'); if (t) { t.textContent = '✓ Ubicado en el mapa'; t.className = 'ok small'; } return; }
  if (S.view !== 'p' || S.trip || S.done) return;
  hideSug();
  let w;
  if (S.pick === 'origin') { S.origin = ll; S.pick = S.dest ? 'none' : 'dest'; w = 'o'; }
  else { S.dest = ll; S.pick = 'none'; w = 'd'; }
  S[w === 'o' ? 'oref' : 'dref'] = ''; S[w + 'auto'] = true; S.vj = '';
  render(); requote(); autoLabel(w);
}
/* Buscando conductor: escena en movimiento, reloj de espera y cuántos hay conectados */
const CARART = '<svg class="bsq-car" viewBox="0 0 320 170"><ellipse cx="160" cy="156" rx="140" ry="9" fill="#000" opacity=".28"/><path d="M22 118q-4-34 26-40l34-8 36-34q8-8 22-8h66q16 0 26 12l28 34q38 4 42 26l2 20q0 14-14 14H36q-12 0-14-16z" fill="#FBBF24"/><path d="M22 118h282q0 14-14 16H36q-12 0-14-16z" fill="#D97706"/><path d="M100 70l28-26q5-5 14-5h22v31zM174 39h30q10 0 17 9l18 22h-65z" fill="#BFE6FA"/><path d="M112 66l22-21h10l-20 21z" fill="#fff" opacity=".7"/><circle cx="196" cy="58" r="10" fill="#0B4A38"/><path d="M182 72q14-10 28 0z" fill="#0B8A63"/><path d="M169 74v44" stroke="#D97706" stroke-width="3"/><rect x="182" y="84" width="16" height="5" rx="2.5" fill="#B45309"/><path d="M288 92q14 2 16 12h-16z" fill="#FFF6C9"/><path d="M20 98h12v12H20z" fill="#EF4444"/><g transform="translate(120 26)"><rect width="52" height="13" rx="4" fill="#065F46"/><text x="26" y="10" text-anchor="middle" font-family="Space Grotesk,Inter,sans-serif" font-size="10" font-weight="700" fill="#fff">MachiGo</text></g><g class="bsq-wh" style="transform-origin:82px 134px"><circle cx="82" cy="134" r="23" fill="#1B2A3A"/><circle cx="82" cy="134" r="11" fill="#CBD5DD"/><path d="M82 125v18M73 134h18" stroke="#64748B" stroke-width="3"/></g><g class="bsq-wh" style="transform-origin:242px 134px"><circle cx="242" cy="134" r="23" fill="#1B2A3A"/><circle cx="242" cy="134" r="11" fill="#CBD5DD"/><path d="M242 125v18M233 134h18" stroke="#64748B" stroke-width="3"/></g></svg>';
const waitTxt = t => { const x = Math.max(0, Math.floor(tAge(t) / 1000)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
let bsqT = 0;
const connHTML = t => { const car = t.vehicle_type === 'carro', n = S.act && S.act.moto != null ? S.act[car ? 'carro' : 'moto'] : 0; return n > 0 && !t.requested_driver ? `<small>${car ? 'Carros activos' : 'Motos activas'}</small><b>${n}</b>` : ''; };
const waitPh = t => (cdLeft(t) > 0) + '|' + (tAge(t) >= RS_AT) + '|' + (tAge(t) >= 180000) + '|' + lateOk(t);
function searchHTML(t) {
  const env = isEnv(t), car = t.vehicle_type === 'carro', w = t.requested_driver && S.pickWait && S.pickWait.id === t.requested_driver ? first(S.pickWait.full_name) : '';
  const h = +new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Caracas', hour: '2-digit', hourCycle: 'h23' }).format(new Date());
  if (!bsqT) bsqT = setInterval(() => { const e = $('#bsq-t'); if (!e || !S.trip || S.trip.status !== 'buscando') { clearInterval(bsqT); bsqT = 0; return; } e.textContent = waitTxt(S.trip); if (S.bsqPh !== waitPh(S.trip) && S.view === 'p' && !S.cAsk) renderPanel(); }, 1000);
  S.bsqPh = waitPh(t);
  let sc = heroHTML(h, `<h2>${t.requested_driver ? `Le avisamos a ${esc(w || 'tu conductor')}` : env ? 'Buscando tu repartidor' : car ? 'Buscando tu carro' : 'Buscando tu moto'}<span class="bsq-d" aria-hidden="true"><i></i><i></i><i></i></span></h2><p>${t.requested_driver ? 'Esperando a que acepte.' : 'Les avisamos a los conductores conectados.'}</p>`);
  if (car) sc = sc.replace(/<div class="hs-b">[\s\S]*?<\/svg><\/div>/, `<div class="hs-b">${CARART}</div>`);
  return `<div class="bsq" role="status">${sc.replace('<div class="hs-b">', '<div class="bsq-w"><i></i><i></i><i></i></div><div class="hs-b">')}
    <div class="bsq-s"><div><small>Esperando</small><b id="bsq-t" aria-live="off">${waitTxt(t)}</b></div><div id="bsq-c">${connHTML(t)}</div><div><small>${env ? 'Envío' : 'Viaje'}</small><b>#${t.id}</b></div></div>
    <p class="bsq-n">Deja la app abierta: suena apenas alguien acepte.</p></div>`;
}
/* ¡Aceptó! Celebración con los datos para reconocer al conductor */
function acceptShow() {
  const t = S.trip, d = S.tDriver, p = S.tDriverP; if (!t || !d || !p || $('.acx')) return false;
  const el = document.createElement('div'), car = d.vehicle_type === 'carro', cols = ['#FBBF24', '#10B981', '#F43F5E', '#38BDF8', '#fff']; el.className = 'acx';
  el.innerHTML = `<div class="acx-c" aria-hidden="true">${Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${cols[i % 5]};animation-delay:${(i % 9) * .11}s;animation-duration:${2.1 + (i % 5) * .3}s"></i>`).join('')}</div>
    <div class="acx-b" role="dialog" aria-modal="true" aria-labelledby="acx-t"><p class="acx-k">${isEnv(t) ? 'Tu envío tiene repartidor' : 'Tu viaje tiene conductor'}</p><div class="acx-p"><span class="av">${avatarIn(p)}</span><em>✓</em></div>
      <h2 id="acx-t">¡${esc(first(p.full_name))} va en camino!</h2><p class="acx-r">${d.rating_count ? `<b>★ ${Number(d.rating || 5).toFixed(1).replace('.', ',')}</b> · ${d.rating_count} ${d.rating_count === 1 ? 'calificación' : 'calificaciones'}` : 'Conductor verificado por MachiGo'}</p>
      <div class="acx-v"><div><small>${VEH[d.vehicle_type] || 'Vehículo'}</small><b>${esc(d.vehicle_desc || '')}</b></div><div class="acx-pl"><small>Placa</small><b>${esc(d.plate || '—')}</b></div></div>
      <p class="acx-n">Revisa la placa antes de subirte.</p><button type="button" class="btn acc">Ver por dónde viene</button></div><div class="acx-m" aria-hidden="true">${car ? CARART : ART.bike}</div>`;
  if (isEnv(t)) el.querySelector('.acx-n').textContent = 'Revisa la placa antes de entregar tu pedido.';
  const prev = document.activeElement; let out = 0;
  const close = () => { if (out) return; out = 1; clearTimeout(tm); document.removeEventListener('keydown', key); el.classList.add('out'); setTimeout(() => el.remove(), 300); if (prev && prev.focus) prev.focus({ preventScroll: true }); };
  const key = e => { if (e.key === 'Escape') close(); }, tm = setTimeout(close, 12000);
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('.btn')) { close(); window.scrollTo({ top: 0, behavior: 'smooth' }); } });
  document.addEventListener('keydown', key); document.body.appendChild(el); el.querySelector('.btn').focus({ preventScroll: true });
  return true;
}
// Ondas en el mapa, en el punto de recogida, mientras se busca
let radar = null;
function drawRadar(ll) {
  if (radar && !ll) { map.removeLayer(radar); radar = null; }
  if (!ll) return;
  if (radar) radar.setLatLng(ll); else radar = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="rdr"><i></i><i></i><i></i></div>', iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: -500 }).addTo(map);
}
function drawP() {
  if (!map) return;
  vjSync();
  const t = S.trip;
  drawRadar(t && t.status === 'buscando' ? [t.origin_lat, t.origin_lng] : null);
  if (t) {
    const o = oAt(t), d = [t.dest_lat, t.dest_lng];
    const car = S.tDriver && S.tDriver.lat != null ? [S.tDriver.lat, S.tDriver.lng] : null;
    clearMarkers(['o', 'd', 'car', 'route']);
    if (!isEnv(t) && t.status !== 'en_viaje') faceMk('o', o, S.profile, 'Tú'); else setMarker('o', o, 'o', 'Origen');
    setMarker('d', d, 'd', 'Destino'); moveCar(car);
    dragPin('o', false); dragPin('d', false);
    if (t.status === 'aceptado' && car) setRoute(car, o, 'pick');
    else if (t.status === 'en_viaje') setRoute(car || o, d, 'go');
    else setRoute(o, d, 'prev');
    fitOnce('t' + t.id + t.status + !!car + (pinAt(t) || ''), t.status === 'en_viaje' ? [car || o, d] : [o, car || d]);
  } else {
    clearMarkers(['o', 'd', 'route']);
    if (vjForm()) faceMk('o', S.origin, S.profile, 'Tú'); else setMarker('o', S.origin, 'o', 'Origen');
    setMarker('d', S.dest, 'd', 'Destino');
    dragPin('o', !S.done); dragPin('d', !S.done);
    setRoute(S.origin, S.dest, 'prev');
    fitOnce('n' + !!S.origin + !!S.dest, [S.origin, S.dest]);
  }
  drawRefs();
}
function pHint() {
  if (S.trip || S.done || vjForm()) return '';
  const env = S.svc === 'envio';
  if (S.pick === 'origin') return env ? 'Toca el mapa donde recogemos el pedido' : 'Toca el mapa donde te recogen';
  if (S.pick === 'dest' || !S.dest) return env ? 'Toca el mapa donde entregamos' : 'Toca el mapa para elegir tu destino';
  return localStorage.getItem(LS_MAP + '-drag') ? '' : '¿No es exacto? Arrastra el pin';
}
function cLock() {
  const u = S.cst && S.cst.blocked_until; if (!u || new Date(u) <= Date.now()) return '';
  const d = new Date(u), same = d.toDateString() === new Date().toDateString();
  return (same ? 'hoy' : d.toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric' })) + ' a las ' + d.toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' }).replace(/\.$/, '');
}
// Cancelar: libre durante 30 s después de pedir. Después se puede, pero explicando el motivo (y suma puntos de cancelación).
// Si nadie acepta en 10 min, retirar la búsqueda es libre.
const CW = 30000, LATE = 600000;
const tAge = t => Date.now() - (Date.parse(t.created_at) + (S.skew || 0));
const cdLeft = t => Math.max(0, CW - tAge(t));
const lateOk = t => t.status === 'buscando' && tAge(t) >= LATE;
const canCancel = t => ['buscando', 'aceptado', 'llego'].includes(t.status);
const needWhy = t => cdLeft(t) <= 0 && !lateOk(t);
const cdKey = t => t ? t.id + t.status + canCancel(t) + (cdLeft(t) > 0) + lateOk(t) : '';
setInterval(() => {
  const t = S.view === 'p' ? S.trip : S.view === 'd' ? S.dTrip : null; if (!t) return;
  const k = S.view === 'p' ? cdKey(t) : t.id + t.status + (cdLeft(t) > 0);
  if (k !== S.cdk) { S.cdk = k; if (S.view === 'p' && !canCancel(t)) S.cAsk = ''; renderPanel(); return; }
  const left = cdLeft(t), n = panel.querySelector('.cdn'), bar = panel.querySelector('.cdbar i');
  if (n) n.textContent = Math.ceil(left / 1000);
  if (bar) bar.style.width = (left / CW * 100) + '%';
}, 200);
const WHY = ['Me equivoqué al pedir', 'Tarda mucho', 'Ya no lo necesito', 'Conseguí otro transporte'];
const WHY_LATE = ['Tarda mucho en llegar', 'Me pidió que cancelara', 'Ya no lo necesito', 'Me equivoqué de dirección', 'Otro motivo'];
/* ================= Rescate del viaje =================
   Si nadie acepta en 90 s: cambiar de vehículo, «Avísame» o seguir esperando. Una sola consulta por viaje, nada en vivo. */
const RS_AT = 90000, LS_AVISO = 'mg_aviso', RSV = { moto: ['🏍️', 'una moto', 'motos libres', 'moto libre'], carro: ['🚗', 'un carro', 'carros libres', 'carro libre'] };
const rsClock = d => { try { return clock(new Date(d)); } catch (e) { return ''; } };
async function rescLoad(t) {
  if (S.rs && S.rs.id === t.id) return;
  const r = S.rs = { id: t.id, o: null };
  const { data, error } = await sb.rpc('rescue_options', { p_trip: t.id });
  if (S.rs !== r) return; if (!error && data && (data.alt || data.notify)) r.o = data;
  if (r.o && S.view === 'p' && S.trip && S.trip.id === t.id && !S.cAsk) { renderPanel(); buzz(); }
}
function rescHTML(t) {
  if (tAge(t) < RS_AT) return '';
  if (!S.rs || S.rs.id !== t.id) { setTimeout(() => rescLoad(t), 0); return ''; }
  const r = S.rs, o = r.o, a = o && o.alt; if (!o) return '';
  if (r.hide) return '<button type="button" class="linkbtn rsc-re" data-a="rsopen">Ver otras opciones para tu viaje</button>';
  const V1 = a && RSV[a.vehicle], here = RSV[t.vehicle_type], dif = a ? Math.round((a.total - a.now) * 100) / 100 : 0;
  if (r.ask && a) return `<div class="rsc" role="alertdialog" aria-label="Cambiar de vehículo"><h3>¿Pedir ${V1[1]} por ${fx(a.total)}?</h3>
    <p>Dejamos de buscar ${VEH[t.vehicle_type].toLowerCase()} y les avisamos a ${a.vehicle === 'moto' ? 'las motos' : 'los carros'}. Mismo punto de recogida y mismo destino.${a.vehicle === 'moto' ? ' <b>En la moto va 1 solo pasajero.</b>' : ''}${a.coupon ? ' <b>Tu cupón no se aplica en este cambio.</b>' : ''}</p>
    <div class="row"><button type="button" class="btn3" data-a="rsback" ${r.busy ? 'disabled' : ''}>Volver</button><button type="button" class="btn" data-a="rsgo" style="flex:1.5" ${r.busy ? 'disabled' : ''}>${r.busy ? 'Cambiando…' : 'Sí, pedir ' + VEH[a.vehicle].toLowerCase()}</button></div></div>`;
  const nw = r.seen ? '' : ' new'; r.seen = true;
  return `<div class="rsc${nw}" role="status"><h3>Está tardando más de lo normal</h3><p>${o.free ? `Hay ${o.free} ${o.free === 1 ? here[3] : here[2]}, pero nadie ha respondido.` : `Ahora no hay ${here[2]} en tu zona.`} ¿Qué prefieres?</p>
    ${a ? `<button type="button" class="rsc-o top" data-a="rsask"><span aria-hidden="true">${V1[0]}</span><span><b>Cambiar a ${VEH[a.vehicle].toLowerCase()} por ${fx(a.total)}</b><small>${a.n} ${a.n === 1 ? V1[3] : V1[2]} ahora${dif ? ` · ${dif < 0 ? 'pagas ' + fx(-dif) + ' menos' : fx(dif) + ' más'}` : ''}</small></span><em aria-hidden="true">›</em></button>` : ''}
    ${o.notify ? `<button type="button" class="rsc-o" data-a="rsbell" ${r.busy ? 'disabled' : ''}><span aria-hidden="true">🔔</span><span><b>Avísame cuando haya ${here[1]}</b><small>Cierra la app tranquilo. Vale por 2 horas.</small></span><em aria-hidden="true">›</em></button>` : ''}
    <button type="button" class="rsc-o" data-a="rshide"><span aria-hidden="true">⏳</span><span><b>Seguir esperando</b><small>Les volvemos a avisar cada minuto.</small></span></button>
    <p class="rsc-f">Cambiar o pedir que te avisemos no suma puntos por cancelar.</p></div>`;
}
async function rescDo(k) {
  const t = S.trip, r = S.rs; if (!t || !r || r.busy) return;
  if (k === 'rsbell' && !S.pushOn && !await enablePush('ask')) return;
  if (S.trip !== t && (!S.trip || S.trip.id !== t.id || S.trip.status !== 'buscando')) return;
  r.busy = true; unsub('trip'); renderPanel();
  const { data, error } = k === 'rsgo' ? await sb.rpc('rescue_switch', { p_trip: t.id, p_max: r.o.alt.total }) : await sb.rpc('rescue_notify', { p_trip: t.id });
  r.busy = false; r.ask = false;
  if (error) { toastErr(error); S.rs = null; await loadPassenger(); return; }
  S.origin = [t.origin_lat, t.origin_lng]; S.dest = [t.dest_lat, t.dest_lng]; S.oref = t.origin_label || ''; S.dref = t.dest_label || ''; S.cAsk = ''; S.rs = null; lastFit = '';
  if (k === 'rsgo') { sfx('ok'); S.veh = data.vehicle_type; S.skew = Date.now() - Date.parse(data.created_at); S.trip = data; S.quote = null; toast(`Listo: ahora buscamos ${RSV[data.vehicle_type][1]}.`, 'ok'); await watchTrip(); render(); window.scrollTo(0, 0); return; }
  const m = { u: uid(), v: t.vehicle_type, until: data, o: S.origin, d: S.dest, ol: S.oref, dl: S.dref, a: t.pax_adults || 1, k: t.pax_kids || 0, p: t.payment_method };
  try { localStorage.setItem(LS_AVISO, JSON.stringify(m)); } catch (e) { /* sin espacio */ }
  S.veh = t.vehicle_type; S.trip = null; toast(`Hecho. Te avisamos apenas haya ${RSV[t.vehicle_type][1]} libre.`, 'ok'); await loadPassenger(); requote(); window.scrollTo(0, 0);
}
const avisoGet = () => { const m = lsGet(LS_AVISO, null); return m && m.u === uid() && RSV[m.v] && Date.parse(m.until) > Date.now() ? m : null; };
function avisoEnd() { if (!lsGet(LS_AVISO, null)) return; localStorage.removeItem(LS_AVISO); sb.rpc('rescue_forget').then(() => {}, () => {}); }
function avisoHTML() {
  const m = avisoGet(); if (!m) return '';
  return `<div class="rsc bell" role="status"><h3><span aria-hidden="true">🔔</span> Te avisamos cuando haya ${RSV[m.v][1]}</h3><p>Hasta las ${rsClock(m.until)}. ${m.dl ? `Guardamos tu viaje a <b>${esc(m.dl)}</b>.` : 'Guardamos tu viaje.'}</p>
    <div class="row"><button type="button" class="btn3" data-a="avdel">Quitar aviso</button><button type="button" class="btn" data-a="avgo" style="flex:1.4">Pedir ahora</button></div></div>`;
}
/* ¿Cuesta conseguir conductor a esta hora? Se pregunta una vez por hora y solo con destino puesto */
function hintLoad() {
  const h = Math.floor(Date.now() / 36e5); if (S.hintH === h) return; S.hintH = h;
  sb.rpc('wait_hint').then(({ data }) => { S.hint = data || null; if (data && (data.moto || data.carro) && S.view === 'p' && !S.trip && S.dest) renderPanel(); }, () => {});
}
function hintHTML(noMoto) {
  if (!S.dest) return ''; hintLoad();
  if (!S.hint || !S.hint[S.veh] || pickOn()) return '';
  const alt = S.svc === 'viaje' && S.veh === 'carro' && !noMoto && S.adults === 1 && !S.kids && S.hint.moto === false && S.act && S.act.moto > 0;
  return `<div class="cwarn rsc-h" role="status"><b>🕐 A esta hora cuesta conseguir ${S.veh}</b><span>Puede tardar varios minutos. Pídelo con tiempo${alt ? ' o, si vas solo, ve en moto: suele responder más rápido' : ''}.</span>${alt ? '<button type="button" class="btn3" data-a="veh" data-v="moto">Cambiar a moto</button>' : ''}</div>`;
}
/* Conductor: ¿sigues disponible? */
async function availLoad() { const { data, error } = await sb.rpc('avail_me'); S.av = error ? null : data; }
function availHTML() {
  const a = S.av, d = S.driver; if (!a || S.dTrip) return '';
  if (d.online && a.ask_until && Date.parse(a.ask_until) > Date.now()) return `<div class="rsc ask" role="alertdialog" aria-label="¿Sigues disponible?"><h3>🙋 ¿Sigues disponible?</h3>
    <p>${a.missed === 1 ? 'Pasó <b>1 viaje</b>' : `Pasaron <b>${+a.missed || 0} viajes</b>`} sin tu respuesta. Si no contestas, te desconectamos a las <b>${rsClock(a.ask_until)}</b>.</p>
    <div class="row"><button type="button" class="btn3" data-a="online">No, desconectarme</button><button type="button" class="btn" data-a="avok" style="flex:1.3">Sí, aquí estoy</button></div></div>`;
  if (!d.online && a.off) return `<div class="rsc" role="status"><h3>😴 Te desconectamos por ahora</h3><p>No contestaste si seguías disponible. No pierdes nada: vuelve cuando quieras trabajar.</p><button type="button" class="btn" data-a="online">Conectarme</button></div>`;
  return '';
}
/* ================= Teléfonos privados ================= */
async function phonesOf(ids) {
  ids = [...new Set((ids || []).filter(Boolean))]; if (!ids.length) return {};
  const { data } = await sb.rpc('phones_of', { p_ids: ids });
  return Object.fromEntries((data || []).map(x => [x.id, x.phone]));
}
async function withPhones(r) {
  if (r.error || !r.data) return r;
  const ph = await phonesOf(r.data.map(x => x.id));
  r.data.forEach(x => { if (x.profiles) x.profiles.phone = ph[x.id] || null; });
  return r;
}
S.dPh = { trip: null, phone: null };
function dPassPhone(t) {
  if (S.dPh.trip !== t.id) { S.dPh = { trip: t.id, phone: null }; phonesOf([t.passenger_id]).then(m => { if (S.dPh.trip === t.id && m[t.passenger_id]) { S.dPh.phone = m[t.passenger_id]; if (S.view === 'd') render(); } }); }
  return S.dPh.phone;
}
// Pedido que el repartidor compra con su dinero: se pone de acuerdo por WhatsApp con el cliente que lo va a pagar
const buys = t => isEnv(t) && t.purchase_amount > 0;
function buyCard(t, name) {
  let ph = phoneDigits(dPassPhone(t)); if (/^4\d{9}$/.test(ph)) ph = '58' + ph;
  const yo = first((S.profile || {}).full_name), msg = `Hola${name ? ' ' + name : ''}, soy ${yo ? yo + ', ' : ''}tu repartidor de MachiGo. Voy a comprar tu pedido: ${t.pkg_desc || 'tu encargo'} (aprox. ${fx(t.purchase_amount)}). ¿Me confirmas que está bien y cómo me pagas la compra?`;
  return `<div class="buyc"><b>🛒 Tú compras este pedido (≈ ${fx(t.purchase_amount)})</b><span>Antes de pagar, confirma con ${esc(name || 'el cliente')} qué comprar, cuánto cuesta y cómo te lo va a pagar.</span>
    ${ph ? `<a class="btn wabtn" href="https://wa.me/${ph}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">💬 Abrir WhatsApp</a>` : '<small>Escríbele por el chat de la app.</small>'}</div>`;
}
/* ================= Chat pasajero ↔ conductor ================= */
const CHAT_ST = ['aceptado', 'llego', 'en_viaje'];
S.chat = { trip: null, msgs: [], unread: 0, busy: false }; S.chatDraft = '';
function chatSync(t) {
  const want = t && CHAT_ST.includes(t.status) ? t.id : null;
  if (S.chat.trip === want) return;
  unsub('chat'); S.chat = { trip: want, msgs: [], unread: 0, busy: false }; S.chatDraft = '';
  if (!want) { S.chatCtx = null; chatDock(); return; }
  const load = async () => {
    const last = S.chat.msgs.length ? S.chat.msgs[S.chat.msgs.length - 1].id : 0;
    const { data } = await sb.from('trip_messages').select('*').eq('trip_id', want).gt('id', last).order('id').limit(100);
    if (S.chat.trip === want) (data || []).forEach(m => chatAdd(m, last > 0));
  };
  ch.chat = sb.channel('chat-' + want).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trip_messages', filter: 'trip_id=eq.' + want }, pl => chatAdd(pl.new, true)).subscribe();
  timers.chat = setInterval(load, 15000);
  load();
}
// Ubicación exacta del pasajero: viaja como un mensaje del chat y mueve el punto de recogida en el mapa y la guía
const PINRE = /^📍 [^(]*\((-?\d{1,2}\.\d+), (-?\d{1,3}\.\d+)\)$/u;
const pinOf = m => { const x = PINRE.exec(m.body || ''); return x ? [+x[1], +x[2]] : null; };
function pinAt(t) {
  if (!t || isEnv(t) || S.chat.trip !== t.id) return null; const o = [t.origin_lat, t.origin_lng];
  for (let i = S.chat.msgs.length - 1; i >= 0; i--) { const m = S.chat.msgs[i], p = m.sender === t.passenger_id && pinOf(m); if (p && distKm(p, o) <= 3) return p; }
  return null;
}
const oAt = t => pinAt(t) || [t.origin_lat, t.origin_lng];
const pinOn = t => !!t && !isEnv(t) && ['aceptado', 'llego'].includes(t.status);
function pinHTML(t, name) {
  if (!pinOn(t)) return ''; let ask = false; const has = pinAt(t), n = esc(first(name) || 'tu conductor');
  for (const m of S.chat.trip === t.id ? S.chat.msgs : []) { if (m.sender === t.passenger_id) { if (pinOf(m)) ask = false; } else if (/d[oó]nde (est[aá]|andas)|ubicaci[oó]n/i.test(m.body)) ask = true; }
  if (has && !ask) return `<div class="pinb ok" role="status"><span><b>${n} ya tiene tu ubicación exacta</b><small>¿Te moviste? Envíala otra vez.</small></span><button type="button" class="btn3" data-a="pinsend">Enviar</button></div>`;
  return `<div class="pinb${ask ? ' ask' : ''}"${ask ? ' role="alert"' : ''}><span><b>${ask ? `${n} no te encuentra` : '¿Es difícil llegar a ti?'}</b><small>Mándale el punto donde estás parado ahora. No tienes que escribir nada.</small></span><button type="button" class="${ask ? 'btn' : 'btn3 out'}" data-a="pinsend">Enviar mi ubicación exacta</button></div>`;
}
let pinBusy = false;
async function pinSend() {
  const t = S.trip; if (pinBusy || !pinOn(t)) return; pinBusy = true;
  const lbl = x => document.querySelectorAll('[data-a="pinsend"]').forEach(b => { b.disabled = x; b.setAttribute('aria-busy', x); }); lbl(true); toast('Buscando tu punto exacto…');
  try {
    const c = await new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok(p.coords), e => no(new Error(e.code === 1 ? 'Activa el permiso de ubicación para MachiGo en tu teléfono.' : 'No pudimos ubicarte. Sal a un sitio abierto e intenta otra vez.')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }) : no(new Error('Tu teléfono no permite usar el GPS aquí.')));
    if (c.accuracy > 120) throw new Error('Tu GPS está impreciso. Sal a un sitio abierto e intenta otra vez.');
    if (distKm([c.latitude, c.longitude], [t.origin_lat, t.origin_lng]) > 3) throw new Error('Estás muy lejos del punto de salida. Escríbele a tu conductor por el chat.');
    if (await chatSend(`📍 Estoy justo aquí (${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)})`)) { toast('Listo: tu conductor ya tiene tu ubicación exacta.', 'ok'); if (S.view === 'p') render(); }
  } catch (e) { toast(e.message, 'err'); } finally { pinBusy = false; lbl(false); }
}
const chatBubble = m => `<div class="cmsg${m.sender === uid() ? ' me' : ''}"><span>${pinOf(m) ? '<b>📍 Mi ubicación exacta</b><br>' + (S.chatCtx && S.chatCtx.driverSide ? 'El mapa y la guía ya van a este punto.' : 'Ya se ve en el mapa del conductor.') : esc(m.body)}</span><small>${new Date(m.created_at).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' })}</small></div>`;
function chatAdd(m, live) {
  if (!m || m.trip_id !== S.chat.trip || S.chat.msgs.some(x => x.id === m.id)) return;
  S.chat.msgs.push(m); S.chat.msgs.sort((a, b) => a.id - b.id);
  const mine = m.sender === uid();
  if (live && !mine) { sfx('alert'); try { navigator.vibrate && navigator.vibrate(120); } catch (e) { /* nada */ } }
  if (pinOf(m) && !S.chatOpen && (S.view === 'p' || S.view === 'd')) { if (live && !mine) toast('El pasajero te mandó su ubicación exacta.', 'ok'); if (live && !mine) S.chat.unread++; chatDock(); render(); return; }
  const list = dock && dock.querySelector('.chatlist');
  if (list) { const e = list.querySelector('.empty'); if (e) e.remove(); list.insertAdjacentHTML('afterbegin', chatBubble(m)); return; }
  if (live && !mine) S.chat.unread++;
  chatDock(); const ob = panel.querySelector('.chatopen .cbadge, .chatopen');
  if (ob && (S.view === 'p' || S.view === 'd')) renderPanel();
}
function chatHTML(t, other, driverSide) {
  chatSync(t);
  if (!CHAT_ST.includes(t.status)) { S.chatCtx = null; chatDock(); return ''; }
  S.chatCtx = { other, driverSide, env: isEnv(t) };
  chatDock();
  return `<button type="button" class="btn3 chatopen" data-a="chatopen">💬 Chat con ${esc(other)}${S.chat.unread ? ` <span class="cbadge">${S.chat.unread}</span>` : ''}</button>`;
}
// Burbuja flotante del chat: siempre a mano durante el viaje
const dock = document.getElementById('chatdock');
function chatDock() {
  if (!dock) return;
  const c = S.chatCtx;
  if (!c || !S.chat.trip || !['p', 'd'].includes(S.view)) { dock.innerHTML = ''; S.chatOpen = false; return; }
  if (!S.chatOpen) {
    dock.innerHTML = `<button type="button" class="cfab" data-a="chatopen" aria-label="Abrir chat con ${esc(c.other)}">💬${S.chat.unread ? `<span class="cbadge">${S.chat.unread}</span>` : ''}</button>`;
    return;
  }
  const Q = c.driverSide ? ['Voy en camino', 'Llegué, estoy afuera', '¿Dónde estás exactamente?', 'Dame 5 minutos']
    : ['Ya voy saliendo', 'Estoy en la puerta', '¿Por dónde vienes?', c.env ? 'El pedido está listo' : 'Llevo un bolso'];
  if (dock.querySelector('.csheet')) return; // ya abierto: no borrar lo que escribe
  dock.innerHTML = `<div class="cback" data-a="chatclose"></div><div class="csheet chat" role="dialog" aria-label="Chat con ${esc(c.other)}">
    <div class="row between"><h3>💬 Chat con ${esc(c.other)}</h3><button type="button" class="cx" data-a="chatclose" aria-label="Cerrar chat">✕</button></div>
    <div class="chatlist" aria-live="polite">${S.chat.msgs.slice().reverse().map(chatBubble).join('') || `<p class="mut small empty">Escríbele para ponerse de acuerdo: dónde esperas, referencias, si tardas un poco…</p>`}</div>
    <div class="chips">${!c.driverSide && pinOn(S.trip) ? '<button type="button" class="chip pinc" data-a="pinsend">📍 Enviar mi ubicación exacta</button>' : ''}${Q.map(q => `<button type="button" class="chip" data-a="chatq" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <div class="row"><input id="chatin" value="${esc(S.chatDraft)}" maxlength="300" placeholder="Escribe un mensaje…" autocomplete="off" enterkeyhint="send" aria-label="Mensaje">
    <button type="button" class="btn2" data-a="chatsend" style="flex:none">Enviar</button></div></div>`;
}
function chatOpen(v) {
  S.chatOpen = v; if (v) S.chat.unread = 0;
  if (dock) dock.innerHTML = ''; chatDock();
  if (v) { const i = $('#chatin'); if (i && !matchMedia('(pointer:coarse)').matches) i.focus(); }
  else if (S.view === 'p' || S.view === 'd') { if (S.chat.msgs.some(pinOf)) render(); else renderPanel(); }
}
if (dock) {
  dock.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'chatopen') chatOpen(true); else if (a === 'chatclose') chatOpen(false);
    else if (a === 'chatq') chatSend(b.dataset.v); else if (a === 'pinsend') pinSend(); else if (a === 'chatsend') chatSend(S.chatDraft);
  });
  dock.addEventListener('input', e => { if (e.target.id === 'chatin') S.chatDraft = e.target.value; });
  dock.addEventListener('keydown', e => { if (e.target.id === 'chatin' && e.key === 'Enter') { e.preventDefault(); chatSend(S.chatDraft); } });
}
async function chatSend(text) {
  const body = String(text || '').trim(); if (!body || S.chat.busy || !S.chat.trip) return;
  S.chat.busy = true;
  const { data, error } = await sb.rpc('send_trip_message', { p_trip: S.chat.trip, p_body: body });
  S.chat.busy = false;
  if (error) { toastErr(error); return false; }
  if (text === S.chatDraft) { S.chatDraft = ''; const i = $('#chatin'); if (i) i.value = ''; }
  chatAdd(data, false); return true;
}
function cancelAsk(t) {
  const late = lateOk(t), must = needWhy(t), who = isEnv(t) ? 'repartidor' : 'conductor';
  if (must) return `<div class="cwarn ask" role="alertdialog" aria-label="Cancelar">
    <b>¿Por qué cancelas?</b>
    <span>Ya pasaron los 30 segundos. Puedes cancelar, pero tienes que explicarnos el motivo${t.status !== 'buscando' ? ` y se lo mostramos a tu ${who}` : ''}. Cuenta como cancelación: con varias en un día tu cuenta se pausa 24 horas.</span>
    <div class="chips">${WHY_LATE.map(r => `<button type="button" class="chip" data-a="cwhy" data-v="${esc(r)}" aria-pressed="${S.cWhy === r}">${r}</button>`).join('')}</div>
    <label class="small" style="font-weight:600">Explica qué pasó <b class="bad">*</b><textarea id="ctxt" data-f="cTxt" maxlength="160" rows="2" placeholder="Ej.: el ${who} no avanza y tengo apuro">${esc(S.cTxt || '')}</textarea></label>
    <div class="row"><button type="button" class="btn" data-a="cancelno" style="flex:1.4">No, seguir</button><button type="button" class="btn3 danger" data-a="cancelok">Cancelar con motivo</button></div></div>`;
  return `<div class="cwarn ask" role="alertdialog" aria-label="Cancelar">
    <b>${late ? '¿Retirar la búsqueda?' : '¿Seguro que quieres cancelar?'}</b>
    <span>${late ? 'Nadie ha aceptado todavía. Puedes retirar el pedido sin penalización.' : 'Estás dentro de los 30 segundos: puedes cancelar sin penalización.'}</span>
    <p class="small" style="font-weight:600">¿Por qué cancelas? (opcional)</p>
    <div class="chips">${WHY.map(r => `<button type="button" class="chip" data-a="cwhy" data-v="${esc(r)}" aria-pressed="${S.cWhy === r}">${r}</button>`).join('')}</div>
    <div class="row"><button type="button" class="btn" data-a="cancelno" style="flex:1.4">No, seguir</button><button type="button" class="btn3 danger" data-a="cancelok">Sí, cancelar</button></div></div>`;
}
async function pedir() {
  if (!S.origin || !S.dest || S.busy) return;
  S.confirm = null;
  if (!S.pushOn) enablePush('quiet');
  const env = S.svc === 'envio';
  if (env && S.pkgDesc.trim().length < 2) { toast('Cuéntanos qué vamos a llevar.', 'err'); const i = $('#pkgdesc'); if (i) i.focus(); return; }
  if (!noteOk()) { renderPanel(); return; }
  S.busy = true; renderPanel();
  const { data, error } = await sb.rpc('request_trip', {
    p_vehicle: S.veh, p_origin_lat: S.origin[0], p_origin_lng: S.origin[1], p_origin_label: S.oref.trim() || null,
    p_dest_lat: S.dest[0], p_dest_lng: S.dest[1], p_dest_label: S.dref.trim() || null,
    p_payment: S.pay, p_code: S.code || null,
    p_service: S.svc, p_pkg_kind: env ? S.pkgKind : null, p_pkg_desc: env ? S.pkgDesc.trim() : null,
    p_recipient_name: env ? S.rcpName.trim() || null : null, p_recipient_phone: env ? S.rcpPhone.trim() || null : null,
    p_purchase: env && parseFloat(S.purchase) > 0 ? parseFloat(S.purchase) : null, p_notes: S.notes.trim() || null,
    p_origin_note: (S.onote || '').trim() || null, p_dest_note: (S.dnote || '').trim() || null,
    p_driver: pickOn() ? S.pickD.id : null, p_pick_secs: pickOn() && S.pickD.src === 'cerca' ? 60 : pickOn() && S.pickD.src === 'amigo' ? 180 : null,
    p_adults: paxOn() ? S.adults : 1, p_kids: paxOn() ? S.kids : 0
  });
  S.busy = false;
  if (error) { toastErr(error); const cs = await sb.rpc('my_cancel_status'); if (cs.data) S.cst = cs.data; renderPanel(); return; }
  sfx('ok');
  if (data.requested_driver) S.pickWait = S.pickD; S.pickD = null; S.nearKey = null; S.near = null; try { localStorage.removeItem('mg_pickdrv'); } catch (e) { /* nada */ }
  S.skew = Date.now() - Date.parse(data.created_at); S.trip = data; S.code = ''; S.codeInput = ''; S.cupMsg = ''; S.quote = null; lastFit = '';
  rememberNote(S.origin, S.onote); rememberNote(S.dest, S.dnote);
  S.pkgDesc = ''; S.rcpName = ''; S.rcpPhone = ''; S.purchase = ''; S.notes = ''; S.onote = ''; S.dnote = ''; S._onote = ''; S._dnote = '';
  avisoEnd(); await watchTrip(); render();
}
async function shareTrip() {
  const t = S.trip, d = S.tDriver, p = S.tDriverP;
  const text = `Voy en MachiGo${p ? ' con ' + p.full_name : ''}${d ? ` (${d.vehicle_desc}, placa ${d.plate})` : ''}. ` +
    `Destino: https://www.google.com/maps?q=${t.dest_lat},${t.dest_lng}`;
  try {
    if (navigator.share) { await navigator.share({ title: 'Mi viaje en MachiGo', text }); return; }
    await navigator.clipboard.writeText(text); toast('Copiado: pégalo en WhatsApp');
  } catch (e) { if (e && e.name !== 'AbortError') toast(text); }
}
function tripLine(t) {
  return `<div class="it"><div class="row between"><b>${isEnv(t) ? 'Envío' : 'Viaje'} en ${VEH[t.vehicle_type].toLowerCase()} · ${kmf(t.distance_km)}</b><b>${fx(t.total)}</b></div>
    <p class="mut small">${esc(timeAgo(t.created_at))} · ${PAY[t.payment_method]} · ${t.status === 'cancelado' ? '<span class="bad">Cancelado</span>' : 'Completado'}${t.passenger_rating ? ' · ' + '★'.repeat(t.passenger_rating) : ''}</p></div>`;
}
// Fila de 3 datos (llegada · precio · distancia), como en las apps grandes
const clock = d => { const [h, m] = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Caracas' }).split(':').map(Number); return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' am' : ' pm'); };
const SI = {
  t: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  p: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .9 3 2.1-1.3 1.9-3 1.9c-1.5 0-2.6-.6-3-1.6M12 6.5v11"/></svg>',
  d: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19c4 0 3-7 8-7s4-7 8-7"/><circle cx="4" cy="19" r="1.6" fill="currentColor"/><circle cx="20" cy="5" r="1.6" fill="currentColor"/></svg>'
};
/* Motos y carros activos ahora (solo los totales) */
async function loadAct() {
  const { data, error } = await sb.rpc('active_drivers');
  if (error || !data) return;
  const ch = !S.act || S.act.moto !== data.moto || S.act.carro !== data.carro;
  S.act = data; S.actAt = Date.now();
  if (S.trip && S.trip.status === 'buscando') { const e = $('#bsq-c'); if (e) e.innerHTML = connHTML(S.trip); return; }
  if (ch && S.view === 'p' && !S.trip && !S.done && !panel.querySelector('input:focus,textarea:focus,select:focus')) renderPanel();
}
setInterval(() => { if (S.view === 'p' && (!S.trip || S.trip.status === 'buscando') && !S.done && !document.hidden && S.session) loadAct(); }, 60000);
async function loadPromos() {
  if (!V || !V.loadPromos) return;
  if (await V.loadPromos()) { const e = $('#ppromo'); if (e && S.view === 'p') { e.innerHTML = V.promoHTML(); } }
}
function actHTML(env) {
  const a = S.act; if (!a) return '';
  const n = a.moto + a.carro;
  if (!n) return '<div class="actbar off" role="status"><span class="actdot" aria-hidden="true"></span><span>Ahora mismo no hay conductores conectados. Igual puedes pedir: avisamos apenas se conecte uno.</span></div>';
  return `<div class="actbar" role="status"><span class="actdot" aria-hidden="true"></span><span><b>Activos ahora:</b> 🏍️ ${a.moto} ${a.moto === 1 ? 'moto' : 'motos'} · 🚗 ${a.carro} ${a.carro === 1 ? 'carro' : 'carros'}</span></div>`;
}
function statsHTML() {
  if (S.view !== 'p' || S.done) return '';
  const t = S.trip;
  let price, bs, km, lbl = 'Llegada';
  if (t) { price = t.total; bs = bsf(t.total, t.bs_rate); km = t.distance_km; if (RT.kind === 'pick') lbl = 'Te busca'; }
  else {
    if (!S.origin || !S.dest) return '';
    const q = S.quote, k = distKm(S.origin, S.dest);
    price = q ? q.total : estPrice(S.veh, k) + paxFee(); bs = rate() ? bsf(price, q ? q.bs_rate : rate()) : ''; km = (q && q.distance_km) || RT.km || k;
  }
  const sec = RT.sec, at = sec != null && !(t && t.status === 'buscando') ? new Date(Date.now() + sec * 1000) : null;
  return `<div class="tst" id="tstats">
    <div><span class="st-l">${SI.t}${lbl}</span><b>${at ? clock(at) : '—'}</b><small>${at ? '~' + minTxt(sec) : t && t.status === 'buscando' ? 'Buscando…' : 'Calculando…'}</small></div>
    <div><span class="st-l">${SI.p}${t ? 'Total' : 'Precio estimado'}</span><b>${price != null ? fx(price) : '—'}</b><small>${bs || '&nbsp;'}</small></div>
    <div><span class="st-l">${SI.d}Distancia</span><b>${km ? kmf(km) : '—'}</b><small>${VEH[t ? t.vehicle_type : S.veh]}</small></div></div>`;
}
function etaHTML() {
  const t = S.trip; if (!t) return '';
  const lbl = RT.kind === 'pick' ? (isEnv(t) ? 'El repartidor llega en' : 'Tu conductor llega en') : 'Llegada estimada';
  return `<div class="eta" id="teta"><span aria-hidden="true">${SI.t}</span><div><small>${lbl}:</small><b>${RT.sec != null ? minTxt(RT.sec) + (RT.km != null ? ' · ' + kmf(RT.km) + ' restantes' : '') : 'Calculando…'}</b></div></div>`;
}
function paintStats() { const e = $('#teta'); if (e) { const x = document.createElement('div'); x.innerHTML = etaHTML(); if (x.firstElementChild) e.replaceWith(x.firstElementChild); }
  const el = $('#tstats'); if (!el) return; const t = document.createElement('div'); t.innerHTML = statsHTML(); if (t.firstElementChild) el.replaceWith(t.firstElementChild); }
// Datos de Pago Móvil del conductor: a la vista si se eligió; con un toque si se pidió en efectivo
function payBox(t, d, name) {
  if (t.biz_pays || !d) return '';
  const ok = d.pm_phone && d.pm_bank && d.pm_id, n = esc(first(name) || 'tu conductor'), v = { bank: d.pm_bank, phone: d.pm_phone, id: d.pm_id };
  if (t.payment_method === 'pago_movil') return ok ? pmBox(`Pago Móvil de ${n}`, v, t.total, t.bs_rate, '<p class="mut small">Paga al llegar y muéstrale el comprobante.</p>') : '<p class="note">Pídele al conductor sus datos de Pago Móvil.</p>';
  if (!ok) return '';
  const k = 'pm' + t.id;
  return `<details class="pmalt" data-k="${k}"${(S.pdo || {})[k] ? ' open' : ''}><summary><span><b>¿Prefieres Pago Móvil?</b><small>Toca para ver los datos de ${n}</small></span></summary>${pmBox(`Pago Móvil de ${n}`, v, t.total, t.bs_rate, `<p class="mut small">Lo pediste en ${PAY[t.payment_method].toLowerCase()}. Avísale a ${n} que pagarás por Pago Móvil y muéstrale el comprobante.</p>`)}</details>`;
}
function pHTML() {
  if (S.done) {
    const t = S.done;
    const words = ['Toca una estrella', 'Muy malo', 'Malo', 'Regular', 'Bueno', '¡Excelente!'];
    return `<div class="pad"><div><p class="big">${isEnv(t) ? '¡Pedido entregado!' : '¡Llegaste!'}</p><p class="mut">${t.biz_pays ? 'No pagas nada: el delivery ya se lo pagaste a la tienda.' : `Paga ${fx(t.total)} (${bsf(t.total, t.bs_rate)}) con ${PAY[t.payment_method]}${t.purchase_amount ? ' + la compra (≈ ' + fx(t.purchase_amount) + ')' : ''}.`}</p></div>${payBox(t, t.driverD, t.driverName)}
      <div class="card rate"><div class="drv">${t.driverP ? `<span class="av" aria-hidden="true">${avatarIn(t.driverP)}</span>` : ''}<h3>¿Cómo te fue${t.driverName ? ' con ' + esc(t.driverName.split(' ')[0]) : ''}?</h3></div>
      <div class="stars" role="radiogroup" aria-label="Calificación">${[1, 2, 3, 4, 5].map(n => `<button type="button" role="radio" aria-checked="${n === S.stars}" data-a="star" data-v="${n}" class="${n <= S.stars ? 'on' : ''}" aria-label="${n} ${n === 1 ? 'estrella' : 'estrellas'}">★</button>`).join('')}</div>
      <p class="mut small" aria-live="polite">${words[S.stars]}</p>
      <button type="button" class="btn" data-a="rate" ${S.stars ? '' : 'disabled'}>Enviar calificación</button>
      <button type="button" class="btn3" data-a="skiprate">Ahora no</button></div>${t.driver_id ? `<button type="button" class="amc" data-a="amadd" data-v="${t.driver_id}"><span aria-hidden="true">🤝</span><span><b>Agregar a ${esc(first(t.driverName) || 'tu conductor')} como amigo</b><small>La próxima vez se lo pides directo</small></span><em aria-hidden="true">+</em></button>` : ''}${G ? G.doneCard() : ''}</div>`;
  }
  if (S.trip) {
    const t = S.trip, d = S.tDriver, p = S.tDriverP;
    const head = (isEnv(t) ? {
      buscando: [`Buscando repartidor en ${VEH[t.vehicle_type].toLowerCase()}…`, 'Avisamos a los conductores conectados.'],
      aceptado: ['El repartidor va a recoger tu pedido', 'Te avisamos cuando llegue.'],
      llego: ['El repartidor llegó a recoger', 'Entrégale el pedido o espera que lo compre.'],
      en_viaje: ['Tu envío va en camino', 'Pronto llega a su destino.']
    } : {
      buscando: [`Buscando ${VEH[t.vehicle_type].toLowerCase()} cerca…`, 'Avisamos a los conductores conectados.'],
      aceptado: ['Tu conductor va en camino', 'Te avisamos cuando llegue.'],
      llego: ['¡Tu conductor llegó!', 'Sal a encontrarte con él.'],
      en_viaje: ['Vas en camino', 'Que tengas buen viaje.']
    })[t.status];
    const stages = isEnv(t) ? [['aceptado', 'Repartidor asignado'], ['llego', 'Recogiendo'], ['en_viaje', 'En camino']] : [['aceptado', 'Conductor asignado'], ['llego', 'Llegó por ti'], ['en_viaje', 'En viaje']];
    const si = stages.findIndex(x => x[0] === t.status), pct = { buscando: 6, aceptado: 22, llego: 55, en_viaje: 85 }[t.status] || 6;
    let h = '<div class="pad trkpad">' + (t.status === 'buscando' ? '' : `<div class="live" role="status"><span class="livedot" aria-hidden="true"></span><div><b>Seguimiento en vivo</b><small>${isEnv(t) ? 'Envío' : 'Viaje'} #${t.id} · ${head[0]}</small></div></div>
      <div class="trk"><div class="trk-bar" aria-hidden="true"><i style="width:${pct}%"></i></div><div class="trk-st">${stages.map(([, l], i) => `<span class="${i < si ? 'done' : i === si ? 'on' : ''}">${i < si ? '✓' : i === si ? '●' : '○'} ${l}</span>`).join('')}</div></div>`);
    const rs = t.status === 'buscando' && !t.requested_driver ? rescHTML(t) : ''; h += rs;
    if (!rs && t.status === 'buscando' && !t.requested_driver && tAge(t) >= 180000) h += `<div class="cwarn" role="status"><b>⏳ Está tardando más de lo normal</b><span>Ya les avisamos otra vez a los conductores de ${t.zone === 'sj' ? 'tu zona' : 'Machiques'} y al equipo de MachiGo. Deja la app abierta: te avisamos apenas alguien acepte.</span></div>`;
    if (t.status === 'buscando' && t.requested_driver) {
      const w = S.pickWait && S.pickWait.id === t.requested_driver ? S.pickWait : null;
      pickTimer(t);
      h += `<div class="pickd wait">${w ? `<span class="av" aria-hidden="true">${avatarIn(w)}</span>` : ''}<div><small>🎯 Elegiste a este conductor${t.requested_until ? '' : ' por su QR'}</small><b>Esperando a que ${esc(w ? first(w.full_name) : 'tu conductor')} acepte…</b><span>${t.requested_until ? `Si no acepta en ${minWord(pickMin(t))}, le avisamos a todos los conductores.` : 'Si no responde, pásale el viaje a todos los conductores.'}</span></div></div>
        <button type="button" class="btn3" data-a="release" data-v="${t.id}">Pedir a cualquier conductor</button>`;
    }
    if (d && p) {
      h += `<div class="dcard2" id="drvcard"><span class="av" aria-hidden="true">${avatarIn(p)}</span>
        <div class="dc-t"><b class="dc-n">${esc(p.full_name)}</b><p class="dc-s">${isEnv(t) ? 'Repartidor' : 'Conductor'} · ${esc(d.vehicle_desc)}</p>
        <p class="dc-r"><b>${Number(d.rating || 5).toFixed(1).replace('.', ',')}</b> <span class="dstars" aria-hidden="true">${'★'.repeat(Math.round(+d.rating || 5))}</span></p>
        ${d.rating_count ? `<p class="dc-s">(${d.rating_count} ${d.rating_count === 1 ? 'calificación' : 'calificaciones'})</p>` : ''}${uniBadge(d)}</div></div>
        <div class="dchips"><span class="dchip out">${ICON[d.vehicle_type] || ''}Placa: <b>${esc(d.plate)}</b></span><span class="dchip">${VEH[d.vehicle_type] || ''}: ${esc(d.vehicle_desc)}</span></div>
        ${etaHTML()}${pinHTML(t, p.full_name)}
        <div class="row">${p.phone ? `<a class="btn3 out" href="tel:${esc(p.phone)}"><span aria-hidden="true">📞</span> Contactar</a>` : ''}<button type="button" class="btn acc" data-a="share"><span aria-hidden="true">📤</span> Compartir mi viaje</button></div>
        ${isEnv(t) ? '' : '<button type="button" class="btn3 amt" data-a="amtrip">💬 Avisar a un amigo en el chat</button>'}
        <div class="row wrap2" style="justify-content:center;gap:18px">${p.phone ? `<a class="linkbtn" href="https://wa.me/${phoneDigits(p.phone)}" target="_blank" rel="noopener">💬 Escribir por WhatsApp</a>` : ''}
        ${(t.status === 'aceptado' || t.status === 'llego') && paxHonks().length ? paxHonkCard(t) : ''}
        ${t.status === 'aceptado' || t.status === 'llego' ? `<button type="button" class="linkbtn" data-a="honkmute" aria-pressed="${honkMute}">${honkMute ? '🔈 Activar sonidos del conductor' : '🔇 Silenciar sonidos del conductor'}</button>` : ''}</div>`;
    }
    if (t.status === 'buscando') {
      const cd = canCancel(t) && cdLeft(t) > 0, env = isEnv(t);
      const cancel = canCancel(t) && S.cAsk === t.id + t.status ? cancelAsk(t) : cd ? `<div class="cdbar" aria-hidden="true"><i style="width:${cdLeft(t) / CW * 100}%"></i></div><button type="button" class="btn3 vj-cx" data-a="cancel"><span>Cancelar · <b class="cdn">${Math.ceil(cdLeft(t) / 1000)}</b> s</span></button><p class="mut small">Puedes cancelar libremente si te equivocaste. Después tendrás que decir el motivo.</p>`
        : canCancel(t) ? `<button type="button" class="btn3 vj-cx" data-a="cancel">${lateOk(t) ? 'Retirar búsqueda sin penalización' : env ? 'Cancelar envío' : 'Cancelar viaje'}</button>` : '';
      const n = connHTML(t);
      return vjWait(t, h.replace('<div class="pad trkpad">', '') + `<div class="vj-sum"><div><small>${env ? 'Envío' : 'Vas'} a</small><b>${esc(t.dest_label || 'Punto en el mapa')}</b></div><div><small>${t.biz_pays ? 'Ya pagado a la tienda' : 'Pagas con ' + PAY[t.payment_method]}</small><b>${fx(t.total)}</b> <small>${bsf(t.total, t.bs_rate)}</small></div></div><div id="bsq-c" class="vj-cn">${n}</div>${env ? pkgCard(t) : ''}${chatHTML(t, 'tu conductor', false)}`, cancel);
    }
    if (t.dest_label) h += `<div class="sheet"><div class="dest" style="border:0;padding-bottom:0"><span class="dpin" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg></span><div><small>Destino</small><b>${esc(t.dest_label)}</b></div></div></div>`;
    h += payBox(t, d, p && p.full_name);
    h += chatHTML(t, p ? (p.full_name || '').split(' ')[0] || 'tu conductor' : 'tu conductor', false);
    if (isEnv(t)) h += pkgCard(t);
    h += `<div class="sum"><div><span>${t.biz_pays ? 'Delivery ya pagado a la tienda ✅' : 'Pagas con ' + PAY[t.payment_method]}</span><b>${fx(t.total)}</b></div><div class="mut"><span>En bolívares</span><span>${bsf(t.total, t.bs_rate)}</span></div>${+t.discount ? `<div class="ok"><span>Ahorraste con cupón</span><span>${fx(t.discount)}</span></div>` : ''}</div>`;
    h += `<div class="row">${t.status !== 'buscando' && !(d && p) ? '<button type="button" class="btn3" data-a="share">Compartir viaje</button>' : ''}
      ${t.status === 'en_viaje' ? '<button type="button" class="btn3 danger" data-a="sos">Emergencia</button>'
        : canCancel(t) && cdLeft(t) > 0 ? `<button type="button" class="btn3 danger cdbtn" data-a="cancel">${isEnv(t) ? 'Cancelar envío' : 'Cancelar viaje'} · <b class="cdn">${Math.ceil(cdLeft(t) / 1000)}</b> s</button>`
        : canCancel(t) && lateOk(t) ? '<button type="button" class="btn3 danger" data-a="cancel">Retirar búsqueda</button>'
        : canCancel(t) ? `<button type="button" class="btn3 danger" data-a="cancel">${isEnv(t) ? 'Cancelar envío' : 'Cancelar viaje'}</button>`
        : '<button type="button" class="btn3" disabled aria-disabled="true">🔒 Ya no se puede cancelar</button>'}</div>`;
    if (t.status !== 'en_viaje' && canCancel(t) && cdLeft(t) > 0) h += `<div class="cdbar" aria-hidden="true"><i style="width:${cdLeft(t) / CW * 100}%"></i></div><p class="mut small">Tienes 30 segundos para cancelar libremente si te equivocaste. Después tendrás que explicar el motivo.</p>`;
    else if (t.status !== 'en_viaje' && needWhy(t) && S.cAsk !== t.id + t.status) h += `<p class="mut small">Pasaron los 30 segundos. Si necesitas cancelar, tendrás que explicar el motivo.${t.status === 'buscando' ? ' Si nadie acepta en 10 minutos podrás retirar la búsqueda sin penalización.' : ''}</p>`;
    else if (lateOk(t)) h += '<p class="note">Nadie ha aceptado en 10 minutos. Puedes retirar la búsqueda sin penalización.</p>';
    if (canCancel(t) && S.cAsk === t.id + t.status) h += cancelAsk(t);
    if (S.sos) h += '<p class="bad">Emergencias en Venezuela: llama al 911. Comparte tu viaje con un familiar.</p><a class="btn danger" style="background:var(--bad);color:#fff" href="tel:911">Llamar al 911</a>';
    return h + '</div>';
  }
  chatSync(null);
  if (vjForm()) return vjHTML();
  const km = S.origin && S.dest ? distKm(S.origin, S.dest) : 0;
  const noMoto = !!(S.origin && S.dest && !motoOk(S.origin, S.dest));
  if (noMoto && S.veh === 'moto') S.veh = 'carro';
  const q = S.quote;
  const env = S.svc === 'envio', sOn = !!(PG && PG.on()), sch = PG ? PG.fac() : 1, no = PG ? PG.none() : '';
  let h = `<div class="pad pform"><div class="svc slim" role="group" aria-label="Tipo de servicio">
      <button type="button" data-a="svc" data-v="viaje" aria-pressed="${!env}"><span class="svc-ico v" aria-hidden="true"><i>🏍️</i><em>🚗</em></span><b>Viaje</b><small>Moto o carro</small></button>
      <button type="button" data-a="svc" data-v="envio" aria-pressed="${env}"><span class="svc-ico e" aria-hidden="true"><i>📦</i><em>🍔</em></span><b>Envío o delivery</b><small>Comida, ropa, paquetes</small></button></div>
    ${avisoHTML()}${PG ? PG.cards() : S.act && !(S.act.moto + S.act.carro) ? actHTML(env) : ''}${S.askCasa && S.dest && S.dref && !env ? `<div class="rsc bell" role="status"><h3>🏠 ¿Guardamos «${esc(S.dref)}» como tu casa?</h3><p>La próxima vez la pides con un toque desde el inicio.</p><div class="row"><button type="button" class="btn3" data-a="casano">Ahora no</button><button type="button" class="btn" data-a="savepl" data-v="casa">Sí, guardarla</button></div></div>` : ''}
    <h2 class="steph"><span class="stepn">1</span>${env ? '¿Qué llevamos y a dónde?' : '¿A dónde vamos?'}</h2>
    ${S.origin ? '' : `<p class="mut">${S.locErr ? esc(S.locErr) : 'Buscando tu ubicación…'}</p>`}
    ${routeHTML(env)}
    <div class="row pmark"><button type="button" class="chip" data-a="pick" data-v="origin" aria-pressed="${S.pick === 'origin'}">${PIN} Marcar recogida</button>
    <button type="button" class="chip" data-a="pick" data-v="dest" aria-pressed="${S.pick === 'dest'}">${PIN} Marcar ${env ? 'entrega' : 'destino'}</button></div>
    ${S.dest ? noteField('o', env) + noteField('d', env) : ''}
    ${env ? `<div class="card soft envio"><p style="font-weight:600">¿Qué vamos a llevar?</p>
      <div class="chips">${Object.entries(KIND).map(([k, n]) => `<button type="button" class="chip" data-a="pkind" data-v="${k}" aria-pressed="${S.pkgKind === k}">${n}</button>`).join('')}</div>
      <label>Detalles del pedido o paquete<textarea id="pkgdesc" data-f="pkgDesc" maxlength="200" rows="2" required placeholder="${esc(KIND_PH[S.pkgKind])}">${esc(S.pkgDesc)}</textarea></label>
      <label>¿El repartidor debe comprarlo? Monto aproximado en $ (opcional)<input data-f="purchase" value="${esc(S.purchase)}" type="number" inputmode="decimal" min="0" step="0.5" placeholder="Déjalo vacío si ya está pagado"><small class="mut">Si lo compra el repartidor, podrá escribirte por WhatsApp para confirmar la compra y el pago.</small></label>
      <div class="grid2"><label>Quién recibe (opcional)<input data-f="rcpName" value="${esc(S.rcpName)}" maxlength="80" placeholder="Nombre"></label>
      <label>Teléfono de quien recibe<input data-f="rcpPhone" value="${esc(S.rcpPhone)}" type="tel" maxlength="20" placeholder="0414-1234567"></label></div></div>` : ''}
    ${S.pickD && S.svc === 'viaje' && S.pickD.src !== 'cerca' ? pickHTML() : S.svc === 'viaje' ? amCard('p') : ''}
    <h3 class="steph"><span class="stepn">2</span>${env ? '¿En qué lo llevamos?' : '¿En qué te vas?'}</h3>
    <div class="veh">${['moto', 'carro'].map(v => { const p = km ? estPrice(v, km) * sch + paxFee(v) : null; const f = S.fares.find(x => x.vehicle_type === v); const off = v === 'moto' && noMoto;
      return `<button type="button" data-a="veh" data-v="${v}" aria-pressed="${S.veh === v}" ${off ? 'disabled' : ''}><span class="vh-i ${v}" aria-hidden="true">${v === 'moto' ? '🏍️' : '🚗'}</span><b>${VEH[v]}</b>${S.act ? `<em class="vact${S.act[v] ? '' : ' no'}">${S.act[v] ? '🟢 ' + S.act[v] + (v === 'moto' ? (S.act[v] === 1 ? ' activa' : ' activas') : (S.act[v] === 1 ? ' activo' : ' activos')) : v === 'moto' ? 'Ninguna conectada' : 'Ninguno conectado'}</em>` : ''}<small>${off ? 'Fuera de la zona de moto' : p != null ? '<strong>' + fx(p) + '</strong> ≈ ' + bsf(p, rate()) : f ? 'Desde ' + fx(f.minimum) : ''}</small></button>`; }).join('')}</div>
    ${noMoto ? `<div class="cwarn" role="status">🚗 ${NOMOTO}</div>` : ''}${no || (sOn ? '' : hintHTML(noMoto))}
    ${paxHTML()}
    ${PG ? PG.form() : ''}
    ${sOn ? '' : statsHTML()}
    ${S.history.some(x => x.status === 'completado') || Date.now() >= WELCOME_UNTIL ? '' : !S.code ? `<button type="button" class="welcup" data-a="cupw"><b>🎁 ¿Primer viaje? 25% de descuento</b><span>Toca aquí para usar el cupón <b>${WELCOME}</b></span></button>`
      : S.code === WELCOME && !(q && q.coupon_code) ? `<div class="welcup on" role="status"><b>✓ Cupón ${WELCOME} listo</b><span>Elige a dónde vas y tienes 25% de descuento.</span></div>` : ''}
    ${S.code && q && q.coupon_code ? `<div class="cup"><span>Cupón ${esc(q.coupon_code)} aplicado: −${fx(q.discount)}</span><button type="button" class="btn3" data-a="nocup" style="min-height:38px">Quitar</button></div>` : ''}
    ${S.cupMsg ? `<p class="bad" role="status">${esc(S.cupMsg)}</p>` : ''}
    ${G ? `<div id="mycups" class="list" style="gap:8px">${G.cupChips()}</div>` : ''}
    <div><h3 class="steph" style="margin-bottom:10px"><span class="stepn">3</span>¿Cómo pagas?</h3><div class="payg">${[['efectivo_usd', '💵', 'Dólares', 'Efectivo'], ['efectivo_bs', '💰', 'Bolívares', 'Efectivo'], ['pago_movil', '📱', 'Pago Móvil', 'Desde tu banco']].map(([k, e, n, d]) => `<button type="button" data-a="pay" data-v="${k}" aria-pressed="${S.pay === k}"><span aria-hidden="true">${e}</span><b>${n}</b><small>${d}</small></button>`).join('')}</div></div>
    <details class="pmore" id="pmas"${S.more || S.cupMsg ? ' open' : ''}><summary>Más opciones <small>${[nearOn() ? 'elegir conductor' : '', 'nota', 'cupón'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1')}</small></summary><div class="pmas">
    ${nearHTML()}
    <label>📝 Nota para el ${env ? 'repartidor' : 'conductor'}<input data-f="notes" value="${esc(S.notes)}" maxlength="200" placeholder="${env ? 'Ej. Tocar el timbre, es frágil' : 'Ej. Llevo un bolso, voy con un niño'}"></label>
    <div><label for="cup">🎟️ ¿Tienes un cupón?</label><div class="row" style="margin-top:6px"><input id="cup" data-f="codeInput" value="${esc(S.codeInput)}" placeholder="Ej. BIENVENIDO" autocomplete="off" autocapitalize="characters" maxlength="20" aria-label="Código del cupón"><button type="button" class="btn2" data-a="cup" style="flex:none">Aplicar</button></div></div></div></details>
    ${S.pickD && S.pickD.src === 'cerca' && !S.more ? `<p class="note small">🎯 Se lo pedimos a <b>${esc(S.pickD.full_name || 'el conductor que elegiste')}</b>. Lo cambias en «Más opciones».</p>` : ''}`;
  if (nightPct() && !sOn) h += `<div class="cwarn" role="status"><b>🌙 Tarifa nocturna: +${nightPct()}%</b><span>${esc(nightTxt().replace(/^d/, "D"))} el precio sube un ${nightPct()}%. Ya está incluido en el precio que ves.</span></div>`;
  if (sOn) h += ''; else if (q) h += `<div class="sum"><div><span>Precio (${kmf(q.distance_km)})${q.night ? ` <small class="mut">🌙 +${+q.night_pct}% nocturno, ${nightTxt()}</small>` : ''}</span><span>${fx(q.price - (+q.pax_fee || 0))}</span></div>${+q.pax_fee ? `<div><span>👥 ${S.adults - 1} ${S.adults === 2 ? 'persona adicional' : 'personas adicionales'}</span><span>+${fx(q.pax_fee)}</span></div>` : ''}${+q.discount ? `<div class="ok"><span>Cupón</span><span>−${fx(q.discount)}</span></div>` : ''}<div class="tot"><span>Total</span><span>${fx(q.total)}</span></div>${rate() ? `<div class="mut"><span>En bolívares</span><span>${bsf(q.total, q.bs_rate)}</span></div>` : ''}</div>`;
  else if (S.origin && S.dest) h += '<p class="mut">Calculando precio…</p>';
  const lock = cLock();
  if (lock) h += `<div class="cwarn bad" role="alert"><b>⏸️ Tu cuenta está en pausa</b><span>Cancelaste varios pedidos seguidos. Podrás pedir de nuevo ${esc(lock)}. Si fue un error, escríbele a MachiGo.</span></div>`;
  else if (S.cst && +S.cst.points > 0) h += `<div class="cwarn" role="status"><b>⚠️ Llevas ${S.cst.points} de 3 puntos por cancelar</b><span>Si llegas a 3, no podrás pedir por 24 horas. Pide solo cuando estés listo.</span></div>`;
  let dock;
  if (sOn) dock = PG.dock();
  else if (S.confirm === 'pedir' && !lock) dock = `<div class="cwarn ask" role="alertdialog" aria-label="Confirmar pedido"><b>¿Confirmas tu ${env ? 'envío' : 'viaje'} por ${q ? fx(q.total) : ''}?</b>
    <span>Al confirmar avisamos a los conductores. Tendrás <b>30 segundos para cancelar</b> si te equivocaste; después ya no se puede echar para atrás.</span>${PG ? PG.warn() : ''}
    <div class="row"><button type="button" class="btn3" data-a="pedirno">Volver</button><button type="button" class="btn" data-a="pedirok" style="flex:1.4">Sí, ${env ? 'pedir envío' : 'pedir ' + VEH[S.veh].toLowerCase()}</button></div></div>`;
  else {
    // El botón siempre dice qué falta; al tocarlo te lleva a ese campo
    const what = env ? 'envío en ' + VEH[S.veh].toLowerCase() : VEH[S.veh].toLowerCase();
    const lbl = lock ? 'Cuenta en pausa' : S.busy ? 'Pidiendo…' : !S.origin ? (env ? 'Marca dónde recogemos' : 'Marca dónde te recogen') : !S.dest ? (env ? 'Escribe a dónde lo llevamos' : 'Escribe a dónde vas') : !q ? 'Calculando precio…' : 'Pedir ' + what;
    const go = S.origin && S.dest;
    dock = `${go && q ? `<div class="pd-p"><b>${fx(q.total)}</b><small>${rate() ? bsf(q.total, q.bs_rate) : 'Total'}</small></div>` : ''}<button type="button" class="btn${go ? '' : ' acc'}" data-a="pedir" ${S.busy || lock || (go && !q) ? 'disabled' : ''}>${lbl}</button>`;
  }
  h += `${R ? R.card('pasajero') : ''}${G ? `<div id="rwbar">${G.bar()}</div>` : ''}`;
  if (V && V.promoHTML) h += `<div id="ppromo">${V.promoHTML()}</div>`;
  // El botón solo se anima cuando cambia de verdad (precio o texto), no en cada repintado
  const dk = sOn ? 'sch' : q && S.dest ? q.total + S.veh : String(!!S.dest) + !!S.confirm, neu = S._dk !== dk; S._dk = dk;
  return h + `</div><div class="pdock${neu ? ' neu' : ''}${q && S.dest && !S.confirm ? ' rdy' : ''}">${dock}</div>`;
}
/* ================= Viajar por pasos: mapa arriba y una hoja abajo que cambia ================= */
const LS_VT = LS_SAVED.split('-')[0] + '-vertiendas';
let vjShops = localStorage.getItem(LS_VT) !== '0', vjPrev = '';
const vjForm = () => S.view === 'p' && !S.trip && !S.done && S.svc !== 'envio';
const vjWaitOn = () => S.view === 'p' && !!S.trip && S.trip.status === 'buscando';
const vjOn = () => !!S.session && !S.recovery && (vjForm() || vjWaitOn());
const vjI = (d, z = 22) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const VJ = { home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z', rep: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5', pin: 'M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21ZM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z', map: 'm3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2ZM9 4v14M15 6v14', back: 'M15 5l-7 7 7 7',
  s: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4', cal: 'M5 6h14v14H5ZM5 11h14M9 3v4M15 3v4', cash: 'M3 7h18v11H3ZM12 15a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z', edit: 'M4 20l1-5L16 4l4 4L9 19ZM14 6l4 4', dn: 'M6 9l6 6 6-6', store: 'M4 10h16M5 10v10h14V10M4 10l2-6h12l2 6M10 20v-6h4v6', ok: 'M5 12l5 5 9-10', cam: 'M4 8h4l2-3h4l2 3h4v11H4ZM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', tel: 'M7 2h10v20H7ZM11 18h2' };
const vjRow = (at, i, b, x, e = '') => `<button type="button" class="vj-li" ${at}><span class="vj-ic">${vjI(VJ[i])}</span><span><b>${b}</b>${x ? `<small>${x}</small>` : ''}</span>${e ? `<em>${e}</em>` : ''}</button>`;
function vjStep() {
  if (!S.dest && ['w', 'p', 'd'].includes(S.vj)) S.vj = '';
  if (S.vj === 't' && !S.vjb) S.vj = '';
  return S.vj || (S.dest && !S.origin ? 'r' : S.confirm === 'pedir' && S.dest && S.quote ? 'c' : S.dest ? 'b' : 'a');
}
function vjList() {
  const c = saved().casa, w = saved().trabajo, t = lastTrip(), far = ll => !S.origin || distKm(S.origin, ll) > 0.1;
  const pr = (v, ll) => { const p = S.origin ? estPrice(v, distKm(S.origin, ll), 'viaje') : null; return p == null ? '' : fx(p); }, lv = t && t.vehicle_type || 'moto';
  const seen = [c && c.n, w && w.n, t && t.dest_label], rec = lsGet(LS_RECENT, []).map((x, i) => [x, i]).filter(([x]) => x.ll && !seen.includes(x.n) && far(x.ll)).slice(0, 3);
  return (c ? far(c.ll) ? vjRow('data-a="hcasa"', 'home', 'Llévame a casa', esc(c.n || ''), pr(lv, c.ll)) : '' : S.history.length ? vjRow('data-a="hcasa"', 'home', 'Guardar mi casa', 'Y la próxima vez la pides con un toque') : '')
    + (t && far([t.dest_lat, t.dest_lng]) ? vjRow('data-a="hlast"', 'rep', esc(t.dest_label), 'Tu último viaje', pr(lv, [t.dest_lat, t.dest_lng])) : '')
    + rec.map(([x, i]) => vjRow(`data-a="vjrec" data-v="${i}"`, 'pin', esc(x.n), esc(x.k || 'Lo buscaste hace poco'))).join('')
    + (PG && !PG.on() ? vjRow('data-pg="home"', 'cal', 'Programar un viaje', 'Para más tarde o para la madrugada') : '');
}
const vjPay = () => ({ efectivo_usd: 'Efectivo $', efectivo_bs: 'Efectivo Bs', pago_movil: 'Pago Móvil' })[S.pay] || PAY[S.pay];
function vjHTML() {
  const km = S.origin && S.dest ? distKm(S.origin, S.dest) : 0, noMoto = !!(km && !motoOk(S.origin, S.dest));
  if (noMoto && S.veh === 'moto') S.veh = 'carro';
  const k = vjStep(), q = S.quote, sOn = !!(PG && PG.on()), sch = PG ? PG.fac() : 1, lock = cLock(), v = VEH[S.veh].toLowerCase(), act = S.act;
  if (S.origin) noteField('o', false); // recupera la referencia guardada de esta casa
  const none = !!(act && !act[S.veh] && !sOn && !pickOn()), tot = q ? +q.total : null;
  if (sOn && k !== 'w') PG.form(); // mantiene al día el precio del viaje programado
  const note = (S.onote || '').trim();
  let h = '', dock = '';
  const top = k === 'a' ? `<button type="button" class="vj-rc one" data-a="vj" data-v="r"><i class="o"></i><b>${S.origin ? 'Te buscan en ' + esc(S.oref || 'tu ubicación') : esc(S.locErr ? 'Marca dónde te recogen' : 'Buscando tu ubicación…')}</b><em>Cambiar</em></button>`
    : k === 'm' || k === 't' ? '' : `<button type="button" class="vj-bk" data-a="${k === 'b' ? 'vjout' : 'vj'}" data-v="" aria-label="Volver">${vjI(VJ.back)}</button><button type="button" class="vj-rc" data-a="vj" data-v="r" aria-label="Cambiar la ruta"><i class="o"></i><span>${esc(S.oref || (S.origin ? 'Tu ubicación' : 'Marca dónde te recogen'))}</span><i class="d"></i><b>${esc(S.dref || 'Punto en el mapa')}</b><em>${km ? kmf(RT.km && RT.kind === 'prev' ? RT.km : km) : ''}</em></button>`;
  if (k === 'a') {
    h = `<div class="svc slim" role="group" aria-label="Tipo de servicio"><button type="button" data-a="svc" data-v="viaje" aria-pressed="true"><b>Viaje</b></button><button type="button" data-a="svc" data-v="envio" aria-pressed="false"><b>Envío o delivery</b></button></div>
      ${avisoHTML()}${PG ? PG.cards() : ''}<h2>${S.askCasa ? '¿Dónde queda tu casa?' : '¿A dónde vas?'}</h2>
      <div class="vj-q">${vjI(VJ.s)}<div class="sbox"><input id="q-d" data-q="d" value="" placeholder="Hospital, calle, tienda…" maxlength="120" autocomplete="off" autocapitalize="sentences" enterkeyhint="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sug-d" aria-label="A dónde vas"><div class="sug" id="sug-d" role="listbox" hidden></div></div><button type="button" data-a="vj" data-v="m" aria-label="Marcar en el mapa">${vjI(VJ.map)}</button></div>
      <div class="vj-ls">${S.askCasa ? '' : vjList()}</div>${S.pickD ? pickHTML() : ''}${R ? R.card('pasajero') : ''}${G ? `<div id="rwbar">${G.bar()}</div>` : ''}${V && V.promoHTML ? `<div id="ppromo">${V.promoHTML()}</div>` : ''}`;
  } else if (k === 'r') {
    h = `<h2>Tu ruta</h2>${S.origin ? '' : `<p class="mut">${S.locErr ? esc(S.locErr) : 'Buscando tu ubicación…'}</p>`}${routeHTML(false)}
      <div class="row pmark"><button type="button" class="chip" data-a="pick" data-v="origin">${PIN} Marcar recogida</button><button type="button" class="chip" data-a="pick" data-v="dest">${PIN} Marcar destino</button></div>`;
    dock = '<button type="button" class="btn" data-a="vj" data-v="">Listo</button>';
  } else if (k === 'm') {
    h = `<h2>Toca el mapa</h2><p class="mut">${S.pick === 'origin' ? 'Justo donde te van a recoger.' : 'Justo a donde vas.'} Puedes moverlo y acercarlo con los dedos.</p>`;
    dock = '<button type="button" class="btn3" data-a="vj" data-v="">Volver</button>';
  } else if (k === 't') {
    const x = S.vjb;
    h = `<div class="vj-st">${vjLogo(x)}<div><h2>${esc(x.name)}</h2><p class="mut">${esc(bizCat(x)[1])} · en la Vitrina${S.origin ? ' · a ' + kmf(distKm(S.origin, [x.lat, x.lng])) : ''}</p></div></div>`;
    dock = '<button type="button" class="btn3" data-a="vjshop">Ver tienda</button><button type="button" class="btn" data-a="vjgo">Ir aquí</button>';
    h += '<button type="button" class="linkbtn" data-a="vj" data-v="">Volver al mapa</button>';
  } else if (k === 'b') {
    const car = x => { const p = km ? (x === S.veh && tot != null && !sOn ? tot : estPrice(x, km) * sch + paxFee(x)) : null, off = x === 'moto' && noMoto, n = act ? act[x] : null, f = x === 'moto';
      return `<button type="button" class="vj-v${off || n === 0 ? ' off' : ''}" data-a="veh" data-v="${x}" aria-pressed="${S.veh === x}" ${off ? 'disabled' : ''}><span class="vj-im" aria-hidden="true">${f ? ART.bike : CARART}</span><span><b>${VEH[x]}</b><small class="${n && !off ? 'on' : ''}">${off ? 'Fuera de la zona de moto' : n == null ? '' : n ? `${n} ${f ? (n === 1 ? 'conectada' : 'conectadas') : (n === 1 ? 'conectado' : 'conectados')}` : f ? 'Ninguna conectada' : 'Ninguno conectado'}</small></span><span class="vj-pr"><b>${off || p == null ? '' : fx(p)}</b><small>${off || p == null || !rate() ? '' : bsf(p, rate())}</small></span></button>`; };
    const op = (x, i, l, t, on) => `<button type="button" data-a="vj" data-v="${x}"${on ? ` class="${on}"` : ''}><span class="oi">${vjI(VJ[i], 19)}</span><span class="ch">${vjI(VJ.dn, 19)}</span><small>${l}</small><b>${esc(t)}</b></button>`;
    const inf = [!sOn && q && +q.discount ? `Cupón ${esc(q.coupon_code)}: −${fx(q.discount)}` : '', !sOn && nightPct() ? `Incluye la tarifa nocturna (+${nightPct()}%)` : '', paxOn() && paxFee() ? `Incluye ${S.adults - 1} ${S.adults === 2 ? 'persona adicional' : 'personas adicionales'}` : ''].filter(Boolean);
    const np = paxOn() ? S.adults + S.kids : 1;
    h = `${S.askCasa && S.dref ? `<div class="rsc bell" role="status"><h3>¿Guardamos «${esc(S.dref)}» como tu casa?</h3><div class="row"><button type="button" class="btn3" data-a="casano">Ahora no</button><button type="button" class="btn" data-a="savepl" data-v="casa">Sí, guardarla</button></div></div>` : ''}
      ${none ? `<p class="vj-tip" role="status"><b>Ahora no hay ${S.veh === 'moto' ? 'motos conectadas' : 'carros conectados'}.</b> ${act[S.veh === 'moto' ? 'carro' : 'moto'] && !(S.veh === 'carro' && (np > 1 || noMoto)) ? `Vete en ${S.veh === 'moto' ? 'carro' : 'moto'} o prográmalo` : 'Prográmalo'} para más tarde.</p>` : ''}
      <div class="vj-vs">${car('moto')}${car('carro')}</div>${noMoto ? `<p class="mut small">${NOMOTO}</p>` : ''}
      ${S.pickD ? `<p class="note small">Se lo pedimos a <b>${esc(S.pickD.full_name || 'el conductor que elegiste')}</b>. Lo cambias en Detalles.</p>` : ''}
      ${inf.length ? `<p class="vj-inf">${inf.join(' · ')}</p>` : ''}${S.cupMsg ? `<p class="bad small" role="status">${esc(S.cupMsg)}</p>` : ''}
      ${!sOn && !S.code && !S.history.some(x => x.status === 'completado') && Date.now() < WELCOME_UNTIL ? `<button type="button" class="linkbtn" data-a="cupw">¿Primer viaje? Usa ${WELCOME}: 25% menos</button>` : ''}
      <div class="vj-op">${op('w', 'cal', 'Cuándo', sOn ? PG.lbl() : 'Ahora', sOn ? 'set' : '')}${op('p', 'cash', 'Pagas con', vjPay())}${op('d', 'edit', 'Detalles', !note ? 'Falta tu casa' : np > 1 ? np + ' personas' : 'Listos', note ? 'set' : 'fal')}</div>
      ${lock ? `<div class="cwarn bad" role="alert"><b>⏸️ Tu cuenta está en pausa</b><span>Cancelaste varios pedidos seguidos. Podrás pedir de nuevo ${esc(lock)}. Si fue un error, escríbele a MachiGo.</span></div>` : S.cst && +S.cst.points > 0 ? `<p class="vj-tip"><b>Llevas ${S.cst.points} de 3 puntos por cancelar.</b> Si llegas a 3, no podrás pedir por 24 horas.</p>` : ''}`;
    dock = sOn ? PG.dock() : none && !lock ? `<button type="button" class="btn3" data-a="pedir" ${q ? '' : 'disabled'}>Pedir igual</button><button type="button" class="btn acc" data-pg="later">Programar</button>`
      : `<button type="button" class="btn vj-go" data-a="pedir" ${S.busy || lock || !q ? 'disabled' : ''}><span>${lock ? 'Cuenta en pausa' : S.busy ? 'Pidiendo…' : !q ? 'Calculando precio…' : 'Pedir ' + v}</span>${q && !lock ? `<b>${fx(q.total)}</b>` : ''}</button>`;
  } else if (k === 'w') {
    h = `<h2>¿Para cuándo?</h2>${PG ? PG.form() : ''}${sOn ? '' : '<p class="mut">Les avisamos ya mismo a los conductores conectados.</p>'}`;
    dock = sOn ? PG.dock() : '<button type="button" class="btn" data-a="vj" data-v="">Listo</button>';
  } else if (k === 'p') {
    h = `<h2>¿Cómo pagas?</h2><div class="vj-ls">${[['efectivo_usd', 'cash', 'Efectivo en dólares', 'Le pagas al conductor al llegar'], ['efectivo_bs', 'cash', 'Efectivo en bolívares', 'Le pagas al conductor al llegar'], ['pago_movil', 'tel', 'Pago Móvil', 'Desde tu banco, al llegar']].map(([p, i, b, x]) => vjRow(`data-a="pay" data-v="${p}" aria-pressed="${S.pay === p}"`, i, b, x, S.pay === p ? vjI(VJ.ok) : '')).join('')}</div>`;
  } else if (k === 'd') {
    h = `<h2>Detalles del viaje</h2>${noteField('o', false)}${noteField('d', false)}${paxHTML()}
      <label><span>Nota para el conductor <small class="mut">(opcional)</small></span><input id="vjnote" data-f="notes" value="${esc(S.notes)}" maxlength="200" placeholder="Ej. Llevo un bolso, voy con un niño"></label>
      ${sOn ? '' : `<div><label for="cup">¿Tienes un cupón?</label><div class="row" style="margin-top:6px"><input id="cup" data-f="codeInput" value="${esc(S.codeInput)}" placeholder="Ej. BIENVENIDO" autocomplete="off" autocapitalize="characters" maxlength="20" aria-label="Código del cupón"><button type="button" class="btn2" data-a="cup" style="flex:none">Aplicar</button></div>${S.code && q && q.coupon_code ? `<div class="cup" style="margin-top:8px"><span>Cupón ${esc(q.coupon_code)} aplicado: −${fx(q.discount)}</span><button type="button" class="btn3" data-a="nocup" style="min-height:38px">Quitar</button></div>` : ''}${S.cupMsg ? `<p class="bad small" role="status">${esc(S.cupMsg)}</p>` : ''}${G ? `<div id="mycups" class="list" style="gap:8px">${G.cupChips()}</div>` : ''}</div>`}
      ${S.pickD && S.pickD.src !== 'cerca' ? pickHTML() : amCard('p')}${sOn ? '' : nearHTML()}`;
    dock = '<button type="button" class="btn" data-a="vj" data-v="ok">Listo</button>';
  } else {
    const av = S.profile && S.profile.avatar_url, dt = [['Vas a', esc(S.dref || 'Punto en el mapa')], ['Te buscan en', esc(note || S.oref)], ['Pagas', `${fx(q.total)} · ${vjPay()}`], paxOn() && S.adults + S.kids > 1 ? ['Van', S.adults + S.kids + ' personas'] : 0, S.pickD ? ['Conductor', esc(S.pickD.full_name || 'El que elegiste')] : 0].filter(Boolean);
    h = `<div role="alertdialog" aria-label="Confirmar viaje"><h2>¿Pedimos tu ${v}?</h2><dl class="vj-dl">${dt.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></div>
      <div class="vj-me"><span class="av" aria-hidden="true">${avatarIn(S.profile)}</span><p>${av ? 'El conductor verá <b>tu foto</b>, tu nombre y dónde estás.' : 'El conductor verá tu nombre y dónde estás. <b>Con tu foto te reconoce más rápido.</b>'}</p>${av ? '' : `<label class="btn3 file">${S.avBusy ? 'Subiendo…' : 'Subir foto'}<input type="file" accept="image/*" data-up="avatar" ${S.avBusy ? 'disabled' : ''} aria-label="Elegir foto de perfil"></label>`}</div>
      <p class="mut small">Tendrás 30 segundos para cancelar si te equivocaste.${PG && PG.warn() ? ` <b>Ahora no hay ${S.veh === 'moto' ? 'motos conectadas' : 'carros conectados'}: puede que nadie responda.</b>` : ''}</p>`;
    dock = `<button type="button" class="btn3" data-a="pedirno">Volver</button><button type="button" class="btn" data-a="pedirok" style="flex:1.8" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Pidiendo…' : 'Sí, pedir ' + v}</button>`;
  }
  const fab = 'abt'.includes(k) ? vjFab() : '';
  return `<div class="vj-top">${top}</div><div class="vj-bt">${fab}<div class="pad vjs${k === vjPrev ? '' : ' in'}" data-k="${k}"><div class="vj-c">${h}</div>${dock ? `<div class="pdock">${dock}</div>` : ''}</div></div>`;
}
const vjFab = () => `<button type="button" class="vj-fab" data-a="vjshops" aria-pressed="${vjShops}">${vjI(VJ.store, 20)}Tiendas<i></i></button>`;
const vjLogo = x => `<span class="vj-lg">${x.logo_url && window.MGPC ? `<img src="${esc(window.MGPC.tn(x.logo_url))}" alt="" decoding="async">` : bizCat(x)[0]}</span>`;
function vjWait(t, extra, cancel) {
  const env = isEnv(t), w = t.requested_driver && S.pickWait && S.pickWait.id === t.requested_driver ? first(S.pickWait.full_name) : '';
  searchHTML(t); // enciende el reloj
  return `<div class="vj-bt"><div class="pad vjs wait${vjPrev === 'f' ? '' : ' in'}" data-k="f"><div class="vj-c"><div class="vj-wh" role="status"><div><h2>${t.requested_driver ? `Le avisamos a ${esc(w || 'tu conductor')}` : `Buscando tu ${env ? 'repartidor' : VEH[t.vehicle_type].toLowerCase()}`}</h2><p class="mut">Deja la app abierta: suena apenas alguien acepte.</p></div><div class="vj-tm"><b id="bsq-t" aria-live="off">${waitTxt(t)}</b><small>esperando</small></div></div>
    ${cancel}${extra}</div></div></div>`;
}
// Clases, alto de la hoja y sitio del mapa. Se llama antes de encuadrar y en cada repintado
function vjSync() {
  const on = vjOn() || CD.on(), b = document.body, w = panel.querySelector('.vjs'), k = on && w ? w.dataset.k : '', was = b.classList.contains('vj'), wb = b.classList.contains('vjb'), x = !!k && k[0] === 'x', wx = b.classList.contains('cd');
  b.classList.toggle('vj', !!k); b.classList.toggle('vjb', !!k && !x && !'af'.includes(k)); b.classList.toggle('cd', x); if (!k || k !== 'a') b.classList.remove('vjf');
  if (map && (was !== !!k || wx !== x || wb !== b.classList.contains('vjb'))) { map.invalidateSize({ pan: false }); map.setView(map.getCenter(), map.getZoom(), { animate: false }); map.fire('move'); map.fire('moveend'); lastFit = ''; }
  if (k) { const e = panel.querySelector('.vj-bt'); b.style.setProperty('--vs', Math.round(innerHeight - e.querySelector('.vjs').getBoundingClientRect().top) + 'px'); if (map && vjPrev !== k && 'abtf'.includes(k)) bizKey = ''; }
  vjPrev = k;
}
function vjPad() {
  const r = mapwrap.getBoundingClientRect(), vs = parseInt(document.body.style.getPropertyValue('--vs')) || 300, t = panel.querySelector('.vj-top'), a = t && t.offsetHeight ? t.getBoundingClientRect().bottom - r.top : 0;
  const bot = Math.min(vs, r.height - a - 150) - (innerHeight - r.bottom);
  return { paddingTopLeft: [48, a + 64], paddingBottomRight: [48, Math.max(20, bot + 26)], maxZoom: drvIdle() && vjShops && 'wo'.includes(CD.mode()) ? 15 : 16, animate: false }; // el conductor sin viaje ve más tiendas alrededor
}
// Pin con la foto (o las iniciales) de la persona
function faceMk(key, ll, p, title) {
  if (!ll) { setMarker(key, null); return; }
  const html = `<div class="fpin"><span>${avatarIn(p && p.full_name ? p : { full_name: title })}</span></div>`, m = mk[key];
  if (m && m._h === html) { m.setLatLng(ll); return; }
  if (m) { map.removeLayer(m); delete mk[key]; }
  mk[key] = L.marker(ll, { icon: L.divIcon({ className: '', html, iconSize: [52, 62], iconAnchor: [26, 60] }), title: title || '', keyboard: false, zIndexOffset: 700 }).addTo(map); mk[key]._h = html;
}
panel.addEventListener('focusin', e => { if (e.target.id === 'q-d' && panel.querySelector('.vjs[data-k=a]')) document.body.classList.add('vjf'); });
panel.addEventListener('focusout', e => { if (e.target.id === 'q-d') setTimeout(() => { const x = document.activeElement; if (!x || x.id !== 'q-d') { document.body.classList.remove('vjf'); } }, 220); });
/* ================= Inicio y Perfil ================= */
const NAVI = {
  h: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3z"/></svg>',
  p: '<svg width="26" height="24" viewBox="0 0 26 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="16.5" r="3.5"/><circle cx="20.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 10 9h6l4.5 7.5M14 5h3l2 4M9 12h7"/></svg>',
  v: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  d: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v6.5M4.5 16.5l5.4-3M19.5 16.5l-5.4-3"/></svg>',
  u: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4.2"/><path d="M3.5 21a8.5 8.5 0 0 1 17 0z"/></svg>'
};
const theme = () => { try { const t = localStorage.getItem('mg_theme'); return t === 'light' || t === 'dark' ? t : 'auto'; } catch (e) { return 'auto'; } };
function paintNav() {
  if (!S.session) return;
  const t = [['h', 'Inicio'], ['p', 'Viajar'], ['v', 'Comprar']];
  if (S.driver) t.push(['d', 'Conducir']);
  t.push(['u', 'Perfil']);
  const n = V && V.cartN ? V.cartN() : 0;
  tabsEl.innerHTML = t.map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="${S.view === k || (k === 'u' && S.view === 'a') || ((S.view === 'g' || S.view === 't') && k === (['h', 'p'].includes(S.from) ? S.from : 'u'))}">${NAVI[k]}<span>${l}</span></button>`).join('');
  const cn = $('#hcartn'); cn.hidden = !n; cn.textContent = n; $('#hcart').setAttribute('aria-label', n ? `Carrito: ${n} producto${n === 1 ? '' : 's'}` : 'Carrito vacío');
  $('#hav').innerHTML = avatarIn(S.profile);
}
function setTheme(t) {
  try { if (t === 'auto') localStorage.removeItem('mg_theme'); else localStorage.setItem('mg_theme', t); } catch (e) { /* sin almacenamiento */ }
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}
const welcomeOn = () => !S.history.some(x => x.status === 'completado') && Date.now() < WELCOME_UNTIL;
function inflHome() {
  const x = S.infl;
  if (!x) return S.inflApp && S.inflApp.status === 'pendiente' ? `<button type="button" class="ticket" data-a="goview" data-v="u"><span class="tk-ico" aria-hidden="true">⭐</span><span><b>Solicitud de influencer en revisión</b><small>Te avisamos cuando la aprobemos</small></span><span class="chev" aria-hidden="true">›</span></button>` : '';
  const owed = Math.max(0, Number(x.earned) - Number(x.paid)), wait = Math.max(0, x.referred - x.qualified);
  return `<button type="button" class="ihome" data-a="goview" data-v="u" aria-label="Ver mi progreso de influencer">
    <div class="ih-top"><span>⭐ Tu código <b>${esc(x.code)}</b>${x.active ? '' : ' · pausado'}</span><span class="chev" aria-hidden="true">›</span></div>
    <div class="ih-st"><div><b>${x.referred}</b><small>Usaron tu código</small></div><div><b>${wait}</b><small>En camino</small></div><div><b>${x.qualified}</b><small>Ya cuentan</small></div><div class="hl"><b>${fx(owed)}</b><small>Por cobrar</small></div></div>
    ${wait ? `<p class="small">${wait === 1 ? '1 persona va' : wait + ' personas van'} en camino: ganas ${fx(x.reward)} cuando cada una complete ${x.trips} viajes.</p>` : x.referred ? '' : '<p class="small">Comparte tu código: quien lo use tiene ' + Number(x.discount) + '% en su primer viaje.</p>'}
  </button>`;
}
// Accesos con dibujo propio (iguales en todos los teléfonos)
const TILE = {
  bag: '<svg viewBox="0 0 64 64"><path d="M22 24v-6a10 10 0 0 1 20 0v6" fill="none" stroke="#7A2E0E" stroke-width="4" stroke-linecap="round"/><path d="M11 21h42l4 36a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4z" fill="#fff"/><path d="M11 21h42l1.200 11H9.800z" fill="#FFE3B0"/><path d="M22 40q10 11 20 0" fill="none" stroke="#EA6A12" stroke-width="4.500" stroke-linecap="round"/><circle cx="22" cy="27" r="2.600" fill="#7A2E0E"/><circle cx="42" cy="27" r="2.600" fill="#7A2E0E"/></svg>',
  box: '<svg viewBox="0 0 64 64"><path d="M32 6 58 18v28L32 60 6 46V18z" fill="#E9B872"/><path d="M32 32 58 18v28L32 60z" fill="#C98F45"/><path d="M32 6 58 18 32 32 6 18z" fill="#F8D9A4"/><path d="M19 12l26 13v11l-7 3.500V28L12 15z" fill="#fff"/><path d="M12 40l9 5v5l-9-5z" fill="#065F46"/></svg>',
  bus: '<svg viewBox="0 0 64 64"><rect x="4" y="12" width="56" height="38" rx="9" fill="#fff"/><path d="M4 34h56v8H4z" fill="#FBBF24"/><rect x="9" y="18" width="12" height="13" rx="3" fill="#7CC4F5"/><rect x="24" y="18" width="12" height="13" rx="3" fill="#7CC4F5"/><path d="M39 18h11q5 0 5 5v8H39z" fill="#A9DBFA"/><circle cx="18" cy="50" r="7" fill="#1B2A3A"/><circle cx="46" cy="50" r="7" fill="#1B2A3A"/><circle cx="18" cy="50" r="2.800" fill="#CBD5DD"/><circle cx="46" cy="50" r="2.800" fill="#CBD5DD"/></svg>'
};
// Escena de Inicio: el mismo repartidor de la entrada, con el cielo de la hora que es
function heroHTML(h, txt) {
  const sky = h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night', first = !S.hscIn; S.hscIn = true;
  return `<div class="hsc ${sky}${ART.fest ? ' fest' : ''}${first ? ' in' : ''}" style="--t:-${Math.round(performance.now() % 60000)}ms"><div class="hs-a" aria-hidden="true">${sky === 'night' ? ART.st : ''}<i class="hs-o"></i>${sky === 'night' ? '' : '<i class="hs-c"></i><i class="hs-c b"></i>'}${ART.mt}${ART.town}<div class="hs-r"><i></i></div><div class="hs-b">${ART.bike}</div></div><div class="hs-t">${txt}</div></div>`;
}
// Pedir con un toque: casa y último viaje, con el precio si ya sabemos dónde está la persona
const lastTrip = () => { const c = saved().casa, L = S.history.filter(x => x.service !== 'envio' && x.dest_label && x.dest_lat != null && !(c && distKm(c.ll, [x.dest_lat, x.dest_lng]) < 0.08)); return L.find(x => x.status === 'completado') || L[0]; };
const HI = { s: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4', go: 'M5 12h14M13 6l6 6-6 6', home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z', rep: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5', clk: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2', work: 'M4 8h16v11H4ZM9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2', back: 'M15 5l-7 7 7 7' };
const hi = (k, z = 22) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${HI[k]}"/></svg>`;
// Precio aproximado hasta un punto, si ya sabemos dónde está la persona
const nearPr = (v, ll) => { if (!S.origin || !ll) return null; const k = distKm(S.origin, ll); return k > 0.1 ? estPrice(v, k, 'viaje') : null; };
function quickHTML() {
  const sv = saved(), t = lastTrip(), lv = (t && t.vehicle_type) || 'moto', here = x => x && S.origin && distKm(S.origin, x.ll) < 0.1;
  const sub = (v, ll) => { const p = nearPr(v, ll); return `${VEH[v]}${p == null ? '' : ' ≈ ' + fx(p)}`; };
  const pill = (a, i, b, x) => `<button type="button" ${a}><span>${hi(i)}</span><span><b>${b}</b><small>${x}</small></span></button>`;
  return `<div class="hq-r">${sv.casa ? here(sv.casa) ? '' : pill('data-a="hcasa"', 'home', 'Casa', sub(lv, sv.casa.ll)) : pill('data-a="hcasa"', 'home', 'Guardar mi casa', 'La próxima, un toque')}${sv.trabajo && !here(sv.trabajo) ? pill('data-a="htrab"', 'work', 'Trabajo', sub(lv, sv.trabajo.ll)) : ''}${t ? pill('data-a="hlast"', 'rep', esc(t.dest_label), sub(lv, [t.dest_lat, t.dest_lng])) : ''}${PG ? pill('data-pg="home"', 'clk', 'Programar', 'Para más tarde') : ''}</div>`;
}
// Viaje o envío en curso: de primero en Inicio, con lo que falta
function hliveTrip() {
  const t = S.trip; if (!t) return '';
  const d = S.tDriver, p = S.tDriverP, env = isEnv(t), sr = t.status === 'buscando', to = t.status === 'en_viaje' ? [t.dest_lat, t.dest_lng] : oAt(t);
  const fresh = d && d.lat != null && d.location_at && Date.now() - Date.parse(d.location_at) < 18e4, km = fresh && to[0] != null && t.status !== 'llego' ? distKm([d.lat, d.lng], to) : null;
  const pct = t.status === 'en_viaje' && km != null && t.distance_km ? Math.max(12, Math.min(96, 100 - km / t.distance_km * 100)) : { aceptado: 30, llego: 55, en_viaje: 70 }[t.status] || 8;
  const tx = sr ? 'Buscando' : t.status === 'llego' ? 'Llegó' : km != null ? '~' + minTxt(Math.max(60, km / 22 * 3600)) : 'En camino';
  return `<div class="r">${p ? `<span class="av" aria-hidden="true">${avatarIn(p)}</span>` : ''}<span><b>${sr ? esc(t.dest_label || 'Tu ' + (env ? 'envío' : 'viaje')) : esc((p && p.full_name) || (env ? 'Tu repartidor' : 'Tu conductor'))}</b><small>${sr ? 'Avisamos a los conductores' : d ? esc(d.vehicle_desc || VEH[t.vehicle_type]) + (d.plate ? ', ' + esc(d.plate) : '') : VEH[t.vehicle_type]}</small></span><span class="t">${tx}</span></div>
    <div class="bar${sr ? ' s' : ''}" aria-hidden="true"><i style="width:${Math.round(pct)}%"></i></div>
    <div class="two${sr || env ? ' one' : ''}"><button type="button" class="hv-go" data-a="goview" data-v="p">${sr ? 'Ver mi pedido' : 'Ver en el mapa'}</button>${sr || env ? '' : '<button type="button" class="hv-go l" data-a="amtrip">Avisar a alguien</button>'}</div>`;
}
const tripTtl = t => t.status === 'buscando' ? [`Buscando tu ${isEnv(t) ? 'repartidor' : t.vehicle_type}`, 'Te avisamos apenas alguien acepte'] : t.status === 'aceptado' ? [isEnv(t) ? 'Van por tu pedido' : 'Ya van por ti', 'Te avisamos cuando llegue'] : t.status === 'llego' ? ['Ya llegó', isEnv(t) ? 'Está recogiendo tu pedido' : 'Tu conductor te espera'] : [isEnv(t) ? 'Tu envío va en camino' : 'Vas en camino', t.dest_label ? 'A ' + esc(t.dest_label) : 'Buen viaje'];
let hvK = '';
function paintHv() { // solo se cambia la tarjeta: la pantalla no se vuelve a pintar
  if (S.view !== 'h') return; const e = $('#hvl'), k = S.trip ? S.trip.id + S.trip.status : '';
  if (!e !== !S.trip || (e && e.dataset.k !== k)) { render(); return; } if (!e) return;
  const x = hliveTrip(); if (x !== hvK) { hvK = x; e.innerHTML = x; }
}
/* Un solo buscador: sitios, tiendas y productos juntos */
function homeFind() {
  if ($('#hfind')) return; const prev = document.activeElement, el = document.createElement('div'); let seq = 0, tm = 0, web = [], shop = null, busy = false, q = '';
  el.id = 'hfind'; el.className = 'hf'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Buscar');
  el.innerHTML = `<div class="hf-h"><button type="button" data-f="x" aria-label="Volver">${hi('back', 24)}</button><input id="hfq" type="search" placeholder="Sitio, tienda o producto" maxlength="120" autocomplete="off" autocapitalize="sentences" enterkeyhint="search" aria-label="Sitio, tienda o producto"></div><div class="hf-l"></div>`;
  const box = el.querySelector('.hf-l'), inp = el.querySelector('input');
  const row = (f, ico, b, sm, r) => `<button type="button" class="hf-i" data-f="${f}"><span>${ico}</span><span><b>${esc(b)}</b>${sm ? `<small>${esc(sm)}</small>` : ''}</span>${r != null && r !== '' ? `<strong>${r}</strong>` : ''}</button>`;
  const im = u => u ? `<img src="${esc(V.thumb(u))}" alt="" loading="lazy" decoding="async">` : TILE.bag;
  const paint = () => {
    const mine = []; if (!q) { const sv = saved(); for (const k of ['casa', 'trabajo']) if (sv[k]) mine.push({ ...sv[k], n: k === 'casa' ? 'Casa' : 'Trabajo', k: sv[k].n, save: k }); for (const x of lsGet(LS_RECENT, [])) mine.push({ ...x, rec: true }); }
    const loc = q ? localSearch(q) : mine, nm = new Set(loc.map(x => norm(x.n))), P = loc.concat(web.filter(x => !nm.has(norm(x.n)) && distKm(C.center, x.ll) < 60).slice(0, 5)); sugItems.d = P.concat({ n: 'Marcar en el mapa', k: 'Toca el punto exacto', pickmap: true });
    const pl = sugItems.d.map((x, i) => { const pr = x.ll ? nearPr('moto', x.ll) : null; return row('p' + i, x.save ? ICO[x.save] : x.rec ? ICO.rec : x.pickmap ? ICO.map : PIN, x.n, x.k, pr == null ? '' : '≈ ' + fx(pr)); });
    const places = P.length || q ? `<h3>${q ? 'Ir para allá' : 'Tus sitios'}</h3>${pl.join('')}` : `<h3>¿A dónde vas?</h3>${pl.join('')}`, s = shop || { shops: [], items: [] };
    const shops = s.shops.length ? '<h3>Tiendas</h3>' + s.shops.map(b => row('s' + b.id, im(b.logo_url), b.name, V.isOpen(b) === true ? 'Abierto ahora' : V.isOpen(b) === false ? 'Cerrado ahora' : '')).join('') : '';
    const L = q ? s.items.slice(0, 8) : V ? V.nowFood().slice(0, 4) : [], items = L.length ? `<h3>${q ? 'Productos' : 'Abierto ahora'}</h3>` + L.map(p => row('i' + p.business_id + '|' + p.id, im(p.photo_url), p.name, p.biz, fx(p.price))).join('') : '';
    const none = q && !P.length && !busy ? !shops && !items ? `<p class="hf-n">No encontramos «${esc(q)}». Si es una dirección, márcala tú en el mapa.</p>` : '' : '';
    // si no hay sitios con ese nombre, lo de las tiendas va primero
    box.innerHTML = none + (q && !P.length ? shops + items + places : places + shops + items) + (busy ? '<p class="hf-n" role="status">Buscando más…</p>' : '') + (q && V && (shops || items) ? '<button type="button" class="hv-go l" data-f="all">Ver todo en las tiendas</button>' : '');
  };
  const go = () => {
    q = inp.value.trim(); web = []; shop = null; clearTimeout(tm); const n = ++seq; busy = q.length >= 3; paint(); if (!busy) return;
    tm = setTimeout(() => { let left = 2; const end = () => { if (n !== seq) return; busy = --left > 0; paint(); };
      photon(q).then(x => { if (n === seq) web = x; }).finally(end); Promise.resolve(V ? V.amFind(q) : null).then(x => { if (n === seq) shop = x; }).catch(() => {}).finally(end); }, 400);
  };
  const close = back => { seq++; clearTimeout(tm); el.remove(); document.body.classList.remove('hf-on'); document.removeEventListener('keydown', key); if (back && prev && prev.isConnected) prev.focus({ preventScroll: true }); };
  const key = e => { if (e.key === 'Escape') close(true); };
  const act = f => { const v = f.slice(1);
    if (f === 'x') return close(true); close();
    if (f === 'all') { V.find(q); goView('v'); } else if (f[0] === 'p') { S.svc = 'viaje'; pickSug('d', +v); } else if (f[0] === 's') V.goShop(+v); else { const [b, p] = v.split('|'); V.goShop(+b, +p); } };
  el.addEventListener('input', go); el.addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) act(b.dataset.f); });
  inp.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const f = q && box.querySelector('.hf-i'); if (f && !busy) act(f.dataset.f); else inp.blur(); });
  document.addEventListener('keydown', key); document.body.appendChild(el); document.body.classList.add('hf-on'); paint(); inp.focus({ preventScroll: true }); // el teclado del iPhone solo sale si el foco es inmediato
}
function goTo(n, ll, veh, pay) {
  S.svc = 'viaje'; S.dest = ll; S.dref = n; S.dauto = false; S.pick = 'none'; S.quote = null; S.done = null;
  S.vj = ''; if (veh && !S.pickD) S.veh = veh; if (PAY[pay]) S.pay = pay; requote(); goView('p');
}
const HCAR = '<svg viewBox="0 0 120 60" aria-hidden="true"><path d="M8 40c0-10 6-14 16-15l12-13c3-3 6-4 10-4h26c5 0 8 1 11 5l12 13c12 1 18 5 18 14v6H8Z" fill="#FBBF24"/><path d="M40 14h16v12H30Zm21 0h11c3 0 5 1 7 3l8 9H61Z" fill="#DBEAFE"/><path d="M8 38h105v8H8Z" fill="#D97706"/><circle cx="32" cy="46" r="10" fill="#0F172A"/><circle cx="90" cy="46" r="10" fill="#0F172A"/><circle cx="32" cy="46" r="4" fill="#CBD5E1"/><circle cx="90" cy="46" r="4" fill="#CBD5E1"/></svg>',
  HBUR = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M14 48c0-20 16-30 36-30s36 10 36 30Z" fill="#E39A3B"/><path d="M34 32h2M50 27h2M64 33h2M44 39h2M58 40h2" stroke="#FFF3D6" stroke-width="4" stroke-linecap="round"/><path d="M10 52c8 9 12-3 20 3s12-5 20 1 12-6 20 0 12 2 20-4v8H10Z" fill="#4CAF50"/><path d="M13 60h74v10H13Z" fill="#6B3418"/><path d="M13 58h74l-14 9-12-7-14 9-12-9Z" fill="#FBBF24"/><path d="M14 72h72c0 9-6 13-14 13H28c-8 0-14-4-14-13Z" fill="#D88A2C"/></svg>', HICE = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="m34 50 16 44 16-44Z" fill="#D9964A"/><path d="m39 63 18 11M43 74l11 7M61 63 45 78" stroke="#B87430" stroke-width="2"/><circle cx="38" cy="42" r="15" fill="#F9A8C0"/><circle cx="62" cy="42" r="15" fill="#FFF3D6"/><circle cx="50" cy="27" r="16" fill="#7A4426"/><path d="M30 50c8 8 32 8 40 0" stroke="#F58BAB" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="50" cy="9" r="5" fill="#DC2626"/></svg>';
function homeHTML() {
  const p = S.profile || {}, n = first(p.full_name), h = new Date().getHours(), t = S.trip;
  const hi0 = h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches';
  const f = k => { const x = S.fares.find(y => y.vehicle_type === k); return x ? 'Desde ' + fx(x.minimum).replace(/[.,]00$/, '') : 'En Machiques'; };
  const gen = ((amGet() || {}).L || []).length, nudge = nudgeCard(), top = nudge.includes('data-a="push"'), deps = T && T.hasDeps(); // los avisos van arriba: sin ellos no se enteran de que llegó su conductor
  const tile = (c, a, b, sm, art) => `<button type="button" class="${c}" ${a}><b>${b}</b><small>${sm}</small>${art}</button>`, tt = t && tripTtl(t);
  if (t) hvK = hliveTrip();
  return `<div class="pad home">
    ${heroHTML(h, t ? `<h2 class="hi">${tt[0]}</h2><p>${tt[1]}</p>` : `<h2 class="hi">${hi0}${n ? ', ' + esc(n) : ''}</h2><p id="hnow">${homeNow()}</p>`)}
    ${t ? `<div class="hv" id="hvl" data-k="${t.id + t.status}">${hvK}</div>` : `<div><button type="button" class="hq" data-a="hfind"><span class="i">${hi('s', 25)}</span><span class="x"><b>¿A dónde vas?</b><small>O busca tiendas y productos</small></span><span class="g">${hi('go', 25)}</span></button>
    ${welcomeOn() ? `<button type="button" class="hq-c" data-a="hcup"><strong>25%</strong><span><b>menos en tu primer viaje</b><small>Toca para usarlo</small></span></button>` : ''}
    ${quickHTML()}</div>`}
    ${PG && !t ? PG.cards() : ''}
    ${top ? nudge : ''}
    <div class="hsv">${tile('d mo', 'data-a="hveh" data-v="moto"', 'Moto', f('moto'), ART.bike)}${tile('ca', 'data-a="hveh" data-v="carro"', 'Carro', f('carro'), HCAR)}${tile('en', 'data-a="goenv"', 'Envíos', 'Lo llevamos', TILE.box)}${tile('d co', 'data-a="goview" data-v="v"', 'Comprar', 'Comida, ropa<br>y más', HBUR + HICE)}</div>
    <div id="hgente">${genteHTML()}</div>
    <div id="hstories">${V ? V.storiesHTML() : ''}</div>
    <div id="hlive">${homeLiveHTML()}</div>
    ${top ? '' : nudge}
    ${inflHome()}
    ${G ? `<div id="rwbar">${G.bar()}</div>` : ''}
    ${T && !deps ? '<button type="button" class="hln" data-a="goview" data-v="t"><span><b>Líneas de buseta y carro por puesto</b><small>Muy pronto</small></span><span class="chev" aria-hidden="true">›</span></button>' : ''}
  </div>`;
}
// Lo que cambia durante el día: se pinta al instante con lo que ya hay y se actualiza por partes, sin repintar la pantalla
const homeNow = () => { const k = V ? V.openCount() : 0; return k > 1 ? `<span class="hdot" aria-hidden="true"></span><b>${k} negocios abiertos</b>` : 'Esto es lo que hay hoy en Machiques'; };
const homeLiveHTML = () => (V ? V.homeOpenHTML() + V.promoHTML() : '') + (T ? T.homeDeps() : '');
async function homeLive() {
  if (!V || !S.session) return;
  await Promise.all([V.loadPromos().then(() => V.loadFood()), V.loadStories(), T ? T.load(false, true) : null].map(x => Promise.resolve(x).catch(() => {})));
  if (S.view !== 'h') return;
  const set = (id, html) => { const e = $(id); if (e && e._h !== html) { e._h = html; e.innerHTML = html; } };
  set('#hnow', homeNow()); set('#hlive', homeLiveHTML());
}
const prow = (a, v, ico, t, sub) => `<button type="button" class="prow" data-a="${a}" data-v="${v}"><span class="pr-ico" aria-hidden="true">${ico}</span><span class="pr-t"><b>${t}</b><small>${sub}</small></span><span class="chev" aria-hidden="true">›</span></button>`;
const ptile = (a, v, k, c, t, sub) => `<button type="button" class="pt3" data-a="${a}" data-v="${v}"><span class="pt3-i ${c}">${ico(k, 26)}</span><b>${t}</b><small>${sub}</small></button>`;
// Cuenta de viajes para el carnet: se pide una vez, y otra solo si terminó un viaje nuevo
function tripCount() {
  const k = uid() + '-' + ((S.history[0] || {}).id || 0); if (S.nTk === k) return; S.nTk = k;
  sb.from('trips').select('id', { count: 'exact', head: true }).eq('passenger_id', uid()).eq('status', 'completado').then(x => { if (x.error) return; S.nTrips = x.count; const e = $('#crn-v'); if (e) e.textContent = x.count; });
}
function profileHTML() {
  tripCount();
  const p = S.profile || {}, d = S.driver;
  const role = isAdm() ? 'Administrador' : isStaff() ? 'Ayudante' : d && d.status === 'aprobado' ? 'Conductor ✓' : 'Pasajero';
  let h = `<div class="pad prof">
    <div class="crn"><div class="crn-h"><span class="crn-m">Machi<b>Go</b></span><span class="crn-k">${role}</span></div>
      <div class="crn-p"><span class="av xl" aria-hidden="true">${avatarIn(p)}</span><div><h2>${esc(p.full_name || 'Mi perfil')}</h2><p>${esc(S.session.user.email)}</p>${p.created_at ? `<p>Con MachiGo desde ${new Date(p.created_at).toLocaleDateString('es-VE', { month: 'long', year: 'numeric' })}</p>` : ''}</div></div>
      <div class="crn-s"><div><b id="crn-v">${S.nTrips != null ? S.nTrips : '–'}</b><span>Viajes</span></div><button type="button" data-a="goview" data-v="g"><b>${S.rw ? Number(S.rw.points || 0).toLocaleString('es-VE') : '–'}</b><span>MachiPuntos</span></button><button type="button" data-a="goview" data-v="g"><b>${S.rw ? S.rw.streak || 0 : '–'}</b><span>Días de racha</span></button></div></div>
    <p class="sect">Tu actividad</p><div class="pt3s">
    ${ptile('goview', 'p', 'motos', 'g', 'Mis viajes', S.history.length ? 'Pide otro' : 'Pide el primero')}
    ${ptile('vtab', 'orders', 'recibo', 'o', 'Mis pedidos', 'Tus compras')}
    ${ptile('amigos', '', 'amigos', 'b', 'Amigos' + amBdg(), 'Chat y viajes')}
    ${G ? ptile('goview', 'g', 'regalo', 'p', 'Premios', 'Inglés y cupones') : ''}
    ${T ? ptile('goview', 't', 'bus', 'b', 'Líneas', 'Buseta y carro') : ''}
    ${ptile('vtab', 'mine', 'tienda', 'r', 'Mi negocio', 'Vende en la Vitrina')}
    ${ptile('goview', 'd', 'volante', 'k', d ? 'Conductor' : 'Ser conductor', d ? (d.status === 'aprobado' ? 'Recibe viajes' : 'Mira tu registro') : 'Gana manejando')}
    ${isAdm() || (S.settings && S.settings.game_public) ? ptile('game', '', 'juego', 'm', 'Juego', isAdm() && !(S.settings && S.settings.game_public) ? 'Prueba, solo tú' : 'Maneja por Machiques') : ''}
    ${isStaff() ? ptile('goview', 'a', 'escudo', 'd', 'Administración', 'Viajes y negocios') : ''}
    </div>
    ${inflCard()}
    <div class="instslot">${instLine()}</div>
    ${accountHTML()}
    ${helpCard()}
    <button type="button" class="btn3 out" data-a="logout">Cerrar sesión</button>
    <p class="pfoot small">MachiGo · <a href="privacidad.html" target="_blank" rel="noopener">Política de privacidad</a></p>
  </div>`;
  return h;
}
const BRAND = 'MachiGo', ZONES = ['Machiques', 'Machiques (zona rural)', 'Villa del Rosario', 'Otra'];
function inflApplyHTML() {
  const a = S.inflApp, min = Number((a && a.min) || (S.settings && S.settings.ref_min_followers) || 1000).toLocaleString('es-VE');
  if (a && a.status === 'pendiente') return `<div class="card infl"><p class="sect" style="margin:0">⭐ Solicitud de influencer</p><p class="small" style="margin-top:6px">Recibimos tu solicitud. La revisamos y te avisamos aquí mismo.</p></div>`;
  return `<details class="card infl"><summary style="cursor:pointer;font-weight:700;min-height:28px">⭐ Gana dinero como influencer de ${BRAND}</summary>
    ${a && a.status === 'rechazada' ? `<p class="small" style="color:#b45309;margin-top:6px">Tu solicitud anterior no fue aprobada${a.note ? ': ' + esc(a.note) : ''}. Puedes volver a intentarlo.</p>` : ''}
    <p class="small" style="margin-top:6px">Te damos tu propio código de descuento. Cada persona que lo use y viaje con nosotros te deja ganancia, y la ves aquí en tu perfil.</p>
    <p class="small" style="font-weight:700;margin-top:8px">Requisitos</p>
    <ul class="small ireq"><li>Al menos <b>${min} seguidores</b> en Instagram o TikTok.</li><li>Ser <b>mayor de 18 años</b> (con tu cédula verificada en la app).</li><li>Vivir en <b>${ZONES[0]}</b> o alrededores.</li><li>Publicar tu código <b>al menos 2 veces al mes</b>. Si no publicas, el código se pausa.</li></ul>
    <form id="finfapp" class="list" style="margin-top:8px">
      <div class="grid2"><label>Instagram<input name="ig" maxlength="40" placeholder="@tuusuario" autocomplete="off"></label>
      <label>TikTok<input name="tt" maxlength="40" placeholder="@tuusuario" autocomplete="off"></label></div>
      <div class="grid2"><label>Seguidores (tu red más grande)<input name="followers" type="number" min="0" step="1" required inputmode="numeric"></label>
      <label>Dónde vives<select name="zone">${ZONES.map(z => `<option>${z}</option>`).join('')}</select></label></div>
      <label class="chk"><input type="checkbox" name="adult" required> Soy mayor de 18 años</label>
      <label class="chk"><input type="checkbox" name="post" required> Me comprometo a publicar mi código al menos 2 veces al mes</label>
      <button class="btn">Enviar solicitud</button></form></details>`;
}
function inflCard() {
  const x = S.infl; if (!x) return inflApplyHTML();
  const owed = Math.max(0, Number(x.earned) - Number(x.paid)), wait = Math.max(0, x.referred - x.qualified);
  return `<div class="card infl"><p class="sect" style="margin:0">⭐ Eres influencer de MachiGo</p>
    <div class="row between" style="margin-top:8px"><div><p class="mut small">Tu código</p><b class="icode">${esc(x.code)}</b></div>
    <button type="button" class="btn3" data-a="icopy" data-v="${esc(x.code)}" style="flex:none">Copiar</button></div>
    ${x.active ? '' : '<p class="small" style="color:#b45309">Tu código está pausado por ahora.</p>'}
    <p class="small mut">Quien use tu código tiene <b>${Number(x.discount)}% de descuento</b> en su primer viaje. Tú ganas <b>${fx(x.reward)}</b> por cada persona que complete ${x.trips} viaje${x.trips > 1 ? 's' : ''}.</p>
    <div class="istats"><div><b>${x.referred}</b><small>Usaron tu código</small></div><div><b>${x.qualified}</b><small>Ya cuentan</small></div><div><b>${wait}</b><small>En camino</small></div></div>
    <div class="istats"><div><b>${fx(x.earned)}</b><small>Ganado</small></div><div><b>${fx(x.paid)}</b><small>Cobrado</small></div><div class="hl"><b>${fx(owed)}</b><small>Por cobrar</small></div></div>
    <p class="small mut">No cuentan tu propia cuenta, conductores, teléfonos repetidos ni viajes cancelados. Te pagamos por Pago Móvil.</p></div>`;
}
function accountHTML() {
  const p = S.profile || {};
  return `<details class="card acc" id="acc" style="margin-top:8px" ${S.accOpen ? 'open' : ''}><summary style="cursor:pointer;font-weight:700;min-height:28px"><span class="uni-ico" aria-hidden="true">⚙️</span>Editar perfil y configuración</summary>
    <div class="avedit"><span class="av xl${S.avBusy ? ' busy' : ''}" aria-hidden="true">${avatarIn(p)}</span>
      <div class="list" style="gap:10px"><p style="font-weight:600">Foto de perfil</p><p class="mut small">Ayuda a que tu conductor o pasajero te reconozca.</p>
      <div class="row wrap2"><label class="btn2 file">${S.avBusy ? 'Subiendo…' : p.avatar_url ? 'Cambiar foto' : 'Subir foto'}<input type="file" accept="image/*" data-up="avatar" ${S.avBusy ? 'disabled' : ''} aria-label="Elegir foto de perfil"></label>
      ${p.avatar_url && !S.avBusy && !S.driver ? '<button type="button" class="btn3 danger" data-a="noavatar">Quitar</button>' : ''}</div></div></div>
    <form id="fprof" class="list" style="margin-top:8px">
      <label>Nombre<input name="full_name" value="${esc(p.full_name)}" maxlength="80" required></label>
      <label>Teléfono<input name="phone" type="tel" value="${esc(p.phone)}" maxlength="20" placeholder="0414-1234567"></label>
      <button class="btn2">Guardar</button>
    </form>
    ${cedCard()}
    ${pushRow()}
    <div class="row between"><div><p style="font-weight:600">Sonidos</p><p class="mut small">Un toque suave al usar los botones.</p></div>
      <button type="button" class="switch" role="switch" aria-checked="${soundOn}" aria-label="Sonidos" data-a="sound"></button></div>
    <div class="row between"><div><p style="font-weight:600">Voz de avisos</p><p class="mut small">Te dice cuándo llega tu conductor, una carrera o un pedido.</p></div>
      <button type="button" class="switch" role="switch" aria-checked="${avOn}" aria-label="Voz de avisos" data-a="avoz"></button></div>
    <div><p style="font-weight:600;margin-bottom:8px">Apariencia</p><div class="seg2" role="group" aria-label="Apariencia">${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([k, n]) => `<button type="button" data-a="theme" data-v="${k}" aria-pressed="${theme() === k}">${n}</button>`).join('')}</div></div>
    ${S.delAsk ? `<div class="cwarn ask" role="alertdialog"><b>¿Eliminar tu cuenta para siempre?</b><span>Se borran tu nombre, teléfono, cédula, foto, documentos y datos de pago. Tus viajes y pedidos quedan solo como registro anónimo. No se puede deshacer.</span>
      <label>Escribe ELIMINAR para confirmar<input id="delw" autocomplete="off" autocapitalize="characters" maxlength="12"></label>
      <div class="row"><button type="button" class="btn3" data-a="delno">No, volver</button><button type="button" class="btn3 danger" data-a="delok">Eliminar mi cuenta</button></div></div>`
      : '<button type="button" class="linkbtn" data-a="delask" style="color:#b91c1c;align-self:center">Eliminar mi cuenta</button>'}</details>`;
}

/* ================= Conductor ================= */
async function loadDriverView() {
  const id = uid();
  const [{ data: d }, st] = await Promise.all([
    sb.from('drivers').select('*').eq('id', id).maybeSingle(),
    sb.from('app_settings').select('*').eq('id', 1).maybeSingle()
  ]);
  S.driver = d || null; if (st.data) S.settings = st.data;
  if (S.driver) { const { data: ac } = await sb.rpc('driver_activity_me'); S.act = ac || null; }
  if (R && S.driver && S.driver.status === 'aprobado') R.load(true);
  if (S.driver && S.driver.status === 'aprobado') {
    const { data: t } = await sb.from('trips').select('*').eq('driver_id', id).in('status', ['aceptado', 'llego', 'en_viaje']).maybeSingle();
    S.dTrip = t || null; CD.restore();
    if (S.dTrip) { await loadPass(); watchDTrip(); }
    await loadEarn(); await loadBal();
    S.wantMe = false; if (!S.dTrip) await Promise.all([availLoad(), PG ? PG.drvLoad() : null]);
    if (S.driver.online) { startGps(); await loadOpen(); subOpen(); }
    else { const { data: w } = await sb.from('trips').select('id').eq('requested_driver', id).eq('status', 'buscando').limit(1); S.wantMe = !!(w && w.length); }
  }
  if (S.view === 'd') render();
}
async function loadEarn() {
  const day = i => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); return d; };
  const { data, error } = await sb.from('trips').select('total, commission, completed_at').eq('driver_id', uid()).eq('status', 'completado').gte('completed_at', day(6).toISOString());
  if (error) return; const all = data || [], t0 = day(0), r = all.filter(t => new Date(t.completed_at) >= t0);
  const days = [6, 5, 4, 3, 2, 1, 0].map(i => { const a = day(i), b = day(i - 1), L = all.filter(t => { const x = new Date(t.completed_at); return x >= a && x < b; }); return { d: a.getDay(), n: L.length, v: L.reduce((s, t) => s + t.total - t.commission, 0) }; });
  S.earn = { days, n: r.length, total: r.reduce((s, t) => s + +t.total, 0), com: r.reduce((s, t) => s + +t.commission, 0) };
}
async function loadOpen() {
  const { data, error } = await sb.from('trips').select('*').eq('status', 'buscando').order('created_at', { ascending: true }).limit(20);
  // Solo los viajes de la zona donde está el conductor (y los que lo eligieron a él)
  if (!error) { const z = myZone(); S.open = (data || []).filter(t => t.requested_driver === uid() || (t.zone || 'mq') === z); }
  await Promise.race([loadPax(), new Promise(z => setTimeout(z, 1000))]); // la foto nunca retrasa el aviso
}
// Foto, nombre y viajes hechos de quien pide (solo de los pedidos que ya le llegan a este conductor)
const paxInf = {};
async function loadPax() {
  const nw = S.open.filter(t => !isEnv(t) && !(t.id in paxInf)); if (!nw.length) return;
  const { data } = await sb.rpc('open_pax'); if (data) for (const t of nw) paxInf[t.id] = null; if (data) for (const k of Object.keys(data)) paxInf[k] = { full_name: data[k].n, avatar_url: data[k].a, trips: data[k].t };
}
function phBig(v) {
  const d = v === 'd' ? S.dPass : paxInf[v]; if (!d || !d.avatar_url) return;
  const el = document.createElement('button'); el.type = 'button'; el.className = 'phbig'; el.setAttribute('aria-label', 'Cerrar la foto'); el.innerHTML = `<span>${avatarIn(d)}</span><b>${esc(d.full_name || '')}</b><small>Toca para cerrar</small>`;
  const p = document.activeElement; el.onclick = () => { el.remove(); if (p && p.focus) p.focus({ preventScroll: true }); }; el.onkeydown = e => { if (e.key === 'Escape') el.click(); }; document.body.appendChild(el); el.focus({ preventScroll: true });
}
let openT = 0;
function subOpen() {
  if (ch.open) return;
  const refresh = () => { clearTimeout(openT); openT = setTimeout(async () => { const n = S.open.length, had = new Set(S.open.map(t => t.id)); await loadOpen(); if (S.open.length > n) { buzz(); const t = S.open.find(x => !had.has(x.id)); if (t && !S.dTrip) aviso(isEnv(t) ? 'envio' : 'carrera'); } if (S.view === 'd' && !S.dTrip && !CD.typing()) render(); reqBar(); }, 400); };
  ch.open = sb.channel('open-trips').on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, refresh).subscribe();
  timers.open = setInterval(refresh, 20000);
}
async function loadPass() {
  const { data } = await sb.from('profiles').select('full_name, avatar_url').eq('id', S.dTrip.passenger_id).maybeSingle();
  S.dPass = data;
}
async function driverNoGo(why) {
  if (!S.dTrip || S.busy) return;
  S.busy = true; render();
  const { error } = await sb.rpc('driver_cancel_trip', { p_trip: S.dTrip.id, p_why: why });
  S.busy = false;
  if (error) { toastErr(error); render(); return; }
  S.dTrip = null; unsub('dtrip'); CD.reset(); toast('Viaje cancelado. No debes comisión y ya puedes tomar otro.', 'ok'); await loadOpen(); render();
}
async function driverFree(why) {
  if (!S.dTrip || S.busy) return;
  S.busy = true; const back = S.dTrip.status === 'en_viaje', shop = /^Pedido #/.test(S.dTrip.pkg_desc || ''); render();
  const { error } = await sb.rpc('driver_free_trip', { p_trip: S.dTrip.id, p_reason: why });
  S.busy = false;
  if (error) { toastErr(error); render(); return; }
  S.dTrip = null; unsub('dtrip'); CD.reset(); toast(back ? (shop ? 'Quedaste libre. Devuelve el pedido a la tienda: ya le avisamos.' : 'Quedaste libre. Devuelve el paquete a quien te lo dio.') : 'Quedaste libre y sin deber comisión. Ya puedes tomar otro.', 'ok'); await loadOpen(); render();
}
function watchDTrip() {
  unsub('dtrip');
  const id = S.dTrip.id;
  const apply = t => {
    if (!S.dTrip || S.dTrip.id !== t.id) return;
    if (t.status === 'cancelado' && t.cancelled_by === 'conductor') return; // lo cerró él mismo: driverNoGo ya le avisa
    if (t.status === 'cancelado') { CD.reset(); toast(t.cancelled_by === 'admin' ? 'MachiGo canceló el viaje.' : t.cancelled_by === 'negocio' ? 'El pedido se canceló.' + (t.cancel_reason ? ' ' + t.cancel_reason + '.' : '') : 'El pasajero canceló el viaje.' + (t.cancel_reason ? ' Motivo: ' + t.cancel_reason : '')); buzz(); aviso('cancelo'); S.dTrip = null; unsub('dtrip'); }
    else S.dTrip = { ...S.dTrip, ...t };
    if (S.view === 'd') render();
  };
  ch.dtrip = sb.channel('dtrip-' + id).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: 'id=eq.' + id }, pl => apply(pl.new))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trip_honks', filter: 'trip_id=eq.' + id }, pl => onPaxHonk(pl.new)).subscribe();
  paxHonks().forEach(x => honkBuffer(x.url).catch(() => {}));
  timers.dtrip = setInterval(async () => { const { data } = await sb.from('trips').select('*').eq('id', id).maybeSingle(); if (data) apply(data); }, 15000);
}
// Ruido chistoso que manda el pasajero mientras espera: le suena al conductor (si no lo silenció)
async function onPaxHonk(h) {
  if (!h.by_pax || !S.dTrip || h.trip_id !== S.dTrip.id) return;
  let s = S.honks.find(x => x.id === h.sound_id);
  if (!s) { const { data } = await sb.from('honk_sounds').select('id, name, emoji, url, for_pax').eq('id', h.sound_id).maybeSingle(); s = data; if (s) S.honks.push(s); }
  if (!s || paxHonkMute) return;
  playHonk(s);
  const who = ((S.dPass && S.dPass.full_name) || 'El pasajero').split(' ')[0];
  toast(`${s.emoji} ${who} te mandó: ${s.name}`);
}
/* ===== GPS del conductor resistente a cortes de señal =====
   Cada posición se guarda primero en el teléfono (cola en localStorage) y se manda a Supabase en lotes.
   Si no hay señal, los puntos se acumulan y se envían todos juntos apenas vuelve internet. */
const LS_GPSQ = LS_SAVED.split('-')[0] + '-gpscola';
let lastSent = 0, gpsBusy = false, lastPt = null;
const gpsQ = () => lsGet(LS_GPSQ, []);
function queuePt(pt) {
  let q = S.dTrip ? gpsQ() : []; // sin viaje activo solo importa la última posición
  q.push(pt); if (q.length > 600) q = q.slice(-600);
  try { localStorage.setItem(LS_GPSQ, JSON.stringify(q)); } catch (e) { /* almacenamiento lleno */ }
}
async function flushGps(force) {
  if (gpsBusy || !S.session) return;
  if (netOff) { gpsNet(); return; }
  const q = gpsQ(); if (!q.length) return;
  if (!force && Date.now() - lastSent < 8000) return;
  gpsBusy = true; lastSent = Date.now();
  const batch = q.slice(0, 250), upTo = batch[batch.length - 1].ts;
  let more = false;
  try {
    const { error } = await sb.rpc('push_track', { p_points: batch });
    if (error && /aprobados|sesión/.test(error.message || '')) localStorage.removeItem(LS_GPSQ);
    else if (error) throw error;
    else { const rest = gpsQ().filter(x => x.ts > upTo); localStorage.setItem(LS_GPSQ, JSON.stringify(rest)); more = rest.length > 0; }
  } catch (e) { console.warn('gps', e); } finally { gpsBusy = false; gpsNet(); }
  if (more) setTimeout(() => flushGps(true), 400);
}
function gpsBox() { return '<div id="gpsq" class="cwarn" role="status" hidden></div>'; }
function gpsNet() {
  const el = $('#gpsq'); if (!el) return;
  const n = gpsQ().length, off = netOff;
  el.hidden = !(off || n > 3);
  el.innerHTML = off ? `<b>📡 Sin señal</b><span>Sigue manejando: tu recorrido se guarda en el teléfono (${n} ${n === 1 ? 'punto' : 'puntos'}) y se envía solo al volver la señal.</span>`
    : `<b>📤 Enviando tu recorrido…</b><span>${n} puntos pendientes.</span>`;
}
function startGps() {
  if (S.watchId != null || !navigator.geolocation) return;
  S.watchId = navigator.geolocation.watchPosition(p => {
    const c = p.coords; S.me = [c.latitude, c.longitude];
    if (!(c.accuracy > 150)) {
      const pt = { lat: +c.latitude.toFixed(6), lng: +c.longitude.toFixed(6), heading: c.heading == null || isNaN(c.heading) ? null : Math.round(c.heading),
        speed: c.speed == null || isNaN(c.speed) ? null : +c.speed.toFixed(1), ts: Math.round(p.timestamp || Date.now()) };
      if (!lastPt || distKm([lastPt.lat, lastPt.lng], [pt.lat, pt.lng]) > 0.008 || pt.ts - lastPt.ts > 10000) { if (!lastPt) saveHomeZone(pt.lat, pt.lng); lastPt = pt; queuePt(pt); }
      flushGps();
    }
    if (S.view === 'd' && map) drawD();
  }, e => { if (e.code === 1) toast('Activa el permiso de ubicación: los pasajeros necesitan verte en el mapa.'); else if (!lastPt || Date.now() - lastPt.ts > 60000) toast('No pudimos leer tu GPS.'); }, // un fallo suelto no se avisa: el GPS vuelve solo
  { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
setInterval(() => { if (S.watchId != null || gpsQ().length) flushGps(); }, 10000);
/* Pantalla encendida durante el viaje (Wake Lock): si la pantalla se bloquea, iOS/Safari deja de mandar el GPS */
const wakeMsg = () => S.dTrip ? 'Deja la pantalla encendida durante el viaje para que el pasajero te vea en el mapa.' : 'Deja la pantalla encendida mientras sigues la ruta.';
let wakeL = null, wakeWarned = false, wakeFail = 0;
async function syncWake() {
  const want = !!(S.session && (S.dTrip || (NAV && NAV.on()))) && !document.hidden;
  if (want && S.dTrip && S.watchId == null) startGps();
  if (!want) { if (wakeL) { const w = wakeL; wakeL = null; w.release().catch(() => {}); } return; }
  if (wakeL) return;
  if (!('wakeLock' in navigator)) {
    if (!wakeWarned) { wakeWarned = true; setTimeout(() => toast(wakeMsg()), 1500); }
    return;
  }
  if (Date.now() - wakeFail < 30000) return;
  try { wakeL = await navigator.wakeLock.request('screen'); wakeL.addEventListener('release', () => { wakeL = null; }); }
  catch (e) { // batería baja o el navegador no lo permite ahora: se reintenta en 30 s
    wakeL = null; wakeFail = Date.now();
    if (!wakeWarned) { wakeWarned = true; toast(wakeMsg()); }
  }
}
function stopGps() { if (S.watchId != null) navigator.geolocation.clearWatch(S.watchId); S.watchId = null; }
async function loadBal() {
  const [b, p] = await Promise.all([
    sb.rpc('driver_balances'),
    sb.from('commission_payments').select('*').eq('driver_id', uid()).eq('kind', 'comision').order('created_at', { ascending: false }).limit(5),
    IC ? IC.load() : null
  ]);
  S.bal = (b.data || []).find(x => x.driver_id === uid()) || null; S.pays = p.data || [];
}
const WELCOME = 'MACHIQUES50'; // cupón de bienvenida (25% en el primer viaje), se crea en Admin → Cupones
const WELCOME_UNTIL = Date.parse('2026-12-17T00:00:00-04:00'); // después de esta fecha ya no se ofrece (solo quedan los cupones de la ruleta)
const debtLimit = () => Number(S.settings && S.settings.debt_limit != null ? S.settings.debt_limit : 10);
const blocked = () => !!S.bal && Number(S.bal.debt) > debtLimit();
async function toggleOnline() {
  const on = !S.driver.online;
  if (on && blocked()) { toast(`Debes ${fx(S.bal.debt)} en comisiones. Paga a MachiGo para volver a conectarte.`, 'err'); return; }
  if (on && !S.pushOn) enablePush('quiet');
  const { error } = await sb.from('drivers').update({ online: on }).eq('id', uid());
  if (error) { toastErr(error); return; }
  S.driver.online = on; S.av = null;
  if (on) { startGps(); await loadOpen(); subOpen(); toast('Estás conectado. Mantén la app abierta para recibir viajes.'); }
  else { stopGps(); unsub('open'); S.open = []; }
  render();
}
function drawD() {
  if (!map) return;
  const md = CD.mode(); CD.radar(md === 'w' && S.me && !(NAV && NAV.on()) ? S.me : null);
  if (NAV && NAV.on()) { NAV.paint(); drawBiz(); return; }
  const keep = ['me'];
  userMk('me', S.me, S.profile, S.driver && S.driver.vehicle_type, 'Tú');
  if (S.dTrip) {
    const t = S.dTrip;
    keep.push('o', 'd', 'route');
    const o = oAt(t), d = [t.dest_lat, t.dest_lng];
    if (!isEnv(t) && t.status !== 'en_viaje') userMk('o', o, S.dPass, null, 'Pasajero'); else setMarker('o', o, 'o', 'Pasajero');
    setMarker('d', d, 'd', 'Destino');
    dragPin('o', false); dragPin('d', false);
    clearMarkers(keep);
    if (t.status === 'aceptado' && S.me) setRoute(S.me, o, 'pick');
    else if (t.status === 'en_viaje') setRoute(S.me || o, d, 'go');
    else setRoute(o, d, 'prev');
    fitOnce('dt' + t.id + t.status + (pinAt(t) || ''), t.status === 'en_viaje' ? [S.me, [t.dest_lat, t.dest_lng]] : [S.me, o]);
  } else {
    const L0 = S.driver && S.driver.online && md === 'r' ? CD.list() : [], t0 = md === 'r' ? CD.first() : null;
    for (const t of L0) { const o = [t.origin_lat, t.origin_lng]; keep.push('t' + t.id); if (!isEnv(t) && paxInf[t.id]) faceMk('t' + t.id, o, paxInf[t.id], 'Pasajero esperando'); else setMarker('t' + t.id, o, 't', 'Pasajero esperando'); }
    if (t0) { keep.push('route', 'd'); setMarker('d', [t0.dest_lat, t0.dest_lng], 'd', 'Destino'); } clearMarkers(keep);
    if (t0 && S.me) setRoute(S.me, [t0.origin_lat, t0.origin_lng], 'pick');
    // Mientras espera viajes, el mapa también lo sigue (con o sin señal), salvo que lo esté moviendo o mirando una tienda
    if (md === 'w' && S.me && lastFit === 'opentruew' && Date.now() - mapHand > 9000 && !(map._popup && map._popup.isOpen()) && map.latLngToContainerPoint(S.me).distanceTo(map.latLngToContainerPoint(map.getCenter())) > 24) map.panTo(S.me, { animate: true, duration: .8 });
    fitOnce('open' + !!S.me + md + (t0 ? t0.id : ''), t0 ? [S.me, [t0.origin_lat, t0.origin_lng], [t0.dest_lat, t0.dest_lng]] : [S.me]);
  }
  drawBiz();
}
const DOCS = [
  ['license', 'Licencia de conducir', 'Foto o PDF de tu licencia vigente.'],
  ['vehdoc', 'Papeles del vehículo a tu nombre', 'Título de propiedad o carnet de circulación.'],
  ['helmet', 'Foto con tu casco', 'Una foto tuya con el casco o del casco (obligatorio para motos).']
];
const regFiles = {};
const docNeeded = k => k !== 'helmet' || S.regVeh === 'moto';
function docRow([k, title, desc]) {
  const f = regFiles[k];
  return `<div class="doc${f ? ' has' : ''}" data-doc="${k}" ${docNeeded(k) ? '' : 'hidden'}>
    <span class="dico" aria-hidden="true">${f ? '✓' : '+'}</span>
    <div style="flex:1;min-width:0"><b>${title}</b> <span class="req">Obligatorio</span><p class="mut small">${desc}</p>${f ? `<p class="small fname">${esc(f.name)}</p>` : ''}</div>
    <label class="btn3 file">${f ? 'Cambiar' : 'Subir'}<input type="file" accept="image/*,application/pdf" data-up="${k}" aria-label="${title}"></label></div>`;
}
// Foto de perfil obligatoria para conductores
const regAvHTML = () => { const p = S.profile || {};
  return `<div class="doc${p.avatar_url ? ' has' : ''}" id="regav"><span class="av" aria-hidden="true" style="width:48px;height:48px;font-size:16px">${avatarIn(p)}</span>
    <div style="flex:1;min-width:0"><b>Foto de perfil</b> <span class="req opt">Recomendado</span><p class="mut small">Una foto clara de tu cara. Los pasajeros la ven para saber quién los busca.</p></div>
    <label class="btn3 file">${S.avBusy ? 'Subiendo…' : p.avatar_url ? 'Cambiar' : 'Subir'}<input type="file" accept="image/*" data-up="avatar" ${S.avBusy ? 'disabled' : ''} aria-label="Foto de perfil"></label></div>`; };
// Perfil completo: documentos + foto de perfil (la foto es opcional, pero suma confianza)
function profileCard(d) {
  if (S.profile && S.profile.avatar_url) return '';
  return `<div class="card"><div class="row between"><h3>🛡️ Perfil completo</h3><b>50%</b></div>
    <div class="pbar"><i style="width:50%"></i></div>
    <p class="small"><span class="ok">✓ Documentos</span> · <span class="mut">○ Foto de perfil</span></p>
    <p class="mut small">Sube tu foto para completar tu perfil al 100 %: los pasajeros confían más cuando ven quién los busca.</p>
    ${regAvHTML()}</div>`;
}
function pkgCard(t) {
  return `<div class="pkg"><p><span class="badge w">${KIND[t.pkg_kind] || 'Envío'}</span> ${esc(t.pkg_desc)}</p>
    ${t.purchase_amount ? `<p class="small"><b>Comprar con dinero del repartidor:</b> ≈ ${fx(t.purchase_amount)} (el cliente lo paga al recibir)</p>` : ''}
    ${t.recipient_name || t.recipient_phone ? `<p class="small"><b>Recibe:</b> ${esc(t.recipient_name || '')}${t.recipient_phone ? ` · <a href="tel:${esc(t.recipient_phone)}">${esc(t.recipient_phone)}</a>` : ''}</p>` : ''}</div>`;
}
function actCard() {
  const a = S.act; if (!a || !a.on) return '';
  const day = x => new Date(x).toLocaleDateString('es-VE', { day: 'numeric', month: 'long' });
  const left = Math.max(0, a.min - a.trips_month);
  let h = '';
  if (a.off_warned_at) h += `<div class="cwarn bad" role="alert"><b>⚠️ Estás en riesgo de perder tu cuenta</b><span>Llevas ${a.warn_days} días o más sin conectarte. Conéctate antes del ${day(a.off_until)} o tu cuenta de conductor será dada de baja.</span></div>`;
  if (a.fail_prev && left) h += `<div class="cwarn bad" role="alert"><b>⚠️ Estás en riesgo de perder tu cuenta</b><span>El mes pasado hiciste menos de ${a.min} viajes. En ${a.month} llevas ${a.trips_month} de ${a.min}: te ${left === 1 ? 'falta 1' : 'faltan ' + left}. Si terminas ${a.month} con menos de ${a.min}, tu cuenta de conductor será dada de baja.</span></div>`;
  const pct = Math.min(100, Math.round(a.trips_month / Math.max(1, a.min) * 100));
  h += `<div class="card actcard"><div class="row between"><b>📅 Viajes de ${a.month}</b><b>${a.trips_month} de ${a.min}${left ? '' : ' ✅'}</b></div>
    <div class="mtrips" role="progressbar" aria-valuemin="0" aria-valuemax="${a.min}" aria-valuenow="${Math.min(a.trips_month, a.min)}" aria-label="Viajes del mes"><span class="mtfill" style="width:${pct}%"></span></div>
    <p class="mut small">Para mantener tu cuenta activa: mínimo ${a.min} viajes completados al mes y conectarte al menos una vez cada ${a.warn_days} días.</p></div>`;
  return h;
}
function debtCard(d) {
  const b = S.bal || { debt: 0, pending: 0 }, debt = Number(b.debt), lim = debtLimit(), s = S.settings || {};
  const pct = lim > 0 ? Math.min(100, debt / lim * 100) : (debt > 0 ? 100 : 0);
  const over = debt > lim;
  let h = `<div class="card debt${over ? ' over' : ''}"><div class="row between"><div><h3>Comisiones MachiGo</h3><p class="mut small">Cobras tú cada servicio; a MachiGo le toca su comisión.</p></div></div>
    <div class="debtnum"><b>${fx(debt)}</b><span>${debt > 0 ? 'por pagar · ' + bsf(debt, rate()) : '¡Estás al día!'}</span></div>
    <div class="prog"><div class="row between small"><span>Límite para seguir conectado</span><b>${fx(lim)}</b></div><i style="--p:${pct}%"></i></div>
    ${over ? `<p class="bad" role="alert">Pasaste el límite: paga para volver a conectarte.</p>` : ''}
    ${Number(b.pending) > 0 ? `<p class="small">Reportaste ${fx(b.pending)}: MachiGo lo está revisando.</p>` : ''}
    ${Number(b.credit) > 0 ? `<p class="note small">🎟️ Tienes <b>${fx(b.credit)}</b> a tu favor por cupones de clientes. Se descuenta solo de tus próximas comisiones.</p>` : ''}`;
  if (debt > 0) {
    h += s.mg_pm_phone ? pmBox('Paga por Pago Móvil a MachiGo', { bank: s.mg_pm_bank, phone: s.mg_pm_phone, id: s.mg_pm_id }, debt, rate(), s.mg_pm_name ? `<p class="mut small">Titular: ${esc(s.mg_pm_name)}</p>` : '')
      : '<p class="note">Pregúntale a MachiGo cómo pagar.</p>';
    h += `<form id="fpay" class="list"><p style="font-weight:600">¿Ya pagaste? Repórtalo</p>
      <div class="grid2"><label>Monto en $<input name="amount" type="number" inputmode="decimal" step="0.01" min="0.01" value="${debt.toFixed(2)}" required></label>
      <label>Referencia<input name="reference" inputmode="numeric" maxlength="20" minlength="4" placeholder="Últimos dígitos" required></label></div>
      <button class="btn2">Reportar pago</button></form>`;
  }
  if (S.pays.length) h += `<div class="list" style="gap:8px">${S.pays.map(p => `<div class="row between small"><span>${esc(timeAgo(p.created_at))} · ${fx(p.amount)}${p.reference ? ' · ref. ' + esc(p.reference) : ''}</span><span class="badge ${p.status === 'reportado' ? 'w' : p.status === 'rechazado' ? 'x' : ''}">${p.status}</span></div>${p.note ? `<p class="mut small">${esc(p.note)}</p>` : ''}`).join('')}</div>`;
  return h + '</div>';
}
function pmCard(d) {
  const has = d.pm_phone && d.pm_bank && d.pm_id;
  return `<div class="card" id="pmacc"><div class="row between"><h3>Tus datos</h3>${has ? '<span class="badge">listo</span>' : '<span class="badge w">falta</span>'}</div>
    <p class="mut small">Los pasajeros que elijan Pago Móvil verán estos datos para pagarte.</p>
    <form id="fpm" class="list">${pmFields('pm', { bank: d.pm_bank, phone: d.pm_phone, id: d.pm_id }, true)}<button class="btn2">Guardar Pago Móvil</button></form></div>`;
}
const qrCard = d => `<div class="card qrcard"><div><h3>${d.vehicle_type === 'moto' ? 'Para tu moto o tu casco' : 'Para tu carro'}</h3><p class="mut small">Imprímelo y pégalo, o compártelo por WhatsApp. Quien lo escanee te pide el viaje a ti directamente.</p></div><div class="row wrap2"><button type="button" class="btn2" data-a="drvqr" data-v="${d.id}">Descargar mi QR</button><button type="button" class="btn3" data-a="drvshare" data-v="${d.id}">Compartir mi enlace</button></div></div>`;
function uniCard(d) {
  const u = uniform(d);
  if (u.delivered) return `<div class="card uni-card got"><div class="row" style="justify-content:flex-start"><span class="uni-ico">${SHIRT}</span><div><h3>Uniforme oficial MachiGo</h3><p class="mut small">Ya recibiste tu uniforme. ¡Úsalo con orgullo!</p></div></div></div>`;
  if (u.earned) return `<div class="card uni-card got"><div class="row" style="justify-content:flex-start"><span class="uni-ico">${SHIRT}</span><div><h3>¡Desbloqueaste el Uniforme oficial MachiGo!</h3><p class="mut small">Comunícate con MachiGo para retirarlo.</p></div></div></div>`;
  const pt = Math.min(100, u.trips / u.minT * 100), pr = u.rated ? Math.min(100, u.rating / u.minR * 100) : 0;
  return `<div class="card uni-card"><div class="row" style="justify-content:flex-start"><span class="uni-ico">${SHIRT}</span><div><h3>Gana el Uniforme oficial MachiGo</h3><p class="mut small">Completa ${u.minT} servicios con ${String(u.minR).replace('.', ',')} estrellas o más.</p></div></div>
    <div class="prog"><div class="row between small"><span>Servicios</span><b>${u.trips}/${u.minT}</b></div><i style="--p:${pt}%"></i></div>
    <div class="prog"><div class="row between small"><span>Calificación</span><b>${u.rated ? '★ ' + u.rating.toFixed(2).replace('.', ',') : 'Sin calificaciones'} / ${String(u.minR).replace('.', ',')}</b></div><i style="--p:${pr}%"></i></div></div>`;
}
// ---- Elegir conductor cercano (lista de los 5 más cercanos, sin su ubicación exacta) ----
let nearT = null, nearSeq = 0;
const nearOn = () => S.svc === 'viaje' && !!S.origin && !(S.pickD && S.pickD.src !== 'cerca');
function nearLoad(force) {
  if (!nearOn()) return;
  const key = S.veh + ':' + S.origin[0].toFixed(3) + ',' + S.origin[1].toFixed(3);
  if (!force && S.nearKey === key && Date.now() - (S.nearAt || 0) < 45000) return;
  S.nearKey = key; clearTimeout(nearT);
  nearT = setTimeout(async () => {
    const seq = ++nearSeq, veh = S.veh;
    const { data, error } = await sb.rpc('nearby_drivers', { p_vehicle: veh, p_lat: S.origin[0], p_lng: S.origin[1] });
    if (seq !== nearSeq) return;
    S.near = error ? [] : data || []; S.nearAt = Date.now(); S.nearVeh = veh;
    if (S.pickD && S.pickD.src === 'cerca' && !S.near.some(x => x.id === S.pickD.id)) { S.pickD = null; toast('El conductor que elegiste ya no está libre. Elige otro o pide a cualquiera.'); }
    if (S.view === 'p' && !S.trip) renderPanel();
  }, force ? 0 : 300);
}
function nearHTML() {
  if (!nearOn()) return '';
  const L = S.nearVeh === S.veh ? S.near : null, sel = S.pickD && S.pickD.src === 'cerca' ? S.pickD.id : null;
  const vp = S.veh === 'moto' ? 'mototaxis' : 'carros';
  return `<div class="near"><div class="row between"><h3>¿Quién te busca?</h3><button type="button" class="linkbtn" data-a="nearr">Actualizar</button></div>
    <button type="button" class="nopt any" data-a="nearany" aria-pressed="${!sel}"><span class="nph">⚡</span><span class="nt"><b>Cualquiera, el más rápido</b><small>Le avisamos a todos los ${vp} cercanos</small></span></button>
    ${L == null ? '<p class="mut small">Buscando conductores cercanos…</p>' : L.length ? L.map(d => `<button type="button" class="nopt" data-a="nearpick" data-v="${esc(d.id)}" aria-pressed="${sel === d.id}">
      <span class="nph${d.photo ? ' ph' : ''}">${d.photo ? `<img src="${esc(d.photo)}" alt="" loading="lazy" decoding="async">` : ICON[S.veh] || ''}<span class="av" aria-hidden="true">${avatarIn({ avatar_url: d.avatar_url, full_name: d.name })}</span></span>
      <span class="nt"><b>${esc(d.name)}</b><small>${esc(d.vehicle_desc || '')}</small><small>Placa ${esc(d.plate || '')} · ★ ${Number(d.rating || 5).toFixed(1).replace('.', ',')} · ${d.trips || 0} ${d.trips === 1 ? 'viaje' : 'viajes'}</small></span>
      <em>a ${d.min} min</em></button>`).join('') : `<p class="mut small">No hay ${vp} libres cerca en este momento. Pide a cualquiera y le avisamos al primero que esté disponible.</p>`}
    ${sel ? '<p class="note small">🎯 Le pedimos el viaje solo a ese conductor. Si no acepta en 1 minuto, le avisamos a todos.</p>' : ''}</div>`;
}
const pickTimers = {};
function pickTimer(t) {
  if (!t.requested_until || pickTimers[t.id]) return;
  const ms = Date.parse(t.requested_until) + (S.skew || 0) - Date.now() + 1500;
  pickTimers[t.id] = setTimeout(async () => {
    const cur = S.trip;
    if (!cur || cur.id !== t.id || cur.status !== 'buscando' || !cur.requested_driver) return;
    const { error } = await sb.rpc('release_trip', { p_trip: t.id });
    if (!error) { toast('No respondió a tiempo: ahora le avisamos a todos los conductores.'); if (S.trip && S.trip.id === t.id) { S.trip.requested_driver = null; S.trip.requested_until = null; render(); } }
  }, Math.max(0, ms));
}
// ---- Foto del vehículo (opcional, la revisa MachiGo) ----
function vphotoCard(d) {
  const st = d.vehicle_photo_url ? (d.vehicle_photo_ok ? '<span class="ok">✓ Aprobada: los pasajeros la ven al elegir conductor</span>' : '<span class="mut">⏳ En revisión por MachiGo</span>') : '<span class="mut">Opcional</span>';
  return `<div class="card vpcard"><h3>📸 Foto de tu ${d.vehicle_type === 'moto' ? 'moto' : 'carro'}</h3>
    <p class="mut small">Los pasajeros que eligen conductor la ven en la lista. Tómala de lado, de día, con el vehículo completo y sin personas. MachiGo la revisa antes de mostrarla.</p>
    ${d.vehicle_photo_url ? `<img class="vph" src="${esc(d.vehicle_photo_url)}" alt="Foto de tu vehículo" loading="lazy">` : ''}
    <p class="small">${st}</p>
    <div class="row wrap2"><label class="btn2 file">${S.vpBusy ? 'Subiendo…' : d.vehicle_photo_url ? 'Cambiar foto' : 'Subir foto'}<input type="file" accept="image/*" data-up="vphoto" ${S.vpBusy ? 'disabled' : ''} aria-label="Foto del vehículo"></label>
    ${d.vehicle_photo_url ? '<button type="button" class="btn3" data-a="vpdel">Quitar</button>' : ''}</div></div>`;
}
async function uploadVPhoto(file) {
  if (!/^image\//.test(file.type)) { toast('Elige una imagen (JPG, PNG o WebP).', 'err'); return; }
  S.vpBusy = true; render();
  try {
    const blob = await toJpeg(file, 900, false);
    const path = uid() + '/vehiculo-' + (S.driver.vehicle_type || 'moto') + '.jpg'; // una foto por vehículo
    const up = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '31536000' });
    if (up.error) throw up.error;
    const url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
    const { error } = await sb.rpc('set_vehicle_photo', { p_url: url });
    if (error) throw error;
    S.driver.vehicle_photo_url = url; S.driver.vehicle_photo_ok = false; toast('¡Foto enviada! MachiGo la revisa y te avisa.', 'ok');
  } catch (e) { toastErr(e); }
  S.vpBusy = false; render();
}
async function removeVPhoto() {
  const { error } = await sb.rpc('set_vehicle_photo', { p_url: null });
  if (error) { toastErr(error); return; }
  await sb.storage.from('avatars').remove([uid() + '/vehiculo-' + (S.driver.vehicle_type || 'moto') + '.jpg', uid() + '/vehiculo.jpg']);
  S.driver.vehicle_photo_url = null; S.driver.vehicle_photo_ok = false; toast('Foto quitada.'); render();
}
// ---- QR del conductor ----
const pickOn = () => !!(S.pickD && S.svc === 'viaje' && S.veh === S.pickD.vehicle_type);
function pickClear() { S.pickD = null; try { localStorage.removeItem('mg_pickdrv'); } catch (e) { /* nada */ } }
function pickHTML() {
  const d = S.pickD;
  return `<div class="pickd"><span class="av" aria-hidden="true">${avatarIn(d)}</span><div><small>${d.src === 'amigo' ? '🤝 Le pides a tu amigo' : '🎯 Conductor elegido por QR'}</small><b>${esc(d.full_name || 'Conductor')}</b>
    <span>${VEH[d.vehicle_type] || ''} · ${esc(d.vehicle_desc || '')} · Placa ${esc(d.plate || '')}</span>${d.online ? '' : '<span class="bad">Ahora está desconectado; igual le avisamos.</span>'}</div>
    <button type="button" class="linkbtn" data-a="pickx">Quitar</button></div>`;
}
let qrJs = null;
const loadQRjs = () => qrJs || (qrJs = new Promise((ok, ko) => { if (window.qrcode) return ok(window.qrcode); const s = document.createElement('script'); s.src = 'vendor/qrcode.js'; s.onload = () => ok(window.qrcode); s.onerror = () => { qrJs = null; ko(new Error('qr')); }; document.head.appendChild(s); }));
const imgLoad = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const drvLink = id => `https://machig0.github.io/MACHIGO/?c=${id}&ref=qr-conductor`;
async function drvShare(id) {
  const url = drvLink(id), text = 'Pídeme tu viaje directo en MachiGo 🏍️🚗';
  if (navigator.share) { try { await navigator.share({ title: 'MachiGo', text, url }); } catch (e) { /* cancelado */ } return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Enlace copiado. Pégalo en WhatsApp o en tus redes.', 'ok'); }
  catch (e) { prompt('Copia tu enlace:', url); }
}
async function drvPoster(id) {
  const { data: d, error } = await sb.rpc('driver_card', { p_driver: id }); if (error || !d) throw new Error('conductor');
  const qr = await loadQRjs(); const q = qr(0, 'H'); q.addData(drvLink(d.id)); q.make();
  const W = 1240, H = 1748, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const sans = 'Inter, "Segoe UI", Roboto, system-ui, sans-serif';
  const g = x.createRadialGradient(W / 2, H * .4, 80, W / 2, H * .45, 1100); g.addColorStop(0, '#0b7a5a'); g.addColorStop(.55, '#065F46'); g.addColorStop(1, '#033d2d');
  x.fillStyle = g; x.fillRect(0, 0, W, H); x.textAlign = 'center';
  x.fillStyle = '#FBBF24'; x.font = `900 96px ${sans}`; x.fillText('¿Necesitas un viaje?', W / 2, 150);
  x.fillStyle = '#ECFDF5'; x.font = `600 50px ${sans}`; x.fillText('Escanéame y pídemelo desde MachiGo', W / 2, 230);
  // foto + nombre
  const av = await imgLoad(d.avatar_url), R = 120, cy = 400;
  x.save(); x.beginPath(); x.arc(W / 2, cy, R + 10, 0, 7); x.fillStyle = '#FBBF24'; x.fill(); x.beginPath(); x.arc(W / 2, cy, R, 0, 7); x.fillStyle = '#033d2d'; x.fill(); x.clip();
  if (av) { const s = Math.max(2 * R / av.width, 2 * R / av.height); x.drawImage(av, W / 2 - av.width * s / 2, cy - av.height * s / 2, av.width * s, av.height * s); }
  else { x.fillStyle = '#fff'; x.font = `800 96px ${sans}`; x.textBaseline = 'middle'; x.fillText(initials(d.full_name), W / 2, cy + 4); x.textBaseline = 'alphabetic'; }
  x.restore();
  x.fillStyle = '#fff'; x.font = `800 70px ${sans}`; x.fillText(d.full_name || 'Conductor', W / 2, cy + R + 100);
  x.fillStyle = '#A7F3D0'; x.font = `600 44px ${sans}`; x.fillText(`${VEH[d.vehicle_type] || ''} · ${d.vehicle_desc || ''} · Placa ${d.plate || ''}`, W / 2, cy + R + 165);
  // QR
  const n = q.getModuleCount(), box = 720, top = 760, bx = (W - box) / 2;
  x.fillStyle = '#FBBF24'; x.beginPath(); x.roundRect(bx - 22, top - 22, box + 44, box + 44, 56); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(bx, top, box, box, 40); x.fill();
  const pad = 46, cell = (box - pad * 2) / n; x.fillStyle = '#033d2d';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(bx + pad + k * cell, top + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
  x.fillStyle = '#ECFDF5'; x.font = `700 46px ${sans}`; x.fillText("Abre la cámara · escanea · pide tu viaje", W / 2, top + box + 96);
  x.fillStyle = '#FBBF24'; x.font = `900 62px ${sans}`; x.fillText('MachiGo', W / 2, H - 70);
  const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `qr-${(first(d.full_name) || 'conductor').toLowerCase()}-${(d.plate || '').toLowerCase()}.png`; a.click();
  toast(d.vehicle_type === 'moto' ? 'QR descargado. Imprímelo y pégalo en tu moto o tu casco.' : 'QR descargado. Imprímelo y pégalo en el carro.', 'ok');
}
// Solicitudes por aceptar: primero las que lo eligieron a él, con lo que gana y el botón a la vista
const pickMin = t => Math.max(1, Math.round((Date.parse(t.requested_until) - Date.parse(t.created_at)) / 60000));
const minWord = n => n === 1 ? '1 minuto' : n + ' minutos';
const openSort = () => [...S.open].sort((a, b) => (b.requested_driver === uid()) - (a.requested_driver === uid()));
// Barra fija: hay un viaje esperando y el conductor está en otra pantalla o bajó en la suya
function reqBar() {
  let e = $('#reqbar'); const on = !!(S.session && S.driver && S.driver.online && !S.dTrip && S.open.length && CD.list().length && !(S.trip && S.view === 'p')), seen = S.view === 'd' && $('#reqs') && !panel.querySelector('.cd-pg');
  if (!on || seen) { if (e) e.remove(); return; }
  const Q = CD.list(), t = Q[0], k = Q.length + '-' + t.id; if (e && e.dataset.k === k) return; if (e) e.remove();
  e = document.createElement('button'); e.type = 'button'; e.id = 'reqbar'; e.dataset.k = k;
  e.innerHTML = `<span class="rb-i" aria-hidden="true">${isEnv(t) ? '📦' : t.vehicle_type === 'moto' ? '🛵' : '🚗'}</span><span><b>${Q.length === 1 ? '1 viaje esperando' : Q.length + ' viajes esperando'}</b><small>Ganas ${fx(t.total - t.commission)}</small></span><em>Ver</em>`;
  e.onclick = () => { if (S.view !== 'd') { S.view = 'd'; lastFit = ''; if (map) clearMarkers(); enterView(); } CD.home(); lastFit = ''; render(); };
  document.body.appendChild(e);
}
/* ================= Amigos (amigos.js, se descarga al abrirlo) ================= */
let AM = null, amP = null; S.amN = 0;
const loadAM = () => amP || (amP = new Promise((ok, no) => {
  const c = document.createElement('link'), j = document.createElement('script'); c.rel = 'stylesheet'; c.href = 'amigos.css'; j.src = 'amigos.js'; let n = 0; const done = () => { if (++n === 2) ok(); };
  c.onload = j.onload = done; c.onerror = j.onerror = () => { amP = null; c.remove(); j.remove(); no(new Error('No se pudo abrir. Revisa tu conexión e intenta otra vez.')); }; document.head.append(c, j);
}).then(() => { AM = window.MGAM({ S, sb, esc, uid, avatarIn, timeAgo, toast, toastErr, sfx, first, fx, VEH, brand: 'MachiGo', link: 'https://machig0.github.io/MACHIGO/?amigo=', ask: amAsk, home: amKeep, qr: loadQRjs, scan: t => V.scan(t), find: q => V.amFind(q), photo: u => V.thumb(u),
    places: q => (q.trim() ? localSearch(q).slice(0, 12) : ['plaza bolivar', 'terminal', 'hospital', 'estadio', 'mercado'].flatMap(x => localSearch(x).slice(0, 1))).filter((p, i, L) => L.findIndex(y => y.n === p.n) === i),
    shop: (b, p) => V.goShop(b, p), goto: (n, ll) => { if (S.trip) { toast('Ya tienes un viaje en curso.', 'err'); return false; } goTo(n, ll); return true; },
    closed: () => { if (S.view !== 'd' || !S.dTrip) render(); } }); }));
async function openAM(o) { try { await loadAM(); await AM.open(o); } catch (e) { toastErr(e); } }
// Mandar a un amigo un producto, una tienda o el viaje: { kind, id, title, img }
async function giveAM(x) { try { await loadAM(); await AM.give(x); } catch (e) { toastErr(e); } }
// Pedirle el viaje a un amigo conductor: queda elegido y solo falta el destino
async function amAsk(x) {
  if (S.trip) { toast('Ya tienes un viaje en curso.', 'err'); return false; }
  const { data, error } = await sb.rpc('driver_card', { p_driver: x.uid }); if (error || !data) { toast('Ahora no puede recibir viajes. Escríbele por el chat.', 'err'); return false; }
  S.pickD = { ...data, src: 'amigo' }; S.veh = data.vehicle_type; S.svc = 'viaje'; S.done = null; goView('p'); return true;
}
function amBadge() { document.querySelectorAll('.am-bdg,.am-hb').forEach(e => { e.textContent = S.amN || ''; e.hidden = !S.amN; }); $('#hchat').setAttribute('aria-label', S.amN ? `Chats: ${S.amN} sin leer` : 'Chats'); }
const amBdg = () => `<i class="am-bdg" ${S.amN ? '' : 'hidden'}>${S.amN || ''}</i>`;
// «Tu gente» en Inicio: la lista se guarda en el teléfono y solo se vuelve a pedir si hay algo nuevo o pasaron 12 horas
const LS_AM = 'machigo-gente', amGet = () => { const c = lsGet(LS_AM, null); return c && c.u === uid() ? c : null; };
function amKeep(D) {
  const L = D.list.filter(x => x.st === 'amigos').concat(D.groups).sort((a, b) => Date.parse(b.last ? b.last.at : 0) - Date.parse(a.last ? a.last.at : 0));
  S.amN = D.list.filter(x => x.st === 'in' || x.unread).length + D.groups.filter(x => x.unread && !x.muted).length;
  try { localStorage.setItem(LS_AM, JSON.stringify({ u: uid(), at: Date.now(), n: S.amN, ask: D.list.filter(x => x.st === 'in').length, L: L.slice(0, 14).map(x => ({ k: x.k + x.id, n: x.name, a: x.avatar_url, f: x.k === 'g' ? x.members.slice(0, 4).map(m => ({ n: m.name, a: m.avatar_url })) : null, un: x.muted ? 0 : x.unread, t: x.last ? x.last.body : '' })) })); } catch (e) { /* sin espacio */ }
  amBadge(); const e = $('#hgente'); if (e) e.innerHTML = genteHTML();
}
async function amLoad() {
  try {
    const { data } = await sb.rpc('friends_badge'), c = amGet(); if (data == null) return; if (data !== S.amN) { S.amN = data; amBadge(); }
    if (c && c.n === data && !data && Date.now() - c.at < 432e5) return;
    const r = await sb.rpc('friends_home'); if (r.data) amKeep({ list: r.data.list.map(x => ({ ...x, k: 'f' })), groups: (r.data.groups || []).map(x => ({ ...x, k: 'g' })) });
  } catch (e) { /* sin señal: queda lo guardado */ }
}
function genteHTML() {
  const c = amGet(); if (!c) return ''; const av = x => avatarIn({ avatar_url: x.a, full_name: x.n });
  if (!c.L.length) return `<div class="hgn-0"><img src="st/dias.webp" width="140" height="140" alt="" loading="lazy"><h3>${c.ask ? 'Alguien te quiere agregar' : 'Escríbete con tu gente'}</h3><p>${c.ask ? 'Mira quién es y empiecen a escribirse.' : 'Manda un sticker, una tienda o avisa que vas llegando.'}</p><button type="button" data-a="${c.ask ? 'amigos' : 'amadd'}">${c.ask ? 'Ver quién es' : 'Buscar amigos'}</button></div>`;
  const u = c.L.find(x => x.un), face = (x, k = '') => x.f ? `<span class="hgn-a g ${k}">${x.f.map(m => `<i>${av(m)}</i>`).join('')}</span>` : `<span class="hgn-a ${k}">${av(x)}</span>`;
  return `${u ? `<button type="button" class="hgn-u" data-a="amchat" data-v="${u.k}">${face(u, 's')}<span><b>${esc(u.f ? u.n : first(u.n))}${u.un > 1 ? `: ${u.un} mensajes` : ' te escribió'}</b><small>${esc(u.t)}</small></span><em aria-hidden="true">›</em></button>` : ''}
    <div class="hgn-h"><h3>Tu gente</h3><button type="button" data-a="amigos">Ver chats</button></div>
    <div class="hgn">${`<button type="button" data-a="amadd"><span class="hgn-a add" aria-hidden="true">+</span><span class="t">Agregar</span></button>`}${c.L.map(x => `<button type="button" data-a="amchat" data-v="${x.k}" aria-label="Chat con ${esc(x.n)}${x.un ? `, ${x.un} sin leer` : ''}">${face(x, x.un ? 'n' : '')}<span class="t">${esc(x.f ? x.n : first(x.n))}</span></button>`).join('')}</div>`;
}
// Anuncio del chat: una sola vez por persona, hasta el 31 de enero. Luego sigue el anuncio normal de Novedades.
function chatNews() {
  const K = 'mg_novchat';
  if (S.trip || S.dTrip || $('#pmodal') || Date.now() > Date.parse('2027-02-01T00:00:00-04:00')) return false;
  try { if (localStorage.getItem(K)) return false; localStorage.setItem(K, '1'); } catch (e) { return false; }
  const d = !!(S.driver && S.driver.status === 'aprobado'), n = S.amN, prev = document.activeElement, el = document.createElement('div');
  el.id = 'pmodal'; el.className = 'pmodal';
  el.innerHTML = `<div class="pbox" role="dialog" aria-modal="true" aria-labelledby="pmt"><button type="button" class="px" data-cn="x" aria-label="Cerrar">×</button>
    <div class="cn-art" aria-hidden="true"><p class="a">Mijo, ¿me buscas a las 7?</p><p class="b"><i></i><i></i><i></i><span>¡Listo, doña! Ahí estaré 🛵</span></p></div>
    <div class="pbody"><p class="ptag">Nuevo en MachiGo</p><h2 id="pmt">${d ? 'Chatea con tus clientes fijos' : 'Chatea con tu conductor de confianza'}</h2>
      <p>${d ? 'Mándense mensajes, notas de voz y stickers, y que te pidan el viaje directo a ti.' : 'Mándale mensajes, notas de voz y stickers, y pídele el viaje directo.'}</p>
      ${n ? '<p class="cn-w">💬 Ya hay alguien esperando tu respuesta</p>' : ''}
      <button type="button" class="btn" data-cn="go">${n ? 'Ver quién es' : d ? 'Agregar clientes' : 'Agregar a mi conductor'}</button><button type="button" class="btn3" data-cn="x">Ahora no</button></div></div>`;
  const close = () => { document.removeEventListener('keydown', key); el.remove(); if (prev && prev.focus) prev.focus({ preventScroll: true }); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'Tab') { const f = [...el.querySelectorAll('button')], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); } };
  el.addEventListener('click', e => { const b = e.target.closest('[data-cn]'); if (e.target !== el && !b) return; close(); if (b && b.dataset.cn === 'go') openAM(); });
  document.addEventListener('keydown', key); document.body.appendChild(el);
  setTimeout(() => { const b = el.querySelector('[data-cn=go]'); if (b) b.focus({ preventScroll: true }); }, 50);
  return true;
}
const amCard = k => `<button type="button" class="amc" data-a="amigos"><span aria-hidden="true">🤝</span><span><b>${k === 'd' ? 'Mis pasajeros de confianza' : 'Pedirle a un amigo'}</b><small>${k === 'd' ? 'Agrégalos para que te pidan directo a ti' : 'Tus conductores de confianza'}</small></span>${amBdg()}<em aria-hidden="true">›</em></button>`;
function dHTML() {
  const d = S.driver;
  if (!d) return `<div class="pad"><div><h2>Maneja con MachiGo</h2><p class="mut">Regístrate como conductor o repartidor. Revisamos tus datos y te avisamos cuando estés aprobado.</p></div>
    ${B ? B.driverCard() : ''}
    <form id="fdrv" class="card">
      <label>Tipo de vehículo<select name="vehicle_type" id="regveh"><option value="moto" ${S.regVeh === 'moto' ? 'selected' : ''}>Moto</option><option value="carro" ${S.regVeh === 'carro' ? 'selected' : ''}>Carro</option></select></label>
      <label>Marca, modelo y color<input name="vehicle_desc" required minlength="2" maxlength="80" placeholder="Ej. Bera SBR negra"></label>
      <label>Placa<input name="plate" required minlength="4" maxlength="12" placeholder="Ej. AE1M23B" autocapitalize="characters"></label>
      ${S.profile && S.profile.phone ? '' : '<label>Tu teléfono<input name="phone" type="tel" required maxlength="20" placeholder="0414-1234567"></label>'}
      <div class="docs"><div><h3>Requisitos obligatorios</h3><p class="mut small">Foto clara o PDF (máximo 5 MB). Solo el equipo de MachiGo puede verlos.</p></div>
        ${regAvHTML()}
        ${DOCS.map(docRow).join('')}
        <label class="chk" id="helmetchk" ${S.regVeh === 'moto' ? '' : 'hidden'}><input type="checkbox" name="helmet_ok"> Confirmo que tengo casco para mí y para mi pasajero, y que los usaremos en cada viaje.</label>
      </div>
      <div class="docs"><div><h3>Tu Pago Móvil <span class="mut small" style="font-weight:500">(recomendado)</span></h3><p class="mut small">Para que los pasajeros te paguen. Puedes agregarlo después.</p></div>${pmFields('pm', {}, false)}</div>
      <button class="btn">Enviar registro</button>
    </form></div>`;
  return `<div class="pad"><div class="card"><h2>${d.status === 'pendiente' ? 'Tu registro está en revisión' : 'Tu cuenta de conductor está suspendida'}</h2>
    <p class="mut">${d.status === 'pendiente' ? 'Te avisaremos cuando estés aprobado. Mientras tanto puedes usar MachiGo como pasajero.' : d.act_baja_reason ? `Tu cuenta fue dada de baja por inactividad: ${d.act_baja_reason === 'viajes' ? `pasaron dos meses seguidos con menos de ${(S.act && S.act.min) || 3} viajes completados` : `pasaste ${(S.act && S.act.baja_days) || 14} días sin conectarte`}. Si quieres volver a manejar, comunícate con MachiGo para reactivarla.` : 'Comunícate con MachiGo para más información.'}</p>
    <p>${VEH[d.vehicle_type]} · ${esc(d.vehicle_desc)} · Placa ${esc(d.plate)}</p>
    <p class="ok small">✓ Documentos recibidos${d.helmet_path ? ' · ✓ Casco' : ''}${S.profile && S.profile.avatar_url ? ' · ✓ Foto' : ''}</p>
    <button type="button" class="btn3" data-a="dreload">Revisar de nuevo</button></div>${B && d.status === 'pendiente' ? B.driverCard() : ''}
    ${d.status === 'pendiente' ? profileCard(d) : ''}</div>`;
}

// Pasajero: ruidos chistosos mientras espera (le suenan a él y al conductor). Límite en el servidor: 1 cada 30 s, 10 por viaje.
function paxHonkCard(t) {
  if (S.paxHonkTrip !== t.id) {
    S.paxHonkTrip = t.id; S.paxHonkLeft = null;
    sb.from('trip_honks').select('id', { count: 'exact', head: true }).eq('trip_id', t.id).eq('by_pax', true)
      .then(({ count }) => { S.paxHonkLeft = Math.max(0, 10 - (count || 0)); if (S.view === 'p') render(); });
  }
  const left = S.paxHonkLeft, off = S.paxHonkWait || left === 0;
  return `</div><div class="honks paxh"><p><b>😜 Mándale un ruido mientras esperas</b> <span class="mut small">${left == null ? '' : left > 0 ? `· te quedan ${left}` : '· ya no quedan'}</span></p>
    <div class="hgrid">${paxHonks().map(s => `<button type="button" class="hbtn" data-a="paxhonk" data-v="${s.id}" ${off ? 'disabled' : ''}>${honkPic(s) ? `<img src="${honkPic(s)}" alt="" width="44" height="44">` : `<span aria-hidden="true">${esc(s.emoji)}</span>`}${esc(s.name)}</button>`).join('')}</div>
    ${S.paxHonkWait ? '<p class="mut small">Puedes mandar otro en 30 segundos.</p>' : ''}</div><div class="row wrap2" style="justify-content:center;gap:18px">`;
}
function honkCard(t) {
  if (S.honkTrip !== t.id) {
    S.honkTrip = t.id; S.honkLeft = null;
    sb.from('trip_honks').select('id', { count: 'exact', head: true }).eq('trip_id', t.id)
      .then(({ count }) => { S.honkLeft = Math.max(0, 15 - (count || 0)); if (S.view === 'd') render(); });
  }
  const left = S.honkLeft;
  return `<div class="honks"><p><b>Avísale con un sonido</b> <span class="mut small">${left == null ? '' : left > 0 ? `· te quedan ${left}` : '· ya no quedan'}</span></p>
    <div class="hgrid">${drvHonks().map(s => `<button type="button" class="hbtn" data-a="honk" data-v="${s.id}" ${S.honkWait || left === 0 ? 'disabled' : ''}><span aria-hidden="true">${esc(s.emoji)}</span>${esc(s.name)}</button>`).join('')}</div></div>`;
}

// Siguiente paso del viaje. Al terminar, el panel muestra cuánto cobrar
async function advance(v, b) {
  if (!S.dTrip) return; b.disabled = true;
  const { data, error } = await sb.rpc('advance_trip', { p_trip: S.dTrip.id, p_status: v });
  if (error) { toastErr(error); b.disabled = false; return; }
  if (data.status === 'completado') {
    aviso('terminada');
    const was = uniform(S.driver).earned;
    CD.ended(data, S.dPass); S.dTrip = null; unsub('dtrip'); lastFit = ''; render(); // el cobro sale de una vez, aunque la señal sea lenta
    const r = await sb.from('drivers').select('*').eq('id', uid()).maybeSingle(); if (r.data) S.driver = r.data;
    if (!was && uniform(S.driver).earned) setTimeout(() => toast('¡Desbloqueaste el Uniforme oficial MachiGo!', 'ok'), 3400);
    await loadBal();
    if (!S.driver.online) { stopGps(); unsub('open'); S.open = []; setTimeout(() => toast('Llegaste al límite de comisiones por pagar. Paga a MachiGo para seguir recibiendo servicios.', 'err'), 3400); }
    await loadEarn(); await loadOpen();
  }
  else S.dTrip = data;
  lastFit = ''; render();
}

/* ================= Admin ================= */
// Ayudantes: administradores con permisos limitados (la base de datos también lo controla)
const isAdm = () => !!(S.profile && S.profile.role === 'admin');
const isStaff = () => isAdm() || !!(S.profile && S.profile.staff);
const STAFF_TABS = ['live', 'trips', 'drivers', 'places', 'biz', 'coupons'];
function aFix() { if (!isAdm() && S.aTab !== 'home' && !STAFF_TABS.includes(S.aTab)) S.aTab = 'trips'; }
// El panel se descarga aparte, solo para quien administra
let PN = null, pnT = null;
const loadPN = () => pnT || (pnT = new Promise((ok, no) => {
  const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'panel.css';
  const j = document.createElement('script'); j.src = 'panel.js'; let n = 0; const done = () => { if (++n === 2) ok(); };
  c.onload = j.onload = done; c.onerror = j.onerror = () => { pnT = null; c.remove(); j.remove(); no(new Error('No se pudo abrir el panel. Revisa tu internet.')); };
  document.head.append(c, j);
}).then(() => { PN = window.MGPN({ S, sb, panel, esc, fx, norm, toast, toastErr, render, isAdm, first, bike: ART.bike, off: [!IC && 'ic', !T && 'term', !G && 'wheel', !G && 'points', !G && 'promo', !R && 'reto', !GC && 'gc'].filter(Boolean) }); }));
function pnGo(t, f) {
  if (t === 'drivers') S.aDf = f || 'todos'; else if (t === 'biz') { S.aBs = ['hist', 'testi'].includes(f) ? f : 'lista'; if (V) V.aFilter(f === 'pendiente' ? f : 'todos'); }
  S.aTab = t; S.confirm = null; S.aPin = null; S.aDq = S.aPq = ''; if (map) clearMarkers(); if (t === 'home' && PN) PN.enter(); render(); window.scrollTo(0, 0); loadAdmin();
}
const staffName = id => ((S.aStaff || []).find(x => x.id === id) || {}).full_name || 'un ayudante';
async function loadAdmin() {
  aFix(); const tab = S.aTab;
  if (!PN) { try { await loadPN(); PN.enter(); } catch (e) { toastErr(e); return; } if (S.view === 'a') render(); }
  if (tab === 'home') { await PN.load(); return; }
  if (!S.aP) PN.load();
  if (tab === 'live') { await liveLoad(); liveSub(); return; }
  if (tab === 'drivers') {
    const [r, s, rq] = await Promise.all([
      sb.from('drivers').select('*, profiles(full_name, avatar_url)').order('created_at', { ascending: false }).then(withPhones),
      sb.from('app_settings').select('*').eq('id', 1).maybeSingle(),
      sb.rpc('driver_requirements')
    ]);
    const { data, error } = r; if (s.data) S.settings = s.data;
    S.aReq = Object.fromEntries((rq.data || []).map(x => [x.driver_id, x.missing || []]));
    if (error) toastErr(error); S.aDrivers = (data || []).filter(d => d.vehicle_desc !== 'Eliminado');
  } else if (tab === 'places') {
    const { data, error } = await sb.from('places').select('*').order('created_at', { ascending: false });
    if (error) toastErr(error); S.aPlaces = data || []; S.places = S.aPlaces.filter(p => p.active);
  } else if (tab === 'ic') { if (IC) await IC.loadAdmin();
  } else if (tab === 'pay') {
    const [b, p, d] = await Promise.all([
      sb.rpc('driver_balances'),
      sb.from('commission_payments').select('*').eq('kind', 'comision').order('created_at', { ascending: false }).limit(40),
      sb.from('drivers').select('id, plate, vehicle_type, online, pm_phone, profiles(full_name, avatar_url)').then(withPhones)
    ]);
    if (b.error) toastErr(b.error);
    const dm = Object.fromEntries((d.data || []).map(x => [x.id, x]));
    S.aBal = (b.data || []).map(x => ({ ...x, d: dm[x.driver_id] || {} })).sort((x, y) => y.debt - x.debt);
    S.aPays = (p.data || []).map(x => ({ ...x, d: dm[x.driver_id] || {} }));
  } else if (tab === 'sounds') {
    const { data, error } = await sb.from('honk_sounds').select('*').order('sort').order('created_at');
    if (error) toastErr(error); S.aHonks = data || []; S.honks = S.aHonks.filter(x => x.active);
  } else if (T && tab === 'term') {
    await T.loadAdmin();
  } else if (G && G.ADMIN_TABS.some(t => t[0] === tab)) {
    await G.loadAdmin(tab);
  } else if (R && tab === 'reto') {
    await R.loadAdmin();
  } else if (GC && tab === 'gc') {
    await GC.loadAdmin();
  } else if (tab === 'biz') {
    if (V) await V.loadAdmin();
  } else if (tab === 'visits') {
    const { data, error } = await sb.rpc('visit_stats', { p_days: 30 });
    if (error) toastErr(error); S.aVisits = data || null;
  } else if (tab === 'coupons') {
    const { data, error } = await sb.from('coupons').select('*').is('owner_id', null).order('created_at', { ascending: false });
    if (error) toastErr(error); S.aCoupons = data || [];
    if (isAdm()) { const sl = await sb.rpc('admin_list_staff'); S.aStaff = sl.data || []; }
  } else if (tab === 'infl') {
    const [r, ap, st] = await Promise.all([sb.rpc('admin_influencers'), sb.rpc('admin_influencer_apps'), sb.from('app_settings').select('ref_min_followers').eq('id', 1).maybeSingle()]);
    if (r.error) toastErr(r.error); S.aInfl = r.data || { list: [], settings: {} };
    S.aInflApps = ap.data || []; S.aInflMin = st.data ? st.data.ref_min_followers : 1000;
  } else if (tab === 'people') {
    const all = []; let error = null; for (let o = 0; ; o += 1000) { const r = await sb.rpc('admin_people').range(o, o + 999); if (r.error) { error = r.error; break; } all.push(...(r.data || [])); if (!r.data || r.data.length < 1000) break; } if (error) toastErr(error); S.aPeople = all;
  } else if (tab === 'act') {
    const { data, error } = await sb.rpc('admin_driver_activity');
    if (error) toastErr(error); S.aAct = data || null;
  } else if (tab === 'staff') {
    const { data, error } = await sb.rpc('admin_list_staff');
    if (error) toastErr(error); S.aStaff = data || [];
  } else if (tab === 'fares') {
    const [f, s] = await Promise.all([sb.from('fares').select('*'), sb.from('app_settings').select('*').eq('id', 1).maybeSingle()]);
    S.fares = f.data || S.fares; S.settings = s.data || S.settings;
  } else {
    const [t, st] = await Promise.all([
      sb.from('trips').select('*, passenger:profiles!trips_passenger_id_fkey(full_name), driver:drivers!trips_driver_id_fkey(plate, profiles(full_name))').neq('status', 'cancelado').order('created_at', { ascending: false }).limit(40),
      sb.from('trips').select('total, commission').eq('status', 'completado').gte('completed_at', todayStart())
    ]);
    if (t.error) toastErr(t.error);
    S.aTrips = t.data || [];
    if (isAdm()) { const mv = await sb.rpc('admin_daily_moves', { p_days: 30 }); if (mv.error) toastErr(mv.error); S.aMoves = mv.data || []; } else S.aMoves = [];
    const r = st.data || [];
    S.aStats = { n: r.length, total: r.reduce((s, x) => s + +x.total, 0), com: r.reduce((s, x) => s + +x.commission, 0) };
  }
  if (S.view === 'a') render();
}
/* ================= Admin: En vivo ================= */
// Todo lo que pasa en MachiGo en tiempo real: conductores conectados, viajes activos y actividad.
const hhmm = iso => new Date(iso).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
const first = n => String(n || '').trim().split(/\s+/)[0] || '';
function lvName(id, fb) { const L = S.live; return id && L && L.names[id] ? L.names[id] : fb; }
function lvDrv(id) { const d = S.live && S.live.drivers[id]; return d ? `${first(lvName(id, 'Conductor'))} (${d.plate})` : first(lvName(id, 'Un conductor')); }
function lvEvent(t, st, at) {
  const pas = first(lvName(t.passenger_id, 'Un cliente')), drv = lvDrv(t.driver_id), env = isEnv(t), what = env ? 'envío' : 'viaje';
  const veh = VEH[t.vehicle_type] ? VEH[t.vehicle_type].toLowerCase() : '';
  const m = {
    buscando: ['🙋', `${pas} pidió ${env ? 'un envío' : 'un viaje'} en ${veh} · ${fx(t.total)}${t.origin_label ? ' · desde ' + t.origin_label : ''}`],
    aceptado: ['✅', `${drv} aceptó el ${what} de ${pas}`],
    llego: ['📍', `${drv} llegó a buscar a ${pas}`],
    en_viaje: ['🛣️', `${drv} empezó el ${what} de ${pas}`],
    completado: ['🏁', `${drv} terminó el ${what} de ${pas} · ${fx(t.total)}`],
    cancelado: ['❌', `${t.cancelled_by === 'conductor' ? drv + ' canceló' : t.cancelled_by === 'admin' ? 'Admin canceló' : pas + ' canceló'} el ${what} #${t.id}${t.cancel_reason ? ' · ' + t.cancel_reason : ''}`]
  }[st];
  return m ? { at: at || new Date().toISOString(), ic: m[0], tx: m[1], st, id: t.id } : null;
}
async function lvNames(ids) {
  const L = S.live, need = [...new Set(ids.filter(x => x && !L.names[x]))];
  if (!need.length) return;
  const [{ data }, ph] = await Promise.all([sb.from('profiles').select('id, full_name').in('id', need), phonesOf(need)]);
  for (const p of data || []) { L.names[p.id] = p.full_name || ''; L.phones[p.id] = ph[p.id] || ''; }
}
async function liveLoad() {
  const L = S.live || (S.live = { drivers: {}, trips: {}, feed: [], names: {}, phones: {}, avatars: {}, done: 0, earn: 0, focus: null });
  const [d, t, td] = await Promise.all([
    sb.from('drivers').select('id, vehicle_type, vehicle_desc, plate, online, lat, lng, status, profiles(full_name, avatar_url)').eq('status', 'aprobado').then(withPhones),
    sb.from('trips').select('*').in('status', ACTIVE).order('created_at'),
    sb.from('trips').select('*').gte('created_at', todayStart()).order('created_at', { ascending: false }).limit(60)
  ]);
  if (d.error || t.error) toastErr(d.error || t.error);
  L.drivers = {};
  for (const x of d.data || []) { L.drivers[x.id] = x; if (x.profiles) L.avatars[x.id] = x.profiles.avatar_url || ''; if (x.profiles) { L.names[x.id] = x.profiles.full_name || ''; L.phones[x.id] = x.profiles.phone || ''; } }
  L.trips = Object.fromEntries((t.data || []).map(x => [x.id, x]));
  // Pedidos de tiendas atrasados (más de 15 min sin aceptar o sin estar listos)
  if (PG) await PG.admLoad();
  if (isAdm()) {
    const lo = await sb.from('orders').select('id, status, fulfillment, customer_name, subtotal, updated_at, businesses(name, phone)').in('status', ['nuevo', 'aceptado']).eq('late_off', false).gt('items_count', 0)
      .lt('updated_at', new Date(Date.now() - 15 * 60000).toISOString()).gt('created_at', new Date(Date.now() - 864e5).toISOString()).order('updated_at');
    L.late = lo.data || [];
  } else L.late = [];
  const today = td.data || [];
  await lvNames([...Object.values(L.trips), ...today].flatMap(x => [x.passenger_id, x.driver_id]));
  const done = today.filter(x => x.status === 'completado');
  L.done = done.length; L.earn = done.reduce((a, x) => a + +x.commission, 0);
  // Actividad de hoy reconstruida con las horas de cada viaje
  const ev = [];
  for (const x of today) {
    ev.push(lvEvent(x, 'buscando', x.created_at));
    if (x.accepted_at) ev.push(lvEvent(x, 'aceptado', x.accepted_at));
    if (x.arrived_at) ev.push(lvEvent(x, 'llego', x.arrived_at));
    if (x.started_at) ev.push(lvEvent(x, 'en_viaje', x.started_at));
    if (x.completed_at) ev.push(lvEvent(x, 'completado', x.completed_at));
    if (x.cancelled_at) ev.push(lvEvent(x, 'cancelado', x.cancelled_at));
  }
  const live = L.feed.filter(e => e.live);
  L.feed = [...ev.filter(Boolean), ...live].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 40);
  if (S.view === 'a' && S.aTab === 'live') render();
}
function liveSub() {
  if (ch.live) return;
  ch.live = sb.channel('admin-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, pl => liveTrip(pl))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drivers' }, pl => liveDrv(pl.new))
    .subscribe();
  timers.live = setInterval(() => { if (!document.hidden) liveLoad(); }, 60000);
}
let lvT = 0;
const lvRender = () => { clearTimeout(lvT); lvT = setTimeout(() => { if (S.view === 'a' && S.aTab === 'live') render(); }, 250); };
async function liveTrip(pl) {
  const L = S.live; if (!L || !pl.new || !pl.new.id) return;
  const n = pl.new, prev = L.trips[n.id], was = prev ? prev.status : pl.eventType === 'INSERT' ? null : undefined;
  await lvNames([n.passenger_id, n.driver_id]);
  if (ACTIVE.includes(n.status)) L.trips[n.id] = n; else delete L.trips[n.id];
  if (n.status !== was) {
    const e = lvEvent(n, n.status); if (e) { e.live = true; L.feed.unshift(e); L.feed.length = Math.min(L.feed.length, 40); }
    if (n.status === 'completado') { L.done++; L.earn += +n.commission || 0; }
    if (n.status === 'aceptado' && e) { toast(e.ic + ' ' + e.tx, 'ok'); if (navigator.vibrate) navigator.vibrate(120); }
  }
  lvRender();
}
function liveDrv(n) {
  const L = S.live; if (!L || !n || !n.id) return;
  const prev = L.drivers[n.id];
  if (!prev && n.status !== 'aprobado') return;
  L.drivers[n.id] = { ...(prev || {}), ...n };
  if (!prev || prev.online !== n.online) {
    if (prev) { L.feed.unshift({ at: new Date().toISOString(), ic: n.online ? '🟢' : '⚪', tx: `${lvDrv(n.id)} se ${n.online ? 'conectó' : 'desconectó'}`, live: true }); L.feed.length = Math.min(L.feed.length, 40); }
    lvRender();
  } else if (S.view === 'a' && S.aTab === 'live' && map) drawLive();
}
function drawLive() {
  const L = S.live; if (!map || !L) return;
  const keep = ['live'], lines = [], pts = [];
  const busy = new Set(Object.values(L.trips).map(t => t.driver_id).filter(Boolean));
  for (const d of Object.values(L.drivers)) {
    if (!d.online || d.lat == null) continue;
    const k = 'lv' + d.id; keep.push(k); pts.push([d.lat, d.lng]);
    drvMarker(k, [d.lat, d.lng], d, busy.has(d.id));
  }
  for (const t of Object.values(L.trips)) {
    const o = [t.origin_lat, t.origin_lng], de = [t.dest_lat, t.dest_lng], dr = L.drivers[t.driver_id];
    const car = dr && dr.lat != null ? [dr.lat, dr.lng] : null;
    if (t.status === 'en_viaje') { keep.push('lx' + t.id); setMarker('lx' + t.id, de, 'd', `#${t.id} destino`); if (car) lines.push([car, de, '#065F46']); pts.push(de); }
    else { keep.push('lo' + t.id); setMarker('lo' + t.id, o, t.status === 'buscando' ? 't' : 'o', `#${t.id} ${ST[t.status]}`); if (car && t.status === 'aceptado') lines.push([car, o, '#D97706']); pts.push(o); }
  }
  clearMarkers(keep);
  if (liveLines) map.removeLayer(liveLines);
  liveLines = L_lines(lines);
  const f = L.focus && L.trips[L.focus];
  if (f) { map.setView(f.status === 'en_viaje' ? [f.dest_lat, f.dest_lng] : [f.origin_lat, f.origin_lng], 16); L.focus = null; lastFit = 'live'; }
  else fitOnce('live', pts.length ? pts : [C.center]);
}
// Marcador del conductor: foto pequeña (o iniciales) y su nombre debajo
function drvMarker(key, ll, d, busy) {
  const nm = lvName(d.id, 'Conductor'), av = S.live.avatars[d.id];
  const html = `<div class="dpin${busy ? ' busy' : ''}"><span class="dav">${av ? `<img src="${esc(av)}" alt="">` : esc(initials(nm))}</span><b>${esc(first(nm))}</b></div>`;
  const title = `${nm} · ${VEH[d.vehicle_type] || ''} ${d.plate} · ${busy ? 'ocupado' : 'libre'}`;
  const m = mk[key];
  if (m && m._h === html) { m.setLatLng(ll); return; }
  if (m) map.removeLayer(m);
  mk[key] = window.L.marker(ll, { icon: window.L.divIcon({ className: '', html, iconSize: [36, 36], iconAnchor: [18, 18] }), title, keyboard: false, zIndexOffset: 500 }).addTo(map);
  mk[key]._h = html;
  mk[key].bindTooltip(title, { direction: 'top', offset: [0, -20] });
}
function L_lines(lines) {
  return window.L.layerGroup(lines.map(([a, b, c]) => window.L.polyline([a, b], { color: c, weight: 4, opacity: .85, dashArray: '2 8', interactive: false }))).addTo(map);
}
function liveHTML() {
  const L = S.live;
  if (!L) return '<h2>En vivo</h2><p class="mut">Cargando…</p>';
  const on = Object.values(L.drivers).filter(d => d.online), trips = Object.values(L.trips).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const busy = new Set(trips.map(t => t.driver_id).filter(Boolean)), nb = trips.filter(t => t.status === 'buscando').length;
  const cnt = v => on.filter(d => d.vehicle_type === v).length;
  let h = `<div class="stats s4"><div><b>${on.length}</b><span>Conectados · ${cnt('moto')} moto · ${cnt('carro')} carro</span></div><div><b${nb ? ' class="warnn"' : ''}>${nb}</b><span>Buscando conductor</span></div><div><b>${trips.length - nb}</b><span>En curso</span></div><div><b>${L.done}</b><span>Completados hoy${isAdm() ? ` · ${fx(L.earn)} comisión` : ''}</span></div></div>`;
  if (!S.pushOn && isAdm()) h += `<div class="card">${pushRow()}<p class="mut small">Actívalas en este teléfono para que te llegue un aviso cada vez que un conductor acepte un viaje.</p></div>`;
  if ((L.late || []).length) h += `<div class="card" style="border:2px solid #F59E0B"><h3>⚠️ Pedidos atrasados</h3><p class="mut small">Llevan más de 15 minutos sin que la tienda los acepte o los marque listos. Llama a la tienda.</p><div class="list">${L.late.map(o => {
    const b = o.businesses || {}, min = Math.round((Date.now() - Date.parse(o.updated_at)) / 60000);
    return `<div class="it"><div class="row between"><b>#${o.id} · ${esc(b.name || 'Tienda')}</b><span class="badge w">${o.status === 'nuevo' ? 'sin aceptar' : 'sin estar listo'} · ${min} min</span></div>
      <p class="small">🙋 ${esc(o.customer_name || 'Cliente')} · ${fx(o.subtotal)} · ${o.fulfillment === 'delivery' ? 'Delivery' : 'Retiro'}${b.phone ? ` · <a href="tel:${esc(b.phone)}">📞 Llamar a la tienda</a>` : ''}</p>
      <button type="button" class="btn3" data-a="latehide" data-v="${o.id}">Quitar de la pantalla</button></div>`;
  }).join('')}</div></div>`;
  if (PG) h += PG.admHTML();
  h += `<div class="card"><h3>Viajes activos</h3>${trips.length ? `<div class="list">${trips.map(t => {
    const ph = L.phones[t.passenger_id], dph = t.driver_id && L.phones[t.driver_id];
    return `<div class="it"><div class="row between"><b>#${t.id} · ${isEnv(t) ? 'Envío' : 'Viaje'} ${VEH[t.vehicle_type].toLowerCase()} · ${fx(t.total)}</b><span class="badge ${t.status === 'buscando' ? 'w' : ''}">${ST[t.status]}</span></div>
      <p class="small">🙋 ${esc(lvName(t.passenger_id, 'Cliente'))}${ph ? ` · <a href="tel:${esc(ph)}">${esc(ph)}</a>` : ''}</p>
      ${t.driver_id ? `<p class="small">🛵 ${esc(lvDrv(t.driver_id))}${dph ? ` · <a href="tel:${esc(dph)}">${esc(dph)}</a>` : ''}</p>` : ''}
      <p class="mut small">${esc(t.origin_label || 'Origen')} → ${esc(t.dest_label || 'Destino')} · ${kmf(t.distance_km)} · ${PAY[t.payment_method]} · pidió ${esc(timeAgo(t.created_at))}</p>
      <button type="button" class="btn3" data-a="lfocus" data-v="${t.id}">Ver en el mapa</button></div>`; }).join('')}</div>` : '<p class="mut">No hay viajes en este momento.</p>'}</div>`;
  h += `<div class="card"><h3>Conductores conectados</h3>${on.length ? `<div class="list">${on.map(d => `<div class="it"><div class="row between"><span><b>${esc(lvName(d.id, 'Conductor'))}</b><br><span class="mut small">${VEH[d.vehicle_type]} · ${esc(d.plate)}</span></span><span class="badge ${busy.has(d.id) ? 'w' : ''}" style="flex:none">${busy.has(d.id) ? 'ocupado' : 'libre'}</span></div></div>`).join('')}</div>` : '<p class="mut">Nadie conectado ahora.</p>'}</div>`;
  h += `<div class="card"><h3>Actividad de hoy</h3>${L.feed.length ? `<div class="feed">${L.feed.map(e => `<p class="small"><span class="mut">${esc(hhmm(e.at))}</span> ${e.ic} ${esc(e.tx)}</p>`).join('')}</div>` : '<p class="mut">Todavía no hay movimiento hoy.</p>'}</div>`;
  return h;
}
function visitsHTML() {
  const v = S.aVisits;
  if (!v) return '<h2>Visitas</h2><p class="mut">Cargando…</p>';
  const n = x => Number(x || 0).toLocaleString('es-VE');
  const t = v.today || {}, days = v.days || [], max = Math.max(1, ...days.map(d => d.visitors));
  const dlabel = d => new Date(d + 'T12:00:00').toLocaleDateString('es-VE', { weekday: 'short', day: 'numeric', month: 'short' });
  const srcMax = Math.max(1, ...(v.sources || []).map(s => s.visitors));
  return `<p class="mut small">Personas que abren el enlace de MachiGo, tengan cuenta o no. Cada teléfono cuenta una vez por día.</p>
    <div class="vstat"><div class="hero"><b>${n(t.visitors)}</b><span>personas hoy</span><small>${n(t.nuevos)} nuevas · ${n(t.hits)} visitas · ayer ${n(v.yesterday)}</small></div>
      <div><b>${n(v.d7)}</b><span>últimos 7 días</span></div><div><b>${n(v.d30)}</b><span>últimos 30 días</span></div><div><b>${n(v.total)}</b><span>en total${v.since ? ' desde ' + new Date(v.since + 'T12:00:00').toLocaleDateString('es-VE', { day: 'numeric', month: 'short' }) : ''}</span></div></div>
    <div class="card"><h3>Personas por día</h3><p class="mut small">Últimos 30 días · toca una barra para ver el día</p>
      <div class="vbars" role="img" aria-label="Personas por día en los últimos 30 días">${days.map(d => `<button type="button" class="vbar" data-a="vday" data-v="${esc(d.day)}|${d.visitors}|${d.nuevos}|${d.hits}" aria-label="${esc(dlabel(d.day))}: ${d.visitors} personas" style="--h:${d.visitors ? Math.max(3, d.visitors / max * 100) : 0}%"><i></i></button>`).join('')}</div>
      <div class="small mut" style="display:flex;justify-content:space-between"><span>${days.length ? esc(dlabel(days[0].day)) : ''}</span><span>hoy</span></div>
      <p class="small" id="vdayinfo" aria-live="polite">${S.aVday || 'Máximo en un día: <b>' + n(max === 1 && !days.some(d => d.visitors) ? 0 : max) + '</b> personas.'}</p>
      <details><summary class="small" style="cursor:pointer">Ver como tabla</summary><table class="vtable"><thead><tr><th>Día</th><th>Personas</th><th>Nuevas</th><th>Visitas</th></tr></thead><tbody>${days.slice().reverse().map(d => `<tr><td>${esc(dlabel(d.day))}</td><td>${n(d.visitors)}</td><td>${n(d.nuevos)}</td><td>${n(d.hits)}</td></tr>`).join('')}</tbody></table></details></div>
    <div class="card"><h3>¿De dónde llegan?</h3><p class="mut small">Últimos 30 días. Para saber qué publicación funciona mejor, comparte el enlace con <b>?ref=</b> al final, por ejemplo <b>…/MACHIGO/?ref=facebook</b>.</p>
      ${(v.sources || []).length ? `<div class="vsrc">${v.sources.map(s => `<div><span>${esc(s.source)}</span><i style="--w:${s.visitors / srcMax * 100}%"></i><b>${n(s.visitors)}</b></div>`).join('')}</div>` : '<p class="mut">Todavía no hay visitas.</p>'}
      <p class="small">📲 ${n(v.installed)} la abrieron como app instalada · 👤 ${n(v.logged)} entraron con su cuenta (30 días)</p></div>
    ${v.push ? `<div class="card"><h3>🔔 Personas con avisos activados</h3><p class="vpush-n"><b>${n(v.push.users)}</b> de ${n(v.push.accounts)} cuentas${v.push.today ? ` · <span class="ok">+${n(v.push.today)} hoy</span>` : ''}</p>
      <div class="reto-bar" role="progressbar" aria-label="Cuentas con avisos" aria-valuemin="0" aria-valuemax="${v.push.accounts}" aria-valuenow="${v.push.users}"><i style="width:${v.push.accounts ? Math.min(100, v.push.users / v.push.accounts * 100) : 0}%"></i></div>
      <p class="mut small">Solo a estas personas les llegan los avisos del Reto, el inglés diario y sus viajes. Comparte <b>…/MACHIGO/?ref=avisos</b>: abre MachiGo con la invitación a activarlos (y ganan 20 MachiPuntos).</p></div>` : ''}
    <div class="card"><h3>🛟 Copia de seguridad</h3><p class="mut small">Descarga en tu teléfono un archivo con todos los datos de MachiGo (usuarios, conductores, viajes, negocios, productos, pedidos y cobros). Si algún día pasa algo con el servidor, con ese archivo se puede recuperar todo. Hazlo una vez por semana y guárdalo en tu Drive o correo.</p>
      <p class="small">${localStorage.getItem('machigo-respaldo') ? 'Última copia: <b>' + esc(new Date(+localStorage.getItem('machigo-respaldo')).toLocaleDateString('es-VE', { day: 'numeric', month: 'long', year: 'numeric' })) + '</b>' : '<b>Todavía no has descargado ninguna copia.</b>'}</p>
      <button type="button" class="btn2" data-a="backup">⬇️ Descargar copia de seguridad</button></div>
    <button type="button" class="btn3" data-a="atab" data-v="visits">Actualizar</button>`;
}
async function downloadBackup(btn) {
  btn.disabled = true; const t = btn.textContent; btn.textContent = 'Preparando…';
  try {
    const { data, error } = await sb.rpc('admin_backup');
    if (error) { toastErr(error); return; }
    const d = new Date(), name = `machigo-respaldo-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      try { await navigator.share({ files: [file], title: 'Copia de seguridad MachiGo' }); } catch (e) { if (e.name === 'AbortError') return; throw e; }
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    localStorage.setItem('machigo-respaldo', String(Date.now()));
    toast('Copia de seguridad lista. Guárdala en un lugar seguro.', 'ok');
    if (S.view === 'a' && S.aTab === 'visits') render();
  } catch (e) { toastErr(e); } finally { btn.disabled = false; btn.textContent = t; }
}
function movesHTML() {
  const M = S.aMoves || [], today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
  const yest = new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
  const dl = d => d === today ? 'Hoy' : d === yest ? 'Ayer' : new Date(d + 'T12:00:00').toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'short' });
  const sum = (rows, k) => rows.reduce((a, x) => a + +x[k], 0);
  const since = n => { const c = new Date(Date.now() - (n - 1) * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' }); return M.filter(x => x.day >= c); };
  const w = since(7);
  return `<div class="card"><h3>📊 Movimientos</h3><p class="mut small">Lo que se hace cada día. Solo cuenta servicios completados (los cancelados no suman). La comisión ya descuenta los cupones, que paga la app.</p>
    <div class="stats"><div><b>${fx(sum(w, 'cobrado'))}</b><span>Cobrado 7 días · ${sum(w, 'servicios')} servicios</span></div><div><b>${fx(sum(w, 'comision'))}</b><span>Comisión 7 días</span></div><div><b>${fx(sum(M, 'comision'))}</b><span>Comisión 30 días · ${fx(sum(M, 'cobrado'))} cobrado</span></div></div>
    ${M.length ? `<div class="list">${M.map(x => `<div class="it"><div class="row between"><b style="text-transform:capitalize">${esc(dl(x.day))}</b><b>${fx(x.cobrado)}</b></div>
      <p class="small">${x.servicios} ${x.servicios == 1 ? 'servicio' : 'servicios'} · ${x.viajes} ${x.viajes == 1 ? 'viaje' : 'viajes'} · ${x.envios} ${x.envios == 1 ? 'envío' : 'envíos'} · 🛵 ${x.moto} · 🚗 ${x.carro}</p>
      <p class="mut small">Comisión ${fx(x.comision)}${+x.descuentos ? ` · cupones −${fx(x.descuentos)}` : ''} · ${x.conductores} ${x.conductores == 1 ? 'conductor' : 'conductores'}</p></div>`).join('')}</div>` : '<p class="mut">Todavía no hay servicios completados en los últimos 30 días.</p>'}</div>`;
}
const PKIND = [['todos', 'Todos'], ['pasajeros', 'Pasajeros'], ['conductores', 'Conductores'], ['emprendedores', 'Emprendedores'], ['sinced', 'Sin cédula'], ['sinuso', 'Sin actividad']];
const DRVST = { pendiente: 'pendiente', aprobado: 'aprobado', rechazado: 'rechazado', suspendido: 'suspendido' };
function pFilter(k, x) { return k === 'pasajeros' ? !x.driver_status && !x.business : k === 'conductores' ? !!x.driver_status : k === 'emprendedores' ? !!x.business : k === 'sinced' ? !x.cedula : k === 'sinuso' ? !x.driver_status && !x.business && !x.viajes && x.role !== 'admin' && !x.staff : true; }
function peopleHTML() {
  const P = S.aPeople || [], k = S.pKind || 'todos';
  const cnt = kk => P.filter(x => pFilter(kk, x)).length;
  return `<p class="mut small">Solo tú ves esta lista y las cédulas.</p>
    <div class="stats s4"><div><b>${P.length}</b><span>Registrados</span></div><div><b>${cnt('conductores')}</b><span>Conductores</span></div><div><b>${cnt('emprendedores')}</b><span>Emprendedores</span></div><div><b>${P.length - cnt('sinced')}</b><span>Con cédula</span></div></div>
    <div class="pnfl" role="group" aria-label="Filtrar personas">${PKIND.map(([kk, n]) => `<button type="button" data-a="peoplek" data-v="${kk}" aria-pressed="${k === kk}">${n} <b>${cnt(kk)}</b></button>`).join('')}</div>
    <div class="row wrap2"><input id="pq" type="search" value="${esc(S.aPq || '')}" autocomplete="off" placeholder="Buscar nombre, teléfono, correo o cédula" aria-label="Buscar persona" style="flex:1"><button type="button" class="btn3" data-a="pcsv" style="flex:none">Descargar</button></div>
    <p class="mut small" id="pqn" role="status">${peopleNote()}</p>
    <div class="pl" id="plist">${peopleRows()}</div>`;
}
// Busca entre todas las personas del grupo, no solo entre las que se ven
const pDig = v => String(v || '').replace(/\D/g, '').replace(/^(58|0)+/, '');
function peopleFind() {
  const L = (S.aPeople || []).filter(x => pFilter(S.pKind || 'todos', x)), raw = (S.aPq || '').trim(); if (!raw) return L;
  const w = norm(raw).split(' ').filter(Boolean), num = /^[-+\s().vVeE\d]+$/.test(raw) ? pDig(raw) : '';
  if (!w.length) return [];
  return L.filter(x => { const t = x.q || (x.q = norm([x.full_name, x.phone, x.email, x.cedula, x.plate, x.business].join(' '))); return w.every(k => t.includes(k)) || (num.length > 2 && (pDig(x.phone).includes(num) || pDig(x.cedula).includes(num))); });
}
function peopleNote() {
  const n = peopleFind().length, q = (S.aPq || '').trim();
  return (q && n ? `${n} ${n === 1 ? 'encontrada' : 'encontradas'}. ` : '') + (n > 400 ? `Se muestran 400 de ${n}. Escribe arriba para buscar entre todas.` : '');
}
function peopleRows() {
  const L = peopleFind(), q = (S.aPq || '').trim(), g = S.pKind && S.pKind !== 'todos';
  const d = t => t ? new Date(t).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  return L.slice(0, 400).map(x => `<details class="pd" data-k="p${x.id}"${(S.pdo || {})['p' + x.id] ? ' open' : ''}>
      <summary><span class="av">${esc(initials(x.full_name))}</span><span class="pd-x"><b>${esc(x.full_name || 'Sin nombre')}</b><small>${esc(x.phone || x.email || 'Sin teléfono')}${x.zone === 'sj' ? ' · ' + ZNAME.sj : ''}</small></span>${x.role === 'admin' ? '<span class="badge">Admin</span>' : x.staff ? '<span class="badge">Ayudante</span>' : x.driver_status ? `<span class="badge ${x.driver_status === 'aprobado' ? '' : 'w'}">${VEH[x.vehicle] || 'Conductor'}</span>` : x.business ? '<span class="badge">Tienda</span>' : x.cedula ? '' : '<span class="badge w">sin cédula</span>'}</summary><div class="pd-b">
      <p class="small">🪪 ${x.cedula ? esc(x.cedula) : '<span class="mut">Sin cédula</span>'}${x.phone ? ` · <a href="tel:${esc(x.phone)}">${esc(x.phone)}</a>` : ''}</p>
      <p class="mut small">${esc(x.email || '')}${x.plate ? ' · Placa ' + esc(x.plate) : ''}${x.business ? ' · ' + esc(x.business) : ''}</p>
      <p class="mut small">Se registró ${esc(d(x.created_at))} · ${x.viajes} ${x.viajes == 1 ? 'viaje' : 'viajes'} como pasajero</p>
      <div class="row wrap2"><button type="button" class="btn3" data-a="pced" data-v="${x.id}">${x.cedula ? 'Corregir cédula' : 'Agregar cédula'}</button>${x.role !== 'admin' && x.id !== uid() ? `<button type="button" class="btn3 danger" data-a="adel" data-v="${x.id}" data-n="${esc(x.full_name || 'esta cuenta')}">Eliminar cuenta</button>` : ''}</div></div></details>`).join('') || `<p class="mut">${!q ? 'No hay personas en este grupo.' : `No encontré a nadie con «${esc(q)}»${g ? ' en este grupo. Toca «Todos» para buscar entre todas las personas' : ''}.`}</p>`;
}
function peopleCSV() {
  const P = (S.aPeople || []).filter(x => pFilter(S.pKind || 'todos', x));
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [['Nombre', 'Cédula', 'Teléfono', 'Correo', 'Tipo', 'Conductor', 'Vehículo', 'Placa', 'Negocio', 'Viajes como pasajero', 'Registro']]
    .concat(P.map(x => [x.full_name, x.cedula, x.phone, x.email, x.role === 'admin' ? 'Admin' : x.staff ? 'Ayudante' : x.driver_status ? 'Conductor' : x.business ? 'Emprendedor' : 'Pasajero', x.driver_status, x.vehicle, x.plate, x.business, x.viajes, (x.created_at || '').slice(0, 10)]));
  const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `personas-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function actAdminHTML() {
  const A = S.aAct; if (!A) return '<div class="card"><p class="mut">Cargando…</p></div>';
  const c = A.settings, now = Date.now(), days = x => Math.floor((now - new Date(x)) / 864e5);
  const late = A.day >= 20;
  const L = A.drivers || [];
  const baja = L.filter(x => x.baja_reason && x.status === 'suspendido');
  const warned = L.filter(x => x.status === 'aprobado' && (x.off_warned_at || (x.fail_prev && x.trips_month < c.min)));
  const risk = L.filter(x => x.status === 'aprobado' && !warned.includes(x) && (days(x.last_online_at) >= Math.max(3, c.warn_days - 3) || (late && x.trips_month < c.min)));
  const KIND = { aviso_viajes: '⚠️ Aviso por viajes', aviso_inactivo: '⚠️ Aviso por no conectarse', aviso_mitad: '⚠️ Recordatorio de viajes', baja_viajes: '⛔ Baja por viajes', baja_inactivo: '⛔ Baja por no conectarse', reactivado: '✅ Reactivado' };
  const fdate = x => new Date(x).toLocaleDateString('es-VE', { day: 'numeric', month: 'short' });
  const row = (x, kind) => {
    const off = days(x.last_online_at);
    const why = kind === 'baja' ? (x.baja_reason === 'viajes' ? `Dos meses con menos de ${c.min} viajes` : `${c.baja_days} días sin conectarse`) + ` · baja el ${fdate(x.baja_at)}`
      : [x.off_warned_at ? `Avisado el ${fdate(x.off_warned_at)} por no conectarse` : '', x.fail_prev && x.trips_month < c.min ? `Avisado: el mes pasado hizo ${x.trips_prev} viajes` : ''].filter(Boolean).join(' · ');
    return `<div class="it"><div class="row between"><b>${esc(x.name || 'Sin nombre')}</b><span class="badge ${kind === 'baja' ? 'x' : 'w'}">${VEH[x.vehicle] || ''} · ${esc(x.plate || '')}</span></div>
      <p class="mut small">${x.online ? '🟢 Conectado ahora' : off < 1 ? 'Se conectó hoy' : `${off} ${off === 1 ? 'día' : 'días'} sin conectarse`} · ${x.trips_month} de ${c.min} viajes este mes${x.phone ? ' · ' + esc(x.phone) : ''}</p>
      ${why ? `<p class="small">${esc(why)}</p>` : ''}
      ${(x.log || []).length ? `<p class="mut small">${x.log.map(l => `${KIND[l.kind] || l.kind} (${fdate(l.at)})`).join(' · ')}</p>` : ''}
      ${kind === 'baja' ? `<button type="button" class="btn3" data-a="dstat" data-v="${x.id}|aprobado">✅ Reactivar cuenta</button>` : x.phone ? `<a class="btn3" href="https://wa.me/58${esc(String(x.phone).replace(/\D/g, '').replace(/^0/, ''))}" target="_blank" rel="noopener">💬 Escribirle</a>` : ''}</div>`;
  };
  const sec = (t, list, kind, empty) => `<div class="card"><h3>${t} <span class="mut">(${list.length})</span></h3>${list.map(x => row(x, kind)).join('') || `<p class="mut small">${empty}</p>`}</div>`;
  return `<form id="fact" class="card"><h2>📉 Actividad de conductores</h2>
    <p class="mut small">Mínimo de viajes al mes: 1.er mes sin cumplir = aviso; 2.º mes seguido = baja. Sin conectarse: aviso a los días indicados, baja a los días de baja (siempre con aviso antes). Recordatorio «¡Conéctate hoy!» a las ~5 h desconectado (máx. 1 al día). Los avisos salen de 7 am a 9 pm.</p>
    <label class="chk"><input type="checkbox" name="on" ${c.on ? 'checked' : ''}> Reglas activadas</label>
    <div class="grid3"><label>Viajes al mes<input name="min" type="number" min="0" max="100" value="${c.min}"></label>
    <label>Aviso (días)<input name="warn" type="number" min="1" max="60" value="${c.warn_days}"></label>
    <label>Baja (días)<input name="baja" type="number" min="2" max="120" value="${c.baja_days}"></label></div>
    <button class="btn2">Guardar</button></form>
    ${sec('🟠 En riesgo', risk, 'risk', 'Nadie por ahora.')}
    ${sec('⚠️ Avisados', warned, 'warn', 'Nadie avisado.')}
    ${sec('⛔ Dados de baja', baja, 'baja', 'Nadie dado de baja.')}`;
}
function balList(L, none) {
  const lim = debtLimit(), nm = x => esc(x.d.profiles && x.d.profiles.full_name || 'Conductor') + (x.d.plate ? ' · ' + esc(x.d.plate) : '');
  return `<div class="list">${L.map(x => `<div class="it"><div class="drv"><span class="av" aria-hidden="true">${avatarIn(x.d.profiles)}</span><div style="flex:1;min-width:0">
        <div class="row between"><b>${nm(x)}</b>${+x.debt > lim ? '<span class="badge x">bloqueado</span>' : +x.debt > 0 ? '<span class="badge w">debe</span>' : +x.credit > 0 ? '<span class="badge">a favor ' + fx(x.credit) + '</span>' : '<span class="badge">al día</span>'}</div>
        <p class="small"><b>${fx(x.debt)}</b> por pagar${+x.credit > 0 ? ' · <b>le debes ' + fx(x.credit) + ' por cupones</b> (se descuenta de sus próximas comisiones)' : ''} · ${fx(x.earned)} en comisiones · ${fx(x.paid)} pagado${+x.pending ? ' · ' + fx(x.pending) + ' por revisar' : ''}</p>
        <p class="mut small">${x.d.pm_phone ? 'Tiene Pago Móvil' : 'Sin Pago Móvil'}${x.d.profiles && x.d.profiles.phone ? ' · ' + esc(x.d.profiles.phone) : ''}</p></div></div>
        ${S.addPay === x.driver_id ? `<form class="fadd row" data-id="${x.driver_id}"><input name="amount" type="number" inputmode="decimal" step="0.01" min="0.01" value="${(+x.debt).toFixed(2)}" aria-label="Monto recibido en dólares" required><button class="btn2" style="flex:none">Guardar</button></form>`
          : `<button type="button" class="btn3" data-a="addpay" data-v="${x.driver_id}">Registrar pago recibido</button>`}</div>`).join('') || `<p class="mut">${none}</p>`}</div>`;
}
const drvFilters = () => [['todos', 'Todos', () => true], ['pendiente', 'Por aprobar', d => d.status === 'pendiente'], ['foto', 'Foto por revisar', d => d.status === 'aprobado' && d.vehicle_photo_url && !d.vehicle_photo_ok], ['alt', 'Vehículo extra', d => d.alt_status === 'pendiente'],
  ['on', 'Conectados', d => d.online && d.status === 'aprobado'], ['moto', 'Motos', d => d.vehicle_type === 'moto'], ['carro', 'Carros', d => d.vehicle_type === 'carro'], ['uni', 'Uniforme por entregar', d => { const u = uniform(d); return u.earned && !d.uniform_delivered; }], ['suspendido', 'Suspendidos', d => d.status === 'suspendido']];
function aHTML() {
  if (!PN) return '<div class="pad"><p class="mut" role="status">Abriendo el panel…</p></div>';
  if (S.aTab === 'home') return `<div class="pad">${PN.homeHTML()}</div>`;
  let h = `<div class="pad pnb">${PN.bar(S.aTab)}`;
  if (!isAdm()) h += '<details class="pnf"><summary>¿Qué puedo hacer como ayudante?</summary><p class="small">Puedes ver el En vivo, cancelar viajes, aprobar, suspender o eliminar conductores, agregar, suspender o borrar tiendas, manejar los lugares y crear cupones. Reactivar lo suspendido lo hace el administrador.</p></details>';
  if (S.aTab === 'live') h += liveHTML();
  else if (S.aTab === 'visits') h += visitsHTML();
  else if (S.aTab === 'drivers') {
    const dq = norm(S.aDq || ''), DF = drvFilters(), f = DF.some(x => x[0] === S.aDf) ? S.aDf : 'todos', ok = DF.find(x => x[0] === f)[2];
    const L = [...S.aDrivers].sort((a, b) => (b.status === 'pendiente') - (a.status === 'pendiente') || !!b.online - !!a.online);
    h += `<label class="pnq2"><span class="sr">Buscar conductor</span><input id="dq" type="search" value="${esc(S.aDq || '')}" placeholder="Nombre, placa, teléfono o cédula" autocomplete="off"></label>
      <div class="pnfl" role="group" aria-label="Filtrar conductores">${DF.filter(x => x[0] === 'todos' || x[0] === f || S.aDrivers.some(x[2])).map(([k, n, t]) => `<button type="button" data-a="adf" data-v="${k}" aria-pressed="${k === f}">${n} <b>${S.aDrivers.filter(t).length}</b></button>`).join('')}</div>
      <p class="mut small" id="dqn" role="status"></p>
      <div class="pl" id="dlist">${L.filter(ok).map(d => {
      const p = d.profiles || {}, u = uniform(d), miss = (S.aReq || {})[d.id] || [], adm = isAdm(), tel = phoneDigits(p.phone);
      const key = norm([p.full_name, d.plate, d.vehicle_desc, p.phone, String(p.phone || '').replace(/\D/g, ''), d.cedula, d.status, VEH[d.vehicle_type], d.online ? 'conectado' : 'desconectado'].filter(Boolean).join(' '));
      const docs = [['license_path', 'Licencia'], ['vehicle_doc_path', 'Papeles'], ['helmet_path', 'Casco']].filter(([k]) => d[k]);
      return `<details class="pd" data-k="d${d.id}" data-s="${esc(key)}"${dq && !key.includes(dq) ? ' hidden' : ''}${(S.pdo || {})['d' + d.id] ? ' open' : ''}><summary><span class="av${d.online ? ' on' : ''}">${avatarIn(p)}</span><span class="pd-x"><b>${esc(p.full_name || 'Sin nombre')}</b><small>${VEH[d.vehicle_type]} · ${esc(d.plate)}${d.online ? ' · <i>conectado</i>' : ''}</small></span>${d.status === 'aprobado' ? (d.vehicle_photo_url && !d.vehicle_photo_ok ? '<span class="badge w">foto</span>' : `<span class="pd-n">${u.trips} <small>${u.trips === 1 ? 'servicio' : 'servicios'}</small></span>`) : `<span class="badge ${d.status === 'pendiente' ? 'w' : 'x'}">${d.status === 'pendiente' ? 'por aprobar' : 'suspendido'}</span>`}</summary><div class="pd-b">
        <p class="small">${esc(d.vehicle_desc)}${p.phone ? ' · ' + esc(p.phone) : ''}</p>
        <p class="small">${stars1(d)} · ${u.trips} servicios ${uniBadge(d)}</p>
        ${p.avatar_url ? '' : '<p class="small mut">Sin foto de perfil</p>'}
        ${tel ? `<div class="pd-c"><a class="btn2" href="https://wa.me/${tel}" target="_blank" rel="noopener">WhatsApp</a><a class="btn2" href="tel:${esc(p.phone)}">Llamar</a></div>` : ''}
        <div class="row wrap2">${docs.length ? docs.map(([k, n]) => `<button type="button" class="chip" data-a="doc" data-v="${esc(d[k])}">Ver ${n}</button>`).join('') : '<span class="mut small">Sin documentos (registro anterior)</span>'}${d.vehicle_type === 'moto' ? `<span class="small ${d.helmet_ok ? 'ok' : 'bad'}">${d.helmet_ok ? '✓ Confirmó casco' : '✗ Sin confirmar casco'}</span>` : ''}</div>
        ${altAdminHTML(d)}
        ${d.status === 'pendiente' ? (miss.length ? `<p class="small bad">Le falta: ${esc(miss.join(', '))}</p>` : '<p class="small ok">✓ Cumple todos los requisitos</p>') : ''}
        ${d.vehicle_photo_url ? `<div class="vprev"><img src="${esc(d.vehicle_photo_url)}" alt="Foto del vehículo" loading="lazy"><div><p class="small">${d.vehicle_photo_ok ? '<span class="ok">✓ Foto del vehículo aprobada</span>' : '<b>Foto del vehículo por revisar</b>'}</p>
          <div class="row wrap2">${d.vehicle_photo_ok ? '' : `<button type="button" class="btn2" data-a="vpok" data-v="${d.id}">Aprobar foto</button>`}<button type="button" class="btn3 danger" data-a="vpno" data-v="${d.id}">${d.vehicle_photo_ok ? 'Quitar foto' : 'Rechazar'}</button></div></div></div>` : ''}
        ${!adm ? '' : u.earned && !u.delivered ? `<button type="button" class="btn2" data-a="uni" data-v="${d.id}|1">${SHIRT} Marcar uniforme entregado</button>` : u.delivered ? `<button type="button" class="btn3" data-a="uni" data-v="${d.id}|0">Deshacer entrega del uniforme</button>` : ''}
        ${d.status !== 'aprobado' && (adm || (d.status === 'pendiente' && !miss.length)) ? `<button type="button" class="btn" data-a="dstat" data-v="${d.id}|aprobado">${d.status === 'suspendido' ? 'Reactivar' : 'Aprobar conductor'}</button>` : ''}
        ${d.status === 'aprobado' ? `<button type="button" class="btn3" data-a="drvqr" data-v="${d.id}">Descargar su QR</button>` : ''}
        <div class="pd-z">${(adm || d.id !== uid()) && d.status !== 'suspendido' ? `<button type="button" data-a="dstat" data-v="${d.id}|suspendido">Suspender</button>` : ''}
        ${d.id !== uid() ? `<button type="button" data-a="adel" data-v="${d.id}" data-n="${esc(p.full_name || 'este conductor')}">Eliminar cuenta</button>` : ''}</div></div></details>`; }).join('') || '<p class="mut">No hay conductores en este grupo.</p>'}</div>`;
  } else if (S.aTab === 'places') {
    const KINDS = ['Restaurante', 'Comida rápida', 'Tienda', 'Farmacia', 'Supermercado', 'Panadería', 'Salud', 'Escuela', 'Sector / urbanización', 'Oficina', 'Iglesia', 'Esquina', 'Punto de referencia', 'Lugar'];
    h += `<form id="fplace" class="card"><h2>Agregar lugar popular</h2><p class="mut small">Aparecerá en el buscador de todos los pasajeros. Ya están incluidos ${OSM_PLACES.length} lugares y calles de OpenStreetMap.</p>
      <label>Nombre<input name="name" maxlength="80" minlength="2" required placeholder="Ej. Arepera El Zuliano"></label>
      <label>Tipo<select name="kind">${KINDS.map(k => `<option>${k}</option>`).join('')}</select></label>
      <p id="apin" class="${S.aPin ? 'ok' : 'mut'} small">${S.aPin ? '✓ Ubicado en el mapa' : 'Toca el mapa (arriba) donde está el lugar.'}</p>
      <button class="btn">Guardar lugar</button></form>
      <div class="list">${S.aPlaces.map(p => `<div class="it"><div class="row between"><b>${esc(p.name)}</b><span class="badge">${esc(p.kind)}</span></div>
        <div class="row wrap2"><button type="button" class="btn3" data-a="plsee" data-v="${p.lat},${p.lng}">Ver en el mapa</button><button type="button" class="btn3 danger" data-a="pldel" data-v="${p.id}">${S.confirm === 'l' + p.id ? '¿Seguro? Borrar' : 'Borrar'}</button></div></div>`).join('') || '<p class="mut">Todavía no agregaste lugares.</p>'}</div>`;
  } else if (S.aTab === 'sounds') {
    h += `<form id="fhonk" class="card"><h2>Agregar sonido</h2><p class="mut small"><b>Del conductor:</b> los manda cuando ya llegó. <b>Del pasajero:</b> los manda mientras espera su moto y suenan en los dos teléfonos. Usa audios cortos (1 a 3 segundos) de máximo 300 KB: MP3, M4A, OGG o WAV.</p>
      <div class="row wrap2"><label style="flex:1;min-width:160px">Nombre<input name="name" maxlength="30" minlength="2" required placeholder="Ej. ¡Epa, bájate!"></label><label style="width:96px">Emoji<input name="emoji" maxlength="8" value="🔔" required></label></div>
      <label>¿Quién lo manda?<select name="for_pax"><option value="0">El conductor (cuando ya llegó)</option><option value="1">El pasajero (mientras espera)</option></select></label>
      <label>Archivo de audio<input type="file" name="file" accept="audio/*" required></label>
      <button class="btn">Subir sonido</button></form>
      <div class="list">${S.aHonks.map(s => `<div class="it"><div class="row between"><b>${esc(s.emoji)} ${esc(s.name)}</b><span class="row" style="gap:6px"><span class="badge">${s.for_pax ? 'pasajero' : 'conductor'}</span><span class="badge${s.active ? '' : ' w'}">${s.active ? 'Activo' : 'Pausado'}</span></span></div>
        <div class="row wrap2"><button type="button" class="btn3" data-a="hplay" data-v="${s.id}">▶ Escuchar</button><button type="button" class="btn3" data-a="htog" data-v="${s.id}">${s.active ? 'Pausar' : 'Activar'}</button><button type="button" class="btn3 danger" data-a="hdel" data-v="${s.id}">${S.confirm === 'h' + s.id ? '¿Seguro? Borrar' : 'Borrar'}</button></div></div>`).join('') || '<p class="mut">No hay sonidos.</p>'}</div>`;
  } else if (S.aTab === 'ic') { h += IC && isAdm() ? IC.adminHTML() : '';
  } else if (S.aTab === 'pay') {
    const lim = debtLimit(), tot = S.aBal.reduce((a, x) => a + +x.debt, 0), pend = S.aPays.filter(p => p.status === 'reportado');
    const nm = x => esc(x.d.profiles && x.d.profiles.full_name || 'Conductor') + (x.d.plate ? ' · ' + esc(x.d.plate) : '');
    h += `<div class="stats"><div><b>${fx(tot)}</b><span>Te deben</span></div><div><b>${pend.length}</b><span>Pagos por revisar</span></div><div><b>${S.aBal.filter(x => +x.debt > lim).length}</b><span>Bloqueados</span></div></div>`;
    h += `<h3>Pagos reportados</h3><div class="list">${pend.map(p => `<div class="it"><div class="row between"><b>${nm(p)}</b><b>${fx(p.amount)}</b></div>
        <p class="mut small">${esc(timeAgo(p.created_at))} · Referencia <b>${esc(p.reference || '—')}</b> · ${bsf(p.amount, rate())}</p>
        <p class="small mut">Revisa en tu banco que llegó antes de confirmar.</p>
        <div class="row wrap2"><button type="button" class="btn2" data-a="pconf" data-v="${p.id}">Confirmar</button><button type="button" class="btn3 danger" data-a="prej" data-v="${p.id}">${S.confirm === 'p' + p.id ? '¿Seguro? Rechazar' : 'Rechazar'}</button></div></div>`).join('') || '<p class="mut">No hay pagos por revisar.</p>'}</div>`;
    h += `<h3>Deuda por conductor</h3>${balList(S.aBal.filter(x => +x.debt > 0 || +x.pending || S.addPay === x.driver_id), 'Nadie te debe ahora.')}${(L0 => L0.length ? `<details class="pnf"><summary>${L0.length} ${L0.length === 1 ? 'conductor al día' : 'conductores al día'}</summary>${balList(L0, '')}</details>` : '')(S.aBal.filter(x => !(+x.debt > 0 || +x.pending || S.addPay === x.driver_id)))}`;
    const done = S.aPays.filter(p => p.status !== 'reportado').slice(0, 15);
    if (done.length) h += `<h3>Historial</h3><p class="mut small">Toca "Editar" para corregir un pago registrado por error.</p><div class="list">${done.map(p => S.editPay === p.id
      ? `<form class="fedpay it" data-id="${p.id}"><p class="small"><b>${nm(p)}</b> · ${esc(timeAgo(p.created_at))} · ${esc(p.reference || '—')}</p>
        <div class="row"><input name="amount" type="number" inputmode="decimal" step="0.01" min="0.01" value="${(+p.amount).toFixed(2)}" aria-label="Monto en dólares" required>
        <select name="status" aria-label="Estado"><option value="confirmado"${p.status === 'confirmado' ? ' selected' : ''}>confirmado</option><option value="rechazado"${p.status === 'rechazado' ? ' selected' : ''}>rechazado</option><option value="reportado">por revisar</option></select></div>
        <div class="row wrap2"><button class="btn2">Guardar</button><button type="button" class="btn3" data-a="edpayx">Cancelar</button><button type="button" class="btn3 danger" data-a="delpay" data-v="${p.id}">${S.confirm === 'dp' + p.id ? '¿Seguro? Borrar' : 'Borrar pago'}</button></div></form>`
      : `<div class="row between small"><span>${esc(timeAgo(p.created_at))} · ${nm(p)} · ${fx(p.amount)}</span><span class="row" style="gap:6px"><span class="badge ${p.status === 'rechazado' ? 'x' : ''}">${p.status}</span>${isAdm() ? `<button type="button" class="btn3" style="padding:2px 8px" data-a="edpay" data-v="${p.id}">Editar</button>` : ''}</span></div>`).join('')}</div>`;
  } else if (S.aTab === 'coupons') {
    h += `<form id="fcup" class="card" novalidate><h2>Crear cupón</h2>
      <div class="grid2">
        <label>Código<input name="code" maxlength="20" placeholder="MACHIQUES10" autocapitalize="characters" required></label>
        <label>Tipo<select name="discount_type"><option value="pct">% de descuento</option><option value="fix">Monto fijo ($)</option></select></label>
        <label>Valor<input name="value" type="number" min="0.1" step="0.1" placeholder="10" required></label>
        <label>Vehículo<select name="vehicle"><option value="all">Moto y carro</option><option value="moto">Solo moto</option><option value="carro">Solo carro</option></select></label>
        <label>Usos en total<input name="max_uses" type="number" min="1" step="1" placeholder="Sin límite"></label>
        <label>Usos por persona<input name="per_user_limit" type="number" min="1" step="1" value="1"></label>
        <label>Vence<input name="expires_on" type="date"></label>
      </div>
      <label class="chk"><input type="checkbox" name="first_trip_only"> Solo para el primer viaje</label>
      <button class="btn">Crear cupón</button></form>
      <div class="list">${S.aCoupons.map(c => `<div class="it"><div class="row between"><b style="font-size:18px">${esc(c.code)}</b><span class="badge ${c.active ? '' : 'w'}">${c.active ? 'Activo' : 'Pausado'}</span></div>
        <p class="mut small">${c.discount_type === 'pct' ? Number(c.value) + '%' : fx(c.value)} de descuento · ${c.vehicle === 'all' ? 'moto y carro' : 'solo ' + c.vehicle} · ${c.used_count}/${c.max_uses || '∞'} usos · ${c.per_user_limit} por persona${c.expires_on ? ' · vence ' + esc(c.expires_on) : ''}${c.first_trip_only ? ' · solo primer viaje' : ''}</p>
        ${isAdm() && c.created_by && c.created_by !== uid() ? `<p class="small mut">Creado por ${esc(staffName(c.created_by))}</p>` : ''}
        ${isAdm() ? `<div class="row wrap2"><button type="button" class="btn3" data-a="ctog" data-v="${c.id}">${c.active ? 'Pausar' : 'Activar'}</button>
        <button type="button" class="btn3 danger" data-a="cdel" data-v="${c.id}">${S.confirm === 'c' + c.id ? '¿Seguro? Borrar' : 'Borrar'}</button></div>` : ''}</div>`).join('') || '<p class="mut">No hay cupones todavía.</p>'}</div>`;
  } else if (T && S.aTab === 'term') {
    h += T.adminHTML();
  } else if (G && G.ADMIN_TABS.some(t => t[0] === S.aTab)) {
    h += G.adminHTML(S.aTab);
  } else if (R && S.aTab === 'reto') {
    h += R.adminHTML();
  } else if (GC && S.aTab === 'gc') {
    h += GC.adminHTML();
  } else if (S.aTab === 'biz') {
    h += V ? V.adminHTML() : '';
  } else if (S.aTab === 'people') {
    h += peopleHTML();
  } else if (S.aTab === 'infl') {
    const I = S.aInfl || { list: [], settings: {} }, st = I.settings || {};
    const tot = I.list.reduce((a, x) => a + Math.max(0, x.earned - x.paid), 0);
    const apps = S.aInflApps || [], pend = apps.filter(x => x.status === 'pendiente');
    const sug = n => String(n || '').normalize('NFD').replace(/[^A-Za-z]/g, ' ').trim().split(/\s+/)[0].toUpperCase().slice(0, 12);
    const lk = (u, net) => { if (!u) return ''; const h2 = u.replace(/^@/, ''); return `<a href="https://www.${net === 'ig' ? 'instagram.com/' : 'tiktok.com/@'}${encodeURIComponent(h2)}" target="_blank" rel="noopener">${net === 'ig' ? 'IG' : 'TikTok'} ${esc(u)}</a>`; };
    h += `<div class="card"><h2>Solicitudes${pend.length ? ' (' + pend.length + ')' : ''}</h2>
      <p class="mut small">Revisa sus redes antes de aprobar: que tenga los seguidores que dice y que viva en la zona.</p>
      <div class="list">${pend.map(x => `<div class="it"><div class="row between"><b>${esc(x.name || 'Sin nombre')}</b><span class="badge">${Number(x.followers).toLocaleString('es-VE')} seg.</span></div>
        <p class="small">${[lk(x.instagram, 'ig'), lk(x.tiktok, 'tt')].filter(Boolean).join(' · ')}</p>
        <p class="mut small">${esc(x.email || '')}${x.phone ? ' · ' + esc(x.phone) : ''} · ${esc(x.zone)} · cédula ${x.cedula ? '✓ verificada' : '✗ no ha subido'}</p>
        <form id="fiapp-${x.id}" class="row wrap2" data-id="${x.id}"><input name="code" maxlength="20" value="${esc(sug(x.name))}" aria-label="Código" style="max-width:150px" autocapitalize="characters"><input name="note" maxlength="200" placeholder="Nota (si rechazas, el motivo)" aria-label="Nota">
        <button class="btn2" name="ok" value="1" style="flex:none">Aprobar</button><button class="btn3 danger" name="ok" value="0" style="flex:none">Rechazar</button></form></div>`).join('') || '<p class="mut">No hay solicitudes pendientes.</p>'}</div>
      <form id="finfmin" class="row wrap2" style="margin-top:8px"><label style="flex:1">Mínimo de seguidores<input name="min" type="number" min="0" step="100" value="${S.aInflMin || 1000}"></label><button class="btn3" style="flex:none;align-self:flex-end">Guardar</button></form></div>
      <form id="finfl" class="card"><h2>Agregar influencer</h2>
      <p class="mut small">La persona primero crea su cuenta en MachiGo. Se le crea su cupón (${Number(st.discount || 15)}% en el primer viaje) y en su perfil ve cuánto lleva ganado. Si el código ya existe (ej. RICHARD) se le asigna ese.</p>
      <div class="grid2"><label>Correo de su cuenta<input name="email" type="email" required autocomplete="off"></label>
      <label>Código<input name="code" maxlength="20" required placeholder="PAULA" autocapitalize="characters"></label></div>
      <button class="btn">Agregar influencer</button></form>
      <form id="finfset" class="card"><h2>Cuánto ganan</h2>
      <div class="grid2"><label>Bono por referido ($)<input name="reward" type="number" min="0" max="20" step="0.01" value="${Number(st.reward || 0.3)}"></label>
      <label>Cuando completa estos viajes<input name="trips" type="number" min="1" max="50" step="1" value="${st.trips || 3}"></label></div>
      <p class="mut small">El bono se calcula al momento en que el referido llega a esos viajes; cambiarlo no toca lo ya ganado.</p>
      <button class="btn2">Guardar</button></form>
      <p class="sect">Por pagar en total: <b>${fx(tot)}</b></p>
      <div class="list">${I.list.map(x => { const owed = Math.max(0, x.earned - x.paid); return `<div class="it"><div class="row between"><b>${esc(x.name || 'Sin nombre')}</b><span class="badge ${x.active ? '' : 'w'}">${esc(x.code)}${x.active ? '' : ' · pausado'}</span></div>
        <p class="mut small">${esc(x.email || '')}${x.phone ? ' · ' + esc(x.phone) : ''}${x.instagram ? ' · IG ' + esc(x.instagram) : ''}${x.tiktok ? ' · TikTok ' + esc(x.tiktok) : ''}</p>
        ${x.note ? `<p class="small">📝 ${esc(x.note)}</p>` : ''}
        <p class="small">Usaron el código: <b>${x.referred}</b> · ya cuentan: <b>${x.qualified}</b> · ganado ${fx(x.earned)} · pagado ${fx(x.paid)} · <b>debes ${fx(owed)}</b>${x.last_paid ? ' · último pago ' + new Date(x.last_paid).toLocaleDateString('es-VE') : ''}</p>
        ${owed > 0 ? `<form id="fipay-${x.user_id}" class="row wrap2" data-u="${x.user_id}"><input name="amount" type="number" min="0.01" step="0.01" max="${owed.toFixed(2)}" value="${owed.toFixed(2)}" aria-label="Monto pagado" style="max-width:120px"><input name="note" maxlength="200" placeholder="Referencia del Pago Móvil" aria-label="Referencia"><button class="btn2" style="flex:none">Marcar pagado</button></form>` : ''}
        <details class="iedit"><summary class="small" style="cursor:pointer;font-weight:700">✏️ Editar datos</summary>
          <form id="fiedit-${x.user_id}" class="list" data-u="${x.user_id}" style="margin-top:8px">
          <div class="grid2"><label>Código<input name="code" maxlength="20" required value="${esc(x.code)}" autocapitalize="characters"></label>
          <label>Instagram<input name="ig" maxlength="40" value="${esc(x.instagram || '')}" placeholder="@usuario"></label>
          <label>TikTok<input name="tt" maxlength="40" value="${esc(x.tiktok || '')}" placeholder="@usuario"></label>
          <label>Nota (solo tú la ves)<input name="note" maxlength="300" value="${esc(x.note || '')}"></label></div>
          <p class="mut small">Si cambias el código, el viejo deja de funcionar. Avísale para que actualice sus flyers.</p>
          <button class="btn2">Guardar cambios</button></form></details>
        <div class="row wrap2"><button type="button" class="btn3" data-a="itog" data-v="${x.user_id}">${x.active ? 'Pausar código' : 'Activar código'}</button>
        <button type="button" class="btn3 danger" data-a="idel" data-v="${x.user_id}">${S.confirm === 'i' + x.user_id ? (owed > 0 ? `¿Seguro? Le debes ${fx(owed)}. Eliminar` : '¿Seguro? Eliminar') : 'Eliminar influencer'}</button></div></div>`; }).join('') || '<p class="mut">Todavía no hay influencers.</p>'}</div>`;
  } else if (S.aTab === 'act') {
    h += actAdminHTML();
  } else if (S.aTab === 'clave') {
    h += claveHTML();
  } else if (S.aTab === 'staff') {
    h += `<form id="fstaff" class="card"><h2>Ayudantes</h2>
      <p class="mut small">Un ayudante puede ver el En vivo, cancelar viajes, aprobar conductores que tengan todos sus requisitos, agregar y editar tiendas de la Vitrina y crear cupones. No ve cobros, tarifas ni ajustes, y no puede borrar nada ni suspender a nadie.</p>
      <label>Correo de su cuenta<input name="email" type="email" required autocomplete="off" placeholder="La persona primero crea su cuenta en la app"></label>
      <button class="btn">Agregar ayudante</button></form>
      <div class="list">${(S.aStaff || []).map(x => `<div class="it"><div class="row between"><b>${esc(x.full_name || 'Sin nombre')}</b><span class="badge">Ayudante</span></div>
        <p class="mut small">${esc(x.email)}${x.phone ? ' · ' + esc(x.phone) : ''}</p>
        <button type="button" class="btn3 danger" data-a="unstaff" data-v="${x.id}">${S.confirm === 's' + x.id ? '¿Seguro? Quitar' : 'Quitar ayudante'}</button></div>`).join('') || '<p class="mut">Todavía no tienes ayudantes.</p>'}</div>`;
  } else if (S.aTab === 'fares') {
    const s = S.settings || {};
    h += `<form id="ffare" class="pl"><details class="pd fs" open><summary><span class="pd-x"><b>Precio de los viajes</b><small>Base, kilómetro y mínimo</small></span></summary><div class="pd-b">${S.fares.map(f => `<p style="font-weight:700">${VEH[f.vehicle_type]}</p>
      <div class="grid3"><label>Base $<input name="${f.vehicle_type}_base" type="number" step="0.01" min="0" value="${f.base}"></label>
      <label>Por km $<input name="${f.vehicle_type}_per_km" type="number" step="0.01" min="0" value="${f.per_km}"></label>
      <label>Mínimo $<input name="${f.vehicle_type}_minimum" type="number" step="0.01" min="0" value="${f.minimum}"></label></div>
      <div class="grid2"><label>Viaje largo desde (km)<input name="${f.vehicle_type}_far_km" type="number" step="0.5" min="0" placeholder="No aplica" value="${f.far_km ?? ''}"></label>
      <label>Por km después $<input name="${f.vehicle_type}_far_per_km" type="number" step="0.01" min="0" placeholder="No aplica" value="${f.far_per_km ?? ''}"></label></div>`).join('')}
      </div></details><details class="pd fs"><summary><span class="pd-x"><b>Tasa y comisión</b><small>${s.bs_rate ?? 0} Bs por dólar · ${s.commission_pct ?? 15}%</small></span></summary><div class="pd-b">
      <div class="grid2"><label>Tasa BCV (Bs por $)<input name="bs_rate" type="number" step="0.0001" min="0" value="${s.bs_rate ?? 0}"></label>
      <label>Comisión MachiGo %<input name="commission_pct" type="number" step="0.5" min="0" max="100" value="${s.commission_pct ?? 15}"></label></div>
      <p class="mut small">Actualiza la tasa cada día. Los viajes ya pedidos guardan la tasa del momento.</p>
      </div></details><details class="pd fs"><summary><span class="pd-x"><b>Uniforme oficial</b><small>Qué hace falta para ganárselo</small></span></summary><div class="pd-b">
      <div class="grid2"><label>Calificación mínima<input name="uniform_min_rating" type="number" step="0.1" min="1" max="5" value="${s.uniform_min_rating ?? 4.5}"></label>
      <label>Servicios completados<input name="uniform_min_trips" type="number" step="1" min="1" value="${s.uniform_min_trips ?? 20}"></label></div>
      </div></details><details class="pd fs"><summary><span class="pd-x"><b>Tarifa nocturna</b><small>+${s.night_pct ?? 20}% de noche</small></span></summary><div class="pd-b">
      <div class="grid3"><label>Aumento %<input name="night_pct" type="number" step="1" min="0" max="200" value="${s.night_pct ?? 20}"></label>
      <label>Desde<input name="night_from" type="time" value="${String(s.night_from || '23:30').slice(0, 5)}"></label>
      <label>Hasta<input name="night_to" type="time" value="${String(s.night_to || '05:00').slice(0, 5)}"></label></div>
      <p class="mut small">Pon 0 % para desactivarla. Hora de Venezuela.</p>
      </div></details><details class="pd fs"><summary><span class="pd-x"><b>Zona de moto</b><small>Radios guardados</small></span></summary><div class="pd-b">
      <div class="grid2">${zones().map((z, i) => `<label>Radio ${esc(z.name)} (km)<input name="zone_km_${i}" type="number" step="0.5" min="0.5" max="50" value="${z.km}"></label>`).join('')}</div>
      <p class="mut small">Desde el 21/12 las motos no tienen límite de zona: se puede pedir moto a cualquier sitio. Estos radios ya no bloquean nada.</p>
      </div></details><details class="pd fs"><summary><span class="pd-x"><b>Pedido grande</b><small>Cuándo avisar que lleve ayuda</small></span></summary><div class="pd-b">
      <div class="grid2"><label>Desde (productos)<input name="big_order_items" type="number" step="1" min="2" max="500" value="${s.big_order_items ?? 10}"></label>
      <label>O desde ($)<input name="big_order_usd" type="number" step="1" min="1" max="10000" value="${s.big_order_usd ?? 60}"></label></div>
      <p class="mut small">Al conductor le avisamos que lleve a alguien que lo ayude a cargar el pedido.</p>
      </div></details><details class="pd fs"><summary><span class="pd-x"><b>Juego MachiGo</b><small>${s.game_public ? 'Visible para todos' : 'Solo lo ves tú'}</small></span></summary><div class="pd-b">
      <label class="row" style="gap:8px;align-items:center"><input name="game_public" type="checkbox" style="width:auto"${s.game_public ? ' checked' : ''}> Visible para todos</label>
      <p class="mut small">Apagado: solo el administrador lo ve en su perfil. Préndelo cuando el juego esté listo.</p>
      </div></details><details class="pd fs"><summary><span class="pd-x"><b>Cobro a conductores</b><small>Deuda máxima ${fx(s.debt_limit ?? 10)} y tu Pago Móvil</small></span></summary><div class="pd-b">
      <label>Deuda máxima para seguir conectado ($)<input name="debt_limit" type="number" step="0.5" min="0" value="${s.debt_limit ?? 10}"></label>
      <p style="font-weight:700">Pago Móvil de MachiGo</p><p class="mut small">Aquí te pagan los conductores sus comisiones.</p>
      ${pmFields('mg', { bank: s.mg_pm_bank, phone: s.mg_pm_phone, id: s.mg_pm_id }, false)}
      <label>Titular<input name="mg_name" maxlength="80" value="${esc(s.mg_pm_name)}"></label>
      </div></details><div class="pnsv"><button class="btn">Guardar cambios</button></div></form>`;
  } else {
    const st = S.aStats || { n: 0, total: 0, com: 0 };
    h += `${!isAdm() ? '' : `<div class="stats"><div><b>${st.n}</b><span>Completados hoy</span></div><div><b>${fx(st.total)}</b><span>Cobrado hoy</span></div><div><b>${fx(st.com)}</b><span>Comisión hoy</span></div></div>`}
      ${isAdm() ? movesHTML() : ''}
      <h3 style="margin-top:14px">Últimos servicios</h3>
      <div class="list">${S.aTrips.map(t => `<div class="it"><div class="row between"><b>#${t.id} · ${isEnv(t) ? 'Envío' : 'Viaje'} ${VEH[t.vehicle_type].toLowerCase()} · ${fx(t.total)}</b><span class="badge ${t.status === 'cancelado' ? 'x' : ACTIVE.includes(t.status) ? 'w' : ''}">${ST[t.status]}</span></div>
        <p class="mut small">${esc(timeAgo(t.created_at))} · ${esc(t.passenger && t.passenger.full_name || 'Pasajero')}${t.driver ? ' → ' + esc(t.driver.profiles && t.driver.profiles.full_name || '') + ' (' + esc(t.driver.plate) + ')' : ''} · ${kmf(t.distance_km)} · ${PAY[t.payment_method]}${t.coupon_id ? ' · con cupón' : ''}${t.cancel_reason ? ' · Motivo: ' + esc(t.cancel_reason) : ''}</p>
        ${ACTIVE.includes(t.status) ? `<button type="button" class="btn3 danger" data-a="acancel" data-v="${t.id}">${S.confirm === 't' + t.id ? '¿Seguro? Cancelar' : 'Cancelar viaje'}</button>` : ''}</div>`).join('') || '<p class="mut">Todavía no hay viajes.</p>'}</div>`;
  }
  return h + '</div>';
}

/* ===== Enlace para cambiar la contraseña (solo admin; la contraseña nunca se ve) ===== */
function claveHTML() {
  const L = S.aClave, k = S.aLink;
  return `<form id="fclave" class="card"><h2>🔑 Cambiar contraseña</h2>
    <p class="mut small">Busca la cuenta, genera un enlace y mándaselo por WhatsApp. La persona pone su contraseña nueva; tú no la ves.</p>
    <label>Correo, nombre o teléfono<input name="q" required minlength="3" maxlength="120" autocomplete="off" value="${esc(S.aClaveQ || '')}"></label>
    <button class="btn">Buscar cuenta</button></form>
    <p class="note small">⚠️ El enlace da acceso a la cuenta. Antes de mandarlo, confirma que es la persona dueña, y envíalo solo al teléfono registrado.</p>
    <div class="list">${!L ? '' : L.map(x => { const tel = phoneDigits(x.phone);
      const msg = k && k.id === x.id ? `Hola ${(x.full_name || '').split(' ')[0]}, este es tu enlace para poner una contraseña nueva en MachiGo. Sirve una sola vez y vence en 1 hora. No se lo pases a nadie:\n${k.url}\n\nTu correo en MachiGo es: ${x.email}` : '';
      return `<div class="it"><div class="row between"><b>${esc(x.full_name || 'Sin nombre')}</b><span class="badge">${x.driver ? 'Conductor · ' + esc(x.driver) : 'Pasajero'}</span></div>
        <p class="mut small" style="overflow-wrap:anywhere">${esc(x.email)}<br>${x.phone ? 'Tel. ' + esc(x.phone) : 'Sin teléfono registrado'}</p>
        ${msg ? `<p class="note small">✅ Enlace listo. Sirve una sola vez y vence en 1 hora.</p>
          ${tel ? `<a class="btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="https://wa.me/${tel}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">💬 Mandar por WhatsApp</a>` : ''}
          <button type="button" class="btn3" data-a="clavecopy">Copiar enlace</button>`
        : `<button type="button" class="btn2" data-a="clavelink" data-v="${x.id}" ${S.busy ? 'disabled' : ''}>${S.confirm === 'k' + x.id ? '¿Confirmaste que es la persona? Generar' : 'Enlace para cambiar contraseña'}</button>`}</div>`; }).join('') || '<p class="mut">No encontré ninguna cuenta. Prueba con el nombre o el teléfono.</p>'}</div>`;
}

/* ================= Registro / entrada ================= */
function authHTML() {
  const logo = '<img src="icons/icon.svg" width="88" height="88" alt="">';
  if (S.recovery) return `<div class="hero">${logo}<h2>Nueva contraseña</h2></div><form id="frec" class="pad">
    <label>Nueva contraseña${pwIn('new-password')}</label>
    <button class="btn">Guardar contraseña</button></form>`;
  const m = S.authMode;
  let h = (X ? X.authTop() : '') + `<div class="hero hentry">${logo}<h2>Todo Machiques en una app</h2><p class="mut">Muévete, compra y envía desde tu teléfono.</p>
    <ul class="hserv" aria-label="Lo que puedes hacer"><li><span aria-hidden="true">🛵</span>Viajes</li><li><span aria-hidden="true">🛍️</span>Tiendas</li><li><span aria-hidden="true">📦</span>Envíos</li><li><span aria-hidden="true">🚌</span>Líneas</li></ul></div><div class="pad">`;
  if (m !== 'forgot') h += `<div class="chips"><button type="button" class="chip" data-a="amode" data-v="login" aria-pressed="${m === 'login'}">Entrar</button><button type="button" class="chip" data-a="amode" data-v="signup" aria-pressed="${m === 'signup'}">Crear cuenta</button></div>`;
  if (m === 'signup') h += `<form id="fsignup" class="list">
    <label>Nombre y apellido<input name="full_name" required maxlength="80" autocomplete="name"></label>
    ${cedField(true)}
    <label>Teléfono<input name="phone" type="tel" required maxlength="20" placeholder="0414-1234567" autocomplete="tel"></label>
    <label>Correo<input name="email" type="email" required autocomplete="email"></label>
    <label>Contraseña${pwIn('new-password')}</label>
    <button class="btn" ${S.busy ? 'disabled' : ''}>Crear cuenta</button></form>`;
  else if (m === 'forgot') h += `<form id="fforgot" class="list"><h3>Recuperar contraseña</h3>
    <label>Correo<input name="email" type="email" required autocomplete="email"></label>
    <button class="btn" ${S.busy ? 'disabled' : ''}>Enviarme un enlace</button>
    <button type="button" class="btn3" data-a="amode" data-v="login">Volver</button></form>`;
  else h += `<form id="flogin" class="list">
    <label>Correo<input name="email" type="email" required autocomplete="email"></label>
    <label>Contraseña${pwIn('current-password')}</label>
    <button class="btn" ${S.busy ? 'disabled' : ''}>Entrar</button>
    <button type="button" class="btn3" data-a="amode" data-v="forgot">Olvidé mi contraseña</button></form>`;
  return h + `<div class="instslot">${instLine()}</div></div>`;
}

/* ================= Pintar ================= */
function render() {
  if (NAV && NAV.on() && !navOk()) NAV.stop(true); // salió de Conducir, cambió el viaje o lo cancelaron
  const logged = !!S.session && !S.recovery;
  tabsEl.hidden = !logged; $('#hloc').hidden = !logged; $('#hav').hidden = !logged; $('#hcart').hidden = $('#hchat').hidden = !logged;
  document.body.classList.toggle('hasnav', logged);
  if (logged) paintNav();
  if (ch.live && !(logged && S.view === 'a' && S.aTab === 'live')) unsub('live');
  chatDock();
  if (!logged) { reqBar(); showMap(false); setHint(''); if (X) X.load(); panel.innerHTML = X && X.on() ? X.html() : authHTML(); animate(); hideSplash(); syncWake(); return; }
  syncWake();
  if (S.view !== 'g' && document.body.classList.contains('enlock') && G && G.closeEn) G.closeEn();
  if (S.view === 'h') { showMap(false); setHint(''); panel.innerHTML = homeHTML(); }
  else if (S.view === 'u') { showMap(false); setHint(''); panel.innerHTML = profileHTML(); }
  else if (S.view === 'p') { showMap(true); panel.innerHTML = pHTML(); drawP(); setHint(pHint()); }
  else if (S.view === 'v') { showMap(false); setHint(''); panel.innerHTML = V ? V.html() : ''; }
  else if (S.view === 'g') { showMap(false); setHint(''); panel.innerHTML = G ? G.html() : ''; }
  else if (S.view === 't') { showMap(false); setHint(''); panel.innerHTML = T ? T.html() : ''; }
  else if (S.view === 'd') { const on = !!(S.driver && S.driver.status === 'aprobado'); showMap(on); setHint(''); if (on) { CD.paint(); vjSync(); drawD(); } else panel.innerHTML = dHTML(); }
  else if (aFix(), S.aTab === 'live') { showMap(true); setHint(''); panel.innerHTML = aHTML(); if (PN) PN.after(); drawLive(); }
  else { const pm = S.aTab === 'places'; showMap(pm); setHint(pm ? 'Toca el mapa donde está el lugar' : ''); panel.innerHTML = aHTML(); if (pm && map) { clearMarkers(['ap']); for (const p of S.aPlaces) setMarker('pl' + p.id, [p.lat, p.lng], 't', p.name); } if (PN) PN.after(); }
  animate(); hideSplash(); if (CD.on()) CD.after(); if (NAV) NAV.sync(); reqBar();
}
function renderPanel() { if (S.view !== 'p') { render(); return; }
  const f = document.activeElement, id = f && panel.contains(f) && /^(INPUT|TEXTAREA)$/.test(f.tagName) ? f.id : '', at = id ? [f.selectionStart, f.selectionEnd] : 0, c = panel.querySelector('.vjs'), y = c ? c.scrollTop : 0, k = c && c.dataset.k;
  panel.innerHTML = pHTML(); setHint(pHint()); animate(); if (vjOn() && map) drawRefs();
  const n = panel.querySelector('.vjs'); if (n && n.dataset.k === k) { n.scrollTop = y; const i = id && $('#' + id); if (i && i !== document.activeElement) { i.focus({ preventScroll: true }); try { i.setSelectionRange(...at); } catch (e) { /* tipo sin selección */ } } } }
// Animación de entrada solo cuando cambia la pantalla (no en cada actualización)
let lastKey = '';
function viewKey() {
  if (!S.session && X && X.on()) return X.key();
  if (!S.session || S.recovery) return 'auth-' + S.authMode + S.recovery;
  if (S.view === 'h' || S.view === 'u') return S.view;
  if (vjOn()) return 'vj';
  if (CD.on()) return 'cd';
  if (S.view === 'p') return 'p-' + (S.done ? 'done' : S.trip ? S.trip.status : 'form');
  if (S.view === 'v') return 'v-' + (V ? V.key() : '');
  if (S.view === 'g') return 'g-' + (G ? G.key() : '');
  if (S.view === 't') return T ? T.key() : 't';
  if (S.view === 'd') { const d = S.driver; return 'd-' + (!d ? 'reg' : d.status) + (S.dTrip ? S.dTrip.status : d && d.online ? 'on' : 'off'); }
  return 'a-' + S.aTab;
}
let enterT = 0;
function animate() {
  vjSync();
  const mw = $('#mapwrap'), fr = !!panel.querySelector('.pform');
  if (mw && mw.classList.contains('frm') !== fr) { mw.classList.toggle('frm', fr); if (!fr) mapBig(false); if (map) setTimeout(() => map.invalidateSize(), 60); }
  const k = viewKey();
  if (k === lastKey) { panel.classList.remove('enter'); return; }
  lastKey = k;
  panel.classList.remove('enter'); void panel.offsetWidth; panel.classList.add('enter');
  clearTimeout(enterT); enterT = setTimeout(() => panel.classList.remove('enter'), 750);
}

/* ================= Eventos ================= */
$('#hav').addEventListener('click', () => { if (S.view !== 'u') goView('u'); });
$('#hchat').addEventListener('click', () => openAM());
$('#hcart').addEventListener('click', () => { if (V && V.openCart()) goView('v'); else emptyCart(); });
function emptyCart() {
  const el = document.createElement('div'), prev = document.activeElement; el.className = 'cempty';
  const n = V ? V.openCount() : 0;
  el.innerHTML = `<div class="cs-box" role="dialog" aria-modal="true" aria-labelledby="cs-t"><div class="cs-art" aria-hidden="true"><span class="cs-bag">🛍️</span><i>🍔</i><i>👕</i><i>💊</i><i>🎁</i></div>
    <h3 id="cs-t">Tu carrito está esperando</h3><p class="mut">Elige lo que se te antoje y te lo llevamos.${n > 1 ? ` Hay <b>${n} negocios abiertos</b> ahora.` : ''}</p>
    <div class="cs-cats">${[['comida', '🍔', 'Comida'], ['ropa', '👕', 'Ropa'], ['', '🛍️', 'Todo']].map(([k, e, l]) => `<button type="button" data-c="${k}"><span aria-hidden="true">${e}</span>${l}</button>`).join('')}</div>
    <button type="button" class="btn" data-c="">Ver tiendas</button><button type="button" class="btn3" data-x="1">Ahora no</button></div>`;
  const close = () => { el.classList.add('out'); document.removeEventListener('keydown', key); setTimeout(() => el.remove(), 200); if (prev && prev.focus) prev.focus({ preventScroll: true }); };
  const key = e => { if (e.key === 'Escape') close(); };
  el.addEventListener('click', e => { const c = e.target.closest('[data-c]'); if (c) { close(); if (V) V.openCat(c.dataset.c); goView('v'); } else if (e.target === el || e.target.closest('[data-x]')) close(); });
  document.addEventListener('keydown', key); document.body.appendChild(el); el.querySelector('.btn').focus({ preventScroll: true });
}
panel.addEventListener('submit', e => {
  if (e.target.id !== 'hsearch') return;
  e.preventDefault(); const q = new FormData(e.target).get('q').trim();
  e.stopPropagation(); if (V) V.find(q); goView('v');
}, true);
tabsEl.addEventListener('click', e => {
  const b = e.target.closest('[data-v]'); if (!b || b.dataset.v === S.view) return;
  S.view = b.dataset.v; S.confirm = null; lastFit = ''; if (map) clearMarkers();
  window.scrollTo(0, 0); enterView();
});
panel.addEventListener('toggle', e => { if (e.target.id === 'pmas') S.more = e.target.open; else if (e.target.id === 'ndg') S.ndg = e.target.open; }, true);
let pqT = 0;
panel.addEventListener('input', e => {
  const el = e.target, f = el.dataset.f, q = el.dataset.q;
  if (el.id === 'dq') { S.aDq = el.value; const t = norm(el.value); let n = 0; panel.querySelectorAll('#dlist [data-s]').forEach(x => { x.hidden = !!t && !x.dataset.s.includes(t); if (!x.hidden) n++; }); const c = panel.querySelector('#dqn'); if (c) c.textContent = t ? (n ? `${n} encontrado${n === 1 ? '' : 's'}` : 'No encontré ningún conductor con eso.') : ''; return; }
  if (el.dataset.lq) { const t = norm(el.value); panel.querySelectorAll('#' + el.dataset.lq + ' [data-s]').forEach(x => { x.hidden = !!t && !x.dataset.s.includes(t); }); return; }
  if (el.id === 'pq') { S.aPq = el.value; clearTimeout(pqT); pqT = setTimeout(() => { const l = $('#plist'), n = $('#pqn'); if (l) l.innerHTML = peopleRows(); if (n) n.textContent = peopleNote(); }, 160); return; }
  if (f) { S[f] = el.value; if (el.classList.contains('need') && el.value.trim().length >= 3) el.classList.remove('need'); }
  if (q) { S[q === 'o' ? 'oref' : 'dref'] = el.value; S[q + 'auto'] = false; showSug(q); }
});
panel.addEventListener('focusin', e => {
  const q = e.target.dataset && e.target.dataset.q; if (!q) return;
  hideSug(); showSug(q);
  // En el teléfono el teclado tapa media pantalla: sube el buscador para que se vean las sugerencias
  if (innerWidth < 760) { const r = e.target.closest('.route'); setTimeout(() => r && r.scrollIntoView({ block: 'start', behavior: 'smooth' }), 120); }
});
panel.addEventListener('keydown', e => {
  if (e.target.id === 'chatin' && e.key === 'Enter') { e.preventDefault(); chatSend(S.chatDraft); return; }
  const q = e.target.dataset && e.target.dataset.q; if (!q) return;
  const box = $('#sug-' + q); if (!box || box.hidden) return;
  const opts = [...box.querySelectorAll('.sit')], cur = opts.findIndex(o => o.classList.contains('hl'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = e.key === 'ArrowDown' ? Math.min(opts.length - 1, cur + 1) : Math.max(0, cur - 1);
    opts.forEach((o, i) => o.classList.toggle('hl', i === n));
    if (opts[n]) { e.target.setAttribute('aria-activedescendant', opts[n].id); opts[n].scrollIntoView({ block: 'nearest' }); }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const pick = cur >= 0 ? opts[cur] : opts.find(o => !sugItems[q][+o.dataset.sug.split('|')[1]].gps) || opts[0];
    if (pick) { const [w, i] = pick.dataset.sug.split('|'); pickSug(w, +i); }
  } else if (e.key === 'Escape') hideSug();
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('.sbox')) hideSug(); });
panel.addEventListener('click', async e => {
  const sg = e.target.closest('[data-sug]');
  if (sg) { const [w, i] = sg.dataset.sug.split('|'); pickSug(w, +i); return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'pweye') { const i = b.previousElementSibling, on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Ocultar la contraseña' : 'Ver la contraseña'); }
  else if (a === 'amode') { S.authMode = v; render(); }
  else if (a === 'goview') goView(v);
  else if (a === 'amchat') openAM({ chat: v });
  else if (a === 'amadd') openAM({ add: true });
  else if (a === 'amtrip') giveAM({ kind: 'viaje', id: 0, title: 'Tu amigo ve cuánto te falta. Se apaga solo al llegar.' });
  else if (a === 'amigos') { b.disabled = true; await openAM(); b.disabled = false; }
  else if (a === 'amadd') { b.disabled = true; const { data, error } = await sb.rpc('friend_add', { p_user: v }); if (error) { toastErr(error); b.disabled = false; } else { toast(data === 'amigos' ? '¡Ya son amigos!' : 'Solicitud enviada. Te avisamos cuando acepte.', 'ok'); b.querySelector('b').textContent = data === 'amigos' ? '¡Ya son amigos!' : 'Solicitud enviada ✓'; b.querySelector('em').textContent = '✓'; } }
  else if (a === 'hdest') { S.svc = 'viaje'; goView('p'); [350, 1100].forEach(t => setTimeout(() => { const q = $('#q-d'); if (q && !S.dest && document.activeElement === document.body) q.focus(); }, t)); }
  else if (a === 'hlast') { const t = lastTrip(); if (t) goTo(t.dest_label, [t.dest_lat, t.dest_lng], t.vehicle_type, t.payment_method); else goView('p'); }
  else if (a === 'hfind') homeFind();
  else if (a === 'hveh') { if (S.trip) { goView('p'); return; } S.svc = 'viaje'; S.done = null; if (!S.pickD) S.veh = v; goView('p'); }
  else if (a === 'hprod') { const [bz, pr] = v.split('|'); V.goShop(+bz, +pr); }
  else if (a === 'htrab') { const c = saved().trabajo, t = lastTrip(); if (c) goTo(c.n || 'Trabajo', c.ll, t && t.vehicle_type, t && t.payment_method); }
  else if (a === 'hcasa') { const c = saved().casa, t = lastTrip(); if (c) goTo(c.n || 'Casa', c.ll, t && t.vehicle_type, t && t.payment_method); else { S.askCasa = true; S.svc = 'viaje'; S.dest = null; S.dref = ''; S.quote = null; S.pick = 'dest'; goView('p'); toast('Escribe la dirección de tu casa o márcala en el mapa.'); } }
  else if (a === 'casano') { S.askCasa = false; renderPanel(); }
  else if (a === 'hdep') { if (T) T.pick(+v); goView('t'); }
  else if (a === 'goenv') { S.svc = 'envio'; goView('p'); }
  else if (a === 'hcup') { S.codeInput = WELCOME; S.code = WELCOME; S.cupMsg = ''; goView('p'); }
  else if (a === 'theme') { setTheme(v); renderAccount(); }
  else if (a === 'gps') useGps(true);
  else if (a === 'vj') { S.confirm = null; if (v === 'm') { S.pick = 'dest'; hideSug(); } else if (S.vj === 'm') S.pick = S.dest ? 'none' : 'dest';
    if (v === 'ok') { S.vj = ''; if (S.vjAsk && (S.onote || '').trim().length >= 3 && S.quote) { S.confirm = 'pedir'; } S.vjAsk = false; } else S.vj = v; renderPanel(); }
  else if (a === 'vjout') { S.dest = null; S.dref = ''; S.quote = null; S.vj = ''; S.confirm = null; S.askCasa = false; S.pick = 'dest'; render(); }
  else if (a === 'vjrec') { const x = lsGet(LS_RECENT, [])[+v]; if (x) goTo(x.n, x.ll); }
  else if (a === 'vjshops') { vjShops = !vjShops; localStorage.setItem(LS_VT, vjShops ? '1' : '0'); if (S.vj === 't') S.vj = ''; if (S.view === 'd') { render(); drawBiz(true); } else renderPanel(); }
  else if (a === 'vjshop') { const x = S.vjb; S.vj = ''; if (x && V && V.route('n' + x.id)) goView('v'); }
  else if (a === 'vjgo') { const x = S.vjb; if (x) goTo(x.name, [x.lat, x.lng]); }
  else if (a === 'phbig') phBig(v);
  else if (a === 'pick') { S.pick = v; if (vjForm()) { S.vj = 'm'; renderPanel(); } else { renderPanel(); mapBig(true); } }
  else if (a === 'veh') { if (v === 'moto' && !motoOk(S.origin, S.dest)) { toast(NOMOTO); return; } if (S.pickD && v !== S.pickD.vehicle_type) { toast('Cambiaste de vehículo: el viaje irá a cualquier conductor.'); pickClear(); } S.veh = v; renderPanel(); requote(); }
  else if (a === 'svc') { S.svc = v; S.vj = ''; S.confirm = null; render(); setHint(pHint()); requote(); }
  else if (a === 'qclear') {
    if (v === 'o') { S.oref = ''; S.oauto = false; } else { S.dref = ''; S.dauto = false; S.dest = null; S.quote = null; S.pick = 'dest'; if (map) setMarker('d', null); }
    render(); const i = $('#q-' + v); if (i) i.focus();
  }
  else if (a === 'savepl') {
    const sv = saved(); sv[v] = { n: S.dref, ll: S.dest }; S.askCasa = false; localStorage.setItem(LS_SAVED, JSON.stringify(sv));
    toast(`Guardado como ${v === 'casa' ? 'Casa' : 'Trabajo'}.`, 'ok'); renderPanel();
  }
  else if (a === 'honk') {
    if (S.honkWait || !S.dTrip) return;
    const s = S.honks.find(x => x.id === +v); playHonk(s, .5);
    S.honkWait = true; render();
    const { data, error } = await sb.rpc('send_honk', { p_trip: S.dTrip.id, p_sound: +v });
    if (error) toastErr(error); else { S.honkLeft = data; toast(`${s ? s.emoji + ' ' : ''}Le sonó al pasajero.`); }
    setTimeout(() => { S.honkWait = false; if (S.view === 'd') render(); }, 3000);
    if (S.view === 'd') render();
  }
  else if (a === 'paxhonk') {
    if (S.paxHonkWait || !S.trip) return;
    const s = S.honks.find(x => x.id === +v); playHonk(s);
    S.paxHonkWait = true; render();
    const { data, error } = await sb.rpc('send_honk_pax', { p_trip: S.trip.id, p_sound: +v });
    if (error) { toastErr(error); S.paxHonkWait = false; render(); return; }
    S.paxHonkLeft = data; toast(`${s ? s.emoji + ' ' : ''}¡Se lo mandaste a tu conductor!`);
    setTimeout(() => { S.paxHonkWait = false; if (S.view === 'p') render(); }, 30000);
  }
  else if (a === 'paxhonkmute') { paxHonkMute = !paxHonkMute; localStorage.setItem(PAX_HONK_KEY, paxHonkMute ? '0' : '1'); render(); }
  else if (a === 'honkmute') { honkMute = !honkMute; localStorage.setItem(HONK_KEY, honkMute ? '0' : '1'); render(); }
  else if (a === 'hplay') playHonk(S.aHonks.find(x => x.id === +v));
  else if (a === 'htog') {
    const s = S.aHonks.find(x => x.id === +v); if (!s) return;
    const { error } = await sb.from('honk_sounds').update({ active: !s.active }).eq('id', s.id);
    if (error) toastErr(error); else { toast(s.active ? 'Sonido pausado.' : 'Sonido activado.'); loadAdmin(); }
  }
  else if (a === 'hdel') {
    if (S.confirm !== 'h' + v) { S.confirm = 'h' + v; render(); return; }
    S.confirm = null;
    const s = S.aHonks.find(x => x.id === +v);
    const { error } = await sb.from('honk_sounds').delete().eq('id', +v);
    if (error) { toastErr(error); return; }
    if (s && s.storage_path) await sb.storage.from('honk-sounds').remove([s.storage_path]);
    toast('Sonido borrado.'); loadAdmin();
  }
  else if (a === 'pldel') {
    if (S.confirm !== 'l' + v) { S.confirm = 'l' + v; render(); return; }
    S.confirm = null;
    const { error } = await sb.from('places').delete().eq('id', +v);
    if (error) toastErr(error); else { toast('Lugar borrado.'); loadAdmin(); }
  }
  else if (a === 'pkind') { S.pkgKind = v; renderPanel(); }
  else if (a === 'avoz') { avOn = !avOn; localStorage.setItem(AV_KEY, avOn ? '1' : '0'); b.setAttribute('aria-checked', avOn); if (!avOn) { avId++; avSrc.forEach(x => { try { x.stop(); } catch (e2) { /* ya terminó */ } }); } }
  else if (a === 'sound') { soundOn = !soundOn; localStorage.setItem(SND_KEY, soundOn ? '1' : '0'); b.setAttribute('aria-checked', soundOn); if (soundOn) sfx('ok'); }
  else if (a === 'noavatar') removeAvatar();
  else if (a === 'doc') openDoc(v);
  else if (a === 'uni') {
    const [id, on] = v.split('|');
    const { error } = await sb.rpc('admin_set_uniform', { p_driver: id, p_delivered: on === '1' });
    if (error) toastErr(error); else { toast(on === '1' ? 'Uniforme marcado como entregado.' : 'Entrega deshecha.', 'ok'); loadAdmin(); }
  }
  else if (a === 'pay') { S.pay = v; if (S.vj === 'p') S.vj = ''; renderPanel(); }
  else if (a === 'cupw') { S.codeInput = WELCOME; S.code = WELCOME; S.cupMsg = ''; requote(); renderPanel(); }
  else if (a === 'cup') {
    const c = S.codeInput.trim().toUpperCase();
    if (!c) { S.cupMsg = 'Escribe un código.'; renderPanel(); return; }
    if (!S.origin || !S.dest) { S.cupMsg = 'Primero elige origen y destino.'; renderPanel(); return; }
    S.code = c; S.cupMsg = ''; requote();
  }
  else if (a === 'nocup') { S.code = ''; S.codeInput = ''; S.cupMsg = ''; requote(); renderPanel(); }
  else if (a === 'pedir') { const mf = !S.origin ? 'o' : !S.dest ? 'd' : '';
    if (mf) { const i = $('#q-' + mf); if (i) { i.focus(); if (innerWidth >= 760) i.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
    else if (S.svc === 'envio' && S.pkgDesc.trim().length < 2) { toast('Cuéntanos qué vamos a llevar.', 'err'); const i = $('#pkgdesc'); if (i) { i.focus(); i.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
    else if (vjForm() && (S.onote || '').trim().length < 3) { S.vjAsk = true; noteOk(); }
    else if (noteOk()) { $('#toast').classList.remove('on'); S.confirm = 'pedir'; renderPanel(); } }
  else if (a === 'pedirno') { S.confirm = null; renderPanel(); }
  else if (a === 'pedirok') pedir();
  else if (a === 'savept') {
    const ll = v === 'o' ? S.origin : S.dest; if (!ll) return;
    const def = (v === 'o' ? S.oref : S.dref) || nearText(ll) || '';
    const n = (prompt('Nombre para este punto (ej. Casa de mi mamá, Esquina de la bodega):', def.replace(/^Cerca de /, '')) || '').trim().slice(0, 60);
    if (n.length < 2) return;
    const list = myPts().filter(x => x.n !== n); list.unshift({ n, ll }); localStorage.setItem(LS_PTS, JSON.stringify(list.slice(0, 30)));
    if (v === 'o') { S.oref = n; S.oauto = false; } else { S.dref = n; S.dauto = false; }
    toast('⭐ Punto guardado. Lo verás en el buscador y en el mapa.'); renderPanel(); drawRefs(true);
  }
  else if (a === 'cancel') { S.cAsk = S.trip.id + S.trip.status; S.cWhy = ''; S.cTxt = ''; renderPanel(); }
  else if (a === 'rsask' || a === 'rsback' || a === 'rshide' || a === 'rsopen') { if (S.rs) { S.rs.ask = a === 'rsask'; S.rs.hide = a === 'rshide'; } renderPanel(); }
  else if (a === 'rsgo' || a === 'rsbell') rescDo(a);
  else if (a === 'avdel') { avisoEnd(); toast('Aviso quitado.'); renderPanel(); }
  else if (a === 'avgo') { const m = avisoGet(); if (!m) { renderPanel(); return; } S.svc = 'viaje'; S.origin = m.o; S.dest = m.d; S.oref = m.ol; S.dref = m.dl; S.oauto = S.dauto = false; S.veh = m.v; S.adults = m.a; S.kids = m.k; S.pay = m.p; S.pick = 'none'; lastFit = ''; render(); requote(); const k = $('.veh'); if (k) k.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  else if (a === 'avok') { b.disabled = true; const { error } = await sb.rpc('avail_ok'); if (error) { toastErr(error); b.disabled = false; return; } S.av = null; toast('¡Listo! Sigues recibiendo viajes.', 'ok'); render(); }
  else if (a === 'cancelno') { S.cAsk = ''; renderPanel(); }
  else if (a === 'chatopen') chatOpen(true);
  else if (a === 'pinsend') pinSend();
  else if (a === 'chatq') chatSend(v);
  else if (a === 'chatsend') chatSend(S.chatDraft);
  else if (a === 'cwhy') { S.cWhy = v; renderPanel(); }
  else if (a === 'cancelok') {
    if (!S.trip) return;
    let why = S.cWhy || null;
    if (needWhy(S.trip)) {
      const txt = (S.cTxt || '').trim().replace(/\s+/g, ' ');
      if (txt.length < 5) { toast('Explica por qué cancelas para poder continuar.', 'err'); const x = $('#ctxt'); if (x) { x.classList.add('need'); x.focus(); } return; }
      why = (S.cWhy && S.cWhy !== 'Otro motivo' ? S.cWhy + ': ' : '') + txt;
    }
    b.disabled = true;
    const { error } = await sb.rpc('cancel_trip', { p_trip: S.trip.id, p_reason: why });
    S.cAsk = ''; S.cWhy = ''; S.cTxt = '';
    if (error) { toastErr(error); renderPanel(); }
    else { unsub('trip'); unsub('tdrv'); S.trip = null; toast('Pedido cancelado.'); await loadPassenger(); }
  }
  else if (a === 'share') shareTrip();
  else if (a === 'sos') { S.sos = true; renderPanel(); }
  else if (a === 'star') { S.stars = +v; renderPanel(); const st = panel.querySelector('.stars [data-v="' + v + '"]'); if (st) { st.classList.add('pop'); st.focus(); } }
  else if (a === 'rate') {
    const { error } = await sb.rpc('rate_trip', { p_trip: S.done.id, p_stars: S.stars });
    if (error) toastErr(error); else toast('¡Gracias por usar MachiGo!', 'ok');
    S.done = null; S.dest = null; S.dref = ''; lastFit = ''; await loadPassenger();
  }
  else if (a === 'skiprate') { S.done = null; S.dest = null; S.dref = ''; lastFit = ''; await loadPassenger(); }
  else if (a === 'pax') { const k = v[0] === 'a' ? 'adults' : 'kids', d = v[1] === '+' ? 1 : -1; S[k] = Math.max(k === 'adults' ? 1 : 0, Math.min(k === 'adults' ? 4 : 3, S[k] + d)); renderPanel(); requote(); }
  else if (a === 'push') enablePush('ask');
  else if (a === 'pushfix') { if (Notification.permission === 'granted') enablePush('ask'); else location.reload(); }
  else if (a === 'snz') { localStorage.setItem('mg_snz_' + v, String(Date.now() + (v === 'push' ? 3 : 7) * 864e5)); renderPanel(); }
  else if (a === 'install') {
    if (!instEv) { toast('Ábrela en Chrome y toca ⋮ → Instalar app.'); return; }
    const ev = instEv; instEv = null;
    let r = null; try { await ev.prompt(); r = await ev.userChoice; } catch (err) {}
    if (r && r.outcome === 'accepted') { localStorage.setItem('mg_installed', '1'); toast('¡Listo! Busca el ícono de MachiGo en tu pantalla de inicio.', 'ok'); }
    else toast('Puedes instalarla cuando quieras desde Chrome: ⋮ → Instalar app.');
    instRerender();
  }
  else if (a === 'delask' || a === 'delno') { S.delAsk = a === 'delask'; renderAccount(); }
  else if (a === 'delok') {
    if (String(($('#delw') || {}).value || '').trim().toUpperCase() !== 'ELIMINAR') { toast('Escribe ELIMINAR para confirmar.', 'err'); return; }
    b.disabled = true; b.textContent = 'Eliminando…';
    try {
      const { data: { session } } = await sb.auth.getSession();
      try { await disablePush(); } catch (e) { /* sin notificaciones */ }
      const r = await fetch(C.supabaseUrl + '/functions/v1/borrar-cuenta', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.supabaseKey, Authorization: 'Bearer ' + (session && session.access_token) }, body: '{}' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'No se pudo eliminar la cuenta. Intenta de nuevo.');
      S.delAsk = false; S.pushOn = false; await sb.auth.signOut(); toast('Tu cuenta fue eliminada. Gracias por usar la app.', 'ok');
    } catch (err) { toast(err.message, 'err'); b.disabled = false; b.textContent = 'Eliminar mi cuenta'; }
  }
  else if (a === 'game') openGame();
  else if (a === 'logout') { await disablePush(); S.pushOn = false; await sb.auth.signOut(); }
  else if (a === 'copy') {
    try { await navigator.clipboard.writeText(v); toast('Copiado: ' + v); } catch (err) { toast('No se pudo copiar. Mantén presionado el texto para copiarlo.'); }
  }
  else if (a === 'edpay') { S.editPay = +v; S.confirm = null; render(); }
  else if (a === 'edpayx') { S.editPay = null; S.confirm = null; render(); }
  else if (a === 'delpay') {
    if (S.confirm !== 'dp' + v) { S.confirm = 'dp' + v; render(); return; }
    S.confirm = null;
    const { error } = await sb.rpc('admin_delete_payment', { p_payment: +v });
    if (error) toastErr(error); else { S.editPay = null; toast('Pago borrado.', 'ok'); loadAdmin(); }
  }
  else if (a === 'addpay') { S.addPay = v; render(); const i = panel.querySelector('.fadd input'); if (i) i.select(); }
  else if (a === 'pconf' || a === 'prej') {
    if (a === 'prej' && S.confirm !== 'p' + v) { S.confirm = 'p' + v; render(); return; }
    S.confirm = null;
    const { error } = await sb.rpc('admin_review_payment', { p_payment: +v, p_status: a === 'pconf' ? 'confirmado' : 'rechazado', p_note: a === 'prej' ? 'No encontramos el pago. Revisa la referencia.' : null });
    if (error) toastErr(error); else { toast(a === 'pconf' ? 'Pago confirmado.' : 'Pago rechazado.', a === 'pconf' ? 'ok' : undefined); loadAdmin(); }
  }
  // conductor
  else if (a === 'online') toggleOnline();
  else if (a === 'altform') { S.altForm = !S.altForm; render(); }
  else if (a === 'altsend') sendAltVehicle(b);
  else if (a === 'altdel') { if (S.altDelAsk !== 1) { S.altDelAsk = 1; render(); return; } S.altDelAsk = 0; const { error } = await sb.rpc('driver_alt_vehicle_remove'); if (error) toastErr(error); else { toast('Vehículo quitado.'); await reloadMyDriver(); } }
  else if (a === 'altswitch') {
    if (S.driver && S.driver.online) { toast('Desconéctate primero para cambiar de vehículo.', 'err'); return; }
    const { data, error } = await sb.rpc('driver_switch_vehicle');
    if (error) toastErr(error); else { toast(`Listo: hoy trabajas en ${data === 'moto' ? 'moto 🛵' : 'carro 🚗'}. Conéctate para recibir viajes.`, 'ok'); await reloadMyDriver(); }
  }
  else if (a === 'altset') { const [id, st] = v.split('|'); const { error } = await sb.rpc('admin_alt_vehicle_set', { p_driver: id, p_status: st }); if (error) toastErr(error); else { toast(st === 'aprobado' ? 'Segundo vehículo aprobado.' : 'Segundo vehículo rechazado.', 'ok'); loadAdmin(); } }
  else if (a === 'dreload') loadDriverView();
  else if (a === 'dshops') { if (dShops.err) { dShops.at = 0; dShops.list = null; } dShops.open = !dShops.open; paintDShops(); loadDShops(); }
  else if (a === 'dshall') { dShops.all = !dShops.all; paintDShops(); }
  else if (a === 'dshnav') { const x = (dShops.list || []).find(q => q.id === +v); if (x && NAV) { CD.home(); NAV.start(x); render(); } }
  else if (a === 'dshgo') { if (V && V.route('n' + v)) goView('v'); }
  else if (a === 'dshmap') { const x = (dShops.list || []).find(q => q.id === +v); if (x && map) { CD.home(); render(); map.setView([x.lat, x.lng], 17, { animate: false }); drawBiz(true); bizPopup(x); } }
  else if (a === 'pickx') { pickClear(); toast('Listo: el viaje irá a cualquier conductor.'); renderPanel(); }
  else if (a === 'release') {
    b.disabled = true; const { error } = await sb.rpc('release_trip', { p_trip: +v });
    if (error) { toastErr(error); b.disabled = false; return; }
    toast(S.view === 'd' ? 'Listo, se lo pasamos a otros conductores.' : 'Listo: ahora lo ven todos los conductores.', 'ok');
    if (S.trip && S.trip.id === +v) { S.trip.requested_driver = null; render(); } else { S.open = S.open.filter(x => x.id !== +v); render(); }
  }
  else if (a === 'drvshare') drvShare(v);
  else if (a === 'nearr') nearLoad(true);
  else if (a === 'nearany') { if (S.pickD && S.pickD.src === 'cerca') S.pickD = null; renderPanel(); }
  else if (a === 'nearpick') {
    const d = (S.near || []).find(x => x.id === v); if (!d) return;
    S.pickD = { id: d.id, full_name: d.name, avatar_url: d.avatar_url, vehicle_type: S.veh, vehicle_desc: d.vehicle_desc, plate: d.plate, online: true, src: 'cerca' };
    renderPanel();
  }
  else if (a === 'vpdel') removeVPhoto();
  else if (a === 'vpok' || a === 'vpno') {
    b.disabled = true; const { error } = await sb.rpc('admin_vehicle_photo', { p_driver: v, p_ok: a === 'vpok' });
    if (error) { toastErr(error); b.disabled = false; return; }
    toast(a === 'vpok' ? 'Foto aprobada: ya la ven los pasajeros.' : 'Foto rechazada y borrada.', a === 'vpok' ? 'ok' : undefined); loadAdmin();
  }
  else if (a === 'drvqr') { b.disabled = true; try { await drvPoster(v); } catch (err) { toast('No se pudo crear el QR. Intenta de nuevo.', 'err'); } b.disabled = false; }
  else if (a === 'accept') {
    S.busy = true; render();
    const { data, error } = await sb.rpc('accept_trip', { p_trip: +v });
    S.busy = false;
    if (error) { toastErr(error); await loadOpen(); render(); return; }
    S.dTrip = data; lastFit = ''; await loadPass(); watchDTrip(); render();
  }
  else if (a === 'advance') await advance(v, b);
  else if (a === 'dcancel') {
    const { error } = await sb.rpc('cancel_trip', { p_trip: S.dTrip.id });
    if (error) toastErr(error); else { S.dTrip = null; unsub('dtrip'); CD.reset(); toast('Liberaste el viaje: otro conductor lo puede tomar.'); await loadOpen(); render(); }
  }
  // admin
  else if (a === 'backup') downloadBackup(b);
  else if (a === 'vday') { const [d, vis, nu, hi] = v.split('|'); S.aVday = `<b>${new Date(d + 'T12:00:00').toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}</b>: ${vis} personas · ${nu} nuevas · ${hi} visitas`; const i = $('#vdayinfo'); if (i) i.innerHTML = S.aVday; panel.querySelectorAll('.vbar').forEach(x => x.classList.toggle('on', x === b)); }
  else if (a === 'latehide') {
    const { error } = await sb.rpc('order_late_hide', { p_order: +v });
    if (error) return toastErr(error);
    if (S.live) S.live.late = (S.live.late || []).filter(o => o.id !== +v);
    if (S.aP && S.aP.pend && S.aP.pend.late) S.aP.pend.late--;
    toast('Listo. El pedido sigue activo para la tienda y el cliente.'); render();
  }
  else if (a === 'lfocus') { if (S.live) { S.live.focus = +v; drawLive(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }
  else if (a === 'peoplek') { S.pKind = v; render(); }
  else if (a === 'pcsv') peopleCSV();
  else if (a === 'pced') {
    const x = (S.aPeople || []).find(p => p.id === v); if (!x) return;
    const c = prompt(`Cédula de ${x.full_name || 'esta persona'} (ej. V-12345678). Déjalo vacío para borrarla.`, x.cedula || '');
    if (c === null) return;
    const { data, error } = await sb.rpc('admin_set_cedula', { p_user: v, p_cedula: c });
    if (error) toastErr(error); else { x.cedula = data; x.q = ''; toast(data ? 'Cédula guardada.' : 'Cédula borrada.', 'ok'); render(); }
  }
  else if (a === 'pngo') { const [t, f] = v.split('|'); pnGo(t, f); }
  else if (a === 'pnresc') { if (PN) PN.resc(v); }
  else if (a === 'pnmet') { if (PN) PN.setMet(v); }
  else if (a === 'pnref') { b.classList.add('sp'); if (PN) await PN.load(true); if (S.aTab !== 'home') await loadAdmin(); toast('Actualizado.', 'ok'); }
  else if (a === 'adf') { S.aDf = v; render(); }
  else if (a === 'atab') { S.aTab = v; S.confirm = null; S.aPin = null; if (map) clearMarkers(); render(); loadAdmin(); }
  else if (a === 'plsee') { const [la, ln] = v.split(',').map(Number); window.scrollTo({ top: 0, behavior: 'smooth' }); if (map) map.setView([la, ln], 17); }
  else if (a === 'areload') loadAdmin();
  else if (a === 'forgive') {
    if (S.confirm !== 'f' + v) { S.confirm = 'f' + v; render(); return; }
    S.confirm = null; const { error } = await sb.rpc('admin_forgive_cancels', { p_user: v });
    if (error) toastErr(error); else { toast('Listo, ya puede pedir de nuevo.', 'ok'); loadAdmin(); }
  }
  else if (a === 'adel') {
    const n = b.dataset.n || 'esta cuenta';
    const why = prompt(`¿Por qué eliminas la cuenta de ${n}? (ej.: cuenta falsa, cometió una falta, ya no trabaja con nosotros)`);
    if (why === null) return;
    if (why.trim().length < 3) { toast('Escribe el motivo para eliminar la cuenta.', 'err'); return; }
    if (!confirm(`Se eliminará la cuenta de ${n}: ya no podrá entrar y se borran sus datos personales, foto y documentos. Sus viajes quedan como registro sin nombre. Esto no se puede deshacer.\n\n¿Eliminar?`)) return;
    b.disabled = true; b.textContent = 'Eliminando…';
    try {
      const { data: { session } } = await sb.auth.getSession();
      const r = await fetch(C.supabaseUrl + '/functions/v1/borrar-cuenta', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.supabaseKey, Authorization: 'Bearer ' + (session && session.access_token) }, body: JSON.stringify({ user_id: v, reason: why.trim() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'No se pudo eliminar la cuenta. Intenta de nuevo.');
      S.aPeople = (S.aPeople || []).filter(x => x.id !== v); S.aDrivers = (S.aDrivers || []).filter(x => x.id !== v);
      toast(`Cuenta de ${n} eliminada.`, 'ok'); render();
    } catch (err) { toast(err.message, 'err'); b.disabled = false; b.textContent = '🗑️ Eliminar cuenta'; }
  }
  else if (a === 'dstat') {
    const [id, st] = v.split('|');
    const { error } = await sb.rpc('admin_set_driver_status', { p_driver: id, p_status: st });
    if (error) toastErr(error); else { toast(st === 'aprobado' ? (S.aTab === 'act' ? 'Cuenta reactivada.' : 'Conductor aprobado.') : 'Conductor suspendido.', 'ok'); loadAdmin(); }
  }
  else if (a === 'ctog') {
    const c = S.aCoupons.find(x => x.id === +v);
    const { error } = await sb.from('coupons').update({ active: !c.active }).eq('id', c.id);
    if (error) toastErr(error); else loadAdmin();
  }
  else if (a === 'cdel') {
    if (S.confirm !== 'c' + v) { S.confirm = 'c' + v; render(); return; }
    S.confirm = null;
    const { error } = await sb.from('coupons').delete().eq('id', +v);
    if (error) toast(/foreign key/i.test(error.message) ? 'Ese cupón ya se usó en viajes: mejor páusalo.' : errMsg(error)); else toast('Cupón borrado.');
    loadAdmin();
  }
  else if (a === 'itog') {
    const x = ((S.aInfl || {}).list || []).find(y => y.user_id === v); if (!x) return;
    const { error } = await sb.rpc('admin_influencer_toggle', { p_user: v, p_active: !x.active });
    if (error) toastErr(error); else { toast(x.active ? 'Código pausado.' : 'Código activado.', 'ok'); loadAdmin(); }
  }
  else if (a === 'idel') {
    if (S.confirm !== 'i' + v) { S.confirm = 'i' + v; render(); return; }
    S.confirm = null; const { error } = await sb.rpc('admin_influencer_delete', { p_user: v });
    if (error) toastErr(error); else { toast('Ya no es influencer. Su código quedó pausado.', 'ok'); loadAdmin(); }
  }
  else if (a === 'icopy') {
    try { await navigator.clipboard.writeText(v); toast('Código copiado.', 'ok'); } catch (e) { toast('Tu código es ' + v); }
  }
  else if (a === 'clavelink') {
    if (S.confirm !== 'k' + v) { S.confirm = 'k' + v; render(); return; }
    S.confirm = null; S.aLink = null; S.busy = true; render();
    try {
      const { data: { session } } = await sb.auth.getSession();
      const r = await fetch(C.supabaseUrl + '/functions/v1/enlace-clave', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.supabaseKey, Authorization: 'Bearer ' + (session && session.access_token) }, body: JSON.stringify({ user_id: v }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.token) toast(j.error || 'No se pudo generar el enlace. Intenta de nuevo.', 'err');
      else S.aLink = { id: v, url: location.origin + location.pathname + '#clave=' + j.token };
    } catch (e) { toast('Sin conexión. Revisa tu internet e intenta de nuevo.', 'err'); }
    S.busy = false; render();
  }
  else if (a === 'clavecopy') {
    try { await navigator.clipboard.writeText(S.aLink.url); toast('Enlace copiado.', 'ok'); } catch (e) { toast('No se pudo copiar. Usa el botón de WhatsApp.', 'err'); }
  }
  else if (a === 'unstaff') {
    if (S.confirm !== 's' + v) { S.confirm = 's' + v; render(); return; }
    S.confirm = null; const x = (S.aStaff || []).find(y => y.id === v);
    const { error } = await sb.rpc('admin_set_staff', { p_email: x ? x.email : '', p_on: false });
    if (error) toastErr(error); else toast('Listo, ya no es ayudante.', 'ok');
    loadAdmin();
  }
  else if (a === 'acancel') {
    if (S.confirm !== 't' + v) { S.confirm = 't' + v; render(); return; }
    S.confirm = null;
    const { error } = await sb.rpc('cancel_trip', { p_trip: +v });
    if (error) toastErr(error); else toast('Viaje cancelado.');
    loadAdmin();
  }
});
// Filas que se abren: se recuerda cuál estaba abierta. Si un campo escondido tiene un error, se abre su grupo.
panel.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.k; if (k) (S.pdo = S.pdo || {})[k] = e.target.open; }, true);
panel.addEventListener('invalid', e => { const d = e.target.closest('details'); if (d) d.open = true; }, true);
panel.addEventListener('toggle', e => { if (e.target.id === 'acc') S.accOpen = e.target.open; }, true);
panel.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'regveh') {
    S.regVeh = el.value;
    const hb = panel.querySelector('[data-doc="helmet"]'), hc = $('#helmetchk');
    if (hb) hb.hidden = S.regVeh !== 'moto'; if (hc) hc.hidden = S.regVeh !== 'moto';
    return;
  }
  const k = el.dataset.up; if (!k) return;
  const file = el.files && el.files[0]; el.value = '';
  if (!file) return;
  if (k === 'avatar') { uploadAvatar(file); return; }
  if (k === 'vphoto') { uploadVPhoto(file); return; }
  if (!/^image\/|^application\/pdf$/.test(file.type)) { toast('Usa una foto o un PDF.', 'err'); return; }
  if (file.type === 'application/pdf' && file.size > 5242880) { toast('El PDF es muy pesado (máximo 5 MB).', 'err'); return; }
  if (k.startsWith('alt_')) { altFiles[k] = file; render(); return; }
  regFiles[k] = file;
  const row = panel.querySelector(`[data-doc="${k}"]`);
  if (row) { row.outerHTML = docRow(DOCS.find(x => x[0] === k)); panel.querySelector(`[data-doc="${k}"]`).classList.add('pop'); }
});
async function uploadAvatar(file) {
  if (!/^image\//.test(file.type)) { toast('Elige una imagen (JPG, PNG o WebP).', 'err'); return; }
  S.avBusy = true; avRefresh();
  try {
    const blob = await toJpeg(file, 320, true);
    const path = uid() + '/avatar.jpg';
    const up = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '31536000' });
    if (up.error) throw up.error;
    const url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
    const { error } = await sb.from('profiles').update({ avatar_url: url }).eq('id', uid());
    if (error) throw error;
    S.profile.avatar_url = url; toast('¡Foto de perfil lista!', 'ok');
  } catch (e) { toastErr(e); }
  S.avBusy = false; avRefresh();
}
async function removeAvatar() {
  S.avBusy = true; renderAccount();
  await sb.storage.from('avatars').remove([uid() + '/avatar.jpg']);
  const { error } = await sb.from('profiles').update({ avatar_url: null }).eq('id', uid());
  if (error) toastErr(error); else { S.profile.avatar_url = null; toast('Foto quitada.'); }
  S.avBusy = false; renderAccount();
}
// Solo vuelve a pintar "Mi cuenta" para no borrar lo que el usuario esté escribiendo
// Tras subir la foto: en el registro solo se cambia ese bloque (para no borrar lo escrito)
function avRefresh() {
  renderAccount();
  const r = $('#regav'); if (r) { const t = document.createElement('div'); t.innerHTML = regAvHTML(); r.replaceWith(t.firstElementChild); }
  if (S.view === 'd' && S.driver && !S.avBusy && !$('#fdrv')) render();
}
function renderAccount() {
  const old = $('#acc'); if (!old) return;
  const t = document.createElement('div'); t.innerHTML = accountHTML(); old.replaceWith(t.firstElementChild);
  paintNav();
}
async function openDoc(path) {
  const w = window.open('', '_blank');
  const { data, error } = await sb.storage.from('driver-docs').createSignedUrl(path, 300);
  if (error) { if (w) w.close(); toastErr(error); return; }
  if (w) w.location.href = data.signedUrl; else location.href = data.signedUrl;
}
async function uploadDoc(k, file) {
  const img = /^image\//.test(file.type);
  const body = img ? await toJpeg(file, 1600, false) : file;
  const path = `${uid()}/${k}.${img ? 'jpg' : 'pdf'}`;
  const { error } = await sb.storage.from('driver-docs').upload(path, body, { upsert: true, contentType: img ? 'image/jpeg' : 'application/pdf' });
  if (error) throw error;
  return path;
}
panel.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, F = new FormData(f), val = k => String(F.get(k) || '').trim();
  const btn = f.querySelector('button:not([type=button])');
  const lock = on => { S.busy = on; if (btn) btn.disabled = on; };
  if (f.id === 'flogin') {
    lock(true);
    const { error } = await sb.auth.signInWithPassword({ email: val('email'), password: F.get('password') });
    lock(false); if (error) formErr(f, errMsg(error) + (/invalid login/i.test(error.message || '') ? ' Revísalos, o toca «Olvidé mi contraseña».' : ''));
  } else if (f.id === 'fsignup') {
    if (String(F.get('password')).length < 6) { formErr(f, 'La contraseña debe tener al menos 6 caracteres.'); return; }
    lock(true);
    // Registro sin verificación por correo: la cuenta se crea ya confirmada y entra de una vez.
    const email = val('email'), password = String(F.get('password'));
    let msg = null;
    try {
      const r = await fetch(C.supabaseUrl + '/functions/v1/registro', {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.supabaseKey },
        body: JSON.stringify({ email, password, full_name: val('full_name'), phone: val('phone'), cedula: F.get('ced_l') + '-' + val('cedula') })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) msg = j.error || 'No se pudo crear la cuenta. Intenta de nuevo.';
    } catch { msg = 'Sin conexión. Revisa tu internet e intenta de nuevo.'; }
    if (msg) { lock(false); formErr(f, msg); return; }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    lock(false);
    if (error) { S.authMode = 'login'; render(); toastErr(error); }
    else toast('¡Cuenta creada! Bienvenido.', 'ok');
  } else if (f.id === 'fforgot') {
    lock(true);
    const { error } = await sb.auth.resetPasswordForEmail(val('email'), { redirectTo: location.origin + location.pathname });
    lock(false);
    if (error) toastErr(error); else { toast('Te enviamos un enlace para cambiar la contraseña.'); S.authMode = 'login'; render(); }
  } else if (f.id === 'frec') {
    lock(true);
    if (S.claveTok) {   // enlace que mandó el administrador: se gasta aquí, al guardar
      const { error: ve } = await sb.auth.verifyOtp({ type: 'recovery', token_hash: S.claveTok });
      if (ve) {
        lock(false);
        if (/expired|invalid|not found/i.test(ve.message || '')) { S.claveTok = null; S.recovery = false; S.authMode = 'login'; toast('Ese enlace ya se usó o venció. Pide uno nuevo.', 'err'); render(); }
        else toastErr(ve);
        return;
      }
      S.claveTok = null; resetAll();
    }
    const { error } = await sb.auth.updateUser({ password: F.get('password') });
    lock(false);
    if (error) toastErr(error); else { S.recovery = false; toast('Contraseña cambiada.'); loadAll(); }
  } else if (f.id === 'fced') {
    lock(true);
    const { data, error } = await sb.rpc('set_my_cedula', { p_cedula: F.get('ced_l') + '-' + val('cedula') });
    lock(false);
    if (error) toastErr(error); else { S.cedula = data; toast('¡Listo! Tu perfil quedó verificado.', 'ok'); renderAccount(); }
  } else if (f.id === 'fprof') {
    const { error } = await sb.from('profiles').update({ full_name: val('full_name'), phone: val('phone') || null }).eq('id', uid());
    if (error) toastErr(error); else { S.profile = { ...S.profile, full_name: val('full_name'), phone: val('phone') || null }; toast('Datos guardados.', 'ok'); }
  } else if (f.id === 'fdrv') {
    const need = DOCS.map(x => x[0]).filter(docNeeded);
    const miss = need.filter(k => !regFiles[k]);
    panel.querySelectorAll('.doc').forEach(r => r.classList.toggle('miss', miss.includes(r.dataset.doc)));
    if (miss.length) { toast('Falta: ' + miss.map(k => DOCS.find(x => x[0] === k)[1].toLowerCase()).join(', ') + '.', 'err'); panel.querySelector('.doc.miss').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const moto = F.get('vehicle_type') === 'moto';
    if (moto && !F.get('helmet_ok')) { toast('Confirma que tienes casco para ti y tu pasajero.', 'err'); $('#helmetchk').classList.add('miss'); return; }
    let pm;
    try { pm = readPM(F, 'pm'); } catch (err) { toast(err.message, 'err'); return; }
    lock(true);
    try {
      if (F.get('phone')) {
        const r = await sb.from('profiles').update({ phone: val('phone') }).eq('id', uid());
        if (!r.error) S.profile.phone = val('phone');
      }
      const paths = {};
      for (let i = 0; i < need.length; i++) { btn.textContent = `Subiendo documentos (${i + 1}/${need.length})…`; paths[need[i]] = await uploadDoc(need[i], regFiles[need[i]]); }
      btn.textContent = 'Enviando registro…';
      const { data, error } = await sb.from('drivers').insert({
        id: uid(), vehicle_type: F.get('vehicle_type'), vehicle_desc: val('vehicle_desc'), plate: val('plate').toUpperCase(),
        license_path: paths.license, vehicle_doc_path: paths.vehdoc, helmet_path: moto ? paths.helmet : null, helmet_ok: moto && !!F.get('helmet_ok'),
        ...(pm ? { pm_bank: pm.bank, pm_phone: pm.phone, pm_id: pm.id } : {})
      }).select().single();
      if (error) throw error;
      S.driver = data; Object.keys(regFiles).forEach(k => delete regFiles[k]);
      toast('¡Registro enviado! Te avisamos cuando estés aprobado.', 'ok'); render();
    } catch (err) { toastErr(err); btn.textContent = 'Enviar registro'; }
    lock(false);
  } else if (f.id === 'fcup') {
    const code = val('code').toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) { toast('El código debe tener de 3 a 20 letras o números, sin espacios.'); return; }
    const value = parseFloat(F.get('value'));
    if (!(value > 0)) { toast('Pon un valor mayor que 0.'); return; }
    if (F.get('discount_type') === 'pct' && value > 100) { toast('El porcentaje no puede pasar de 100.'); return; }
    lock(true);
    const { error } = await sb.from('coupons').insert({
      code, discount_type: F.get('discount_type'), value, vehicle: F.get('vehicle'),
      max_uses: parseInt(F.get('max_uses')) || null, per_user_limit: Math.max(1, parseInt(F.get('per_user_limit')) || 1),
      expires_on: F.get('expires_on') || null, first_trip_only: !!F.get('first_trip_only')
    });
    lock(false);
    if (error) toast(/duplicate|unique/i.test(error.message) ? 'Ya existe un cupón con ese código.' : errMsg(error));
    else { toast('Cupón ' + code + ' creado.'); loadAdmin(); }
  } else if (f.id === 'finfapp') {
    lock(true); const { error } = await sb.rpc('apply_influencer', { p_instagram: val('ig'), p_tiktok: val('tt'), p_followers: parseInt(val('followers')) || 0, p_zone: val('zone'), p_adult: !!F.get('adult'), p_will_post: !!F.get('post') }); lock(false);
    if (error) toastErr(error); else { toast('¡Solicitud enviada! Te avisamos cuando la revisemos.', 'ok'); S.inflApp = { status: 'pendiente' }; render(); }
  } else if (f.id.startsWith('fiapp-')) {
    const ok = e.submitter ? e.submitter.value === '1' : true;
    lock(true); const { error } = await sb.rpc('admin_influencer_review', { p_id: +f.dataset.id, p_ok: ok, p_code: val('code'), p_note: val('note') || null }); lock(false);
    if (error) toastErr(error); else { toast(ok ? 'Aprobado: ya es influencer.' : 'Solicitud rechazada.', 'ok'); loadAdmin(); }
  } else if (f.id === 'finfmin') {
    lock(true); const { error } = await sb.rpc('admin_influencer_min', { p_min: parseInt(val('min')) || 0 }); lock(false);
    if (error) toastErr(error); else { toast('Guardado.', 'ok'); loadAdmin(); }
  } else if (f.id === 'finfl') {
    lock(true); const { error } = await sb.rpc('admin_influencer_add', { p_email: val('email'), p_code: val('code') }); lock(false);
    if (error) toastErr(error); else { toast('Influencer agregado.', 'ok'); f.reset(); loadAdmin(); }
  } else if (f.id === 'finfset') {
    lock(true); const { error } = await sb.rpc('admin_influencer_settings', { p_reward: parseFloat(val('reward')) || 0, p_trips: parseInt(val('trips')) || 3 }); lock(false);
    if (error) toastErr(error); else { toast('Guardado.', 'ok'); loadAdmin(); }
  } else if (f.id.startsWith('fiedit-')) {
    lock(true); const { error } = await sb.rpc('admin_influencer_update', { p_user: f.dataset.u, p_code: val('code'), p_instagram: val('ig'), p_tiktok: val('tt'), p_note: val('note') }); lock(false);
    if (error) toastErr(error); else { toast('Datos guardados.', 'ok'); loadAdmin(); }
  } else if (f.id.startsWith('fipay-')) {
    lock(true); const { error } = await sb.rpc('admin_influencer_pay', { p_user: f.dataset.u, p_amount: parseFloat(val('amount')), p_note: val('note') || null }); lock(false);
    if (error) toastErr(error); else { toast('Pago registrado.', 'ok'); loadAdmin(); }
  } else if (f.id === 'fclave') {
    S.aClaveQ = val('q'); S.aLink = null; S.confirm = null;
    lock(true); const { data, error } = await sb.rpc('admin_find_accounts', { p_q: S.aClaveQ }); lock(false);
    if (error) toastErr(error); else { S.aClave = data || []; render(); }
  } else if (f.id === 'fstaff') {
    const email = val('email').trim();
    lock(true); const { error } = await sb.rpc('admin_set_staff', { p_email: email, p_on: true }); lock(false);
    if (error) toastErr(error); else { toast(email + ' ya es ayudante.', 'ok'); f.reset(); loadAdmin(); }
  } else if (f.id === 'fhonk') {
    const file = F.get('file');
    if (!file || !file.size) { toast('Elige un archivo de audio.', 'err'); return; }
    if (!/^audio\//.test(file.type)) { toast('Ese archivo no es un audio.', 'err'); return; }
    if (file.size > 307200) { toast('El audio pesa mucho (máximo 300 KB). Usa uno más corto.', 'err'); return; }
    lock(true);
    try {
      const ext = ((file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4)) || 'mp3';
      const path = crypto.randomUUID() + '.' + ext;
      const up = await sb.storage.from('honk-sounds').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
      if (up.error) throw up.error;
      const url = sb.storage.from('honk-sounds').getPublicUrl(path).data.publicUrl;
      const { error } = await sb.from('honk_sounds').insert({ name: val('name'), emoji: val('emoji') || '🔔', url, storage_path: path, sort: 100, for_pax: val('for_pax') === '1' });
      if (error) { await sb.storage.from('honk-sounds').remove([path]); throw error; }
      toast('Sonido agregado.', 'ok'); f.reset(); loadAdmin();
    } catch (err) { toastErr(/mime|not supported/i.test(err.message || '') ? { message: 'Ese formato de audio no se acepta. Usa MP3, M4A, OGG o WAV.' } : err); }
    finally { lock(false); }
  } else if (f.id === 'fplace') {
    if (!S.aPin) { toast('Toca el mapa donde está el lugar.', 'err'); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    lock(true);
    const { error } = await sb.from('places').insert({ name: val('name'), kind: F.get('kind'), lat: S.aPin[0], lng: S.aPin[1] });
    lock(false);
    if (error) toastErr(error); else { toast('Lugar agregado al buscador.', 'ok'); S.aPin = null; if (map) setMarker('ap', null); loadAdmin(); }
  } else if (f.id === 'fpm') {
    let pm;
    try { pm = readPM(F, 'pm'); if (!pm) throw new Error('Completa tus datos de Pago Móvil.'); } catch (err) { toast(err.message, 'err'); return; }
    lock(true);
    const { error } = await sb.from('drivers').update({ pm_bank: pm.bank, pm_phone: pm.phone, pm_id: pm.id }).eq('id', uid());
    lock(false);
    if (error) toastErr(error); else { Object.assign(S.driver, { pm_bank: pm.bank, pm_phone: pm.phone, pm_id: pm.id }); toast('Pago Móvil guardado.', 'ok'); render(); }
  } else if (f.id === 'fpay') {
    lock(true);
    const { error } = await sb.rpc('report_payment', { p_amount: parseFloat(F.get('amount')), p_reference: val('reference') });
    lock(false);
    if (error) toastErr(error); else { toast('Pago reportado. MachiGo lo confirmará pronto.', 'ok'); await loadBal(); render(); }
  } else if (f.classList.contains('fedpay')) {
    lock(true);
    const { error } = await sb.rpc('admin_edit_payment', { p_payment: +f.dataset.id, p_amount: parseFloat(F.get('amount')), p_status: F.get('status') });
    lock(false);
    if (error) toastErr(error); else { S.editPay = null; toast('Pago corregido.', 'ok'); loadAdmin(); }
  } else if (f.id === 'ficpay' || f.classList.contains('ficadd')) {
    const adm = f.id !== 'ficpay', amt = parseFloat(F.get('amount'));
    lock(true);
    const { error } = await (adm ? sb.rpc('admin_add_payment', { p_driver: f.dataset.id, p_amount: amt, p_note: 'Abono del intercomunicador', p_kind: 'intercom' })
      : sb.rpc('report_payment', { p_amount: amt, p_reference: val('reference'), p_kind: 'intercom' }));
    lock(false);
    if (error) toastErr(error); else { IC.paid(); toast(adm ? 'Abono registrado.' : 'Abono reportado. MachiGo lo confirmará pronto.', 'ok'); if (adm) loadAdmin(); else { await loadBal(); render(); } }
  } else if (f.classList.contains('fadd')) {
    lock(true);
    const { error } = await sb.rpc('admin_add_payment', { p_driver: f.dataset.id, p_amount: parseFloat(F.get('amount')), p_note: 'Pago recibido' });
    lock(false);
    if (error) toastErr(error); else { S.addPay = null; toast('Pago registrado.', 'ok'); loadAdmin(); }
  } else if (f.id === 'fact') {
    lock(true);
    const { error } = await sb.rpc('admin_set_activity', { p_on: !!F.get('on'), p_min: Math.round(+F.get('min') || 0), p_warn: Math.round(+F.get('warn') || 7), p_baja: Math.round(+F.get('baja') || 14) });
    lock(false);
    if (error) toastErr(error); else { toast('Reglas guardadas.', 'ok'); loadAdmin(); }
  } else if (f.id === 'pnrate') {
    const r = Math.max(0, parseFloat(String(F.get('r')).replace(',', '.')) || 0), old = +(S.aP || {}).rate || 0; if (!r) return;
    if (old && Math.abs(r - old) / old > .2 && S.confirm !== 'rate' + r) { S.confirm = 'rate' + r; const bt = f.querySelector('button'); bt.textContent = '¿Seguro? Cambia mucho'; bt.classList.add('w'); return; }
    S.confirm = null; lock(true); const { error } = await sb.from('app_settings').update({ bs_rate: r, updated_at: new Date().toISOString() }).eq('id', 1); lock(false);
    if (error) toastErr(error); else { if (S.settings) S.settings.bs_rate = r; if (S.aP) S.aP.rate = r; toast(`Tasa guardada: ${r} Bs por dólar.`, 'ok'); render(); }
  } else if (f.id === 'ffare') {
    let mg;
    try { mg = readPM(F, 'mg'); } catch (err) { toast(err.message, 'err'); return; }
    lock(true);
    const n = k => Math.max(0, parseFloat(F.get(k)) || 0);
    const results = await Promise.all([
      ...S.fares.map(x => sb.from('fares').update({ base: n(x.vehicle_type + '_base'), per_km: n(x.vehicle_type + '_per_km'), minimum: n(x.vehicle_type + '_minimum'), far_km: parseFloat(F.get(x.vehicle_type + '_far_km')) > 0 ? parseFloat(F.get(x.vehicle_type + '_far_km')) : null, far_per_km: F.get(x.vehicle_type + '_far_per_km') !== '' && parseFloat(F.get(x.vehicle_type + '_far_per_km')) >= 0 ? parseFloat(F.get(x.vehicle_type + '_far_per_km')) : null, updated_at: new Date().toISOString() }).eq('vehicle_type', x.vehicle_type)),
      sb.from('app_settings').update({ bs_rate: n('bs_rate'), commission_pct: Math.min(100, n('commission_pct')),
        uniform_min_rating: Math.min(5, Math.max(1, n('uniform_min_rating') || 4.5)), uniform_min_trips: Math.max(1, Math.round(n('uniform_min_trips')) || 20),
        extra_pax_fee: 0, night_pct: Math.min(200, n('night_pct')), night_from: F.get('night_from') || '23:30', night_to: F.get('night_to') || '05:00',
        moto_zones: zones().map((z, i) => ({ ...z, km: Math.min(50, Math.max(0.5, n('zone_km_' + i) || z.km)) })),
        big_order_items: Math.min(500, Math.max(2, Math.round(n('big_order_items')) || 10)), big_order_usd: Math.min(10000, Math.max(1, n('big_order_usd') || 60)),
        game_public: !!F.get('game_public'), debt_limit: n('debt_limit'), mg_pm_bank: mg ? mg.bank : null, mg_pm_phone: mg ? mg.phone : null, mg_pm_id: mg ? mg.id : null, mg_pm_name: val('mg_name') || null,
        updated_at: new Date().toISOString() }).eq('id', 1)
    ]);
    lock(false);
    const bad = results.find(r => r.error);
    if (bad) toastErr(bad.error); else { toast('Tarifas guardadas.'); loadAdmin(); }
  }
});

/* ================= Inicio ================= */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(reg => {
    if (S.session) enablePush('silent');
    // Al volver a la app, busca si hay versión nueva
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {}));
  // Cuando llega una versión nueva, se recarga sola en cuanto la app quede en segundo plano (o de inmediato si no hay nada en curso)
  let swNew = !navigator.serviceWorker.controller; // primera visita: no recargar
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swNew) return; swNew = true;
    const busy = () => S.trip || S.dTrip || $('#fdrv') || S.busy;
    if (!busy()) location.reload();
    else document.addEventListener('visibilitychange', () => { if (document.hidden) location.reload(); });
  });
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data && e.data.type === 'machigo-prog' && S.session && PG) { if (S.view === 'd' && !S.dTrip) loadDriverView(); else if (S.view === 'h' || S.view === 'p') { if (S.trip) PG.load(); else loadPassenger().then(() => { if (S.view === 'h') render(); }); } return; }
    if (e.data && e.data.type === 'machigo-avail' && S.session && S.view === 'd' && !S.dTrip) { loadDriverView(); return; }
    if (!e.data || e.data.type !== 'machigo-refresh' || !S.session) return;
    const v = new URL(e.data.url).searchParams.get('v');
    if (new URL(e.data.url).searchParams.get('chat')) S.chatOpen = true;
    if (v === 'am') { if (AM && AM.isOpen()) AM.refresh(); else openAM(); return; } amLoad();
    if (v && T && T.route(v)) { S.view = 't'; lastFit = ''; if (map) clearMarkers(); }
    else if (v && V && V.route(v)) { S.view = 'v'; lastFit = ''; if (map) clearMarkers(); }
    else if (v === 'g' && G) { S.view = 'g'; lastFit = ''; if (map) clearMarkers(); }
    else if (v === 'agc' && GC && S.profile && S.profile.role === 'admin') { S.view = 'a'; S.aTab = 'gc'; lastFit = ''; if (map) clearMarkers(); }
    else if (v === 'a' && isStaff()) { S.view = 'a'; S.aTab = 'home'; if (PN) PN.enter(); lastFit = ''; if (map) clearMarkers(); }
    else if (v && v !== S.view && (v === 'p' || S.driver)) { S.view = v; lastFit = ''; if (map) clearMarkers(); }
    enterView();
  });
}
/* ================= Conexión: aviso y puesta al día ================= */
// Si se va la señal se muestra un aviso; al volver (o al regresar a la app después de un rato)
// se recargan el viaje y las solicitudes y se reabren las conexiones en vivo.
let hiddenAt = 0, catchT = 0;
// Algunos teléfonos y navegadores dicen «sin conexión» por error: antes de avisar se comprueba con una petición mínima
let netOff = false, netT = 0;
function paintNet() { const b = $('#netbar'); if (!b) return; b.hidden = !netOff; b.textContent = netOff ? document.body.classList.contains('cd') ? '📶 Sin internet · el mapa te sigue igual' : '📶 Sin internet · la app se pondrá al día sola cuando vuelva la señal' : ''; b.classList.toggle('on', netOff); document.body.classList.toggle('sinred', netOff); gpsNet(); }
async function setNet() {
  clearTimeout(netT); let ok = navigator.onLine;
  if (!ok) { const c = new AbortController(), t = setTimeout(() => c.abort(), 6000); try { await fetch('config.js?n=' + Date.now(), { method: 'HEAD', cache: 'no-store', signal: c.signal }); ok = true; } catch (e) { /* de verdad no hay señal */ } clearTimeout(t); }
  const back = netOff && ok; netOff = !ok; paintNet();
  if (back) { flushGps(true); toast('Volvió la conexión.', 'ok'); catchUp(); }
  if (netOff) netT = setTimeout(setNet, 10000);
}
function catchUp() {
  clearTimeout(catchT);
  catchT = setTimeout(() => {
    if (!S.session || (S.view !== 'p' && S.view !== 'd')) return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return; // no interrumpir si está escribiendo
    if (S.view === 'p' && S.trip) unsub('trip'), unsub('tdrv');
    if (S.view === 'd') { unsub('open'); if (S.dTrip) unsub('dtrip'); }
    enterView().catch(e => console.warn('catchUp', e));
  }, 800);
}
window.addEventListener('offline', setNet);
window.addEventListener('online', setNet);
document.addEventListener('visibilitychange', () => {
  syncWake(); // el Wake Lock se suelta solo al salir de la app: se vuelve a pedir al regresar
  if (document.hidden) { hiddenAt = Date.now(); return; }
  flushGps(true);
  if (hiddenAt && Date.now() - hiddenAt > 45000) catchUp();
  hiddenAt = 0;
});
setNet();
/* ================= Vitrina (vitrina.js) ================= */
function goView(v) {
  if (v === 'a' && S.view !== 'a') { S.aTab = 'home'; if (PN) PN.enter(); } if (S.view !== v) S.from = S.view; S.view = v; S.chatOpen = false; S.confirm = null; lastFit = ''; if (map) clearMarkers(); window.scrollTo(0, 0); enterView(); }
const B = window.MGB ? window.MGB({ S, sb, $, panel, esc, toast, toastErr, render, uid }) : null;
const V = window.MGV ? window.MGV({ B, S, sb, $, panel, esc, fx, bsf, kmf, toast, toastErr, errMsg, render, uid, locate, distKm, toJpeg,
  pmFields, readPM, pmBox, zelleFields, readZelle, zelleOf, zelleBox, helpCard, tgUrl, TG, phoneFmt, phoneDigits, timeAgo, PAY, VEH, sfx, buzz, unsub, ch, goView, nav: paintNav, motoOk, NOMOTO, requote, autoLabel, reverseName, animate, avatarIn, copyBtn, give: giveAM, push: m => enablePush(m), gc: () => GC , streetLayer }) : null;
const T = window.MGT ? window.MGT({ S, sb, $, panel, esc, fx, bsf, toast, toastErr, toJpeg, uid, render, goView, pmBox, phoneFmt, brand: 'MachiGo', loadQRjs, push: m => enablePush(m) }) : null;
const G = window.MGP ? window.MGP({ S, sb, $, panel, esc, fx, toast, toastErr, sfx, timeAgo, toJpeg, render, renderPanel, goView, requote, pushAsk }) : null;
const NAV = window.MGN ? window.MGN({ S, esc, distKm, kmf, minTxt, toast, render, map: () => map, clear: () => { clearMarkers(); lastFit = ''; }, wake: () => syncWake() }) : null;
const CD = window.MGCD({ S, $, panel, esc, fx, bsf, kmf, PAY, VEH, KIND, L, uid, first, isEnv, avatarIn, distKm, norm, localSearch, photon, center: C.center, bike: ART.bike, CW, toast, render, advance, chatSend, tripNav, pinAt, noGo: driverNoGo, free: driverFree, buyCard, buys, pkgCard, paxTxt, gpsBox, honkCard, pushCard, helpCard, debtCard, pmCard, uniCard, qrCard, altVehCard, vphotoCard, profileCard, actCard, availHTML, openSort, pickMin, minWord, cdLeft, uniform, blocked,
  nav: () => NAV, map: () => map, pg: () => PG, pax: k => paxInf[k], passPhone: dPassPhone, tg: tgUrl, shops: () => dShops.list || [], fab: vjFab, refit: () => { lastFit = ''; }, tip: t => R ? R.tip(t) : '', reto: () => R ? R.card('conductor') : '', icCard: () => IC ? IC.card() : '', storeCard: () => B ? B.driverCard() : '', shopsCard: () => { dShops.open = true; return dShopsCard(); },
  chat: (t, n) => t ? chatHTML(t, n, true) : chatSync(null), muteBtn: () => paxHonks().length ? `<button type="button" class="linkbtn" data-a="paxhonkmute" aria-pressed="${paxHonkMute}">${paxHonkMute ? 'Activar ruidos del pasajero' : 'Silenciar ruidos del pasajero'}</button>` : '' });
const IC = window.MGIC ? window.MGIC({ S, sb, $, panel, esc, fx, toast, toastErr, render, pmBox, timeAgo, rate, uid }) : null;
const PG = window.MGS ? window.MGS({ S, sb, $, panel, esc, fx, bsf, kmf, toast, toastErr, errMsg, render, renderPanel, goView, VEH, PAY, clock, enablePush, noteOk, nightPct, pickOn, cLock, remember: () => { rememberNote(S.origin, S.onote); rememberNote(S.dest, S.dnote); } }) : null;
const X = window.MGX ? window.MGX({ S, sb, panel, esc, fx, bsf, toast, render, localSearch, estPrice, distKm, nightPct, nightTxt }) : null;
const R = window.MGR ? window.MGR({ S, sb, $, panel, esc, toast, toastErr, render, pushAsk }) : null;
const GC = window.MGC ? window.MGC({ S, sb, $, panel, esc, fx, bsf, toast, toastErr, pmBox, zelleBox, toJpeg, uid, render }) : null;
boot().catch(e => { console.error(e); hideSplash(); panel.innerHTML = `<div class="pad"><p class="bad">${esc(errMsg(e))}</p><button type="button" class="btn" onclick="location.reload()">Reintentar</button></div>`; });
/* ================= Segundo vehículo (ej. carro y moto) ================= */
// El extra se aprueba aparte. Al elegir con cuál trabajar, la base de datos intercambia los datos con el principal.
const altFiles = {};
const OTHER = t => t === 'moto' ? 'carro' : 'moto';
const VICO = { moto: '🛵', carro: '🚗' };
async function reloadMyDriver() { const { data } = await sb.from('drivers').select('*').eq('id', uid()).maybeSingle(); if (data) S.driver = data; S.altForm = false; render(); }
function altFileRow(k, title, desc) {
  const f = altFiles[k];
  return `<div class="doc${f ? ' ok' : ''}"><div><b>${title}</b><small>${f ? '✓ ' + esc(f.name || 'Archivo listo') : desc}</small></div><label class="btn3 file">${f ? 'Cambiar' : 'Subir'}<input type="file" accept="image/*,application/pdf" data-up="${k}" aria-label="${title}"></label></div>`;
}
function altVehCard(d) {
  const o = d.alt_vehicle_type || OTHER(d.vehicle_type), n = VEH[o].toLowerCase();
  if (d.alt_status === 'aprobado') return `<div class="card altv"><h3>Hoy trabajo en:</h3>
    <div class="chips">${[d.vehicle_type, d.alt_vehicle_type].map(t => `<button type="button" class="chip" ${t === d.vehicle_type ? 'aria-pressed="true"' : 'data-a="altswitch"'}>${VICO[t]} ${VEH[t]}</button>`).join('')}</div>
    <p class="mut small">Ahora: ${VICO[d.vehicle_type]} ${esc(d.vehicle_desc)} · ${esc(d.plate)}. ${d.online ? 'Desconéctate para cambiar.' : 'Toca el otro para cambiar; te llegan los viajes de ese vehículo.'}</p>
    <button type="button" class="linkbtn" data-a="altdel" style="color:var(--bad)">${S.altDelAsk === 1 ? '¿Seguro? Quitar mi ' + VEH[d.alt_vehicle_type].toLowerCase() : 'Quitar mi ' + VEH[d.alt_vehicle_type].toLowerCase()}</button></div>`;
  if (d.alt_status === 'pendiente') return `<div class="card altv"><h3>${VICO[o]} Tu ${n} está en revisión</h3><p class="mut small">${esc(d.alt_vehicle_desc)} · Placa ${esc(d.alt_plate)}. Te avisamos cuando esté aprobada; mientras tanto sigues trabajando con tu ${VEH[d.vehicle_type].toLowerCase()}.</p>
    <button type="button" class="linkbtn" data-a="altdel" style="color:var(--bad)">${S.altDelAsk === 1 ? '¿Seguro? Cancelar' : 'Cancelar solicitud'}</button></div>`;
  if (!S.altForm) return `<div class="card altv"><h3>${VICO[o]} ¿También tienes ${o === 'moto' ? 'moto' : 'carro'}?</h3><p class="mut small">${d.alt_status === 'rechazado' ? '<span class="bad">Tu solicitud anterior no fue aprobada. Revisa los papeles y envíala de nuevo.</span> ' : ''}Regístrala aquí y cada día eliges con cuál trabajar. Tus viajes y calificaciones siguen siendo los mismos.</p>
    <button type="button" class="btn2" data-a="altform">Agregar mi ${n}</button></div>`;
  return `<form id="faltv" class="card altv"><h3>${VICO[o]} Registrar mi ${n}</h3>
    <label>Marca, modelo y color<input name="alt_desc" maxlength="80" required placeholder="${o === 'moto' ? 'Ej. Bera BR200 negra' : 'Ej. Chevrolet Aveo plateado'}"></label>
    <label>Placa<input name="alt_plate" maxlength="12" required style="text-transform:uppercase"></label>
    ${altFileRow('alt_vehdoc', 'Papeles del vehículo', 'Título o certificado de circulación')}
    ${o === 'moto' ? altFileRow('alt_helmet', 'Foto del casco', 'Tu casco y el del pasajero') + '<label class="row small" style="gap:8px;justify-content:flex-start"><input type="checkbox" name="alt_helmet_ok" style="width:auto"> Tengo casco para mí y para mi pasajero</label>' : ''}
    <div class="row"><button type="button" class="btn" data-a="altsend">Enviar a revisión</button><button type="button" class="linkbtn" data-a="altform">Cancelar</button></div></form>`;
}
async function sendAltVehicle(btn) {
  const d = S.driver, o = OTHER(d.vehicle_type), f = $('#faltv'); if (!f) return;
  const F = new FormData(f), desc = (F.get('alt_desc') || '').trim(), plate = (F.get('alt_plate') || '').trim().toUpperCase();
  if (desc.length < 3) { toast('Escribe la marca, el modelo y el color.', 'err'); return; }
  if (plate.length < 4) { toast('Escribe la placa.', 'err'); return; }
  if (!altFiles.alt_vehdoc) { toast('Sube los papeles del vehículo.', 'err'); return; }
  if (o === 'moto' && (!altFiles.alt_helmet || !F.get('alt_helmet_ok'))) { toast('Sube la foto del casco y confirma que tienes casco para el pasajero.', 'err'); return; }
  btn.disabled = true; btn.textContent = 'Subiendo papeles…';
  try {
    const doc = await uploadDoc('alt_vehdoc', altFiles.alt_vehdoc), hel = o === 'moto' ? await uploadDoc('alt_helmet', altFiles.alt_helmet) : null;
    const { error } = await sb.rpc('driver_alt_vehicle_submit', { p_type: o, p_desc: desc, p_plate: plate, p_doc_path: doc, p_helmet_path: hel, p_helmet_ok: o === 'moto' && !!F.get('alt_helmet_ok') });
    if (error) throw error;
    Object.keys(altFiles).forEach(k => delete altFiles[k]);
    toast(`¡Listo! Tu ${VEH[o].toLowerCase()} quedó en revisión. Te avisamos cuando esté aprobada.`, 'ok'); await reloadMyDriver();
  } catch (e) { toastErr(e); btn.disabled = false; btn.textContent = 'Enviar a revisión'; }
}
function altAdminHTML(d) {
  if (!d.alt_vehicle_type) return '';
  const docs = [['alt_vehicle_doc_path', 'Papeles'], ['alt_helmet_path', 'Casco']].filter(([k]) => d[k]);
  return `<div class="card soft" style="margin:8px 0"><p class="small"><b>${VICO[d.alt_vehicle_type]} Segundo vehículo: ${VEH[d.alt_vehicle_type]}</b> · ${esc(d.alt_vehicle_desc)} · Placa ${esc(d.alt_plate)} · <span class="badge ${d.alt_status === 'pendiente' ? 'w' : d.alt_status === 'rechazado' ? 'x' : ''}">${d.alt_status}</span></p>
    <div class="row wrap2">${docs.map(([k, n]) => `<button type="button" class="chip" data-a="doc" data-v="${esc(d[k])}">Ver ${n}</button>`).join('')}${d.alt_vehicle_type === 'moto' ? `<span class="small ${d.alt_helmet_ok ? 'ok' : 'bad'}">${d.alt_helmet_ok ? '✓ Confirmó casco' : '✗ Sin confirmar casco'}</span>` : ''}</div>
    <div class="row wrap2">${d.alt_status !== 'aprobado' ? `<button type="button" class="btn2" data-a="altset" data-v="${d.id}|aprobado">Aprobar ${VEH[d.alt_vehicle_type].toLowerCase()}</button>` : ''}${d.alt_status !== 'rechazado' ? `<button type="button" class="btn3 danger" data-a="altset" data-v="${d.id}|rechazado">Rechazar</button>` : ''}</div></div>`;
}

})();

/* ================= Juego MachiGo (prueba) ================= */
// Pantalla completa sobre la app. El juego avisa con machigo:close para volver.
function openGame() {
  if (document.getElementById('mggame')) return;
  const base = location.pathname.replace(/(app\/)?[^/]*$/, ''), w = document.createElement('div');
  w.id = 'mggame'; w.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000';
  w.innerHTML = `<iframe src="${base}juego/?app=1" title="Juego MachiGo" allow="fullscreen; autoplay; accelerometer; gyroscope" style="border:0;width:100%;height:100%"></iframe>
    <button type="button" aria-label="Salir del juego" style="position:absolute;top:calc(8px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:2;border:0;border-radius:999px;padding:6px 14px;background:rgba(0,0,0,.55);color:#fff;font:600 13px system-ui">✕ Salir</button>`;
  w.querySelector('button').onclick = closeGame; document.body.appendChild(w);
}
function closeGame() { const w = document.getElementById('mggame'); if (w) w.remove(); }
window.addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.type === 'machigo:close') closeGame(); });

