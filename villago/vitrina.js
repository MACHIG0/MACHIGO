// VillaGo · Vitrina: negocios de la Villa, catálogo, pedidos con delivery VillaGo, "Mi negocio" y admin.
// app.js llama a window.MGV(api) y usa lo que devuelve.
window.MGV = function (M) {
'use strict';
const { B, S, sb, $, panel, esc, fx, bsf, toast, toastErr, uid, locate, distKm, toJpeg, pmFields, readPM, pmBox, zelleFields, readZelle, zelleOf, zelleBox, phoneFmt, phoneDigits, timeAgo, PAY, VEH, sfx, buzz, unsub, ch, motoOk, NOMOTO } = M;
const rate = () => Number(S.settings && S.settings.bs_rate || 0);
const set = () => S.settings || {};
const CENTER = (window.VILLAGO_CONFIG && window.VILLAGO_CONFIG.center) || [10.3225, -72.316];
// Mapa a pantalla completa para marcar un punto (entrega o ubicación de la tienda)
function mapPick(start, title, hint) {
  return new Promise(res => {
    if (!window.L) { toast('El mapa no cargó. Revisa tu conexión.', 'err'); res(null); return; }
    const ov = document.createElement('div'); ov.className = 'mpick'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', title);
    ov.innerHTML = `<div class="mpick-h"><b>${esc(title)}</b><small>${esc(hint || 'Mueve el mapa hasta que el pin quede en el sitio exacto.')}</small></div>
      <div class="mpick-mw"><div class="mpick-map"></div><div class="mpick-pin" aria-hidden="true"><svg width="44" height="56" viewBox="0 0 24 30"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.4 12 30 12 30s12-9.6 12-18.3C24 5.2 18.6 0 12 0z" fill="#e11d48"/><circle cx="12" cy="11.5" r="4.6" fill="#fff"/></svg></div></div>
      <div class="mpick-f"><div class="row"><button type="button" class="btn3" data-m="me">📍 Mi ubicación</button><button type="button" class="btn3" data-m="sat">🛰️ Satélite</button></div>
      <div class="row"><button type="button" class="btn3 out" data-m="x">Cancelar</button><button type="button" class="btn" data-m="ok">✓ Es aquí</button></div></div>`;
    document.body.appendChild(ov);
    const m = L.map(ov.querySelector('.mpick-map'), { zoomControl: true, attributionControl: true, maxZoom: 20 }).setView(start || S.origin || CENTER, start ? 18 : S.origin ? 17 : 15);
    const T = {
      calles: M.streetLayer ? M.streetLayer() : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 20, attribution: '&copy; OpenStreetMap' }),
      sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 20, attribution: '&copy; Esri, Maxar' })
    };
    let lay = 'calles'; T.calles.addTo(m); setTimeout(() => m.invalidateSize(), 60);
    const done = v => { m.remove(); ov.remove(); document.removeEventListener('keydown', esc_); res(v); };
    const esc_ = e => { if (e.key === 'Escape') done(null); }; document.addEventListener('keydown', esc_);
    ov.addEventListener('click', async e => {
      const k = e.target.closest('[data-m]'); if (!k) return; const w = k.dataset.m;
      if (w === 'x') done(null);
      else if (w === 'ok') { const c = m.getCenter(); done([+c.lat.toFixed(6), +c.lng.toFixed(6)]); }
      else if (w === 'sat') { m.removeLayer(T[lay]); lay = lay === 'sat' ? 'calles' : 'sat'; T[lay].addTo(m); k.textContent = lay === 'sat' ? '🗺️ Calles' : '🛰️ Satélite'; }
      else if (w === 'me') { const t = k.textContent; k.textContent = 'Ubicando…'; try { const ll = await locate(); m.setView(ll, 18); } catch (err) { toast(err.message, 'err'); } k.textContent = t; }
    });
  });
}
// Coordenadas a partir de un enlace de Google Maps (o "10.06, -72.55")
async function llFromLink(txt) {
  const t = String(txt || '').trim();
  const m = /(-?\d{1,2}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/.exec(t);
  if (m && !/^https?:/i.test(t)) return [+m[1], +m[2]];
  if (!/^https?:\/\//i.test(t)) throw new Error('Pega el enlace que te da Google Maps al tocar “Compartir”.');
  const { data, error } = await sb.functions.invoke('maps-link', { body: { url: t } });
  if (error || !data || data.lat == null) {
    let msg = 'No encontramos la ubicación en ese enlace. Márcala en el mapa.';
    try { const j = error && error.context && await error.context.json(); if (j && j.error) msg = j.error; } catch (e) { /* */ }
    throw new Error(msg);
  }
  return [+data.lat, +data.lng];
}
const pushAsk = (txt) => S.pushOn ? '' : `<div class="card soft vpush"><p class="small">🔔 ${txt}</p><button type="button" class="btn2" data-a="vpush">Activar notificaciones</button></div>`;
const CAT = {
  comida: ['🍔', 'Comida'], ropa: ['👕', 'Ropa'], calzado: ['👟', 'Calzado'], farmacia: ['💊', 'Farmacia'], supermercado: ['🛒', 'Mercado'],
  tecnologia: ['📱', 'Tecnología'], belleza: ['💅', 'Belleza'], hogar: ['🏠', 'Hogar'], motos: ['🏍️', 'Motos'], servicios: ['🛠️', 'Servicios'],
  otros: ['🛍️', 'Otros'], centro_comercial: ['🏬', 'Centro comercial']
};
const OST = { nuevo: ['Nuevo', 'w'], aceptado: ['Preparando', ''], listo: ['Listo', ''], en_camino: ['En camino', ''], entregado: ['Entregado', ''], cancelado: ['Cancelado', 'x'], rechazado: ['Rechazado', 'x'] };
const OPEN = ['nuevo', 'aceptado', 'listo', 'en_camino'];
const DAYS = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];
const MEDIA = 'business-media';
const today = () => new Date().toLocaleDateString('en-CA');
const isFull = b => !!b && b.status === 'activo' && (b.free_left > 0 || (b.plan === 'completo' && !!b.paid_until && b.paid_until >= today()));
// Las primeras ventas entregadas son gratis (sin fecha); después empieza la mensualidad
const freeT = () => Number(S.settings && S.settings.biz_free_sales) || 3, isFree = b => !!b && b.free_left > 0;
const freeBar = b => { const t = Math.max(freeT(), b.free_left), n = t - b.free_left; return `<div class="vfs" role="img" aria-label="Llevas ${n} de ${t} ventas gratis">${t <= 8 ? Array.from({ length: t }, (_, i) => `<i class="${i < n ? 'ok' : i === n ? 'on' : ''}" style="--i:${i}">${i < n ? '✓' : i + 1}</i>`).join('<u></u>') : `<b>${n} de ${t}</b>`}</div>`; };
// Las tiendas sin productos no salen en la Vitrina hasta que carguen el primero
const shown = b => !b.is_mall && b.items_n !== 0;
const daysLeft = d => Math.max(0, Math.round((new Date(d + 'T23:59:59') - Date.now()) / 864e5));
const dfmt = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('es-VE', { day: 'numeric', month: 'short' }) : '';
const featured = b => !!b.featured_until && b.featured_until >= today();
const normPhone = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('58') && d.length === 12) d = '0' + d.slice(2); return d; };
const igClean = v => String(v || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '');
const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const pathOf = url => { const m = String(url || '').match(/\/business-media\/([^?]+)/); return m ? decodeURIComponent(m[1]) : null; };
const pmOf = b => b && b.pm_bank && b.pm_phone && b.pm_id ? { bank: b.pm_bank, phone: b.pm_phone, id: b.pm_id } : null;
const PVK = window.MGPC.key, tn = window.MGPC.tn;
const noCover = b => !b.cover_url || window.MGPC.weak.has(PVK(b.cover_url));
const logoIn = b => b.logo_url ? `<img src="${esc(tn(b.logo_url))}" alt="" loading="lazy" decoding="async">` : window.MGPC.logo(b);
const stars = b => b.rating_count ? `★ ${Number(b.rating).toFixed(1).replace('.', ',')} <span class="mut small">(${b.rating_count})</span>` : '';
const waLink = (phone, text) => `https://wa.me/${phoneDigits(phone)}${text ? '?text=' + encodeURIComponent(text) : ''}`;

// ¿Abierto ahora? true / false / null (sin horario)
function isOpen(b, at) {
  if (b.closed_now) return false;
  const h = b.hours || {};
  if (!Array.isArray(h.d) || !h.o || !h.c) return null;
  const n = at || new Date(), day = n.getDay(), t = n.toTimeString().slice(0, 5);
  if (h.c > h.o) return h.d.includes(day) && t >= h.o && t < h.c;
  return (h.d.includes(day) && t >= h.o) || (h.d.includes((day + 6) % 7) && t < h.c);
}
const t12 = t => { if (!t) return ''; let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'p. m.' : 'a. m.'; h = h % 12 || 12; return `${h}${m ? ':' + String(m).padStart(2, '0') : ''} ${ap}`; };
function hoursText(b) {
  const h = b.hours || {};
  if (!Array.isArray(h.d) || !h.d.length) return '';
  const d = [...h.d].sort((a, b2) => ((a + 6) % 7) - ((b2 + 6) % 7));
  const all = d.length === 7 ? 'Todos los días' : d.map(x => DAYS[x]).join(', ');
  return `${all} · ${t12(h.o)} a ${t12(h.c)}`;
}
// ¿Cuándo vuelve a abrir? «hoy a las 6 p. m.», «mañana a las 8 a. m.», «el lunes a las…»
function nextOpen(b) {
  const h = b.hours || {}; if (b.closed_now || !Array.isArray(h.d) || !h.o) return '';
  const n = new Date(), t = n.toTimeString().slice(0, 5);
  for (let i = 0; i < 8; i++) { const d = (n.getDay() + i) % 7; if (!h.d.includes(d) || (!i && t >= h.o)) continue;
    return (i === 0 ? 'hoy' : i === 1 ? 'mañana' : 'el ' + ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][d]) + ' a las ' + t12(h.o); }
  return '';
}
const opensTxt = b => { const x = nextOpen(b); return x ? 'Abre ' + x + (x.endsWith('.') ? '' : '.') : 'Pide cuando abra.'; };
function openBadge(b) {
  const o = isOpen(b);
  if (o === true) return '<span class="badge">Abierto</span>';
  if (o === false) return '<span class="badge x">Cerrado</span>';
  return '';
}

const MAXBIZ = 3;
/* ---------- Estado ---------- */
const CART_KEY = 'villago-carrito';
const st = {
  tab: 'shop', bTab: 'prod', coStep: 'cart', wantCart: false, cat: '', q: '', openNow: false, mall: null, biz: null, products: [], loading: false, checkout: false,
  list: [], loaded: false, orders: [], ordersLoaded: false,
  mine: null, mineLoaded: false, mTab: 'home', pq: '', bq: '', newP: [], newAt: 0, promoP: [], promoAt: 0, focusP: null, mOrders: [], mProducts: [], mPays: [], mStats: null, editP: null, confirm: null,
  regLL: null, infoLL: null, pickO: null, pickS: null, nearD: null, waitD: {}, months: 1, busy: false, rateFor: {},
  proof: {}, payRef: {}, payHolder: {},
  ful: 'delivery', veh: 'moto', dest: null, destLabel: '', phone: '', pay: 'efectivo_usd', dpay: 'efectivo_usd', notes: '', quote: null,
  aBiz: [], aPays: [], asAdmin: null, aFilter: 'todos', aOwner: null, aConfirm: null, aEdit: null
};
let cart = (() => { try { return JSON.parse(localStorage.getItem(CART_KEY)) || { biz: null, items: {} }; } catch (e) { return { biz: null, items: {} }; } })();
const saveCart = () => localStorage.setItem(CART_KEY, JSON.stringify(cart));
/* «Arma tu helado»: un producto con opciones. En el carrito van aparte (cart.mix) porque cada helado es distinto. */
const HB = { cone: 'Barquilla', cup: 'Vaso', tub: 'Tina' }, HS = { choc: 'chocolate', fres: 'fresa', areq: 'arequipe', parc: 'parchita' },
  HT = { lluv: 'Lluvia de colores', chis: 'Chispas de chocolate', mani: 'Maní', whip: 'Crema batida', cher: 'Cereza', cook: 'Galleta', waf: 'Barquillita', straw: 'Fresa entera' };
// Nombre y precio de un helado armado; null si algo ya no está disponible (el servidor lo vuelve a calcular)
function mixOf(o, s) {
  const pr = !o || !s || !o.b.includes(s.b) ? null : (o.p[s.b] || [])[s.n - 1]; if (pr == null) return null;
  const F = s.f.map(i => o.f.find(f => f.i === i && f.on)); if (F.length !== s.n || F.some(f => !f) || (s.s && o.s[s.s] == null) || s.t.some(k => o.t[k] == null)) return null;
  const x = [s.s ? 'Sirope de ' + HS[s.s] : '', ...s.t.map(k => HT[k] || (o.tn || {})[k])].filter(Boolean);
  return { t: `${(o.bn || {})[s.b] || HB[s.b]} de ${s.n} ${s.b === 'tub' ? 'sabor' + (s.n > 1 ? 'es' : '') : 'bola' + (s.n > 1 ? 's' : '')}`, f: F.map(f => [f.n, f.h]), x, who: s.who || '', price: Math.round((+pr + (s.s ? +o.s[s.s] : 0) + s.t.reduce((a, k) => a + +o.t[k], 0)) * 100) / 100 };
}
const mixLines = () => (cart.mix || []).map(m => { const p = st.products.find(x => x.id === m.id && x.available), d = p && mixOf(p.opts, m.sel);
  return d && { p: { id: m.k, name: d.t, price: d.price, mix: d }, q: m.q, sel: m.sel, pid: p.id }; }).filter(Boolean);
// La barquilla no aguanta el viaje: en delivery hay que pasarla a vaso o retirarla
const coneLines = () => st.ful === 'delivery' ? cartLines().filter(l => (l.sel && l.sel.b === 'cone') || l.p.pick) : [];
const coneTo = l => l.sel && ['cup', 'tub'].map(b => { const p = st.products.find(x => x.id === l.pid), sel = { ...l.sel, b }, d = p && mixOf(p.opts, sel); return d && { sel, d }; }).find(Boolean);
function coneHTML() {
  const L = coneLines(); if (!L.length) return '';
  const T = L.map(coneTo), ok = T.every(Boolean), dif = ok ? L.reduce((s, l, i) => s + (T[i].d.price - l.p.price) * l.q, 0) : 0, nm = ok ? T[0].d.t.split(' de ')[0].toLowerCase() : '';
  return `<div class="hel-w" role="alert"><b>🍦 La barquilla no se puede enviar por delivery</b><p>Se derrite y se rompe en el camino. ${ok ? `Cámbiala a ${esc(nm)} con los mismos sabores${Math.abs(dif) > .004 ? ` (${dif > 0 ? '+' : '−'}${fx(Math.abs(dif))})` : ''}${st.biz.pickup ? ' o retírala en la tienda' : ''}.` : st.biz.pickup ? 'Retírala en la tienda o quítala del pedido.' : 'Quítala del pedido para continuar.'}</p>
    ${ok ? `<button type="button" class="btn" data-a="vcone" data-v="cup">Cambiar a ${esc(nm)}</button>` : ''}${st.biz.pickup ? '<button type="button" class="btn2" data-a="vcone" data-v="retiro">Lo retiro en la tienda</button>' : ''}${ok ? '' : '<button type="button" class="btn3" data-a="vcone" data-v="quitar">Quitar la barquilla</button>'}</div>`;
}
const mixInfo = d => `<span class="hel-f">${d.f.map(f => `<i style="background:${esc(f[1])}"></i>${esc(f[0])}`).join('<br>')}</span>${d.x.length ? `<small>+ ${esc(d.x.join(', '))}</small>` : ''}${d.who ? `<small>Para <b>${esc(d.who)}</b></small>` : ''}`;
const cartLines = () => st.biz && cart.biz === st.biz.id ? [...st.products.filter(p => cart.items[p.id] > 0 && p.available && !p.opts).map(p => ({ p, q: cart.items[p.id] })), ...mixLines()] : [];
const cartTotal = () => cartLines().reduce((s, l) => s + l.q * Number(l.p.price), 0);
const cartCount = () => cartLines().reduce((s, l) => s + l.q, 0);

function rr() {
  if (S.view !== 'v') return;
  const y = window.scrollY;
  // Conserva lo que el usuario escribió en los formularios (salvo justo después de guardar)
  const keep = rr.fresh ? [] : [...panel.querySelectorAll('form[id^=v]')].map(f => [f.id, [...f.elements].filter(x => x.name && x.type !== 'file').map(x => [x.name, x.type === 'checkbox' ? x.checked : x.value])]);
  rr.fresh = false;
  panel.innerHTML = html(); M.animate(); if (M.nav) M.nav();
  for (const [id, vals] of keep) {
    const f = document.getElementById(id); if (!f) continue;
    for (const [n, v] of vals) { const el = f.elements.namedItem(n); if (!el || !el.tagName) continue; if (el.type === 'checkbox') el.checked = v; else el.value = v; }
  }
  if (!rr.top) window.scrollTo(0, y);
  rr.top = false;
}
const goTop = () => { rr.top = true; window.scrollTo(0, 0); };

/* ---------- QR por negocio ---------- */
const APP_URL = 'https://machig0.github.io/MACHIGO/villago/';
const bizLink = b => `${APP_URL}?v=n${b.id}&ref=qr-negocio`;
let qrLib = null;
const loadQR = () => qrLib || (qrLib = new Promise((ok, ko) => {
  if (window.qrcode) return ok(window.qrcode);
  const s = document.createElement('script'); s.src = 'vendor/qrcode.js';
  s.onload = () => window.qrcode ? ok(window.qrcode) : ko(new Error('No se pudo preparar el QR.'));
  s.onerror = () => { qrLib = null; s.remove(); ko(new Error('No se pudo cargar el generador de QR. Revisa tu conexión.')); };
  document.head.append(s);
}));
const loadImg = (src, cors) => new Promise(ok => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
function rrect(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
function wrapText(x, text, maxW, maxLines) {
  const words = String(text).split(/\s+/), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
  return lines;
}
async function qrPoster(b) {
  const qr = await loadQR(); const q = qr(0, 'H'); q.addData(bizLink(b)); q.make();
  const W = 1240, H = 1748, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), sans = 'Inter, "Segoe UI", Roboto, system-ui, sans-serif', serif = '"DM Serif Display", Georgia, "Times New Roman", serif';
  const g = x.createRadialGradient(W / 2, H * .38, 80, W / 2, H * .45, 1100); g.addColorStop(0, '#1366B8'); g.addColorStop(.55, '#0B4A8B'); g.addColorStop(1, '#062A52');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(239,246,255,.14)'; for (let yy = 38; yy < H; yy += 76) for (let xx = 38; xx < W; xx += 76) { x.beginPath(); x.arc(xx, yy, 2.6, 0, 7); x.fill(); }
  const [icon, logo] = await Promise.all([loadImg('icons/icon-512.png'), b.logo_url ? loadImg(b.logo_url, true) : null]);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  // marca
  x.font = `800 50px ${sans}`; const brand = 'Vitrina VillaGo', bw = x.measureText(brand).width, bx = W / 2 - (bw + 90) / 2;
  if (icon) { x.save(); rrect(x, bx, 70, 72, 72, 18); x.clip(); x.drawImage(icon, bx, 70, 72, 72); x.restore(); }
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.fillText(brand, bx + 90, 124); x.textAlign = 'center';
  // logo del negocio
  const L = 190, ly = 190;
  x.save(); x.beginPath(); x.arc(W / 2, ly + L / 2, L / 2 + 8, 0, 7); x.fillStyle = '#FF8A1F'; x.fill(); x.beginPath(); x.arc(W / 2, ly + L / 2, L / 2, 0, 7); x.fillStyle = '#fff'; x.fill(); x.clip();
  if (logo) { const s = Math.max(L / logo.width, L / logo.height); x.drawImage(logo, W / 2 - logo.width * s / 2, ly + L / 2 - logo.height * s / 2, logo.width * s, logo.height * s); }
  else { x.font = `110px ${sans}`; x.textBaseline = 'middle'; x.fillStyle = '#0B4A8B'; x.fillText(CAT[b.category] ? CAT[b.category][0] : '🛍️', W / 2, ly + L / 2 + 6); x.textBaseline = 'alphabetic'; }
  x.restore();
  // nombre
  x.fillStyle = '#fff'; let fs = 104; x.font = `400 ${fs}px ${serif}`;
  let lines = wrapText(x, b.name, W - 160, 2); while (lines.some(l => x.measureText(l).width > W - 160) && fs > 60) { fs -= 6; x.font = `400 ${fs}px ${serif}`; lines = wrapText(x, b.name, W - 160, 2); }
  let y = ly + L + 40 + fs * .85; lines.forEach(l => { x.fillText(l, W / 2, y); y += fs * 1.02; });
  x.fillStyle = '#FF8A1F'; x.font = `700 46px ${sans}`; x.fillText(isFull(b) ? 'Escanea y pide desde tu teléfono' : 'Escanea y mira nuestra vitrina', W / 2, y + 22);
  // QR
  const top = y + 80, box = 640, bx2 = (W - box) / 2;
  x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 50; x.shadowOffsetY = 24; rrect(x, bx2 - 12, top - 12, box + 24, box + 24, 60); x.fillStyle = '#FF8A1F'; x.fill(); x.restore();
  rrect(x, bx2, top, box, box, 50); x.fillStyle = '#fff'; x.fill();
  const n = q.getModuleCount(), pad = 44, cell = (box - pad * 2) / n;
  x.fillStyle = '#0B4A8B';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(Math.floor(bx2 + pad + k * cell), Math.floor(top + pad + r * cell), Math.ceil(cell), Math.ceil(cell));
  if (icon) { const s = box * .2, cx = bx2 + box / 2 - s / 2, cy = top + box / 2 - s / 2, p = s * .12; rrect(x, cx - p, cy - p, s + 2 * p, s + 2 * p, (s + 2 * p) * .22); x.fillStyle = '#fff'; x.fill(); x.save(); rrect(x, cx, cy, s, s, s * .22); x.clip(); x.drawImage(icon, cx, cy, s, s); x.restore(); }
  // pie
  const py = top + box + 70; x.font = `800 46px ${sans}`; const t = '📱 APUNTA LA CÁMARA AQUÍ', tw = x.measureText(t).width + 80;
  x.save(); x.translate(W / 2, py); x.rotate(-.03); rrect(x, -tw / 2, -50 + 8, tw, 96, 26); x.fillStyle = '#0A1A33'; x.fill(); rrect(x, -tw / 2, -50, tw, 96, 26); x.fillStyle = '#FF8A1F'; x.fill(); x.lineWidth = 6; x.strokeStyle = '#0A1A33'; x.stroke();
  x.fillStyle = '#0A1A33'; x.textBaseline = 'middle'; x.fillText(t, 0, 0); x.restore(); x.textBaseline = 'alphabetic';
  x.fillStyle = '#EFF6FF'; x.font = `600 38px ${sans}`;
  x.fillText(isFull(b) ? '🏍️ Delivery VillaGo hasta tu puerta' : '🕒 Horario · 📍 Ubicación · 💬 Contacto', W / 2, py + 120);
  x.fillStyle = '#BFDBFE'; x.font = `600 32px ${sans}`; x.fillText('machig0.github.io/MACHIGO/villago', W / 2, H - 60);
  return c;
}
async function qrDownload(b) {
  toast('Preparando tu QR…');
  const c = await qrPoster(b);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const name = 'QR-' + (String(b.name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'negocio') + '.png';
  const file = new File([blob], name, { type: 'image/png' });
  if (/Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: b.name }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Listo: se descargó el cartel con tu QR.', 'ok');
}

/* ---------- Carga ---------- */
async function loadList() {
  const { data, error } = await sb.from('businesses').select('*').eq('status', 'activo').order('name').limit(1000);
  if (error) { toastErr(error); return; }
  st.list = data || []; st.loaded = true; st.listAt = Date.now();
  loadFeatP(); loadPrev(); loadSocial(); if (H) H.load();
  if (S.session && Date.now() - st.newAt > 120000) { st.newAt = Date.now(); loadNew().then(() => { if (S.view === 'v' && st.tab === 'shop' && !st.biz && st.newP.length) rr(); }); }
}
// Prueba social REAL: solo opiniones aprobadas y contadores verdaderos (si el número es bajo, no se muestra)
async function loadSocial() {
  if (Date.now() - (st.socAt || 0) < 300000) return; st.socAt = Date.now();
  const [t, w] = await Promise.all([sb.rpc('testimonials_public', { p_business: null, p_limit: 12 }), sb.rpc('vitrina_week_stats')]);
  st.testi = t.data || []; st.week = (w.data && w.data[0]) || null;
  if (S.view === 'v' && st.tab === 'shop' && !st.biz) rr();
}
async function loadMyTesti() { if (!S.session) return; const { data } = await sb.from('testimonials').select('order_id, kind, status').eq('author_id', uid()); st.myTesti = data || []; }
const testiDone = (kind, order) => (st.myTesti || []).some(t => t.kind === kind && (order == null || t.order_id === order));
const TKIND = { cliente: '🛍️ Cliente', negocio: '🏪 Negocio', conductor: '🏍️ Conductor' };
function testiRow(list, title) {
  if (!list || !list.length) return '';
  return `<section class="vtesti"><h3 class="vsec">${title}</h3><div class="vt-row">${list.map(t => `<figure class="vt-card"><blockquote>“${esc(t.body)}”</blockquote>
    <figcaption><b>${esc(t.who)}</b><small>${TKIND[t.kind] || ''}${t.business_name && t.kind === 'cliente' ? ' · compró en ' + esc(t.business_name) : t.business_name && t.kind === 'negocio' ? ' · ' + esc(t.business_name) : ''}</small></figcaption></figure>`).join('')}</div></section>`;
}
// Pedir la opinión justo después de una buena experiencia, con permiso y opción clara de no hacerlo
function testiAsk(kind, order, q, hint) {
  const k = kind + (order || '');
  if (st.testiOk === k) return '<p class="ok small">💚 ¡Gracias! Tu opinión llega a VillaGo y la publicamos cuando la revisemos.</p>';
  if (testiDone(kind, order) || (st.testiSkip || {})[k]) return '';
  return `<div class="card soft vtask"><b>${q}</b><p class="mut small">${hint}</p>
    <textarea id="vt-${k}" rows="2" maxlength="240" placeholder="Escríbelo con tus palabras"></textarea>
    <label class="row small" style="gap:8px;justify-content:flex-start"><input type="checkbox" id="vtn-${k}" checked style="width:auto"> Mostrar mi nombre (si no, solo mis iniciales)</label>
    <div class="row"><button type="button" class="btn2" data-a="vtsend" data-v="${kind}|${order || ''}">Enviar mi opinión</button><button type="button" class="linkbtn" data-a="vtskip" data-v="${k}">Ahora no</button></div></div>`;
}
// Destacados: de cada tienda destacada se muestra su producto más nuevo con foto (en vez de la portada)
st.featP = st.featP || {};
async function loadFeatP() {
  const ids = st.list.filter(featured).map(b => b.id);
  if (!ids.length) return;
  const { data } = await sb.from('products').select('id, name, price, photo_url, business_id').in('business_id', ids).eq('available', true).not('photo_url', 'is', null)
    .order('created_at', { ascending: false }).limit(200);
  const m = {}; (data || []).forEach(p => { if (!m[p.business_id]) m[p.business_id] = p; });
  st.featP = m;
  if (S.view === 'v' && st.tab === 'shop' && !st.biz) { const l = $('#vlist'); if (l) l.innerHTML = listHTML(); }
}
function featCard(b) {
  const p = st.featP[b.id], img = p ? p.photo_url : b.cover_url;
  return `<div class="vfc"><button type="button" class="vfc-b" data-a="vbiz" data-v="${b.id}" aria-label="Entrar a ${esc(b.name)}">
    <span class="vfc-img">${img ? `<img src="${esc(tn(img))}" alt="" loading="lazy" decoding="async">` : `<span class="vfc-ph">${logoIn(b)}</span>`}</span><span class="vfc-shine" aria-hidden="true"></span>
    <span class="vfc-tag">⭐ Destacado</span>${p ? '<span class="vfc-new">🆕 Lo más nuevo</span>' : ''}
    <span class="vfc-bot"><span class="vfc-logo">${logoIn(b)}</span><span class="vfc-t"><b>${esc(b.name)}</b>${p ? `<small>${esc(p.name)}${+p.price ? ' · ' + fx(p.price) : ''}</small>` : `<small>${CAT[b.category] ? CAT[b.category].join(' ') : ''}</small>`}</span><span class="vfc-go">Entrar →</span></span></button>
    ${isAdmin() ? `<button type="button" class="vfc-x" data-a="vfeatoff" data-v="${b.id}">✕ Quitar destacado</button>` : ''}</div>`;
}
// Lo nuevo en la Vitrina: productos con foto recién cargados en tiendas con plan completo (máx. 2 por tienda)
async function loadNew() {
  const { data } = await sb.from('products').select('id, name, price, old_price, photo_url, business_id').eq('available', true).not('photo_url', 'is', null)
    .order('created_at', { ascending: false }).limit(80);
  const per = {};
  st.newP = (data || []).filter(p => { const b = st.list.find(x => x.id === p.business_id); if (!b || !isFull(b) || window.MGPC.sober(b)) return false; per[b.id] = (per[b.id] || 0) + 1; return per[b.id] <= 2; }).slice(0, 14);
}
async function loadMine() {
  if (st.asAdmin) { st.mineLoaded = true; return; }
  const { data } = await sb.from('businesses').select('*').eq('owner_id', uid()).order('created_at');
  st.mines = data || [];
  const keep = st.mine && st.mines.find(x => x.id === st.mine.id), saved = +localStorage.getItem('vg_biz_sel') || 0;
  st.mine = keep || st.mines.find(x => x.id === saved) || st.mines[0] || null; st.mineLoaded = true;
  if (st.mine) subBizOrders(); else unsub('vbiz');
}
// Conductor de cada pedido con delivery (cliente y tienda)
st.od = st.od || {};
async function loadOD(list) {
  const L = (list || []).filter(o => o.fulfillment === 'delivery' && OPEN.includes(o.status) && o.trip_id);
  await Promise.all(L.map(async o => { const { data } = await sb.rpc('order_driver', { p_order: o.id }); st.od[o.id] = data || null; }));
  (list || []).forEach(o => { if (!o.trip_id) delete st.od[o.id]; });
}
const hasDrv = o => !!(st.od[o.id] && st.od[o.id].name && ['aceptado', 'llego', 'en_viaje', 'completado'].includes(st.od[o.id].status));
const waitDrv = o => o.fulfillment === 'delivery' && o.status === 'nuevo' && !hasDrv(o);
function drvBox(d, who) {
  const tel = d.phone ? String(d.phone).replace(/\D/g, '') : '';
  return `<div class="vdrvok"><span class="nph${d.photo ? ' ph' : ''}">${d.photo ? `<img src="${esc(d.photo)}" alt="" loading="lazy">` : d.vehicle === 'carro' ? '🚗' : '🏍️'}</span>
    <div><b>✅ ${who === 'biz' ? 'Lo lleva' : 'Delivery asegurado con'} ${esc(d.name || 'tu conductor')}</b><small>${esc(d.desc || '')}${d.plate ? ' · Placa ' + esc(d.plate) : ''}</small>
    ${tel ? `<div class="row wrap2"><a class="btn3" href="tel:${esc(tel)}">📞 Llamar</a><a class="btn3" href="${waLink(tel, who === 'biz' ? `Hola, es la tienda del pedido de VillaGo.` : `Hola, es por mi pedido de VillaGo.`)}" target="_blank" rel="noopener">WhatsApp</a></div>` : ''}</div></div>`;
}
async function loadOrders() {
  const { data, error } = await sb.from('orders').select('*, order_items(*), businesses(id, name, phone, logo_url, category, pm_bank, pm_phone, pm_id, zelle_id, zelle_name)')
    .eq('customer_id', uid()).order('created_at', { ascending: false }).limit(30);
  if (error) { toastErr(error); return; }
  // Avisa de los cambios de estado (llegue por tiempo real o por la revisión periódica)
  if (st.ordersLoaded && S.view === 'v') for (const o of data || []) {
    const old = st.orders.find(x => x.id === o.id);
    if (!old || old.status === o.status) continue;
    const n = (o.businesses && o.businesses.name) || 'El negocio';
    const msg = { aceptado: `${n} aceptó tu pedido`, rechazado: `${n} no pudo tomar tu pedido`, listo: o.fulfillment === 'retiro' ? 'Tu pedido está listo para retirar' : '', en_camino: 'Tu pedido va en camino con VillaGo', entregado: '¡Pedido entregado!' }[o.status];
    if (msg) { toast(msg, o.status === 'rechazado' ? 'err' : 'ok'); sfx(o.status === 'rechazado' ? 'alert' : 'ok'); if (o.fulfillment === 'delivery' && window.MGAV) window.MGAV({ en_camino: 'pedcamino', entregado: 'entregado' }[o.status]); }
  }
  await Promise.all([loadOD(data), loadMyTesti()]); st.orders = data || []; st.ordersLoaded = true;
  subMyOrders();
}
async function loadMineTab() {
  const b = st.mine; if (!b) return;
  if (st.mTab === 'home') {
    const [o, p] = await Promise.all([
      sb.from('orders').select('*, order_items(*)').eq('business_id', b.id).gt('items_count', 0).order('created_at', { ascending: false }).limit(60),
      sb.from('products').select('*').eq('business_id', b.id).order('section', { nullsFirst: true }).order('sort').order('name')
    ]);
    await Promise.all([loadOD(o.data), H ? H.loadMine() : null, sb.rpc('biz_level', { p_business: b.id }).then(({ data }) => { st.mLevel = data ? { ...data, biz: b.id } : null; })]); st.mOrders = o.data || []; (o.data || []).forEach(x => { if (!waitDrv(x)) seen.add(x.id); }); seen.ready = true; st.mProducts = p.data || [];
  } else if (st.mTab === 'orders') {
    const { data, error } = await sb.from('orders').select('*, order_items(*)').eq('business_id', b.id).gt('items_count', 0)
      .order('created_at', { ascending: false }).limit(60);
    if (error) toastErr(error);
    await loadOD(data);
    const fresh = seen.ready ? (data || []).filter(o => o.status === 'nuevo' && !waitDrv(o) && !seen.has(o.id)) : [];
    if (fresh.length) { buzz(); if (window.MGAV) window.MGAV('pedido'); toast(`🛍️ Pedido nuevo #${fresh[0].id} · ${fx(fresh[0].subtotal)}`, 'ok'); }
    const paid = (data || []).find(o => o.pay_status === 'reportado' && (st.mOrders.find(x => x.id === o.id) || {}).pay_status !== 'reportado' && seen.has(o.id));
    if (paid && !fresh.length) { buzz(); sfx('ok'); toast(`💸 Te pagaron el pedido #${paid.id}. Revisa la captura y confírmalo.`, 'ok'); }
    st.mOrders = data || []; (data || []).forEach(o => { if (!waitDrv(o)) seen.add(o.id); }); seen.ready = true;
  } else if (st.mTab === 'products') {
    const { data, error } = await sb.from('products').select('*').eq('business_id', b.id).order('section', { nullsFirst: true }).order('sort').order('name');
    if (error) toastErr(error); st.mProducts = data || [];
  } else if (st.mTab === 'plan') {
    const [p, s] = await Promise.all([
      sb.from('business_payments').select('*').eq('business_id', b.id).order('created_at', { ascending: false }).limit(20),
      sb.rpc('biz_stats', { p_business: b.id })
    ]);
    st.mPays = p.data || []; st.mStats = s.data || null;
  }
}
async function load() {
  if (st.tab === 'gc') { if (gcOn()) { await M.gc().load(); rr(); } return; }
  await Promise.all([st.tab === 'shop' || !st.loaded ? loadList() : null, st.tab === 'mine' || !st.mineLoaded ? loadMine() : null, st.tab === 'orders' || !st.ordersLoaded ? loadOrders() : null]);
  if (st.openId) {
    const id = st.openId; st.openId = null;
    try { const u = new URL(location.href); u.searchParams.delete('v'); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) { /* sin cambio */ }
    st.tab = 'shop'; await openBiz(id); focusProd();
    if (st.wantCart) { st.wantCart = false; if (cartCount()) { st.checkout = true; st.coStep = 'cart'; if (!st.dest && S.origin) { st.dest = S.origin; st.destLabel = st.destLabel || S.oref || ''; } if (!st.biz.delivery || st.biz.lat == null) st.ful = 'retiro'; requoteDel(); rr(); } }
    return;
  }
  if (st.tab === 'shop' && st.biz) await openBiz(st.biz.id, true);
  if (st.tab === 'mine') await loadMineTab();
  rr();
}
// Visitas de la tienda (solo el admin las ve; sus visitas y las de los ayudantes no cuentan)
const isAdmin = () => !!(S.profile && S.profile.role === 'admin');
async function loadBizViews(id) {
  st.bizViews = { id, loading: true };
  const { data, error } = await sb.rpc('biz_views_admin', { p_business: id });
  if (!st.biz || st.biz.id !== id) return;
  st.bizViews = error ? { id, err: true } : { id, ...((data && data[0]) || { hoy: 0, d7: 0, d30: 0, total: 0, personas: 0 }) };
  rr();
}
function viewsCard(b) {
  const v = st.bizViews;
  if (!isAdmin() || !v || v.id !== b.id) return '';
  if (v.loading) return '<div class="card soft vviews"><p class="mut small">👁️ Cargando visitas…</p></div>';
  if (v.err) return '';
  return `<div class="card soft vviews"><div class="row between"><h3>👁️ Visitas a esta tienda</h3><span class="mut small">solo tú lo ves</span></div>
    <div class="stats"><div><b>${v.hoy}</b><span>Hoy</span></div><div><b>${v.d7}</b><span>7 días</span></div><div><b>${v.d30}</b><span>30 días</span></div></div>
    <p class="mut small">${v.personas} ${v.personas === 1 ? 'persona distinta' : 'personas distintas'} en total (${v.total} visitas). Cada persona cuenta una vez por día. Tus visitas y las de los ayudantes no se cuentan.</p></div>`;
}
async function openBiz(id, quiet) {
  if (!quiet) st.bTab = 'prod';
  if (id === DEMO) { openDemo(quiet); return; }
  if (st.demoDest) { st.demoDest = false; st.dest = null; st.destLabel = ''; st.quote = null; }
  let b = st.list.find(x => x.id === id) || (st.mine && st.mine.id === id ? st.mine : null);
  if (!b) { const r = await sb.from('businesses').select('*').eq('id', id).maybeSingle(); b = r.data; }
  if (!b) { toast('Ese negocio ya no está disponible.'); st.biz = null; return; }
  st.biz = b; st.products = []; if (!quiet) st.bq = '';
  if (!quiet) { st.bTesti = []; sb.rpc('testimonials_public', { p_business: b.id, p_limit: 10 }).then(r => { if (st.biz && st.biz.id === b.id) { st.bTesti = r.data || []; if (st.bTesti.length && st.bTab === 'info') rr(); } }); }
  if (!quiet) { st.checkout = false; goTop(); rr(); if (!st.mine || st.mine.id !== b.id) sb.rpc('biz_view', { p_business: b.id }).then(() => {}); if (isAdmin()) loadBizViews(b.id); }
  if (isFull(b) || (st.mine && st.mine.id === b.id)) {
    const { data } = await sb.from('products').select('*').eq('business_id', b.id).order('section', { nullsFirst: true }).order('sort').order('name');
    if (st.biz && st.biz.id === b.id) { st.products = data || []; if (data) pruneMix(); }
  }
  if (!quiet) rr();
}

/* ---------- Tiempo real ---------- */
const seen = new Set();
let ordT = 0, bizT = 0;
// Solo escucha en vivo si el cliente tiene un pedido abierto: así no se gastan
// conexiones (el plan gratis permite 200 a la vez) en gente que solo está mirando.
function subMyOrders() {
  if (!st.orders.some(o => OPEN.includes(o.status))) { unsub('vord'); return; }
  if (ch.vord) return;
  ch.vord = sb.channel('vord-' + uid()).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: 'customer_id=eq.' + uid() }, () => {
    clearTimeout(ordT); ordT = setTimeout(async () => { await loadOrders(); if (st.tab === 'orders') rr(); }, 400);
  }).subscribe();
}
// Respaldo por si el tiempo real se cae (señal inestable)
setInterval(async () => {
  if (S.view !== 'v' || document.hidden || !S.session) return;
  if (st.orders.some(o => OPEN.includes(o.status))) { await loadOrders(); if (st.tab === 'orders') rr(); }
  else if (st.tab === 'mine' && (st.mTab === 'orders' || (st.mTab === 'home' && !panel.querySelector('input:focus'))) && st.mine && isFull(st.mine)) { await loadMineTab(); if (st.tab === 'mine' && (st.mTab === 'orders' || st.mTab === 'home')) rr(); }
}, 15000);
function subBizOrders() {
  const b = st.mine; if (!b || ch.vbiz || st.asAdmin) return;
  ch.vbiz = sb.channel('vbiz-' + b.id).on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: 'business_id=eq.' + b.id }, p => {
    const o = p.new || {};
    if (o.id && o.items_count > 0 && o.status === 'nuevo' && o.fulfillment !== 'delivery' && !seen.has(o.id)) {
      seen.add(o.id); buzz(); if (window.MGAV) window.MGAV('pedido'); toast(`🛍️ Pedido nuevo #${o.id} · ${fx(o.subtotal)}`, 'ok');
    }
    clearTimeout(bizT); bizT = setTimeout(async () => {
      if (st.tab === 'mine' && (st.mTab === 'orders' || st.mTab === 'home')) { await loadMineTab(); rr(); }
    }, 300);
  }).subscribe();
}

/* ---------- HTML: pestañas ---------- */
const gcOn = () => !!(M.gc && M.gc() && M.gc().visible());
function html() {
  const nOpen = st.orders.filter(o => OPEN.includes(o.status)).length;
  const nNew = st.mOrders.filter(o => o.status === 'nuevo').length;
  let h = `<div class="pad"><div class="tabs2 vtabs">
    <button type="button" class="chip" data-a="vtab" data-v="shop" aria-pressed="${st.tab === 'shop'}">${MGK('todo', 18)}Explorar</button>
${gcOn() ? `
    <button type="button" class="chip gcchip" data-a="vtab" data-v="gc" aria-pressed="${st.tab === 'gc'}">${MGK('regalo', 18)}Gift Cards</button>` : ''}
    <button type="button" class="chip" data-a="vtab" data-v="orders" aria-pressed="${st.tab === 'orders'}">${MGK('recibo', 18)}Pedidos${nOpen ? ` <b class="vnum">${nOpen}</b>` : ''}</button>
    <button type="button" class="chip" data-a="vtab" data-v="mine" aria-pressed="${st.tab === 'mine'}">${MGK('tienda', 18)}Mi negocio${nNew ? ` <b class="vnum">${nNew}</b>` : ''}</button></div>`;
  if (st.tab === 'gc' && gcOn()) h += M.gc().html();
  else if (st.tab === 'orders') h += ordersHTML();
  else if (st.tab === 'mine') h += mineHTML();
  else if (st.biz && st.checkout) h += checkoutHTML();
  else if (st.biz) h += bizHTML();
  else h += shopHTML();
  if (st.tab !== 'gc' && (!st.biz || st.tab !== 'shop')) h += M.helpCard();
  return h + '</div>';
}

/* ---------- Explorar ---------- */
function filtered() {
  const q = norm(st.q).trim();
  return st.list.filter(b => shown(b)
    && (!st.mall || b.mall_id === st.mall)
    && (!st.cat || b.category === st.cat)
    && (!st.openNow || isOpen(b) === true)
    && (!q || norm(b.name + ' ' + (b.description || '') + ' ' + (b.address || '') + ' ' + (CAT[b.category] || [])[1]).includes(q)));
}
const ZL_TAG = '<span class="zltag"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>Acepta Zelle</span>';
// Niveles: los mismos números que private.biz_level_calc en la base de datos
const LV = [null, { e: '🥉', n: 'Bronce', c: 'b', sales: 5, att: 70, rate: 4 }, { e: '🥈', n: 'Plata', c: 'p', sales: 20, att: 80, rate: 4.2 }, { e: '🥇', n: 'Oro', c: 'o', sales: 50, att: 90, rate: 4.5 }];
const lvBadge = b => LV[b.level] ? `<span class="badge lv ${LV[b.level].c}">${LV[b.level].e} Nivel ${LV[b.level].n}</span>` : '';
function levelHTML() {
  const x = st.mLevel, b = st.mine; if (!x || x.biz !== b.id || !isFull(b)) return '';
  const cur = LV[x.level], nx = LV[x.level + 1], dec = n => String(n).replace('.', ',');
  const row = (ok, t, v) => `<li class="${ok ? 'ok' : ''}"><i aria-hidden="true">${ok ? '✓' : '○'}</i><span>${t}</span><b>${v}</b></li>`;
  return `<div class="card vlv"><div class="row between"><h3>${cur ? `${cur.e} Eres nivel ${cur.n}` : '🏅 Niveles VillaGo'}</h3>${cur ? '' : '<span class="badge w">Aún sin nivel</span>'}</div>
    ${nx ? `<p class="small">${x.sales >= nx.sales ? `Ya tienes las ventas para <b>${nx.e} ${nx.n}</b>. Mejora la atención y lo ganas.` : `Te falta${nx.sales - x.sales === 1 ? '' : 'n'} <b>${nx.sales - x.sales} venta${nx.sales - x.sales === 1 ? '' : 's'}</b> para llegar a <b>${nx.e} ${nx.n}</b>.`}</p><div class="prog"><i style="--p:${Math.min(100, Math.round(x.sales / nx.sales * 100))}%"></i></div>
      <ul>${row(x.sales >= nx.sales, 'Ventas entregadas', `${x.sales} de ${nx.sales}`)}${row(x.att >= nx.att, 'Pedidos atendidos', `${x.att}% (mínimo ${nx.att}%)`)}${row(x.ratings < 3 || x.rating >= nx.rate, 'Calificación', x.ratings < 3 ? 'Cuenta desde 3 opiniones' : `${dec(Number(x.rating).toFixed(1))} (mínimo ${dec(nx.rate)})`)}</ul>`
      : '<p class="small">¡Llegaste a lo más alto! Sigue atendiendo así para conservarlo.</p>'}
    <details><summary>¿Cómo funciona?</summary><p class="small">🥉 Bronce: 5 ventas · 🥈 Plata: 20 · 🥇 Oro: 50. Se cuentan los últimos 90 días y máximo 3 ventas por cliente.</p><p class="small"><b>Qué ganas:</b> una insignia que ven todos los clientes y salir más arriba en la Vitrina.</p><p class="small"><b>Qué te baja:</b> rechazar pedidos o dejar al cliente esperando hasta que cancela.</p></details></div>`;
}
// Fotos de productos para las tarjetas (una sola consulta liviana, se guarda 1 hora en el teléfono)
async function loadPrev() {
  if (Date.now() - (st.prevAt || 0) < 3600000) return; st.prevAt = Date.now();
  let m = null; try { const c = JSON.parse(localStorage.getItem('vg_prev')); if (c && Date.now() - c.t < 3600000) m = c.m; } catch (e) { /* */ }
  if (!m) {
    const { data, error } = await sb.rpc('shop_previews'); if (error) { st.prevAt = Date.now() - 3540000; m = {}; }
    else { m = data || {}; try { localStorage.setItem('vg_prev', JSON.stringify({ t: Date.now(), m })); } catch (e) { /* */ } }
  }
  st.prev = m;
  if (S.view === 'v' && st.tab === 'shop' && !st.biz) { const l = $('#vlist'); if (l) l.innerHTML = listHTML(); }
}
const pillHTML = b => { const o = isOpen(b), x = o === false ? String(nextOpen(b) || '').replace(/^hoy a las? /, '').replace(/^(.+?) a las? /, '$1 ') : ''; return o === true ? '<em class="sc-o on"><i></i>Abierto</em>' : o === false ? `<em class="sc-o">${x ? 'Abre ' + x : 'Cerrado'}</em>` : '<em class="sc-o q">Pregunta el horario</em>'; };
function bizCard(b) {
  const mall = b.mall_id && st.list.find(x => x.id === b.mall_id), full = isFull(b), pv = (st.prev || {})[b.id], big = pv && pv.L.length > 2 && full;
  const c = CAT[b.category] || CAT.otros;
  return `<button type="button" class="stc${big ? '' : ' sm'}${featured(b) ? ' feat' : ''}" data-a="vbiz" data-v="${b.id}">
    <span class="sc-c c-${b.category}">${noCover(b) ? window.MGPC.html(b) : `<img src="${esc(tn(b.cover_url))}" alt="" loading="lazy" decoding="async">`}${pillHTML(b)}</span>
    <span class="sc-b"><span class="sc-l">${logoIn(b)}</span><span class="sc-t"><b>${esc(b.name)}</b><small>${c[1]}${mall ? ' · ' + esc(mall.name) : ''}${big && b.delivery ? ' · Delivery' : ''}</small>${b.rating_count ? `<small class="vb-r">${stars(b)}</small>` : ''}</span>${big ? '<span class="sc-g" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span>' : ''}</span>
    ${big ? `${b.level || featured(b) || b.zelle_id ? `<span class="vtags sc-x">${featured(b) ? '<span class="badge w">⭐ Destacado</span>' : ''}${lvBadge(b)}${b.zelle_id ? ZL_TAG : ''}</span>` : ''}<span class="sc-p">${pv.L.map((p, k) => `<span><img src="${esc(tn(p.photo_url))}" alt="" loading="lazy" decoding="async">${k === 2 && pv.n > 3 ? `<i class="m">+${pv.n - 2}</i>` : +p.price >= 0.1 ? `<i>${fx(p.price)}</i>` : ''}</span>`).join('')}</span>` : ''}</button>`;
}
// Primero las tiendas con catálogo (tarjeta grande); las demás en dos columnas, todas del mismo tamaño
function gridHTML(L) {
  if (!st.prev) return `<div class="vgrid">${L.slice(0, 4).map(() => '<div class="stc sk" aria-hidden="true"><span class="sc-c"></span></div>').join('')}</div>`;
  const big = L.filter(b => isFull(b) && ((st.prev[b.id] || {}).L || []).length > 2), sm = L.filter(b => !big.includes(b));
  return `<div class="vgrid">${big.map(bizCard).join('')}</div>${sm.length ? `${big.length ? '<h3 class="vsec sc-h">Más negocios</h3>' : ''}<div class="sc-2">${sm.map(bizCard).join('')}</div>` : ''}`;
}
function listHTML() {
  const L = filtered();
  const feat = L.filter(featured), rest = L.filter(b => !featured(b));
  rest.sort((a, b) => (window.MGPC.sober(a) - window.MGPC.sober(b)) || (isFull(b) - isFull(a)) || ((isOpen(b) === true) - (isOpen(a) === true)) || ((b.level || 0) - (a.level || 0)) || (Math.min(b.items_n, 5) - Math.min(a.items_n, 5)) || a.name.localeCompare(b.name));
  if (!st.loaded) return '<p class="mut">Cargando negocios…</p>';
  if (!L.length) return `<div class="card soft"><p>No encontramos negocios${st.q ? ` con “${esc(st.q)}”` : ''}${st.openNow ? ' abiertos ahora' : ''}.</p><p class="mut small">Prueba con otra categoría o quita los filtros.</p></div>`;
  const top = feat.length ? feat : [];
  const wk = st.week && st.week.delivered_7d >= 10 ? `<p class="vweek">✅ <b>${st.week.delivered_7d} pedidos</b> entregados por VillaGo en los últimos 7 días</p>` : '';
  return wk + (top.length ? `<section class="vfeat"><div class="vf-h"><b>DESTACADOS</b><small>Lo más nuevo de las tiendas top</small></div><div class="vf-row" id="vfrow">${top.map(featCard).join('')}</div></section>` : '')
    + testiRow(st.testi, '💬 Lo que dicen en Villa del Rosario')
    + `<h3 class="vsec">${top.length ? 'Todas las tiendas' : 'Tiendas'} <span class="mut small">· ${rest.length}</span></h3>${gridHTML(rest)}`;
}
function shopHTML() {
  const malls = st.list.filter(b => b.is_mall);
  const mall = st.mall && malls.find(m => m.id === st.mall);
  const cats = Object.entries(CAT).filter(([k]) => k !== 'centro_comercial' && st.list.some(b => b.category === k && shown(b)));
  let h = '';
  if (mall) {
    h += `<button type="button" class="linkbtn" data-a="vmall" data-v="">← Toda la Vitrina</button>
      <div class="card vmallhead"><span class="vlogo">${logoIn(mall)}</span><div><h2>${esc(mall.name)}</h2><p class="mut small">${esc(mall.address || '')}</p>${mall.description ? `<p class="small">${esc(mall.description)}</p>` : ''}</div></div>`;
  } else {
    h += `<div class="vhero"><h2 class="hi2">Vitrina de la Villa</h2><p class="mut">Tiendas, comida y centros comerciales. Pide y te lo lleva VillaGo.</p></div>`;
  }
  if (isAdmin() && !mall && !st.q && !st.cat) h += '<button type="button" class="hel-c sm" data-a="vdemo"><img src="helado/vaso.webp" alt="" width="150" height="196"><span><b>Heladería de ejemplo</b><small>Para mostrarla en tu teléfono. Solo la ves tú.</small></span></button>';
  h += `<div class="hsearch vsearch"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="vq" type="search" value="${esc(st.q)}" placeholder="Busca pizza, zapatos, farmacia…" aria-label="Buscar negocios" autocomplete="off"></div>
    ${H && !mall && !st.q && !st.cat ? H.rowHTML() : ''}<h3 class="vsec">Categorías</h3>
    <div class="vtiles" role="group" aria-label="Categorías"><button type="button" class="vtile" data-a="vcat" data-v="" aria-pressed="${!st.cat}"><span class="vt-ico" aria-hidden="true">${MGK('todo', 27)}</span><small>Todo</small></button>${cats.map(([k, [e, n]]) => `<button type="button" class="vtile" data-a="vcat" data-v="${k}" aria-pressed="${st.cat === k}"><span class="vt-ico c-${k}" aria-hidden="true">${MGK(k, 27)}</span><small>${n}</small></button>`).join('')}</div>
    <label class="vopen"><input type="checkbox" id="vopen" ${st.openNow ? 'checked' : ''}> Solo abiertos ahora</label>`;
  if (!mall && !st.q && !st.cat) h += newHTML();
  if (!mall && malls.length && !st.q && !st.cat) h += `<h3>Centros comerciales</h3><div class="vmalls">${malls.map(m => {
    const n = st.list.filter(b => b.mall_id === m.id).length;
    return `<button type="button" class="vmall" data-a="vmall" data-v="${m.id}"><span class="vlogo">${logoIn(m)}</span><b>${esc(m.name)}</b><small>${n ? n + ' negocio' + (n === 1 ? '' : 's') : esc(m.address || '')}</small></button>`;
  }).join('')}</div>`;
  h += `<div id="vlist">${listHTML()}</div>`;
  if (!st.mine) h += `<div class="card soft vpromo"><h3>¿Tienes un negocio en Villa del Rosario?</h3><p class="small">Aparece gratis en la Vitrina. Recibes pedidos con catálogo y delivery VillaGo. <b>Tus primeras ${freeT()} ventas son gratis</b>; después, ${fx(set().biz_price ?? 14.96)} al mes. Incluye 3 flyers a la semana en todas las historias de VillaGo. Videos y flyers adicionales: $5 c/u.</p><button type="button" class="btn2" data-a="vtab" data-v="mine">Registrar mi negocio</button></div>`;
  return h;
}

function pCard(p, act) {
  const b = st.list.find(x => x.id === p.business_id), off = p.old_price && +p.old_price > +p.price;
  return `<button type="button" class="vnewit" data-a="${act}" data-v="${p.business_id}|${p.id}"><span class="vn-img"><img src="${esc(tn(p.photo_url))}" alt="" loading="lazy" decoding="async">${off ? `<i>-${Math.round((1 - p.price / p.old_price) * 100)}%</i>` : ''}</span>
    <b>${esc(p.name)}</b><span class="vn-p">${fx(p.price)}${off ? ` <s>${fx(p.old_price)}</s>` : ''}</span><small>${esc(b.name)}</small></button>`;
}
function newHTML() {
  const L = st.newP.filter(p => st.list.some(b => b.id === p.business_id)); if (!L.length) return '';
  return `<h3 class="vsec">Lo nuevo en la Vitrina</h3><div class="vnew">${L.map(p => pCard(p, 'vnewp')).join('')}</div>`;
}
// Para la pantalla de pedir viaje: ofertas de las tiendas (o lo nuevo si no hay ofertas)
function promoHTML() {
  const ok = p => st.list.some(b => b.id === p.business_id && !window.MGPC.sober(b));
  const cat = p => (st.list.find(b => b.id === p.business_id) || {}).category || '', promo = st.promoP.filter(ok), L = [...(promo.length ? promo : st.newP.filter(ok))].sort((a, b) => cat(a).localeCompare(cat(b))); // juntas las del mismo rubro
  const G = gcOn() && M.gc().teaser ? M.gc().teaser() : [];
  if (!L.length && !G.length) return '';
  const gcC = p => `<button type="button" class="vnewit gcteas" data-a="vgcp" data-v="${p.id}"><span class="vn-img">${p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy" decoding="async">` : `<span aria-hidden="true">${esc(p.emoji || '🎁')}</span>`}<i>🎁</i></span>
    <b>${esc(p.brand)} ${esc(p.label)}</b><span class="vn-p">${M.gc().bs(p.price_bs)}</span><small>Gift card · llega en minutos</small></button>`;
  return `<div class="promo"><div class="promo-h"><div><h3>Aprovecha y pide</h3><p class="mut small">${promo.length ? 'Ofertas de los negocios de la Villa' : 'Lo nuevo de los negocios de la Villa'}${G.length ? ' y gift cards' : ''}</p></div><button type="button" class="btn3" data-a="vpromo" data-v="">Ver tiendas</button></div>
    <div class="vnew">${L.map(p => pCard(p, 'vpromo')).join('')}${G.map(gcC).join('')}</div></div>`;
}
async function loadPromos() {
  if (!S.session || Date.now() - st.promoAt < 120000) return false;
  st.promoAt = Date.now();
  if (!st.loaded || Date.now() - (st.listAt || 0) > 180000) await loadList();
  const { data } = await sb.from('products').select('id, name, price, old_price, photo_url, business_id').eq('available', true).not('photo_url', 'is', null).not('old_price', 'is', null)
    .order('created_at', { ascending: false }).limit(80);
  const per = {};
  st.promoP = (data || []).filter(p => { const b = st.list.find(x => x.id === p.business_id); if (!b || !isFull(b) || !(+p.old_price > +p.price)) return false; per[b.id] = (per[b.id] || 0) + 1; return per[b.id] <= 2; }).slice(0, 14);
  if (!st.promoP.length && !st.newP.length) await loadNew();
  if (gcOn() && M.gc().peek) await M.gc().peek().catch(() => {});
  return true;
}
// Portada de Inicio: lo que está abierto a esta hora (la comida primero, según el momento del día)
const MOMENTS = [[5, 'noche', 'Antojos de la noche', /hambur|perro|pepito|pizza|parrill|papas|shawarma|alita|tequeñ/i], [11, 'manana', 'Para desayunar', /empanad|arepa|caf[eé]|desayun|pastel|cachap|jugo|pan\b|tequeñ/i], [15, 'tarde', '¿Qué vas a almorzar?', /almuerz|pollo|carne|arroz|sopa|parrill|pasta|men[uú]|pescad/i], [18, 'tarde', 'Algo para merendar', /helad|barquill|torta|dulce|postre|caf[eé]|jugo|batid|galleta|malteada|tequeñ/i], [24, 'noche', 'Antojos de la noche', /hambur|perro|pepito|pizza|parrill|papas|shawarma|alita|tequeñ/i]];
// Productos de comida con foto: una consulta corta, cada 10 minutos como mucho
async function loadFood() {
  if (!st.loaded || Date.now() - (st.foodAt || 0) < 600000) return; st.foodAt = Date.now();
  const ids = st.list.filter(b => b.category === 'comida' && isFull(b) && !window.MGPC.sober(b)).map(b => b.id); if (!ids.length) return;
  const { data, error } = await sb.from('products').select('id, name, price, photo_url, business_id').in('business_id', ids).eq('available', true).gt('price', 0.05).not('photo_url', 'is', null).limit(150);
  if (error) st.foodAt = 0; else st.food = data || [];
}
// Lo que va con esta hora primero; máximo 2 por tienda y el orden rota cada hora para que todas tengan su turno
function nowFood() {
  const n = new Date(), re = MOMENTS.find(x => n.getHours() < x[0])[3], per = {}, turn = p => (p.id * 7919 + n.getDate() * 131 + n.getHours() * 977) % 1009;
  return (st.food || []).map(p => ({ ...p, b: st.list.find(b => b.id === p.business_id) })).filter(p => p.b && isOpen(p.b) === true).sort((a, b) => re.test(b.name) - re.test(a.name) || turn(a) - turn(b))
    .filter(p => (per[p.business_id] = (per[p.business_id] || 0) + 1) <= 2).slice(0, 10).map(({ b, ...p }) => ({ ...p, biz: b.name }));
}
const foodCard = p => `<button type="button" class="hop" data-a="hprod" data-v="${p.business_id}|${p.id}"><span class="hop-i"><img src="${esc(tn(p.photo_url))}" alt="" loading="lazy" decoding="async"></span><span class="hop-t"><b>${esc(p.name)}</b><small class="z">${esc(p.biz)}</small><strong>${fx(p.price)}</strong></span></button>`;
const MGK = (...a) => window.MGK(...a);
const openCount = () => st.list.filter(b => shown(b) && isOpen(b) === true).length;
function openCard(b) {
  const img = tn(b.cover_url || b.logo_url);
  return `<button type="button" class="hop" data-a="vpromo" data-v="${b.id}|"><span class="hop-i${b.cover_url ? '' : ' lg'}">${img ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async">` : `<span aria-hidden="true">${CAT[b.category] ? CAT[b.category][0] : '🛍️'}</span>`}</span>
    <span class="hop-t"><b>${esc(b.name)}</b><small><i aria-hidden="true"></i>Abierto hasta las ${t12(b.hours.c)}</small></span></button>`;
}
function homeOpenHTML() {
  if (!st.loaded) return '<div class="hsk" aria-hidden="true"><i></i><i></i><i></i></div>';
  const all = st.list.filter(b => shown(b) && isOpen(b) === true && !window.MGPC.sober(b)); if (!all.length) return '';
  const now = new Date(), m = MOMENTS.find(x => now.getHours() < x[0]), food = all.filter(b => b.category === 'comida'), P = nowFood(), isF = food.length > 1 || P.length > 1;
  // El orden rota cada hora para que todos los negocios tengan su turno; primero los que ya reciben pedidos
  const turn = b => (b.id * 7919 + now.getDate() * 131 + now.getHours() * 977) % 1009, seen = new Set(P.map(p => p.business_id));
  const L = (isF ? food.filter(b => !seen.has(b.id)) : all).sort((a, b) => isFull(b) - isFull(a) || (b.level || 0) - (a.level || 0) || turn(a) - turn(b)).slice(0, isF && P.length ? 6 : 10);
  return `<section class="hnw ${m[1]}"><div class="hnw-h"><div><h3>${isF ? m[2] : 'Abierto a esta hora'}</h3><p>${isF ? 'Comida abierta ahora' : 'Negocios que te atienden ahora mismo'}</p></div><button type="button" data-a="vabre" data-v="${isF ? 'comida' : ''}">Ver todo</button></div>
    <div class="hops">${(isF ? P : []).map(foodCard).join('')}${L.map(openCard).join('')}</div></section>`;
}
function focusProd() {
  const id = st.focusP; st.focusP = null; if (!id) return;
  const el = document.getElementById('vp-' + id); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('vflash'); setTimeout(() => el.classList.remove('vflash'), 1600); }
}

/* ---------- Ficha del negocio ---------- */
const pMedia = p => [...(p.photo_url ? [{ t: 'img', u: p.photo_url }] : []), ...(Array.isArray(p.media) ? p.media : [])];
function mediaBadge(p) {
  const m = Array.isArray(p.media) ? p.media : [], nv = m.filter(x => x.t === 'vid').length, ni = pMedia(p).length - nv;
  return nv || ni > 1 ? `<span class="vp-mb">${ni > 1 ? '📷 ' + ni : ''}${nv ? ' 🎬' + (nv > 1 ? ' ' + nv : '') : ''}</span>` : '';
}
// Ficha grande del producto: galería de fotos y videos, descripción y botón para agregar
function openProd(id) {
  const p = st.products.find(x => x.id === id), b = st.biz; if (!p || !b) return;
  if (p.opts) { openHelado(p); return; }
  const M_ = pMedia(p), off = p.old_price && +p.old_price > +p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const ov = document.createElement('div'); ov.className = 'vpov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', p.name);
  const qtyHTML = () => { const q = cart.biz === b.id ? cart.items[p.id] || 0 : 0;
    return !p.available ? '<span class="badge x">Agotado</span>' : q ? `<div class="vqty big"><button type="button" data-o="minus" aria-label="Quitar uno">−</button><b>${q}</b><button type="button" data-o="plus" aria-label="Agregar uno">+</button></div><button type="button" class="btn" data-o="cart">🛒 Ver mi pedido</button>`
      : `<button type="button" class="btn vbig" data-o="plus">+ Agregar al pedido · ${fx(p.price)}</button>`; };
  ov.innerHTML = `<div class="vpov-box"><button type="button" class="vpov-x" data-o="x" aria-label="Cerrar">✕</button>
    <div class="vpov-gal">${M_.length ? M_.map((m, i) => m.t === 'vid' ? `<div class="vpov-sl"><video src="${esc(m.u)}" muted loop playsinline controls preload="metadata"${i === 0 ? ' autoplay' : ''}></video></div>` : `<div class="vpov-sl"><img src="${esc(m.u)}" alt="${esc(p.name)} · foto ${i + 1}" ${i ? 'loading="lazy"' : ''}></div>`).join('') : `<div class="vpov-sl emp"><span>${CAT[b.category] ? CAT[b.category][0] : '🛍️'}</span></div>`}</div>
    ${M_.length > 1 ? `<div class="vpov-dots">${M_.map((m, i) => `<button type="button" data-o="go" data-i="${i}" aria-label="Ver ${m.t === 'vid' ? 'video' : 'foto'} ${i + 1}"${i ? '' : ' class="on"'}>${m.t === 'vid' ? '▶' : ''}</button>`).join('')}</div><p class="mut small" style="text-align:center;margin:0">Desliza para ver más ${M_.some(m => m.t === 'vid') ? 'fotos y videos' : 'fotos'} 👉</p>` : ''}
    <div class="vpov-tx"><h2>${esc(p.name)}</h2>${p.section ? `<span class="badge">${esc(p.section)}</span>` : ''}
      <p class="vprice"><b>${fx(p.price)}</b>${off ? ` <s>${fx(p.old_price)}</s> <span class="badge w">-${off}%</span>` : ''} <span class="mut small">${bsf(p.price, rate())}</span></p>
      ${p.description ? `<p class="vpov-d">${esc(p.description)}</p>` : '<p class="mut small">La tienda no puso descripción de este producto.</p>'}
      <p class="mut small">De ${esc(b.name)}</p>${b.demo || !isFull(b) || window.MGPC.sober(b) ? '' : '<button type="button" class="vgive" data-o="give"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 20.5 21 12 3 3.5l2.2 7L14 12l-8.8 1.5z"/></svg>Mandar a un amigo</button>'}</div>
    <div class="vpov-f">${qtyHTML()}</div></div>`;
  const gal = ov.querySelector('.vpov-gal'), dots = [...ov.querySelectorAll('.vpov-dots button')];
  const cur = () => Math.round(gal.scrollLeft / Math.max(1, gal.clientWidth));
  gal.addEventListener('scroll', () => { const i = cur(); dots.forEach((d, j) => d.classList.toggle('on', i === j));
    gal.querySelectorAll('video').forEach((v, j) => { const sl = v.closest('.vpov-sl'), k = [...gal.children].indexOf(sl); if (k === i) v.play().catch(() => {}); else v.pause(); }); }, { passive: true });
  const close = () => { gal.querySelectorAll('video').forEach(v => v.pause()); ov.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', key);
  ov.addEventListener('click', e => {
    if (e.target === ov) { close(); return; }
    const k = e.target.closest('[data-o]'); if (!k) return; const o = k.dataset.o;
    if (o === 'x') close();
    else if (o === 'give') { gal.querySelectorAll('video').forEach(x => x.pause()); M.give({ kind: 'producto', id: p.id, title: `${p.name} · ${fx(p.price)}`, img: p.photo_url }); }
    else if (o === 'go') gal.scrollTo({ left: +k.dataset.i * gal.clientWidth, behavior: 'smooth' });
    else if (o === 'plus' || o === 'minus') { addToCart(p.id, o === 'plus' ? 1 : -1); ov.querySelector('.vpov-f').innerHTML = qtyHTML(); if (o === 'plus') toast('Agregado a tu pedido 🛒', 'ok'); }
    else if (o === 'cart') { close(); const c = document.querySelector('[data-a=vcheckout]'); if (c) c.click(); else { st.checkout = true; st.coStep = 'cart'; rr(); } }
  });
  document.body.appendChild(ov);
}
// Fotos y videos extra en el formulario del producto
const VMAX = 7.4;
const vidLen = file => new Promise(res => { const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
  const u = URL.createObjectURL(file); v.onloadedmetadata = () => { const d = v.duration; URL.revokeObjectURL(u); res(isFinite(d) ? d : 999); }; v.onerror = () => { URL.revokeObjectURL(u); res(-1); }; v.src = u; });
// Historias de los negocios (historias.js)
const goShop = async (id, prod) => { st.tab = 'shop'; st.mall = null; if (S.view !== 'v') { st.biz = null; st.checkout = false; M.goView('v'); } await openBiz(id); if (prod && st.biz && st.biz.id === id) openProd(prod); };
const H = window.MGH ? window.MGH({ ...M, st, rr, logoIn, isFull, vidLen, waLink, goShop }) : null;
function pmHTML() {
  const L = st.pm || [], ni = L.filter(m => m.t === 'img').length, nv = L.filter(m => m.t === 'vid').length;
  return `<div class="vpm" id="vpm"><b>📸 Más fotos y videos <small class="mut">(opcional)</small></b>
    <div class="vpm-g">${L.map((m, i) => `<div class="vpm-it">${m.t === 'vid' ? `<video src="${esc(m.prev || m.u)}" muted playsinline preload="metadata"></video><span class="vpm-tag">🎬 ${m.d ? Math.round(m.d) + ' s' : 'video'}</span>` : `<img src="${esc(m.prev || m.u)}" alt="">`}<button type="button" class="vpm-x" data-a="vpmrm" data-v="${i}" aria-label="Quitar">✕</button></div>`).join('')}</div>
    <div class="row wrap2">${ni < 5 ? '<label class="btn3 file">📷 Agregar fotos<input type="file" accept="image/*" multiple data-vpm="img"></label>' : ''}${nv < 2 ? '<label class="btn3 file">🎬 Agregar video<input type="file" accept="video/*" data-vpm="vid"></label>' : ''}</div>
    <p class="note small">🎬 Puedes añadir <b>hasta 2 videos de máximo 7 segundos</b> cada uno, y hasta 5 fotos más. Graba el producto de cerca y con buena luz.</p></div>`;
}
const pmRedraw = () => { const x = $('#vpm'); if (x) x.outerHTML = pmHTML(); };
function prodCard(p, own) {
  const q = cart.biz === st.biz.id ? cart.items[p.id] || 0 : 0;
  const off = p.old_price && +p.old_price > +p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const hide = st.bq.trim() && !norm(p.name + ' ' + (p.description || '') + ' ' + (p.section || '')).includes(norm(st.bq).trim());
  return `<div class="vprod2 vp3${p.available ? '' : ' off'}" id="vp-${p.id}" data-n="${esc(norm(p.name + ' ' + (p.description || '') + ' ' + (p.section || '')))}"${hide ? ' hidden' : ''}><button type="button" class="vp-img" data-a="vpview" data-v="${p.id}" aria-label="Ver ${esc(p.name)}">${p.photo_url ? `<img src="${esc(tn(p.photo_url))}" alt="" loading="lazy" decoding="async">` : `<span class="vp3-n c-${st.biz.category}" aria-hidden="true">${MGK(st.biz.category, 44)}</span>`}${mediaBadge(p)}${off ? `<span class="vp3-o">-${off}%</span>` : ''}</button>
    ${own ? '' : !p.available ? '<span class="vp3-x">Agotado</span>' : q ? `<div class="vqty vp3-q"><button type="button" data-a="vminus" data-v="${p.id}" aria-label="Quitar uno">−</button><b>${q}</b><button type="button" data-a="vplus" data-v="${p.id}" aria-label="Agregar uno">+</button></div>` : `<button type="button" class="vp3-a" data-a="vplus" data-v="${p.id}" aria-label="Agregar ${esc(p.name)}">+</button>`}
    <div class="vptx"><span class="vprice"><b>${fx(p.price)}</b>${off ? ` <s>${fx(p.old_price)}</s>` : ''}<span class="mut small">${bsf(p.price, rate())}</span></span><button type="button" class="vp-n linkish" data-a="vpview" data-v="${p.id}">${esc(p.name)}</button>${p.description ? `<small>${esc(p.description)}</small>` : ''}</div></div>`;
}
// La tarjeta grande que abre «Arma tu helado»
const helCard = p => `<button type="button" class="hel-c${p.available ? '' : ' off'}" id="vp-${p.id}" data-a="vpview" data-v="${p.id}" ${p.available ? '' : 'disabled'}><img src="helado/vaso.webp" alt="" width="150" height="196"><span><b>${esc(p.name)}</b><small>${p.available ? 'Escoge tus sabores y míralo caer' : 'Agotado por ahora'}</small><em>Desde ${fx(p.price)}</em></span></button>`;
function sectionsHTML(all, own) {
  const list = all.filter(p => !p.opts), hel = st.bq.trim() ? '' : all.filter(p => p.opts).map(helCard).join('');
  return hel + prodSecs(list, own);
}
function prodSecs(list, own) {
  const groups = new Map();
  for (const p of list) { const k = p.section || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  return [...groups].map(([k, ps], i) => `${k ? `<h3 class="vsech" id="vsec-${i}"${st.bq.trim() ? ' hidden' : ''}>${esc(k)}</h3>` : ''}<div class="vprods">${ps.map(p => prodCard(p, own)).join('')}</div>`).join('');
}
function bizHTML() {
  const b = st.biz, full = isFull(b), own = st.mine && st.mine.id === b.id;
  const mall = b.mall_id && st.list.find(x => x.id === b.mall_id);
  const hrs = hoursText(b);
  const tab = full ? st.bTab : 'info';
  let h = `<div class="vbhead">${noCover(b) ? `<div class="vcover2 ph" aria-hidden="true">${window.MGPC.html(b)}</div>` : `<img class="vcover2" src="${esc(b.cover_url)}" alt="">`}
    <button type="button" class="vback2" data-a="vback" aria-label="Volver"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></button>
    <div class="card vinfo"><div class="vtop"><span class="vlogo xl round">${logoIn(b)}</span><div><h2>${esc(b.name)}</h2>
      ${lvBadge(b)}${b.rating_count ? `<p class="small vb-r">${stars(b)} calificaciones</p>` : ''}
      <p class="mut small">${b.address ? '📍 ' + esc(b.address) : CAT[b.category] ? CAT[b.category].join(' ') : ''}${hrs ? ' · 🕒 ' + esc(hrs) : ''}</p>
      <p class="vtags">${openBadge(b)}${full ? b.delivery && b.lat != null ? '<span class="badge">🏍️ Delivery</span>' : '<span class="badge w">🏪 Solo retiro en tienda</span>' : ''}${full && b.zelle_id ? ZL_TAG : ''}${featured(b) ? '<span class="badge w">⭐ Destacado</span>' : ''}</p></div></div>
    <div class="row">${b.phone ? `<a class="btn acc" href="${waLink(b.phone, `Hola, te escribo desde la Vitrina VillaGo.`)}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ''}${b.lat != null && !b.demo ? '<button type="button" class="btn3 out" data-a="vride">🛵 Llévame</button>' : ''}</div></div></div>
    ${full ? `<div class="vbtabs" role="tablist"><button type="button" role="tab" data-a="vbtab" data-v="prod" aria-selected="${tab === 'prod'}">Productos</button><button type="button" role="tab" data-a="vbtab" data-v="info" aria-selected="${tab === 'info'}">Información</button></div>` : ''}`;
  if (tab === 'info') {
    h += `<div class="card vinfo2">${b.description ? `<p>${esc(b.description)}</p>` : ''}
      <p class="small">${CAT[b.category] ? CAT[b.category].join(' ') : ''}${mall ? ` · <button type="button" class="linkbtn" data-a="vmall" data-v="${mall.id}">${esc(mall.name)}</button>` : ''}</p>
      ${b.address ? `<p class="small">📍 ${esc(b.address)}</p>` : ''}${hrs ? `<p class="small">🕒 ${esc(hrs)}</p>` : ''}
      <div class="row wrap2">${b.phone ? `<a class="btn3" href="tel:${esc(b.phone)}">📞 Llamar</a>` : ''}
      ${b.instagram ? `<a class="btn3" href="https://instagram.com/${esc(b.instagram)}" target="_blank" rel="noopener">Instagram</a>` : ''}
      ${b.catalog_url ? `<a class="btn3" href="${esc(b.catalog_url)}" target="_blank" rel="noopener">Catálogo</a>` : ''}</div></div>${testiRow(st.bTesti, '💬 Opiniones de clientes')}${viewsCard(b)}`;
  }
  if (full && tab === 'prod') {
    const ps = st.products;
    if (b.closed_now) h += '<p class="note">El negocio está cerrado ahora. Puedes ver el catálogo y pedir cuando abra.</p>';
    else if (isOpen(b) === false) h += `<p class="note">🌙 Cerrado a esta hora. <b>${opensTxt(b)}</b>${b.pickup ? ' Puedes dejar tu pedido para retirar y lo confirman al abrir.' : ''}</p>`;
    const secs = [...new Set(ps.map(p => p.section || ''))];
    if (ps.length > 8 || secs.filter(Boolean).length > 1) h += `<div class="vpnav">${ps.length > 8 ? `<div class="hsearch vsearch"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="vbq" type="search" value="${esc(st.bq)}" placeholder="Buscar en ${esc(b.name)}" aria-label="Buscar productos" autocomplete="off"></div>` : ''}
      ${secs.filter(Boolean).length > 1 ? `<div class="vsecs">${secs.map((x, i) => x ? `<button type="button" class="chip" data-a="vsec" data-v="${i}">${esc(x)}</button>` : '').join('')}</div>` : ''}</div>`;
    h += ps.length ? sectionsHTML(ps, own) + '<p class="mut" id="vbqnone" hidden>No hay productos con ese nombre.</p>' : '<p class="mut">Este negocio todavía no tiene productos en su catálogo.</p>';
    if (b.demo) h += '<div class="card soft"><p class="small"><b>🔒 Vitrina de ejemplo.</b> Solo aparece en tu cuenta. Los pedidos que hagas aquí no son reales.</p><button type="button" class="btn2" data-a="vdemoown">🏪 Ver el lado de la heladería</button></div>';
    const n = cartCount();
    if (n && !own) h += `<div class="vcart"><button type="button" class="btn" data-a="vcheckout"><span>Ver mi pedido · ${n} producto${n === 1 ? '' : 's'}</span><b>${fx(cartTotal())}</b></button></div>`;
  } else if (!full) {
    h += `<div class="card soft"><p style="font-weight:600">Este negocio aún no recibe pedidos en la app</p>
      <p class="small">${b.lat != null ? 'Igual te lo buscamos: pide un envío VillaGo y el repartidor pasa por allá.' : 'Escríbele directamente para pedir.'}</p>
      ${b.lat != null ? '<button type="button" class="btn2" data-a="vbuy">Mándame a buscar algo aquí</button>' : ''}</div>`;
    if (b.source_note && !b.owner_id) h += `<p class="mut small">${esc(b.source_note)}</p>${claimBtn(b)}`;
  }
  return h;
}
function claimBtn(b) {
  const w = set().mg_whatsapp, tg = M.tgUrl();
  if (st.mine) return '';
  if (tg) return `<a class="btn3" href="${tg}" target="_blank" rel="noopener">${M.TG} ¿Es tu negocio? Reclámalo por Telegram</a>`;
  return w ? `<a class="btn3" href="${waLink(w, `Hola VillaGo, quiero reclamar mi negocio "${b.name}" en la Vitrina.`)}" target="_blank" rel="noopener">¿Es tu negocio? Reclámalo</a>`
    : '<button type="button" class="btn3" data-a="vtab" data-v="mine">¿Es tu negocio? Regístralo y lo unimos</button>';
}

/* ---------- Pedido (carrito) ---------- */
// Sugerencia honesta: productos reales y baratos de la misma tienda que aún no están en el carrito
function addonsHTML(sub) {
  const inCart = new Set(cartLines().map(l => l.p.id));
  const L = st.products.filter(p => p.available && !p.opts && !p.pick && !inCart.has(p.id) && +p.price > 0 && +p.price <= Math.max(3, sub * 0.3)).sort((a, b) => a.price - b.price).slice(0, 3);
  if (!L.length) return '';
  return `<div class="vaddon"><b>¿Le sumas algo?</b><div class="va-row">${L.map(p => `<button type="button" class="va-it" data-a="vplus" data-v="${p.id}"><span class="vp-img sm">${p.photo_url ? `<img src="${esc(p.photo_url)}" alt="" loading="lazy">` : '<span aria-hidden="true">🛍️</span>'}</span><span><small>${esc(p.name)}</small><b>+ ${fx(p.price)}</b></span></button>`).join('')}</div></div>`;
}
function checkoutHTML() {
  const b = st.biz, L = cartLines(), sub = cartTotal();
  if (!L.length) { st.checkout = false; return bizHTML(); }
  const del = st.ful === 'delivery';
  const canDel = b.delivery && b.lat != null, canPick = b.pickup;
  if (!canDel && del) st.ful = 'retiro';
  if (st.veh === 'moto' && vNoMoto(b)) st.veh = 'carro';
  if (!canPick && !del) st.ful = 'delivery';
  const pm = pmOf(b), zl = zelleOf(b), q = st.quote, step = st.coStep === 'pay' ? 'pay' : 'cart';
  if ((st.pay === 'pago_movil' && !pm) || (st.pay === 'zelle' && !zl)) st.pay = 'efectivo_usd';
  const n = cartCount(), dTot = st.ful === 'delivery' && st.dest && q ? +q.total : null;
  const stepper = `<div class="costep" aria-label="Paso ${step === 'cart' ? 1 : 2} de 2"><span class="${step === 'cart' ? 'on' : 'ok'}"><b>${step === 'cart' ? '1' : '✓'}</b>Carrito</span><i></i><span class="${step === 'pay' ? 'on' : ''}"><b>2</b>Entrega y pago</span></div>`;
  const store = `<div class="costore"><span class="vlogo">${logoIn(b)}</span><div><small>Tu pedido en</small><b>${esc(b.name)}</b></div></div>`;
  const summary = `<div class="cosum"><div><span>Productos (${n})</span><b>${fx(sub)}</b></div>
    ${st.ful === 'delivery' ? `<div><span>Delivery${q && +q.discount ? ' <small class="ok">con cupón</small>' : ''}</span><b>${dTot != null ? fx(dTot) : step === 'cart' ? '<small class="mut">Se calcula en el paso 2</small>' : '<small class="mut">Ubica la entrega</small>'}</b></div>` : '<div><span>Retiro en tienda</span><b>Gratis</b></div>'}
    ${st.ful === 'delivery' && dTot != null ? `<div class="tot"><span>🏪 Le pagas a la tienda</span><b>${fx(sub)}</b></div>
    <div class="mut"><span>En bolívares</span><span>${bsf(sub, rate())}</span></div>
    <div class="tot"><span>🏍️ Le pagas al conductor al recibir</span><b>${fx(dTot)}</b></div>
    <p class="note small">⚠️ Son dos pagos separados. A la tienda solo le pagas los productos; el delivery se lo pagas al conductor cuando te entregue.</p>`
    : `<div class="tot"><span>Total</span><b>${fx(sub + (dTot || 0))}</b></div>
    <div class="mut"><span>En bolívares</span><span>${bsf(sub + (dTot || 0), rate())}</span></div>`}</div>`;
  if (step === 'cart') {
    return `<button type="button" class="linkbtn" data-a="vnocheck">← Seguir comprando</button>${stepper}
      <div class="cohead"><h2>Tu carrito</h2><button type="button" class="linkbtn" data-a="vempty" style="color:var(--bad)">Vaciar</button></div>${store}
      <div class="colist">${L.map(({ p, q: c }) => `<div class="coitem"><span class="vp-img sm">${p.mix ? '<img src="helado/vaso.webp" alt="">' : p.photo_url ? `<img src="${esc(p.photo_url)}" alt="" loading="lazy">` : `<span aria-hidden="true">${CAT[b.category] ? CAT[b.category][0] : '🛍️'}</span>`}</span>
        <div class="coi-t"><b>${esc(p.name)}</b>${p.mix ? mixInfo(p.mix) : ''}<small>${fx(p.price)} c/u</small>
        <div class="vp-row"><div class="vqty"><button type="button" data-a="vminus" data-v="${p.id}" aria-label="Quitar uno">−</button><b>${c}</b><button type="button" data-a="vplus" data-v="${p.id}" aria-label="Agregar uno">+</button></div><b class="coi-p">${fx(c * p.price)}</b></div></div></div>`).join('')}</div>
      ${coneHTML()}
      ${addonsHTML(sub)}
      ${!canDel ? '<p class="note small">🏪 Esta tienda no hace delivery: retiras tu pedido en el local.</p>' : ''}
      ${summary}
      <button type="button" class="btn acc" data-a="vstep" data-v="pay">Continuar · ${canDel ? 'Entrega y pago' : 'Métodos de pago'}</button>`;
  }
  const PICO = { efectivo_usd: '💵', efectivo_bs: '💴', pago_movil: '📱', zelle: '🏦' };
  const PSUB = { efectivo_usd: st.ful === 'delivery' ? 'Le pagas al repartidor al recibir' : 'Pagas al retirar', efectivo_bs: st.ful === 'delivery' ? 'Le pagas al repartidor al recibir' : 'Pagas al retirar', pago_movil: 'Envía la captura del pago', zelle: 'Envía la captura y el nombre del titular' };
  let h = `<button type="button" class="bkbtn" data-a="vstep" data-v="cart">Volver al carrito</button>${stepper}${store}
    <h3>¿Cómo lo recibes?</h3><div class="chips">
      ${canDel ? `<button type="button" class="chip" data-a="vful" data-v="delivery" aria-pressed="${st.ful === 'delivery'}">🏍️ Delivery VillaGo</button>` : ''}
      ${canPick ? `<button type="button" class="chip" data-a="vful" data-v="retiro" aria-pressed="${st.ful === 'retiro'}">🏪 Lo retiro en la tienda</button>` : ''}</div>`;
  if (st.ful === 'delivery') {
    h += `<div class="card soft"><div class="row between"><p style="font-weight:600">¿A dónde te lo llevamos?</p><button type="button" class="btn3" data-a="vgps" style="flex:none">${st.dest ? '✓ Ubicado' : '📍 Usar mi ubicación'}</button></div>
      <button type="button" class="btn2 vmapbtn" data-a="vmapdest">🗺️ ${st.dest ? 'Ver o corregir el punto en el mapa' : 'Marcar en el mapa dónde lo entregamos'}</button>
      ${st.dest ? `<p class="ok small">✓ Punto de entrega marcado. Si es para otra persona (por ejemplo, si pagas desde afuera), márcalo en el mapa.</p>` : ''}
      <label>Dirección o referencia<input data-vf="destLabel" value="${esc(st.destLabel)}" maxlength="120" required placeholder="Ej. Barrio El Carmen, casa azul frente a la cancha"></label>
      <div class="chips">${['moto', 'carro'].map(v => `<button type="button" class="chip" data-a="vveh" data-v="${v}" aria-pressed="${st.veh === v}" ${v === 'moto' && vNoMoto(b) ? 'disabled' : ''}>${VEH[v]}</button>`).join('')}</div>
      ${vNoMoto(b) ? `<p class="small">🚗 ${NOMOTO.replace('servicio', 'delivery')}</p>` : ''}
      <p class="small">${st.dest ? (q ? `Delivery: ${+q.discount ? `<s class="mut">${fx(q.price)}</s> ` : ''}<b>${fx(q.total)}</b> (${bsf(q.total, q.bs_rate || rate())}) · ${Number(q.distance_km).toFixed(1).replace('.', ',')} km. Se lo pagas al conductor al recibir.` : 'Calculando el delivery…') : 'Toca “Usar mi ubicación” para calcular el delivery.'}</p>
      ${vCupHTML()}
      <label>Le pagas el delivery al conductor con<select data-vf="dpay">${Object.entries(PAY).filter(([k]) => k !== 'zelle').map(([k, n]) => `<option value="${k}" ${st.dpay === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>`;
  }
  h += `<h3>Métodos de pago</h3><p class="mut small" style="margin-top:-12px">¿Cómo le pagas los productos a ${esc(b.name)}?</p>
    <div class="paylist" role="radiogroup" aria-label="Método de pago">${Object.entries(PAY).filter(([k]) => (k !== 'pago_movil' || pm) && (k !== 'zelle' || zl)).map(([k, nm]) => `<button type="button" class="payopt" role="radio" data-a="vpay" data-v="${k}" aria-checked="${st.pay === k}"><span class="po-ico" aria-hidden="true">${PICO[k] || '💳'}</span><span class="po-t"><b>${nm}</b><small>${PSUB[k] || ''}</small></span><span class="po-r" aria-hidden="true"></span></button>`).join('')}</div>`;
  if (st.pay === 'pago_movil' && pm) h += pmBox(`Pago Móvil de ${esc(b.name)}`, pm, sub, rate(), '<p class="mut small"><b>No pagues todavía.</b> Primero la tienda confirma que lo tiene; ahí te avisamos y tienes 15 minutos para pagar y mandar la captura.</p>');
  else if (st.pay === 'zelle' && zl) h += zelleBox(`Zelle de ${esc(b.name)}`, zl, sub, '<p class="mut small"><b>No pagues todavía.</b> Primero la tienda confirma que lo tiene; ahí te avisamos y tienes 15 minutos para pagar y mandar la captura con el nombre del titular.</p>');
  else if (st.pay !== 'pago_movil' && st.pay !== 'zelle') h += `<p class="mut small">${st.ful === 'delivery' ? 'El repartidor paga los productos en el negocio y tú se los pagas al recibir, junto con el delivery.' : 'Pagas al retirar en la tienda.'}</p>`;
  h += `<label>Tu teléfono (para que el negocio te contacte)<input data-vf="phone" type="tel" value="${esc(st.phone || (S.profile && S.profile.phone) || '')}" maxlength="14" placeholder="0414-1234567"></label>
    <label>Notas (opcional)<input data-vf="notes" value="${esc(st.notes)}" maxlength="200" placeholder="Ej. Sin cebolla, talla M, tocar el timbre"></label>
    ${summary}
    ${st.ful !== 'delivery' && isOpen(b) === false ? `<p class="note small">🌙 La tienda está cerrada a esta hora. ${opensTxt(b)} Ahí confirma tu pedido.</p>` : ''}${st.ful === 'delivery' ? coneHTML() || coDrvHTML(b) : `<button type="button" class="btn" data-a="vorder" ${st.busy ? 'disabled' : ''}>Hacer pedido</button>`}
    <p class="mut small">${st.ful === 'delivery' ? 'Cuando el conductor acepte, la tienda confirma tu pedido. Al estar listo, el conductor lo recoge y te lo lleva.' : 'El negocio confirma tu pedido. Te avisamos cuando esté listo.'}</p>`;
  const G = gcOn() && M.gc().teaser ? M.gc().teaser() : [];
  if (G.length) h += `<div class="promo gcco"><div class="promo-h"><div><h3>Aprovecha y lleva 🎁</h3><p class="mut small">Gift cards pagando en bolívares. Tu código llega aquí en minutos.</p></div></div>
    <div class="vnew">${G.map(p => `<button type="button" class="vnewit gcteas" data-a="vgcp" data-v="${p.id}"><span class="vn-img">${p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy" decoding="async">` : `<span aria-hidden="true">${esc(p.emoji || '🎁')}</span>`}</span><b>${esc(p.brand)} ${esc(p.label)}</b><span class="vn-p">${M.gc().bs(p.price_bs)}</span><small>Gift card</small></button>`).join('')}</div></div>`;
  return h;
}
let quoteT = 0;
// Al elegir delivery, busca la ubicación sola (si falla, queda el botón)
let autoLocBusy = false;
async function autoLoc() {
  if (autoLocBusy || st.dest || st.ful !== 'delivery' || !st.checkout || st.coStep !== 'pay') return;
  autoLocBusy = true;
  try {
    st.dest = await locate(); rr(); requoteDel();
    if (!st.destLabel && M.reverseName) { const n = await M.reverseName(st.dest); if (n && !st.destLabel) { st.destLabel = n; rr(); } }
  } catch (err) { /* sin permiso: usa el botón */ }
  autoLocBusy = false;
}
function bqApply() {
  const q = norm(st.bq).trim();
  panel.querySelectorAll('.vprod2[data-n]').forEach(c => { c.hidden = !!q && !c.dataset.n.includes(q); });
  panel.querySelectorAll('.vsech').forEach(x => { x.hidden = !!q; });
  const none = $('#vbqnone'); if (none) none.hidden = !q || !!panel.querySelector('.vprod2[data-n]:not([hidden])');
}
const vNoMoto = b => !!(b && st.dest && !motoOk(b.lat != null ? [b.lat, b.lng] : null, st.dest));
// Cupones propios que sirven para el delivery (de la ruleta o de los VillaPuntos)
const vCups = () => ((S.rw && S.rw.coupons) || []).filter(c => c.service !== 'viaje' && (c.vehicle === 'all' || c.vehicle === st.veh));
function vCupHTML() {
  const L = vCups(); if (!L.length && !st.code) return '';
  const off = c => c.type === 'pct' ? (+c.value === 100 ? 'Gratis' : Number(c.value) + '%') : fx(c.value);
  return `<div><p class="small" style="font-weight:600">🎟️ Usa un cupón en el delivery</p><div class="chips">
    <button type="button" class="chip" data-a="vcup" data-v="" aria-pressed="${!st.code}">Sin cupón</button>
    ${L.map(c => `<button type="button" class="chip" data-a="vcup" data-v="${esc(c.code)}" aria-pressed="${st.code === c.code}"><b>${esc(off(c))}</b> · ${esc(c.title)}</button>`).join('')}</div>
    ${st.code && st.quote && +st.quote.discount ? `<p class="ok">Ahorras ${fx(st.quote.discount)} en el delivery</p>` : ''}</div>`;
}
function requoteDel() {
  clearTimeout(quoteT); st.quote = null;
  const b = st.biz; if (b && b.demo) { demoQuote(); return; }
  if (!b || !st.dest || b.lat == null) return;
  if (st.veh === 'moto' && vNoMoto(b)) st.veh = 'carro';
  quoteT = setTimeout(async () => {
    const { data, error } = await sb.rpc('quote_trip', { p_vehicle: st.veh, p_origin_lat: b.lat, p_origin_lng: b.lng, p_dest_lat: st.dest[0], p_dest_lng: st.dest[1], p_code: st.code || null, p_service: 'envio' });
    if (error) { toastErr(error); return; }
    if (st.code && data.coupon_error) { toast(data.coupon_error, 'err'); st.code = ''; }
    st.quote = data; if (st.checkout) rr();
  }, 200);
}
function coDrvHTML(b) {
  if (b.demo) return '<div class="card soft vcodrv"><h3>🏍️ Tu conductor</h3><p class="mut small">Aquí el cliente ve los conductores conectados cerca de la tienda. Como es un ejemplo, no se le avisa a nadie.</p><button type="button" class="btn" data-a="vorder" data-v="">Hacer pedido de ejemplo</button></div>';
  if (isOpen(b) === false) return `<div class="card soft vcodrv"><h3>🌙 ${esc(b.name)} está cerrado a esta hora</h3><p>${opensTxt(b)} El delivery se pide con la tienda abierta, para que no pierdas tiempo ni dinero.</p><p class="mut small">Tu carrito se queda guardado.${b.pickup ? ' También puedes elegir “Lo retiro en la tienda” y dejar el pedido listo desde ya.' : ''}</p></div>`;
  const ok = !!st.dest && !!st.quote, dis = st.busy || !ok ? 'disabled' : '';
  let near = '';
  if (true && ok && b.lat != null) {
    const k = b.id + '|' + st.veh;
    if (st.coNearK !== k || Date.now() - (st.coNearAt || 0) > 30000) {
      st.coNearK = k; st.coNearAt = Date.now();
      Promise.all([sb.rpc('nearby_drivers', { p_vehicle: st.veh, p_lat: b.lat, p_lng: b.lng }), sb.rpc('store_driver_card', { p_business: b.id, p_vehicle: st.veh })]).then(([n, o]) => {
        st.coOwn = o.data || null; st.coNear = (n.data || []).filter(d => !st.coOwn || d.id !== st.coOwn.id); if (st.checkout) rr(); });
    }
    const L = st.coNear;
    near = L == null ? '<p class="mut small">Buscando conductores cerca de la tienda…</p>' : L.length ? `<p class="small" style="font-weight:600">Cerca de ${esc(b.name)}:</p>` + L.slice(0, 5).map(d => `<button type="button" class="nopt" data-a="vorder" data-v="${esc(d.id)}" ${dis}>
      <span class="nph${d.photo ? ' ph' : ''}">${d.photo ? `<img src="${esc(d.photo)}" alt="" loading="lazy" decoding="async">` : st.veh === 'carro' ? '🚗' : '🏍️'}</span>
      <span class="nt"><b>${esc(d.name || 'Conductor')}</b><small>${esc(d.vehicle_desc || '')}</small><small>Placa ${esc(d.plate || '')} · ★ ${Number(d.rating || 5).toFixed(1).replace('.', ',')}</small></span>
      <em>a ${d.min} min</em></button>`).join('') + '<p class="mut small">Al que elijas le llega el aviso primero y tiene 90 segundos para aceptar; si no, pasa a todos.</p>' : '<p class="mut small">No hay conductores conectados cerca ahora. Toca “Pedir conductor” y le avisamos a todos.</p>';
  }
  if (ok && st.coNear && st.coOwn) near = `<button type="button" class="nopt own" data-a="vorder" data-v="${esc(st.coOwn.id)}" ${dis}><span class="nph${st.coOwn.photo ? ' ph' : ''}">${st.coOwn.photo ? `<img src="${esc(st.coOwn.photo)}" alt="" loading="lazy" decoding="async">` : st.veh === 'carro' ? '🚗' : '🏍️'}</span>
      <span class="nt"><b>${esc(st.coOwn.name || 'Repartidor')}</b><small>🏪 Repartidor de ${esc(b.name)}</small><small>Placa ${esc(st.coOwn.plate || '')} · ★ ${Number(st.coOwn.rating || 5).toFixed(1).replace('.', ',')}</small></span><em>de la tienda</em></button>` + (st.coNear.length ? near : '<p class="mut small">Tiene 90 segundos para aceptar; si no, les avisamos a todos.</p>');
  return `<div class="card soft vcodrv"><h3>🏍️ Tu conductor</h3>
    <p class="mut small">Primero aseguramos tu delivery. Cuando el conductor acepte, le pagas los productos a la tienda y ella empieza a prepararlo.</p>
    ${!ok ? '<p class="small">Ubica la entrega arriba para ver los conductores.</p>' : near}
    <button type="button" class="btn" data-a="vorder" data-v="" ${dis}>📣 Pedir conductor</button></div>`;
}
async function placeOrder(drv) {
  const b = st.biz, L = cartLines();
  if (coneLines().length) { toast('La barquilla no va por delivery. Cámbiala a vaso o retírala en la tienda.', 'err'); return; }
  const phone = normPhone(st.phone || (S.profile && S.profile.phone));
  if (phone && !/^04\d{9}$/.test(phone)) { toast('Escribe tu teléfono como 0414-1234567.', 'err'); return; }
  if (st.ful === 'delivery') {
    if (!st.dest) { toast('Toca “Usar mi ubicación” para saber a dónde llevarlo.', 'err'); return; }
    if (st.destLabel.trim().length < 3) { toast('Escribe una dirección o referencia para el repartidor.', 'err'); const i = panel.querySelector('[data-vf=destLabel]'); if (i) i.focus(); return; }
  }
  if (b.demo) { demoOrder(L); return; }
  st.busy = true; rr();
  const { data, error } = await sb.rpc('place_order', {
    p_business: b.id, p_items: L.map(l => l.sel ? { id: l.pid, qty: l.q, sel: l.sel } : { id: l.p.id, qty: l.q }), p_fulfillment: st.ful, p_vehicle: st.veh,
    p_dest_lat: st.dest ? st.dest[0] : null, p_dest_lng: st.dest ? st.dest[1] : null, p_dest_label: st.destLabel || null,
    p_phone: phone || null, p_pay: st.pay, p_delivery_pay: st.ful === 'delivery' ? st.dpay : null, p_notes: st.notes || null,
    p_code: st.ful === 'delivery' && st.code ? st.code : null
  });
  if (error) { st.busy = false; toastErr(error); if (L.some(l => l.sel)) await openBiz(b.id, true); rr(); return; }
  if (st.ful === 'delivery') {
    const r = await sb.rpc('order_find_driver', { p_order: data, p_driver: drv || null });
    if (r.error) { await sb.rpc('cancel_order', { p_order: data }); st.busy = false; toastErr(r.error); rr(); return; }
  }
  st.busy = false;
  sfx('ok'); toast(st.ful === 'delivery' ? `¡Pedido #${data} hecho! Buscando tu conductor…` : `¡Pedido #${data} enviado! Te avisamos cuando ${b.name} lo confirme.`, 'ok');
  if (!S.pushOn && M.push) M.push('quiet');
  cart = { biz: null, items: {} }; saveCart(); st.checkout = false; st.notes = '';
  if (st.code) { if (S.code === st.code) S.code = S.codeInput = ''; st.code = ''; }
  st.tab = 'orders'; goTop(); await loadOrders(); rr();
}

/* ---------- Mis pedidos ---------- */
function itemsHTML(o) {
  return `<ul class="vitems">${(o.order_items || []).map(i => `<li><b>${i.qty}×</b> ${i.opts && i.opts.t && Array.isArray(i.opts.f) ? `${esc(i.opts.t)} <span class="mut">${fx(i.price * i.qty)}</span>${mixInfo({ f: i.opts.f, x: [i.opts.s ? 'Sirope de ' + i.opts.s[0] : '', ...(i.opts.x || [])].filter(Boolean), who: i.opts.who })}</li>` : `${esc(i.name)} <span class="mut">${fx(i.price * i.qty)}</span></li>`}`).join('')}</ul>`;
}
const CWHY = ['La tienda no responde', 'Está tardando mucho', 'Me equivoqué', 'Cambié de opinión'];
// Barra de seguimiento: en qué paso va el pedido
function trackHTML(o) {
  if (!OPEN.includes(o.status)) return '';
  const del = o.fulfillment === 'delivery', L = del ? ['Conductor', 'Tienda', 'Preparando', 'En camino'] : ['Tienda', 'Preparando', 'Listo'];
  const i = del ? { nuevo: hasDrv(o) ? 1 : 0, aceptado: 2, listo: 2, en_camino: 3 }[o.status] : { nuevo: 0, aceptado: 1, listo: 2 }[o.status];
  if (o.pay_first) { const L2 = del ? ['Conductor', 'Tienda', 'Pago', 'Preparan', 'En camino'] : ['Tienda', 'Pago', 'Preparan', 'Listo'], k0 = del ? 1 : 0, j = o.status === 'nuevo' ? (del && !hasDrv(o) ? 0 : k0) : payLock(o) ? k0 + 1 : o.status === 'en_camino' || (!del && o.status === 'listo') ? k0 + 3 : k0 + 2;
    return `<ol class="vtrk pf" aria-label="Paso ${j + 1} de ${L2.length}: ${L2[j]}">${L2.map((t, k) => `<li class="${k < j ? 'ok' : k === j ? 'on' : ''}"><i aria-hidden="true">${k < j ? '✓' : k + 1}</i><span>${t}</span></li>`).join('')}</ol>`; }
  return `<ol class="vtrk" aria-label="Paso ${i + 1} de ${L.length}: ${L[i]}">${L.map((t, k) => `<li class="${k < i ? 'ok' : k === i ? 'on' : ''}"><i aria-hidden="true">${k < i ? '✓' : k + 1}</i><span>${t}</span></li>`).join('')}</ol>`;
}
// Pago antes de preparar (Zelle y Pago Móvil): la tienda confirma, el cliente paga, la tienda ve el dinero y ahí sale el conductor
const payLock = o => !!o.pay_first && o.pay_status !== 'confirmado' && ['nuevo', 'aceptado'].includes(o.status);
const canX = o => o.status === 'nuevo' || (payLock(o) && o.pay_status !== 'reportado'); // puede cancelar mientras no haya avisado que pagó
const PAYMIN = 15, dueS = o => Math.max(0, Math.round((new Date(o.pay_due) - Date.now()) / 1000)), mmss = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
const ring = o => { const n = dueS(o); return `<span class="pring${n < 120 ? ' low' : ''}" data-due="${esc(o.pay_due)}" style="--p:${Math.min(100, n / (PAYMIN * .6))}" role="timer" aria-label="Tiempo para pagar"><b>${mmss(n)}</b><small>min</small></span>`; };
setInterval(() => { if (!document.hidden) document.querySelectorAll('[data-due]').forEach(e => { const n = dueS({ pay_due: e.dataset.due }); e.style.setProperty('--p', Math.min(100, n / (PAYMIN * .6))); e.classList.toggle('low', n < 120); const b = e.querySelector('b'); if (b) b.textContent = mmss(n); }); }, 1000);
// Dibujo de la tienda: la insignia cambia según el momento (busca, escudo, listo)
const payArt = k => `<svg class="cpart ${k}" viewBox="0 0 120 104" aria-hidden="true"><ellipse cx="58" cy="97" rx="48" ry="5" fill="#000" opacity=".13"/><rect x="17" y="40" width="78" height="55" rx="6" fill="#FFEEE0"/><rect x="25" y="55" width="30" height="26" rx="4" fill="#BFD3E8"/><path d="M28 78l12-20h7L35 78z" fill="#fff" opacity=".6"/><rect x="63" y="55" width="24" height="40" rx="4" fill="#0F488A"/><circle cx="82" cy="76" r="2.200" fill="#FF8A1F"/><path d="M18 18h76l8 22H10z" fill="#FF8A1F"/><path d="M33.200 18h15.200L46.800 40H28.400zM63.600 18h15.200l4.800 22H65.200z" fill="#fff"/><path d="M10 40h18.400a9.200 9.200 0 0 1-18.400 0zM46.800 40h18.400a9.200 9.200 0 0 1-18.400 0zM83.600 40H102a9.200 9.200 0 0 1-18.400 0z" fill="#F0700F"/><path d="M28.400 40h18.400a9.200 9.200 0 0 1-18.400 0zM65.200 40h18.400a9.200 9.200 0 0 1-18.400 0z" fill="#F3F4F6"/>
  <g class="cpbag"><path d="M34 74h20l2 21H32z" fill="#F97316"/><path d="M39 76v-4a5 5 0 0 1 10 0v4" fill="none" stroke="#7C2D12" stroke-width="2"/><circle cx="40.500" cy="83" r="1.500" fill="#7C2D12"/><circle cx="47.500" cy="83" r="1.500" fill="#7C2D12"/><path d="M40.500 87q3.500 3.500 7 0" fill="none" stroke="#7C2D12" stroke-width="1.700" stroke-linecap="round"/></g>
  <g class="cpbdg">${k === 'look' ? '<circle cx="98" cy="66" r="13" fill="#fff" stroke="#0B4A8B" stroke-width="5"/><path d="M107 76l9 10" stroke="#0B4A8B" stroke-width="7" stroke-linecap="round"/>' : `<path d="M98 50l17 6v13c0 11-7 18-17 22-10-4-17-11-17-22V56z" fill="${k === 'ok' ? '#16A34A' : '#0B4A8B'}" stroke="#fff" stroke-width="3.500" stroke-linejoin="round"/>${k === 'wait' ? '<path d="M98 62v9l6 4" fill="none" stroke="#FF8A1F" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' : '<path d="M90 70l6 6 10-11" fill="none" stroke="#fff" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>'}`}</g></svg>`;
const cpHero = (k, ti, su, right) => `<div class="cphero"><div><b>${ti}</b><p>${su}</p></div>${right || payArt(k)}</div>`;
const SHLD = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5"/></svg>';
const sure = L => `<ul class="cpsure">${L.map(x => `<li>${SHLD}<span>${x}</span></li>`).join('')}</ul>`;
// El cliente paga en dos pantallas cortas: los datos y luego la captura
function payFirstHTML(o, b) {
  const zelle = o.pay_method === 'zelle', shop = esc(b.name || 'la tienda'), del = o.fulfillment === 'delivery', how = zelle ? 'Zelle' : 'Pago Móvil';
  if (o.pay_status === 'confirmado') return `<div class="cpay">${cpHero('ok', '¡Pago recibido!', `${shop} ya vio tu pago y está preparando tu pedido.`)}</div>`;
  if (!OPEN.includes(o.status)) return '';
  if (o.status === 'nuevo') return `<div class="cpay">${cpHero('look', 'Están buscando tu pedido', `${shop} está viendo si lo tiene. Te avisamos enseguida.`)}${sure(['<b>Todavía no pagues.</b> Así no pagas por algo que se agotó.'])}</div>`;
  if (o.pay_status === 'reportado') return `<div class="cpay">${cpHero('wait', '¡Ya casi es tuyo!', `${shop} está mirando que tu pago llegó.`)}<ol class="cpnext"><li class="d">Mandaste tu captura</li><li class="a">La tienda confirma el pago</li><li>${del ? 'Lo prepara y sale tu conductor' : 'Lo prepara para que lo retires'}</li></ol><button type="button" class="btn3" data-a="vproofv" data-v="${o.id}">Ver mi captura</button></div>`;
  const pm = zelle ? null : pmOf(b), zl = zelle ? zelleOf(b) : null, pr = st.proof[o.id], two = (st.payStep || {})[o.id] === 2;
  const row = (l, v, c) => `<button type="button" class="cprow" data-a="copy" data-v="${esc(c == null ? v : c)}" aria-label="Copiar ${l}: ${esc(v)}"><span><small>${l}</small><b>${esc(v)}</b></span><em>Copiar</em></button>`;
  const amt = zelle ? fx(o.subtotal) : bsf(o.subtotal, o.bs_rate), rawA = zelle ? (+o.subtotal).toFixed(2) : (o.subtotal * o.bs_rate).toFixed(2).replace('.', ',');
  let h = `<div class="cpay">${cpHero('', '¡Sí lo tienen!', `${shop} confirmó tu pedido. Págalo antes de que se acabe el tiempo.`, o.pay_due ? ring(o) : '')}
    ${o.pay_status === 'rechazado' ? `<p class="cpbad"><b>${shop} no encontró tu pago.</b> ${esc(o.pay_note || 'Revisa la captura')}</p>` : ''}
    <div class="cpst" role="img" aria-label="Paso ${two ? 2 : 1} de 2"><span class="${two ? 'd' : 'a'}">1 · Paga</span><span class="${two ? 'a' : ''}">2 · Captura</span></div>`;
  if (!pm && !zl) return h + `<p class="note small">Escríbele a la tienda para que te pase sus datos de ${how}.</p></div>`;
  if (!two) h += `<div class="cpamt"><small>Vas a pagar por ${how}</small><strong>${amt}</strong>${zelle ? '' : `<small>${fx(o.subtotal)}</small>`}</div>
      <p class="cptip">Toca cada dato y se copia solo:</p>
      <div class="cprows">${zl ? row('Correo o teléfono Zelle', zl.id) + row('A nombre de', zl.name) : row('Banco', pm.bank, pm.bank.slice(0, 4)) + row('Teléfono', phoneFmt(pm.phone), pm.phone) + row('Cédula', pm.id, pm.id.replace('-', ''))}${row('Monto exacto', amt, rawA)}</div>
      <button type="button" class="btn vbig" data-a="vpstep" data-v="${o.id}|2">Ya pagué, seguir</button>
      ${sure([`Le pagas directo a ${shop}, que ya confirmó que lo tiene.`, del ? 'Tu conductor ya está apartado. El delivery se lo pagas a él al recibir.' : 'Te avisamos cuando puedas pasar a retirarlo.'])}`;
  else h += `<label class="cpdrop${pr ? ' ok' : ''}">${pr ? `<img src="${pr.url}" alt="Tu captura"><span><b>¡Captura lista!</b><small>Toca para cambiarla</small></span>` : `<i aria-hidden="true"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3M12 15V4M7.500 8.500L12 4l4.500 4.500"/></svg></i><span><b>Elige la captura del pago</b><small>La pantalla donde dice que salió bien</small></span>`}<input type="file" accept="image/*" data-vproof="${o.id}"></label>
      ${zelle ? `<label>¿A nombre de quién está el Zelle que pagó?<input data-vholder="${o.id}" value="${esc(st.payHolder[o.id] || '')}" maxlength="80" autocomplete="name" placeholder="Nombre y apellido"></label>` : `<label>Últimos números de la referencia <small class="mut">(si los tienes)</small><input data-vref="${o.id}" value="${esc(st.payRef[o.id] || '')}" maxlength="40" inputmode="numeric" placeholder="Ej: 1234"></label>`}
      <button type="button" class="btn vbig" data-a="vpaid" data-v="${o.id}"${pr ? '' : ' aria-disabled="true"'}>Enviar a la tienda</button>
      <button type="button" class="linkbtn" data-a="vpstep" data-v="${o.id}|1">Ver los datos otra vez</button>
      ${sure(['Tu captura solo la ven la tienda y VillaGo.'])}`;
  return h + '</div>';
}
const ostOf = o => payLock(o) && o.status === 'aceptado' ? [o.pay_status === 'reportado' ? 'Revisando pago' : 'Por pagar', 'w'] : OST[o.status] || [o.status, ''];
// Mientras la tienda no confirma: cuánto lleva, qué estamos haciendo y cómo llamarla
function waitBizHTML(o, b) {
  if (o.status !== 'nuevo' || (o.fulfillment === 'delivery' && !hasDrv(o))) return '';
  const full = st.list.find(x => x.id === o.business_id), n = esc(b.name || 'la tienda');
  if (full && isOpen(full) === false) return `<div class="vpay wait"><b>🌙 ${n} está cerrado a esta hora</b><p class="small">${opensTxt(full)} Ahí confirma tu pedido y te avisamos.</p></div>`;
  const m = Math.floor((Date.now() - new Date(o.updated_at)) / 6e4), tel = b.phone ? String(b.phone).replace(/\D/g, '') : '';
  if (o.pay_first && m < 2) return '';
  return `<div class="vpay wait"><b>⏳ Esperando que ${n} confirme${m >= 1 ? ` · ${m < 60 ? m + ' min' : Math.floor(m / 60) + ' h'}` : ''}</b>
    <p class="small">${m >= 2 ? (tel ? 'Está tardando. Una llamada suele resolverlo:' : 'Está tardando un poco. Le estamos avisando otra vez.') : 'Le acabamos de avisar. Si tarda, le insistimos por ti.'}</p>
    ${tel && m >= 2 ? `<div class="row wrap2"><a class="btn2" href="tel:${esc(tel)}">📞 Llamar a la tienda</a></div>` : ''}</div>`;
}
function ordersHTML() {
  if (!st.ordersLoaded) return '<p class="mut">Cargando tus pedidos…</p>';
  if (!st.orders.length) { const n = openCount(); return window.MGE('Tu primer pedido te espera', n > 1 ? `Hay ${n} negocios abiertos ahora. Pide y te lo llevamos.` : 'Elige en las tiendas de Villa del Rosario y te lo llevamos.', '<button type="button" class="btn" data-a="vtab" data-v="shop">Ver tiendas</button><button type="button" class="btn3" data-a="vabre" data-v="comida">Quiero comida</button>'); }
  return '<h2>Mis pedidos</h2>' + (st.orders.some(o => OPEN.includes(o.status)) ? pushAsk('Activa las notificaciones y te avisamos cuando el negocio confirme y cuando llegue tu pedido, aunque estés lejos o con la app cerrada.') : '') + '<div class="list">' + st.orders.map(o => {
    const b = o.businesses || {}, [sn, sc] = ostOf(o);
    const msg = {
      nuevo: '', aceptado: 'El negocio lo está preparando.',
      listo: o.fulfillment === 'retiro' ? 'Ya puedes retirarlo en la tienda.' : 'Listo. Tu conductor va a buscarlo.',
      en_camino: 'Un conductor VillaGo lo lleva a tu casa.', entregado: '', cancelado: o.cancel_reason ? 'Motivo: ' + o.cancel_reason : '', rechazado: o.reject_reason ? 'Motivo: ' + o.reject_reason : ''
    }[o.status];
    const r = st.rateFor[o.id] || 0;
    return `<div class="card vorder"><div class="row between"><div class="row" style="justify-content:flex-start;gap:10px"><span class="vlogo sm">${logoIn(b)}</span><div><b>${esc(b.name || 'Negocio')}</b><p class="mut small">#${o.id} · ${esc(timeAgo(o.created_at))}</p></div></div><span class="badge ${sc}">${sn}</span></div>
      ${trackHTML(o)}${msg && !(o.pay_first && ['nuevo', 'aceptado'].includes(o.status)) ? `<p class="small">${esc(msg)}</p>` : ''}${waitBizHTML(o, b)}${o.pay_first && (o.fulfillment !== 'delivery' || hasDrv(o) || ['reportado', 'confirmado'].includes(o.pay_status)) ? payHTML(o, b) : ''}${itemsHTML(o)}
      <p class="small">Total productos <b>${fx(o.subtotal)}</b> (${bsf(o.subtotal, o.bs_rate)}) · ${PAY[o.pay_method]} · ${o.fulfillment === 'delivery' ? 'Delivery a ' + esc(o.dest_label || 'tu ubicación') : 'Retiro en tienda'}</p>
      ${o.delivery_prepaid && OPEN.includes(o.status) ? '<p class="ok small">✅ La tienda confirmó que también le pagaste el delivery. <b>No le pagues nada al conductor.</b></p>' : ''}${custDrvHTML(o)}${!o.pay_first && (o.fulfillment !== 'delivery' || hasDrv(o) || o.pay_status) ? payHTML(o, b) : ''}
      <div class="row wrap2">${o.status === 'en_camino' && o.trip_id ? '<button type="button" class="btn2" data-a="vtrack">Seguir mi pedido en el mapa</button>' : ''}
      ${o.pay_first && ['cancelado', 'rechazado'].includes(o.status) && o.cancel_reason !== 'Me equivoqué' ? `<p class="note small" style="flex:1 1 100%">${o.pay_status === 'reportado' || o.pay_status === 'confirmado' ? '<b>Ya habías pagado.</b> Escríbele a la tienda para que te devuelva el dinero.' : 'Si llegaste a pagar, escríbele a la tienda.'}</p>` : ''}${b.phone && (OPEN.includes(o.status) || (o.pay_first && ['cancelado', 'rechazado'].includes(o.status))) ? `<a class="btn3" href="${waLink(b.phone, `Hola, es sobre mi pedido #${o.id} de la Vitrina VillaGo.`)}" target="_blank" rel="noopener">Escribir al negocio</a>` : ''}
      ${canX(o) && st.confirm !== 'oc' + o.id ? `<button type="button" class="btn3 danger" data-a="vocancel" data-v="${o.id}">Cancelar pedido</button>` : ''}
      ${['entregado', 'cancelado', 'rechazado'].includes(o.status) && b.id ? `<button type="button" class="${o.status === 'entregado' ? 'btn2' : 'btn3'}" data-a="vagain" data-v="${o.id}">🔁 Pedir lo mismo</button>` : ''}</div>
      ${canX(o) && st.confirm === 'oc' + o.id ? `<div class="vpay"><b>¿Por qué lo cancelas?</b><p class="small">Toca una opción y se cancela.</p><div class="chips">${CWHY.map(w => `<button type="button" class="chip" data-a="vocwhy" data-v="${o.id}|${w}">${w}</button>`).join('')}</div><button type="button" class="linkbtn" data-a="vocno">No, seguir esperando</button></div>` : ''}
      ${o.status === 'entregado' && !o.rating ? `<div class="vrate"><span class="small">¿Qué tal ${esc(b.name || 'el negocio')}?</span><div class="stars" role="radiogroup" aria-label="Calificación">${[1, 2, 3, 4, 5].map(n => `<button type="button" role="radio" aria-checked="${n === r}" class="${n <= r ? 'on' : ''}" data-a="vstar" data-v="${o.id}|${n}" aria-label="${n} estrellas">★</button>`).join('')}</div>${r ? `<button type="button" class="btn3" data-a="vrate" data-v="${o.id}">Enviar</button>` : ''}</div>` : o.rating ? `<p class="mut small">Calificaste ${'★'.repeat(o.rating)}</p>` : ''}
      ${o.status === 'entregado' && o.rating >= 4 && b.id ? testiAsk('cliente', o.id, `¿Nos cuentas en una línea cómo te fue con ${esc(b.name || 'tu pedido')}?`, 'Con tu permiso lo ponemos en la app para que otros vecinos se animen. Si no quieres, no pasa nada.') : ''}
    </div>`;
  }).join('') + '</div>';
}

// Pago al negocio con captura: 3 pasos muy simples
function custDrvHTML(o) {
  if (o.fulfillment !== 'delivery' || !OPEN.includes(o.status)) return '';
  const d = st.od[o.id];
  if (!o.trip_id) return o.status === 'nuevo' ? '' : `<div class="vpay hot"><b>😕 Tu conductor canceló</b><p class="small">Busca otro: apenas uno acepte, la tienda sigue con tu pedido.</p><button type="button" class="btn vbig" data-a="vrefind" data-v="${o.id}">🔎 Buscar otro conductor</button></div>`;
  if (!d) return '<p class="mut small">Cargando tu conductor…</p>';
  if (d.status === 'buscando') return `<div class="vpay wait"><b>🔎 Buscando tu conductor…</b><p class="small">Apenas uno acepte te avisamos, y ahí le pagas a la tienda. ${d.mins >= 3 ? 'Está tardando un poco: puedes esperar o cancelar el pedido.' : ''}</p>${true ? `<button type="button" class="btn3" data-a="vrelc" data-v="${o.id}">📣 Avisar a todos los conductores</button>` : ''}</div>`;
  if (!d.name) return '';
  const wait = ['nuevo', 'aceptado'].includes(o.status) ? `<p class="mut small">${payLock(o) ? 'Tu conductor ya está apartado. Sale apenas la tienda confirme tu pago.' : 'Cuando la tienda lo tenga listo, tu conductor pasa a buscarlo y te lo trae.'}</p>` : '';
  return drvBox(d, 'cust') + wait;
}
function payHTML(o, b) {
  if (o.pay_method !== 'pago_movil' && o.pay_method !== 'zelle') return '';
  if (o.pay_first) return payFirstHTML(o, b);
  const zelle = o.pay_method === 'zelle', shop = esc(b.name || 'la tienda');
  if (o.pay_status === 'confirmado') return `<div class="vpay ok"><b>✅ ¡Pago recibido!</b><p class="small">${shop} confirmó que le llegó tu pago.</p></div>`;
  if (!OPEN.includes(o.status)) return '';
  if (o.pay_status === 'reportado') return `<div class="vpay wait"><b>⏳ Le avisamos a ${shop}</b><p class="small">Está revisando que le llegó tu pago. Te avisamos apenas lo confirme.</p>
    <button type="button" class="btn3" data-a="vproofv" data-v="${o.id}">🖼️ Ver mi captura</button></div>`;
  const pm = zelle ? null : pmOf(b), zl = zelle ? zelleOf(b) : null;
  if (!pm && !zl) return `<p class="note small">Escríbele a la tienda para que te pase sus datos de ${zelle ? 'Zelle' : 'Pago Móvil'}.</p>`;
  const pr = st.proof[o.id];
  return `<div class="vpay"><h3>💸 Paga en 3 pasitos</h3>
    ${o.pay_status === 'rechazado' ? `<p class="bad small">❌ ${shop} no encontró tu pago: ${esc(o.pay_note || 'revisa la captura')}. Envíalo otra vez.</p>` : ''}
    ${o.status === 'nuevo' ? '<p class="mut small">💡 Puedes pagar ya, o esperar a que la tienda confirme que tiene tu pedido.</p>' : ''}
    <div class="vstep"><span class="vn">1</span><div><b>Paga ${fx(o.subtotal)}${zelle ? '' : ' (' + bsf(o.subtotal, o.bs_rate) + ')'}</b><p class="mut small">Toca los datos para copiarlos y paga desde tu banco.</p>${o.fulfillment === 'delivery' ? '<p class="note small">⚠️ Paga <b>solo los productos</b>. El delivery <b>no</b> va aquí: se lo pagas al conductor cuando te entregue.</p>' : ''}
      ${pm ? pmBox(`Pago Móvil de ${shop}`, pm, o.subtotal, o.bs_rate) : zelleBox(`Zelle de ${shop}`, zl, o.subtotal)}</div></div>
    <div class="vstep"><span class="vn">2</span><div><b>Toma una captura del pago</b><p class="mut small">La foto de la pantalla donde dice que el pago salió bien.</p>
      ${pr ? `<button type="button" class="vproofp" data-a="vproofl" data-v="${o.id}"><img src="${pr.url}" alt="Tu captura"></button>` : ''}
      <label class="btn${pr ? '3' : '2'} file vbig">📷 ${pr ? 'Cambiar la captura' : 'Elegir la captura'}<input type="file" accept="image/*" data-vproof="${o.id}"></label></div></div>
    <div class="vstep"><span class="vn">3</span><div><b>Avísale a la tienda</b>
      ${zelle ? `<label>Nombre de quien pagó por Zelle<input data-vholder="${o.id}" value="${esc(st.payHolder[o.id] || '')}" maxlength="80" autocomplete="name" placeholder="Como sale en tu cuenta Zelle"></label>`
        : `<label>Número de referencia <small class="mut">(si lo tienes)</small><input data-vref="${o.id}" value="${esc(st.payRef[o.id] || '')}" maxlength="40" inputmode="numeric" placeholder="Ej: 1234"></label>`}
      <button type="button" class="btn vbig" data-a="vpaid" data-v="${o.id}"${pr ? '' : ' aria-disabled="true"'}>✅ Ya pagué · avisar a la tienda</button>
      ${pr ? '' : '<p class="mut small">Primero elige la captura (paso 2).</p>'}</div></div></div>`;
}
// Captura a pantalla completa
function showImg(url) {
  const ov = document.createElement('div'); ov.className = 'vimgov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Captura del pago');
  ov.innerHTML = `<img src="${esc(url)}" alt="Captura del pago"><div class="row"><a class="btn3" href="${esc(url)}" target="_blank" rel="noopener">Abrir aparte</a><button type="button" class="btn">Cerrar</button></div>`;
  ov.addEventListener('click', e => { if (!e.target.closest('a')) ov.remove(); }); document.body.appendChild(ov);
}
async function openProof(o) {
  if (!o || !o.pay_proof) { toast('No hay captura.'); return; }
  const { data, error } = await sb.storage.from('order-proofs').createSignedUrl(o.pay_proof, 900);
  if (error) { toastErr(error); return; } showImg(data.signedUrl);
}
function prepHTML(o) {
  if (o.fulfillment !== 'delivery' || !['pago_movil', 'zelle'].includes(o.pay_method) || !OPEN.includes(o.status)) return '';
  if (o.delivery_prepaid) return `<div class="vpay"><p class="ok small">✅ Marcaste que el cliente <b>también te pagó el delivery</b>. Cuando el conductor venga por el pedido, <b>págale tú el delivery</b>. A él le sale en la app que no le cobre al cliente.</p><button type="button" class="linkbtn" data-a="vdprep" data-v="${o.id}|0">Deshacer</button></div>`;
  return `<button type="button" class="btn3" data-a="vdprep" data-v="${o.id}|1">💵 El cliente también me pagó el delivery</button>`;
}
function bizPayHTML(o) {
  if (o.pay_method !== 'pago_movil' && o.pay_method !== 'zelle') return '';
  const how = o.pay_method === 'zelle' ? 'Zelle' : 'Pago Móvil';
  if (o.pay_status === 'confirmado') return `<p class="ok small">✅ Pago recibido por ${how}.</p>`;
  if (o.pay_status === 'rechazado') return `<p class="small">❌ Le dijiste que no te llegó. Esperando que lo envíe otra vez.</p>`;
  if (o.pay_first && o.pay_status === 'reportado') return `<div class="cpay">${cpHero('wait', 'Te mandaron la captura', `Abre tu ${o.pay_method === 'zelle' ? 'Zelle' : 'banco'} y busca este pago:`)}
    <dl class="cpchk"><div><dt>Monto</dt><dd>${o.pay_method === 'zelle' ? fx(o.subtotal) : bsf(o.subtotal, o.bs_rate)}</dd></div>${o.pay_holder ? `<div><dt>Lo mandó</dt><dd>${esc(o.pay_holder)}</dd></div>` : ''}${o.pay_ref ? `<div><dt>Referencia</dt><dd>${esc(o.pay_ref)}</dd></div>` : ''}</dl>
    <button type="button" class="btn3" data-a="vproofv" data-v="${o.id}">Ver la captura</button>
    <button type="button" class="btn vbig" data-a="vpayok" data-v="${o.id}">Ya vi el dinero en mi cuenta</button>
    <button type="button" class="btn3 danger" data-a="vpayno" data-v="${o.id}">${st.confirm === 'pn' + o.id ? '¿Seguro? Avisar que no llegó' : 'No me ha llegado'}</button>
    ${sure(['<b>La captura sola no basta:</b> confirma solo cuando veas el dinero.'])}</div>`;
  if (o.pay_status === 'reportado') return `<div class="vpay hot"><b>💸 El cliente dice que ya te pagó ${fx(o.subtotal)}</b>
    <p class="small">Por ${how}${o.pay_ref ? ` · Ref <b>${esc(o.pay_ref)}</b>` : ''}${o.pay_holder ? ` · Titular <b>${esc(o.pay_holder)}</b>` : ''}</p>
    <button type="button" class="btn3 vbig" data-a="vproofv" data-v="${o.id}">🖼️ Ver la captura</button>
    <p class="mut small">Revisa en tu banco que el pago llegó y toca un botón:</p>${o.fulfillment === 'delivery' ? `<p class="note small">El cliente solo debía pagarte los productos (${fx(o.subtotal)}). Si te pagó también el delivery, toca abajo «El cliente también me pagó el delivery» y págaselo tú al conductor cuando venga por el pedido.</p>` : ''}
    <div class="row wrap2"><button type="button" class="btn" data-a="vpayok" data-v="${o.id}">✅ Sí, me llegó</button><button type="button" class="btn3 danger" data-a="vpayno" data-v="${o.id}">${st.confirm === 'pn' + o.id ? '¿Seguro? No llegó' : '❌ No me llegó'}</button></div></div>`;
  if (payLock(o)) return o.status === 'nuevo' ? `<div class="cpay">${cpHero('look', '¿Lo tienes?', `Si dices que sí, le pedimos al cliente ${fx(o.subtotal)} por ${how}.`)}${sure(['<b>Cobras antes de prepararlo.</b> Espera el pago para empezar.'])}</div>`
    : `<div class="cpay">${cpHero('', 'El cliente está pagando', `${fx(o.subtotal)} por ${how}. Te avisamos cuando mande la captura.`, ring(o))}${sure(['<b>No lo prepares todavía.</b> Si no paga a tiempo, se cancela solo.'])}</div>`;
  return OPEN.includes(o.status) ? `<p class="mut small">⏳ Esperando que el cliente pague por ${how} y mande la captura. Te avisamos.</p>` : '';
}

/* ---------- Mi negocio ---------- */
function catOptions(sel, withMall) {
  return Object.entries(CAT).filter(([k]) => withMall || k !== 'centro_comercial').map(([k, [e, n]]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${e} ${n}</option>`).join('');
}
function mallOptions(sel) {
  return '<option value="">No está en un centro comercial</option>' + st.list.filter(b => b.is_mall).map(m => `<option value="${m.id}" ${sel === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
}
function mineHTML() {
  if (!st.mineLoaded) return '<p class="mut">Cargando…</p>';
  const L = st.asAdmin ? [] : (st.mines || []);
  const sel = L.length && (L.length > 1 || L.length < MAXBIZ) ? `<div class="chips vbizsel" style="margin-bottom:10px">${L.map(x => `<button type="button" class="chip" data-a="vbizsel" data-v="${x.id}" aria-pressed="${!st.addBiz && st.mine && st.mine.id === x.id}">🏪 ${esc(x.name)}</button>`).join('')}${L.length < MAXBIZ ? `<button type="button" class="chip" data-a="vbizadd" aria-pressed="${!!st.addBiz}">➕ Agregar otro negocio</button>` : ''}</div>` : '';
  return sel + mineInner();
}
function mineInner() {
  const b = st.addBiz ? null : st.mine;
  if (!b) return `<div class="vhero"><h2>Vende en la Vitrina VillaGo</h2><p class="mut">Tu tienda, tu catálogo y delivery en todo Villa del Rosario.</p></div>
    <div class="card soft vplans"><div><b>🎁 Tus primeras ${freeT()} ventas, gratis</b><p class="small">Catálogo, pedidos en la app y delivery VillaGo desde el primer día, sin pagar nada. Solo cuentan los pedidos entregados.</p></div>
    <div><b>Después · ${fx(set().biz_price ?? 14.96)}/mes</b><p class="small">Catálogo con fotos y precios, pedidos en la app, delivery VillaGo, ofertas y estadísticas. Incluye 3 flyers a la semana en todas las historias de VillaGo. Videos y flyers adicionales: $5 c/u.</p></div></div>
    <form id="vreg" class="card list"><h3>Registra tu negocio</h3>
    <label>Nombre del negocio<input name="name" required minlength="2" maxlength="80"></label>
    <div class="grid2"><label>Categoría<select name="category" required>${catOptions('comida')}</select></label>
    <label>Centro comercial<select name="mall">${mallOptions(null)}</select></label></div>
    <label>¿Qué vendes? (corto)<textarea name="description" maxlength="400" rows="2" placeholder="Ej. Hamburguesas, perros calientes y batidos"></textarea></label>
    <label>Dirección<input name="address" maxlength="160" placeholder="Ej. Av. Santa Teresa, al lado de la farmacia"></label>
    <label>WhatsApp del negocio<input name="phone" type="tel" maxlength="14" placeholder="0414-1234567"></label>
    <div class="row between"><p class="small" id="vllmsg">${st.regLL ? '✓ Ubicación guardada' : 'Si estás en el negocio, guarda la ubicación para el delivery.'}</p><button type="button" class="btn3" data-a="vreggps" style="flex:none">📍 Estoy en el negocio</button></div>
    <div class="row wrap2"><button type="button" class="btn3" data-a="vmapbiz" data-v="reg">🗺️ Marcar en el mapa</button></div>
    <div class="row" style="align-items:flex-end;gap:8px"><label style="flex:1">…o pega el enlace de Google Maps<input id="vreglink" inputmode="url" placeholder="https://maps.app.goo.gl/…"></label><button type="button" class="btn3" data-a="vlinkbiz" data-v="reg" style="flex:none">Usar</button></div>
    <button class="btn">Registrar gratis</button>${(st.mines || []).length ? `<p class="mut small">Puedes tener hasta ${MAXBIZ} negocios en tu cuenta. Cada negocio tiene su catálogo, sus pedidos y su propio plan.</p>` : ''}<p class="mut small">VillaGo revisa y aprueba tu negocio. ¿Tu negocio ya aparece en la Vitrina? Regístralo igual y te unimos con esa ficha.</p></form>`;
  const full = isFull(b), price = Number(set().biz_price ?? 14.96);
  let banner;
  if (b.status === 'pendiente') banner = '<div class="card soft"><span class="badge w">En revisión</span><p class="small">VillaGo está revisando tu negocio. Mientras tanto, completa tus datos y carga tu catálogo.</p></div>';
  else if (b.status === 'suspendido') banner = '<div class="card soft"><span class="badge x">Suspendido</span><p class="small">Tu negocio no aparece en la Vitrina. Escríbele a VillaGo.</p></div>';
  else if (isFree(b)) banner = `<div class="card vfree"><div class="row between"><b class="vfree-t">🎁 ${b.free_left === freeT() ? `Tus primeras ${freeT()} ventas son gratis` : b.free_left === 1 ? 'Te queda 1 venta gratis' : `Te quedan ${b.free_left} ventas gratis`}</b>
      <div class="row" style="flex:none;gap:8px"><span class="small">${b.closed_now ? 'Cerrado' : 'Abierto'}</span><button type="button" class="switch" role="switch" aria-checked="${!b.closed_now}" aria-label="Recibir pedidos ahora" data-a="vclosed"></button></div></div>
      ${freeBar(b)}<p class="small">Solo cuentan los pedidos entregados. Después, el plan cuesta ${fx(price)} al mes.</p></div>`;
  else if (full) banner = `<div class="card soft"><div class="row between"><div><span class="badge">Plan completo</span><p class="small">Activo hasta el ${dfmt(b.paid_until)} · ${daysLeft(b.paid_until) <= 0 ? 'vence hoy' : daysLeft(b.paid_until) === 1 ? 'queda 1 día' : `quedan ${daysLeft(b.paid_until)} días`}.</p></div>
      <div class="row" style="flex:none;gap:8px"><span class="small">${b.closed_now ? 'Cerrado' : 'Abierto'}</span><button type="button" class="switch" role="switch" aria-checked="${!b.closed_now}" aria-label="Recibir pedidos ahora" data-a="vclosed"></button></div></div>${daysLeft(b.paid_until) <= 3 && !st.asAdmin ? `<p class="small"><b>${(st.mPays || []).some(p => p.status === 'reportado') ? 'Estamos revisando tu pago.' : b.free_left === 0 && !(st.mPays || []).length ? `🏆 Completaste tus ${freeT()} ventas gratis. Activa tu plan para seguir recibiendo pedidos.` : 'Renueva para no dejar de recibir pedidos.'}</b></p><button type="button" class="btn" data-a="vmtab" data-v="plan">Activar mi plan · ${fx(price)} al mes</button>` : ''}</div>`;
  else banner = `<div class="card soft"><span class="badge w">Sin plan activo</span><p class="small">${st.mProducts.some(p => p.available) ? 'Ya apareces en la Vitrina.' : 'Carga tu primer producto para aparecer en la Vitrina.'} Activa tu plan para volver a recibir pedidos con tu catálogo y delivery VillaGo.</p>
      <button type="button" class="btn" data-a="vmtab" data-v="plan">Activar mi plan · ${fx(price)} al mes</button></div>`;
  const nNew = st.mOrders.filter(o => o.status === 'nuevo').length;
  const tabs = st.asAdmin ? [['products', 'Catálogo'], ['info', 'Datos']] : [['home', 'Inicio'], ['orders', `Pedidos${nNew ? ` <b class="vnum">${nNew}</b>` : ''}`], ['products', 'Catálogo'], ['info', 'Mis datos'], ['plan', 'Plan']];
  if (st.asAdmin && !['products', 'info'].includes(st.mTab)) st.mTab = 'products';
  let h = st.asAdmin ? `<div class="cwarn" role="status"><b>🛠️ Estás editando «${esc(b.name)}» como administrador</b><span>Lo que cargues aquí lo ven los clientes en su vitrina. El dueño también lo verá en su cuenta.</span><button type="button" class="btn3" data-a="vaexit">← Volver a Admin · Negocios</button></div>` : '';
  h += `<div class="row between"><div class="row" style="justify-content:flex-start;gap:10px"><span class="vlogo">${logoIn(b)}</span><div><h2>${esc(b.name)}</h2><p class="mut small">${CAT[b.category] ? CAT[b.category].join(' ') : ''}</p></div></div>
    ${b.status === 'activo' ? `<button type="button" class="btn3" data-a="vbiz" data-v="${b.id}" style="flex:none">Ver mi tienda</button>` : ''}</div>${banner}${pushBox(b)}
    <div class="tabs2 vmtabs">${tabs.map(([k, n]) => `<button type="button" class="chip" data-a="vmtab" data-v="${k}" aria-pressed="${st.mTab === k}">${n}</button>`).join('')}</div>`;
  if (st.mTab === 'home') h += homeHTML();
  else if (st.mTab === 'orders') h += inboxHTML();
  else if (st.mTab === 'products') h += productsHTML();
  else if (st.mTab === 'info') h += infoHTML();
  else h += planHTML();
  return h;
}
/* Inicio de Mi negocio: lo que falta para que la tienda venda, con un botón para cada cosa */
function bizSteps(b) {
  const hr = b.hours || {}, n = st.mProducts.length;
  return [
    { ok: !!b.logo_url, t: 'Sube tu logo', d: 'Así te reconocen en la Vitrina.', act: '<label class="btn3 file">📷 Subir logo<input type="file" accept="image/*" data-vup="logo"></label>' },
    { ok: n >= 3 || st.mProducts.some(p => p.opts), t: `Carga al menos 3 productos${n < 3 ? ` (${n} de 3)` : ''}`, d: 'Escanea sus códigos o pega tu lista de precios.', act: '<button type="button" class="vlista zcb" data-a="vscan"><span aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3B1B00" stroke-width="2" stroke-linecap="round"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 8v8M10.5 8v8M13.5 8v8M17 8v8"/></svg></span><span><b>Escanea el código</b><small>La cámara llena el nombre por ti</small></span><span aria-hidden="true">›</span></button><button type="button" class="vlista" data-a="vlista"><span aria-hidden="true">📋</span><span><b>Pega tu lista</b><small>Todos tus productos de una vez</small></span><span aria-hidden="true">›</span></button><label class="btn2 file">📸 Subir varias fotos a la vez<input type="file" accept="image/*" multiple data-vquick="1"></label><button type="button" class="btn3" data-a="vpnew">➕ Agregar uno solo</button>' },
    { ok: b.lat != null, t: 'Marca dónde está tu negocio', d: 'Sin esto no te pueden pedir delivery. Tócalo estando dentro del negocio.', act: '<button type="button" class="btn3" data-a="vinfogps">📍 Estoy en el negocio</button><button type="button" class="btn3" data-a="vmapbiz" data-v="info">🗺️ Marcar en el mapa</button>' },
    { ok: Array.isArray(hr.d) && hr.d.length > 0, t: 'Pon tu horario', d: 'Los clientes ven si estás abierto.', act: '<button type="button" class="btn3" data-a="vmgo" data-v="info|vs-hours">🕒 Poner horario</button>' },
    { ok: !!pmOf(b), t: 'Agrega tu Pago Móvil', d: 'Para que te paguen directo. VillaGo no cobra comisión.', act: '<button type="button" class="btn3" data-a="vmgo" data-v="info|vs-pay">📱 Agregar Pago Móvil</button>' },
    { ok: !!b.cover_url, t: 'Pon una foto de portada', d: 'Una foto ancha de tu local o tus productos.', act: '<label class="btn3 file">🖼️ Subir portada<input type="file" accept="image/*" data-vup="cover"></label>' },
    { ok: isFull(b) || b.status !== 'activo', t: 'Activa tu plan', d: 'Para volver a recibir pedidos en la app.', act: '<button type="button" class="btn3" data-a="vmtab" data-v="plan">Ver plan</button>' }
  ];
}
// Avisos de la tienda: fijo en todas las pestañas hasta que estén activos en este teléfono; después, se pueden probar
function pushBox(b) {
  if (st.asAdmin || b.status !== 'activo') return '';
  if (S.pushOn) return st.mTab === 'home' || !st.mTab ? `<div class="vpt"><span aria-hidden="true">🔔</span><span><b>Avisos activados</b><small>${st.pt ? 'Bloquea el teléfono y espera: debe sonar en unos segundos. Si no suena, sube el volumen y quita «No molestar».' : 'Te avisamos de cada pedido en este teléfono.'}</small></span><button type="button" class="btn3" data-a="vptest" ${st.ptB ? 'disabled' : ''}>${st.pt ? 'Repetir' : 'Probar'}</button></div>` : '';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, no = 'Notification' in window && Notification.permission === 'denied';
  const how = ios && !app ? '<ol class="small"><li>Toca <b>Compartir</b> en Safari y luego <b>«Agregar a inicio»</b>.</li><li>Abre VillaGo desde el ícono nuevo.</li><li>Entra a tu tienda y toca <b>Activar avisos</b>.</li></ol>'
    : no ? `<ol class="small">${ios ? '<li>Abre <b>Ajustes</b> → <b>Notificaciones</b> → <b>VillaGo</b> y permítelas.</li>' : app ? '<li>Mantén presionado el ícono de VillaGo → <b>Info de la app</b> → <b>Notificaciones</b> → actívalas.</li>' : '<li>Toca el <b>candado</b> al lado de la dirección, arriba → <b>Permisos</b> → <b>Notificaciones</b> → <b>Permitir</b>.</li>'}<li>Vuelve aquí y toca el botón.</li></ol>` : '';
  return `<div class="vpay hot" role="alert"><b>🔕 Tu tienda no recibe avisos de pedidos</b><p class="small">Si te compran con la app cerrada no te enteras, y el cliente cancela.${how ? ' Para activarlos:' : ' Es un solo toque.'}</p>${how}${ios && !app ? '' : `<button type="button" class="btn vbig" data-a="vpush">🔔 ${no ? 'Ya lo hice' : 'Activar avisos'}</button>`}</div>`;
}
function homeHTML() {
  const b = st.mine, S7 = bizSteps(b), done = S7.filter(s => s.ok).length, todo = S7.filter(s => !s.ok);
  const nNew = st.mOrders.filter(o => o.status === 'nuevo').length, nOpen = st.mOrders.filter(o => OPEN.includes(o.status)).length;
  let h = nNew ? `<button type="button" class="vnewo" data-a="vmtab" data-v="orders"><span aria-hidden="true">🛍️</span><span><b>Tienes ${nNew} pedido${nNew === 1 ? '' : 's'} nuevo${nNew === 1 ? '' : 's'}</b><small>Tócalo para aceptarlo</small></span><span aria-hidden="true">›</span></button>` : '';
  if (b.status === 'activo' && !st.mProducts.some(p => p.available)) h += `<div class="vpay hot"><b>👀 Tu tienda está oculta en la Vitrina</b><p class="small">Todavía no tiene productos. Carga el primero y aparece al instante para todo Villa del Rosario.</p><button type="button" class="vlista" data-a="vlista"><span aria-hidden="true">📋</span><span><b>Pega tu lista</b><small>Todos tus productos de una vez</small></span><span aria-hidden="true">›</span></button><label class="btn3 file">📸 Subir varias fotos a la vez<input type="file" accept="image/*" multiple data-vquick="1"></label></div>`;
  h += helBtn();
  if (H) h += H.mineHTML();
  h += levelHTML();
  if (B) h += B.bizCard(b);
  if (todo.length) {
    h += `<div class="card vsteps"><div class="row between"><h3>Completa tu tienda</h3><b class="vst-n">${done} de ${S7.length}</b></div>
      <div class="prog"><i style="--p:${Math.round(done / S7.length * 100)}%"></i></div>
      <p class="mut small">Las tiendas completas aparecen mejor y venden más. Empieza por la primera:</p>
      <ol class="vstl">${todo.map((s, i) => `<li class="${i ? '' : 'on'}"><span class="vst-i" aria-hidden="true">${i + 1}</span><div><b>${s.t}</b><small>${s.d}</small>${s.act}</div></li>`).join('')}</ol>
      ${done ? `<p class="vstok">${S7.filter(s => s.ok).map(s => '✓ ' + s.t.replace(/ \(.*\)$/, '')).join(' · ')}</p>` : ''}</div>`;
  }
  if (st.mOrders.some(o => o.status === 'entregado')) h += testiAsk('negocio', null, '¿Cómo te ha ido vendiendo con VillaGo?', 'Ya entregaste pedidos por la app. Si quieres, dinos en una frase cómo te ha ido; con tu permiso lo mostramos a otros negocios. Si no te ha ido bien, dínoslo también: eso nos ayuda más.');
  if (!todo.length) h += '<div class="card soft vdone"><b>🎉 ¡Tu tienda está completa!</b><p class="small">Ahora compártela: mientras más gente la vea, más vendes.</p></div>';
  h += `<h3>¿Qué quieres hacer?</h3><div class="vquick">
    <button type="button" data-a="vpnew"><span aria-hidden="true">➕</span>Agregar producto</button>
    <button type="button" data-a="vmtab" data-v="orders"><span aria-hidden="true">🧾</span>Ver pedidos${nOpen ? ` <b class="vnum">${nOpen}</b>` : ''}</button>
    <button type="button" data-a="vmtab" data-v="products"><span aria-hidden="true">📦</span>Mi catálogo <small>${st.mProducts.length}</small></button>
    ${b.status === 'activo' ? `<button type="button" data-a="vbiz" data-v="${b.id}"><span aria-hidden="true">👀</span>Ver mi tienda</button>
    <button type="button" data-a="vshare"><span aria-hidden="true">📤</span>Compartir mi tienda</button>
    <button type="button" data-a="vqr" data-v="${b.id}"><span aria-hidden="true">▦</span>Cartel con QR</button>` : ''}
    <button type="button" data-a="vmtab" data-v="info"><span aria-hidden="true">✏️</span>Editar mis datos</button></div>`;
  return h;
}
function drvPickHTML(o) {
  const L = st.nearD, veh = o.vehicle || 'moto';
  return `<div class="vdrv near"><div class="vqrbox"><p class="small"><b>¿El conductor ya está en tu negocio?</b> Escanea el QR de su ${veh === 'carro' ? 'carro' : 'moto o su casco'} y el pedido le llega a él.</p>
    <button type="button" class="btn" data-a="vdrvqr" data-v="${o.id}">📷 Escanear QR del conductor</button></div>
    <p style="font-weight:600">${veh === 'carro' ? '🚗 Carros' : '🏍️ Motos'} más cerca de tu negocio</p>
    ${L == null ? '<p class="mut small">Buscando conductores cercanos…</p>' : L.length ? L.map(d => `<button type="button" class="nopt" data-a="vdrvgo" data-v="${o.id}|${esc(d.id)}|${esc(d.name || '')}">
      <span class="nph${d.photo ? ' ph' : ''}">${d.photo ? `<img src="${esc(d.photo)}" alt="" loading="lazy" decoding="async">` : veh === 'carro' ? '🚗' : '🏍️'}${M.avatarIn ? `<span class="av" aria-hidden="true">${M.avatarIn({ avatar_url: d.avatar_url, full_name: d.name })}</span>` : ''}</span>
      <span class="nt"><b>${esc(d.name || 'Conductor')}</b><small>${esc(d.vehicle_desc || '')}</small><small>Placa ${esc(d.plate || '')} · ★ ${Number(d.rating || 5).toFixed(1).replace('.', ',')}</small></span>
      <em>a ${d.min} min</em></button>`).join('') : '<p class="mut small">No hay conductores conectados cerca ahora. Avisa a todos y el primero que se conecte lo toma.</p>'}
    <p class="mut small">Al que elijas le llega el aviso primero y tiene 90 segundos para aceptar; si no, pasa a todos.</p>
    <div class="row wrap2"><button type="button" class="btn2" data-a="vdrvgo" data-v="${o.id}|">📣 Avisar a todos</button><button type="button" class="btn3 out" data-a="vdrvx">Cancelar</button></div></div>`;
}
function inboxHTML() {
  const b = st.mine;
  if (!isFull(b) && !st.mOrders.length) return '<p class="mut">Aquí te llegan los pedidos cuando tu plan esté activo.</p>';
  const wait = st.mOrders.filter(waitDrv).length, act = st.mOrders.filter(o => OPEN.includes(o.status) && !waitDrv(o)), old = st.mOrders.filter(o => !OPEN.includes(o.status)).slice(0, 15);
  const card = o => {
    const [sn, sc] = ostOf(o), del = o.fulfillment === 'delivery';
    let btns = '';
    const od = st.od[o.id];
    if (o.status === 'nuevo') btns = `<button type="button" class="btn" data-a="vou" data-v="${o.id}|aceptado">${payLock(o) ? 'Sí lo tengo · pedir el pago' : 'Aceptar pedido'}</button><button type="button" class="btn3 danger" data-a="vou" data-v="${o.id}|rechazado">Rechazar</button>`;
    else if (payLock(o)) btns = o.pay_status === 'reportado' ? '' : `<button type="button" class="btn3" data-a="vpayout" data-v="${o.id}">${st.confirm === 'po' + o.id ? '¿Ya viste el dinero? Sí, seguir' : 'Ya me pagó por fuera'}</button><button type="button" class="btn3 danger" data-a="vou" data-v="${o.id}|rechazado">Rechazar</button>`;
    else if (o.status === 'aceptado') btns = `<button type="button" class="btn" data-a="vou" data-v="${o.id}|listo">${del ? '📦 Está listo · avisar al conductor' : 'Está listo para retirar'}</button><button type="button" class="btn3 danger" data-a="vou" data-v="${o.id}|rechazado">Rechazar</button>`;
    else if (o.status === 'listo') btns = !del ? `<button type="button" class="btn" data-a="vou" data-v="${o.id}|entregado">Ya lo retiró</button>`
      : o.trip_id ? (hasDrv(o) ? '<p class="ok small">⏳ Le avisamos al conductor que ya está listo. Va a buscarlo.</p>' : `<p class="ok small">⏳ Avisamos a los conductores VillaGo.</p><p class="note small">¿Hay un conductor en tu negocio? Que abra VillaGo → <b>Panel de conductor</b> y acepte el pedido <b>#${o.id}</b>.</p>`) : `<button type="button" class="btn" data-a="vdrv" data-v="${o.id}|en_camino">🏍️ Pedir conductor VillaGo</button>`;
    else if (o.status === 'en_camino') btns = '<p class="ok small">🏍️ El conductor ya lo lleva. Se marca entregado solo.</p>';
    const dline = del && OPEN.includes(o.status) ? (od && od.name && o.trip_id ? drvBox(od, 'biz') : o.status !== 'nuevo' && !o.trip_id && o.status !== 'listo' ? '<p class="note small">⚠️ El conductor canceló. El cliente está buscando otro; te avisamos.</p>' : '') : '';
    if (st.pickO === o.id) btns = drvPickHTML(o);
    return `<div class="card vorder${o.status === 'nuevo' ? ' new' : ''}"><div class="row between"><b>#${o.id} · ${esc(o.customer_name || 'Cliente')}</b><span class="badge ${sc}">${sn}</span></div>
      <p class="mut small">${esc(timeAgo(o.created_at))} · ${del ? '🏍️ Delivery VillaGo' : '🏪 Retira en tienda'}${o.customer_phone ? ` · <a href="${waLink(o.customer_phone, `Hola, es ${b.name} por tu pedido #${o.id} de VillaGo.`)}" target="_blank" rel="noopener">${esc(phoneFmt(o.customer_phone))}</a>` : ''}</p>
      ${itemsHTML(o)}<p class="small"><b>${fx(o.subtotal)}</b> (${bsf(o.subtotal, o.bs_rate)}) · paga con ${PAY[o.pay_method]}</p>
      ${o.pay_first ? bizPayHTML(o) + dline : dline + bizPayHTML(o)}${o.pay_status === 'confirmado' || (o.pay_status === 'reportado' && !o.pay_first) ? prepHTML(o) : ''}
      ${del && o.dest_label ? `<p class="small">📍 ${esc(o.dest_label)}</p>` : ''}${o.notes ? `<p class="note small">${esc(o.notes)}</p>` : ''}
      ${o.cancel_reason ? `<p class="mut small">El cliente canceló: ${esc(o.cancel_reason)}</p>` : ''}${o.reject_reason ? `<p class="mut small">Motivo: ${esc(o.reject_reason)}</p>` : ''}${o.rating ? `<p class="mut small">Te calificó ${'★'.repeat(o.rating)}</p>` : ''}
      ${btns ? `<div class="row wrap2">${btns}</div>` : ''}</div>`;
  };
  return `
    ${wait ? `<p class="mut small">🔎 ${wait === 1 ? 'Un cliente está' : wait + ' clientes están'} consiguiendo conductor para su pedido. Te avisamos cuando lo tenga: no lo prepares todavía.</p>` : ''}${act.length ? act.map(card).join('') : '<p class="mut">No tienes pedidos en curso.</p>'}
    ${old.length ? '<h3>Anteriores</h3>' + old.map(card).join('') : ''}`;
}
function mGridHTML() {
  const q = norm(st.pq).trim();
  const L = q ? st.mProducts.filter(x => norm(x.name + ' ' + (x.section || '')).includes(q)) : st.mProducts;
  if (!L.length) return q ? `<p class="mut">Ningún producto se llama “${esc(st.pq)}”.</p>` : '';
  return L.map(x => `<div class="vmp${x.available ? '' : ' off'}">
    ${x.photo_url || x.opts ? `<button type="button" class="vmp-img" data-a="vpedit" data-v="${x.id}" aria-label="Editar ${esc(x.name)}"><img src="${esc(x.photo_url || 'helado/vaso.webp')}"${x.opts ? ' style="object-fit:contain;padding:8px"' : ''} alt="" loading="lazy" decoding="async"></button>` : `<label class="vmp-img vmp-f"><input type="file" accept="image/*" data-vpfoto="${x.id}" aria-label="Poner foto a ${esc(x.name)}"><span aria-hidden="true">📷</span><small>Poner foto</small></label>`}
    <div class="vmp-t"><b>${esc(x.name)}</b><span class="vmp-p">${x.opts ? 'Desde ' : ''}${fx(x.price)}${x.old_price ? ` <s>${fx(x.old_price)}</s>` : ''}</span>${x.section ? `<small>${esc(x.section)}</small>` : ''}</div>
    <div class="vmp-a"><button type="button" class="btn3" data-a="vpedit" data-v="${x.id}">✏️ Editar</button>
      <span class="vmp-sw"><button type="button" class="switch" role="switch" aria-checked="${!!x.available}" aria-label="${esc(x.name)} disponible" data-a="vptog" data-v="${x.id}"></button><small>${x.available ? 'Disponible' : 'Agotado'}</small></span></div></div>`).join('');
}
function productsHTML() {
  if (st.editP) return prodFormHTML();
  const n = st.mProducts.length;
  return `${isFull(st.mine) ? '' : `<p class="note small">${st.mine.status === 'pendiente' ? 'Tu catálogo se muestra cuando VillaGo apruebe tu negocio.' : 'Tu catálogo se muestra a los clientes cuando tu plan está activo.'}</p>`}
    ${helBtn()}
    <button type="button" class="vlista zcb" data-a="vscan"><span aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3B1B00" stroke-width="2" stroke-linecap="round"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 8v8M10.5 8v8M13.5 8v8M17 8v8"/></svg></span><span><b>Escanea el código</b><small>La cámara llena el nombre por ti</small></span><span aria-hidden="true">›</span></button>
    <button type="button" class="vlista" data-a="vlista"><span aria-hidden="true">📋</span><span><b>Pega tu lista</b><small>Todos tus productos de una vez</small></span><span aria-hidden="true">›</span></button>
    <button type="button" class="btn2" data-a="vpnew">➕ Agregar uno solo</button>
    <label class="btn2 file">📸 Subir varias fotos a la vez<input type="file" accept="image/*" multiple data-vquick="1"></label>
    ${n ? `<div class="row between"><p class="mut small">${n} producto${n === 1 ? '' : 's'} · toca uno para cambiarlo</p></div>` : `<div class="card soft"><p style="font-weight:600">Aún no tienes productos</p><p class="small">Si tienes tus precios escritos, toca <b>📋 Pega tu lista</b>. Las fotos las pones después.</p></div>`}
    ${n > 6 ? `<div class="hsearch vsearch"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="vpq" type="search" value="${esc(st.pq)}" placeholder="Buscar en mi catálogo" aria-label="Buscar en mi catálogo" autocomplete="off"></div>` : ''}
    <div class="vmgrid" id="vmgrid">${mGridHTML()}</div>`;
}
function prodFormHTML() {
  const isNew = st.editP === 'new', p = isNew ? {} : st.mProducts.find(x => x.id === st.editP) || {};
  const secs = [...new Set(st.mProducts.map(x => x.section).filter(Boolean))];
  const more = !!(p.old_price || p.section || p.description);
  return `<button type="button" class="bkbtn" data-a="vpedit" data-v="">Volver al catálogo</button>
    <form id="vprod" class="card list vpform"><h2>${isNew ? 'Nuevo producto' : 'Editar producto'}</h2>
    <label class="vphoto${p.photo_url ? ' has' : ''}"><input name="photo" type="file" accept="image/*"><img id="vphprev" src="${esc(p.photo_url || '')}" alt=""${p.photo_url ? '' : ' hidden'}>
      <span class="vph-ph"><b aria-hidden="true">📷</b>Toca aquí para tomar o elegir la foto</span><span class="vph-ch">📷 Cambiar foto</span></label>
    ${pmHTML()}
    <label>Nombre del producto<input name="name" required minlength="2" maxlength="80" value="${esc(p.name)}" placeholder="Ej. Hamburguesa doble"></label>
    <label>Precio<span class="vprin"><b aria-hidden="true">$</b><input name="price" type="number" inputmode="decimal" step="0.01" min="0.01" required value="${p.price ?? ''}" placeholder="0.00"></span><small class="mut" id="vpbs">${p.price ? '≈ ' + bsf(p.price, rate()) : 'En dólares. Te mostramos cuánto es en bolívares.'}</small></label>
    <details class="vmore"${more ? ' open' : ''}><summary>Más opciones <small>(oferta, sección, descripción)</small></summary>
      <label>Precio antes $ (para mostrar una oferta)<input name="old_price" type="number" inputmode="decimal" step="0.01" min="0" value="${p.old_price ?? ''}" placeholder="Opcional"></label>
      <label>Sección<input name="section" maxlength="40" value="${esc(p.section)}" placeholder="Ej. Hamburguesas, Damas, Bebidas"></label>
      ${secs.length ? `<div class="chips">${secs.map(x => `<button type="button" class="chip" data-a="vpsec" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
      <label>Descripción<textarea name="description" maxlength="300" rows="2" placeholder="Ej. 100 ml, tallas S a XL, incluye papas">${esc(p.description)}</textarea></label></details>
    <label class="chk"><input type="checkbox" name="available" ${p.available === false ? '' : 'checked'}> Disponible para vender</label>
    <button class="btn" name="go" value="done">${isNew ? '✓ Guardar producto' : '✓ Guardar cambios'}</button>
    ${isNew ? '<button class="btn3" name="go" value="again">Guardar y agregar otro</button>' : `<button type="button" class="btn3 danger" data-a="vpdel" data-v="${p.id}">🗑️ Borrar este producto</button>`}</form>`;
}
function infoHTML() {
  const b = st.mine, h = b.hours || {}, days = Array.isArray(h.d) ? h.d : [1, 2, 3, 4, 5, 6];
  return `<div class="card"><h3>📷 Logo y portada</h3>
      <div class="vpics"><div><span class="vlogo xl round">${logoIn(b)}</span><label class="btn3 file">${b.logo_url ? 'Cambiar logo' : 'Subir logo'}<input type="file" accept="image/*" data-vup="logo"></label></div>
      <div class="vpic-c">${b.cover_url ? `<img class="vcover" src="${esc(b.cover_url)}" alt="">` : '<span class="vcover ph">Sin portada</span>'}<label class="btn3 file">${b.cover_url ? 'Cambiar portada' : 'Subir portada'}<input type="file" accept="image/*" data-vup="cover"></label></div></div></div>
    <div class="card" id="vs-loc"><h3>📍 Ubicación</h3>
      <p class="small" id="vllmsg">${b.lat != null || st.infoLL ? '✓ Tu negocio ya está en el mapa.' : '<span class="bad">Falta: sin ubicación no te pueden pedir delivery.</span>'}</p>
      <button type="button" class="btn2" data-a="vinfogps">📍 Estoy en el negocio · guardar ubicación</button>
      <button type="button" class="btn3" data-a="vmapbiz" data-v="info">🗺️ ${b.lat != null ? 'Ver o corregir en el mapa' : 'Marcar en el mapa'}</button>
      <div class="row" style="align-items:flex-end;gap:8px"><label style="flex:1">…o pega el enlace de Google Maps de tu negocio<input id="vinfolink" inputmode="url" placeholder="https://maps.app.goo.gl/…"></label><button type="button" class="btn3" data-a="vlinkbiz" data-v="info" style="flex:none">Usar</button></div>
      <p class="mut small">Es a donde van los conductores a buscar los pedidos. En Google Maps: busca tu negocio → Compartir → Copiar enlace.</p></div>
    <form id="vinfo1" class="card list"><h3>🏪 Datos del negocio</h3>
    <label>Nombre<input name="name" required minlength="2" maxlength="80" value="${esc(b.name)}"></label>
    <div class="grid2"><label>Categoría<select name="category">${catOptions(b.category)}</select></label><label>Centro comercial<select name="mall">${mallOptions(b.mall_id)}</select></label></div>
    <label>¿Qué vendes?<textarea name="description" maxlength="400" rows="2" placeholder="Ej. Hamburguesas, perros calientes y batidos">${esc(b.description)}</textarea></label>
    <label>Dirección<input name="address" maxlength="160" value="${esc(b.address)}" placeholder="Ej. Av. Santa Teresa, al lado de la farmacia"></label>
    <div class="grid2"><label>WhatsApp<input name="phone" type="tel" maxlength="14" value="${esc(phoneFmt(b.phone))}" placeholder="0414-1234567"></label>
    <label>Instagram<input name="instagram" maxlength="60" value="${esc(b.instagram)}" placeholder="@minegocio"></label></div>
    <details class="vmore"><summary>Más opciones</summary><label>Enlace a tu catálogo o página<input name="catalog_url" type="url" maxlength="290" value="${esc(b.catalog_url)}" placeholder="https://…"></label></details>
    <button class="btn">Guardar datos</button></form>
    <div id="vs-hours"><form id="vinfo2" class="card list"><h3>🕒 Horario y entregas</h3>
    <div class="chips"><button type="button" class="chip" data-a="vhpre" data-v="0123456">Todos los días</button><button type="button" class="chip" data-a="vhpre" data-v="123456">Lunes a sábado</button><button type="button" class="chip" data-a="vhpre" data-v="12345">Lunes a viernes</button></div>
    <div class="chips">${DAYS.map((d, i) => `<label class="chip vday"><input type="checkbox" name="d${i}" ${days.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div>
    <div class="grid2"><label>Abre<input name="o" type="time" value="${esc(h.o || '08:00')}"></label><label>Cierra<input name="c" type="time" value="${esc(h.c || '18:00')}"></label></div>
    <p class="small">🏍️ El delivery lo hacen los conductores de VillaGo. ¿Tienes tu propio repartidor? Agrégalo en Inicio → «Mi repartidor».</p>
    <label class="chk"><input type="checkbox" name="pickup" ${b.pickup ? 'checked' : ''}> El cliente puede retirar en la tienda</label>
    <button class="btn">Guardar horario</button></form></div>
    <div id="vs-pay"><form id="vinfo3" class="card list"><h3>💳 Cómo te pagan</h3>
    <p class="mut small">Tus clientes te pagan directo a ti. VillaGo no cobra comisión por tus ventas.</p>
    <p style="font-weight:600">Pago Móvil</p>${pmFields('bpm', { bank: b.pm_bank, phone: b.pm_phone, id: b.pm_id }, false)}
    <details class="vmore"${b.zelle_id ? ' open' : ''}><summary>Zelle <small>(opcional)</small></summary><p class="mut small">Si recibes dólares por Zelle, tus clientes podrán elegirlo.</p>${zelleFields('bzl', { id: b.zelle_id, name: b.zelle_name })}</details>
    <button class="btn">Guardar pagos</button></form></div>
    <div class="card vqr"><div class="row" style="justify-content:flex-start;gap:14px"><span class="vqrico" aria-hidden="true">▦</span><div><h3>Tu QR para el local</h3><p class="mut small">Imprímelo y pégalo en el mostrador, la puerta o las mesas. Al escanearlo, tus clientes llegan directo a tu tienda${isFull(b) ? ' y te pueden pedir' : ''}.</p></div></div>
      ${b.status !== 'activo' ? '<p class="small">Tu QR funcionará cuando VillaGo apruebe tu negocio.</p>' : ''}
      <div class="row wrap2"><button type="button" class="btn2" data-a="vqr" data-v="${b.id}">📥 Descargar cartel con QR</button><button type="button" class="btn3" data-a="copy" data-v="${esc(bizLink(b))}">Copiar enlace</button></div></div>`;
}
function planHTML() {
  const b = st.mine, s = set(), price = Number(s.biz_price ?? 14.96), mg = s.mg_pm_bank && s.mg_pm_phone && s.mg_pm_id ? { bank: s.mg_pm_bank, phone: s.mg_pm_phone, id: s.mg_pm_id } : null;
  const x = st.mStats;
  const pend = st.mPays.some(p => p.status === 'reportado');
  return `${x ? `<div class="stats"><div><b>${x.views}</b><span>Visitas (30 días)</span></div><div><b>${x.orders}</b><span>Pedidos</span></div><div><b>${fx(x.sales)}</b><span>Vendido</span></div></div>` : ''}
    ${isFree(b) ? `<div class="card soft"><h3>No tienes que pagar ni activar nada</h3><p class="small">Cuando entregues tu última venta gratis te avisamos, y tienes ${s.biz_grace_days ?? 3} días para activar tu plan sin que se corten tus pedidos.</p></div>` : ''}
    <div class="card"><h3>${isFree(b) ? 'Después: p' : 'P'}lan completo · ${fx(price)} al mes</h3><p class="small">Catálogo, pedidos en la app, delivery VillaGo, ofertas y estadísticas. VillaGo no cobra comisión por tus ventas.</p><p class="small">📣 Incluye 3 flyers a la semana en todas las historias de VillaGo. Videos y flyers adicionales: $5 c/u.</p>
    ${isFull(b) && !isFree(b) ? `<p class="ok small">Activo hasta el ${dfmt(b.paid_until)}</p>` : ''}
    ${b.status !== 'activo' ? `<p class="mut small">Cuando VillaGo apruebe tu negocio, tus primeras ${freeT()} ventas son gratis.</p>` : ''}</div>
    ${b.status === 'activo' && !isFree(b) ? `<form id="vpay" class="card list"><h3>Pagar la mensualidad</h3>
      <label>Meses<select name="months" data-vf="months">${[1, 2, 3, 6, 12].map(m => `<option value="${m}" ${+st.months === m ? 'selected' : ''}>${m} ${m === 1 ? 'mes' : 'meses'} · ${fx(price * m)}</option>`).join('')}</select></label>
      ${mg ? pmBox('Pago Móvil de VillaGo', mg, price * (+st.months || 1), rate(), `<p class="mut small">Titular: ${esc(s.mg_pm_name || 'VillaGo')}</p>`) : '<p class="note">Pídele a VillaGo los datos de pago.</p>'}
      <label>Número de referencia<input name="reference" required minlength="4" maxlength="40" inputmode="numeric" placeholder="Últimos dígitos del comprobante"></label>
      <button class="btn" ${pend ? 'disabled' : ''}>${pend ? 'Tienes un pago por confirmar' : 'Ya pagué, avisar a VillaGo'}</button></form>` : ''}
    <div class="card soft"><h3>⭐ Destaca tu negocio</h3><p class="small">Sale de primero en la Vitrina por ${fx(s.biz_featured_price ?? 5)} al mes.</p>
      ${M.tgUrl() ? `<a class="btn3" href="${M.tgUrl()}" target="_blank" rel="noopener">${M.TG} Pedirlo por Telegram</a>` : s.mg_whatsapp ? `<a class="btn3" href="${waLink(s.mg_whatsapp, `Hola VillaGo, quiero destacar "${b.name}" en la Vitrina.`)}" target="_blank" rel="noopener">Pedirlo por WhatsApp</a>` : '<p class="mut small">Pídeselo a VillaGo.</p>'}</div>
    ${st.mPays.length ? `<h3>Mis pagos</h3><div class="list">${st.mPays.map(p => `<div class="it"><div class="row between"><b>${fx(p.amount)} · ${p.months} ${p.months === 1 ? 'mes' : 'meses'}</b><span class="badge ${p.status === 'reportado' ? 'w' : p.status === 'rechazado' ? 'x' : ''}">${p.status === 'reportado' ? 'Por confirmar' : p.status === 'confirmado' ? 'Confirmado' : 'Rechazado'}</span></div><p class="mut small">Ref. ${esc(p.reference)} · ${esc(timeAgo(p.created_at))}${p.note ? ' · ' + esc(p.note) : ''}</p></div>`).join('')}</div>` : ''}`;
}

/* ---------- Admin: Negocios ---------- */
async function loadAdmin() {
  const [b, p] = await Promise.all([
    sb.from('businesses').select('*').order('created_at', { ascending: false }).limit(1000),
    sb.from('business_payments').select('*, businesses(name)').eq('status', 'reportado').order('created_at')
  ]);
  if (b.error) toastErr(b.error);
  st.aBiz = b.data || []; st.aPays = p.data || [];
  if (isAdmin()) { const v = await sb.rpc('biz_views_admin'); st.aViews = Object.fromEntries((v.data || []).map(x => [x.business_id, x])); await loadATesti(); }
  st.list = st.aBiz.filter(x => x.status === 'activo');
  const oh = await sb.rpc('orders_health'); st.aHealth = oh.data || null;
  if (H) await H.loadAdmin();
}
async function loadATesti() { const { data, error } = await sb.rpc('admin_testimonials'); if (!error) st.aTesti = data || []; }
function aTestiHTML() {
  const L = st.aTesti || []; if (!L.length) return '<div class="card soft"><h3>💬 Opiniones</h3><p class="mut small">Todavía no hay opiniones. Se piden solas después de un pedido bien calificado y de la primera venta de cada negocio.</p></div>';
  const pend = L.filter(t => t.status === 'pendiente');
  return `<div class="card"><h3>💬 Opiniones ${pend.length ? `<span class="badge w">${pend.length} por revisar</span>` : ''}</h3><p class="mut small">Solo se muestran las que apruebes. Revisa que no tengan teléfonos, groserías ni datos de otras personas.</p>
    ${L.slice(0, 30).map(t => `<div class="it"><p>“${esc(t.body)}”</p><p class="mut small">${TKIND[t.kind] || t.kind} · ${esc(t.author || 'Sin nombre')}${t.show_name ? '' : ' (pidió solo iniciales)'}${t.business_name ? ' · ' + esc(t.business_name) : ''} · ${esc(timeAgo(t.created_at))} · <b>${t.status}</b></p>
      <div class="row">${t.status !== 'aprobado' ? `<button type="button" class="btn2" data-a="vatset" data-v="${t.id}|aprobado">Publicar</button>` : ''}${t.status !== 'rechazado' ? `<button type="button" class="btn3 danger" data-a="vatset" data-v="${t.id}|rechazado">No publicar</button>` : `<button type="button" class="btn3" data-a="vatset" data-v="${t.id}|pendiente">Volver a revisar</button>`}</div></div>`).join('')}</div>`;
}
// Pedidos que se perdieron y tiendas a las que no les llega el aviso (con el mensaje listo para WhatsApp)
function aHealthHTML() {
  const x = st.aHealth; if (!x) return '';
  const msg = b => `Hola, te escribe VillaGo 👋 Tu tienda "${b.name}" ya recibe pedidos por la app, pero las notificaciones están apagadas y no te vas a enterar cuando te compren.\n\nActívalas en 1 minuto:\n1. Abre VillaGo y entra a Comprar → Mi negocio\n2. Toca "Activar notificaciones" y luego "Permitir"\n\nSi algo no te sale, escríbeme y te ayudo.`;
  const empty = st.aBiz.filter(b => b.status === 'activo' && !b.is_mall && b.items_n === 0).sort((a, b) => a.name.localeCompare(b.name));
  const msg2 = b => `Hola, te escribe VillaGo 👋 Tu tienda "${b.name}" todavía no tiene productos, así que por ahora no sale en la Vitrina.\n\nAhora la cargas pegando tu lista de precios:\n1. Entra a VillaGo → Comprar → Mi negocio\n2. Toca "Pega tu lista" y pega tus precios como los mandas por WhatsApp\n3. Revisa y toca Publicar\n\nLas fotos las puedes poner después. Apenas publiques, tu tienda aparece para todo Villa del Rosario.\n\nSi se te hace más fácil, mándame la lista por aquí y te la cargo yo.`;
  return `<div class="card vhm"><h3>🧾 Salud de los pedidos</h3><p class="small">Últimos 30 días: <b>${x.ok} entregados de ${x.n}</b>.</p>
    ${x.nopush.length ? `<details class="vhd" ${st.aHd ? 'open' : ''}><summary><b>🔕 ${x.nopush.length} de ${x.full} tiendas sin notificaciones</b></summary><p class="mut small">No se enteran cuando les compran. Toca el botón y sale el mensaje escrito.</p>
      ${x.nopush.map(b => `<div class="vhm-i"><span class="vhm-x"><b>${esc(b.name)}</b></span>${b.phone ? `<a class="btn3" href="${waLink(b.phone, msg(b))}" target="_blank" rel="noopener">WhatsApp</a>` : '<small class="mut">Sin teléfono</small>'}</div>`).join('')}</details>` : '<p class="ok small">✅ Todas las tiendas tienen las notificaciones activadas.</p>'}
    ${empty.length ? `<details class="vhd"><summary><b>📦 ${empty.length} tiendas ocultas por no tener productos</b></summary><p class="mut small">Aparecen solas en la Vitrina cuando carguen el primero. También puedes cargarles tú el catálogo desde la lista de abajo.</p>
      ${empty.map(b => `<div class="vhm-i"><span class="vhm-x"><b>${esc(b.name)}</b></span>${b.phone ? `<a class="btn3" href="${waLink(b.phone, msg2(b))}" target="_blank" rel="noopener">WhatsApp</a>` : '<small class="mut">Sin teléfono</small>'}</div>`).join('')}</details>` : ''}
    ${(x.dodge || []).length ? `<details class="vhd"><summary><b>⚠️ ${x.dodge.length} ${x.dodge.length === 1 ? 'tienda pierde' : 'tiendas pierden'} pedidos seguido</b></summary><p class="mut small">Dos o más cancelados o rechazados en 30 días. Pregúntales qué pasa: puede ser falta de atención, o que estén vendiendo por fuera.</p>${x.dodge.map(b => `<div class="vhm-i"><span class="vhm-x"><b>${esc(b.name)}</b><small>${b.lost} perdidos · ${b.ok} entregados</small></span>${b.phone ? `<a class="btn3" href="${waLink(b.phone, `Hola, te escribe VillaGo 👋 Vimos que se cancelaron ${b.lost} pedidos de tu tienda "${b.name}" este mes. ¿Pasó algo? Cuéntame y te ayudamos a que los próximos se vendan.`)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`).join('')}</details>` : ''}
    ${x.lost.length ? `<details class="vhd"><summary><b>Pedidos que no llegaron (${x.lost.length})</b></summary>${x.lost.map(o => `<p class="small">#${o.id} · <b>${esc(o.name)}</b> · ${o.status} a los ${o.mins < 60 ? o.mins + ' min' : Math.round(o.mins / 60) + ' h'}<br><span class="mut">${o.why ? esc(o.why) : o.drv ? 'Había conductor, pero la tienda no confirmó' : 'Sin motivo'}</span></p>`).join('')}</details>` : ''}</div>`;
}
function aEditHTML(b, malls) {
  return `<div class="card soft list vaed"><p style="font-weight:700">Fotos</p>
    <div class="row wrap2" style="align-items:center"><span class="vlogo xl">${logoIn(b)}</span>
      <label class="btn3 file">${b.logo_url ? 'Cambiar logo' : 'Subir logo'}<input type="file" accept="image/*" data-vaup="logo" data-id="${b.id}"></label>
      ${b.logo_url ? `<button type="button" class="btn3 danger" data-a="vanopic" data-v="${b.id}|logo">Quitar logo</button>` : ''}</div>
    ${b.cover_url ? `<img class="vcover" src="${esc(b.cover_url)}" alt="">` : '<p class="mut small">Sin portada. La portada es una foto ancha del local o sus productos.</p>'}
    <div class="row wrap2"><label class="btn3 file">${b.cover_url ? 'Cambiar portada' : 'Subir portada'}<input type="file" accept="image/*" data-vaup="cover" data-id="${b.id}"></label>
      ${b.cover_url ? `<button type="button" class="btn3 danger" data-a="vanopic" data-v="${b.id}|cover">Quitar portada</button>` : ''}</div>
    <form id="vaedform" class="list" data-id="${b.id}">
      <label>Nombre<input name="name" required minlength="2" maxlength="80" value="${esc(b.name)}"></label>
      <div class="grid2"><label>Categoría<select name="category">${catOptions(b.category, true)}</select></label>
      <label>Centro comercial<select name="mall"><option value="">Ninguno</option>${malls.filter(m => m.id !== b.id).map(m => `<option value="${m.id}" ${b.mall_id === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label></div>
      <label>Descripción<textarea name="description" maxlength="400" rows="2">${esc(b.description)}</textarea></label>
      <label>Dirección<input name="address" maxlength="160" value="${esc(b.address)}"></label>
      <div class="grid2"><label>WhatsApp<input name="phone" type="tel" maxlength="14" value="${esc(phoneFmt(b.phone))}"></label><label>Instagram<input name="instagram" maxlength="60" value="${esc(b.instagram)}"></label></div>
      <div class="row" style="align-items:flex-end;gap:8px"><label style="flex:1">Coordenadas<input name="ll" value="${b.lat != null ? b.lat + ', ' + b.lng : ''}" placeholder="10.3225, -72.3160"></label><button type="button" class="btn3" data-a="vanewgps" data-f="vaedform" style="flex:none">📍 Estoy aquí</button></div>
      <button class="btn">Guardar cambios</button></form></div>`;
}
function adminHTML() {
  const s = set(), F = st.aFilter, adm = S.profile && S.profile.role === 'admin';
  const L = st.aBiz.filter(b => F === 'todos' || (F === 'malls' ? b.is_mall : F === 'completo' ? isFull(b) && !isFree(b) : F === 'gratis' ? b.status === 'activo' && isFree(b) : b.status === F));
  const cnt = k => st.aBiz.filter(b => b.status === k).length;
  const malls = st.aBiz.filter(b => b.is_mall);
  const tab = S.aBs || 'lista', nT = (st.aTesti || []).filter(t => t.status === 'pendiente').length;
  const T = [['lista', 'Tiendas'], ['salud', 'Pedidos'], ['hist', 'Historias'], ...(adm ? [['testi', 'Opiniones' + (nT ? ` (${nT})` : '')]] : []), ['nueva', 'Agregar'], ...(adm ? [['precio', 'Precios']] : [])];
  return `<div class="pntabs" role="group" aria-label="Partes de Negocios">${T.map(([k, n]) => `<button type="button" data-a="vabs" data-v="${k}" aria-pressed="${tab === k}">${n}</button>`).join('')}</div>
    ${st.aPays.length ? `<div class="card"><h3>Pagos por confirmar</h3>${st.aPays.map(p => `<div class="it"><b>${esc(p.businesses && p.businesses.name)} · ${fx(p.amount)} · ${p.months} ${p.months === 1 ? 'mes' : 'meses'}</b><p class="mut small">Ref. ${esc(p.reference)} · ${esc(timeAgo(p.created_at))}</p>
      <div class="row"><button type="button" class="btn2" data-a="vapay" data-v="${p.id}|confirmado">Confirmar</button><button type="button" class="btn3 danger" data-a="vapay" data-v="${p.id}|rechazado">Rechazar</button></div></div>`).join('')}</div>` : ''}
    ${tab === 'salud' ? aHealthHTML() || '<p class="mut">Todavía no hay datos de pedidos.</p>' : tab === 'hist' ? (H ? H.adminHTML() : '') : tab === 'testi' ? aTestiHTML() : tab === 'nueva' ? `<form id="vanew" class="card list"><h3>Agregar negocio o centro comercial</h3>
      <label>Nombre<input name="name" required minlength="2" maxlength="80"></label>
      <div class="grid2"><label>Categoría<select name="category">${catOptions('comida', true)}</select></label><label>Centro comercial<select name="mall"><option value="">Ninguno</option>${malls.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label></div>
      <label>Dirección<input name="address" maxlength="160"></label>
      <div class="grid2"><label>Teléfono<input name="phone" type="tel" maxlength="14"></label><label>Instagram<input name="instagram" maxlength="60"></label></div>
      <label>Descripción<textarea name="description" maxlength="400" rows="2"></textarea></label>
      <div class="row" style="align-items:flex-end;gap:8px"><label style="flex:1">Coordenadas (opcional)<input name="ll" placeholder="10.3225, -72.3160"></label><button type="button" class="btn3" data-a="vanewgps" style="flex:none">📍 Estoy aquí</button></div>
      <p class="mut small">Si estás en el local, toca “Estoy aquí”. También puedes copiar las coordenadas de Google Maps (mantén presionado el sitio).</p>
      <label>Nota de fuente (opcional)<input name="source_note" maxlength="200" placeholder="Información pública en Instagram"></label>
      <button class="btn">Agregar (queda activo, con ventas gratis)</button></form>` : tab === 'precio' ? `<form id="vaset" class="card list"><h3>Precios de la Vitrina</h3>
      <div class="grid3"><label>Mensualidad $<input name="biz_price" type="number" step="0.01" min="0" value="${s.biz_price ?? 14.96}"></label>
      <label>Destacado $<input name="biz_featured_price" type="number" step="0.5" min="0" value="${s.biz_featured_price ?? 5}"></label>
      <label>Ventas gratis<input name="biz_free_sales" type="number" inputmode="numeric" step="1" min="1" max="50" value="${s.biz_free_sales ?? 3}"></label></div><p class="mut small">Las ventas gratis se aplican a las tiendas que se registren desde ahora.</p>
      <label>Telegram de atención al cliente (usuario, sin @)<input name="mg_telegram" maxlength="33" value="${esc(s.mg_telegram)}" placeholder="VillaGoAyuda"></label>
      <label>WhatsApp de VillaGo (opcional)<input name="mg_whatsapp" type="tel" maxlength="14" value="${esc(phoneFmt(s.mg_whatsapp))}" placeholder="0412-1234567"></label>
      <button class="btn">Guardar</button></form>` : `<label class="pnq2"><span class="sr">Buscar tienda</span><input type="search" data-lq="blist" placeholder="Nombre, teléfono o categoría" autocomplete="off"></label>
    <div class="pnfl" role="group" aria-label="Filtrar tiendas">${[['todos', 'Todos'], ['pendiente', 'Por aprobar'], ['activo', 'Activos'], ['gratis', 'Ventas gratis'], ['completo', 'Plan pagado'], ['suspendido', 'Suspendidos'], ['malls', 'Centros comerciales']].map(([k, n]) => `<button type="button" data-a="vafilter" data-v="${k}" aria-pressed="${F === k}">${n} <b>${st.aBiz.filter(b => k === 'todos' || (k === 'malls' ? b.is_mall : k === 'completo' ? isFull(b) : b.status === k)).length}</b></button>`).join('')}</div>
    <div class="pl" id="blist">${L.map(b => `<details class="pd" data-k="b${b.id}" data-s="${esc(norm([b.name, b.phone, b.category, b.address, b.status].join(' ')))}"${st.aEdit === b.id || st.aOwner === b.id || st.aConfirm === b.id || (S.pdo || {})['b' + b.id] ? ' open' : ''}><summary><span class="vlogo sm">${logoIn(b)}</span><span class="pd-x"><b>${esc(b.name)}</b><small>${CAT[b.category] ? CAT[b.category][1] : ''}${b.is_mall ? '' : b.items_n ? ` · ${b.items_n} ${b.items_n === 1 ? 'producto' : 'productos'}` : ' · <i class="no">sin productos</i>'}</small></span>${b.status !== 'activo' ? `<span class="badge ${b.status === 'pendiente' ? 'w' : 'x'}">${b.status === 'pendiente' ? 'por aprobar' : 'suspendida'}</span>` : isFree(b) ? `<span class="badge w">🎁 ${b.free_left}</span>` : isFull(b) ? '<span class="badge">completo</span>' : ''}</summary><div class="pd-b">
      <p class="mut small">${CAT[b.category] ? CAT[b.category].join(' ') : ''} · ${b.owner_id ? 'con dueño' : 'sin dueño'} · ${isFree(b) ? `🎁 ${b.free_left === 1 ? 'queda 1 venta gratis' : `quedan ${b.free_left} ventas gratis`}` : isFull(b) ? 'plan hasta ' + dfmt(b.paid_until) : 'sin plan'}${featured(b) ? ' · ⭐ hasta ' + dfmt(b.featured_until) : ''}${b.phone ? ' · ' + esc(phoneFmt(b.phone)) : ''}${adm && st.aViews ? ` · 👁️ ${(st.aViews[b.id] || {}).d30 || 0} visitas (30 días)` : ''}</p>
      <div class="row wrap2">${b.is_mall ? '' : `<button type="button" class="btn2" data-a="vaas" data-v="${b.id}">Cargar catálogo</button>`}<button type="button" class="btn3" data-a="vqr" data-v="${b.id}">Descargar QR</button><button type="button" class="btn2" data-a="vaedit" data-v="${b.id}">${st.aEdit === b.id ? 'Cerrar edición' : 'Editar nombre y fotos'}</button>${!adm ? (b.status === 'pendiente' ? `<button type="button" class="btn2" data-a="vastat" data-v="${b.id}|activo">Aprobar</button>` : b.status === 'activo' ? `<button type="button" class="btn3" data-a="vastat" data-v="${b.id}|suspendido">Suspender</button>` : '') : b.status !== 'activo' ? `<button type="button" class="btn2" data-a="vastat" data-v="${b.id}|activo">Aprobar</button>` : `<button type="button" class="btn3" data-a="vastat" data-v="${b.id}|suspendido">Suspender</button>`}
        ${b.is_mall || !adm ? '' : `<button type="button" class="btn3" data-a="vadays" data-v="${b.id}">+30 días de plan</button>
        <button type="button" class="btn3" data-a="vafeat" data-v="${b.id}">${featured(b) ? 'Quitar destacado' : 'Destacar 30 días'}</button>
        <button type="button" class="btn3" data-a="vaown" data-v="${b.id}">${b.owner_id ? 'Cambiar dueño' : 'Asignar dueño'}</button>`}
        ${adm || b.owner_id !== uid() ? `<button type="button" class="btn3 danger" data-a="vadel" data-v="${b.id}">${st.aConfirm === b.id ? '¿Seguro? Borrar' : 'Borrar'}</button>` : ''}</div>
      ${st.aEdit === b.id ? aEditHTML(b, malls) : ''}
      ${st.aOwner === b.id ? `<form id="vaowner" class="fadd" data-id="${b.id}"><label>Correo de la cuenta VillaGo del dueño<input name="email" type="email" placeholder="Vacío para quitar el dueño"></label><button class="btn2">Guardar</button></form>` : ''}</div></details>`).join('') || '<p class="mut">No hay negocios aquí.</p>'}</div>`}`;
}

/* ---------- Eventos ---------- */
const addDays = (d, n) => { const x = new Date(((d && d >= today()) ? d : today()) + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); };
async function adminUpdate(id, patch, msg) {
  const { error } = await sb.from('businesses').update(patch).eq('id', id);
  if (error) toastErr(error); else { if (msg) toast(msg, 'ok'); await loadAdmin(); M.render(); }
}
async function bizUpdate(patch, msg) {
  const { data, error } = await sb.from('businesses').update(patch).eq('id', st.mine.id).select().single();
  if (error) { toastErr(error); return false; }
  st.mine = data; if (st.mines) st.mines = st.mines.map(x => x.id === data.id ? data : x); if (st.asAdmin) st.asAdmin = data; if (msg) toast(msg, 'ok'); rr(); return true;
}
async function upMedia(file, max, square, prefix, bizId) {
  if (!/^image\//.test(file.type)) throw new Error('Elige una imagen (JPG, PNG o WebP).');
  const blob = await toJpeg(file, max, square);
  const path = `${bizId || st.mine.id}/${prefix}-${Date.now()}.jpg`;
  const { error } = await sb.storage.from(MEDIA).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw error;
  return sb.storage.from(MEDIA).getPublicUrl(path).data.publicUrl;
}
// Carga rápida: varias fotos a la vez, cada una con su nombre y precio
function quickAdd(files) {
  const b = st.mine, all = [...files].filter(f => /^image\//.test(f.type)), L = all.slice(0, 10).map((f, i) => ({ f, i, url: URL.createObjectURL(f) }));
  if (!b || !L.length) { toast('Elige fotos de tus productos.', 'err'); return; }
  if (all.length > 10) toast('Vamos de 10 en 10: tomamos las primeras 10 fotos.');
  const ov = document.createElement('div'); let busy = false, ok = 0;
  ov.className = 'vpov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Carga rápida');
  ov.innerHTML = `<form class="vpov-box vqk" novalidate><div class="vqk-h"><div><h2>Carga rápida</h2><p class="mut small">Ponle nombre y precio a cada foto.</p></div><button type="button" class="vqk-x" data-q="x" aria-label="Cerrar">✕</button></div>
    ${L.map(x => `<div class="vqk-i" data-i="${x.i}"><img src="${x.url}" alt="Foto ${x.i + 1}"><div><input name="n${x.i}" maxlength="80" placeholder="Nombre" aria-label="Nombre de la foto ${x.i + 1}" autocomplete="off"><span class="vprin"><b aria-hidden="true">$</b><input name="p${x.i}" type="number" inputmode="decimal" step="0.01" min="0.01" placeholder="0.00" aria-label="Precio de la foto ${x.i + 1} en dólares"></span></div><button type="button" class="vqk-r" data-q="r" aria-label="Quitar la foto ${x.i + 1}">✕</button></div>`).join('')}
    <button class="btn">Publicar ${L.length === 1 ? 'producto' : L.length + ' productos'}</button><p class="mut small">Precios en dólares. Después puedes agregarles descripción, sección u oferta.</p></form>`;
  document.body.appendChild(ov);
  const rows = () => [...ov.querySelectorAll('.vqk-i')], btn = ov.querySelector('.btn');
  const label = () => { const n = rows().length; btn.textContent = 'Publicar ' + (n === 1 ? 'producto' : n + ' productos'); };
  const done = async () => { L.forEach(x => URL.revokeObjectURL(x.url)); ov.remove(); document.removeEventListener('keydown', key); if (ok) { await loadMineTab(); rr(); } };
  const ask = () => { if (busy) return; if (rows().some(e => e.querySelector('input').value.trim()) && !window.confirm('¿Salir sin publicar lo que falta?')) return; done(); };
  const key = e => { if (e.key === 'Escape') ask(); }; document.addEventListener('keydown', key);
  ov.addEventListener('click', e => { const q = e.target.closest('[data-q]'); if (e.target === ov || (q && q.dataset.q === 'x')) ask(); else if (q && !busy) { q.closest('.vqk-i').remove(); if (rows().length) label(); else done(); } });
  ov.addEventListener('input', e => e.target.classList.remove('err'));
  ov.addEventListener('submit', async e => {
    e.preventDefault(); e.stopPropagation(); if (busy) return;
    const J = rows().map(el => { const x = L[+el.dataset.i], [n, p] = el.querySelectorAll('input'), pr = Number(String(p.value).replace(',', '.')); const bn = n.value.trim().length < 2, bp = !(pr > 0 && pr <= 100000); n.classList.toggle('err', bn); p.classList.toggle('err', bp); return { el, x, name: n.value.trim(), price: Math.round(pr * 100) / 100, bad: bn ? n : bp ? p : null }; });
    const bad = J.find(j => j.bad); if (bad) { toast('Falta el nombre o el precio en una foto. Si no la quieres, quítala con la ✕.', 'err'); bad.bad.focus(); return; }
    busy = true; btn.disabled = true; let fail = null; const base = st.mProducts.length, total = J.length, n0 = ok;
    for (const [i, j] of J.entries()) {
      btn.textContent = `Subiendo ${i + 1} de ${total}…`; let u = null;
      try {
        u = await upMedia(j.x.f, 900, true, 'p' + j.x.i, b.id);
        const { error } = await sb.from('products').insert({ business_id: b.id, name: j.name, price: j.price, photo_url: u, available: true, media: [], sort: base + i });
        if (error) throw error; ok++; j.el.remove();
      } catch (err) { if (u) rmMedia(u); fail = err; j.el.classList.add('bad'); }
    }
    busy = false; btn.disabled = false;
    if (fail) { label(); toastErr(fail); if (ok > n0) toast(`Se publicaron ${ok - n0}. Quedaron ${rows().length} por subir: toca Publicar otra vez.`); return; }
    sfx('ok'); toast(ok === 1 ? '¡Producto publicado!' : `¡${ok} productos publicados!`, 'ok'); await done();
  });
}
// «Pega tu lista»: se descarga solo cuando el comerciante la abre
let lpP = null;
const lpLoad = () => lpP || (lpP = new Promise((ok, no) => {
  const c = document.createElement('link'), j = document.createElement('script'); c.rel = 'stylesheet'; c.href = 'lista.css'; j.src = 'lista.js'; let n = 0;
  const done = () => { if (++n === 2) ok(); }, bad = () => { lpP = null; c.remove(); j.remove(); no(new Error('No se pudo abrir. Revisa tu conexión e intenta otra vez.')); };
  c.onload = j.onload = done; c.onerror = j.onerror = bad; document.head.append(c, j);
}));
async function openLista(btn) {
  const b = st.mine; if (!b || document.querySelector('.lp-ov')) return; if (btn) btn.disabled = true;
  try { await lpLoad(); listaUI(); }
  catch (e) { toastErr(e); }
  if (btn) btn.disabled = false;
}
function listaUI(items) {
  const b = st.mine;
  window.MGLP({ items, app: 'VillaGo', pre: 'vg_', sb, b, have: [...st.mProducts], rate: rate(), esc, fx, bsf, norm, toast, toastErr, sfx, up: (f, p) => upMedia(f, 900, true, p, b.id), rm: u => rmMedia(u), done: async () => { await loadMineTab(); rr(); } });
}
// Foto directa desde el catálogo, sin abrir el producto
async function prodFoto(id, f, box) {
  const p = st.mProducts.find(x => String(x.id) === id); if (!p || !box || box.classList.contains('up')) return; box.classList.add('up'); let u = null;
  try { u = await upMedia(f, 900, true, 'p' + id.slice(0, 6)); const { error } = await sb.from('products').update({ photo_url: u }).eq('id', p.id); if (error) throw error; p.photo_url = u; sfx('ok'); toast('Foto guardada.', 'ok'); rr(); }
  catch (e) { if (u) rmMedia(u); toastErr(e); box.classList.remove('up'); }
}
// «Escanea tus productos»: código de barras con la cámara; revisión y fotos las pone la misma pantalla de la lista
let scP = null;
const scLoad = () => scP || (scP = new Promise((ok, no) => {
  const c = document.createElement('link'), j = document.createElement('script'); c.rel = 'stylesheet'; c.href = 'escaner.css'; j.src = 'escaner.js'; let n = 0;
  const done = () => { if (++n === 2) ok(); }, bad = () => { scP = null; c.remove(); j.remove(); no(new Error('No se pudo abrir. Revisa tu conexión e intenta otra vez.')); };
  c.onload = j.onload = done; c.onerror = j.onerror = bad; document.head.append(c, j);
}));
async function openScan(btn) {
  const b = st.mine; if (!b || document.querySelector('.vpov')) return; if (btn) btn.disabled = true;
  try { await Promise.all([scLoad(), lpLoad()]); window.MGSC({ app: 'VillaGo', sb, b, have: st.mProducts, esc, fx, toast, buzz, next: I => listaUI(I) }); } catch (e) { toastErr(e); }
  if (btn) btn.disabled = false;
}
/* ---------- Arma tu helado ---------- */
const isHel = b => /helad|gelat|yogur|barquilla|paleta/i.test(`${b.name} ${b.description || ''}`);
function helBtn() {
  const b = st.mine, p = st.mProducts.find(x => x.opts); if (!b || !(p || isHel(b) || (st.asAdmin && b.category === 'comida'))) return '';
  return `<button type="button" class="hel-c sm" data-a="vhel"><img src="helado/vaso.webp" alt="" width="150" height="196"><span><b>${p ? 'Tu menú de helados' : 'Activa «Arma tu helado»'}</b><small>${p ? `${p.opts.f.filter(f => f.on).length} sabores disponibles. Toca para cambiarlos.` : 'Tus clientes escogen sabores y extras, y te llega el pedido clarito.'}</small></span></button>`;
}
function pruneMix() {
  if (cart.biz !== st.biz.id || !(cart.mix || []).length) return;
  const n = cart.mix.length; cart.mix = cart.mix.filter(m => { const p = st.products.find(x => x.id === m.id && x.available); return p && mixOf(p.opts, m.sel); });
  if (cart.mix.length < n) { saveCart(); toast('Algo de tu helado se acabó y lo quitamos del carrito. Ármalo otra vez.', 'err'); }
}
// Se abre en una ventana aparte (helado/) que solo se descarga al tocarla
function openHelado(p, mode) {
  if (document.querySelector('.hel-ov')) return;
  const own = mode === 'own', demo = own ? !!(p && p.demo) : !!st.biz.demo, b = own && !demo ? st.mine : st.biz;
  const ov = document.createElement('div'), pr = document.createElement('i'); ov.className = 'hel-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Arma tu helado');
  pr.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)'; document.body.append(pr); const cs = getComputedStyle(pr), sat = cs.paddingTop, sab = cs.paddingBottom; pr.remove();
  const close = () => { ov.remove(); document.documentElement.style.overflow = ''; delete window.MGHEL; };
  window.MGHEL = { mode: own ? 'own' : 'cli', opts: p && p.opts, shop: b.name, demo, del1: !!(b.delivery && b.lat != null), theme: document.documentElement.dataset.theme || '', sat, sab, bs: v => bsf(v, rate()), close,
    add: sel => {
      if (!st.biz || !mixOf(p.opts, sel)) { close(); toast('Algo de ese helado ya no está. Ármalo otra vez.', 'err'); return; }
      if (st.mine && st.mine.id === b.id) { close(); toast('Así lo arman tus clientes. No puedes pedirle a tu propio negocio.'); return; }
      if (cart.biz !== b.id) cart = { biz: b.id, items: {}, mix: [] };
      if ((cart.mix || []).length >= 20) { close(); toast('Llegaste al máximo de helados en un pedido.', 'err'); return; }
      cart.mix = [...(cart.mix || []), { k: 'm' + Date.now().toString(36), id: p.id, sel, q: 1 }]; saveCart(); close(); sfx('ok'); toast('Tu helado está en el pedido 🍦', 'ok'); rr();
    },
    save: async opts => {
      if (demo) { try { localStorage.setItem('vg_demo_hel', JSON.stringify(opts)); } catch (e) { /* sin espacio */ } close(); openDemo(true); rr(); toast('Menú de ejemplo guardado. Míralo como cliente.', 'ok'); return ''; }
      const { error } = p ? await sb.from('products').update({ opts }).eq('id', p.id)
        : await sb.from('products').insert({ business_id: b.id, name: 'Arma tu helado', description: 'Escoge el envase, los sabores y los extras.', price: 1, available: true, opts });
      if (error) return /products_opts_ok/.test(error.message) ? 'Revisa los sabores y los precios.' : /fetch|network/i.test(error.message) ? 'Sin conexión. Intenta otra vez.' : error.message;
      close(); sfx('ok'); toast(p ? 'Menú guardado.' : '¡Listo! Tus clientes ya pueden armar su helado.', 'ok'); await loadMineTab(); rr(); return '';
    },
    del: own && p && !demo ? async () => {
      if (!window.confirm('¿Quitar «Arma tu helado»? Se borran tus sabores y precios. Si es solo por hoy, mejor márcalo como agotado en tu catálogo.')) return;
      const { error } = await sb.from('products').delete().eq('id', p.id); if (error) { toastErr(error); return; }
      close(); toast('Lo quitamos de tu tienda.'); await loadMineTab(); rr();
    } : null };
  ov.innerHTML = '<iframe src="helado/index.html" title="Arma tu helado"></iframe>'; document.documentElement.style.overflow = 'hidden'; document.body.append(ov);
}
/* Heladería de ejemplo: solo para el administrador y solo en su teléfono. No consulta ni guarda nada en el servidor. */
const DEMO = -1;
const DEMO_OPTS = () => ({ k: 'helado', b: ['cone', 'cup', 'tub'], p: { cone: [1, 1.8, 2.5], cup: [1.2, 2, 2.8], tub: [7, 7.5, 8] }, s: { choc: .3, fres: .3, areq: .3, parc: .3 }, t: { lluv: 0, chis: .3, mani: .3, whip: .5, cher: 0, cook: .4, waf: .4, straw: .4 },
  f: [['Mantecado', '#FFD2AE', 'blanco', 1], ['Coco', '#FFFAF6', 'blanco', 2], ['Guanábana', '#F6F6E4', 'blanco', 2], ['Galleta', '#F1EBE0', 'blanco', 1, '#2B1F1C'], ['Torta de queso', '#FFE3CC', 'blanco', 1, 0, '#D7263D'], ['Parchita', '#FF8C2E', 'amarillo', 2, '#2E2014'], ['Piña', '#FFAE6B', 'amarillo', 2], ['Mango', '#FFAE1F', 'naranja', 2], ['Mandarina', '#FF8B2B', 'naranja', 2], ['Fresa', '#F98BA4', 'rosa', 2, '#D9304F'], ['Chicle', '#FFA9D4', 'rosa', 1, '#58B7F0'], ['Patilla', '#FF5C66', 'rojo', 2, '#2A1717'], ['Frutos rojos', '#D22A48', 'rojo', 2, 0, '#8E0F2E'], ['Mora', '#8E3B80', 'morado', 2], ['Uva', '#A57BD6', 'morado', 2], ['Pitufo', '#69B7F5', 'azul', 1], ['Algodón de azúcar', '#A9D8FF', 'azul', 1, 0, '#FF9CCB'], ['Menta con chocolate', '#A6C3E3', 'verde', 1, '#3A2119'], ['Limón', '#DDF08A', 'verde', 2], ['Pistacho', '#BCCB7C', 'verde', 1, '#7E8F3C'], ['Chocolate', '#6E3F27', 'marron', 3], ['Choco avellana', '#8F5B38', 'marron', 3, '#E2B078'], ['Arequipe', '#DDA15A', 'marron', 1, 0, '#A85F1C'], ['Café', '#A87A55', 'marron', 1]]
    .map((a, i) => ({ i, n: a[0], h: a[1], g: a[2], t: a[3], ...(a[4] ? { c: a[4] } : {}), ...(a[5] ? { v: a[5] } : {}), on: a[0] !== 'Uva' })) });
function openDemo(quiet) {
  if (!isAdmin()) { st.biz = null; return; }
  let o = null; try { o = JSON.parse(localStorage.getItem('vg_demo_hel')); } catch (e) { /* de fábrica */ }
  if (!o || !Array.isArray(o.f) || !o.f.length || !o.p || Array.isArray(o.p)) o = DEMO_OPTS();
  const pr = o.b.flatMap(k => o.p[k]).filter(v => v != null);
  st.biz = { id: DEMO, demo: true, name: 'Heladería de ejemplo', category: 'comida', description: 'Una vitrina de muestra para enseñar cómo funciona VillaGo en una heladería.', status: 'activo', free_left: 3, delivery: true, pickup: true, lat: 10.061, lng: -72.552, address: 'Villa del Rosario', logo_url: 'helado/especial.webp', cover_url: 'helado/portada.webp',
    pm_bank: 'Banco de EJEMPLO', pm_phone: '0400-0000000', pm_id: 'V-00.000.000' };
  st.products = [{ id: -10, demo: true, business_id: DEMO, name: 'Arma tu helado', price: Math.min(...pr), available: true, opts: o },
    { id: -11, name: 'Barquilla triple', description: 'Solo para retirar. Mora, mandarina y menta, con sirope de fresa', section: 'Listos para pedir', price: 3, pick: true, available: true, photo_url: 'helado/barquilla.webp', media: [] },
    { id: -12, name: 'Vaso especial', description: 'Tres bolas con chocolate, cereza y galleta', section: 'Listos para pedir', price: 3.5, available: true, photo_url: 'helado/especial.webp', media: [] }];
  if (cart.biz === DEMO) pruneMix();
  if (!quiet) { st.bTab = 'prod'; st.bq = ''; st.bTesti = []; st.checkout = false; goTop(); rr(); }
}
function demoQuote() {
  if (!st.dest) { st.dest = [10.326, -72.312]; st.destLabel = st.destLabel || 'Casa de ejemplo, frente a la plaza'; st.demoDest = true; }
  st.quote = { price: 1.5, total: 1.5, discount: 0, distance_km: 2.1, bs_rate: rate() }; if (st.checkout) rr();
}
// Al pedir en la vitrina de ejemplo se muestra cómo le llega a la heladería
function demoOrder(L) {
  const del = st.ful === 'delivery', sub = cartTotal(), ov = document.createElement('div'); let k = 0; ov.className = 'vpov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Pedido de ejemplo');
  const o = { order_items: L.map(l => ({ qty: l.q, name: l.p.name, price: l.p.price, opts: l.p.mix ? { t: l.p.mix.t, f: l.p.mix.f, x: l.p.mix.x, who: l.p.mix.who } : null })) };
  const E = [['Nuevo', 'Aceptar pedido', del ? 'Un conductor ya aceptó llevarlo. Revisa el pago y acéptalo.' : 'El cliente lo pagará antes de llegar. Acéptalo para que te mande la captura.'], ['En preparación', 'Ya está listo', 'Al cliente le avisamos que lo estás preparando.'], ['Listo', del ? 'Entregado al conductor' : 'Entregado', del ? 'El conductor va por él y el cliente lo sigue en el mapa.' : 'Al cliente le avisamos que ya puede pasar a buscarlo.'], ['Entregado', '', `Venta completa. Los ${fx(sub)} son tuyos: VillaGo no cobra comisión por lo que vendes.`]];
  const draw = () => { const e = E[k]; ov.innerHTML = `<div class="vpov-box hel-do"><button type="button" class="vpov-x" data-o="x" aria-label="Cerrar">✕</button><p class="mut small">🏪 Así lo ve la heladería · Ejemplo</p>
    <div class="card vorder"><div class="row between"><div><b>Pedido #120 · Cliente de ejemplo</b><p class="mut small">Ahora mismo · ${del ? '🏍️ Delivery VillaGo' : '🏪 Lo retira en la tienda'}</p></div><span class="badge${k ? '' : ' w'}">${e[0]}</span></div>
    ${itemsHTML(o)}<p class="small"><b>${fx(sub)}</b> (${bsf(sub, rate())}) · ${PAY[st.pay]}</p>${st.notes ? `<p class="note small">📝 ${esc(st.notes)}</p>` : ''}<p class="small">${e[2]}</p></div>
    ${e[1] ? `<button type="button" class="btn vbig" data-o="n">${e[1]}</button>` : '<button type="button" class="btn vbig" data-o="x">Volver a la vitrina</button>'}</div>`; };
  draw(); sfx('ok'); document.body.append(ov);
  cart = { biz: null, items: {} }; saveCart(); st.checkout = false; st.notes = ''; goTop(); rr();
  ov.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (e.target === ov || (b && b.dataset.o === 'x')) { ov.remove(); return; } if (b) { k++; sfx('tap'); draw(); } });
}
const rmMedia = url => { const p = pathOf(url); if (p) sb.storage.from(MEDIA).remove([p]); };

function addToCart(id, d) {
  const b = st.biz; if (!b) return;
  const pm = st.products.find(x => x.id === id); if (pm && pm.opts) { openHelado(pm); return; }
  const mx = (cart.mix || []).find(m => m.k === id);
  if (mx) { mx.q = Math.min(50, mx.q + d); if (mx.q < 1) cart.mix = cart.mix.filter(m => m !== mx); saveCart(); sfx('tap'); rr(); return; }
  if (cart.biz !== b.id) {
    if (d < 0) return;
    if (cart.biz && (Object.values(cart.items).some(n => n > 0) || (cart.mix || []).length)) toast(`Empezamos un pedido nuevo en ${b.name}.`);
    cart = { biz: b.id, items: {} };
  }
  const n = Math.max(0, Math.min(50, (cart.items[id] || 0) + d));
  if (n) cart.items[id] = n; else delete cart.items[id];
  const fly = d > 0 && flyFrom(id);
  saveCart(); sfx('tap'); rr(); if (fly) fly();
}
// La foto del producto vuela al carrito al agregarlo
function flyFrom(id) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return null;
  const im = document.querySelector('.vpov-sl img') || document.querySelector('#vp-' + id + ' .vp-img img'); if (!im) return null;
  const a = im.getBoundingClientRect(), src = im.currentSrc || im.src; if (!a.width) return null;
  return () => {
    const to = $('#hcart'), z = to && to.getBoundingClientRect(); if (!z || !z.width) return;
    const f = document.createElement('img'), w = Math.min(a.width, 170); f.src = src; f.alt = ''; f.className = 'fly3'; f.style.cssText = `width:${w}px;height:${w}px;left:${a.left + (a.width - w) / 2}px;top:${a.top + (a.height - w) / 2}px`;
    document.body.appendChild(f);
    const dx = z.left + z.width / 2 - (a.left + a.width / 2), dy = z.top + z.height / 2 - (a.top + a.height / 2);
    f.animate([{ transform: 'none', borderRadius: '20px' }, { transform: `translate(${dx * .35}px,${Math.min(-40, dy * .45)}px) scale(.62) rotate(-8deg)`, borderRadius: '40%', offset: .45 }, { transform: `translate(${dx}px,${dy}px) scale(.1) rotate(14deg)`, borderRadius: '50%', opacity: .7 }], { duration: 620, easing: 'cubic-bezier(.45,.05,.4,1)' }).finished
      .catch(() => {}).then(() => { f.remove(); to.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' }); });
  };
}

panel.addEventListener('input', e => {
  if (S.view !== 'v') return;
  const el = e.target;
  if (el.id === 'vq') {
    const was = !!st.q.trim(); st.q = el.value;
    if (was !== !!st.q.trim()) { rr(); const i = $('#vq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    else { const l = $('#vlist'); if (l) l.innerHTML = listHTML(); }
    return;
  }
  if (el.id === 'vpq') { st.pq = el.value; const g = $('#vmgrid'); if (g) g.innerHTML = mGridHTML(); return; }
  if (el.id === 'vbq') { st.bq = el.value; bqApply(); return; }
  if (el.name === 'price' && el.closest('#vprod')) { const x = $('#vpbs'); if (x) x.textContent = +el.value > 0 ? '≈ ' + bsf(+el.value, rate()) : 'En dólares. Te mostramos cuánto es en bolívares.'; return; }
  if (el.dataset.vref) { st.payRef[el.dataset.vref] = el.value; return; }
  if (el.dataset.vholder) { st.payHolder[el.dataset.vholder] = el.value; return; }
  if (el.dataset.vf) st[el.dataset.vf] = el.value;
});
panel.addEventListener('change', async e => {
  if (S.view !== 'v' && S.view !== 'a') return;
  const el = e.target;
  if (el.dataset.vpfoto) { const f = el.files[0]; el.value = ''; if (f) prodFoto(el.dataset.vpfoto, f, el.closest('.vmp-f')); return; }
  if (el.dataset.vquick) { const fs = [...(el.files || [])]; el.value = ''; if (fs.length) quickAdd(fs); return; }
  if (el.dataset.vhis) { const file = el.files && el.files[0]; el.value = ''; if (H && file) H.pick(file); return; }
  if (el.dataset.vproof) {
    const id = +el.dataset.vproof, file = el.files && el.files[0]; el.value = ''; if (!file) return;
    if (!/^image\//.test(file.type)) { toast('Elige una foto de la captura.', 'err'); return; }
    try { const blob = await toJpeg(file, 1400, false); if (st.proof[id]) URL.revokeObjectURL(st.proof[id].url); st.proof[id] = { blob, url: URL.createObjectURL(blob) }; sfx('tap'); rr(); toast('¡Captura lista! Ahora toca el botón verde.', 'ok'); }
    catch (err) { toastErr(err); }
    return;
  }
  if (el.id === 'vopen') { st.openNow = el.checked; const l = $('#vlist'); if (l) l.innerHTML = listHTML(); return; }
  if (el.dataset.vf) { st[el.dataset.vf] = el.value; if (el.dataset.vf === 'months') rr(); return; }
  const ak = el.dataset.vaup;
  if (ak) {
    const id = +el.dataset.id, file = el.files && el.files[0]; el.value = ''; if (!file) return;
    try {
      toast('Subiendo foto…');
      const x = st.aBiz.find(y => y.id === id), old = x && x[ak + '_url'];
      const url = await upMedia(file, ak === 'logo' ? 400 : 1400, ak === 'logo', ak, id);
      const { error } = await sb.from('businesses').update({ [ak + '_url']: url }).eq('id', id);
      if (error) { rmMedia(url); throw error; }
      rmMedia(old); toast(ak === 'logo' ? 'Logo actualizado.' : 'Portada actualizada.', 'ok'); await loadAdmin(); M.render();
    } catch (err) { toastErr(err); }
    return;
  }
  if (el.dataset.vpm) {
    const files = [...(el.files || [])]; el.value = ''; if (!files.length) return;
    st.pm = st.pm || [];
    if (el.dataset.vpm === 'img') {
      for (const f of files) {
        if (st.pm.filter(m => m.t === 'img').length >= 5) { toast('Máximo 5 fotos extra.'); break; }
        if (!/^image\//.test(f.type)) { toast('Eso no es una foto.', 'err'); continue; }
        const blob = await toJpeg(f, 1400, false); st.pm.push({ t: 'img', blob, prev: URL.createObjectURL(blob) });
      }
    } else {
      const f = files[0];
      if (st.pm.filter(m => m.t === 'vid').length >= 2) { toast('Máximo 2 videos.'); return; }
      if (!/^video\//.test(f.type)) { toast('Elige un video.', 'err'); return; }
      const d = await vidLen(f);
      if (d < 0) { toast('No pudimos leer ese video. Prueba con otro.', 'err'); return; }
      if (d > VMAX) { toast(`El video dura ${Math.round(d)} segundos. El máximo es 7 segundos: recórtalo y vuelve a subirlo.`, 'err'); return; }
      if (f.size > 20 * 1048576) { toast('El video pesa mucho (máx. 20 MB). Grábalo en menor calidad.', 'err'); return; }
      st.pm.push({ t: 'vid', blob: f, d, prev: URL.createObjectURL(f) });
    }
    sfx('tap'); pmRedraw(); return;
  }
  if (el.name === 'photo' && el.closest('#vprod')) {
    const file = el.files && el.files[0], img = $('#vphprev'); if (!file || !img) return;
    if (!/^image\//.test(file.type)) { toast('Elige una foto (JPG, PNG o WebP).', 'err'); el.value = ''; return; }
    img.src = URL.createObjectURL(file); img.hidden = false; el.closest('.vphoto').classList.add('has');
    const n = panel.querySelector('#vprod [name=name]'); if (n && !n.value) n.focus();
    return;
  }
  const k = el.dataset.vup; if (!k) return;
  const file = el.files && el.files[0]; el.value = ''; if (!file) return;
  try {
    toast('Subiendo foto…');
    const old = st.mine[k + '_url'];
    const url = await upMedia(file, k === 'logo' ? 400 : 1400, k === 'logo', k);
    if (await bizUpdate({ [k + '_url']: url }, k === 'logo' ? 'Logo actualizado.' : 'Portada actualizada.')) rmMedia(old);
  } catch (err) { toastErr(err); }
});
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || b.dataset.a[0] !== 'v' || !/^v[a-z]+$/.test(b.dataset.a)) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (H && /^vhis/.test(a)) { await H.act(a, v); return; }
  if (a === 'vtab') { st.tab = v; st.confirm = null; if (v === 'shop' && !st.mine) st.biz = st.biz || null; if (S.view !== 'v') { st.biz = null; M.goView('v'); return; } goTop(); rr(); await load(); }
  else if (a === 'vcat') { st.cat = v; rr(); }
  else if (a === 'vmall') { st.mall = v ? +v : null; st.biz = null; st.checkout = false; st.cat = ''; goTop(); rr(); }
  else if (a === 'vfeatoff') {
    if (!isAdmin()) return;
    const b = st.list.find(x => x.id === +v); if (!b) return;
    if (st.confirm !== 'fo' + b.id) { st.confirm = 'fo' + b.id; toast(`Toca otra vez para quitar «${b.name}» de destacados.`); setTimeout(() => { if (st.confirm === 'fo' + b.id) st.confirm = null; }, 4000); return; }
    st.confirm = null;
    const { error } = await sb.from('businesses').update({ featured_until: null }).eq('id', b.id);
    if (error) { toastErr(error); return; }
    b.featured_until = null; const ab = (st.aBiz || []).find(x => x.id === b.id); if (ab) ab.featured_until = null;
    toast(`«${b.name}» ya no está en destacados.`, 'ok'); const l = $('#vlist'); if (l) l.innerHTML = listHTML(); else rr();
  }
  else if (a === 'vbiz') { st.tab = 'shop'; if (!st.loaded) await loadList(); await openBiz(+v); }
  else if (a === 'vcone') {
    if (v === 'retiro') st.ful = 'retiro';
    else for (const l of coneLines()) {
      const t = v === 'cup' && coneTo(l), m = l.sel && cart.mix.find(x => x.k === l.p.id);
      if (t) m.sel = t.sel; else if (m) cart.mix = cart.mix.filter(x => x !== m); else delete cart.items[l.p.id];
    }
    saveCart(); sfx('tap'); toast(v === 'retiro' ? 'Listo: lo retiras en la tienda.' : v === 'cup' ? 'Listo: mismos sabores, ahora va por delivery.' : 'La quitamos de tu pedido.', 'ok'); rr();
  }
  else if (a === 'vdemo') await openBiz(DEMO);
  else if (a === 'vdemoown') openHelado(st.products.find(p => p.opts), 'own');
  else if (a === 'vhel') openHelado(st.mProducts.find(p => p.opts) || null, 'own');
  else if (a === 'vback') { st.biz = null; st.checkout = false; goTop(); rr(); }
  else if (a === 'vbtab') { st.bTab = v; rr(); }
  else if (a === 'vplus' || a === 'vminus') addToCart(v[0] === 'm' ? v : +v, a === 'vplus' ? 1 : -1);
  else if (a === 'vcheckout') {
    st.checkout = true; st.coStep = 'cart'; goTop(); if (gcOn() && M.gc().peek) M.gc().peek().then(x => { if (x && st.checkout) rr(); }).catch(() => {});
    if (!st.code && S.code && vCups().some(c => c.code === S.code)) st.code = S.code;
    if (!st.dest && S.origin) { st.dest = S.origin; st.destLabel = st.destLabel || S.oref || ''; }
    if (!st.biz.delivery || st.biz.lat == null) st.ful = 'retiro';
    rr(); requoteDel();
  }
  else if (a === 'vnocheck') { st.checkout = false; rr(); }
  else if (a === 'vstep') { st.coStep = v; goTop(); rr(); if (v === 'pay') { requoteDel(); autoLoc(); } }
  else if (a === 'vempty') { cart = { biz: null, items: {} }; saveCart(); st.checkout = false; toast('Vaciaste el carrito.'); rr(); }
  else if (a === 'vful') { st.ful = v; rr(); autoLoc(); }
  else if (a === 'vnewp') { const [bid, pid] = v.split('|'); st.tab = 'shop'; st.focusP = +pid; await openBiz(+bid); focusProd(); }
  else if (a === 'vgcp') { st.tab = 'gc'; M.goView('v'); await M.gc().load(true); M.gc().pick(v); rr(); return; }
  else if (a === 'vabre') { st.tab = 'shop'; st.mall = null; st.biz = null; st.checkout = false; st.q = ''; st.cat = v; st.openNow = true; M.goView('v'); }
  else if (a === 'vpromo') {
    const [bid, pid] = (v || '').split('|');
    st.tab = 'shop'; st.mall = null; st.checkout = false; st.cat = ''; st.q = ''; st.biz = null;
    if (bid) { st.openId = +bid; st.focusP = +pid; }
    M.goView('v');
  }
  else if (a === 'vsec') { const el = document.getElementById('vsec-' + v); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  else if (a === 'vveh') { if (v === 'moto' && vNoMoto(st.biz)) { toast(NOMOTO.replace('servicio', 'delivery')); return; } st.veh = v; rr(); requoteDel(); }
  else if (a === 'vpay') { st.pay = v; rr(); }
  else if (a === 'vcup') { st.code = v || ''; rr(); requoteDel(); }
  else if (a === 'vgps') {
    b.textContent = 'Ubicando…';
    try {
      st.dest = await locate(); rr(); requoteDel();
      if (!st.destLabel && M.reverseName) { const n = await M.reverseName(st.dest); if (n && !st.destLabel) { st.destLabel = n; rr(); } }
    } catch (err) { toast(err.message, 'err'); rr(); }
  }
  else if (a === 'vorder') placeOrder(v || null);
  else if (a === 'vrefind') {
    b.disabled = true; const { error } = await sb.rpc('order_find_driver', { p_order: +v });
    if (error) toastErr(error); else { sfx('ok'); toast('Buscando otro conductor…', 'ok'); } await loadOrders(); rr();
  }
  else if (a === 'vrelc') {
    b.disabled = true; const { error } = await sb.rpc('release_order_driver', { p_order: +v });
    if (error) toastErr(error); else toast('Les avisamos a todos los conductores.', 'ok');
  }
  else if (a === 'vride' || a === 'vbuy') {
    const x = st.biz, ll = [x.lat, x.lng];
    if (a === 'vride') { S.svc = 'viaje'; S.dest = ll; S.dref = x.name; S.dauto = false; S.pick = S.origin ? 'none' : 'origin'; }
    else { S.svc = 'envio'; S.origin = ll; S.oref = x.name; S.oauto = false; S.pick = 'dest'; S.pkgKind = { comida: 'comida', ropa: 'ropa', calzado: 'ropa' }[x.category] || 'paquete'; S.pkgDesc = `Comprar en ${x.name}: `; }
    M.goView('p'); M.requote();
  }
  else if (a === 'vtrack') M.goView('p');
  else if (a === 'vocancel') {
    st.confirm = 'oc' + v; rr();
  }
  else if (a === 'vocno') { st.confirm = null; rr(); }
  else if (a === 'vagain') {
    const o = st.orders.find(x => x.id === +v); if (!o) return;
    if (cartCount() && cart.biz !== o.business_id && !window.confirm('Tienes otro carrito empezado. ¿Lo cambias por este pedido?')) return;
    st.tab = 'shop'; st.mall = null; await openBiz(o.business_id);
    if (!st.biz || st.biz.id !== o.business_id) return;
    if (!isFull(st.biz)) { toast('Esta tienda no está recibiendo pedidos por la app ahora.'); return; }
    const items = {}; let miss = 0;
    const mix = [];
    for (const i of o.order_items || []) { const h = i.opts && i.opts.sel && st.products.find(x => x.id === i.product_id && x.available && x.opts);
      if (i.opts) { if (h && mixOf(h.opts, i.opts.sel)) mix.push({ k: 'm' + i.id, id: h.id, sel: i.opts.sel, q: i.qty }); else miss++; continue; }
      const p = st.products.find(x => x.id === i.product_id && x.available); if (p) items[p.id] = i.qty; else miss++; }
    if (!Object.keys(items).length && !mix.length) { toast('Esos productos ya no están disponibles. Mira lo que hay hoy.'); return; }
    cart = { biz: st.biz.id, items, mix }; saveCart(); st.checkout = true; st.coStep = 'cart'; goTop(); rr();
    toast(miss ? 'Armamos tu pedido con lo que hay hoy: algo ya no está disponible.' : 'Tu pedido está listo otra vez. Revisa y continúa.', 'ok');
  }
  else if (a === 'vocwhy') {
    const k = v.indexOf('|'); st.confirm = null; b.disabled = true;
    const { error } = await sb.rpc('cancel_order', { p_order: +v.slice(0, k), p_reason: v.slice(k + 1) });
    if (error) toastErr(error); else toast('Pedido cancelado.'); await loadOrders(); rr();
  }
  else if (a === 'vstar') { const [o, n] = v.split('|'); st.rateFor[o] = +n; rr(); }
  else if (a === 'vrate') {
    const { error } = await sb.rpc('rate_order', { p_order: +v, p_stars: st.rateFor[v] });
    if (error) toastErr(error); else { toast('¡Gracias por calificar!', 'ok'); sfx('ok'); } await loadOrders(); rr();
  }
  else if (a === 'vtskip') { st.testiSkip = st.testiSkip || {}; st.testiSkip[v] = 1; rr(); }
  else if (a === 'vtsend') {
    const [kind, ord] = v.split('|'), k = kind + (ord || ''), txt = ($('#vt-' + k) || {}).value || '';
    if (txt.trim().length < 8) { toast('Escribe al menos una frase corta.', 'err'); return; }
    const { error } = await sb.rpc('testimonial_submit', { p_kind: kind, p_body: txt.trim(), p_show_name: !!($('#vtn-' + k) || {}).checked, p_order: ord ? +ord : null });
    if (error) { toastErr(error); return; }
    st.testiOk = k; await loadMyTesti(); rr(); sfx('ok');
  }
  else if (a === 'vatset') { const [id, stt] = v.split('|'); const { error } = await sb.rpc('admin_testimonial_set', { p_id: +id, p_status: stt }); if (error) toastErr(error); else { toast(stt === 'aprobado' ? 'Publicada.' : stt === 'rechazado' ? 'No se publicará.' : 'Vuelve a revisión.', 'ok'); st.socAt = 0; } await loadATesti(); rr(); }
  else if (a === 'vptest') { st.ptB = true; rr(); const { data, error } = await sb.rpc('push_test'); st.ptB = false; if (error) toastErr(error); else if (!data) { S.pushOn = false; toast('Este teléfono no tiene los avisos activos. Actívalos otra vez.', 'err'); } else { st.pt = true; toast('Te mandamos un aviso de prueba.', 'ok'); } rr(); }
  else if (a === 'vpush') { if (M.push) { await M.push('ask'); rr(); } }
  else if (a === 'vmapdest') {
    const ll = await mapPick(st.dest, '¿Dónde entregamos el pedido?', 'Mueve el mapa hasta que el pin quede en la puerta. Toca 🛰️ para ver las casas.');
    if (ll) { st.dest = ll; rr(); requoteDel(); if (M.reverseName) { const n = await M.reverseName(ll); if (n && !st.destLabel) { st.destLabel = n; rr(); } } }
  }
  else if (a === 'vmapbiz' || a === 'vlinkbiz') {
    let ll = null;
    const cur = v === 'reg' ? st.regLL : st.mine && st.mine.lat != null ? [st.mine.lat, st.mine.lng] : null;
    if (a === 'vlinkbiz') {
      const i = $(v === 'reg' ? '#vreglink' : '#vinfolink'); const t = b.textContent; b.textContent = '…';
      try { const p = await llFromLink(i && i.value); b.textContent = t; ll = await mapPick(p, 'Confirma tu negocio', 'Revisa que el pin esté en tu negocio. Si no, mueve el mapa.'); }
      catch (err) { b.textContent = t; toast(err.message, 'err'); return; }
    } else ll = await mapPick(cur, '¿Dónde está tu negocio?', 'Pon el pin en la entrada: ahí llegan los conductores a buscar los pedidos.');
    if (!ll) return;
    if (distKm(ll, CENTER) > 60) { toast('Esa ubicación está muy lejos de Villa del Rosario. Revísala.', 'err'); return; }
    try {
      if (v === 'reg') st.regLL = ll;
      else { const { data, error } = await sb.from('businesses').update({ lat: ll[0], lng: ll[1] }).eq('id', st.mine.id).select().single(); if (error) throw error; st.mine = data; st.infoLL = ll; }
      const m = $('#vllmsg'); if (m) m.textContent = v === 'reg' ? '✓ Ubicación guardada' : '✓ Tu negocio ya está en el mapa.';
      sfx('ok'); toast('Ubicación guardada.', 'ok'); if (v !== 'reg' && st.mTab === 'home') rr();
    } catch (err) { toastErr(err); }
  }
  else if (a === 'vdrv') {
    const [id, s2] = v.split('|'); const o = st.mOrders.find(x => x.id === +id); if (!o) return;
    st.pickO = +id; st.pickS = s2; st.nearD = null; rr();
    const bz = st.mine; if (!bz || bz.lat == null) { st.nearD = []; rr(); return; }
    const { data } = await sb.rpc('nearby_drivers', { p_vehicle: o.vehicle || 'moto', p_lat: bz.lat, p_lng: bz.lng });
    if (st.pickO === +id) { st.nearD = data || []; rr(); }
  }
  else if (a === 'vproofl') { const pr = st.proof[+v]; if (pr) showImg(pr.url); }
  else if (a === 'vproofv') { await openProof(st.orders.find(x => x.id === +v) || st.mOrders.find(x => x.id === +v)); }
  else if (a === 'vpaid') {
    const id = +v, pr = st.proof[id], o = st.orders.find(x => x.id === id); if (!o) return;
    if (!pr) { toast('Primero elige la captura del pago (paso 2).'); return; }
    if (o.pay_method === 'zelle' && (st.payHolder[id] || '').trim().length < 3) { toast('Escribe el nombre de quien pagó por Zelle.'); const i = $(`[data-vholder="${id}"]`); if (i) i.focus(); return; }
    if (b.disabled) return; b.disabled = true; b.textContent = 'Enviando…';
    try {
      const path = `${id}/${Date.now()}.jpg`;
      const up = await sb.storage.from('order-proofs').upload(path, pr.blob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const { error } = await sb.rpc('order_report_payment', { p_order: id, p_proof: path, p_ref: st.payRef[id] || null, p_holder: st.payHolder[id] || null });
      if (error) throw error;
      URL.revokeObjectURL(pr.url); delete st.proof[id]; sfx('ok'); buzz && buzz(60);
      toast('¡Listo! Le avisamos a la tienda que pagaste.', 'ok');
    } catch (err) { toastErr(err); }
    await loadOrders(); rr();
  }
  else if (a === 'vdprep') {
    const [id, on] = v.split('|'); b.disabled = true;
    const { error } = await sb.rpc('biz_delivery_prepaid', { p_order: +id, p_on: on === '1' });
    if (error) toastErr(error); else { sfx('ok'); toast(on === '1' ? 'Listo. Al conductor le sale que tú le pagas el delivery.' : 'Desmarcado: el conductor le cobrará el delivery al cliente.', 'ok'); }
    await loadMineTab(); rr();
  }
  else if (a === 'vpayok' || a === 'vpayno') {
    if (a === 'vpayno' && st.confirm !== 'pn' + v) { st.confirm = 'pn' + v; rr(); return; }
    st.confirm = null; b.disabled = true;
    const { error } = await sb.rpc('biz_payment_review', { p_order: +v, p_ok: a === 'vpayok', p_note: null });
    if (error) toastErr(error); else { sfx('ok'); toast(a === 'vpayok' ? '¡Pago confirmado! Le avisamos al cliente.' : 'Le avisamos al cliente que no llegó.', 'ok'); }
    await loadMineTab(); rr();
  }
  else if (a === 'vpstep') { const [id, n] = v.split('|'); (st.payStep = st.payStep || {})[id] = +n; rr(); const c = document.querySelector('.cpay'); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  else if (a === 'vpayout') {
    if (st.confirm !== 'po' + v) { st.confirm = 'po' + v; rr(); return; }
    st.confirm = null; b.disabled = true;
    const { error } = await sb.rpc('biz_paid_outside', { p_order: +v });
    if (error) toastErr(error); else { sfx('ok'); toast('¡Listo! Ya puedes prepararlo.', 'ok'); }
    await loadMineTab(); rr();
  }
  else if (a === 'vdrvqr') {
    const oid = +v, txt = await scanQR();
    if (!txt) return;
    let did = null; try { did = new URL(txt).searchParams.get('c'); } catch (e) { /* no es un enlace */ }
    if (!did || !/^[0-9a-f-]{36}$/i.test(did)) { toast('Ese QR no es de un conductor VillaGo. Escanea el QR de su moto, su casco o su carro.', 'err'); return; }
    const known = (st.nearD || []).find(d => d.id === did), name = known && known.name || 'el conductor';
    const { error } = await sb.rpc('biz_order_update', { p_order: oid, p_status: st.pickS || 'en_camino', p_reason: null, p_driver: did });
    if (error) { toast(/disponible/.test(error.message || '') ? 'Ese conductor no está conectado o está en otro viaje. Pídele que toque «Conectarme» en VillaGo y escanea otra vez.' : (error.message || 'No se pudo.'), 'err'); return; }
    st.pickO = null; st.nearD = null; sfx('ok');
    st.waitD[oid] = { name, until: Date.now() + 90000 };
    toast(`📲 Listo: el pedido le llegó a ${name}. Que lo acepte en su teléfono.`, 'ok');
    setTimeout(async () => { if (st.waitD[oid]) { delete st.waitD[oid]; await sb.rpc('release_order_driver', { p_order: oid }); if (st.tab === 'mine') { await loadMineTab(); rr(); } } }, 91000);
    await loadMineTab(); rr();
  }
  else if (a === 'vdrvx') { st.pickO = null; st.nearD = null; rr(); }
  else if (a === 'vdrvgo') {
    const [id, drv, name] = v.split('|'); b.disabled = true;
    const { error } = await sb.rpc('biz_order_update', { p_order: +id, p_status: st.pickS || 'listo', p_reason: null, p_driver: drv || null });
    if (error) { toastErr(error); b.disabled = false; return; }
    st.pickO = null; st.nearD = null; sfx('ok');
    if (drv) {
      st.waitD[id] = { name: name || 'el conductor', until: Date.now() + 90000 };
      toast(`Le avisamos a ${name || 'el conductor'}. Si no acepta en 90 s, pasa a todos.`, 'ok');
      setTimeout(async () => { if (st.waitD[id]) { delete st.waitD[id]; await sb.rpc('release_order_driver', { p_order: +id }); if (st.tab === 'mine') { await loadMineTab(); rr(); } } }, 91000);
    } else toast(((st.mOrders.find(o => o.id === +id) || {}).trip_id ? 'Listo. Le avisamos a tu conductor que pase a buscarlo.' : 'Listo. Avisamos a los conductores VillaGo.'), 'ok');
    await loadMineTab(); rr();
  }
  else if (a === 'vrel') { delete st.waitD[v]; const { error } = await sb.rpc('release_order_driver', { p_order: +v }); if (error) toastErr(error); else toast('Listo. Avisamos a todos los conductores.', 'ok'); rr(); }
  // Mi negocio
  else if (a === 'vmtab') { st.mTab = v; st.editP = null; st.confirm = null; if (st.tab !== 'mine') { st.tab = 'mine'; goTop(); } rr(); await loadMineTab(); rr(); }
  else if (a === 'vreggps' || a === 'vinfogps') {
    // Sin volver a pintar: no borra lo que ya escribió en el formulario
    const txt = b.textContent; b.textContent = 'Ubicando…';
    try {
      const ll = await locate();
      if (a === 'vreggps') st.regLL = ll;
      else {
        const { data, error } = await sb.from('businesses').update({ lat: ll[0], lng: ll[1] }).eq('id', st.mine.id).select().single();
        if (error) throw error; st.mine = data; st.infoLL = ll;
      }
      const m = $('#vllmsg'); if (m) m.textContent = a === 'vreggps' ? '✓ Ubicación guardada' : '✓ Tu negocio ya está en el mapa.';
      toast('Ubicación guardada.', 'ok');
      if (a === 'vinfogps' && st.mTab === 'home') { rr(); return; }
    } catch (err) { toast(err.message, 'err'); }
    b.textContent = txt;
  }
  else if (a === 'vbizsel') {
    const x = (st.mines || []).find(y => y.id === +v); if (!x) return;
    st.addBiz = false; st.mine = x; localStorage.setItem('vg_biz_sel', x.id); st.mTab = 'home'; st.editP = null; st.confirm = null; st.mOrders = []; st.mProducts = []; st.mPays = []; st.mStats = null;
    unsub('vbiz'); subBizOrders(); rr(); await loadMineTab(); rr();
  }
  else if (a === 'vbizadd') { st.addBiz = !st.addBiz; st.editP = null; goTop(); rr(); }
  else if (a === 'vclosed') await bizUpdate({ closed_now: !st.mine.closed_now }, st.mine.closed_now ? 'Abierto: ya recibes pedidos.' : 'Cerrado: no recibirás pedidos por ahora.');
  else if (a === 'vou') {
    const [id, s] = v.split('|');
    let reason = null;
    if (s === 'rechazado') { reason = window.prompt('¿Por qué no puedes tomar el pedido? (opcional)', 'Se agotó un producto'); if (reason === null) return; }
    b.disabled = true;
    const { error } = await sb.rpc('biz_order_update', { p_order: +id, p_status: s, p_reason: reason });
    if (error) toastErr(error); else { sfx('ok'); toast(s === 'listo' || s === 'en_camino' ? (st.mOrders.find(o => o.id === +id) || {}).fulfillment === 'delivery' ? ((st.mOrders.find(o => o.id === +id) || {}).trip_id ? 'Listo. Le avisamos a tu conductor que pase a buscarlo.' : 'Listo. Avisamos a los conductores VillaGo.') : 'Le avisamos al cliente.' : 'Pedido actualizado.', 'ok'); }
    await loadMineTab(); rr();
  }
  else if (a === 'vpview') { openProd(+v); }
  else if (a === 'vpmrm') { const m = (st.pm || [])[+v]; if (m) { if (m.prev) URL.revokeObjectURL(m.prev); st.pm.splice(+v, 1); pmRedraw(); } }
  else if (a === 'vpedit' && v && (st.mProducts.find(x => x.id === +v) || {}).opts) openHelado(st.mProducts.find(x => x.id === +v), 'own');
  else if (a === 'vpedit') { const ep = v && v !== 'new' ? st.mProducts.find(x => x.id === +v) : null; st.pm = ep && Array.isArray(ep.media) ? ep.media.map(m => ({ ...m })) : [];
    st.editP = v ? (v === 'new' ? 'new' : +v) : null; st.confirm = null; rr.fresh = true; goTop(); rr(); }
  else if (a === 'vpnew') { const was = st.mTab; st.mTab = 'products'; st.editP = 'new'; st.pm = []; st.tab = 'mine'; rr.fresh = true; goTop(); rr(); if (was !== 'products' && was !== 'home') { await loadMineTab(); rr(); } }
  else if (a === 'vpsec') { const i = panel.querySelector('#vprod [name=section]'); if (i) i.value = v; }
  else if (a === 'vmgo') {
    const [t, id] = v.split('|'); st.mTab = t; st.editP = null; rr(); await loadMineTab(); rr();
    const el = document.getElementById(id); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('vflash'); setTimeout(() => el.classList.remove('vflash'), 1600); }
  }
  else if (a === 'vhpre') { const f = $('#vinfo2'); if (f) for (let i = 0; i < 7; i++) { const c = f.elements.namedItem('d' + i); if (c) c.checked = v.includes(String(i)); } }
  else if (a === 'vshare') {
    const x = st.mine, url = `${APP_URL}?v=n${x.id}&ref=compartir`, text = `Mira el catálogo de ${x.name} y pide en la Vitrina VillaGo:`;
    if (navigator.share) { try { await navigator.share({ title: x.name, text, url }); } catch (err) { /* lo cerró */ } }
    else { try { await navigator.clipboard.writeText(text + ' ' + url); toast('Enlace copiado. Pégalo en tus estados y grupos.', 'ok'); } catch (err) { window.open(waLink('', text + ' ' + url), '_blank'); } }
  }
  else if (a === 'vscan') openScan(b);
  else if (a === 'vlista') openLista(b);
  else if (a === 'vptog') {
    const p = st.mProducts.find(x => x.id === +v);
    const { error } = await sb.from('products').update({ available: !p.available }).eq('id', p.id);
    if (error) toastErr(error); else p.available = !p.available; rr();
  }
  else if (a === 'vpdel') {
    const p = st.mProducts.find(x => x.id === +v);
    if (!window.confirm(`¿Borrar «${p ? p.name : 'este producto'}»? No se puede deshacer.`)) return;
    const { error } = await sb.from('products').delete().eq('id', +v);
    if (error) toastErr(error); else { rmMedia(p && p.photo_url); toast('Producto borrado.'); st.editP = null; }
    await loadMineTab(); rr();
  }
  // Admin
  else if (a === 'vanewgps') {
    const txt = b.textContent; b.textContent = 'Ubicando…';
    try { const ll = await locate(); const i = panel.querySelector('#' + (b.dataset.f || 'vanew') + ' [name=ll]'); if (i) i.value = ll[0].toFixed(6) + ', ' + ll[1].toFixed(6); toast('Ubicación lista.', 'ok'); } catch (err) { toast(err.message, 'err'); }
    b.textContent = txt;
  }
  else if (a === 'vqr') {
    const x = (st.mine && st.mine.id === +v ? st.mine : null) || st.aBiz.find(y => y.id === +v) || st.list.find(y => y.id === +v);
    if (!x) return;
    b.disabled = true; try { await qrDownload(x); } catch (err) { toastErr(err); } b.disabled = false;
  }
  else if (a === 'vaas') {
    const x = st.aBiz.find(y => y.id === +v); if (!x) return;
    unsub('vbiz'); st.asAdmin = x; st.mine = x; st.mineLoaded = true; st.tab = 'mine'; st.mTab = 'products'; st.editP = null; st.mProducts = [];
    M.goView('v'); window.scrollTo(0, 0);
  }
  else if (a === 'vaexit') {
    st.asAdmin = null; st.mine = null; st.mineLoaded = false; st.mProducts = []; st.editP = null; st.mTab = 'home'; st.tab = 'shop';
    S.aTab = 'biz'; M.goView('a');
  }
  else if (a === 'vaedit') { st.aEdit = st.aEdit === +v ? null : +v; st.aOwner = null; M.render(); }
  else if (a === 'vanopic') {
    const [id, k] = v.split('|'); const x = st.aBiz.find(y => y.id === +id); const old = x && x[k + '_url'];
    const { error } = await sb.from('businesses').update({ [k + '_url']: null }).eq('id', +id);
    if (error) toastErr(error); else { rmMedia(old); toast(k === 'logo' ? 'Logo quitado.' : 'Portada quitada.'); await loadAdmin(); M.render(); }
  }
  else if (a === 'vabs') { S.aBs = v; M.render(); }
  else if (a === 'vafilter') { st.aFilter = v; M.render(); }
  else if (a === 'vapay') {
    const [id, s] = v.split('|');
    const { error } = await sb.rpc('admin_review_biz_payment', { p_payment: +id, p_status: s, p_note: null });
    if (error) toastErr(error); else toast(s === 'confirmado' ? 'Pago confirmado: plan extendido.' : 'Pago rechazado.', 'ok');
    await loadAdmin(); M.render();
  }
  else if (a === 'vastat') { const [id, s] = v.split('|'); await adminUpdate(+id, { status: s }, s === 'activo' ? 'Negocio aprobado.' : 'Negocio suspendido.'); }
  else if (a === 'vadays') { const x = st.aBiz.find(y => y.id === +v); await adminUpdate(x.id, { plan: 'completo', paid_until: addDays(x.paid_until, 30) }, 'Plan extendido 30 días.'); }
  else if (a === 'vafeat') { const x = st.aBiz.find(y => y.id === +v); await adminUpdate(x.id, { featured_until: featured(x) ? null : addDays(x.featured_until, 30) }, featured(x) ? 'Ya no está destacado.' : 'Destacado por 30 días.'); }
  else if (a === 'vaown') { st.aOwner = st.aOwner === +v ? null : +v; M.render(); const i = panel.querySelector('#vaowner input'); if (i) i.focus(); }
  else if (a === 'vadel') {
    if (st.aConfirm !== +v) { st.aConfirm = +v; M.render(); return; }
    st.aConfirm = null; const { error } = await sb.from('businesses').delete().eq('id', +v);
    if (error) toastErr(error); else toast('Negocio borrado.'); await loadAdmin(); M.render();
  }
});
panel.addEventListener('submit', async e => {
  const f = e.target; if (!/^v/.test(f.id)) return;
  e.preventDefault();
  const F = new FormData(f), val = k => String(F.get(k) || '').trim();
  const lock = on => f.querySelectorAll('button:not([type=button])').forEach(x => { x.disabled = on; });
  try {
    if (f.id === 'vreg') {
      const phone = normPhone(val('phone'));
      if (phone && !/^04\d{9}$/.test(phone)) throw new Error('Escribe el WhatsApp como 0414-1234567.');
      lock(true);
      const { data, error } = await sb.rpc('register_business', {
        p_name: val('name'), p_category: val('category'), p_mall: val('mall') ? +val('mall') : null, p_description: val('description'),
        p_address: val('address'), p_lat: st.regLL ? st.regLL[0] : null, p_lng: st.regLL ? st.regLL[1] : null, p_phone: phone || null
      });
      lock(false); if (error) throw error;
      st.mine = data; st.mines = [...(st.mines || []), data]; st.addBiz = false; localStorage.setItem('vg_biz_sel', data.id); st.mTab = 'home'; st.mOrders = []; st.mProducts = []; sfx('ok'); toast('¡Negocio registrado! VillaGo lo revisará pronto.', 'ok'); unsub('vbiz'); subBizOrders(); goTop(); rr();
    } else if (f.id === 'vinfo1') {
      const phone = normPhone(val('phone'));
      if (phone && !/^04\d{9}$/.test(phone)) throw new Error('Escribe el WhatsApp como 0414-1234567.');
      const cat = val('catalog_url');
      if (cat && !/^https:\/\//.test(cat)) throw new Error('El enlace del catálogo debe empezar por https://');
      lock(true);
      await bizUpdate({
        name: val('name'), category: val('category'), mall_id: val('mall') ? +val('mall') : null, description: val('description') || null,
        address: val('address') || null, phone: phone || null, instagram: igClean(val('instagram')) || null, catalog_url: cat || null
      }, 'Datos guardados.');
      lock(false);
    } else if (f.id === 'vinfo2') {
      const d = [0, 1, 2, 3, 4, 5, 6].filter(i => F.get('d' + i));
      if (d.length && val('o') === val('c')) throw new Error('La hora de abrir y de cerrar no pueden ser iguales.');
      lock(true);
      const ok = await bizUpdate({ hours: d.length ? { d, o: val('o'), c: val('c') } : {}, delivery: true, pickup: !!F.get('pickup') }, 'Horario guardado.');
      lock(false);
      if (ok && st.mine.delivery && st.mine.lat == null) toast('Ojo: falta marcar tu ubicación para que funcione el delivery.', 'err');
    } else if (f.id === 'vinfo3') {
      const pm = readPM(F, 'bpm'), zl = readZelle(F, 'bzl');
      lock(true);
      await bizUpdate({ pm_bank: pm ? pm.bank : null, pm_phone: pm ? pm.phone : null, pm_id: pm ? pm.id : null, zelle_id: zl ? zl.id : null, zelle_name: zl ? zl.name : null }, 'Datos de pago guardados.');
      lock(false);
    } else if (f.id === 'vprod') {
      const price = Number(val('price')), old = val('old_price') ? Number(val('old_price')) : null;
      if (!(price > 0)) throw new Error('Escribe el precio.');
      if (old != null && old <= price) throw new Error('El precio de antes debe ser mayor que el precio de oferta.');
      const prev = st.editP && st.editP !== 'new' ? st.mProducts.find(x => x.id === st.editP) : null;
      const file = F.get('photo'), again = !!(e.submitter && e.submitter.value === 'again');
      if (!prev && !(file && file.size) && !window.confirm('¿Guardar sin foto? Los productos con foto se venden mucho más.')) return;
      lock(true); toast(file && file.size ? 'Subiendo foto…' : 'Guardando…');
      let photo = prev ? prev.photo_url : null;
      if (file && file.size) photo = await upMedia(file, 900, true, 'p');
      const media = [], upNew = [];
      for (const m of st.pm || []) {
        if (m.u && !m.blob) { media.push({ t: m.t, u: m.u }); continue; }
        toast(m.t === 'vid' ? 'Subiendo video…' : 'Subiendo fotos…');
        const ext = m.t === 'vid' ? ((m.blob.type.split('/')[1] || 'mp4').replace('quicktime', 'mov')) : 'jpg';
        const path = `${st.mine.id}/${m.t === 'vid' ? 'v' : 'g'}-${Date.now()}-${Math.round(Math.random() * 1e4)}.${ext}`;
        const up = await sb.storage.from(MEDIA).upload(path, m.blob, { contentType: m.t === 'vid' ? (m.blob.type || 'video/mp4') : 'image/jpeg', cacheControl: '31536000' });
        if (up.error) { lock(false); upNew.forEach(rmMedia); throw up.error; }
        const u = sb.storage.from(MEDIA).getPublicUrl(path).data.publicUrl; upNew.push(u); media.push({ t: m.t, u });
      }
      const row = { name: val('name'), price, old_price: old || null, section: val('section') || null, description: val('description') || null, photo_url: photo, available: !!F.get('available'), media };
      const r = prev ? await sb.from('products').update(row).eq('id', prev.id) : await sb.from('products').insert({ ...row, business_id: st.mine.id, sort: st.mProducts.length });
      lock(false);
      if (r.error) { if (photo && (!prev || photo !== prev.photo_url)) rmMedia(photo); upNew.forEach(rmMedia); throw r.error; }
      if (prev && photo !== prev.photo_url) rmMedia(prev.photo_url);
      if (prev && Array.isArray(prev.media)) prev.media.filter(m => !media.some(x => x.u === m.u)).forEach(m => rmMedia(m.u));
      (st.pm || []).forEach(m => m.prev && URL.revokeObjectURL(m.prev)); st.pm = [];
      sfx('ok'); toast(prev ? 'Producto actualizado.' : again ? '✓ Guardado. Ahora el siguiente.' : '✓ Producto agregado a tu catálogo.', 'ok');
      st.editP = again ? 'new' : null;
      await loadMineTab(); rr.fresh = true; goTop(); rr();
    } else if (f.id === 'vpay') {
      const m = +val('months') || 1;
      lock(true);
      const { error } = await sb.rpc('report_biz_payment', { p_months: m, p_amount: Number(set().biz_price ?? 14.96) * m, p_reference: val('reference'), p_business: st.mine.id });
      lock(false); if (error) throw error;
      toast('Pago reportado. VillaGo lo confirmará pronto.', 'ok'); await loadMineTab(); rr.fresh = true; rr();
    } else if (f.id === 'vaowner') {
      lock(true);
      const { error } = await sb.rpc('admin_set_business_owner', { p_business: +f.dataset.id, p_email: val('email') });
      lock(false); if (error) throw error;
      toast(val('email') ? 'Dueño asignado.' : 'Dueño quitado.', 'ok'); st.aOwner = null; await loadAdmin(); M.render();
    } else if (f.id === 'vaedform') {
      let lat = null, lng = null;
      if (val('ll')) { const m = val('ll').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/); if (!m) throw new Error('Escribe las coordenadas como 10.3225, -72.3160'); lat = +m[1]; lng = +m[2]; }
      const phone = normPhone(val('phone'));
      if (phone && !/^04\d{9}$/.test(phone)) throw new Error('Escribe el WhatsApp como 0414-1234567.');
      const mallCat = val('category') === 'centro_comercial';
      lock(true);
      const { error } = await sb.from('businesses').update({
        name: val('name'), category: val('category'), is_mall: mallCat, mall_id: !mallCat && val('mall') ? +val('mall') : null,
        description: val('description') || null, address: val('address') || null, phone: phone || null, instagram: igClean(val('instagram')) || null, lat, lng
      }).eq('id', +f.dataset.id);
      lock(false); if (error) throw error;
      toast('Cambios guardados.', 'ok'); st.aEdit = null; await loadAdmin(); M.render();
    } else if (f.id === 'vanew') {
      let lat = null, lng = null;
      if (val('ll')) { const m = val('ll').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/); if (!m) throw new Error('Escribe las coordenadas como 10.3225, -72.3160'); lat = +m[1]; lng = +m[2]; }
      const phone = normPhone(val('phone'));
      if (phone && !/^04\d{9}$/.test(phone)) throw new Error('Escribe el teléfono como 0414-1234567.');
      lock(true);
      const mallCat = val('category') === 'centro_comercial';
      const { error } = await sb.from('businesses').insert({
        name: val('name'), category: val('category'), is_mall: mallCat, mall_id: !mallCat && val('mall') ? +val('mall') : null,
        address: val('address') || null, phone: phone || null, instagram: igClean(val('instagram')) || null, description: val('description') || null,
        lat, lng, status: 'activo', source_note: val('source_note') || null
      });
      lock(false); if (error) throw error;
      toast('Negocio agregado a la Vitrina.', 'ok'); f.reset(); await loadAdmin(); M.render();
    } else if (f.id === 'vaset') {
      const w = normPhone(val('mg_whatsapp'));
      if (w && !/^04\d{9}$/.test(w)) throw new Error('Escribe el WhatsApp como 0412-1234567.');
      const tg = val('mg_telegram').replace(/^@/, '').replace(/^https?:\/\/t\.me\//i, '');
      if (tg && !/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(tg)) throw new Error('El usuario de Telegram debe tener de 5 a 32 letras, números o _.');
      lock(true);
      const { error } = await sb.from('app_settings').update({ mg_telegram: tg || null, biz_price: Number(val('biz_price')), biz_featured_price: Number(val('biz_featured_price')), biz_free_sales: Math.round(Number(val('biz_free_sales'))), mg_whatsapp: w || null }).eq('id', 1);
      lock(false); if (error) throw error;
      Object.assign(S.settings, { mg_telegram: tg || null, biz_price: Number(val('biz_price')), biz_featured_price: Number(val('biz_featured_price')), biz_free_sales: Math.round(Number(val('biz_free_sales'))), mg_whatsapp: w || null });
      toast('Guardado.', 'ok');
    }
  } catch (err) { lock(false); toastErr(err); }
});

// Lector de QR con la cámara trasera. Devuelve el texto del QR o null si se cancela.
let jsQRp = null;
const loadJsQR = () => jsQRp || (jsQRp = new Promise((ok, ko) => { if (window.jsQR) return ok(window.jsQR); const sc = document.createElement('script'); sc.src = 'vendor/jsqr.js'; sc.onload = () => ok(window.jsQR); sc.onerror = () => { jsQRp = null; ko(new Error('jsqr')); }; document.head.appendChild(sc); }));
async function scanQR(msg) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('Este teléfono no deja usar la cámara aquí. Abre VillaGo en Chrome.', 'err'); return null; }
  const ov = document.createElement('div'); ov.className = 'qrscan';
  ov.innerHTML = `<video playsinline muted></video><div class="qs-frame" aria-hidden="true"></div><p class="qs-t">${esc(msg || 'Apunta al QR del conductor')}</p><button type="button" class="btn3 qs-x">Cancelar</button>`;
  document.body.appendChild(ov);
  const video = ov.querySelector('video'); let stream = null, done = false, timer = 0;
  return new Promise(async resolve => {
    const end = val => { if (done) return; done = true; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); ov.remove(); resolve(val); };
    ov.querySelector('.qs-x').onclick = () => end(null);
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); }
    catch (e) { toast('Necesito permiso para usar la cámara. Actívalo en el candado 🔒 de arriba → Cámara.', 'err'); end(null); return; }
    video.srcObject = stream; try { await video.play(); } catch (e) { /* se reintenta solo */ }
    let det = null;
    try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) det = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { det = null; }
    let jq = null, cv = null, cx = null;
    if (!det) { try { jq = await loadJsQR(); cv = document.createElement('canvas'); cx = cv.getContext('2d', { willReadFrequently: true }); } catch (e) { toast('No se pudo abrir el lector. Revisa tu conexión.', 'err'); end(null); return; } }
    const tick = async () => {
      if (done) return;
      try {
        if (video.readyState >= 2) {
          if (det) { const r = await det.detect(video); if (r && r[0] && r[0].rawValue) { try { navigator.vibrate && navigator.vibrate(80); } catch (e) {} return end(r[0].rawValue); } }
          else { const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * w / video.videoWidth); cv.width = w; cv.height = h; cx.drawImage(video, 0, 0, w, h); const r = jq(cx.getImageData(0, 0, w, h).data, w, h); if (r && r.data) { try { navigator.vibrate && navigator.vibrate(80); } catch (e) {} return end(r.data); } }
        }
      } catch (e) { /* cuadro sin QR */ }
      timer = setTimeout(tick, 220);
    };
    tick();
  });
}

// Mientras el cliente espera a la tienda, el tiempo se actualiza solo
setInterval(() => { const f = document.activeElement; if (S.view === 'v' && st.tab === 'orders' && !document.hidden && !st.confirm && !(f && /INPUT|TEXTAREA|SELECT/.test(f.tagName)) && st.orders.some(o => o.status === 'nuevo')) rr(); }, 30000);

// Buscar qué mandarle a un amigo: solo tiendas activas y productos que se pueden pedir. Una consulta corta, con pausa al escribir
async function amFind(q) {
  if (!st.loaded) await load(); const ok = b => b && isFull(b) && !window.MGPC.sober(b), by = id => st.list.find(x => x.id === id), t = q.replace(/[%_,()*\\]/g, ' ').trim();
  let r = sb.from('products').select('id, name, price, photo_url, business_id').eq('available', true).gt('price', 0); r = t ? r.ilike('name', `%${t}%`).limit(40) : r.not('photo_url', 'is', null).order('created_at', { ascending: false }).limit(40);
  const { data, error } = await r; if (error) throw error;
  const n = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return { shops: t ? st.list.filter(b => b.status === 'activo' && !window.MGPC.sober(b) && n(b.name).includes(n(t))).slice(0, 5) : [], items: (data || []).filter(p => ok(by(p.business_id))).slice(0, 20).map(p => ({ ...p, biz: by(p.business_id).name })) };
}

return { amFind, goShop, scan: scanQR, thumb: u => tn(u), aFilter: f => { st.aFilter = f; },
  isOpen, html, load, loadAdmin, adminHTML, promoHTML, loadPromos, loadFood, nowFood, homeOpenHTML, openCount,
  storiesHTML: () => H ? H.rowHTML() : '', loadStories: () => H && st.loaded ? H.load() : null,
  key: () => st.tab + (st.tab === 'shop' ? (st.biz ? 'b' + st.biz.id + (st.checkout ? 'c' : '') : 'm' + (st.mall || '')) : st.tab === 'mine' ? st.mTab + (st.mine ? st.mine.status : 'reg') : ''),
  openCart: () => { if (!cart.biz) return false; st.openId = cart.biz; st.wantCart = true; st.mall = null; return true; },
  openCat: c => { st.tab = 'shop'; st.biz = null; st.mall = null; st.checkout = false; st.q = ''; st.cat = c || ''; },
  cartN: () => Object.values(cart.items || {}).reduce((s, n) => s + (+n || 0), 0) + (cart.mix || []).reduce((s, m) => s + m.q, 0),
  find: q => { st.tab = 'shop'; st.biz = null; st.mall = null; st.cat = ''; st.checkout = false; st.q = q || ''; },
  route: q => { const m = /^n(\d+)(?:p(\d+))?$/.exec(q || ''); if (m) { st.tab = 'shop'; st.openId = +m[1]; if (m[2]) st.focusP = +m[2]; return true; } if (q === 'v') { st.tab = 'shop'; return true; } if (q === 'orders') { st.tab = 'orders'; return true; } if (q === 'gc' && gcOn()) { st.tab = 'gc'; return true; } if (q === 'biz') { st.tab = 'mine'; st.mTab = 'orders'; return true; } return false; }
};
};

// Carrusel de destacados: avanza solo cada 4 s (se detiene unos segundos si la persona lo desliza)
let vfHold = 0;
addEventListener('touchstart', e => { if (e.target.closest && e.target.closest('#vfrow')) vfHold = Date.now(); }, { passive: true });
setInterval(() => {
  const r = document.getElementById('vfrow'); if (!r || document.hidden || Date.now() - vfHold < 8000 || r.children.length < 2) return;
  const w = r.children[0].getBoundingClientRect().width + 12, end = r.scrollLeft + r.clientWidth >= r.scrollWidth - 8;
  r.scrollTo({ left: end ? 0 : r.scrollLeft + w, behavior: 'smooth' });
}, 4000);

