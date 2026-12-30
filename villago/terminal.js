// Terminal: pasajes en busetas y carros por puesto.
// El pasajero aparta su puesto 15 min, paga a la app por Pago Móvil con captura y el admin confirma.
// Todo lo que decide (precios, comisión, puestos ocupados) vive en Supabase (term_*).
// app.js llama a window.MGT(api) y usa lo que devuelve.
window.MGT = function (M) {
'use strict';
const { S, sb, $, panel, esc, fx, bsf, toast, toastErr, toJpeg, uid, goView, pmBox, phoneFmt, brand } = M;
const t = { d: null, at: 0, tab: 'buy', dest: '', sel: null, seat: null, bk: null, proof: null, proofUrl: null, busy: false,
  op: null, opAt: 0, reg: false, pub: false, fill: false, opSel: null, a: null, aOpen: {} };
const ADMIN_TABS = [['term', '🚌 Terminal']];
const KIND = { buseta: ['🚌', 'Buseta'], carro: ['🚗', 'Carro por puesto'] };
const ST = { apartado: ['⏳', 'Apartado: falta pagar'], reportado: ['🕐', 'Pago en revisión'], pagado: ['🎫', 'Boleto listo'], abordo: ['✅', 'Abordaste'],
  cancelado: ['❌', 'Cancelado'], expirado: ['⌛', 'Se venció'], reembolso: ['↩️', 'Devolución en camino'], reembolsado: ['↩️', 'Te devolvimos el pasaje'] };
const when = d => d.fill ? '🕐 Sale cuando se llene' : new Date(d.depart_at).toLocaleString('es-VE', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const rate = () => (t.d && t.d.rate) || (S.settings && S.settings.bs_rate) || 0;
const free = d => d.seats - (d.taken || []).length;
const R = () => M.render();

/* ---------- Datos ---------- */
async function load(force) {
  if (!S.session) return null;
  if (!force && t.d && Date.now() - t.at < 20000) return t.d;
  const { data, error } = await sb.rpc('term_list');
  if (error) { toastErr(error); return t.d; }
  t.d = data; t.at = Date.now();
  if (t.sel) t.sel = (data.deps || []).find(x => x.id === t.sel.id) || t.sel;
  if (t.bk) { const b = (data.mine || []).find(x => x.id === t.bk.id); if (b) t.bk = { ...t.bk, ...b }; }
  return data;
}
async function loadOp() {
  const { data, error } = await sb.rpc('term_op_view');
  if (error) { toastErr(error); return; }
  t.op = data; t.opAt = Date.now();
}
async function enter() { if (soon()) { R(); return; } await load(true); if (t.tab === 'op') await loadOp(); R(); }
const route = q => { if (q === 't') { t.tab = 'buy'; return true; } if (q === 'tb') { t.tab = 'mine'; return true; } if (q === 'top') { t.tab = 'op'; return true; } return false; };

/* ---------- Asientos ---------- */
function seatMap(seats, taken, sel, mode) {
  const busy = new Set(taken || []);
  const btn = n => {
    const st = typeof mode === 'function' ? mode(n) : null;
    const on = busy.has(n), me = sel === n;
    return `<button type="button" class="tseat${on ? ' on' : ''}${me ? ' me' : ''}${st ? ' ' + st : ''}" data-a="${mode === 'buy' ? 'tseat' : 'topseat'}" data-v="${n}" ${mode === 'buy' && on ? 'disabled' : ''} aria-pressed="${me}" aria-label="Puesto ${n}${on ? ' ocupado' : ''}">${n}</button>`;
  };
  let rows = '';
  if (seats <= 6) { // carro: 1 adelante con el chofer, el resto atrás
    rows = `<div class="trow"><span class="tdrv" aria-hidden="true">🧑‍✈️</span>${btn(1)}</div><div class="trow">${Array.from({ length: seats - 1 }, (_, i) => btn(i + 2)).join('')}</div>`;
  } else {
    rows = `<div class="trow"><span class="tdrv" aria-hidden="true">🧑‍✈️</span><span></span><span></span>${btn(1)}</div>`;
    let n = 2;
    while (n <= seats) {
      const left = seats - n + 1, cells = left === 5 ? 5 : Math.min(4, left), r = [];
      for (let i = 0; i < cells; i++) r.push(btn(n++));
      if (cells === 4) r.splice(2, 0, '<span class="taisle"></span>');
      rows += `<div class="trow${cells === 5 ? ' t5' : ''}">${r.join('')}</div>`;
    }
  }
  return `<div class="tbus${seats <= 6 ? ' car' : ''}" role="group" aria-label="Puestos">${rows}</div>`;
}

/* ---------- Pantallas del pasajero ---------- */
function depCard(d) {
  const f = free(d), k = KIND[d.kind];
  return `<button type="button" class="tdep" data-a="tdep" data-v="${d.id}"><span class="tdep-i" aria-hidden="true">${k[0]}</span>
    <span class="tdep-m"><b>${esc(d.origin)} → ${esc(d.dest)}</b><small>${when(d)}</small><small class="mut">${esc(d.line)} · ${esc(d.vehicle)}</small></span>
    <span class="tdep-p"><b>${fx(d.price)}</b><small class="${f ? 'ok' : 'bad'}">${f ? f + (f === 1 ? ' puesto' : ' puestos') : 'Lleno'}</small></span></button>`;
}
function buyHTML() {
  const deps = (t.d && t.d.deps) || [];
  if (t.sel) return depHTML(t.sel);
  const dests = [...new Set(deps.map(d => d.dest))].sort();
  const list = deps.filter(d => !t.dest || d.dest === t.dest);
  return `${dests.length > 1 ? `<div class="chips">${['', ...dests].map(x => `<button type="button" class="chip" data-a="tdest" data-v="${esc(x)}" aria-pressed="${t.dest === x}">${x ? esc(x) : 'Todos'}</button>`).join('')}</div>` : ''}
    ${list.length ? `<div class="list">${list.map(depCard).join('')}</div>`
      : `<div class="card soft"><p style="font-weight:700">🚌 Pronto verás aquí las salidas</p><p class="mut small">Estamos sumando busetas y carros por puesto. Cuando publiquen sus salidas podrás apartar tu puesto desde aquí, sin madrugar en el terminal.</p></div>`}
    <div class="card"><p style="font-weight:700">¿Tienes buseta o carro por puesto?</p><p class="mut small">Publica tus salidas y vende tus puestos por ${brand}. Te pagamos por Pago Móvil.</p><button type="button" class="btn2" data-a="ttab" data-v="op">Registrar mi vehículo</button></div>`;
}
function depHTML(d) {
  const p = S.profile || {};
  return `<button type="button" class="bkbtn" data-a="tback">Volver a las salidas</button>
    <div class="card"><div class="row between"><h3>${KIND[d.kind][0]} ${esc(d.origin)} → ${esc(d.dest)}</h3><b class="gbig">${fx(d.price)}</b></div>
      <p>${when(d)}${d.meet ? ` · 📍 ${esc(d.meet)}` : ''}</p><p class="mut small">${esc(d.line)} · ${esc(d.vehicle)}${rate() ? ' · ' + bsf(d.price, rate()) : ''}</p></div>
    <h3 class="steph"><span class="stepn">1</span>Elige tu puesto</h3>
    ${seatMap(d.seats, d.taken, t.seat, 'buy')}
    <p class="small mut tleg"><i class="tseat sm"></i> Libre <i class="tseat sm on"></i> Ocupado <i class="tseat sm me"></i> Tu puesto</p>
    ${t.seat ? `<form class="card" id="tres"><h3 class="steph"><span class="stepn">2</span>¿Quién viaja en el puesto ${t.seat}?</h3>
      <label>Nombre y apellido<input name="name" required maxlength="80" value="${esc(p.full_name || '')}" autocomplete="name"></label>
      <label>Teléfono<input name="phone" type="tel" required maxlength="20" value="${esc(p.phone || '')}" placeholder="0414-1234567"></label>
      <p class="small mut">Te apartamos el puesto por <b>15 minutos</b> mientras pagas. Si no pagas, se libera solo.</p>
      <button class="btn" ${t.busy ? 'disabled' : ''}>Apartar el puesto ${t.seat} · ${fx(d.price)}</button></form>` : ''}`;
}
function payHTML(b) {
  const pm = t.d && t.d.pm, d = b.dep || t.sel || {};
  const left = Math.max(0, Math.round((new Date(b.hold_until) - Date.now()) / 60000));
  return `<div class="card"><h3>🎫 Puesto ${b.seat} apartado</h3><p>${esc(d.origin || '')} → ${esc(d.dest || '')} · ${d.depart_at || d.fill ? when(d) : ''}</p>
      <p class="cwarn" role="status"><b>⏳ Tienes ${left} min para pagar</b><span>Si no pagas a tiempo, el puesto se libera.</span></p></div>
    ${pm ? pmBox(`Paga ${fx(b.price)} por Pago Móvil a ${brand}`, pm, b.price, rate(), pm.name ? `<p class="mut small">Titular: ${esc(pm.name)}</p>` : '') : `<p class="bad">Falta configurar el Pago Móvil de ${brand}. Escríbenos.</p>`}
    <form class="card" id="tpay"><label>Referencia del pago (últimos dígitos)<input name="ref" required inputmode="numeric" maxlength="30"></label>
      <label><span>Captura del pago <b class="bad">*</b></span><input id="tfile" type="file" accept="image/*" required></label>
      ${t.proofUrl ? `<img src="${t.proofUrl}" alt="Captura elegida" class="gcproof">` : ''}
      <button class="btn" ${t.busy ? 'disabled' : ''}>Ya pagué, enviar</button>
      <button type="button" class="btn3" data-a="tcancel" data-v="${b.id}">Soltar el puesto</button></form>`;
}
function ticket(b) {
  const d = b.dep, s = ST[b.status] || ['', b.status], live = b.status === 'pagado' || b.status === 'abordo';
  return `<div class="card tkt${live ? ' live' : ''}"><div class="row between"><b>${KIND[d.kind][0]} ${esc(d.origin)} → ${esc(d.dest)}</b><span class="badge">${s[0]} ${s[1]}</span></div>
    <p>${when(d)} · Puesto <b>${b.seat}</b>${d.meet ? ` · 📍 ${esc(d.meet)}` : ''}</p>
    <p class="mut small">${esc(b.name || '')} · ${esc(d.line)} · ${esc(d.vehicle)}${live ? ' · Placa ' + esc(d.plate) : ''}</p>
    ${live ? `<div class="tcode"><div class="tqr" data-qr="${esc(b.code)}"></div><div><small>Tu boleto</small><b>${esc(b.code)}</b><small>Muéstrale este código al chofer al montarte.</small></div></div>` : ''}
    ${b.status === 'reembolso' || b.status === 'reembolsado' ? `<p class="small">Devolución: <b>${fx(b.refund)}</b></p>` : ''}
    ${d.status === 'cancelada' ? '<p class="bad small">El vehículo canceló esta salida.</p>' : ''}
    <div class="row wrap2">${b.status === 'apartado' ? `<button type="button" class="btn" data-a="tgopay" data-v="${b.id}">Pagar ahora</button>` : ''}
      ${b.status === 'pagado' && d.status === 'abierta' ? `<button type="button" class="btn2" data-a="tride">🛵 Pedir moto o carro para llegar</button>` : ''}
      ${['apartado', 'reportado', 'pagado'].includes(b.status) && d.status === 'abierta' ? `<button type="button" class="btn3" data-a="tcancel" data-v="${b.id}">Cancelar</button>` : ''}</div></div>`;
}
function mineHTML() {
  const L = (t.d && t.d.mine) || [];
  return L.length ? L.map(ticket).join('') + `<p class="mut small">Puedes cancelar con devolución hasta 6 horas antes de la salida (se descuenta la comisión de ${brand}). Si el vehículo cancela, te devolvemos todo.</p>`
    : window.MGE('Todavía no tienes boletos', 'Cuando compres tu pasaje, lo verás aquí con su código.', '<button type="button" class="btn" data-a="ttab" data-v="buy">Ver salidas</button>');
}

/* ---------- Chofer o dueño ---------- */
function regHTML(o) {
  const x = o || {};
  return `<form class="card" id="treg"><h3>${o ? 'Editar mi vehículo' : 'Registrar mi vehículo'}</h3>
    <div class="seg" role="group" aria-label="Tipo">${Object.entries(KIND).map(([k, v]) => `<label class="chip"><input type="radio" name="kind" value="${k}" ${(x.kind || 'buseta') === k ? 'checked' : ''}> ${v[0]} ${v[1]}</label>`).join('')}</div>
    <label>Línea o cooperativa<input name="line" required maxlength="80" value="${esc(x.line_name || '')}" placeholder="Ej. Línea Machiques–Maracaibo"></label>
    <div class="grid2"><label>Placa<input name="plate" required maxlength="12" value="${esc(x.plate || '')}" autocapitalize="characters"></label>
    <label>Puestos para pasajeros<input name="seats" type="number" required min="2" max="60" value="${x.seats || ''}"></label></div>
    <label>Vehículo (marca, modelo, color)<input name="desc" required maxlength="80" value="${esc(x.vehicle_desc || '')}" placeholder="Ej. Encava blanca"></label>
    <label>Permiso de la ruta (número o cooperativa)<input name="permit" maxlength="200" value="${esc(x.permit || '')}"></label>
    <p style="font-weight:700">Tu Pago Móvil (aquí te pagamos)</p>
    <div class="grid3"><label>Banco<input name="bank" required maxlength="40" value="${esc(x.pm_bank || '')}" placeholder="0102"></label>
    <label>Teléfono<input name="pmphone" type="tel" required maxlength="20" value="${esc(x.pm_phone || '')}"></label>
    <label>Cédula<input name="pmid" required maxlength="15" value="${esc(x.pm_id || '')}" placeholder="V-12345678"></label></div>
    <p class="small mut">Si cambias la placa, el tipo, la línea o los puestos, ${brand} revisa tu registro otra vez.</p>
    <button class="btn" ${t.busy ? 'disabled' : ''}>${o ? 'Guardar' : 'Enviar registro'}</button>${o ? '<button type="button" class="btn3" data-a="treg">Cancelar</button>' : ''}</form>`;
}
function pubHTML() {
  return `<form class="card" id="tpub"><h3>Publicar una salida</h3>
    <div class="grid2"><label>Sale de<input name="origin" required maxlength="60" value="${esc((t.op && t.op.last && t.op.last.origin) || '')}" placeholder="Machiques"></label>
    <label>Va a<input name="dest" required maxlength="60" placeholder="Maracaibo"></label></div>
    <label class="row" style="justify-content:flex-start;gap:8px"><input type="checkbox" name="fill" ${t.fill ? 'checked' : ''} data-a="tfill"> Sale cuando se llene (sin hora fija)</label>
    ${t.fill ? '' : '<label>Fecha y hora de salida<input name="at" type="datetime-local" required></label>'}
    <div class="grid2"><label>Precio del puesto ($)<input name="price" type="number" step="0.5" min="0.5" required></label>
    <label>Punto de salida<input name="meet" maxlength="120" placeholder="Ej. Terminal, puesto 4"></label></div>
    <p class="small mut">Comisión de ${brand}: lo mayor entre ${fx((t.d && t.d.com_min) || 1)} y el ${(t.d && t.d.com_pct) || 10}% del puesto. Los puestos que vendas en el terminal no pagan comisión.</p>
    <button class="btn" ${t.busy ? 'disabled' : ''}>Publicar</button><button type="button" class="btn3" data-a="tpubx">Cancelar</button></form>`;
}
function opDep(d) {
  const open = d.status === 'abierta', mine = t.opSel === d.id, B = d.bookings || [], by = Object.fromEntries(B.map(b => [b.seat, b]));
  const paid = B.filter(b => b.status === 'pagado' || b.status === 'abordo');
  const seats = (t.op && t.op.op && t.op.op.seats) || 4;
  const cls = n => { const b = by[n]; return !b ? '' : b.status === 'terminal' ? 'term' : b.status === 'abordo' ? 'ab' : b.status === 'pagado' ? 'paid' : 'hold'; };
  return `<div class="card"><button type="button" class="row between tophead" data-a="topsel" data-v="${d.id}" aria-expanded="${mine}"><b>${esc(d.origin)} → ${esc(d.dest)}</b><span class="badge">${open ? (paid.length + ' vendidos por app') : d.status === 'salio' ? 'Salió' : 'Cancelada'}</span></button>
    <p class="small">${when(d)} · ${fx(d.price)}${d.meet ? ' · 📍 ' + esc(d.meet) : ''}</p>
    ${mine ? `${seatMap(seats, [], null, cls)}
      <p class="small mut tleg"><i class="tseat sm paid"></i> Pagado por app <i class="tseat sm ab"></i> Abordó <i class="tseat sm hold"></i> Apartado <i class="tseat sm term"></i> Vendido en terminal</p>
      ${open ? '<p class="small">Toca un puesto libre para marcarlo <b>vendido en el terminal</b> (no paga comisión). Tócalo otra vez para liberarlo.</p>' : ''}
      ${paid.length ? `<div class="list">${paid.map(b => `<div class="it row between"><span><b>Puesto ${b.seat}</b> · ${esc(b.name)}<br><small>${esc(b.code)} · ${esc(phoneFmt(b.phone))}</small></span>${b.status === 'abordo' ? '<span class="ok">✅ Abordó</span>' : open ? `<button type="button" class="btn2" data-a="tboard" data-v="${esc(b.code)}">Abordó</button>` : ''}</div>`).join('')}</div>` : '<p class="mut small">Todavía no hay pasajes vendidos por la app.</p>'}
      ${open ? `<form class="row" data-dep="${d.id}" id="tbcode"><input name="code" placeholder="Código del boleto (VG-…)" autocapitalize="characters" maxlength="10" aria-label="Código del boleto"><button class="btn2">Verificar</button></form>
      <div class="row"><button type="button" class="btn" data-a="tdepst" data-v="salio">🚌 Ya salió</button><button type="button" class="btn3 danger" data-a="tdepst" data-v="cancelada">Cancelar salida</button></div>` : ''}` : ''}</div>`;
}
function opHTML() {
  const v = t.op, o = v && v.op;
  if (!o || t.reg) return regHTML(o);
  if (o.status !== 'aprobado') return `<div class="card"><h3>${KIND[o.kind][0]} ${esc(o.line_name)} · ${esc(o.plate)}</h3>
    <p>${o.status === 'pendiente' ? '⏳ Tu registro está en revisión. Te avisamos cuando lo aprobemos.' : o.status === 'rechazado' ? '❌ Tu registro no fue aprobado.' : '⛔ Tu registro está suspendido.'}</p>
    ${o.admin_note ? `<p class="note small">${esc(o.admin_note)}</p>` : ''}${o.status !== 'suspendido' ? '<button type="button" class="btn3" data-a="treg">Editar mis datos</button>' : ''}</div>`;
  return `<div class="card"><div class="row between"><h3>${KIND[o.kind][0]} ${esc(o.line_name)}</h3><button type="button" class="linkbtn" data-a="treg">Editar</button></div>
      <p class="small mut">${esc(o.vehicle_desc)} · Placa ${esc(o.plate)} · ${o.seats} puestos</p>
      <div class="row between"><span>Por cobrar a ${brand}</span><b class="gbig">${fx(v.owed)}</b></div>
      <p class="small mut">Es lo que pagaron tus pasajeros por la app menos la comisión. Te lo pagamos por Pago Móvil después de cada salida.</p>
      ${(v.payouts || []).length ? `<details class="pmore"><summary>Pagos recibidos</summary><div class="list">${v.payouts.map(p => `<div class="it row between"><span>${new Date(p.at).toLocaleDateString('es-VE')}${p.ref ? ' · Ref ' + esc(p.ref) : ''}</span><b>${fx(p.amount)}</b></div>`).join('')}</div></details>` : ''}</div>
    ${t.pub ? pubHTML() : '<button type="button" class="btn" data-a="tpub">➕ Publicar una salida</button>'}
    ${(v.deps || []).map(opDep).join('') || '<p class="mut">Todavía no has publicado salidas.</p>'}`;
}

/* ---------- Vista principal ---------- */
const soon = () => !(S.profile && S.profile.role === 'admin');
function html() {
  const bk = '<button type="button" class="bkbtn" data-a="goview" data-v="h">Volver a Inicio</button>';
  if (soon()) return `<div class="pad">${bk}<div class="tsoon"><div class="ts-sky" aria-hidden="true"><i class="ts-sun"></i><i class="ts-c a"></i><i class="ts-c b"></i><i class="ts-m"></i><i class="ts-m m2"></i><i class="ts-road"></i><span class="ts-bus">🚌</span></div>
      <div class="ts-b"><span class="ts-tag">Muy pronto</span><h2>Líneas de transporte</h2><p>Vas a apartar tu puesto en buseta o carro por puesto <b>sin salir de tu casa</b>.</p>
      <ul><li><span aria-hidden="true">🕐</span>Mira a qué hora sale</li><li><span aria-hidden="true">💺</span>Escoge tu puesto</li><li><span aria-hidden="true">🎟️</span>Aparta desde el teléfono</li></ul></div></div></div>`;
  if (!t.d) return '<div class="pad"><p class="mut">Cargando el Terminal…</p></div>';
  const nMine = (t.d.mine || []).filter(b => ['apartado', 'reportado', 'pagado'].includes(b.status)).length;
  const head = bk + `<div class="hero" style="padding-bottom:8px"><h2>🚌 Terminal</h2><p class="mut">Aparta tu puesto en buseta o carro por puesto desde tu casa.</p></div>
    <div class="seg tseg" role="tablist">${[['buy', 'Comprar pasaje'], ['mine', 'Mis boletos' + (nMine ? ` (${nMine})` : '')], ['op', 'Soy chofer']].map(([k, n]) => `<button type="button" role="tab" data-a="ttab" data-v="${k}" aria-selected="${t.tab === k}">${n}</button>`).join('')}</div>`;
  let body;
  if (t.bk && t.bk.status === 'apartado' && t.tab === 'buy') body = payHTML(t.bk);
  else if (t.tab === 'mine') body = mineHTML();
  else if (t.tab === 'op') body = t.op === null && Date.now() - t.opAt > 60000 ? '<p class="mut">Cargando…</p>' : opHTML();
  else body = buyHTML();
  setTimeout(drawQR, 0);
  return `<div class="pad">${head}${body}</div>`;
}
async function drawQR() {
  const els = panel.querySelectorAll('.tqr[data-qr]:empty'); if (!els.length || !M.loadQRjs) return;
  try { const qr = await M.loadQRjs(); els.forEach(el => { const q = qr(0, 'M'); q.addData(el.dataset.qr); q.make(); el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }); } catch (e) { /* sin QR */ }
}
const key = () => 't-' + t.tab + (t.sel ? 's' : '') + (t.bk ? 'b' : '');

/* ---------- Admin ---------- */
async function loadAdmin() { const { data, error } = await sb.rpc('term_admin'); if (error) toastErr(error); t.a = data || { ops: [], pays: [], deps: [] }; }
function adminHTML() {
  const a = t.a || { ops: [], pays: [], deps: [] }, s = S.settings || {};
  const rep = a.pays.filter(p => p.status === 'reportado'), ref = a.pays.filter(p => p.status === 'reembolso');
  const pend = a.ops.filter(o => o.status === 'pendiente'), owe = a.ops.filter(o => +o.owed > 0);
  const earned = a.ops.reduce((x, o) => x + +o.earned, 0);
  return `<div class="card"><h3>🚌 Terminal</h3><p class="small mut">Ganado en comisiones: <b>${fx(earned)}</b> · Salidas abiertas: <b>${a.deps.length}</b></p>
      <form id="tcom" class="grid3"><label>Comisión mínima ($)<input name="min" type="number" step="0.5" min="0" value="${s.term_com_min ?? 1}"></label><label>Comisión %<input name="pct" type="number" step="1" min="0" max="100" value="${s.term_com_pct ?? 10}"></label><button class="btn2">Guardar</button></form></div>
    <div class="card"><h3>💳 Pagos por confirmar (${rep.length})</h3>${rep.length ? `<div class="list">${rep.map(p => `<div class="it"><b>${esc(p.name)} · ${fx(p.price)}</b><p class="small">${esc(p.dep)} · puesto ${p.seat} · ${esc(p.line)}</p><p class="small mut">Ref ${esc(p.ref || '')} · ${esc(phoneFmt(p.phone))}</p>
        <div class="row wrap2"><button type="button" class="btn3" data-a="tproof" data-v="${p.id}">Ver captura</button><button type="button" class="btn" data-a="tok" data-v="${p.id}">✅ Confirmar</button><button type="button" class="btn3 danger" data-a="tno" data-v="${p.id}">No llegó</button></div></div>`).join('')}</div>` : '<p class="mut small">Nada por confirmar.</p>'}</div>
    ${ref.length ? `<div class="card"><h3>↩️ Devoluciones (${ref.length})</h3><div class="list">${ref.map(p => `<div class="it"><b>${esc(p.name)} · devolver ${fx(p.refund)}</b><p class="small">${esc(p.dep)} · ${esc(phoneFmt(p.phone))}</p><button type="button" class="btn2" data-a="tref" data-v="${p.id}">Ya se lo devolví</button></div>`).join('')}</div></div>` : ''}
    <div class="card"><h3>💸 Le debes a</h3>${owe.length ? `<div class="list">${owe.map(o => `<div class="it"><div class="row between"><b>${esc(o.line_name)} · ${esc(o.owner || '')}</b><b>${fx(o.owed)}</b></div>
        <p class="small mut">Pago Móvil: ${esc(o.pm_bank || '')} · ${esc(phoneFmt(o.pm_phone))} · ${esc(o.pm_id || '')}${+o.upcoming ? ` · y ${fx(o.upcoming)} de salidas que aún no salen` : ''}</p>
        <form class="row" id="tpo" data-op="${o.id}"><input name="amount" type="number" step="0.01" min="0.01" value="${(+o.owed).toFixed(2)}" aria-label="Monto pagado"><input name="ref" placeholder="Referencia" maxlength="40" aria-label="Referencia"><button class="btn2">Registrar pago</button></form></div>`).join('')}</div>` : '<p class="mut small">No le debes a nadie por ahora. Solo cuenta lo de salidas que ya salieron.</p>'}</div>
    <div class="card"><h3>🚐 Vehículos (${a.ops.length})${pend.length ? ` · <span class="bad">${pend.length} por aprobar</span>` : ''}</h3>${a.ops.length ? `<div class="list">${a.ops.map(o => `<div class="it"><div class="row between"><b>${KIND[o.kind][0]} ${esc(o.line_name)}</b><span class="badge">${esc(o.status)}</span></div>
        <p class="small">${esc(o.owner || '')} · ${esc(phoneFmt(o.owner_phone))} · ${esc(o.vehicle_desc)} · Placa ${esc(o.plate)} · ${o.seats} puestos</p>${o.permit ? `<p class="small mut">Permiso: ${esc(o.permit)}</p>` : ''}
        <div class="row wrap2">${o.status !== 'aprobado' ? `<button type="button" class="btn" data-a="topst" data-v="${o.id}|aprobado">Aprobar</button>` : ''}${o.status === 'pendiente' ? `<button type="button" class="btn3" data-a="topst" data-v="${o.id}|rechazado">Rechazar</button>` : ''}${o.status === 'aprobado' ? `<button type="button" class="btn3 danger" data-a="topst" data-v="${o.id}|suspendido">Suspender</button>` : ''}</div></div>`).join('')}</div>` : '<p class="mut small">Nadie se ha registrado todavía. Comparte el Terminal con las busetas y carros por puesto.</p>'}</div>
    ${a.deps.length ? `<div class="card"><h3>🕐 Salidas abiertas</h3><div class="list">${a.deps.map(d => `<div class="it row between"><span><b>${esc(d.origin)} → ${esc(d.dest)}</b><br><small>${esc(d.when)} · ${esc(d.line)} · ${d.sold}/${d.seats} por app · ${fx(d.price)}</small></span><button type="button" class="btn3 danger" data-a="tadcancel" data-v="${d.id}">Cancelar</button></div>`).join('')}</div></div>` : ''}`;
}

/* ---------- Eventos ---------- */
const busy = async fn => { if (t.busy) return; t.busy = true; R(); try { await fn(); } finally { t.busy = false; R(); } };
panel.addEventListener('change', async e => {
  if (e.target.id === 'tfile') {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) { toast('Elige una imagen.', 'err'); return; }
    try { t.proof = await toJpeg(f, 1400, false); t.proofUrl = URL.createObjectURL(t.proof); R(); } catch (err) { toast('No pudimos leer esa imagen.', 'err'); }
  } else if (e.target.dataset && e.target.dataset.a === 'tfill') { t.fill = e.target.checked; R(); }
});
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (!/^t/.test(a) || a === 'tfill') return;
  if (a === 'ttab') { t.tab = v; t.sel = null; t.seat = null; if (v === 'op') await loadOp(); else await load(true); R(); window.scrollTo(0, 0); }
  else if (a === 'tdest') { t.dest = v; R(); }
  else if (a === 'tdep') { t.sel = t.d.deps.find(x => x.id === +v); t.seat = null; R(); window.scrollTo(0, 0); }
  else if (a === 'tback') { t.sel = null; t.seat = null; await load(true); R(); }
  else if (a === 'tseat') { t.seat = +v; R(); setTimeout(() => { const f = $('#tres'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50); }
  else if (a === 'tgopay') { t.bk = t.d.mine.find(x => x.id === +v); t.tab = 'buy'; t.proof = null; t.proofUrl = null; R(); window.scrollTo(0, 0); }
  else if (a === 'tcancel') {
    const bk = (t.d.mine || []).find(x => x.id === +v) || t.bk;
    const paid = bk && bk.status !== 'apartado';
    if (!confirm(paid ? `¿Cancelar tu puesto? Te devolvemos el pasaje menos la comisión de ${brand}.` : '¿Soltar este puesto?')) return;
    await busy(async () => { const { data, error } = await sb.rpc('term_cancel', { p_booking: +v }); if (error) { toastErr(error); return; }
      toast(data === 'reembolso' ? 'Listo. Te devolvemos el pasaje (menos la comisión) en las próximas horas.' : 'Puesto liberado.', 'ok'); t.bk = null; await load(true); });
  }
  else if (a === 'tride') goView('p');
  else if (a === 'treg') { t.reg = !t.reg; R(); }
  else if (a === 'tpub') { t.pub = true; R(); }
  else if (a === 'tpubx') { t.pub = false; R(); }
  else if (a === 'topsel') { t.opSel = t.opSel === +v ? null : +v; R(); }
  else if (a === 'topseat') {
    const d = (t.op.deps || []).find(x => x.id === t.opSel); if (!d || d.status !== 'abierta') return;
    const bk = (d.bookings || []).find(x => x.seat === +v);
    if (bk && bk.status !== 'terminal') { toast(`Puesto ${v}: ${bk.name}${bk.status === 'apartado' || bk.status === 'reportado' ? ' (apartado, pagando)' : ''}.`); return; }
    await busy(async () => { const { error } = await sb.rpc('term_op_seat', { p_dep: d.id, p_seat: +v, p_sell: !bk }); if (error) toastErr(error); await loadOp(); });
  }
  else if (a === 'tboard') await board(t.opSel, v);
  else if (a === 'tdepst') {
    const d = (t.op.deps || []).find(x => x.id === t.opSel); if (!d) return;
    let why = null;
    if (v === 'cancelada') { why = prompt('¿Por qué cancelas la salida? Se lo diremos a los pasajeros y les devolvemos todo.'); if (why === null) return; }
    else if (!confirm('¿Marcar que ya salió? Ya no se venderán más puestos.')) return;
    await busy(async () => { const { error } = await sb.rpc('term_dep_status', { p_dep: d.id, p_status: v, p_reason: why }); if (error) { toastErr(error); return; } toast(v === 'salio' ? '¡Buen viaje!' : 'Salida cancelada. Avisamos a los pasajeros.', 'ok'); await loadOp(); });
  }
  else if (a === 'tproof') {
    const p = t.a.pays.find(x => x.id === +v); const { data, error } = await sb.storage.from('term-proofs').createSignedUrl(p.proof, 600);
    if (error) { toastErr(error); return; } window.open(data.signedUrl, '_blank', 'noopener');
  }
  else if (a === 'tok' || a === 'tno') {
    let note = null; if (a === 'tno') { note = prompt('¿Qué le decimos? (ej. "No llegó el pago", "La referencia no coincide")', 'No encontramos el pago en el banco.'); if (note === null) return; }
    await busy(async () => { const { error } = await sb.rpc('term_confirm', { p_booking: +v, p_ok: a === 'tok', p_note: note }); if (error) toastErr(error); else toast(a === 'tok' ? 'Boleto enviado al pasajero.' : 'Le avisamos al pasajero.', 'ok'); await loadAdmin(); });
  }
  else if (a === 'tref') { if (!confirm('¿Ya le devolviste el dinero?')) return; await busy(async () => { const { error } = await sb.rpc('term_refunded', { p_booking: +v }); if (error) toastErr(error); await loadAdmin(); }); }
  else if (a === 'topst') { const [id, st] = v.split('|'); let note = null; if (st !== 'aprobado') { note = prompt('Motivo (se lo enviamos):', ''); if (note === null) return; }
    await busy(async () => { const { error } = await sb.rpc('term_admin_op', { p_op: +id, p_status: st, p_note: note }); if (error) toastErr(error); await loadAdmin(); }); }
  else if (a === 'tadcancel') { const why = prompt('¿Por qué se cancela? Les devolvemos todo a los pasajeros.'); if (why === null) return;
    await busy(async () => { const { error } = await sb.rpc('term_dep_status', { p_dep: +v, p_status: 'cancelada', p_reason: why }); if (error) toastErr(error); await loadAdmin(); }); }
});
async function board(dep, code) {
  await busy(async () => { const { data, error } = await sb.rpc('term_board', { p_dep: dep, p_code: code }); if (error) { toastErr(error); return; }
    toast(data.again ? `Ya había abordado: puesto ${data.seat} · ${data.name}.` : `✅ Puesto ${data.seat} · ${data.name}. ¡Buen viaje!`, 'ok'); await loadOp(); });
}
panel.addEventListener('submit', async e => {
  const f = e.target, id = f.id; if (!/^t/.test(id)) return;
  e.preventDefault(); const F = new FormData(f);
  if (id === 'tres') await busy(async () => {
    const { data, error } = await sb.rpc('term_reserve', { p_dep: t.sel.id, p_seat: t.seat, p_name: F.get('name'), p_phone: F.get('phone') });
    if (error) { toastErr(error); await load(true); return; }
    t.bk = { ...data, dep: t.sel }; t.proof = null; t.proofUrl = null; toast(`Puesto ${data.seat} apartado por 15 minutos.`, 'ok'); await load(true); window.scrollTo(0, 0);
  });
  else if (id === 'tpay') await busy(async () => {
    if (!t.proof) { toast('Sube la captura del pago.'); return; }
    const path = `${uid()}/${Date.now()}.jpg`;
    const up = await sb.storage.from('term-proofs').upload(path, t.proof, { contentType: 'image/jpeg' });
    if (up.error) { toastErr(up.error); return; }
    const { error } = await sb.rpc('term_pay', { p_booking: t.bk.id, p_ref: F.get('ref'), p_proof: path });
    if (error) { toastErr(error); return; }
    toast('¡Listo! Revisamos tu pago y te llega el boleto con su código.', 'ok'); t.bk = null; t.sel = null; t.seat = null; t.tab = 'mine'; await load(true); M.push && M.push('ask');
  });
  else if (id === 'treg') await busy(async () => {
    const { error } = await sb.rpc('term_apply', { p_kind: F.get('kind'), p_line: F.get('line'), p_plate: F.get('plate'), p_desc: F.get('desc'), p_seats: +F.get('seats'), p_permit: F.get('permit'), p_pm_bank: F.get('bank'), p_pm_phone: F.get('pmphone'), p_pm_id: F.get('pmid') });
    if (error) { toastErr(error); return; } toast('Registro enviado. Te avisamos cuando lo revisemos.', 'ok'); t.reg = false; await loadOp();
  });
  else if (id === 'tpub') await busy(async () => {
    const at = F.get('at'), fill = !!F.get('fill');
    const { error } = await sb.rpc('term_publish', { p_origin: F.get('origin'), p_dest: F.get('dest'), p_depart: !fill && at ? new Date(at).toISOString() : null, p_fill: fill, p_price: parseFloat(F.get('price')), p_meet: F.get('meet') });
    if (error) { toastErr(error); return; } toast('Salida publicada. Ya la ven los pasajeros.', 'ok'); t.pub = false; t.fill = false; await loadOp();
  });
  else if (id === 'tbcode') { const code = String(F.get('code') || '').trim(); if (code) await board(+f.dataset.dep, code); }
  else if (id === 'tpo') await busy(async () => {
    const { error } = await sb.rpc('term_payout', { p_op: +f.dataset.op, p_amount: parseFloat(F.get('amount')), p_ref: F.get('ref') });
    if (error) toastErr(error); else toast('Pago registrado. Le avisamos al chofer.', 'ok'); await loadAdmin();
  });
  else if (id === 'tcom') await busy(async () => {
    const { error } = await sb.from('app_settings').update({ term_com_min: Math.max(0, parseFloat(F.get('min')) || 0), term_com_pct: Math.min(100, Math.max(0, parseFloat(F.get('pct')) || 0)) }).eq('id', 1);
    if (error) toastErr(error); else { toast('Comisión guardada.', 'ok'); if (S.settings) { S.settings.term_com_min = parseFloat(F.get('min')); S.settings.term_com_pct = parseFloat(F.get('pct')); } }
  });
});

return { homeDeps: () => '', pick: () => {}, hasDeps: () => !soon() && !!((t.d && t.d.deps) || []).length, load, enter, html, key, route, ADMIN_TABS, loadAdmin, adminHTML, peek: () => t.d };
};
