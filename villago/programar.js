// VillaGo · Viajes programados y guardia de noche.
// Precio, permisos y avisos los controla la base de datos (sched_*, guard_*, admin_guard).
window.MGS = function (M) {
'use strict';
const { S, sb, $, panel, esc, fx, bsf, kmf, toast, toastErr, renderPanel, VEH, PAY, clock, enablePush, noteOk } = M;
const g = { on: false, day: 0, t: '', q: null, k: '', err: '', ask: false, busy: false, me: [], del: 0, drv: null, take: 0, drop: 0, adm: null };
let qT = 0;
/* ---------- Fechas (siempre hora de Venezuela) ---------- */
const DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const vz = t => new Date(+new Date(t) - 144e5), dstr = n => vz(Date.now() + n * 864e5).toISOString().slice(0, 10);
const wd = d => { const x = new Date(d + 'T12:00:00Z'); return DIA[x.getUTCDay()] + ' ' + x.getUTCDate(); };
const cap = s => s[0].toUpperCase() + s.slice(1);
const at = () => new Date(dstr(g.day) + 'T' + g.t + ':00-04:00');
const slots = day => { const min = Date.now() + 31 * 6e4, r = []; for (let i = 0; i < 96; i++) { const t = String(i >> 2).padStart(2, '0') + ':' + String(i % 4 * 15).padStart(2, '0'); if (+new Date(dstr(day) + 'T' + t + ':00-04:00') >= min) r.push(t); } return r; };
// «jueves 31 a la 1:30 am» y, si hace falta, de qué madrugada se trata: ahí es donde la gente se confunde
const say = d => { const v = vz(d), h = v.getUTCHours() % 12 || 12; return `${wd(v.toISOString().slice(0, 10))} a la${h === 1 ? '' : 's'} ${clock(new Date(d))}`; };
const madr = d => { const v = vz(d); if (v.getUTCHours() >= 6) return ''; const dd = v.toISOString().slice(0, 10); return dd === dstr(0) ? 'Es hoy en la madrugada.' : dd === dstr(1) ? 'Es esta madrugada, después de las 12 de la noche.' : `Es la madrugada del ${wd(vz(+new Date(d) - 864e5).toISOString().slice(0, 10))} para el ${wd(dd)}.`; };
const tl = t => { const [h, m] = t.split(':').map(Number); return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' am' : ' pm') + (h < 5 ? ' · madrugada' : ''); };
function fix() { let s = slots(g.day); while (!s.length && g.day < 2) s = slots(++g.day); if (!s.includes(g.t)) g.t = s[Math.min(2, s.length - 1)]; return s; }
/* ---------- Pasajero ---------- */
const can = () => S.svc === 'viaje' && !M.pickOn();
const on = () => g.on && can();
const key = () => [S.veh, S.origin, S.dest, g.day, g.t, S.adults].join();
// Porcentaje nocturno a la hora elegida, para que las tarjetas de moto y carro muestren el precio correcto
function fac() { if (!on()) return 1; const s = S.settings || {}, n = +s.night_pct || 0; if (!n) return 1; const f = String(s.night_from).slice(0, 5), e = String(s.night_to).slice(0, 5), is = f <= e ? g.t >= f && g.t < e : g.t >= f || g.t < e; return (is ? 1 + n / 100 : 1) / (1 + M.nightPct() / 100); }
function quote() {
  if (!on() || !S.origin || !S.dest || g.k === key()) return;
  g.k = key(); g.q = null; g.err = ''; clearTimeout(qT);
  qT = setTimeout(async () => {
    const k = g.k, { data, error } = await sb.rpc('sched_quote', { p_vehicle: S.veh, p_origin_lat: S.origin[0], p_origin_lng: S.origin[1], p_dest_lat: S.dest[0], p_dest_lng: S.dest[1], p_at: at().toISOString(), p_adults: S.veh === 'carro' ? S.adults : 1 });
    if (k !== g.k) return; if (error) g.err = M.errMsg(error); else g.q = data; paint();
  }, 300);
}
// Solo cambia el resumen y el botón: si se repinta todo, el iPhone cierra la ruedita de la hora
function paint() { const a = $('#gu-sum'), d = panel.querySelector('.pdock'); if (a) a.innerHTML = sum(); if (d && on()) { d.innerHTML = dock(); d.classList.toggle('rdy', !!g.q); } }
function sum() {
  const d = at(), m = madr(d), q = g.q;
  return `<p class="gu-when">🕐 <b>${cap(say(d))}</b></p>${m ? `<p class="gu-m">🌙 ${m}</p>` : ''}
    ${g.err ? `<p class="bad" role="status">${esc(g.err)}</p>` : q && q.guard != null ? `<p class="small">${q.guard ? `✅ ${q.guard} ${q.guard === 1 ? 'conductor anotado' : 'conductores anotados'} para trabajar esa noche en ${S.veh}.` : `Todavía no hay conductores de ${S.veh} anotados para esa noche. Prográmalo y les avisamos; te confirmamos cuando uno lo tome.`}</p>` : ''}
    ${q && +q.night_pct ? `<p class="small">Incluye la tarifa nocturna (+${+q.night_pct}%).</p>` : ''}`;
}
function form() {
  if (!can()) return '';
  const seg = `<div class="gu-seg" role="group" aria-label="¿Cuándo?"><button type="button" data-pg="now" aria-pressed="${!g.on}">Ahora</button><button type="button" data-pg="later" aria-pressed="${g.on}">🕐 Programar</button></div>`;
  if (!g.on) return seg;
  const s = fix(); quote();
  return `${seg}<div class="card gu-f"><div class="gu-2"><label>Día<select id="gu-d">${[0, 1, 2].filter(i => slots(i).length).map(i => `<option value="${i}"${g.day === i ? ' selected' : ''}>${i === 0 ? 'Hoy, ' : i === 1 ? 'Mañana, ' : ''}${wd(dstr(i))}</option>`).join('')}</select></label>
    <label>Hora<select id="gu-t">${opts(s)}</select></label></div><div id="gu-sum" aria-live="polite">${sum()}</div>
    ${S.code ? '<p class="mut small">Los cupones no se usan en viajes programados.</p>' : ''}</div>`;
}
const opts = s => s.map(t => `<option value="${t}"${t === g.t ? ' selected' : ''}>${tl(t)}</option>`).join('');
function dock() {
  const lock = M.cLock(), q = g.q, v = VEH[S.veh].toLowerCase(), go = S.origin && S.dest;
  if (g.ask && q && !lock) return `<div class="cwarn ask" role="alertdialog" aria-label="Confirmar viaje programado"><b>¿Programamos tu ${v} por ${fx(q.price)}?</b>
    <span><b>${cap(say(at()))}.</b> ${madr(at())} Este precio no cambia. Te avisamos cuando un conductor lo tome. Puedes cancelarlo hasta 20 minutos antes.</span>
    <div class="row"><button type="button" class="btn3" data-pg="no">Volver</button><button type="button" class="btn" data-pg="ok" style="flex:1.4" ${g.busy ? 'disabled' : ''}>${g.busy ? 'Guardando…' : 'Sí, programar'}</button></div></div>`;
  const l = lock ? 'Cuenta en pausa' : !S.origin ? 'Marca dónde te recogen' : !S.dest ? 'Escribe a dónde vas' : g.err ? 'Elige otra hora' : !q ? 'Calculando precio…' : 'Programar ' + v;
  return `${go && q ? `<div class="pd-p"><b>${fx(q.price)}</b><small>${+q.bs_rate ? bsf(q.price, q.bs_rate) : 'Total'}</small></div>` : ''}<button type="button" class="btn${go ? '' : ' acc'}" data-pg="ask" ${lock || (go && !q) ? 'disabled' : ''}>${l}</button>`;
}
// Aviso claro cuando no hay nadie conectado, antes de pedir
function none() {
  const a = S.act; if (!a || a[S.veh] || g.on || M.pickOn()) return '';
  const o = S.veh === 'moto' ? 'carro' : 'moto', solo = o === 'carro' || (S.adults === 1 && !S.kids), w = S.veh === 'moto' ? 'motos conectadas' : 'carros conectados', trip = S.svc === 'viaje';
  return `<div class="rsc gu-no" role="status"><h3>😴 Ahora no hay ${w}</h3><p>Puedes pedir y les avisamos, pero quizá nadie responda.${trip ? ' Si es para más tarde, prográmalo.' : ''}</p>
    ${a[o] && solo ? `<button type="button" class="rsc-o top" data-a="veh" data-v="${o}"><span aria-hidden="true">${o === 'moto' ? '🏍️' : '🚗'}</span><span><b>Ir en ${o}</b><small>${a[o]} ${o === 'moto' ? (a[o] === 1 ? 'conectada' : 'conectadas') : (a[o] === 1 ? 'conectado' : 'conectados')} ahora</small></span><em aria-hidden="true">›</em></button>` : ''}
    ${trip ? '<button type="button" class="rsc-o" data-pg="later"><span aria-hidden="true">🕐</span><span><b>Programar mi viaje</b><small>Un conductor lo toma antes de la hora</small></span><em aria-hidden="true">›</em></button>' : ''}</div>`;
}
const warn = () => S.act && !S.act[S.veh] && !M.pickOn() ? `<span><b>😴 Ahora no hay ${S.veh === 'moto' ? 'motos conectadas' : 'carros conectados'}.</b> Puede que nadie responda.</span>` : '';
function cards() {
  return g.me.map(x => `<section class="rsc gu-c${x.status === 'tomado' ? ' bell' : ''}" aria-label="Viaje programado"><h3>${x.vehicle === 'moto' ? '🏍️' : '🚗'} ${cap(say(x.at))}</h3><p>${x.to ? `A <b>${esc(x.to)}</b> · ` : ''}${fx(x.price)}</p>
    <p class="${x.driver ? 'ok' : 'mut'}">${x.driver ? `✅ Te busca <b>${esc(x.driver.name)}</b>${x.driver.desc ? ' · ' + esc(x.driver.desc) : ''}` : '🔎 Buscando conductor. Te avisamos cuando uno lo tome.'}</p>
    ${g.del === x.id ? `<div class="row"><button type="button" class="btn3" data-pg="delno">No, dejarlo</button><button type="button" class="btn3 danger" data-pg="delok" data-v="${x.id}">Sí, cancelarlo</button></div>` : `<button type="button" class="linkbtn rsc-re" data-pg="del" data-v="${x.id}">Cancelar este viaje</button>`}</section>`).join('');
}
async function load() {
  const { data, error } = await sb.rpc('sched_me'); if (error) return;
  const ch = JSON.stringify(data) !== JSON.stringify(g.me); g.me = data || [];
  if (ch && (S.view === 'h' || (S.view === 'p' && !S.trip)) && !panel.querySelector('input:focus,textarea:focus,select:focus')) renderPanel();
}
async function save() {
  if (g.busy || !g.q) return; if (!noteOk()) { g.ask = false; renderPanel(); noteOk(); return; }
  if (!S.pushOn) await enablePush('quiet');
  g.busy = true; paint();
  const car = S.veh === 'carro', { error } = await sb.rpc('sched_create', { p_vehicle: S.veh, p_origin_lat: S.origin[0], p_origin_lng: S.origin[1], p_origin_label: (S.oref || '').trim() || null, p_dest_lat: S.dest[0], p_dest_lng: S.dest[1], p_dest_label: (S.dref || '').trim() || null,
    p_payment: S.pay, p_at: at().toISOString(), p_price: g.q.price, p_adults: car ? S.adults : 1, p_kids: car ? S.kids : 0, p_notes: (S.notes || '').trim() || null, p_origin_note: (S.onote || '').trim() || null, p_dest_note: (S.dnote || '').trim() || null });
  g.busy = false; g.ask = false;
  if (error) { toastErr(error); g.k = ''; quote(); paint(); return; }
  M.remember(); g.on = false; g.k = ''; g.q = null; S.dest = null; S.dref = ''; S.quote = null; S.notes = ''; S.pick = 'dest';
  toast(S.pushOn ? '¡Listo! Te avisamos cuando un conductor tome tu viaje.' : '¡Listo! Activa los avisos para enterarte cuando un conductor lo tome.', 'ok');
  await load(); M.render(); window.scrollTo(0, 0);
}
/* ---------- Conductor ---------- */
async function drvLoad() { const { data, error } = await sb.rpc('guard_me'); if (!error) g.drv = data || null; }
const pax = t => t.adults + t.kids > 1 ? ` · 👥 ${t.adults + t.kids} personas` : '';
function drvTrips() {
  const L = g.drv ? g.drv.trips : []; if (!L.length) return '';
  return `<section class="card gu-d"><h3>🕐 Viajes programados</h3>${L.slice().sort((a, b) => b.mine - a.mine).map(t => `<div class="gu-t${t.mine ? ' mine' : ''}">${t.mine ? '<p class="rq-tag">✅ Este viaje es tuyo</p>' : ''}<div class="row between"><b>${cap(say(t.at))}</b><b class="ok">Ganas ${fx(t.gain)}</b></div>${madr(t.at) ? `<p class="gu-m">🌙 ${madr(t.at)}</p>` : ''}
    <p class="small">${esc(t.from || 'Punto en el mapa')} → <b>${esc(t.to || 'Punto en el mapa')}</b> · ${kmf(t.km)}</p><p class="mut small">${esc(t.name || 'Pasajero')} · Cobras ${fx(t.total)} en ${PAY[t.pay]}${pax(t)}${t.notes ? ' · Nota: ' + esc(t.notes) : ''}</p>
    ${t.mine ? (g.drop === t.id ? `<p class="small"><b>¿Seguro?</b> Le avisamos al pasajero y a otros conductores.</p><div class="row"><button type="button" class="btn3" data-pg="x">Volver</button><button type="button" class="btn3 danger" data-pg="dropok" data-v="${t.id}">Sí, soltarlo</button></div>` : `<p class="small">20 minutos antes te llega como un viaje normal. <b>Conéctate y acéptalo.</b></p><button type="button" class="btn3" data-pg="drop" data-v="${t.id}">No puedo ir</button>`)
      : g.take === t.id ? `<p class="small"><b>El pasajero va a contar contigo.</b> Tómalo solo si vas a estar conectado a esa hora.</p><div class="row"><button type="button" class="btn3" data-pg="x">Volver</button><button type="button" class="btn" data-pg="takeok" data-v="${t.id}">Sí, ahí estaré</button></div>` : `<button type="button" class="btn" data-pg="take" data-v="${t.id}">Tomar este viaje</button>`}</div>`).join('')}</section>`;
}
function drvGuard() {
  const N = g.drv && g.drv.nights; if (!N) return '';
  return `<section class="card gu-g"><div><h3>🌙 ¿Trabajas de noche?</h3><p class="mut small">Anótate y te avisamos primero de los viajes programados de esa noche, aunque no estés conectado.</p></div>
    ${N.map((x, i) => `<button type="button" class="gu-n" data-pg="night" data-v="${x.d}" role="switch" aria-checked="${x.on}"><span><b>${i ? cap(wd(x.d)) + ' en la noche' : 'Esta noche'}</b><small>${i ? '' : cap(wd(x.d)) + ' · '}${x.n ? `${x.n} ${x.n === 1 ? 'anotado' : 'anotados'}` : 'Nadie anotado todavía'}</small></span><span class="switch" aria-hidden="true"${x.on ? ' data-on' : ''}></span></button>`).join('')}</section>`;
}
/* ---------- Admin ---------- */
async function admLoad() { const { data, error } = await sb.rpc('admin_guard'); if (!error) g.adm = data; }
const tel = (n, p) => p ? `<a href="tel:${esc(p)}">${esc(n || 'Sin nombre')} 📞</a>` : esc(n || 'Sin nombre');
function admHTML() {
  const A = g.adm; if (!A) return ''; const T = A.trips;
  return `<div class="card"><h3>🌙 Guardias</h3>${A.nights.map((x, i) => `<details class="gu-a"${i ? '' : ' open'}><summary><b>${i ? cap(wd(x.d)) : 'Esta noche'}</b><span>${x.L.filter(d => d.v === 'moto').length} moto · ${x.L.filter(d => d.v === 'carro').length} carro</span></summary>${x.L.length ? x.L.map(d => `<p class="small">${d.v === 'moto' ? '🏍️' : '🚗'} ${tel(d.name, d.phone)}${i ? '' : d.on ? ' · <span class="ok">conectado</span>' : ' · <span class="mut">desconectado</span>'}</p>`).join('') : '<p class="mut small">Nadie se ha anotado.</p>'}</details>`).join('')}</div>
    <div class="card"><h3>🕐 Viajes programados</h3>${T.length ? T.map(t => `<div class="it"><div class="row between"><b>${cap(say(t.at))}</b><span class="badge${t.drv ? '' : ' w'}" style="flex:none">${t.drv ? 'con conductor' : 'sin conductor'}</span></div><p class="small">${VEH[t.v]} · ${fx(t.price)} · ${esc(t.from || 'Origen')} → ${esc(t.to || 'Destino')}</p><p class="small">🙋 ${tel(t.pax, t.phone)}${t.drv ? ` · 🛵 ${tel(t.drv, t.dphone)}` : ''}</p></div>`).join('') : '<p class="mut">No hay viajes programados.</p>'}</div>`;
}
/* ---------- Eventos ---------- */
async function drvDo(b, p, msg) { b.disabled = true; const { error } = await p; g.take = g.drop = 0; if (error) toastErr(error); else if (msg) toast(msg, 'ok'); await drvLoad(); if (S.view === 'd') M.render(); }
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-pg]'); if (!b) return; const a = b.dataset.pg, v = b.dataset.v;
  if (a === 'now') { g.on = g.ask = false; renderPanel(); }
  else if (a === 'later') { g.on = true; g.ask = false; S.confirm = null; g.k = ''; if (S.svc === 'viaje') S.vj = 'w'; renderPanel(); const f = panel.querySelector('.gu-f'); if (f && b.closest('.rsc')) f.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  else if (a === 'home') { S.svc = 'viaje'; S.vj = ''; g.on = true; g.k = ''; M.goView('p'); }
  else if (a === 'ask') { if (!S.origin || !S.dest) { const i = $(!S.origin ? '#q-o' : '#q-d'); if (i) i.focus(); } else if (noteOk()) { g.ask = true; paint(); } }
  else if (a === 'no') { g.ask = false; paint(); }
  else if (a === 'ok') save();
  else if (a === 'del') { g.del = +v; renderPanel(); }
  else if (a === 'delno') { g.del = 0; renderPanel(); }
  else if (a === 'delok') { b.disabled = true; const { error } = await sb.rpc('sched_cancel', { p_id: +v }); g.del = 0; if (error) toastErr(error); else toast('Viaje cancelado.', 'ok'); await load(); renderPanel(); }
  else if (a === 'take') { g.take = +v; M.render(); } else if (a === 'drop') { g.drop = +v; M.render(); } else if (a === 'x') { g.take = g.drop = 0; M.render(); }
  else if (a === 'takeok') { if (!S.pushOn) enablePush('quiet'); drvDo(b, sb.rpc('sched_take', { p_id: +v }), '¡Es tuyo! Te recordamos una hora antes.'); }
  else if (a === 'dropok') drvDo(b, sb.rpc('sched_drop', { p_id: +v }), 'Listo, ya no está a tu nombre.');
  else if (a === 'night') { const x = g.drv.nights.find(n => n.d === v); if (!x.on && !S.pushOn) enablePush('quiet'); drvDo(b, sb.rpc('guard_set', { p_day: v, p_on: !x.on }), x.on ? 'Te quitamos de esa noche.' : '¡Anotado! Gracias por trabajar esa noche.'); }
});
panel.addEventListener('change', e => {
  if (e.target.id === 'gu-d') { g.day = +e.target.value; const s = fix(), t = $('#gu-t'); if (t) t.innerHTML = opts(s); } else if (e.target.id === 'gu-t') g.t = e.target.value; else return;
  g.ask = false; quote(); paint();
});
return { drvN: () => g.drv ? g.drv.trips.length : 0, on, fac, form, dock, none, warn, cards, load, drvLoad, drvTrips, drvGuard, admLoad, admHTML, ask: () => g.ask, lbl: () => { fix(); return ['Hoy', 'Mañana', cap(DIA[new Date(dstr(g.day) + 'T12:00:00Z').getUTCDay()])][g.day] + ' ' + tl(g.t).replace(' · madrugada', ''); } };
};
