(() => {
'use strict';

/* ================= Utilidades ================= */
const C = window.MACHIGO_CONFIG;
const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey);
const $ = s => document.querySelector(s);
const panel = $('#panel'), tabsEl = $('#tabs'), mapwrap = $('#mapwrap'), hint = $('#maphint');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fx = n => '$' + Number(n || 0).toFixed(2);
const bsf = (n, rate) => 'Bs ' + (Number(n || 0) * Number(rate || 0)).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kmf = n => Number(n || 0).toFixed(1).replace('.', ',') + ' km';
const VEH = { moto: 'Moto', carro: 'Carro' };
const PAY = { efectivo_usd: 'Efectivo $', efectivo_bs: 'Efectivo Bs', pago_movil: 'Pago Móvil' };
const ST = { buscando: 'Buscando conductor', aceptado: 'Conductor en camino', llego: 'Conductor llegó', en_viaje: 'En viaje', completado: 'Completado', cancelado: 'Cancelado' };
const ACTIVE = ['buscando', 'aceptado', 'llego', 'en_viaje'];
const ICON = {
  moto: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="M5 17l4-7h5l3 7M12 10l-1-3h3"/></svg>',
  carro: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 16v-4l2-5h14l2 5v4H3zM3 12h18"/><circle cx="7" cy="16" r="2"/><circle cx="17" cy="16" r="2"/></svg>'
};

let toastT = 0;
function toast(m) {
  const t = $('#toast'); t.textContent = m; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200);
}
function errMsg(e) {
  const m = (e && (e.message || e.error_description)) || '';
  if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/Email not confirmed/i.test(m)) return 'Primero confirma tu correo (revisa tu bandeja de entrada).';
  if (/already registered/i.test(m)) return 'Ese correo ya tiene una cuenta. Entra con tu contraseña.';
  if (/Password should be/i.test(m)) return 'La contraseña debe tener al menos 6 caracteres.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sin conexión. Revisa tu internet e intenta de nuevo.';
  if (/rate limit/i.test(m)) return 'Demasiados intentos. Espera unos minutos.';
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
function estPrice(v, km) {
  const f = S.fares.find(x => x.vehicle_type === v);
  return f ? Math.max(+f.minimum, +f.base + +f.per_km * km) : null;
}
const rate = () => Number(S.settings && S.settings.bs_rate || 0);

/* ================= Estado ================= */
const S = {
  session: null, recovery: false, authMode: 'login', busy: false,
  profile: null, driver: null, fares: [], settings: null, view: 'p',
  // pasajero
  origin: null, dest: null, pick: 'dest', oref: '', dref: '', veh: 'moto', pay: 'efectivo_usd',
  code: '', codeInput: '', cupMsg: '', quote: null, locErr: '',
  trip: null, tDriver: null, tDriverP: null, done: null, stars: 0, history: [], sos: false,
  // conductor
  dTrip: null, dPass: null, open: [], me: null, earn: { n: 0, total: 0, com: 0 },
  // admin
  aTab: 'drivers', aDrivers: [], aCoupons: [], aTrips: [], aStats: null, confirm: null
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
  map = L.map('map', { zoomControl: true, attributionControl: true }).setView(C.center, C.zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);
  map.on('click', onMapClick);
}
const pinIcon = cls => L.divIcon({ className: '', html: `<div class="pin ${cls}"></div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
function setMarker(key, ll, cls, title) {
  if (!ll) { if (mk[key]) { map.removeLayer(mk[key]); delete mk[key]; } return; }
  if (mk[key]) mk[key].setLatLng(ll);
  else mk[key] = L.marker(ll, { icon: pinIcon(cls), title: title || '', keyboard: false }).addTo(map);
}
function clearMarkers(keep) { for (const k of Object.keys(mk)) if (!keep || !keep.includes(k)) { map.removeLayer(mk[k]); delete mk[k]; } }
function fitOnce(key, pts) {
  const p = pts.filter(Boolean);
  if (!p.length || key === lastFit) return;
  lastFit = key;
  if (p.length === 1) map.setView(p[0], Math.max(map.getZoom(), 15));
  else map.fitBounds(p, { padding: [50, 50], maxZoom: 16 });
}
function showMap(on) {
  mapwrap.hidden = !on;
  if (on) { initMap(); setTimeout(() => map.invalidateSize(), 60); }
}
function setHint(t) { hint.hidden = !t; hint.textContent = t || ''; }
function locate() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Tu teléfono no permite usar el GPS aquí.'));
    navigator.geolocation.getCurrentPosition(
      p => res([p.coords.latitude, p.coords.longitude]),
      e => rej(new Error(e.code === 1 ? 'Activa el permiso de ubicación para MachiGo, o toca el mapa donde te recogen.' : 'No pudimos ubicarte. Toca el mapa donde te recogen.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
}

/* ================= Sesión ================= */
async function boot() {
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { S.recovery = true; S.session = session; render(); return; }
    const changed = (session && session.user.id) !== (S.session && S.session.user.id);
    S.session = session;
    if (changed) setTimeout(() => { if (session) loadAll(); else { resetAll(); render(); } }, 0);
  });
  if (S.session) await loadAll(); else render();
}
function resetAll() {
  Object.keys(ch).forEach(unsub); stopGps();
  Object.assign(S, { profile: null, driver: null, trip: null, dTrip: null, done: null, origin: null, dest: null, quote: null, history: [], open: [], view: 'p' });
  if (map) clearMarkers();
}
async function loadAll() {
  const id = uid();
  const [p, d, f, s] = await Promise.all([
    sb.from('profiles').select('*').eq('id', id).maybeSingle(),
    sb.from('drivers').select('*').eq('id', id).maybeSingle(),
    sb.from('fares').select('*'),
    sb.from('app_settings').select('*').eq('id', 1).maybeSingle()
  ]);
  if (p.error) { toast(errMsg(p.error)); }
  S.profile = p.data; S.driver = d.data; S.fares = f.data || []; S.settings = s.data;
  S.view = S.driver && S.driver.status === 'aprobado' ? 'd' : 'p';
  await enterView();
}
async function enterView() {
  render();
  if (S.view === 'p') await loadPassenger();
  else if (S.view === 'd') await loadDriverView();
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
  if (!S.trip && !S.origin) useGps(false);
  if (S.view === 'p') render();
}
function useGps(notify) {
  S.locErr = '';
  locate().then(p => {
    S.origin = p; S.pick = 'dest';
    if (S.view === 'p') { lastFit = ''; render(); requote(); }
  }).catch(e => { S.locErr = e.message; S.pick = 'origin'; if (notify) toast(e.message); if (S.view === 'p') render(); });
}
async function watchTrip() {
  unsub('trip');
  const id = S.trip.id;
  ch.trip = sb.channel('trip-' + id)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: 'id=eq.' + id }, pl => onTrip(pl.new))
    .subscribe();
  // Respaldo por si la conexión en tiempo real se cae (internet inestable)
  timers.trip = setInterval(async () => {
    const { data } = await sb.from('trips').select('*').eq('id', id).maybeSingle();
    if (data) onTrip(data);
    if (S.tDriver) {
      const { data: d } = await sb.from('drivers').select('*').eq('id', S.tDriver.id).maybeSingle();
      if (d) { S.tDriver = d; if (S.view === 'p') drawP(); }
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
    S.done = { ...S.trip, driverName: S.tDriverP && S.tDriverP.full_name }; S.trip = null; S.stars = 0; S.sos = false;
  } else if (t.status === 'cancelado') {
    unsub('trip'); unsub('tdrv'); S.trip = null; S.sos = false;
    toast(t.cancelled_by === 'admin' ? 'MachiGo canceló el viaje.' : 'Viaje cancelado.');
  } else if (t.driver_id !== prev.driver_id) {
    await loadTripDriver();
    if (prev.driver_id && !t.driver_id) toast('El conductor no pudo ir. Buscando otro…');
    if (t.driver_id) { toast('¡Un conductor aceptó tu viaje!'); buzz(); }
  }
  if (prev.status !== t.status && t.status === 'llego') { toast('¡Tu conductor llegó!'); buzz(); }
  if (S.view === 'p') render();
}
function buzz() { try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { /* sin vibración */ } }
async function loadTripDriver() {
  unsub('tdrv');
  S.tDriver = null; S.tDriverP = null;
  const did = S.trip && S.trip.driver_id;
  if (!did) return;
  const [d, p] = await Promise.all([
    sb.from('drivers').select('*').eq('id', did).maybeSingle(),
    sb.from('profiles').select('full_name, phone').eq('id', did).maybeSingle()
  ]);
  S.tDriver = d.data; S.tDriverP = p.data;
  ch.tdrv = sb.channel('drv-' + did)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drivers', filter: 'id=eq.' + did }, pl => {
      S.tDriver = { ...S.tDriver, ...pl.new }; if (S.view === 'p') drawP();
    }).subscribe();
}
let quoteT = 0;
function requote() {
  clearTimeout(quoteT);
  S.quote = null;
  if (!S.origin || !S.dest) return;
  quoteT = setTimeout(async () => {
    const { data, error } = await sb.rpc('quote_trip', {
      p_vehicle: S.veh, p_origin_lat: S.origin[0], p_origin_lng: S.origin[1],
      p_dest_lat: S.dest[0], p_dest_lng: S.dest[1], p_code: S.code || null
    });
    if (error) { toast(errMsg(error)); return; }
    S.quote = data;
    if (S.code) S.cupMsg = data.coupon_error || '';
    if (S.code && data.coupon_error) S.code = '';
    if (S.view === 'p' && !S.trip) renderPanel();
  }, 250);
}
function onMapClick(e) {
  const ll = [e.latlng.lat, e.latlng.lng];
  if (S.view !== 'p' || S.trip || S.done) return;
  if (S.pick === 'origin') { S.origin = ll; S.pick = S.dest ? 'none' : 'dest'; }
  else { S.dest = ll; S.pick = 'none'; }
  render(); requote();
}
function drawP() {
  if (!map) return;
  const t = S.trip;
  if (t) {
    const o = [t.origin_lat, t.origin_lng], d = [t.dest_lat, t.dest_lng];
    const car = S.tDriver && S.tDriver.lat != null ? [S.tDriver.lat, S.tDriver.lng] : null;
    clearMarkers(['o', 'd', 'car']);
    setMarker('o', o, 'o', 'Origen'); setMarker('d', d, 'd', 'Destino'); setMarker('car', car, 'c', 'Conductor');
    fitOnce('t' + t.id + t.status + !!car, t.status === 'en_viaje' ? [car || o, d] : [o, car || d]);
  } else {
    clearMarkers(['o', 'd']);
    setMarker('o', S.origin, 'o', 'Origen'); setMarker('d', S.dest, 'd', 'Destino');
    fitOnce('n' + !!S.origin + !!S.dest, [S.origin, S.dest]);
  }
}
function pHint() {
  if (S.trip || S.done) return '';
  if (S.pick === 'origin') return 'Toca el mapa donde te recogen';
  if (S.pick === 'dest' || !S.dest) return 'Toca el mapa para elegir tu destino';
  return '';
}
async function pedir() {
  if (!S.origin || !S.dest || S.busy) return;
  S.busy = true; renderPanel();
  const { data, error } = await sb.rpc('request_trip', {
    p_vehicle: S.veh, p_origin_lat: S.origin[0], p_origin_lng: S.origin[1], p_origin_label: S.oref.trim() || null,
    p_dest_lat: S.dest[0], p_dest_lng: S.dest[1], p_dest_label: S.dref.trim() || null,
    p_payment: S.pay, p_code: S.code || null
  });
  S.busy = false;
  if (error) { toast(errMsg(error)); renderPanel(); return; }
  S.trip = data; S.code = ''; S.codeInput = ''; S.cupMsg = ''; S.quote = null; lastFit = '';
  await watchTrip(); render();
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
  return `<div class="it"><div class="row between"><b>${VEH[t.vehicle_type]} · ${kmf(t.distance_km)}</b><b>${fx(t.total)}</b></div>
    <p class="mut small">${esc(timeAgo(t.created_at))} · ${PAY[t.payment_method]} · ${t.status === 'cancelado' ? '<span class="bad">Cancelado</span>' : 'Completado'}${t.passenger_rating ? ' · ' + '★'.repeat(t.passenger_rating) : ''}</p></div>`;
}
function pHTML() {
  if (S.done) {
    const t = S.done;
    return `<div class="pad"><div><p class="big">¡Llegaste!</p><p class="mut">Paga ${fx(t.total)} (${bsf(t.total, t.bs_rate)}) con ${PAY[t.payment_method]}.</p></div>
      <div class="card"><h3>¿Cómo te fue${t.driverName ? ' con ' + esc(t.driverName.split(' ')[0]) : ''}?</h3>
      <div class="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-a="star" data-v="${n}" class="${n <= S.stars ? 'on' : ''}" aria-label="${n} estrellas">★</button>`).join('')}</div>
      <button type="button" class="btn" data-a="rate" ${S.stars ? '' : 'disabled'}>Enviar calificación</button>
      <button type="button" class="btn3" data-a="skiprate">Ahora no</button></div></div>`;
  }
  if (S.trip) {
    const t = S.trip, d = S.tDriver, p = S.tDriverP;
    const head = {
      buscando: [`Buscando ${VEH[t.vehicle_type].toLowerCase()} cerca…`, 'Avisamos a los conductores conectados.'],
      aceptado: ['Tu conductor va en camino', 'Te avisamos cuando llegue.'],
      llego: ['¡Tu conductor llegó!', 'Sal a encontrarte con él.'],
      en_viaje: ['Vas en camino', 'Que tengas buen viaje.']
    }[t.status];
    let h = `<div class="pad"><div class="row" style="justify-content:flex-start">${t.status === 'buscando' ? '<span class="spin" aria-hidden="true"></span>' : ''}<div><p class="big">${head[0]}</p><p class="mut">${head[1]}</p></div></div>`;
    if (d && p) {
      h += `<div class="card"><div class="drv"><span class="av" aria-hidden="true">${esc(initials(p.full_name))}</span>
        <div><b>${esc(p.full_name)}</b> · ★ ${Number(d.rating).toFixed(1).replace('.', ',')}<p class="mut">${esc(d.vehicle_desc)} · Placa <b>${esc(d.plate)}</b></p></div></div>
        ${p.phone ? `<div class="row wrap2"><a class="btn3" href="tel:${esc(p.phone)}">Llamar ${esc(p.phone)}</a><a class="btn3" href="https://wa.me/${phoneDigits(p.phone)}" target="_blank" rel="noopener">WhatsApp</a></div>` : ''}</div>`;
    }
    h += `<div class="sum"><div><span>Pagas con ${PAY[t.payment_method]}</span><b>${fx(t.total)}</b></div><div class="mut"><span>En bolívares</span><span>${bsf(t.total, t.bs_rate)}</span></div>${+t.discount ? `<div class="ok"><span>Ahorraste con cupón</span><span>${fx(t.discount)}</span></div>` : ''}</div>`;
    h += `<div class="row">${t.status !== 'buscando' ? '<button type="button" class="btn3" data-a="share">Compartir viaje</button>' : ''}
      ${t.status === 'en_viaje' ? '<button type="button" class="btn3 danger" data-a="sos">Emergencia</button>' : '<button type="button" class="btn3 danger" data-a="cancel">Cancelar viaje</button>'}</div>`;
    if (S.sos) h += '<p class="bad">Emergencias en Venezuela: llama al 911. Comparte tu viaje con un familiar.</p><a class="btn danger" style="background:var(--bad)" href="tel:911">Llamar al 911</a>';
    return h + '</div>';
  }
  const km = S.origin && S.dest ? distKm(S.origin, S.dest) : 0;
  const q = S.quote;
  let h = `<div class="pad"><div><h2>¿A dónde vamos?</h2>
    <p class="mut">${S.origin ? 'Te recogemos en el punto verde.' : (S.locErr ? esc(S.locErr) : 'Buscando tu ubicación…')} ${S.dest ? 'Destino: punto amarillo · ' + kmf(km) : ''}</p></div>
    <div class="row wrap2"><button type="button" class="btn3" data-a="gps">Usar mi GPS</button>
    <button type="button" class="chip" data-a="pick" data-v="origin" aria-pressed="${S.pick === 'origin'}">Cambiar dónde me recogen</button>
    <button type="button" class="chip" data-a="pick" data-v="dest" aria-pressed="${S.pick === 'dest'}">Cambiar destino</button></div>
    <label>Referencia para el conductor<input data-f="oref" value="${esc(S.oref)}" maxlength="120" placeholder="Ej. casa azul frente a la plaza"></label>
    <label>¿A dónde vas? (opcional)<input data-f="dref" value="${esc(S.dref)}" maxlength="120" placeholder="Ej. Hospital, mercado municipal"></label>
    <div class="veh">${['moto', 'carro'].map(v => { const p = km ? estPrice(v, km) : null; const f = S.fares.find(x => x.vehicle_type === v);
      return `<button type="button" data-a="veh" data-v="${v}" aria-pressed="${S.veh === v}">${ICON[v]}<b>${VEH[v]}</b><small>${p != null ? '≈ ' + fx(p) + ' · ' + bsf(p, rate()) : f ? 'Desde ' + fx(f.minimum) : ''}</small></button>`; }).join('')}</div>
    <div style="display:flex;flex-direction:column;gap:6px"><label for="cup">Cupón</label>
    <div class="row"><input id="cup" data-f="codeInput" value="${esc(S.codeInput)}" placeholder="Ej. BIENVENIDO" autocomplete="off" autocapitalize="characters" maxlength="20"><button type="button" class="btn2" data-a="cup" style="flex:none">Aplicar</button></div></div>
    ${S.code && q && q.coupon_code ? `<div class="cup"><span>Cupón ${esc(q.coupon_code)} aplicado: −${fx(q.discount)}</span><button type="button" class="btn3" data-a="nocup" style="min-height:38px">Quitar</button></div>` : ''}
    ${S.cupMsg ? `<p class="bad" role="status">${esc(S.cupMsg)}</p>` : ''}
    <div><p style="font-size:14px;font-weight:600;margin-bottom:8px">Forma de pago</p><div class="chips">${Object.entries(PAY).map(([k, n]) => `<button type="button" class="chip" data-a="pay" data-v="${k}" aria-pressed="${S.pay === k}">${n}</button>`).join('')}</div></div>`;
  if (q) h += `<div class="sum"><div><span>Precio (${kmf(q.distance_km)})</span><span>${fx(q.price)}</span></div>${+q.discount ? `<div class="ok"><span>Cupón</span><span>−${fx(q.discount)}</span></div>` : ''}<div class="tot"><span>Total</span><span>${fx(q.total)}</span></div>${rate() ? `<div class="mut"><span>En bolívares</span><span>${bsf(q.total, q.bs_rate)}</span></div>` : ''}</div>`;
  else if (S.origin && S.dest) h += '<p class="mut">Calculando precio…</p>';
  h += `<button type="button" class="btn" data-a="pedir" ${S.origin && S.dest && q && !S.busy ? '' : 'disabled'}>${S.busy ? 'Pidiendo…' : 'Pedir ' + VEH[S.veh].toLowerCase()}</button>`;
  if (S.history.length) h += `<h3 style="margin-top:8px">Tus últimos viajes</h3><div class="list">${S.history.map(tripLine).join('')}</div>`;
  h += accountHTML();
  return h + '</div>';
}
function accountHTML() {
  const p = S.profile || {};
  return `<details class="card" style="margin-top:8px"><summary style="cursor:pointer;font-weight:700;min-height:28px">Mi cuenta</summary>
    <form id="fprof" class="list" style="margin-top:8px">
      <label>Nombre<input name="full_name" value="${esc(p.full_name)}" maxlength="80" required></label>
      <label>Teléfono<input name="phone" type="tel" value="${esc(p.phone)}" maxlength="20" placeholder="0414-1234567"></label>
      <button class="btn2">Guardar</button>
    </form>
    <p class="mut small">${esc(S.session.user.email)}</p>
    <button type="button" class="btn3" data-a="logout">Cerrar sesión</button></details>`;
}

/* ================= Conductor ================= */
async function loadDriverView() {
  const id = uid();
  const { data: d } = await sb.from('drivers').select('*').eq('id', id).maybeSingle();
  S.driver = d || null;
  if (S.driver && S.driver.status === 'aprobado') {
    const { data: t } = await sb.from('trips').select('*').eq('driver_id', id).in('status', ['aceptado', 'llego', 'en_viaje']).maybeSingle();
    S.dTrip = t || null;
    if (S.dTrip) { await loadPass(); watchDTrip(); }
    await loadEarn();
    if (S.driver.online) { startGps(); await loadOpen(); subOpen(); }
  }
  if (S.view === 'd') render();
}
async function loadEarn() {
  const { data } = await sb.from('trips').select('total, commission').eq('driver_id', uid()).eq('status', 'completado').gte('completed_at', todayStart());
  const r = data || [];
  S.earn = { n: r.length, total: r.reduce((s, t) => s + +t.total, 0), com: r.reduce((s, t) => s + +t.commission, 0) };
}
async function loadOpen() {
  const { data, error } = await sb.from('trips').select('*').eq('status', 'buscando').order('created_at', { ascending: true }).limit(20);
  if (!error) S.open = data || [];
}
let openT = 0;
function subOpen() {
  if (ch.open) return;
  const refresh = () => { clearTimeout(openT); openT = setTimeout(async () => { const n = S.open.length; await loadOpen(); if (S.open.length > n) buzz(); if (S.view === 'd' && !S.dTrip) render(); }, 400); };
  ch.open = sb.channel('open-trips').on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, refresh).subscribe();
  timers.open = setInterval(refresh, 20000);
}
async function loadPass() {
  const { data } = await sb.from('profiles').select('full_name, phone').eq('id', S.dTrip.passenger_id).maybeSingle();
  S.dPass = data;
}
function watchDTrip() {
  unsub('dtrip');
  const id = S.dTrip.id;
  const apply = t => {
    if (!S.dTrip || S.dTrip.id !== t.id) return;
    if (t.status === 'cancelado') { toast('El pasajero canceló el viaje.'); buzz(); S.dTrip = null; unsub('dtrip'); }
    else S.dTrip = { ...S.dTrip, ...t };
    if (S.view === 'd') render();
  };
  ch.dtrip = sb.channel('dtrip-' + id).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: 'id=eq.' + id }, pl => apply(pl.new)).subscribe();
  timers.dtrip = setInterval(async () => { const { data } = await sb.from('trips').select('*').eq('id', id).maybeSingle(); if (data) apply(data); }, 15000);
}
let lastSent = 0;
function startGps() {
  if (S.watchId != null || !navigator.geolocation) return;
  S.watchId = navigator.geolocation.watchPosition(p => {
    S.me = [p.coords.latitude, p.coords.longitude];
    if (Date.now() - lastSent > 8000) {
      lastSent = Date.now();
      sb.from('drivers').update({ lat: S.me[0], lng: S.me[1], location_at: new Date().toISOString() }).eq('id', uid())
        .then(({ error }) => { if (error) console.warn(error); });
    }
    if (S.view === 'd' && map) drawD();
  }, e => toast(e.code === 1 ? 'Activa el permiso de ubicación: los pasajeros necesitan verte en el mapa.' : 'No pudimos leer tu GPS.'),
  { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
function stopGps() { if (S.watchId != null) navigator.geolocation.clearWatch(S.watchId); S.watchId = null; }
async function toggleOnline() {
  const on = !S.driver.online;
  const { error } = await sb.from('drivers').update({ online: on }).eq('id', uid());
  if (error) { toast(errMsg(error)); return; }
  S.driver.online = on;
  if (on) { startGps(); await loadOpen(); subOpen(); toast('Estás conectado. Mantén la app abierta para recibir viajes.'); }
  else { stopGps(); unsub('open'); S.open = []; }
  render();
}
function drawD() {
  if (!map) return;
  const keep = ['me'];
  setMarker('me', S.me, 'c', 'Tú');
  if (S.dTrip) {
    const t = S.dTrip;
    keep.push('o', 'd');
    setMarker('o', [t.origin_lat, t.origin_lng], 'o', 'Pasajero'); setMarker('d', [t.dest_lat, t.dest_lng], 'd', 'Destino');
    clearMarkers(keep);
    fitOnce('dt' + t.id + t.status, t.status === 'en_viaje' ? [S.me, [t.dest_lat, t.dest_lng]] : [S.me, [t.origin_lat, t.origin_lng]]);
  } else {
    for (const t of S.open) { keep.push('t' + t.id); setMarker('t' + t.id, [t.origin_lat, t.origin_lng], 't', 'Pasajero esperando'); }
    clearMarkers(keep);
    fitOnce('open' + !!S.me, [S.me]);
  }
}
const navUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
function dHTML() {
  const d = S.driver;
  if (!d) return `<div class="pad"><div><h2>Maneja con MachiGo</h2><p class="mut">Regístrate como conductor. Revisamos tus datos y te avisamos cuando estés aprobado.</p></div>
    <form id="fdrv" class="card">
      <label>Tipo de vehículo<select name="vehicle_type"><option value="moto">Moto</option><option value="carro">Carro</option></select></label>
      <label>Marca, modelo y color<input name="vehicle_desc" required minlength="2" maxlength="80" placeholder="Ej. Bera SBR negra"></label>
      <label>Placa<input name="plate" required minlength="4" maxlength="12" placeholder="Ej. AE1M23B" autocapitalize="characters"></label>
      ${S.profile && S.profile.phone ? '' : '<label>Tu teléfono<input name="phone" type="tel" required maxlength="20" placeholder="0414-1234567"></label>'}
      <button class="btn">Enviar registro</button>
    </form></div>`;
  if (d.status !== 'aprobado') return `<div class="pad"><div class="card"><h2>${d.status === 'pendiente' ? 'Tu registro está en revisión' : 'Tu cuenta de conductor está suspendida'}</h2>
    <p class="mut">${d.status === 'pendiente' ? 'Te avisaremos cuando estés aprobado. Mientras tanto puedes usar MachiGo como pasajero.' : 'Comunícate con MachiGo para más información.'}</p>
    <p>${VEH[d.vehicle_type]} · ${esc(d.vehicle_desc)} · Placa ${esc(d.plate)}</p>
    <button type="button" class="btn3" data-a="dreload">Revisar de nuevo</button></div></div>`;
  let h = `<div class="pad"><div class="card"><div class="row between"><div style="flex:1"><h2>${d.online ? 'Conectado' : 'Desconectado'}</h2>
    <p class="mut">${d.online ? 'Te llegan los viajes cerca. Deja la app abierta.' : 'Conéctate para recibir viajes.'}</p></div>
    <button type="button" class="switch" role="switch" aria-checked="${!!d.online}" aria-label="Conectado" data-a="online"></button></div></div>
    <div class="stats"><div><b>${fx(S.earn.total - S.earn.com)}</b><span>Ganado hoy</span></div><div><b>${S.earn.n}</b><span>Viajes hoy</span></div><div><b>★ ${Number(d.rating).toFixed(1).replace('.', ',')}</b><span>Calificación</span></div></div>`;
  if (S.dTrip) {
    const t = S.dTrip, p = S.dPass || {};
    const next = { aceptado: ['llego', 'Ya llegué'], llego: ['en_viaje', 'Iniciar viaje'], en_viaje: ['completado', 'Finalizar viaje'] }[t.status];
    const goTo = t.status === 'en_viaje' ? [t.dest_lat, t.dest_lng] : [t.origin_lat, t.origin_lng];
    h += `<div class="card"><div class="row between"><h3 style="flex:1">${t.status === 'en_viaje' ? 'Llevando a ' : t.status === 'llego' ? 'Esperando a ' : 'Ve a buscar a '}${esc(p.full_name || 'pasajero')}</h3><span class="badge">${VEH[t.vehicle_type]}</span></div>
      ${t.origin_label ? `<p><b>Referencia:</b> ${esc(t.origin_label)}</p>` : ''}${t.dest_label ? `<p><b>Destino:</b> ${esc(t.dest_label)}</p>` : ''}
      <div class="sum"><div><span>Cobrar con ${PAY[t.payment_method]}</span><b>${fx(t.total)}</b></div><div class="mut"><span>En bolívares</span><span>${bsf(t.total, t.bs_rate)}</span></div><div class="mut"><span>Comisión MachiGo</span><span>${fx(t.commission)}</span></div></div>
      <div class="row wrap2"><a class="btn3" href="${navUrl(goTo[0], goTo[1])}" target="_blank" rel="noopener">Abrir en Google Maps</a>
      ${p.phone ? `<a class="btn3" href="tel:${esc(p.phone)}">Llamar ${esc(p.phone)}</a><a class="btn3" href="https://wa.me/${phoneDigits(p.phone)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>
      <button type="button" class="btn" data-a="advance" data-v="${next[0]}">${next[1]}</button>
      ${t.status !== 'en_viaje' ? '<button type="button" class="btn3 danger" data-a="dcancel">No puedo ir (liberar viaje)</button>' : ''}</div>`;
  } else if (d.online) {
    h += `<h3>Pasajeros esperando (${S.open.length})</h3>`;
    h += S.open.length ? `<div class="list">${S.open.map(t => {
      const far = S.me ? kmf(distKm(S.me, [t.origin_lat, t.origin_lng])) + ' de ti' : '';
      return `<div class="it"><div class="row between"><b>${kmf(t.distance_km)} de viaje${far ? ' · ' + far : ''}</b><b>${fx(t.total)}</b></div>
        <p class="mut small">${esc(timeAgo(t.created_at))} · ${PAY[t.payment_method]}${t.origin_label ? ' · ' + esc(t.origin_label) : ''}</p>
        <p class="ok">Ganas ${fx(t.total - t.commission)}</p>
        <button type="button" class="btn" data-a="accept" data-v="${t.id}" ${S.busy ? 'disabled' : ''}>Aceptar viaje</button></div>`; }).join('')}</div>`
      : '<div class="card row" style="justify-content:flex-start"><span class="spin" aria-hidden="true"></span><p>Esperando solicitudes…</p></div>';
  }
  return h + '</div>';
}

/* ================= Admin ================= */
async function loadAdmin() {
  const tab = S.aTab;
  if (tab === 'drivers') {
    const { data, error } = await sb.from('drivers').select('*, profiles(full_name, phone)').order('created_at', { ascending: false });
    if (error) toast(errMsg(error)); S.aDrivers = data || [];
  } else if (tab === 'coupons') {
    const { data, error } = await sb.from('coupons').select('*').order('created_at', { ascending: false });
    if (error) toast(errMsg(error)); S.aCoupons = data || [];
  } else if (tab === 'fares') {
    const [f, s] = await Promise.all([sb.from('fares').select('*'), sb.from('app_settings').select('*').eq('id', 1).maybeSingle()]);
    S.fares = f.data || S.fares; S.settings = s.data || S.settings;
  } else {
    const [t, st] = await Promise.all([
      sb.from('trips').select('*, passenger:profiles!trips_passenger_id_fkey(full_name), driver:drivers!trips_driver_id_fkey(plate, profiles(full_name))').order('created_at', { ascending: false }).limit(40),
      sb.from('trips').select('total, commission').eq('status', 'completado').gte('completed_at', todayStart())
    ]);
    if (t.error) toast(errMsg(t.error));
    S.aTrips = t.data || [];
    const r = st.data || [];
    S.aStats = { n: r.length, total: r.reduce((s, x) => s + +x.total, 0), com: r.reduce((s, x) => s + +x.commission, 0) };
  }
  if (S.view === 'a') render();
}
function aHTML() {
  const tabs = [['drivers', 'Conductores'], ['coupons', 'Cupones'], ['fares', 'Tarifas'], ['trips', 'Viajes']];
  let h = `<div class="pad"><div class="tabs2">${tabs.map(([k, n]) => `<button type="button" class="chip" data-a="atab" data-v="${k}" aria-pressed="${S.aTab === k}">${n}</button>`).join('')}</div>`;
  if (S.aTab === 'drivers') {
    const pend = S.aDrivers.filter(d => d.status === 'pendiente').length;
    h += `<h2>Conductores</h2><p class="mut">${S.aDrivers.length} registrados · ${pend} por aprobar</p><div class="list">${S.aDrivers.map(d => {
      const p = d.profiles || {};
      return `<div class="it"><div class="row between"><b>${esc(p.full_name || 'Sin nombre')}</b><span class="badge ${d.status === 'pendiente' ? 'w' : d.status === 'suspendido' ? 'x' : ''}">${d.status}</span></div>
        <p class="mut small">${VEH[d.vehicle_type]} · ${esc(d.vehicle_desc)} · Placa ${esc(d.plate)}${p.phone ? ' · ' + esc(p.phone) : ''} · ${d.online ? 'conectado' : 'desconectado'} · ★ ${Number(d.rating).toFixed(1)}</p>
        <div class="row wrap2">${d.status !== 'aprobado' ? `<button type="button" class="btn2" data-a="dstat" data-v="${d.id}|aprobado">Aprobar</button>` : ''}
        ${d.status !== 'suspendido' ? `<button type="button" class="btn3 danger" data-a="dstat" data-v="${d.id}|suspendido">Suspender</button>` : ''}</div></div>`; }).join('') || '<p class="mut">Todavía no hay conductores registrados.</p>'}</div>`;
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
        <div class="row wrap2"><button type="button" class="btn3" data-a="ctog" data-v="${c.id}">${c.active ? 'Pausar' : 'Activar'}</button>
        <button type="button" class="btn3 danger" data-a="cdel" data-v="${c.id}">${S.confirm === 'c' + c.id ? '¿Seguro? Borrar' : 'Borrar'}</button></div></div>`).join('') || '<p class="mut">No hay cupones todavía.</p>'}</div>`;
  } else if (S.aTab === 'fares') {
    const s = S.settings || {};
    h += `<form id="ffare" class="card"><h2>Tarifas</h2>${S.fares.map(f => `<p style="font-weight:700">${VEH[f.vehicle_type]}</p>
      <div class="grid3"><label>Base $<input name="${f.vehicle_type}_base" type="number" step="0.05" min="0" value="${f.base}"></label>
      <label>Por km $<input name="${f.vehicle_type}_per_km" type="number" step="0.05" min="0" value="${f.per_km}"></label>
      <label>Mínimo $<input name="${f.vehicle_type}_minimum" type="number" step="0.05" min="0" value="${f.minimum}"></label></div>`).join('')}
      <div class="grid2"><label>Tasa BCV (Bs por $)<input name="bs_rate" type="number" step="0.0001" min="0" value="${s.bs_rate ?? 0}"></label>
      <label>Comisión MachiGo %<input name="commission_pct" type="number" step="0.5" min="0" max="100" value="${s.commission_pct ?? 15}"></label></div>
      <p class="mut small">Actualiza la tasa cada día. Los viajes ya pedidos guardan la tasa del momento.</p>
      <button class="btn">Guardar</button></form>`;
  } else {
    const st = S.aStats || { n: 0, total: 0, com: 0 };
    h += `<h2>Viajes</h2><div class="stats"><div><b>${st.n}</b><span>Completados hoy</span></div><div><b>${fx(st.total)}</b><span>Cobrado hoy</span></div><div><b>${fx(st.com)}</b><span>Comisión hoy</span></div></div>
      <button type="button" class="btn3" data-a="areload">Actualizar</button>
      <div class="list">${S.aTrips.map(t => `<div class="it"><div class="row between"><b>#${t.id} · ${VEH[t.vehicle_type]} · ${fx(t.total)}</b><span class="badge ${t.status === 'cancelado' ? 'x' : ACTIVE.includes(t.status) ? 'w' : ''}">${ST[t.status]}</span></div>
        <p class="mut small">${esc(timeAgo(t.created_at))} · ${esc(t.passenger && t.passenger.full_name || 'Pasajero')}${t.driver ? ' → ' + esc(t.driver.profiles && t.driver.profiles.full_name || '') + ' (' + esc(t.driver.plate) + ')' : ''} · ${kmf(t.distance_km)} · ${PAY[t.payment_method]}${t.coupon_id ? ' · con cupón' : ''}</p>
        ${ACTIVE.includes(t.status) ? `<button type="button" class="btn3 danger" data-a="acancel" data-v="${t.id}">${S.confirm === 't' + t.id ? '¿Seguro? Cancelar' : 'Cancelar viaje'}</button>` : ''}</div>`).join('') || '<p class="mut">Todavía no hay viajes.</p>'}</div>`;
  }
  return h + '</div>';
}

/* ================= Registro / entrada ================= */
function authHTML() {
  const logo = '<img src="icons/icon.svg" width="88" height="88" alt="">';
  if (S.recovery) return `<div class="hero">${logo}<h2>Nueva contraseña</h2></div><form id="frec" class="pad">
    <label>Nueva contraseña<input name="password" type="password" minlength="6" required autocomplete="new-password"></label>
    <button class="btn">Guardar contraseña</button></form>`;
  const m = S.authMode;
  let h = `<div class="hero">${logo}<h2>Muévete por Machiques</h2><p class="mut">Pide moto o carro en minutos.</p></div><div class="pad">`;
  if (m !== 'forgot') h += `<div class="chips"><button type="button" class="chip" data-a="amode" data-v="login" aria-pressed="${m === 'login'}">Entrar</button><button type="button" class="chip" data-a="amode" data-v="signup" aria-pressed="${m === 'signup'}">Crear cuenta</button></div>`;
  if (m === 'signup') h += `<form id="fsignup" class="list">
    <label>Nombre y apellido<input name="full_name" required maxlength="80" autocomplete="name"></label>
    <label>Teléfono<input name="phone" type="tel" required maxlength="20" placeholder="0414-1234567" autocomplete="tel"></label>
    <label>Correo<input name="email" type="email" required autocomplete="email"></label>
    <label>Contraseña<input name="password" type="password" minlength="6" required autocomplete="new-password"></label>
    <button class="btn" ${S.busy ? 'disabled' : ''}>Crear cuenta</button></form>`;
  else if (m === 'forgot') h += `<form id="fforgot" class="list"><h3>Recuperar contraseña</h3>
    <label>Correo<input name="email" type="email" required autocomplete="email"></label>
    <button class="btn" ${S.busy ? 'disabled' : ''}>Enviarme un enlace</button>
    <button type="button" class="btn3" data-a="amode" data-v="login">Volver</button></form>`;
  else h += `<form id="flogin" class="list">
    <label>Correo<input name="email" type="email" required autocomplete="email"></label>
    <label>Contraseña<input name="password" type="password" required autocomplete="current-password"></label>
    <button class="btn" ${S.busy ? 'disabled' : ''}>Entrar</button>
    <button type="button" class="btn3" data-a="amode" data-v="forgot">Olvidé mi contraseña</button></form>`;
  return h + '</div>';
}

/* ================= Pintar ================= */
function render() {
  const logged = !!S.session && !S.recovery;
  tabsEl.hidden = !logged;
  if (logged) {
    const t = [['p', 'Pasajero'], ['d', 'Conductor']];
    if (S.profile && S.profile.role === 'admin') t.push(['a', 'Admin']);
    tabsEl.innerHTML = t.map(([k, n]) => `<button type="button" data-v="${k}" aria-pressed="${S.view === k}">${n}</button>`).join('');
  }
  if (!logged) { showMap(false); setHint(''); panel.innerHTML = authHTML(); return; }
  if (S.view === 'p') { showMap(true); panel.innerHTML = pHTML(); drawP(); setHint(pHint()); }
  else if (S.view === 'd') { const on = !!(S.driver && S.driver.status === 'aprobado'); showMap(on); setHint(''); panel.innerHTML = dHTML(); if (on) drawD(); }
  else { showMap(false); setHint(''); panel.innerHTML = aHTML(); }
}
function renderPanel() { if (S.view === 'p') { panel.innerHTML = pHTML(); setHint(pHint()); } else render(); }

/* ================= Eventos ================= */
tabsEl.addEventListener('click', e => {
  const b = e.target.closest('[data-v]'); if (!b || b.dataset.v === S.view) return;
  S.view = b.dataset.v; S.confirm = null; lastFit = ''; if (map) clearMarkers();
  window.scrollTo(0, 0); enterView();
});
panel.addEventListener('input', e => { const f = e.target.dataset.f; if (f) S[f] = e.target.value; });
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'amode') { S.authMode = v; render(); }
  else if (a === 'gps') useGps(true);
  else if (a === 'pick') { S.pick = v; renderPanel(); }
  else if (a === 'veh') { S.veh = v; renderPanel(); requote(); }
  else if (a === 'pay') { S.pay = v; renderPanel(); }
  else if (a === 'cup') {
    const c = S.codeInput.trim().toUpperCase();
    if (!c) { S.cupMsg = 'Escribe un código.'; renderPanel(); return; }
    if (!S.origin || !S.dest) { S.cupMsg = 'Primero elige origen y destino.'; renderPanel(); return; }
    S.code = c; S.cupMsg = ''; requote();
  }
  else if (a === 'nocup') { S.code = ''; S.codeInput = ''; S.cupMsg = ''; requote(); renderPanel(); }
  else if (a === 'pedir') pedir();
  else if (a === 'cancel') {
    const { error } = await sb.rpc('cancel_trip', { p_trip: S.trip.id });
    if (error) toast(errMsg(error)); else { unsub('trip'); unsub('tdrv'); S.trip = null; toast('Viaje cancelado.'); await loadPassenger(); }
  }
  else if (a === 'share') shareTrip();
  else if (a === 'sos') { S.sos = true; renderPanel(); }
  else if (a === 'star') { S.stars = +v; renderPanel(); }
  else if (a === 'rate') {
    const { error } = await sb.rpc('rate_trip', { p_trip: S.done.id, p_stars: S.stars });
    if (error) toast(errMsg(error)); else toast('¡Gracias por viajar con MachiGo!');
    S.done = null; S.dest = null; S.dref = ''; lastFit = ''; await loadPassenger();
  }
  else if (a === 'skiprate') { S.done = null; S.dest = null; S.dref = ''; lastFit = ''; await loadPassenger(); }
  else if (a === 'logout') { await sb.auth.signOut(); }
  // conductor
  else if (a === 'online') toggleOnline();
  else if (a === 'dreload') loadDriverView();
  else if (a === 'accept') {
    S.busy = true; render();
    const { data, error } = await sb.rpc('accept_trip', { p_trip: +v });
    S.busy = false;
    if (error) { toast(errMsg(error)); await loadOpen(); render(); return; }
    S.dTrip = data; lastFit = ''; await loadPass(); watchDTrip(); render();
  }
  else if (a === 'advance') {
    b.disabled = true;
    const { data, error } = await sb.rpc('advance_trip', { p_trip: S.dTrip.id, p_status: v });
    if (error) { toast(errMsg(error)); b.disabled = false; return; }
    if (data.status === 'completado') { toast(`Viaje terminado. Cobra ${fx(data.total)}.`); S.dTrip = null; unsub('dtrip'); await loadEarn(); await loadOpen(); }
    else S.dTrip = data;
    lastFit = ''; render();
  }
  else if (a === 'dcancel') {
    const { error } = await sb.rpc('cancel_trip', { p_trip: S.dTrip.id });
    if (error) toast(errMsg(error)); else { S.dTrip = null; unsub('dtrip'); toast('Liberaste el viaje: otro conductor lo puede tomar.'); await loadOpen(); render(); }
  }
  // admin
  else if (a === 'atab') { S.aTab = v; S.confirm = null; render(); loadAdmin(); }
  else if (a === 'areload') loadAdmin();
  else if (a === 'dstat') {
    const [id, st] = v.split('|');
    const { error } = await sb.rpc('admin_set_driver_status', { p_driver: id, p_status: st });
    if (error) toast(errMsg(error)); else { toast(st === 'aprobado' ? 'Conductor aprobado.' : 'Conductor suspendido.'); loadAdmin(); }
  }
  else if (a === 'ctog') {
    const c = S.aCoupons.find(x => x.id === +v);
    const { error } = await sb.from('coupons').update({ active: !c.active }).eq('id', c.id);
    if (error) toast(errMsg(error)); else loadAdmin();
  }
  else if (a === 'cdel') {
    if (S.confirm !== 'c' + v) { S.confirm = 'c' + v; render(); return; }
    S.confirm = null;
    const { error } = await sb.from('coupons').delete().eq('id', +v);
    if (error) toast(/foreign key/i.test(error.message) ? 'Ese cupón ya se usó en viajes: mejor páusalo.' : errMsg(error)); else toast('Cupón borrado.');
    loadAdmin();
  }
  else if (a === 'acancel') {
    if (S.confirm !== 't' + v) { S.confirm = 't' + v; render(); return; }
    S.confirm = null;
    const { error } = await sb.rpc('cancel_trip', { p_trip: +v });
    if (error) toast(errMsg(error)); else toast('Viaje cancelado.');
    loadAdmin();
  }
});
panel.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, F = new FormData(f), val = k => String(F.get(k) || '').trim();
  const btn = f.querySelector('button:not([type=button])');
  const lock = on => { S.busy = on; if (btn) btn.disabled = on; };
  if (f.id === 'flogin') {
    lock(true);
    const { error } = await sb.auth.signInWithPassword({ email: val('email'), password: F.get('password') });
    lock(false); if (error) toast(errMsg(error));
  } else if (f.id === 'fsignup') {
    if (String(F.get('password')).length < 6) { toast('La contraseña debe tener al menos 6 caracteres.'); return; }
    lock(true);
    const { data, error } = await sb.auth.signUp({
      email: val('email'), password: F.get('password'),
      options: { data: { full_name: val('full_name'), phone: val('phone') }, emailRedirectTo: location.origin + location.pathname }
    });
    lock(false);
    if (error) toast(errMsg(error));
    else if (!data.session) { S.authMode = 'login'; render(); toast('Te enviamos un correo: confírmalo y luego entra.'); }
  } else if (f.id === 'fforgot') {
    lock(true);
    const { error } = await sb.auth.resetPasswordForEmail(val('email'), { redirectTo: location.origin + location.pathname });
    lock(false);
    if (error) toast(errMsg(error)); else { toast('Te enviamos un enlace para cambiar la contraseña.'); S.authMode = 'login'; render(); }
  } else if (f.id === 'frec') {
    lock(true);
    const { error } = await sb.auth.updateUser({ password: F.get('password') });
    lock(false);
    if (error) toast(errMsg(error)); else { S.recovery = false; toast('Contraseña cambiada.'); loadAll(); }
  } else if (f.id === 'fprof') {
    const { error } = await sb.from('profiles').update({ full_name: val('full_name'), phone: val('phone') || null }).eq('id', uid());
    if (error) toast(errMsg(error)); else { S.profile = { ...S.profile, full_name: val('full_name'), phone: val('phone') || null }; toast('Datos guardados.'); }
  } else if (f.id === 'fdrv') {
    lock(true);
    if (F.get('phone')) {
      const r = await sb.from('profiles').update({ phone: val('phone') }).eq('id', uid());
      if (!r.error) S.profile.phone = val('phone');
    }
    const { data, error } = await sb.from('drivers').insert({
      id: uid(), vehicle_type: F.get('vehicle_type'), vehicle_desc: val('vehicle_desc'), plate: val('plate').toUpperCase()
    }).select().single();
    lock(false);
    if (error) toast(errMsg(error)); else { S.driver = data; toast('¡Registro enviado! Te avisamos cuando estés aprobado.'); render(); }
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
  } else if (f.id === 'ffare') {
    lock(true);
    const n = k => Math.max(0, parseFloat(F.get(k)) || 0);
    const results = await Promise.all([
      ...S.fares.map(x => sb.from('fares').update({ base: n(x.vehicle_type + '_base'), per_km: n(x.vehicle_type + '_per_km'), minimum: n(x.vehicle_type + '_minimum'), updated_at: new Date().toISOString() }).eq('vehicle_type', x.vehicle_type)),
      sb.from('app_settings').update({ bs_rate: n('bs_rate'), commission_pct: Math.min(100, n('commission_pct')), updated_at: new Date().toISOString() }).eq('id', 1)
    ]);
    lock(false);
    const bad = results.find(r => r.error);
    if (bad) toast(errMsg(bad.error)); else { toast('Tarifas guardadas.'); loadAdmin(); }
  }
});

/* ================= Inicio ================= */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
boot().catch(e => { console.error(e); panel.innerHTML = `<div class="pad"><p class="bad">${esc(errMsg(e))}</p><button type="button" class="btn" onclick="location.reload()">Reintentar</button></div>`; });
})();
