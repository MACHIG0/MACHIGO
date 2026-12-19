// MachiGo · Reto MachiGo: tarjeta de avance, ranking, reglas y su admin.
// Lo que decide si un viaje cuenta vive en Supabase (reto_me, admin_reto, admin_reto_trips, admin_reto_review, admin_reto_dq).
// app.js llama a window.MGR(api) y usa lo que devuelve.
window.MGR = function (M) {
'use strict';
const { S, sb, $, panel, esc, toast, toastErr } = M;
const r = { me: null, at: 0, loading: null, open: {}, a: { kind: 'conductor', s: null, list: [], sel: null, trips: [], busy: false } };
const ADMIN_TABS = [['reto', '🏆 Reto']];
const KINDS = ['pasajero', 'conductor'];
const IC = { valido: '✅', revision: '⏳', no: '❌' };
const dShort = iso => new Date(iso).toLocaleDateString('es-VE', { day: 'numeric', month: 'short' });
const dLong = iso => new Date(iso).toLocaleString('es-VE', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

/* ---------- Datos ---------- */
function load(force) {
  if (!S.session) return Promise.resolve(null);
  if (!force && r.me && Date.now() - r.at < 60000) return Promise.resolve(r.me);
  if (r.loading) return r.loading;
  r.loading = sb.rpc('reto_me').then(({ data, error }) => {
    r.loading = null;
    if (error) { console.warn('reto', error.message); return r.me; }
    r.me = data; r.at = Date.now(); paint(); return data;
  });
  return r.loading;
}
function paint() { for (const k of KINDS) { const e = $('#reto-' + k); if (e) e.outerHTML = card(k); } }
function info(kind) {
  const m = r.me; if (!m || !m.on || !m[kind]) return null;
  const drv = kind === 'conductor', now = Date.now();
  const end = drv ? m.driver_end : m.pass_end, start = new Date(m.start).getTime(), endT = new Date(end).getTime();
  return { m, p: m[kind], drv, goal: drv ? m.driver_goal : m.pass_goal, prize: drv ? m.driver_prize : m.pass_prize, end,
    pre: now < start, fin: now >= endT, days: Math.ceil((endT - now) / 864e5) };
}
const live = kind => { const i = info(kind); return !!i && !i.pre && !i.fin && !i.m.dq; };

/* ---------- Tarjeta ---------- */
function card(kind) {
  const i = info(kind); if (!i) return `<div id="reto-${kind}"></div>`;
  const { m, p, drv, goal, prize, pre, fin, days } = i;
  const pct = Math.min(100, Math.round(p.n / goal * 100));
  const when = pre ? 'Empieza el ' + dShort(m.start) : fin ? 'Terminó' : days <= 1 ? 'Último día' : `Quedan ${days} días`;
  const unit = drv ? 'viajes' : 'viajes o envíos';
  const open = !!r.open[kind];
  return `<section id="reto-${kind}" class="reto${fin ? ' fin' : ''}" aria-label="Reto MachiGo">
    <button type="button" class="reto-top" data-a="rt-open" data-v="${kind}" aria-expanded="${open}">
      <span class="reto-ico" aria-hidden="true">🏆</span>
      <span class="reto-t"><span class="reto-tt"><b>Reto MachiGo</b><span class="reto-d">${when}</span></span><small>El ${drv ? 'conductor' : 'pasajero'} con más ${unit} se lleva <em>${esc(prize)}</em></small></span></button>
    ${m.dq ? '<p class="small reto-dq">Tu cuenta no participa en este reto. Si crees que es un error, escríbele a MachiGo.</p>' : `
    <div class="reto-bar" role="progressbar" aria-label="Tu avance" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(p.n, goal)}"><i style="width:${pct}%"></i></div>
    <div class="reto-f"><span><b>${p.n}</b> de ${goal} ${unit}${p.rev ? ` · ${p.rev} en revisión` : ''}</span><span>${p.pos ? `Vas <b>${p.pos}.º</b> de ${p.players}` : pre ? '¡Prepárate!' : 'Aún sin viajes válidos'}</span></div>`}
    ${!fin && !m.dq && M.pushAsk ? M.pushAsk('Activa los avisos y cada día te contamos cómo vas en el ranking.') : ''}
    ${fin ? '<p class="small">El reto terminó. MachiGo está revisando los viajes y pronto anuncia al ganador.</p>' : ''}
    ${open ? detail(i, kind) : `<button type="button" class="reto-more" data-a="rt-open" data-v="${kind}">Ver ranking y reglas ›</button>`}
  </section>`;
}
function detail(i, kind) {
  const { p, goal, end } = i;
  const top = p.top.length
    ? `<ol class="reto-rank">${p.top.map((x, n) => `<li class="${x.me ? 'me' : ''}"><span>${n + 1}</span><b>${esc(x.name)}${x.me ? ' (tú)' : ''}</b><em>${x.n}${x.goal ? ' ✅' : ''}</em></li>`).join('')}</ol>`
    : '<p class="mut small">Todavía nadie tiene viajes válidos. ¡Sé el primero!</p>';
  const trips = p.trips.length
    ? `<ul class="reto-trips">${p.trips.map(t => `<li><span aria-hidden="true">${IC[t.estado] || ''}</span><div><b>${esc(t.dest || 'Viaje #' + t.id)}</b><small>${dShort(t.at)} · ${esc(t.motivo)}</small></div></li>`).join('')}</ul>`
    : '<p class="mut small">Aquí vas a ver cada viaje y si cuenta para el reto.</p>';
  return `<div class="reto-x"><h4>Ranking</h4>${top}
    <p class="mut small">✅ ya llegó a la meta de ${goal}. Gana quien tenga más al cierre: ${esc(dLong(end))}.</p>
    <h4>Tus viajes en el reto</h4>${trips}
    <details class="reto-bases"><summary>Reglas del reto</summary>${bases(i)}</details>
    <button type="button" class="reto-more" data-a="rt-open" data-v="${kind}">Cerrar</button></div>`;
}
function bases(i) {
  const { m, drv, goal, prize, end } = i;
  const who = drv ? 'el conductor' : 'el pasajero', unit = drv ? 'viajes' : 'viajes o envíos';
  return `<ol>
    <li>Participan ${drv ? 'los conductores aprobados' : 'los pasajeros'} de MachiGo desde el ${esc(dLong(m.start))} hasta el ${esc(dLong(end))}.</li>
    <li>Gana ${who} con más ${unit} válidos al cierre, siempre que llegue a ${goal}. Si hay empate, gana quien llegó primero. Premio: <b>${esc(prize)}</b>. Hay un solo ganador.</li>
    <li>Un viaje es válido si se completó en la app, es de 1 km o más, no usó ningún cupón (tampoco de la ruleta) y el GPS del conductor confirma que pasó por donde recogió y llegó al destino.</li>
    <li>${drv ? 'Marca "Iniciar viaje" donde recoges y "Finalizar viaje" al llegar al destino, con el GPS prendido.' : 'Tu conductor debe marcar "Finalizar viaje" al llegar al destino.'} Si el GPS no lo confirma, el viaje queda en revisión y MachiGo decide.</li>
    <li>Con una misma persona cuentan hasta 4 viajes al día (por ejemplo, ida y vuelta dos veces), así que las carreras fijas sí suman. ${drv ? '' : 'En total te cuentan hasta 6 viajes por día. '}Puedes hacer todos los viajes que quieras en la app: este límite es solo para el conteo del reto.</li>
    <li>No cuentan los viajes entre cuentas de la misma persona (mismo teléfono o cédula). Las trampas y las cuentas falsas descalifican.</li>
    <li>Antes de entregar el premio, MachiGo revisa los viajes, puede llamar a ${drv ? 'pasajeros' : 'conductores'} y pide la cédula, que debe coincidir con la registrada en la app.</li>
    <li>Mientras dura el reto solo funcionan los cupones de la ruleta, y los canjes de MachiPuntos están en pausa (los puntos se siguen sumando).</li>
    <li>El premio se entrega en Machiques. MachiGo puede corregir el conteo si encuentra errores.</li></ol>`;
}
// Aviso en el viaje del conductor para que marque bien los pasos.
function tip(t) {
  if (!live('conductor') || !t) return '';
  const env = t.service === 'envio';
  if (t.status === 'llego') return `<p class="small reto-tip">🏆 Para el reto: marca "${env ? 'Ya tengo el pedido' : 'Iniciar viaje'}" aquí, donde recoges.</p>`;
  if (t.status === 'en_viaje') return `<p class="small reto-tip">🏆 Para que cuente en el reto: marca "${env ? 'Pedido entregado' : 'Finalizar viaje'}" cuando llegues al destino, no antes.</p>`;
  return '';
}

/* ---------- Admin ---------- */
const SET_COLS = 'reto_on, reto_start, reto_driver_days, reto_pass_days, reto_driver_goal, reto_pass_goal, reto_driver_prize, reto_pass_prize';
async function loadAdmin() {
  const [s, l] = await Promise.all([
    sb.from('app_settings').select(SET_COLS).eq('id', 1).maybeSingle(),
    sb.rpc('admin_reto', { p_kind: r.a.kind })
  ]);
  if (s.error) toastErr(s.error); else r.a.s = s.data;
  if (l.error) toastErr(l.error); r.a.list = l.data || [];
  if (r.a.sel) await loadTrips();
}
async function loadTrips() {
  const { data, error } = await sb.rpc('admin_reto_trips', { p_kind: r.a.kind, p_uid: r.a.sel });
  if (error) toastErr(error); r.a.trips = data || [];
}
const localDT = iso => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const addDays = (iso, n) => new Date(new Date(iso).getTime() + n * 864e5).toISOString();
function adminHTML() {
  const s = r.a.s; if (!s) return '<p class="mut">Cargando…</p>';
  const k = r.a.kind, drv = k === 'conductor';
  const running = s.reto_on && s.reto_start && Date.now() >= new Date(s.reto_start) && Date.now() < new Date(addDays(s.reto_start, Math.max(s.reto_driver_days, s.reto_pass_days)));
  let h = `<h2>🏆 Reto MachiGo</h2>
    <p class="${running ? 'ok' : 'mut'} small">${running ? '● En curso: los cupones que no son de la ruleta y los canjes de MachiPuntos están en pausa.' : s.reto_on && s.reto_start ? 'Prendido, empieza el ' + esc(dLong(s.reto_start)) + '.' : 'Apagado: nadie lo ve en la app.'}</p>
    <form id="freto" class="card list" novalidate>
      <label class="reto-on"><input type="checkbox" name="reto_on" ${s.reto_on ? 'checked' : ''}><span>Reto prendido (se ve en la app)</span></label>
      <label>Inicio<input type="datetime-local" name="reto_start" value="${localDT(s.reto_start)}" required></label>
      <div class="grid2"><label>Días conductores<input type="number" name="reto_driver_days" min="1" max="120" value="${s.reto_driver_days}"></label>
      <label>Meta conductores<input type="number" name="reto_driver_goal" min="1" max="1000" value="${s.reto_driver_goal}"></label>
      <label>Días pasajeros<input type="number" name="reto_pass_days" min="1" max="120" value="${s.reto_pass_days}"></label>
      <label>Meta pasajeros<input type="number" name="reto_pass_goal" min="1" max="1000" value="${s.reto_pass_goal}"></label></div>
      <label>Premio conductor<input name="reto_driver_prize" maxlength="60" required value="${esc(s.reto_driver_prize)}"></label>
      <label>Premio pasajero<input name="reto_pass_prize" maxlength="60" required value="${esc(s.reto_pass_prize)}"></label>
      ${s.reto_start ? `<p class="mut small">Cierre conductores: ${esc(dLong(addDays(s.reto_start, s.reto_driver_days)))} · Cierre pasajeros: ${esc(dLong(addDays(s.reto_start, s.reto_pass_days)))}</p>` : ''}
      <p class="note small">Mientras el reto está en curso solo funcionan los cupones de la ruleta y se pausan los canjes de MachiPuntos. Los viajes con cupón no suman.</p>
      <button class="btn">Guardar</button></form>
    <div class="chips" role="group" aria-label="Lista">${[['conductor', '🏍️ Conductores'], ['pasajero', '🙋 Pasajeros']].map(([v, n]) => `<button type="button" class="chip" data-a="rt-akind" data-v="${v}" aria-pressed="${k === v}">${n}</button>`).join('')}</div>`;
  if (!r.a.list.length) return h + '<p class="mut">Todavía no hay participantes con viajes.</p>';
  h += `<div class="list">${r.a.list.map((x, n) => {
    const al = [];
    if (x.n >= 5 && x.top_other / x.n > 0.4) al.push(`${Math.round(x.top_other / x.n * 100)}% de sus viajes es con la misma persona`);
    if (x.others >= 3 && x.nuevos / x.others > 0.5) al.push(`${x.nuevos} de ${x.others} ${drv ? 'pasajeros' : 'conductores'} son cuentas nuevas`);
    if (s.reto_start && new Date(x.created_at) >= new Date(s.reto_start)) al.push('Su cuenta se creó durante el reto');
    return `<div class="it${x.dq ? ' off' : ''}"><div class="row between"><b>${x.dq ? '🚫' : n + 1 + '.'} ${esc(x.name || 'Sin nombre')}</b><span class="badge" style="flex:none">${x.n} ✅</span></div>
      <p class="small mut">${esc(x.phone || 'sin teléfono')} · ⏳ ${x.rev} en revisión · ❌ ${x.no} no cuentan · ${x.others} ${drv ? 'pasajeros' : 'conductores'} distintos</p>
      ${al.map(t => `<p class="small warn">⚠️ ${esc(t)}</p>`).join('')}${x.dq ? `<p class="small bad">Descalificado${x.dq_reason ? ': ' + esc(x.dq_reason) : ''}</p>` : ''}
      <div class="row wrap2"><button type="button" class="btn3" data-a="rt-asel" data-v="${x.uid}" aria-expanded="${r.a.sel === x.uid}">${r.a.sel === x.uid ? 'Ocultar viajes' : 'Ver viajes'}</button>
      <button type="button" class="btn3${x.dq ? '' : ' danger'}" data-a="rt-adq" data-v="${x.uid}" data-on="${x.dq ? 0 : 1}">${x.dq ? 'Quitar descalificación' : 'Descalificar'}</button></div>
      ${r.a.sel === x.uid ? tripsHTML(s) : ''}</div>`;
  }).join('')}</div>`;
  return h;
}
function tripsHTML(s) {
  if (!r.a.trips.length) return '<p class="mut small">Sin viajes.</p>';
  return `<ul class="reto-trips adm">${r.a.trips.map(t => `<li><span aria-hidden="true">${IC[t.estado] || ''}</span><div>
    <b>#${t.id} · ${esc(dShort(t.at))} · ${Number(t.km || 0).toFixed(1)} km${t.dest ? ' · ' + esc(t.dest) : ''}</b>
    <small>${esc(t.motivo)}</small>
    <small>${esc(t.other || 'Sin nombre')}${t.other_phone ? ' · ' + esc(t.other_phone) : ''}${s.reto_start && t.other_new && new Date(t.other_new) >= new Date(s.reto_start) ? ' · cuenta nueva' : ''}</small>
    <span class="row wrap2"><button type="button" class="btn3 sm" data-a="rt-arev" data-v="${t.id}" data-d="ok" aria-pressed="${t.review === 'ok'}">Cuenta</button>
    <button type="button" class="btn3 sm" data-a="rt-arev" data-v="${t.id}" data-d="no" aria-pressed="${t.review === 'no'}">No cuenta</button>
    ${t.review ? `<button type="button" class="btn3 sm" data-a="rt-arev" data-v="${t.id}" data-d="">Automático</button>` : ''}</span></div></li>`).join('')}</ul>`;
}

/* ---------- Eventos ---------- */
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || !/^rt-/.test(b.dataset.a)) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'rt-open') {
    r.open[v] = !r.open[v]; paint();
    if (r.open[v]) { load(true); const el = $('#reto-' + v); if (el) el.scrollIntoView({ block: 'nearest' }); }
    return;
  }
  if (r.a.busy) return;
  r.a.busy = true;
  try {
    if (a === 'rt-akind') { r.a.kind = v; r.a.sel = null; r.a.trips = []; await loadAdmin(); }
    else if (a === 'rt-asel') { r.a.sel = r.a.sel === v ? null : v; r.a.trips = []; if (r.a.sel) await loadTrips(); }
    else if (a === 'rt-adq') {
      const on = b.dataset.on === '1';
      const why = on ? prompt('¿Por qué lo descalificas? (lo verá solo el equipo)') : '';
      if (on && why === null) return;
      const { error } = await sb.rpc('admin_reto_dq', { p_uid: v, p_on: on, p_reason: why || null });
      if (error) { toastErr(error); return; }
      toast(on ? 'Descalificado del reto.' : 'Vuelve a participar.'); await loadAdmin();
    } else if (a === 'rt-arev') {
      const d = b.dataset.d || null;
      const note = d === 'no' ? prompt('Motivo (opcional, lo verá la persona):') : '';
      if (d === 'no' && note === null) return;
      const { error } = await sb.rpc('admin_reto_review', { p_trip: +v, p_decision: d, p_note: note || null });
      if (error) { toastErr(error); return; }
      toast(d === 'ok' ? 'El viaje cuenta.' : d === 'no' ? 'El viaje no cuenta.' : 'Vuelve a lo automático.'); await loadAdmin();
    }
  } finally { r.a.busy = false; }
  M.render();
});
panel.addEventListener('submit', async e => {
  if (e.target.id !== 'freto') return;
  e.preventDefault();
  const f = new FormData(e.target), n = k => Math.round(Number(f.get(k)));
  const st = f.get('reto_start');
  if (!st) { toast('Pon la fecha de inicio.'); return; }
  const row = { reto_on: f.get('reto_on') === 'on', reto_start: new Date(st).toISOString(),
    reto_driver_days: n('reto_driver_days'), reto_pass_days: n('reto_pass_days'), reto_driver_goal: n('reto_driver_goal'), reto_pass_goal: n('reto_pass_goal'),
    reto_driver_prize: String(f.get('reto_driver_prize') || '').trim(), reto_pass_prize: String(f.get('reto_pass_prize') || '').trim() };
  if ([row.reto_driver_days, row.reto_pass_days].some(x => !(x >= 1 && x <= 120)) || [row.reto_driver_goal, row.reto_pass_goal].some(x => !(x >= 1 && x <= 1000))) { toast('Revisa los días (1 a 120) y las metas.'); return; }
  if (!row.reto_driver_prize || !row.reto_pass_prize) { toast('Escribe los dos premios.'); return; }
  const { error } = await sb.from('app_settings').update(row).eq('id', 1);
  if (error) { toastErr(error); return; }
  toast(row.reto_on ? 'Reto guardado y prendido.' : 'Reto guardado (apagado).');
  r.me = null; await loadAdmin(); M.render();
});

return { load, card, tip, live, ADMIN_TABS, loadAdmin, adminHTML };
};
