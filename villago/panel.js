/* Panel de administración: resumen, menú por áreas y buscador.
   Solo lo descarga quien administra; a los pasajeros no les pesa nada. */
window.MGPN = ({ off, S, sb, panel, esc, fx, norm, toast, toastErr, render, isAdm, first, bike }) => {
const P = {
  casa: '<path d="M3 11.500 12 4l9 7.500"/><path d="M5.500 10v10h13V10M10 20v-5.500h4V20"/>', vivo: '<circle cx="12" cy="12" r="2.200"/><path d="M7.800 16.200a6 6 0 0 1 0-8.400M16.200 7.800a6 6 0 0 1 0 8.400M4.900 19.100a10 10 0 0 1 0-14.200M19.100 4.900a10 10 0 0 1 0 14.200"/>',
  viajes: '<circle cx="6" cy="18" r="2.500"/><circle cx="18" cy="6" r="2.500"/><path d="M8.500 18H15a3.500 3.500 0 0 0 0-7H9a3.500 3.500 0 0 1 0-7h6.500"/>', lugar: '<path d="M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
  cond: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.6-4.200 3.900-6.500 8-6.500s7.400 2.300 8 6.500"/>', cobro: '<rect x="3" y="6" width="18" height="13" rx="2.500"/><path d="M3 10.500h18M7 15h4"/>', act: '<path d="M3 12h4l3-8 4 16 3-8h4"/>', audi: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.500"/><rect x="17" y="14" width="4" height="6" rx="1.500"/>',
  tienda: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5"/>', bus: '<rect x="4" y="4" width="16" height="13" rx="2.500"/><path d="M4 11h16M8 17v3M16 17v3M8 14h.01M16 14h.01"/>', gente: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c.5-3.700 3-5.700 6.500-5.700s6 2 6.500 5.700M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.800c2 .8 3.200 2.500 3.500 5.200"/>',
  ojo: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>', cupon: '<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v12"/>', rueda: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.600 5.600l12.800 12.800M18.400 5.600 5.600 18.400"/>', punto: '<path d="m12 3 2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.8z"/>',
  mega: '<path d="M4 10v4h3l9 5V5l-9 5zM19 9.500a4 4 0 0 1 0 5"/>', infl: '<path d="M12 20s-8-4.800-8-10.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8 2.500C20 15.200 12 20 12 20z"/>', copa: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5H4c0 3 1 5 3.500 5M17 5h3c0 3-1 5-3.500 5M12 14v4M8 21h8M9 18h6"/>', regalo: '<rect x="4" y="10" width="16" height="10" rx="1.500"/><path d="M3 7h18v3H3zM12 7v13M12 7S9 2.500 7 4.500 9 7 12 7zM12 7s3-4.500 5-2.500S15 7 12 7z"/>',
  tarifa: '<path d="M12 3v18M16.500 7c-.8-1.500-2.500-2.200-4.500-2.200-2.500 0-4.500 1.200-4.500 3.400 0 4.800 9.300 2.300 9.300 7.200 0 2.300-2.100 3.700-4.800 3.700-2.300 0-4.200-.9-5-2.700"/>', llave: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3M13.500 9.500l2 2"/>', son: '<path d="M9 18V6l11-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>', ayuda: '<path d="M12 3 4.500 6v5.500c0 4.700 3.200 8 7.500 9.500 4.300-1.500 7.500-4.800 7.500-9.500V6z"/><path d="m9 12 2.200 2.200L15.500 10"/>',
  lupa: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', ir: '<path d="m9 5 7 7-7 7"/>', atras: '<path d="m15 5-7 7 7 7"/>', foto: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>', reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>', chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>', ok: '<path d="m4.500 12.500 5 5 10-11"/>'
};
const ic = (k, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k] || P.ok}</svg>`;
// Áreas: [clave, nombre, clase de color, secciones [pestaña, nombre, icono, palabras para el buscador]]
const AREAS = [
  ['op', 'Operación', 'a', [['live', 'En vivo', 'vivo', 'mapa conectados ahora tiempo real pedidos atrasados'], ['trips', 'Viajes', 'viajes', 'servicios envios cancelar movimientos dia comision historial'], ['places', 'Lugares', 'lugar', 'direcciones sitios mapa agregar lugar']]],
  ['co', 'Conductores', 'b', [['drivers', 'Conductores', 'cond', 'aprobar suspender documentos licencia casco placa moto carro uniforme qr foto vehiculo'], ['pay', 'Cobros', 'cobro', 'deuda pagos comisiones pago movil abono bloqueado me deben'], ['act', 'Actividad', 'act', 'inactivos baja aviso minimo de viajes riesgo'], ['ic', 'Intercom.', 'audi', 'intercomunicador abono casco']]],
  ['ti', 'Tiendas y líneas', 'c', [['biz', 'Negocios', 'tienda', 'tiendas vitrina catalogo dueño destacado historias opiniones mensualidad qr'], ['term', 'Líneas', 'bus', 'terminal busetas carros por puesto pasajes']]],
  ['cl', 'Clientes y promos', 'd', [['people', 'Personas', 'gente', 'usuarios registrados cedula lista descargar pasajeros correo'], ['visits', 'Visitas', 'ojo', 'estadisticas trafico copia de seguridad respaldo'], ['coupons', 'Cupones', 'cupon', 'descuento codigo'], ['promo', 'Anuncio', 'mega', 'aviso flyer novedades publicidad'], ['wheel', 'Ruleta', 'rueda', 'premios giro'], ['points', 'Puntos', 'punto', 'machipuntos racha canje'], ['infl', 'Influencers', 'infl', 'referidos solicitudes bono'], ['reto', 'Reto', 'copa', 'liga concurso premio'], ['gc', 'Gift Cards', 'regalo', 'tarjetas de regalo codigos']]],
  ['aj', 'Ajustes', 'e', [['fares', 'Tarifas', 'tarifa', 'precio tasa bcv dolar bolivares nocturna comision base kilometro pago movil juego uniforme'], ['clave', 'Contraseñas', 'llave', 'recuperar cuenta clave enlace no puede entrar'], ['sounds', 'Sonidos', 'son', 'ruidos claxon audio'], ['staff', 'Ayudantes', 'ayuda', 'permisos equipo administradores']]]
];
const STAFF = ['live', 'trips', 'drivers', 'places', 'biz', 'coupons'];
const has = k => !off.includes(k);
const areas = () => AREAS.map(a => [a[0], a[1], a[2], a[3].filter(t => has(t[0]) && (isAdm() || STAFF.includes(t[0])))]).filter(a => a[3].length);
const areaOf = t => areas().find(a => a[3].some(x => x[0] === t));

// Pendientes: [clave, sección, icono, color, texto en singular, en plural, explicación, filtro]
const TODO = [
  ['late', 'live', 'reloj', 'r', 'pedido atrasado', 'pedidos atrasados', 'Llama a la tienda, el cliente espera'],
  ['drivers', 'drivers', 'cond', 'b', 'conductor por aprobar', 'conductores por aprobar', 'Revisa sus documentos', 'pendiente'],
  ['pays', 'pay', 'cobro', 'a', 'pago por confirmar', 'pagos por confirmar', 'Un conductor te reportó su comisión'],
  ['bizpays', 'biz', 'cobro', 'a', 'mensualidad por confirmar', 'mensualidades por confirmar', 'Pagos de tiendas'],
  ['gc', 'gc', 'regalo', 'd', 'gift card por entregar', 'gift cards por entregar', 'Confirma el pago y entrega el código'],
  ['photo', 'drivers', 'foto', 'b', 'foto de vehículo por revisar', 'fotos de vehículo por revisar', 'Apruébala o pide otra', 'foto'],
  ['alt', 'drivers', 'cond', 'b', 'vehículo extra por aprobar', 'vehículos extra por aprobar', 'Quieren trabajar con dos vehículos', 'alt'],
  ['biz', 'biz', 'tienda', 'c', 'tienda por aprobar', 'tiendas por aprobar', 'Todavía no salen en la Vitrina', 'pendiente'],
  ['story', 'biz', 'chat', 'r', 'historia reportada', 'historias reportadas', 'Alguien la marcó como inapropiada', 'hist'],
  ['testi', 'biz', 'chat', 'c', 'opinión por revisar', 'opiniones por revisar', 'Solo salen las que apruebes', 'testi'],
  ['infl', 'infl', 'infl', 'd', 'solicitud de influencer', 'solicitudes de influencer', 'Mira sus redes antes de aprobar']
];
const pendN = t => { const p = (S.aP || {}).pend || {}; return TODO.filter(x => x[1] === t).reduce((a, x) => a + (+p[x[0]] || 0), 0); };
const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

let met = 'com', sel = null, at = 0, raf = 0, shown = null, tq = '', fresh = false, busy = false;
async function load(force) {
  if (busy || (!force && Date.now() - at < 20000)) return;
  busy = true; const { data, error } = await sb.rpc('admin_panel'); busy = false;
  if (error) { toastErr(error); return; }
  at = Date.now(); const was = !!S.aP; S.aP = data;
  if (S.view === 'a' && S.aTab === 'home' && document.activeElement && document.activeElement.id === 'pnq') return;
  if (!was) fresh = true;
  if (S.view === 'a') render();
}
// Un vistazo por minuto y solo si estás mirando el resumen
setInterval(() => { if (S.view === 'a' && S.aTab === 'home' && !document.hidden) load(true); }, 60000);

/* ---------- Gráfica ---------- */
const W = 340, H = 118, MET = { com: ['Comisión', x => +x.com, fx], total: ['Cobrado', x => +x.total, fx], n: ['Servicios', x => +x.n, v => String(Math.round(v))] };
const pts = v => { const mx = Math.max(...v, 1), mn = Math.min(0, ...v); return v.map((y, i) => [12 + i * (W - 34) / (v.length - 1), H - 14 - (y - mn) / (mx - mn) * (H - 48)]); };
function line(p) { // curva suave que no se pasa de los puntos
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 1; i < p.length; i++) { const m = (p[i - 1][0] + p[i][0]) / 2; d += `C${m.toFixed(1)} ${p[i - 1][1].toFixed(1)} ${m.toFixed(1)} ${p[i][1].toFixed(1)} ${p[i][0].toFixed(1)} ${p[i][1].toFixed(1)}`; }
  return d;
}
const $ = q => panel.querySelector(q);
const vals = () => ((S.aP || {}).days || []).map(MET[met][1]);
function paintChart(v, k = 1) { // k: cuánto de la línea se ha recorrido
  const l = $('#pn-l'), a = $('#pn-a'), m = $('#pn-m'), dot = $('#pn-d'); if (!l || !v.length) return;
  const p = pts(v), d = line(p); l.setAttribute('d', d); a.setAttribute('d', d + `L${p[p.length - 1][0]} ${H}L${p[0][0]} ${H}Z`);
  const L = l.getTotalLength(), q = l.getPointAtLength(L * k), b = l.getPointAtLength(Math.max(0, L * k - 7));
  l.style.strokeDasharray = L; l.style.strokeDashoffset = L * (1 - k); a.style.opacity = k;
  const g = Math.max(-28, Math.min(28, Math.atan2(q.y - b.y, q.x - b.x) * 57.3));
  m.style.left = q.x / W * 100 + '%'; m.style.top = q.y / H * 100 + '%'; m.style.transform = `translate(-50%,-94%) rotate(${k >= 1 ? 0 : g}deg)`;
  const s = p[sel == null ? p.length - 1 : sel]; dot.setAttribute('cx', s[0]); dot.setAttribute('cy', s[1]); dot.style.opacity = k >= 1 ? 1 : 0;
}
function head() {
  const D = (S.aP || {}).days || [], i = sel == null ? D.length - 1 : sel, x = D[i]; if (!x || !$('#pn-big')) return;
  const M = MET[met], today = i === D.length - 1, big = $('#pn-big'), y = S.aP.ayer || {}, v = M[1](x), old = M[1](y);
  big.textContent = M[2](v); big.dataset.n = v;
  $('#pn-lb').textContent = `${M[0]} ${today ? 'de hoy' : 'del ' + new Date(x.d + 'T12:00:00').toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'short' })}`;
  const df = v - old, c = $('#pn-df'); c.className = 'pn-df' + (df > 0 ? ' up' : df < 0 ? ' dn' : '');
  c.textContent = !today ? 'Toca hoy, al final de la línea, para volver' : df ? `${df > 0 ? '▲' : '▼'} ${M[2](Math.abs(df))} ${df > 0 ? 'más' : 'menos'} que ayer a esta hora` : 'Igual que ayer a esta hora';
  $('#pn-w').textContent = M[2](D.slice(-7).reduce((a, z) => a + M[1](z), 0));
}
function tween(ms, f, end) {
  cancelAnimationFrame(raf); if (still()) { f(1); if (end) end(); return; }
  const t0 = performance.now(), step = t => { const k = Math.min(1, (t - t0) / ms); f(k); if (k < 1) raf = requestAnimationFrame(step); else if (end) end(); }; raf = requestAnimationFrame(step);
}
const ease = k => 1 - Math.pow(1 - k, 3), soft = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
function after() { // se llama después de dibujar
  const cur = $('.pn-n [aria-current]'); if (cur) { const n = cur.parentNode; n.scrollLeft = cur.offsetLeft - (n.clientWidth - cur.offsetWidth) / 2; }
  if (!$('#pn-l')) return;
  const v = vals(); head();
  if (!fresh) { cancelAnimationFrame(raf); paintChart(v); shown = v; return; }
  fresh = false; shown = v;
  const nums = [...panel.querySelectorAll('[data-n]')].map(e => [e, +e.dataset.n, e.dataset.f]);
  const moto = $('#pn-m'); moto.classList.add('go');
  tween(1700, k => {
    paintChart(v, Math.max(.01, soft(k)));
    const q = ease(Math.min(1, k * 1.5)); for (const [e, n, f] of nums) e.textContent = f === 'fx' || (e.id === 'pn-big' && met !== 'n') ? fx(n * q) : Math.round(n * q).toLocaleString('es-VE');
  }, () => { moto.classList.remove('go'); head(); });
}
function setMet(k) {
  if (k === met || !MET[k]) return; met = k; sel = null; panel.querySelectorAll('[data-a=pnmet]').forEach((b, i) => { const on = b.dataset.v === k; b.setAttribute('aria-pressed', on); if (on) b.parentNode.style.setProperty('--i', i); });
  const to = vals(); head();
  const mxA = Math.max(...shown, 1), mxB = Math.max(...to, 1), f0 = shown.map(x => x / mxA), f1 = to.map(x => x / mxB);
  tween(520, k => { const e = soft(k); paintChart(k >= 1 ? to : f0.map((x, i) => (x + (f1[i] - x) * e) * mxB)); }, () => { shown = to; });
}
panel.addEventListener('pointermove', scrub); panel.addEventListener('pointerdown', scrub);
function scrub(e) {
  const c = e.target.closest && e.target.closest('.pn-ch'); if (!c || (e.type === 'pointermove' && e.pointerType === 'mouse' && !e.buttons)) return;
  const n = vals().length; if (!n) return; const r = c.getBoundingClientRect();
  const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width * W - 12) / ((W - 34) / (n - 1))))), s = i === n - 1 ? null : i;
  if (s === sel) return; sel = s; cancelAnimationFrame(raf); paintChart(vals()); head();
}

/* ---------- Resumen ---------- */
const hi = () => { const h = +new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Caracas' }).format(new Date()); return h < 5 || h >= 19 ? 'Buenas noches' : h < 12 ? 'Buenos días' : 'Buenas tardes'; };
function radar(L) { // un punto por cada conductor conectado (hasta 28)
  const n = Math.min(28, L.on || 0); let d = '';
  for (let i = 0; i < n; i++) { const a = i * 2.399, r = 12 + 34 * Math.sqrt((i + .5) / Math.max(n, 6)); d += `<i style="left:${(50 + r * Math.cos(a)).toFixed(1)}%;top:${(50 + r * Math.sin(a)).toFixed(1)}%;animation-delay:${((a / 6.283 % 1) * 3.6 - 3.6).toFixed(2)}s"${i < (L.busy || 0) ? ' class="b"' : ''}></i>`; }
  return `<div class="pn-rd${L.wait ? ' w' : ''}" aria-hidden="true"><u></u><u></u><b></b>${d}</div>`;
}
function todoHTML() {
  const p = S.aP.pend || {}, L = TODO.filter(t => +p[t[0]] > 0);
  if (!L.length) return `<div class="pn-ok"><span>${ic('ok', 34)}</span><div><b>Todo al día</b><p>No tienes nada por revisar.</p></div></div>`;
  const tot = L.reduce((a, t) => a + +p[t[0]], 0);
  return `<div class="pn-h"><h2>Por atender</h2><span class="pn-c">${tot}</span></div><div class="pn-td">${L.map((t, i) => { const n = +p[t[0]];
    return `<button type="button" class="pn-t ${t[3]}" data-a="pngo" data-v="${t[1]}|${t[7] || ''}" style="--i:${i}"><span class="pn-i">${ic(t[2])}</span><span class="pn-x"><b>${n} ${n === 1 ? t[4] : t[5]}</b><small>${t[6]}</small></span>${ic('ir', 18)}</button>`; }).join('')}</div>`;
}
function menuHTML() {
  const q = norm(tq); let k = 0;
  const G = areas().map(a => [a, a[3].filter(t => !q || q.split(/\s+/).every(w => norm(t[1] + ' ' + a[1] + ' ' + t[3]).includes(w)))]).filter(x => x[1].length);
  return G.map(([a, L]) => `<section class="pn-g ${a[2]}${L.length % 3 ? ' two' : ''}"><h3>${a[1]}</h3><div>${L.map(t => { const n = pendN(t[0]);
    return `<button type="button" class="pn-m1" data-a="pngo" data-v="${t[0]}" style="--i:${k++}"><span class="pn-i">${ic(t[2])}</span><b>${t[1]}</b>${n ? `<em aria-label="${n} por atender">${n}</em>` : ''}</button>`; }).join('')}</div></section>`).join('') || `<p class="mut pn-no">No encontré «${esc(tq)}». Prueba con otra palabra, como «tasa» o «cédula».</p>`;
}
function homeHTML() {
  const A = S.aP;
  if (!A) return '<div class="pn"><div class="pn-sk a"></div><div class="pn-sk b"></div><div class="pn-sk c"></div><div class="pn-sk c"></div></div>';
  const L = A.live || {}, adm = isAdm(), D = A.debt || {}, nm = first((S.profile || {}).full_name);
  const vivo = `<button type="button" class="pn-lv" data-a="pngo" data-v="live">${radar(L)}<span class="pn-x"><span class="pn-k"><i></i>En vivo</span><b><span data-n="${L.on || 0}">${L.on || 0}</span> ${L.on === 1 ? 'conductor' : 'conductores'}</b><small>${L.moto || 0} ${L.moto === 1 ? 'moto' : 'motos'} · ${L.carro || 0} ${L.carro === 1 ? 'carro' : 'carros'}</small><span class="pn-s"><span${L.wait ? ' class="w"' : ''}>${L.wait || 0} buscando</span><span>${L.busy || 0} en viaje</span></span></span>${ic('ir', 18)}</button>`;
  return `<div class="pn${fresh ? ' in' : ''}">
    ${adm && A.days ? `<section class="pn-hero"><div class="pn-top"><p>${hi()}${nm ? ', ' + esc(nm) : ''}</p><button type="button" data-a="pnref" aria-label="Actualizar"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.300 6.300M20 5v6h-6"/></svg></button></div>
      <p class="pn-lb" id="pn-lb"></p><p class="pn-big" id="pn-big" data-n="0"></p><p class="pn-df" id="pn-df"></p>
      <div class="pn-ch" role="img" aria-label="Últimos 14 días"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="pn-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF8A1F" stop-opacity=".42"/><stop offset="1" stop-color="#FF8A1F" stop-opacity="0"/></linearGradient></defs><path id="pn-a" fill="url(#pn-g)"/><path id="pn-l" fill="none" stroke="#FF8A1F" stroke-width="3" stroke-linecap="round"/><circle id="pn-d" r="5" fill="#fff" stroke="#FF8A1F" stroke-width="3"/></svg><span id="pn-m">${bike}</span></div>
      <div class="pn-sg" role="group" aria-label="Qué mostrar" style="--i:${Object.keys(MET).indexOf(met)}"><u></u>${Object.entries(MET).map(([k, m]) => `<button type="button" data-a="pnmet" data-v="${k}" aria-pressed="${met === k}">${m[0]}</button>`).join('')}</div>
      <p class="pn-wk">Últimos 7 días <b id="pn-w"></b></p></section>` : `<h2>${hi()}${nm ? ', ' + esc(nm) : ''}</h2>`}
    ${todoHTML()}
    ${vivo}
    <div id="pn-rs">${rescHTML()}</div>
    ${adm ? `<div class="pn-2"><form id="pnrate" class="pn-b"><label for="pnr">Tasa del dólar</label><div><input id="pnr" name="r" type="number" inputmode="decimal" step="0.01" min="1" required value="${+A.rate || ''}"><span>Bs</span></div><button type="submit">Guardar tasa</button></form>
      <button type="button" class="pn-b" data-a="pngo" data-v="pay"><span class="pn-bl">Te deben</span><b data-n="${+D.total || 0}" data-f="fx">${fx(D.total || 0)}</b><small>${D.n || 0} ${D.n === 1 ? 'conductor' : 'conductores'}${D.block ? ` · ${D.block} ${D.block === 1 ? 'bloqueado' : 'bloqueados'}` : ''}</small><i>Ver cobros</i></button>
      <button type="button" class="pn-b" data-a="pngo" data-v="people"><span class="pn-bl">Personas</span><b data-n="${A.people || 0}">${Number(A.people || 0).toLocaleString('es-VE')}</b><i>Ver lista</i></button>
      <button type="button" class="pn-b" data-a="pngo" data-v="biz"><span class="pn-bl">Tiendas activas</span><b data-n="${A.shops || 0}">${A.shops || 0}</b><i>Ver tiendas</i></button></div>` : ''}
    <label class="pn-q"><span class="sr">Buscar en el panel</span>${ic('lupa', 20)}<input id="pnq" type="search" value="${esc(tq)}" placeholder="¿Qué quieres hacer? Ej. tasa, cédula" autocomplete="off"></label>
    <div id="pnmenu">${menuHTML()}</div></div>`;
}
/* ---------- Viajes sin conductor, por hora (se pide solo al abrirlo) ---------- */
let rs = null, rsV = 'all', rsH = null, rsBusy = false;
const h12 = h => (h % 12 || 12) + (h < 12 ? ' am' : ' pm');
function rescHTML() {
  if (!rs) return `<button type="button" class="pn-lv pn-rb" data-a="pnresc" data-v="open" ${rsBusy ? 'disabled' : ''}><span class="pn-i">${ic('reloj')}</span><span class="pn-x"><b>Viajes sin conductor</b><small>${rsBusy ? 'Cargando…' : 'Mira a qué horas faltan conductores'}</small></span>${ic('ir', 18)}</button>`;
  const D = Array.from({ length: 24 }, (_, h) => { const L = rs.hours.filter(x => x.h === h && (rsV === 'all' || x.v === rsV)); return { h, n: L.reduce((a, x) => a + x.n, 0), m: L.reduce((a, x) => a + x.m, 0) }; });
  const n = D.reduce((a, x) => a + x.n, 0), m = D.reduce((a, x) => a + x.m, 0), mx = Math.max(4, ...D.map(x => x.n)), worst = D.reduce((a, x) => x.m > a.m ? x : a, D[0]), s = rsH == null ? worst : D[rsH], pct = n ? Math.round(m / n * 100) : 0;
  return `<section class="pn-rs"><div class="pn-rt"><div><h2>Viajes sin conductor</h2><p>Últimos 14 días, por hora</p></div><button type="button" class="pn-bk" data-a="pnresc" data-v="shut" aria-label="Cerrar">✕</button></div>
    <p class="pn-rn"><b>${m} de ${n}</b> no consiguieron conductor (${pct}%)</p>
    <div class="pn-rf" role="group" aria-label="Vehículo">${[['all', 'Todos'], ['moto', 'Moto'], ['carro', 'Carro']].map(([k, t]) => `<button type="button" data-a="pnresc" data-v="${k}" aria-pressed="${rsV === k}">${t}</button>`).join('')}</div>
    ${n ? `<p class="pn-rd1" role="status"><b>${h12(s.h)}:</b> ${s.n ? `${s.m} sin conductor de ${s.n}` : 'nadie pidió'}${rsH == null ? ' (la hora con más)' : ''}</p>
    <div class="pn-rc">${D.map(x => `<button type="button" data-a="pnresc" data-v="h${x.h}" aria-label="${h12(x.h)}: ${x.m} sin conductor de ${x.n}" aria-pressed="${s.h === x.h}">${x.m ? `<i class="m" style="height:${x.m / mx * 100}%"></i>` : ''}${x.n - x.m ? `<i style="height:${(x.n - x.m) / mx * 100}%"></i>` : ''}</button>`).join('')}</div>
    <div class="pn-rx" aria-hidden="true"><span>12 am</span><span>6 am</span><span>12 pm</span><span>6 pm</span></div>
    <p class="pn-rl"><span><i class="m"></i>Sin conductor</span><span><i></i>Atendidos</span></p>` : '<p class="mut">No hay viajes de este vehículo en estos días.</p>'}
    ${rs.switched + rs.waiting ? `<p class="pn-rz">Rescates: <b>${rs.saved} de ${rs.switched + rs.waiting}</b> terminaron en viaje. ${rs.switched} cambiaron de vehículo y ${rs.waiting} pidieron aviso.</p>` : ''}</section>`;
}
async function resc(v) {
  const put = () => { const e = $('#pn-rs'); if (e) e.innerHTML = rescHTML(); };
  if (v === 'open') { if (rsBusy) return; rsBusy = true; put(); const { data, error } = await sb.rpc('admin_rescue'); rsBusy = false; if (error) toastErr(error); else { rs = data; rsH = null; } }
  else if (v === 'shut') rs = null;
  else if (v[0] === 'h') rsH = +v.slice(1); else { rsV = v; rsH = null; }
  put();
}
/* ---------- Encabezado de cada sección ---------- */
function bar(tab) {
  const a = areaOf(tab); if (!a) return ''; const t = a[3].find(x => x[0] === tab);
  return `<div class="pn-bar ${a[2]}"><div class="pn-bt"><button type="button" class="pn-bk" data-a="pngo" data-v="home" aria-label="Volver al panel">${ic('atras', 20)}</button><span class="pn-i">${ic(t[2])}</span><div>${a[1] === t[1] ? '' : `<small>${a[1]}</small>`}<h1>${t[1]}</h1></div><button type="button" class="pn-bk" data-a="pnref" aria-label="Actualizar"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.300 6.300M20 5v6h-6"/></svg></button></div>
    ${a[3].length > 1 ? `<nav class="pn-n" aria-label="${a[1]}">${a[3].map(x => { const n = pendN(x[0]); return `<button type="button" data-a="pngo" data-v="${x[0]}"${x[0] === tab ? ' aria-current="page"' : ''}>${x[1]}${n ? `<em>${n}</em>` : ''}</button>`; }).join('')}</nav>` : ''}</div>`;
}
panel.addEventListener('input', e => { if (e.target.id === 'pnq') { tq = e.target.value; $('#pnmenu').innerHTML = menuHTML(); } });
return { load, resc, homeHTML, bar, after, setMet, enter: () => { fresh = true; sel = null; tq = ''; }, stale: () => { at = 0; }, areaOf };
};
