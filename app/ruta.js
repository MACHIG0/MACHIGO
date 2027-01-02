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

/* ---------- Dibujos y movimiento ---------- */
const calm = () => { try { return matchMedia('(prefers-reduced-motion:reduce)').matches; } catch (e) { return false; } };
const carro = () => !!S.driver && S.driver.vehicle_type === 'carro';
const WH = (x, y, q) => `<g class="nv-wh" style="transform-origin:${x}px ${y}px"><circle cx="${x}" cy="${y}" r="${q}" fill="#12211C"/><circle cx="${x}" cy="${y}" r="${q * .55}" fill="#D7E2DD"/><path d="M${x - q * .55} ${y}h${q * 1.1}M${x} ${y - q * .55}v${q * 1.1}" stroke="#12211C" stroke-width="2"/></g>`;
// De lado: tarjeta del viaje, entrada y barra de avance
const SIDE = {
  moto: `<svg viewBox="0 0 120 92" aria-hidden="true">${WH(25, 72, 16)}${WH(96, 72, 16)}<path d="M25 72 44 54h28l12-20 12 38" fill="none" stroke="#2B3B36" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><path d="M34 52c4-7 12-8 20-6l22 1 8-7 4 12-14 14H48z" fill="#FFC928"/><path d="M27 48h28v6H31z" fill="#12211C"/><rect x="8" y="22" width="26" height="25" rx="5" fill="#0FA06E" stroke="#fff" stroke-width="2.500"/><path d="M80 34l10-3" stroke="#12211C" stroke-width="5" stroke-linecap="round"/><path d="M46 48c-2-14 2-24 13-24 8 0 10 7 9 14l-4 12 10 12" fill="none" stroke="#1D64B0" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><path d="M62 30l20 5" stroke="#1D64B0" stroke-width="7" stroke-linecap="round"/><circle cx="63" cy="13" r="12" fill="#fff"/><path d="M64 9h11c1 5-1 9-5 11l-6-3z" fill="#12211C"/><circle cx="101" cy="46" r="4" fill="#FFF3B0"/></svg>`,
  carro: `<svg viewBox="0 0 120 92" aria-hidden="true"><path d="M6 66V52c0-6 5-9 12-10l12-18c2-3 5-4 9-4h32c4 0 7 2 9 5l11 17 16 4c5 1 8 5 8 10v10z" fill="#FFC928"/><path d="M36 28h16v15H26zM58 28h13c2 0 3 1 4 2l8 13H58z" fill="#17352B"/><rect x="108" y="50" width="7" height="7" rx="3" fill="#FFF3B0"/>${WH(31, 70, 14)}${WH(90, 70, 14)}</svg>`
};
// Desde arriba: el vehículo en el mapa
const TOPV = {
  moto: '<svg viewBox="0 0 40 64"><rect x="16.500" y="1" width="7" height="17" rx="3.500" fill="#12211C"/><rect x="16" y="45" width="8" height="18" rx="4" fill="#12211C"/><path d="M14 20q6-9 12 0l2 26q-8 7-16 0z" fill="#FFC928" stroke="#fff" stroke-width="1.500"/><path d="M5 20q15-7 30 0" stroke="#12211C" stroke-width="3.500" fill="none" stroke-linecap="round"/><path d="M9 24q2 12 11 12t11-12" stroke="#1D64B0" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="20" cy="31" r="8.500" fill="#fff" stroke="#0A7A55" stroke-width="2"/><path d="M13.500 27q6.500-7 13 0z" fill="#12211C"/></svg>',
  carro: '<svg viewBox="0 0 40 64"><rect x="6" y="3" width="28" height="58" rx="10" fill="#FFC928" stroke="#fff" stroke-width="2"/><path d="M10 21q10-6 20 0l-2 8H12z" fill="#17352B"/><path d="M12 47h16l2 6q-10 4-20 0z" fill="#17352B"/><rect x="12" y="30" width="16" height="16" rx="3" fill="#FFDD73"/></svg>'
};
const veh = o => carro() ? o.carro : o.moto;
// Tarjeta animada que abre el navegador (en la carrera aceptada)
const hero = (t, a, cls) => `<button type="button" class="nv-hero ${cls || ''}" ${a}><span class="nv-sc" aria-hidden="true"><i class="nv-sun"></i><i class="nv-h1"></i><i class="nv-h2"></i><i class="nv-rd"></i><i class="nv-wind"></i><span class="nv-vh">${veh(SIDE)}</span><span class="nv-pin"><i></i>📍</span></span><span class="nv-ht"><span><b>${esc(t)}</b><small>Te guía con voz, calle por calle</small></span><i class="nv-arr" aria-hidden="true">${`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`}</i></span></button>`;
// La pantalla se redibuja con cada actualización: así la animación sigue donde iba y no brinca
const chip = (t, a) => `<button type="button" class="nv-chip" ${a}><span aria-hidden="true">${veh(SIDE)}</span>${esc(t)}</button>`;
const sync = () => { document.querySelectorAll('.nv-hero').forEach(h => h.style.setProperty('--t', `-${Date.now() % 6000}ms`)); if (N.on && N.follow && N.zoomed && low0 !== edge()[1]) center(false); };
let low0 = 0;
// Franja del mapa que queda a la vista: entre las indicaciones y la hoja de abajo
function edge() {
  const r = box.getBoundingClientRect(), t = top ? top.getBoundingClientRect().bottom - r.top : 0, vs = parseInt(document.body.style.getPropertyValue('--vs')) || 0;
  return [t, Math.max(t + 70, r.height - Math.max(0, vs - (innerHeight - r.bottom))), r.height];
}
// Dónde va el centro del mapa para que el conductor se vea en esa franja, un poco abajo: así ve lo que viene
function aim(ll, z) { const [t, b, h] = edge(), m = map(); low0 = b; return m.unproject(m.project(L.latLng(ll), z).add([0, h / 2 - (t + (b - t) * .64)]), z); }
let intro = null, introEnd = 0;
function splash() {
  introEnd = 0; if (N.x.re) return;
  const e = intro = document.createElement('div'); e.className = 'nv-in'; e.setAttribute('aria-hidden', 'true');
  e.innerHTML = `<i class="nv-ray"></i><div class="nv-inv">${veh(SIDE)}</div><i class="nv-ird"></i><b>${esc(N.x.intro || `Vamos a ${N.name}`)}</b>`;
  box.append(e); introEnd = Date.now() + 1350;
  setTimeout(() => { e.remove(); if (intro === e) intro = null; }, 1900);
}
function confetti() {
  if (calm()) return;
  const e = document.createElement('div'), C = ['#FFC928', '#0FA06E', '#fff', '#E8710A', '#3B82F6']; e.className = 'nv-cf'; e.setAttribute('aria-hidden', 'true');
  e.innerHTML = Array.from({ length: 42 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${C[i % 5]};--x:${Math.round(Math.random() * 160 - 80)}px;--r:${Math.round(Math.random() * 900 + 300)}deg;animation-delay:${Math.round(Math.random() * 500)}ms;animation-duration:${Math.round(1700 + Math.random() * 1300)}ms"></i>`).join('');
  box.append(e); setTimeout(() => e.remove(), 3700);
}
// El vehículo se desliza entre una lectura del GPS y la siguiente
let raf = 0, shown = null, goal = null, ang = 0, turnM = null, turnK = '', lineC = null, flowT = 0;
function glide(to, rest) {
  const a = shown || to, far = mts(a, to), put = p => { shown = p; if (me) me.setLatLng(p); };
  cancelAnimationFrame(raf);
  const line = f => { if (rest) for (const l of [lineB, lineC]) if (l) l.setLatLngs([f, ...rest]); };
  if (far < .5 || far > 400 || document.hidden) { put(to); line(to); return; }
  line(a); if (rest && lineB) for (const l of [lineB, lineC]) l.setLatLngs([a, to, ...rest]);
  const t0 = performance.now(), go = t => { const u = Math.min(1, (t - t0) / 850); put([a[0] + (to[0] - a[0]) * u, a[1] + (to[1] - a[1]) * u]); if (u < 1 && N.on) raf = requestAnimationFrame(go); else if (N.on) line(to); };
  raf = requestAnimationFrame(go);
}
// Flechitas corriendo por la ruta: solo unos segundos, para no gastar batería
function flow(ms) {
  if (!lineC) return;
  const p = lineC.getElement && lineC.getElement(); if (!p) return;
  p.classList.add('on'); clearTimeout(flowT); flowT = setTimeout(() => { if (lineC && lineC.getElement()) lineC.getElement().classList.remove('on'); }, ms);
}
const at = d => { let i = N.cum.findIndex(c => c >= d); if (i < 1) i = 1; const a = N.pts[i - 1], b = N.pts[i], l = N.cum[i] - N.cum[i - 1], u = l ? (d - N.cum[i - 1]) / l : 0; return b ? [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] : a; };
function mark(n) {
  const k = n && !N.done && !N.err && N.pts.length > 1 ? n.at + n.ic : ''; if (k === turnK) return;
  turnK = k; if (turnM) { turnM.remove(); turnM = null; }
  if (k) { turnM = L.marker(at(n.at), { keyboard: false, interactive: false, zIndexOffset: 600, icon: L.divIcon({ className: '', iconSize: [44, 44], iconAnchor: [22, 22], html: `<div class="nv-tm"><i></i><span>${svg(ICO[n.ic] || P.up)}</span></div>` }) }).addTo(map()); flow(4000); }
}

/* ---------- Voz ---------- */
let vz = null;
const pickV = () => { try { const v = speechSynthesis.getVoices(); vz = ['es-VE', 'es-CO', 'es-MX', 'es-US', 'es-419'].map(c => v.find(x => x.lang.replace('_', '-') === c)).find(Boolean) || v.find(x => /^es/i.test(x.lang)) || null; } catch (e) { /* sin voz */ } };
try { if ('speechSynthesis' in window) { pickV(); speechSynthesis.addEventListener('voiceschanged', pickV); } } catch (e) { /* sin voz */ }
// Voz grabada (Puck): un solo archivo con todas las frases, [inicio, duración] en segundos. Si no carga, habla la voz del teléfono.
const CL = {d50:[0.2,1.232],d100:[1.682,0.902],d150:[2.834,1.32],d200:[4.405,1.034],d250:[5.689,1.372],d300:[7.311,1.015],d400:[8.576,1.091],d500:[9.917,0.998],d600:[11.165,1.052],d700:[12.467,1.13],d800:[13.847,1.062],d900:[15.158,1.019],d1000:[16.427,0.722],d1500:[17.399,1.037],d2000:[18.686,0.949],d3000:[19.886,0.916],d4000:[21.052,1.036],d5000:[22.338,1.08],left:[23.668,1.004],right:[24.921,0.897],sleft:[26.068,1.189],sright:[27.507,1.075],xleft:[28.832,1.404],xright:[30.486,1.277],uturn:[32.013,0.852],derecho:[33.114,0.665],redoma:[34.029,0.91],r1:[35.19,1.859],r2:[37.298,1.675],r3:[39.224,1.867],r4:[41.34,1.746],buscando:[43.336,1.095],otra:[44.681,1.059],nueva:[45.99,0.618],'v-destino':[46.858,0.862],'v-pasajero':[47.97,1.171],'v-tienda':[49.391,0.69],'v-recoger':[50.332,1.071],'v-entrega':[51.653,1.159],'a-destino':[53.061,0.941],'a-pasajero':[54.252,1.202],'a-tienda':[55.704,0.756],'a-recoger':[56.71,1.132],'a-entrega':[58.091,1.149],'f-destino':[59.49,0.971],'f-pasajero':[60.712,1.304],'f-tienda':[62.266,0.839],'f-recoger':[63.355,1.242],'f-entrega':[64.847,1.146],activada:[66.243,0.766]};
const DK = Object.keys(CL).filter(k => /^d\d/.test(k)).map(k => +k.slice(1));
const dKey = m => m < 35 || m > 5500 ? null : 'd' + DK.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a);
let ac = null, raw = null, buf = null, vid = 0, srcs = [];
const ases = t => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) { /* solo iPhone nuevo */ } };
const grab = () => raw || (raw = fetch('voz-gps.mp3').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).catch(() => { raw = null; return null; }));
async function clips() {
  if (buf) return buf;
  const b = await grab(); if (!b) return null;
  try { return buf = await new Promise((ok, no) => { const p = ac.decodeAudioData(b.slice(0), ok, no); if (p && p.catch) p.catch(no); }); } catch (e) { return null; }
}
const late = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
function hush() { vid++; srcs.forEach(s => { try { s.onended = null; s.stop(); } catch (e) { /* ya terminó */ } }); srcs = []; try { speechSynthesis.cancel(); } catch (e) { /* sin voz */ } }
function phone(t) {
  if (!('speechSynthesis' in window)) return;
  try { const u = new SpeechSynthesisUtterance(t.replace(/\s*\([^)]*\)/g, '')); if (vz) u.voice = vz; u.lang = vz ? vz.lang : 'es-ES'; speechSynthesis.speak(u); } catch (e) { /* sin voz */ }
}
async function say(t, keys) {
  if (mute()) return;
  hush(); const id = vid;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!ac && AC) ac = new AC();
    if (ac && keys) {
      ases('playback'); // se oye aunque el iPhone esté en silencio
      const go = ac.state === 'running' ? null : ac.resume();
      const b = await late(clips(), 4000); if (go) await late(go, 800);
      if (id !== vid) return;
      if (b && ac.state === 'running') {
        let at = ac.currentTime + 0.05;
        srcs = keys.filter(k => CL[k]).map(k => { const [o, d] = CL[k], s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(at, Math.max(0, o - 0.03), d + 0.1); at += d + 0.12; return s; });
        if (srcs.length) { srcs[srcs.length - 1].onended = () => { if (id === vid) ases('auto'); }; return; }
      }
    }
  } catch (e) { /* habla el teléfono */ }
  if (id === vid) { ases('auto'); phone(t); }
}

/* ---------- Instrucciones ---------- */
const TURN = { left: 'Cruza a la izquierda', right: 'Cruza a la derecha', 'slight left': 'Toma un poco a la izquierda', 'slight right': 'Toma un poco a la derecha', 'sharp left': 'Cruza cerrado a la izquierda', 'sharp right': 'Cruza cerrado a la derecha', straight: 'Sigue derecho', uturn: 'Da la vuelta en U' };
const TKEY = { left: 'left', right: 'right', 'slight left': 'sleft', 'slight right': 'sright', 'sharp left': 'xleft', 'sharp right': 'xright', uturn: 'uturn' };
const kd = () => N.x.k || 'tienda'; // a dónde va: tienda, pasajero, destino, recoger o entrega
const ORD = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta'];
function mkStep(s, at) {
  const m = s.maneuver || {}, t = m.type, w = m.modifier || 'straight', r = /roundabout|rotary/.test(t || '');
  if (t === 'arrive' || t === 'depart' || /^exit r/.test(t || '')) return null;
  if (!r && w === 'straight') return null; // seguir derecho no se avisa
  return { at, ic: r ? 'redoma' : w, tx: r ? (ORD[m.exit] ? `En la redoma, toma la ${ORD[m.exit]} salida` : 'Entra en la redoma') : TURN[w] || TURN.straight, st: s.name || '', k: r ? (m.exit > 0 && m.exit < 5 ? 'r' + m.exit : 'redoma') : TKEY[w] || 'derecho' };
}
const svg = d => `<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const flip = d => `<g transform="translate(24 0) scale(-1 1)">${d}</g>`;
const P = { up: '<path d="M12 21V4M5.5 10.5 12 4l6.5 6.5"/>', r: '<path d="M6 21v-8a4 4 0 0 1 4-4h9M14 4l5 5-5 5"/>', sr: '<path d="M8 21v-7l8-8M9.5 5H17v7.5"/>', xr: '<path d="M7 21V5l9 10M16.500 8v7.500H9"/>', u: '<path d="M7 21V10a5 5 0 0 1 10 0v7M13 13.500l4 4 4-4"/>', o: '<circle cx="12" cy="11" r="4.500"/><path d="M12 21v-5.500M15.500 8 20 4M16 4h4v4"/>', f: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>', vol: '<path d="M4 10v4h4l5 4V6L8 10ZM16 9a4 4 0 0 1 0 6M18.5 6.500a8 8 0 0 1 0 11"/>', mut: '<path d="M4 10v4h4l5 4V6L8 10ZM17 10l4 4M21 10l-4 4"/>', map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2ZM9 4v14M15 6v14"/>', ctr: '<path d="M12 3 19 20l-7-4-7 4Z"/>' };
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
  if (!again) { map().fitBounds(L.latLngBounds([S.me, ...N.pts]), { paddingTopLeft: [50, edge()[0] + 54], paddingBottomRight: [50, edge()[2] - edge()[1] + 24], maxZoom: 17, animate: false }); draw(); setTimeout(() => { if (N.on && N.id === id && N.follow) { if (N.x.re) center(true); else { map().flyTo(aim(shown || S.me, 18), 18, { duration: 1.5 }); setTimeout(() => { if (N.on && N.id === id) { N.zoomed = true; if (N.follow) center(false); } }, 1600); } } }, Math.max(0, introEnd - Date.now()) + 1900); } else flow(5000);
  const n = N.steps[0]; say(`${again ? 'Nueva ruta. ' : N.x.re ? '' : `${N.x.intro || `Vamos a ${N.name}`}. `}${n ? `En ${dSay(n.at)}, ${low(n)}` : 'Sigue derecho'}.`, [again ? 'nueva' : N.x.re ? '' : 'v-' + kd(), ...(n && n.at <= 5500 ? [dKey(n.at), n.k] : ['derecho'])]);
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
  lineC = L.polyline(pts, { ...o, color: '#FFE27A', weight: 3.5, dashArray: '2 16', className: 'nv-flow' }).addTo(layer);
}
// La ruta se va pintando desde el conductor hasta el destino
function draw() {
  const p = lineB && lineB.getElement && lineB.getElement(); if (!p) return;
  const l = p.getTotalLength(), w = Math.max(0, introEnd - Date.now());
  p.style.strokeDasharray = `${l} ${l}`; p.style.strokeDashoffset = l; p.getBoundingClientRect();
  p.style.transition = `stroke-dashoffset 1.3s ease-in-out ${w}ms`; p.style.strokeDashoffset = '0';
  setTimeout(() => { p.style.transition = p.style.strokeDasharray = p.style.strokeDashoffset = ''; flow(6000); }, w + 1350);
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
  const real = mts(S.me, N.to); let show = S.me, rest = null;
  // Sin señal se salió de la ruta y ya volvió a ella: las indicaciones guardadas siguen sirviendo
  if (N.err && !N.busy && N.steps.length && N.pts.length > 2 && project(S.me).off < 30) { N.err = false; N.off = 0; }
  if (N.pts.length > 1 && !N.err) {
    const p = project(S.me);
    if (p.off < 35) {
      N.off = 0; N.d = p.d; show = p.q; N.brg = bearing(N.pts[p.i], N.pts[p.i + 1]);
      rest = N.pts.slice(p.i + 1);
    } else if (p.off > Math.max(50, (acc || 0) * 1.3)) {
      if (++N.off >= 2 && !N.done && Date.now() - N.at > 8000) { say('Buscando otra ruta.', ['otra']); route(true); }
    }
  } else if (N.err && !N.busy && Date.now() - N.at > 15000) route(true);
  if (!me) { shown = show; me = L.marker(show, { keyboard: false, interactive: false, zIndexOffset: 900, icon: L.divIcon({ className: '', iconSize: [64, 64], iconAnchor: [32, 32], html: `<div class="nv-me"><i></i><i></i><div class="nv-top3"><u></u>${veh(TOPV)}</div></div>` }) }).addTo(map()); }
  goal = show; glide(show, rest);
  ang += ((N.brg - ang) % 360 + 540) % 360 - 180; const el = me.getElement(), a = el && el.querySelector('.nv-top3'); if (a) a.style.transform = `rotate(${ang}deg)`;
  const left = N.len - N.d;
  if (!N.done && (real < 35 || (N.pts.length > 1 && !N.err && left < 20 && real < 120))) { N.done = true; document.body.classList.add('nvfin'); confetti(); const fe = flag && flag.getElement(); if (fe) fe.firstChild.classList.add('ok'); say(`${N.x.fin || `Llegaste a ${N.name}`}.`, ['f-' + kd()]); try { navigator.vibrate && navigator.vibrate([80, 60, 80]); } catch (e) { /* sin vibración */ } }
  if (!N.done) {
    const n = next();
    if (n && !N.err) {
      const m = n.at - N.d, k = n.at;
      if (m <= 60 && !N.said[k + 'b']) { N.said[k + 'b'] = N.said[k + 'a'] = 1; say(`${n.tx}${n.st ? ` en ${n.st}` : ''}.`, [n.k]); }
      else if (m <= 260 && m > 60 && !N.said[k + 'a']) { N.said[k + 'a'] = 1; say(`En ${dSay(m)}, ${low(n)}.`, [dKey(m), n.k]); }
    } else if (!n && !N.err && left < 220 && left > 50 && !N.said.fin) { N.said.fin = 1; say(`En ${dSay(left)} llegas ${N.x.a || `a ${N.name}`}.`, [dKey(left), 'a-' + kd()]); }
  }
  if (N.follow && N.zoomed) center(false);
  paint();
}
const next = () => N.steps.find(s => s.at > N.d + 6);
function center(z) {
  if (!S.me || !map()) return;
  N.zoomed = true; const w = z ? 18 : map().getZoom(); map().setView(aim(goal || S.me, w), w, { animate: true, pan: { duration: .85, easeLinearity: 1 } });
}

/* ---------- Pantalla ---------- */
function paint() {
  if (!N.on || !top) return;
  const n = next(), left = Math.max(0, N.len - N.d), sec = N.len ? N.sec * left / N.len : 0;
  let ic = 'straight', h, t;
  if (N.done) { ic = 'fin'; h = '¡Llegaste!'; t = N.x.fin || N.name; }
  else if (!S.me) { h = N.gps || 'Buscando tu ubicación…'; t = N.gps ? 'Activa el GPS y vuelve a intentarlo' : 'Un momento'; }
  else if (N.err) { ic = 'fin'; h = kmf(distKm(S.me, N.to)); t = 'Sin conexión con las calles: guíate por la línea'; }
  else if (!N.pts.length) { h = 'Buscando la mejor ruta…'; t = N.name; }
  else if (n) { ic = n.ic; h = dTxt(n.at - N.d); t = n.tx + (n.st ? ` · ${n.st}` : ''); }
  else { ic = left < 150 ? 'fin' : 'straight'; h = dTxt(left); t = `Sigue derecho hasta ${N.x.a ? 'llegar ' + N.x.a : N.name}`; }
  if (top._k !== ic + t) { // instrucción nueva: entra con movimiento
    top._k = ic + t; top._h = h;
    top.innerHTML = `<span class="nv-ic d-${ic.replace(' ', '-')}">${svg(ICO[ic] || P.up)}</span><div class="nv-tx"><b>${esc(h)}</b><span>${esc(t)}</span></div><button type="button" class="nv-vo" data-nv="v"></button><p class="nv-nx"><span></span><span></span></p><i class="nv-bar"></i>`;
    top.classList.toggle('fin', N.done);
  } else if (top._h !== h) { top._h = h; top.querySelector('b').textContent = h; }
  const live = n && !N.done && !N.err && S.me, m = live ? n.at - N.d : 0, pv = live ? Math.max(0, ...N.steps.filter(x => x.at < n.at).map(x => x.at)) : 0;
  top.classList.toggle('nv-cerca', !!live && m <= 60);
  top.querySelector('.nv-bar').style.transform = `scaleX(${live ? Math.max(.02, Math.min(1, 1 - m / Math.max(1, n.at - pv))).toFixed(3) : N.done ? 1 : 0})`;
  mark(live ? n : null);
  const go = N.pts.length > 1 && !N.err && !N.done && S.me, eta = new Date(Date.now() + sec * 1000).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' }), nn = live ? N.steps.find(x => x.at > n.at) : null;
  const nx = top.querySelectorAll('.nv-nx span'), T1 = go ? n ? nn ? 'Luego: ' + nn.tx.charAt(0).toLowerCase() + nn.tx.slice(1) : 'Luego llegas' : 'Ya casi llegas' : N.done ? '' : N.name, T2 = go ? `${dTxt(left)} · llegas ${eta}` : '';
  if (nx[0].textContent !== T1) nx[0].textContent = T1; if (nx[1].textContent !== T2) nx[1].textContent = T2; nx[0].parentNode.hidden = !T1 && !T2;
  const v = top.querySelector('.nv-vo'), m0 = mute(); if (v._m !== m0) { v._m = m0; v.setAttribute('aria-pressed', !m0); v.setAttribute('aria-label', m0 ? 'Activar la voz' : 'Silenciar la voz'); v.innerHTML = svg(m0 ? P.mut : P.vol); }
  const f = N.follow ? 'w' : 'c'; if (bot._h !== f) { bot._h = f; bot.innerHTML = `<button type="button" data-nv="${f}" aria-label="${N.follow ? 'Ver toda la ruta' : 'Seguir mi vehículo'}">${svg(N.follow ? P.map : P.ctr)}</button>`; }
}
// Si mueve el mapa con el dedo, la cámara lo suelta un momento y vuelve sola a seguirlo (va manejando: no tiene que tocar nada)
let backT = 0;
const back = ms => { clearTimeout(backT); const id = N.id; backT = setTimeout(() => { if (N.on && N.id === id && !N.follow) { N.follow = true; center(true); paint(); } }, ms); };
const onDrag = () => { if (!N.on) return; back(9000); if (N.follow) { N.follow = false; paint(); } };
box.addEventListener('click', e => {
  const b = e.target.closest('[data-nv]'); if (!b) return;
  const v = b.dataset.nv;
  if (v === 'w') { N.follow = false; back(12000); if (N.pts.length && S.me) { const [t, b1, h] = edge(); map().fitBounds(L.latLngBounds([S.me, ...N.pts]), { paddingTopLeft: [50, t + 54], paddingBottomRight: [50, h - b1 + 24], maxZoom: 17 }); } paint(); }
  else if (v === 'c') { N.follow = true; center(true); paint(); }
  else if (v === 'v') { try { localStorage.setItem(LSV, mute() ? '1' : '0'); } catch (e2) { /* sin cambio */ } if (mute()) hush(); else say('Voz activada.', ['activada']); paint(); }
});
function start(x) {
  if (N.on) stop(true);
  if (!map()) return;
  Object.assign(N, { on: true, id: N.id + 1, to: [x.lat, x.lng], x, name: x.name, steps: [], pts: [], cum: [], len: 0, sec: 0, d: 0, follow: true, zoomed: false, busy: false, off: 0, at: 0, said: {}, done: false, err: false, brg: 0, gps: '' });
  shown = goal = null; ang = 0; turnK = '';
  if (!x.re) say('Buscando la mejor ruta.', ['buscando']);
  map().closePopup(); M.clear(); box.classList.add('nvon');
  top = document.createElement('div'); top.className = 'nv-top'; top.setAttribute('role', 'status'); bot = document.createElement('div'); bot.className = 'nv-sd'; box.append(top, bot);
  layer = L.layerGroup().addTo(map());
  flag = L.marker(N.to, { keyboard: false, interactive: false, zIndexOffset: 700, icon: L.divIcon({ className: '', iconSize: [52, 52], iconAnchor: [26, 58], html: `<div class="nv-fl"><i></i><i></i><span class="${x.img ? 'ph' : ''}">${x.img ? `<img src="${esc(x.img)}" alt="">` : `<em>${x.ico || '🏪'}</em>`}</span><b>${esc(x.name)}</b></div>` }) }).addTo(map());
  map().on('dragstart', onDrag); setTimeout(() => { if (N.on) { if (!S.me) map().setView(aim(N.to, 16), 16, { animate: false }); } }, 60);
  splash(); M.wake(); paint(); if (S.me) route();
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
  N.on = false; N.id++; clearTimeout(backT); cancelAnimationFrame(raf); clearTimeout(flowT); if (intro) intro.remove(); intro = null; box.querySelectorAll('.nv-cf').forEach(e => e.remove()); if (N.watch != null) navigator.geolocation.clearWatch(N.watch); N.watch = null;
  hush(); ases('auto');
  const m = map(); if (m) { m.off('dragstart', onDrag); for (const x of [layer, me, flag, turnM]) if (x) m.removeLayer(x); }
  layer = me = flag = lineA = lineB = lineC = turnM = shown = goal = null; if (top) top.remove(); if (bot) bot.remove(); top = bot = null;
  if (m) M.clear();
  box.classList.remove('nvon'); document.body.classList.remove('nvfin');
  M.wake(); if (!quiet) M.render();
}
// Dentro de un toque: deja lista la voz (el iPhone no permite encenderla después)
function unlock() { if (mute()) return; try { const AC = window.AudioContext || window.webkitAudioContext; if (!ac && AC) ac = new AC(); if (ac && ac.state !== 'running') ac.resume().catch(() => {}); grab(); } catch (e) { /* habla el teléfono */ } }
return { start, stop, hush, unlock, paint, name: () => N.name, hero, chip, sync, on: () => N.on, trip: () => N.x.trip || null, at: x => N.on && N.to[0] === x.lat && N.to[1] === x.lng };
};
