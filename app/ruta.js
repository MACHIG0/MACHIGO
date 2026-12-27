'use strict';
/* Navegador propio: ruta por las calles en el mapa de MachiGo, cruces paso a paso con voz y recálculo si el conductor se desvía */
window.MGN = M => {
const { S, esc, distKm, kmf, minTxt, toast } = M, L = window.L;
const N = { on: false, to: null, x: {}, name: '', id: 0, steps: [], pts: [], cum: [], len: 0, sec: 0, d: 0, follow: true, busy: false, off: 0, at: 0, said: {}, watch: null, done: false, err: false, best: 1e9, brg: 0, gps: '' };
const LSV = 'mg_nvoz', box = document.getElementById('mapwrap');
let layer = null, lineA = null, lineB = null, me = null, flag = null, top = null, bot = null;
const mute = () => { try { return localStorage.getItem(LSV) === '0'; } catch (e) { return false; } };
const mts = (a, b) => { const k = Math.cos(a[0] * Math.PI / 180) * 111320, y = (b[0] - a[0]) * 110574, x = (b[1] - a[1]) * k; return Math.hypot(x, y); };
const bearing = (a, b) => { const k = Math.cos(a[0] * Math.PI / 180); return (Math.atan2((b[1] - a[1]) * k, b[0] - a[0]) * 180 / Math.PI + 360) % 360; };

/* ---------- Voz ---------- */
let vz = null;
const pickV = () => { try { const v = speechSynthesis.getVoices(); vz = ['es-VE', 'es-CO', 'es-MX', 'es-US', 'es-419'].map(c => v.find(x => x.lang.replace('_', '-') === c)).find(Boolean) || v.find(x => /^es/i.test(x.lang)) || null; } catch (e) { /* sin voz */ } };
try { if ('speechSynthesis' in window) { pickV(); speechSynthesis.addEventListener('voiceschanged', pickV); } } catch (e) { /* sin voz */ }
function say(t) {
  if (mute() || !('speechSynthesis' in window)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t.replace(/\s*\([^)]*\)/g, '')); if (vz) u.voice = vz; u.lang = vz ? vz.lang : 'es-ES'; speechSynthesis.speak(u); } catch (e) { /* sin voz */ }
}

/* ---------- Instrucciones ---------- */
const TURN = { left: 'Cruza a la izquierda', right: 'Cruza a la derecha', 'slight left': 'Toma un poco a la izquierda', 'slight right': 'Toma un poco a la derecha', 'sharp left': 'Cruza cerrado a la izquierda', 'sharp right': 'Cruza cerrado a la derecha', straight: 'Sigue derecho', uturn: 'Da la vuelta en U' };
const ORD = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta'];
function mkStep(s, at) {
  const m = s.maneuver || {}, t = m.type, w = m.modifier || 'straight', r = /roundabout|rotary/.test(t || '');
  if (t === 'arrive' || t === 'depart' || /^exit r/.test(t || '')) return null;
  if (!r && w === 'straight') return null; // seguir derecho no se avisa
  return { at, ic: r ? 'redoma' : w, tx: r ? (ORD[m.exit] ? `En la redoma, toma la ${ORD[m.exit]} salida` : 'Entra en la redoma') : TURN[w] || TURN.straight, st: s.name || '' };
}
const svg = d => `<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const flip = d => `<g transform="translate(24 0) scale(-1 1)">${d}</g>`;
const P = { up: '<path d="M12 21V4M5.5 10.5 12 4l6.5 6.5"/>', r: '<path d="M6 21v-8a4 4 0 0 1 4-4h9M14 4l5 5-5 5"/>', sr: '<path d="M8 21v-7l8-8M9.5 5H17v7.5"/>', xr: '<path d="M7 21V5l9 10M16.500 8v7.500H9"/>', u: '<path d="M7 21V10a5 5 0 0 1 10 0v7M13 13.500l4 4 4-4"/>', o: '<circle cx="12" cy="11" r="4.500"/><path d="M12 21v-5.500M15.500 8 20 4M16 4h4v4"/>', f: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>' };
const ICO = { left: flip(P.r), right: P.r, 'slight left': flip(P.sr), 'slight right': P.sr, 'sharp left': flip(P.xr), 'sharp right': P.xr, straight: P.up, uturn: P.u, redoma: P.o, fin: P.f };
const dTxt = m => m >= 950 ? kmf(m / 1000) : `${Math.max(10, Math.round(m / 10) * 10)} m`;
const dSay = m => m >= 950 ? `${String((m / 1000).toFixed(1)).replace('.0', '').replace('.', ' coma ')} ${m < 1050 ? 'kilómetro' : 'kilómetros'}` : `${Math.max(10, Math.round(m / (m > 100 ? 50 : 10)) * (m > 100 ? 50 : 10))} metros`;

/* ---------- Ruta ---------- */
const HOSTS = ['https://router.project-osrm.org/route/v1/driving/', 'https://routing.openstreetmap.de/routed-car/route/v1/driving/'];
async function ask(from, to) {
  for (const h of HOSTS) {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), 8000);
    try {
      const j = await (await fetch(`${h}${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson&steps=true`, { signal: c.signal })).json();
      if (j && j.code === 'Ok' && j.routes && j.routes[0]) return j.routes[0];
    } catch (e) { /* se prueba el otro servicio */ } finally { clearTimeout(tm); }
  }
  return null;
}
async function route(again) {
  if (N.busy || !S.me || !N.on) return;
  N.busy = true; N.at = Date.now(); const id = N.id, r = await ask(S.me, N.to);
  if (id !== N.id || !N.on) return;
  N.busy = false; N.off = 0;
  if (!r) { N.err = true; if (!N.pts.length) setLine([S.me, N.to]); paint(); return; }
  N.err = false; N.said = {}; N.d = 0;
  let acc = 0; N.steps = [];
  for (const s of r.legs[0].steps) { const x = mkStep(s, acc); if (x) N.steps.push(x); acc += s.distance; }
  setLine(r.geometry.coordinates.map(([x, y]) => [y, x]));
  const f = acc ? N.len / acc : 1; N.steps.forEach(s => { s.at *= f; });
  N.sec = r.duration * 1.15;
  if (!again) { map().fitBounds(L.latLngBounds([S.me, ...N.pts]), { padding: [60, 130], maxZoom: 17, animate: false }); setTimeout(() => { if (N.on && N.follow) center(true); }, 2200); }
  const n = N.steps[0]; say(`${again ? 'Nueva ruta. ' : `${N.x.intro || `Vamos a ${N.name}`}. `}${n ? `En ${dSay(n.at)}, ${low(n)}` : 'Sigue derecho'}.`);
  if (n && n.at < 260) N.said[n.at + 'a'] = 1;
  tick();
}
const low = s => s.tx.charAt(0).toLowerCase() + s.tx.slice(1) + (s.st ? ` en ${s.st}` : '');
const map = () => M.map();
function setLine(pts) {
  N.pts = pts; N.cum = [0]; for (let i = 1; i < pts.length; i++) N.cum.push(N.cum[i - 1] + mts(pts[i - 1], pts[i])); N.len = N.cum[N.cum.length - 1] || 0;
  if (!layer) return;
  layer.clearLayers();
  const o = { lineCap: 'round', lineJoin: 'round', interactive: false };
  L.polyline(pts, { ...o, color: '#fff', weight: 13, opacity: .95 }).addTo(layer);
  lineA = L.polyline(pts, { ...o, color: '#9CB8AE', weight: 8 }).addTo(layer);
  lineB = L.polyline(pts, { ...o, color: '#0A7A55', weight: 8 }).addTo(layer);
}
// Punto de la ruta más cercano al conductor: primero cerca de donde iba (por si la ruta pasa dos veces por la misma calle)
function project(p) {
  const near = (lo, hi) => {
    let b = { off: 1e9, d: 0, i: 0, q: p };
    const k = Math.cos(p[0] * Math.PI / 180) * 111320;
    for (let i = 0; i < N.pts.length - 1; i++) {
      if (N.cum[i + 1] < lo || N.cum[i] > hi) continue;
      const a = N.pts[i], c = N.pts[i + 1], ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * 110574, vx = (c[1] - a[1]) * k, vy = (c[0] - a[0]) * 110574, l = vx * vx + vy * vy;
      const u = l ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / l)) : 0, off = Math.hypot(ax + u * vx, ay + u * vy);
      if (off < b.off) b = { off, d: N.cum[i] + u * (N.cum[i + 1] - N.cum[i]), i, q: [a[0] + u * (c[0] - a[0]), a[1] + u * (c[1] - a[1])] };
    }
    return b;
  };
  const w = near(N.d - 60, N.d + 500); return w.off < 35 ? w : near(-1, 1e9);
}

/* ---------- Avance ---------- */
function tick(acc) {
  if (!N.on || !S.me || !map()) return;
  const real = mts(S.me, N.to); let show = S.me;
  if (N.pts.length > 1 && !N.err) {
    const p = project(S.me);
    if (p.off < 35) {
      N.off = 0; N.d = p.d; show = p.q; N.brg = bearing(N.pts[p.i], N.pts[p.i + 1]);
      if (lineB) lineB.setLatLngs([p.q, ...N.pts.slice(p.i + 1)]);
    } else if (p.off > Math.max(50, (acc || 0) * 1.3)) {
      if (++N.off >= 2 && !N.done && Date.now() - N.at > 8000) { say('Buscando otra ruta.'); route(true); }
    }
  } else if (N.err && !N.busy && Date.now() - N.at > 15000) route(true);
  if (!me) me = L.marker(show, { keyboard: false, interactive: false, zIndexOffset: 900, icon: L.divIcon({ className: '', iconSize: [46, 46], iconAnchor: [23, 23], html: '<div class="nv-me"><svg width="30" height="30" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2.500 19.500 21 12 16.800 4.500 21z"/></svg></div>' }) }).addTo(map());
  me.setLatLng(show); const el = me.getElement(), a = el && el.querySelector('svg'); if (a) a.style.transform = `rotate(${N.brg}deg)`;
  const left = N.len - N.d;
  if (!N.done && (real < 35 || (N.pts.length > 1 && !N.err && left < 20 && real < 120))) { N.done = true; say(`${N.x.fin || `Llegaste a ${N.name}`}.`); try { navigator.vibrate && navigator.vibrate([80, 60, 80]); } catch (e) { /* sin vibración */ } }
  if (!N.done) {
    const n = next();
    if (n && !N.err) {
      const m = n.at - N.d, k = n.at;
      if (m <= 60 && !N.said[k + 'b']) { N.said[k + 'b'] = N.said[k + 'a'] = 1; say(`${n.tx}${n.st ? ` en ${n.st}` : ''}.`); }
      else if (m <= 260 && m > 60 && !N.said[k + 'a']) { N.said[k + 'a'] = 1; say(`En ${dSay(m)}, ${low(n)}.`); }
    } else if (!n && !N.err && left < 220 && left > 50 && !N.said.fin) { N.said.fin = 1; say(`En ${dSay(left)} llegas ${N.x.a || `a ${N.name}`}.`); }
  }
  if (N.follow && N.zoomed) center(false);
  paint();
}
const next = () => N.steps.find(s => s.at > N.d + 6);
function center(z) {
  if (!S.me || !map()) return;
  N.zoomed = true; map().setView(me ? me.getLatLng() : S.me, z ? 18 : map().getZoom(), { animate: true });
}

/* ---------- Pantalla ---------- */
function paint() {
  if (!N.on || !top) return;
  const n = next(), left = Math.max(0, N.len - N.d), sec = N.len ? N.sec * left / N.len : 0, q = (S.open || []).length;
  let ic = 'straight', h, t;
  if (N.done) { ic = 'fin'; h = '¡Llegaste!'; t = N.x.fin || N.name; }
  else if (!S.me) { h = N.gps || 'Buscando tu ubicación…'; t = N.gps ? 'Activa el GPS y vuelve a intentarlo' : 'Un momento'; }
  else if (N.err) { ic = 'fin'; h = kmf(distKm(S.me, N.to)); t = 'Sin conexión con las calles: guíate por la línea'; }
  else if (!N.pts.length) { h = 'Buscando la mejor ruta…'; t = N.name; }
  else if (n) { ic = n.ic; h = dTxt(n.at - N.d); t = n.tx + (n.st ? ` · ${n.st}` : ''); }
  else { ic = left < 150 ? 'fin' : 'straight'; h = dTxt(left); t = `Sigue derecho hasta ${N.x.a ? 'llegar ' + N.x.a : N.name}`; }
  const a = `<span class="nv-ic">${svg(ICO[ic] || P.up)}</span><div><b>${esc(h)}</b><span>${esc(t)}</span></div>`;
  if (top._h !== a) { top._h = a; top.innerHTML = a; top.classList.toggle('fin', N.done); }
  const go = N.pts.length > 1 && !N.err && !N.done && S.me, eta = new Date(Date.now() + sec * 1000).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
  let b = `${q && !N.x.trip ? `<button type="button" class="nv-req" data-nv="x">🔔 ${q === 1 ? 'Hay 1 solicitud esperando' : `Hay ${q} solicitudes esperando`} · Ver</button>` : ''}
    <div class="nv-b"><div class="nv-e"><b>${go ? minTxt(sec) : N.done ? '🏁 Listo' : '—'}</b><small>${go ? `${dTxt(left)} · llegas ${eta}` : esc(N.name)}</small></div>
    <button type="button" class="nv-r" data-nv="v" aria-label="${mute() ? 'Activar la voz' : 'Silenciar la voz'}" aria-pressed="${!mute()}">${mute() ? '🔇' : '🔊'}</button>
    ${N.follow ? '' : '<button type="button" class="nv-r" data-nv="c" aria-label="Centrar en mí">🎯</button>'}
    <button type="button" class="nv-x" data-nv="x">${N.done ? (N.x.trip ? 'Cerrar' : 'Terminar') : 'Salir'}</button></div>`;
  const st = N.x.trip && (N.done || (go && left < 150)) ? M.step() : '';
  if (st) b = `<button type="button" class="nv-go" data-nv="s">${esc(st)}</button>` + b;
  if (bot._h !== b) { bot._h = b; bot.innerHTML = b; }
}
const onDrag = () => { if (N.on && N.follow) { N.follow = false; paint(); } };
box.addEventListener('click', e => {
  const b = e.target.closest('[data-nv]'); if (!b) return;
  const v = b.dataset.nv;
  if (v === 'x') stop();
  else if (v === 's') { b.disabled = true; M.go(); setTimeout(() => { if (bot) bot._h = ''; paint(); }, 2500); }
  else if (v === 'c') { N.follow = true; center(true); paint(); }
  else if (v === 'v') { try { localStorage.setItem(LSV, mute() ? '1' : '0'); } catch (e2) { /* sin cambio */ } if (mute()) { try { speechSynthesis.cancel(); } catch (e2) { /* sin voz */ } } else say('Voz activada.'); paint(); }
});
function start(x) {
  if (N.on) stop(true);
  if (!map()) return;
  Object.assign(N, { on: true, id: N.id + 1, to: [x.lat, x.lng], x, name: x.name, steps: [], pts: [], cum: [], len: 0, sec: 0, d: 0, follow: true, zoomed: false, busy: false, off: 0, at: 0, said: {}, done: false, err: false, brg: 0, gps: '' });
  say('Buscando la mejor ruta.'); // el toque del botón habilita la voz en iPhone
  map().closePopup(); M.clear(); box.classList.add('nav'); document.body.classList.add('navon');
  top = document.createElement('div'); top.className = 'nv-top'; top.setAttribute('role', 'status'); bot = document.createElement('div'); bot.className = 'nv-bot'; box.append(top, bot);
  layer = L.layerGroup().addTo(map());
  flag = L.marker(N.to, { keyboard: false, interactive: false, zIndexOffset: 700, icon: L.divIcon({ className: '', iconSize: [40, 40], iconAnchor: [20, 38], html: `<div class="nv-fl"><span>${x.ico || '🏪'}</span><b>${esc(x.name)}</b></div>` }) }).addTo(map());
  map().on('dragstart', onDrag); setTimeout(() => { if (N.on) { map().invalidateSize(); if (!S.me) map().setView(N.to, 16); } }, 60);
  M.wake(); paint(); if (S.me) route();
  // El GPS del navegador solo mueve el mapa del conductor: si está desconectado, no se comparte su ubicación
  if (navigator.geolocation) N.watch = navigator.geolocation.watchPosition(p => {
    if (!N.on) return; const c = p.coords;
    if (c.accuracy > 200 && S.me) return;
    const was = S.me; S.me = [c.latitude, c.longitude]; N.gps = '';
    if (c.heading != null && !isNaN(c.heading) && c.speed > 1.5) N.brg = c.heading;
    if (!was || (!N.pts.length && !N.busy)) route(); else tick(c.accuracy);
  }, e => { if (!S.me) { N.gps = e.code === 1 ? 'Falta el permiso de ubicación' : 'No pudimos leer tu GPS'; paint(); } }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  else { N.gps = 'Tu teléfono no tiene GPS'; paint(); }
}
function stop(quiet) {
  if (!N.on) return;
  N.on = false; N.id++; if (N.watch != null) navigator.geolocation.clearWatch(N.watch); N.watch = null;
  try { speechSynthesis.cancel(); } catch (e) { /* sin voz */ }
  const m = map(); if (m) { m.off('dragstart', onDrag); for (const x of [layer, me, flag]) if (x) m.removeLayer(x); }
  layer = me = flag = lineA = lineB = null; if (top) top.remove(); if (bot) bot.remove(); top = bot = null;
  if (m) M.clear();
  box.classList.remove('nav'); document.body.classList.remove('navon');
  setTimeout(() => { if (m && !box.hidden) m.invalidateSize(); }, 60);
  M.wake(); if (!quiet) M.render();
}
return { start, stop, paint, on: () => N.on, trip: () => N.x.trip || null, at: x => N.on && N.to[0] === x.lat && N.to[1] === x.lng };
};
