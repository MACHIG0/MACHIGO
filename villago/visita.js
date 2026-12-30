// VillaGo · Visita: mirar tiendas y precios sin crear cuenta. Solo lectura (rpc guest_vitrina); al pedir, invita a entrar.
window.MGX = ({ inVilla, S, sb, panel, esc, fx, bsf, toast, render, localSearch, estPrice, distKm, nightPct, nightTxt }) => {
const CAT = { comida: ['🍔', 'Comida'], ropa: ['👕', 'Ropa'], calzado: ['👟', 'Calzado'], farmacia: ['💊', 'Farmacia'], supermercado: ['🛒', 'Mercado'], tecnologia: ['📱', 'Tecnología'], belleza: ['💅', 'Belleza'], hogar: ['🏠', 'Hogar'], motos: ['🏍️', 'Motos'], servicios: ['🛠️', 'Servicios'], otros: ['🛍️', 'Otros'] };
const g = { d: null, act: null, fail: false, loading: false, auth: false, want: '', biz: null, cat: '', q: '', y: 0, est: null };
try { g.auth = !!localStorage.getItem('vg_known'); } catch (e) { /* sin almacenamiento */ } // quien ya tiene cuenta ve primero la entrada
{ const q = new URLSearchParams(location.search), v = q.get('v') || '', m = /^n(\d+)/.exec(v); if (m) { g.biz = +m[1]; g.auth = false; } else if (v || q.get('c') || q.get('amigo')) g.auth = true; } // el QR de una tienda abre esa tienda
const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const t12 = t => { let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'p. m.' : 'a. m.'; h = h % 12 || 12; return h + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + ap; };
const isOpen = b => { const h = b.hours || {}; if (b.closed_now) return false; if (!Array.isArray(h.d) || !h.o || !h.c) return null; const n = new Date(), d = n.getDay(), t = n.toTimeString().slice(0, 5); return h.c > h.o ? h.d.includes(d) && t >= h.o && t < h.c : (h.d.includes(d) && t >= h.o) || (h.d.includes((d + 6) % 7) && t < h.c); };
const biz = id => g.d.biz.find(b => b.id === id), prods = id => g.d.prod.filter(p => p.b === id);
const pic = (u, e) => u ? `<img src="${esc(window.MGPC.tn(u))}" alt="" loading="lazy" decoding="async">` : `<span class="gx-em" aria-hidden="true">${e}</span>`;
const off = p => p.old_price && +p.old_price > +p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
const pr = p => +p.price < 0.1 ? 'Consultar precio' : fx(p.price); // $0.01 = la tienda aún no puso el precio
const BACK = t => `<button type="button" class="bkbtn" data-gx="back">${t}</button>`;
async function load() {
  if (g.loading || g.d || g.fail) return; g.loading = true;
  const [r, a] = await Promise.all([sb.rpc('guest_vitrina'), sb.rpc('active_drivers')].map(x => Promise.resolve(x).catch(() => ({ error: true }))));
  g.loading = false; g.act = a.data || null;
  if (r.error || !r.data || !(r.data.biz || []).length) g.fail = true; else { g.d = r.data; if (g.biz && !biz(g.biz)) g.biz = null; }
  if (!S.session && !g.auth) render(); // en la entrada no se repinta: borraría lo que la persona escribe
}
const on = () => !S.recovery && !g.auth && !g.fail;
const pCard = (p, shop) => { const o = off(p); return `<button type="button" class="gx-p" data-gx="prod" data-v="${p.id}"><span class="gx-pi">${pic(p.photo_url, '🛍️')}${o ? `<i>-${o}%</i>` : ''}</span><b>${esc(p.name)}</b><span class="gx-pr">${pr(p)}${o ? ` <s>${fx(p.old_price)}</s>` : ''}</span>${shop ? `<small>${esc(biz(p.b).name)}</small>` : ''}</button>`; };
const bRow = b => { const o = isOpen(b), n = prods(b.id).length; return `<button type="button" class="gx-b" data-gx="biz" data-v="${b.id}"><span class="gx-bl">${b.logo_url ? pic(b.logo_url) : window.MGPC.logo(b)}</span><span class="gx-bt"><b>${esc(b.name)}</b><small>${(CAT[b.category] || CAT.otros)[1]}${n ? ` · ${n} ${n === 1 ? 'producto' : 'productos'}` : ''}</small></span>${o == null ? '<em class="q">Pregunta el horario</em>' : `<em class="${o ? 'on' : ''}">${o ? 'Abierto' : 'Cerrado'}</em>`}</button>`; };
// Palabras de la gente → categoría de la tienda
const SYN = { calzado: 'zapato zapatilla goma sandalia bota chola tacon', comida: 'pizza hamburguesa perro arepa pollo almuerzo cena desayuno empanada tequeno pastel dulce torta helado comer', farmacia: 'medicina remedio pastilla medicamento', ropa: 'camisa franela pantalon jean vestido blusa short', supermercado: 'mercado viveres harina arroz bodegon abasto', tecnologia: 'telefono celular cargador audifono forro', belleza: 'maquillaje una cabello labial crema perfume', motos: 'repuesto caucho aceite casco', hogar: 'cocina cama mueble licuadora' };
const hits = (txt, q) => q.split(/\s+/).map(w => w.length > 3 ? w.replace(/(es|s)$/, '') : w).every(w => txt.includes(w));
const synCat = q => { const w = q.replace(/(es|s)$/, ''); return w.length > 3 && Object.keys(SYN).find(k => SYN[k].split(' ').some(x => x.startsWith(w) || w.startsWith(x) && x.length > 3)); };
function listHTML() {
  const q = norm(g.q).trim(), okC = b => !g.cat || b.category === g.cat, sc = q && synCat(q);
  const B = g.d.biz.filter(b => okC(b) && (!q || sc === b.category || hits(norm(b.name + ' ' + (CAT[b.category] || CAT.otros)[1] + ' ' + b.description), q))).sort((a, b) => !!prods(b.id).length - !!prods(a.id).length || window.MGPC.sober(a) - window.MGPC.sober(b) || (isOpen(b) === true) - (isOpen(a) === true) || b.full - a.full || a.name.localeCompare(b.name));
  const P = g.d.prod.filter(p => okC(biz(p.b)) && p.photo_url && (!q || hits(norm(p.name + ' ' + (p.section || '')), q)));
  if (!B.length && !P.length) return '<div class="card gx-no"><span aria-hidden="true">🔎</span><b>No encontramos eso todavía</b><p class="mut small">Prueba con otra palabra o mira todas las tiendas.</p></div>';
  // ofertas primero y máximo 2 por tienda, para que todas tengan su espacio
  const cat = p => biz(p.b).category, per = {}, top = (q ? P : P.filter(p => !window.MGPC.sober(biz(p.b))).sort((a, b) => !!off(b) - !!off(a) || String(b.at).localeCompare(a.at)).filter(p => (per[p.b] = (per[p.b] || 0) + 1) <= 2)).slice(0, q ? 24 : 14); if (!q) top.sort((a, b) => !!off(b) - !!off(a) || cat(a).localeCompare(cat(b))); // juntas las del mismo rubro
  return (top.length ? `<section class="gx-s"><h3>${q ? 'Productos' : 'Ofertas y novedades'}</h3><div class="gx-row">${top.map(p => pCard(p, true)).join('')}</div></section>` : '')
    + (B.length ? `<section class="gx-s"><h3>${q || g.cat ? 'Tiendas' : 'Todas las tiendas'} <small>${B.length}</small></h3><div class="gx-list">${B.map(bRow).join('')}</div></section>` : '');
}
function homeHTML() {
  if (!g.d) return `<div class="pad gx"><div class="gx-sk h"></div><div class="gx-sk"></div><div class="gx-sk r"><i></i><i></i><i></i></div><div class="gx-sk h2"></div><p class="sr" role="status">Cargando las tiendas…</p></div>`;
  const n = g.d.biz.filter(b => isOpen(b) === true).length, a = g.act, f = g.d.fares || {}, cats = Object.keys(CAT).filter(k => g.d.biz.some(b => b.category === k));
  return `<div class="pad gx"><section class="gx-hero"><i class="gx-o a"></i><i class="gx-o b"></i>
      <h2>Toda la Villa<br><em>en una app</em></h2><p>Mira las tiendas y sus precios. Pides y te lo llevamos.</p>
      <div class="gx-live">${n > 1 ? `<span><i></i><b>${n}</b> negocios abiertos</span>` : ''}${a && a.moto + a.carro > 1 ? `<span>🏍️ <b>${a.moto + a.carro}</b> conductores activos</span>` : ''}</div>
      <button type="button" class="gx-ride" data-gx="ride"><span aria-hidden="true">🛵</span><span><b>¿A dónde vamos?</b><small>${f.moto ? `Moto desde ${fx(T() ? price('moto', 0, 'viaje') : f.moto)}` : 'Moto y carro'}${f.carro ? ` · Carro ${fx(T() ? price('carro', 0, 'viaje') : f.carro)}` : ''}${T() ? '<br>Mira tu precio sin crear cuenta' : ''}</small></span><i aria-hidden="true">›</i></button>
      ${T() ? `<div class="gx-go"><button type="button" data-gx="est" data-v="envio"><b>Enviar algo</b><small>${envTxt()}</small></button><button type="button" data-gx="com"><b>Pedir comida</b><small>Delivery desde ${envNow()}</small></button></div>` : ''}</section>
    <label class="gx-q"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="gxq" type="search" value="${esc(g.q)}" placeholder="Busca comida, ropa, belleza…" aria-label="Buscar tienda o producto" autocomplete="off" enterkeyhint="search"></label>
    <div class="gx-cats" role="group" aria-label="Categorías">${[['', '✨', 'Todo'], ...cats.map(k => [k, ...CAT[k]])].map(([k, e, l]) => `<button type="button" data-gx="cat" data-v="${k}" aria-pressed="${g.cat === k}"><span aria-hidden="true">${e}</span>${l}</button>`).join('')}</div>
    <div id="gxl">${listHTML()}</div></div>${bar()}`;
}
function bizHTML() {
  const b = biz(g.biz), P = prods(b.id), o = isOpen(b), h = b.hours || {}, sec = [...new Set(P.map(p => p.section || ''))];
  return `<div class="pad gx">${BACK('Todas las tiendas')}<section class="gx-shop"><div class="gx-cv">${b.cover_url && !window.MGPC.weak.has(window.MGPC.key(b.cover_url)) ? pic(b.cover_url) : window.MGPC.html(b)}</div><div class="gx-sh"><span class="gx-bl">${b.logo_url ? pic(b.logo_url) : window.MGPC.logo(b)}</span><h2>${esc(b.name)}</h2>
      <p class="gx-tg">${o == null ? '' : `<em class="${o ? 'on' : ''}">${o ? 'Abierto' : 'Cerrado'}</em>`}${h.o && h.c ? `<span>🕒 ${t12(h.o)} a ${t12(h.c)}</span>` : ''}${b.full ? `<span>${b.delivery ? '🛵 Delivery' : '🏪 Retiro en tienda'}</span>` : ''}</p>${b.description ? `<p class="mut">${esc(b.description)}</p>` : ''}</div></section>
    ${b.full && b.delivery && T() ? `<p class="gx-dl">🛵 <span>Delivery en moto desde <b>${envNow()}</b>${nightPct(T().set) ? ' (tarifa de noche)' : ''}</span></p>` : ''}
    ${P.length ? sec.map(s => `<section class="gx-s">${s || sec.length > 1 ? `<h3>${esc(s || 'Más productos')}</h3>` : '<h3>Productos</h3>'}<div class="gx-grid">${P.filter(p => (p.section || '') === s).map(p => pCard(p)).join('')}</div></section>`).join('')
      : '<div class="card gx-no"><span aria-hidden="true">🏪</span><b>Escríbele desde la app</b><p class="mut small">Entra con tu cuenta para ver cómo contactar esta tienda.</p></div>'}</div>${bar()}`;
}
const bar = () => `<div class="gx-bar"><button type="button" class="btn3" data-gx="in">Entrar</button><button type="button" class="btn" data-gx="up">Crear cuenta gratis</button></div>`;
/* Cotizador: el mismo cálculo de la app (km por calle × tarifa, con recargo de noche si toca). No pide datos ni cuenta. */
const T = () => g.d && g.d.tar;
const outOf = () => { const e = g.est, z = T().set.moto_zones || []; return !!(e && e.o && e.d && !(inVilla(e.o.ll, z) && inVilla(e.d.ll, z))); };
const cent = x => x == null ? null : Math.round(x * 100 + 1e-6) / 100; // igual que el servidor
const price = (v, km, svc, out) => cent(estPrice(v, km, svc, T().fares, T().set, !!out));
const envNow = () => fx(price('moto', 1, 'envio')), envTxt = () => 'Desde ' + envNow();
const SUG = ['Terminal', 'Hospital', 'Plaza', 'Estadio', 'Aeropuerto'];
const sug = () => SUG.map(q => localSearch(q)[0]).filter((p, i, L) => p && L.findIndex(x => x && x.n === p.n) === i);
function resHTML() {
  const e = g.est; if (!e.o || !e.d) return `<div class="card soft"><p class="small">${e.o ? 'Ahora elige a dónde va.' : 'Elige de dónde sales y a dónde vas para ver el precio.'}</p></div>`;
  const km = Math.round(distKm(e.o.ll, e.d.ll) * 100) / 100, np = nightPct(T().set), env = e.svc === 'envio';
  if (km < 0.1) return '<div class="card soft"><p class="small">Son casi el mismo lugar. Elige otro destino.</p></div>';
  if (km > 80) return '<div class="card soft"><p class="small">Ese destino queda demasiado lejos para VillaGo.</p></div>';
  const row = (v, t, s) => { const x = price(v, km, e.svc, outOf()); return x == null ? '' : `<div class="ges-v ${v === 'carro' ? 'c' : ''}"><span>${v === 'carro' ? CAR : window.MGK('motos', 32)}</span><div><b>${t}</b><small>${s}</small></div><strong>${fx(x)}<small>${g.d.rate ? '≈ ' + bsf(x, g.d.rate) : ''}</small></strong></div>`; };
  return `<div class="ges-p">${row('moto', 'Moto', env ? 'Paquetes y pedidos' : '1 persona')}${row('carro', 'Carro', env ? 'Cosas grandes' : 'Hasta 4 personas')}</div>
    <p class="mut small">Unos ${km.toLocaleString('es-VE', { maximumFractionDigits: 1 })} km.${np ? ` Incluye +${np}% por ser de noche (${nightTxt(T().set)}).` : +T().set.night_pct ? ` De noche (${nightTxt(T().set)}) sube ${+T().set.night_pct}%.` : ''} El precio final sale del punto exacto que marques al pedir.</p>
    <button type="button" class="btn" data-gx="pide">${env ? 'Pedir este envío' : 'Pedir este viaje'}</button>`;
}
const CAR = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 16v-3.500l2-1L7 7h9l3 4.500 2 1V16zM5 11.500h14"/><circle cx="7.500" cy="16.500" r="2"/><circle cx="16.500" cy="16.500" r="2"/></svg>';
function estHTML() {
  const e = g.est, f = (k, l, ph) => `<div class="ges-r ${k}"><i aria-hidden="true"></i><label>${l}<input type="search" id="ge-${k}" data-ge="${k}" value="${esc(e[k] ? e[k].n : '')}" placeholder="${ph}" autocomplete="off" enterkeyhint="search"></label>${k === 'o' ? '<button type="button" data-gx="gps" aria-label="Usar mi ubicación">📍</button>' : ''}</div>`;
  return `<div class="pad gx gx-est">${BACK('Inicio')}<h2>¿Cuánto cuesta?</h2><div class="ges-t" role="group" aria-label="Servicio"><button type="button" data-gx="est" data-v="viaje" aria-pressed="${e.svc === 'viaje'}">Viaje</button><button type="button" data-gx="est" data-v="envio" aria-pressed="${e.svc === 'envio'}">Envío o delivery</button></div>
    <div class="ges-f">${f('o', e.svc === 'envio' ? 'Se recoge en' : 'Sales de', 'Calle, esquina o lugar')}${f('d', e.svc === 'envio' ? 'Se entrega en' : 'Vas a', 'Calle, esquina o lugar')}</div>
    <div class="ges-l" id="ge-l"></div>${e.o && e.d ? '' : `<div class="ges-c" id="ge-c">${sug().map((p, i) => `<button type="button" data-gx="sug" data-v="${i}">${esc(p.n)}</button>`).join('')}</div>`}<div id="ge-r">${resHTML()}</div></div>${bar()}`;
}
let gL = [], gK = '';
function pick(k, p) { g.est[k] = { n: p.n, ll: p.ll }; gL = []; render(); if (!g.est.d || !g.est.o) { const i = panel.querySelector(g.est.o ? '#ge-d' : '#ge-o'); if (i) i.focus({ preventScroll: true }); } }
const html = () => g.est ? estHTML() : g.d && g.biz ? bizHTML() : homeHTML();
// Tira de arriba en la entrada: por qué le pedimos la cuenta y cómo volver
const authTop = () => g.fail ? '' : `<div class="gx-top">${BACK(g.d && g.biz ? 'Volver a ' + esc(biz(g.biz).name) : 'Ver tiendas sin cuenta')}${g.want ? `<p>🔐 ${g.want}</p>` : ''}</div>`;
function route(v) { try { const u = new URL(location.href); v ? u.searchParams.set('v', v) : u.searchParams.delete('v'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) { /* sin cambio */ } }
function ask(mode, want, v) { g.y = scrollY; g.auth = true; g.want = want || ''; S.authMode = mode; route(v); shut(); window.scrollTo(0, 0); render(); }
/* Ficha del producto */
let sh = null;
const shut = () => { if (!sh) return; const e = sh; sh = null; e.classList.add('out'); document.removeEventListener('keydown', key); setTimeout(() => e.remove(), 200); };
const key = e => { if (e.key === 'Escape') shut(); };
function sheet(id) {
  const p = g.d.prod.find(x => x.id === id); if (!p) return; const b = biz(p.b), o = off(p); shut();
  sh = document.createElement('div'); sh.className = 'cempty gx-sheet';
  sh.innerHTML = `<div class="cs-box" role="dialog" aria-modal="true" aria-label="${esc(p.name)}"><button type="button" class="gx-x" data-x="1" aria-label="Cerrar">×</button><div class="gx-big">${pic(p.photo_url, '🛍️')}${o ? `<i>-${o}%</i>` : ''}</div>
    <div class="gx-in"><h3>${esc(p.name)}</h3><button type="button" class="linkbtn" data-shop="${b.id}">${esc(b.name)}</button>${p.description ? `<p class="mut">${esc(p.description)}</p>` : ''}
    <div class="gx-buy"><div><b${+p.price < 0.1 ? ' class="cp"' : ''}>${pr(p)}</b>${o ? ` <s>${fx(p.old_price)}</s>` : ''}<small>${g.d.rate && +p.price >= 0.1 ? '≈ ' + bsf(p.price, g.d.rate) : ''}${b.full && b.delivery && T() ? `${+p.price >= 0.1 && g.d.rate ? '<br>' : ''}+ delivery desde ${envNow()}` : ''}</small></div><button type="button" class="btn" data-buy="1">Lo quiero 🛒</button></div></div></div>`;
  sh.addEventListener('click', e => {
    if (e.target === sh || e.target.closest('[data-x]')) shut();
    else if (e.target.closest('[data-buy]')) ask('signup', `Crea tu cuenta gratis para pedir <b>${esc(p.name)}</b>. Al entrar te llevamos directo.`, 'n' + b.id + 'p' + p.id);
    else if (e.target.closest('[data-shop]')) { shut(); go(b.id); }
  });
  document.addEventListener('keydown', key); document.body.appendChild(sh); sh.querySelector('.btn').focus({ preventScroll: true });
}
function go(id) { if (!g.biz) g.y = scrollY; g.biz = id; render(); window.scrollTo(0, 0); }
panel.addEventListener('click', e => {
  const x = e.target.closest('[data-gx]'); if (!x || S.session) return; const a = x.dataset.gx, v = x.dataset.v;
  if (a === 'biz') go(+v);
  else if (a === 'prod') sheet(+v);
  else if (a === 'cat') { g.cat = v; panel.querySelectorAll('.gx-cats button').forEach(k => k.setAttribute('aria-pressed', k.dataset.v === v)); panel.querySelector('#gxl').innerHTML = listHTML(); }
  else if (a === 'ride' && !T()) ask('signup', 'Crea tu cuenta gratis para pedir tu <b>moto o carro</b>.', 'p');
  else if (a === 'ride' || a === 'est') { if (!g.est) g.y = scrollY; const was = g.est; g.est = { o: null, d: null, ...(g.est || {}), svc: a === 'est' ? v : 'viaje' }; render(); if (!was) window.scrollTo(0, 0); }
  else if (a === 'com') { const k = panel.querySelector('.gx-cats [data-v=comida]'); if (k) { k.click(); k.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }
  else if (a === 'sug') { const p = sug()[+v]; if (p) pick(g.est.o ? 'd' : gK || 'd', p); }
  else if (a === 'gel') { const p = gL[+v]; if (p) pick(gK, p); }
  else if (a === 'gps') { if (!navigator.geolocation) return toast('Tu teléfono no permite usar el GPS aquí.'); toast('Buscando tu ubicación…'); navigator.geolocation.getCurrentPosition(q => { if (g.est) pick('o', { n: 'Mi ubicación', ll: [q.coords.latitude, q.coords.longitude] }); }, () => toast('No pudimos ver tu ubicación. Escribe la calle o un lugar cercano.'), { enableHighAccuracy: true, timeout: 10000 }); }
  else if (a === 'pide') { const e = g.est; S.svc = e.svc; S.origin = e.o.ll; S.oref = e.o.n === 'Mi ubicación' ? '' : e.o.n; S.dest = e.d.ll; S.dref = e.d.n; ask('signup', `Crea tu cuenta gratis y pide tu ${e.svc === 'envio' ? 'envío' : 'viaje'} a <b>${esc(e.d.n)}</b>. Tu ruta queda guardada.`, 'p'); }
  else if (a === 'in' || a === 'up') ask(a === 'in' ? 'login' : 'signup', '', g.biz ? 'n' + g.biz : '');
  else if (a === 'back') { if (g.auth) { g.auth = false; g.want = ''; S.authMode = 'login'; route(''); render(); window.scrollTo(0, g.est ? 0 : g.y); } else if (g.est) { g.est = null; render(); window.scrollTo(0, g.y); } else { g.biz = null; route(''); render(); window.scrollTo(0, g.y); } }
});
panel.addEventListener('focusin', e => { const k = e.target.dataset && e.target.dataset.ge; if (k) { gK = k; if (g.est && g.est[k]) e.target.select(); } });
panel.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.ge; if (k && g.est) { gK = k; const had = g.est[k]; g.est[k] = null; const q = e.target.value; gL = localSearch(q); panel.querySelector('#ge-l').innerHTML = gL.map((p, i) => `<button type="button" data-gx="gel" data-v="${i}"><b>${esc(p.n)}</b><small>${esc(p.k)}</small></button>`).join('') || (q.trim().length > 2 ? '<p class="mut small">No lo encontramos. Prueba con una calle o un lugar cercano.</p>' : ''); if (had) panel.querySelector('#ge-r').innerHTML = resHTML(); return; } if (e.target.id === 'gxq') { g.q = e.target.value; panel.querySelector('#gxl').innerHTML = listHTML(); } });
const known = () => { try { localStorage.setItem('vg_known', '1'); } catch (e) { /* sin almacenamiento */ } g.auth = true; g.want = ''; shut(); };
return { on, html, load, authTop, known, key: () => 'gx-' + (g.est ? 'est' : !g.d ? 'load' : g.biz || 'home') };
};
