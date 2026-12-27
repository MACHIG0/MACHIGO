// Terminal: pasajes en busetas y carros por puesto.
// El pasajero aparta su puesto 15 min y le paga DIRECTO al chofer (Pago Móvil + captura por WhatsApp, o en el terminal).
// El chofer confirma el pago en la app. MachiGo cobra por tabulador cada salida que sale por la app.
// Todo lo que decide (puestos, cargos, líneas) vive en Supabase (term_*).
// app.js llama a window.MGT(api) y usa lo que devuelve.
window.MGT = function (M) {
'use strict';
const { S, sb, $, panel, esc, fx, bsf, toast, toastErr, toJpeg, uid, goView, pmBox, phoneFmt, brand } = M;
const t = { d: null, at: 0, tab: 'buy', dest: '', sel: null, seat: null, bk: null, proof: null, proofUrl: null, busy: false,
  op: null, opAt: 0, reg: false, pub: false, fill: false, opSel: null, a: null, aOpen: {} };
const ADMIN_TABS = [['term', '🚌 Líneas']];
const KIND = { buseta: ['🚌', 'Buseta'], carro: ['🚗', 'Carro por puesto'] };
const ST = { apartado: ['🟡', 'Apartado: falta pagar'], reportado: ['🕐', 'Esperando que el chofer confirme'], pagado: ['🎫', 'Puesto confirmado'], abordo: ['✅', 'Abordaste'],
  cancelado: ['❌', 'Cancelado'], expirado: ['⌛', 'Se venció'], reembolso: ['↩️', 'Devolución'], reembolsado: ['↩️', 'Devuelto'] };
const waNum = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '58' + d.slice(1); return d; };
const waLink = (p, msg) => `https://wa.me/${waNum(p)}?text=${encodeURIComponent(msg)}`;
const when = d => d.fill ? '🕐 Sale cuando se llene' : new Date(d.depart_at).toLocaleString('es-VE', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const rate = () => (t.d && t.d.rate) || (S.settings && S.settings.bs_rate) || 0;
const free = d => d.seats - (d.taken || []).length - (d.hold || []).length;
const R = () => M.render();

/* ---------- Datos ---------- */
async function load(force, quiet) {
  if (!S.session) return null;
  if (!force && t.d && Date.now() - t.at < 20000) return t.d;
  const { data, error } = await sb.rpc('term_list');
  if (error) { if (!quiet) toastErr(error); return t.d; }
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
async function enter() { await load(true); if (!t.entered && t.d && t.d.op && t.d.op.status !== 'rechazado') t.tab = 'op'; t.entered = true; if (t.tab === 'op') await loadOp(); R(); }
const route = q => { if (q === 't') { t.tab = 'buy'; return true; } if (q === 'tb') { t.tab = 'mine'; return true; } if (q === 'top') { t.tab = 'op'; return true; } return false; };

/* ---------- Asientos ---------- */
function seatMap(seats, taken, sel, mode, hold) {
  const busy = new Set(taken || []), wait = new Set(hold || []);
  const btn = n => {
    const st = typeof mode === 'function' ? mode(n) : null;
    const on = busy.has(n), hw = wait.has(n), me = sel === n;
    return `<button type="button" class="tseat${on ? ' on' : ''}${hw ? ' hold' : ''}${me ? ' me' : ''}${st ? ' ' + st : ''}" data-a="${mode === 'buy' ? 'tseat' : 'topseat'}" data-v="${n}" ${mode === 'buy' && (on || hw) ? 'disabled' : ''} aria-pressed="${me}" aria-label="Puesto ${n}${on ? ' ocupado' : hw ? ' en espera' : ' libre'}">${n}</button>`;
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
// Portada de Inicio: las próximas salidas con puestos libres
function homeDeps() {
  const L = ((t.d && t.d.deps) || []).filter(d => free(d) > 0 && (d.fill || new Date(d.depart_at) > Date.now())).slice(0, 3); if (!L.length) return '';
  return `<section class="hsec"><div class="hsec-h"><div><h3>Próximas salidas 🚌</h3><p class="mut small">Aparta tu puesto desde aquí</p></div><button type="button" class="btn3" data-a="goview" data-v="t">Ver todas</button></div>
    <div class="list">${L.map(d => depCard(d).replace('data-a="tdep"', 'data-a="hdep"')).join('')}</div></section>`;
}
const pick = id => { t.sel = ((t.d && t.d.deps) || []).find(x => x.id === id) || null; t.seat = null; t.tab = 'buy'; t.entered = true; };
function buyHTML() {
  const deps = (t.d && t.d.deps) || [];
  if (t.sel) return depHTML(t.sel);
  const dests = [...new Set(deps.map(d => d.dest))].sort();
  const list = deps.filter(d => !t.dest || d.dest === t.dest);
  return `${dests.length > 1 ? `<div class="chips">${['', ...dests].map(x => `<button type="button" class="chip" data-a="tdest" data-v="${esc(x)}" aria-pressed="${t.dest === x}">${x ? esc(x) : 'Todos'}</button>`).join('')}</div>` : ''}
    ${list.length ? `<div class="list">${list.map(depCard).join('')}</div>`
      : `<div class="card soft"><p style="font-weight:700">🚌 Pronto verás aquí las salidas</p><p class="mut small">Estamos sumando busetas y carros por puesto. Cuando publiquen sus salidas podrás apartar tu puesto desde aquí, sin madrugar en el terminal.</p></div>`}
    <div class="card"><p style="font-weight:700">¿Tienes buseta o carro por puesto?</p><p class="mut small">Publica tus salidas y vende tus puestos por ${brand}. Los pasajeros te pagan directo a ti.</p><button type="button" class="btn2" data-a="ttab" data-v="op">Registrar mi vehículo</button></div>`;
}
function depHTML(d) {
  const p = S.profile || {};
  return `<button type="button" class="bkbtn" data-a="tback">Volver a las salidas</button>
    <div class="card"><div class="row between"><h3>${KIND[d.kind][0]} ${esc(d.origin)} → ${esc(d.dest)}</h3><b class="gbig">${fx(d.price)}</b></div>
      <p>${when(d)}${d.meet ? ` · 📍 ${esc(d.meet)}` : ''}</p><p class="mut small">${esc(d.line)} · ${esc(d.vehicle)}${(d.rate || rate()) ? ' · ' + bsf(d.price, d.rate || rate()) : ''}</p></div>
    <h3 class="steph"><span class="stepn">1</span>Elige tu puesto</h3>
    ${seatMap(d.seats, d.taken, t.seat, 'buy', d.hold)}
    <p class="small mut tleg"><i class="tseat sm"></i> Libre <i class="tseat sm hold"></i> En espera <i class="tseat sm on"></i> Ocupado <i class="tseat sm me"></i> Tu puesto</p>
    <p class="small mut">💵 ¿Prefieres pagar en el terminal? No tienes que apartar: llega antes de la hora y págale al chofer en efectivo, divisas o Pago Móvil.</p>
    ${t.seat ? `<form class="card" id="tres"><h3 class="steph"><span class="stepn">2</span>¿Quién viaja en el puesto ${t.seat}?</h3>
      <label>Nombre y apellido<input name="name" required maxlength="80" value="${esc(p.full_name || '')}" autocomplete="name"></label>
      <label>Teléfono<input name="phone" type="tel" required maxlength="20" value="${esc(p.phone || '')}" placeholder="0414-1234567"></label>
      <p class="small mut">Te apartamos el puesto por <b>15 minutos</b> mientras le pagas al chofer por Pago Móvil. Si no pagas, se libera solo.</p>
      <button class="btn" ${t.busy ? 'disabled' : ''}>Apartar el puesto ${t.seat} · ${fx(d.price)}</button></form>` : ''}`;
}
function payHTML(b) {
  const pm = b.pm, d = b.dep || t.sel || {};
  const left = Math.max(0, Math.round((new Date(b.hold_until) - Date.now()) / 60000));
  const msg = `Hola, aparté el puesto ${b.seat} en ${brand}: ${d.origin || ''} → ${d.dest || ''} · ${d.depart_at || d.fill ? when(d) : ''}. A nombre de ${b.name || ''}. Te envío la captura del Pago Móvil.`;
  return `<div class="card"><h3>🟡 Puesto ${b.seat} apartado</h3><p>${esc(d.origin || '')} → ${esc(d.dest || '')} · ${d.depart_at || d.fill ? when(d) : ''}</p>
      <p class="cwarn" role="status"><b>⏳ Tienes ${left} min para pagarle al chofer</b><span>Si no pagas a tiempo, el puesto se libera.</span></p></div>
    <h3 class="steph"><span class="stepn">1</span>Págale al chofer</h3>
    ${pm && pm.phone ? pmBox(`Pago Móvil del chofer · ${fx(b.price)}`, pm, b.price, b.rate || d.rate || rate(), '') : '<p class="bad">Este chofer no tiene Pago Móvil. Paga en el terminal.</p>'}
    <h3 class="steph"><span class="stepn">2</span>Mándale la captura por WhatsApp</h3>
    ${b.wa ? `<a class="btn acc" href="${waLink(b.wa, msg)}" target="_blank" rel="noopener">💬 Enviar captura por WhatsApp</a>` : '<p class="mut small">El chofer no tiene WhatsApp registrado.</p>'}
    <h3 class="steph"><span class="stepn">3</span>Avisa que ya pagaste</h3>
    <form class="card" id="tpay"><label>Referencia del pago (opcional)<input name="ref" inputmode="numeric" maxlength="30"></label>
      <p class="small mut">El chofer revisa su banco y confirma tu puesto. Te llega una notificación y el puesto queda en rojo (ocupado).</p>
      <button class="btn" ${t.busy ? 'disabled' : ''}>Ya le pagué</button>
      <button type="button" class="btn3" data-a="tcancel" data-v="${b.id}">Soltar el puesto</button></form>`;
}
function ticket(b) {
  const d = b.dep, s = ST[b.status] || ['', b.status], live = b.status === 'pagado' || b.status === 'abordo';
  return `<div class="card tkt${live ? ' live' : ''}"><div class="row between"><b>${KIND[d.kind][0]} ${esc(d.origin)} → ${esc(d.dest)}</b><span class="badge">${s[0]} ${s[1]}</span></div>
    <p>${when(d)} · Puesto <b>${b.seat}</b>${d.meet ? ` · 📍 ${esc(d.meet)}` : ''}</p>
    <p class="mut small">${esc(b.name || '')} · ${esc(d.line)} · ${esc(d.vehicle)}${live ? ' · Placa ' + esc(d.plate) : ''}</p>
    ${live ? `<div class="tcode"><div class="tqr" data-qr="${esc(b.code)}"></div><div><small>Tu boleto</small><b>${esc(b.code)}</b><small>Muéstraselo al chofer al montarte.</small></div></div>` : ''}
    ${b.wa && ['reportado', 'pagado'].includes(b.status) ? `<a class="linkbtn" href="${waLink(b.wa, `Hola, soy ${b.name || ''}, puesto ${b.seat} (${d.origin} → ${d.dest}).`)}" target="_blank" rel="noopener">💬 Escribirle al chofer</a>` : ''}
    ${d.status === 'cancelada' ? '<p class="bad small">El vehículo canceló esta salida.</p>' : ''}
    <div class="row wrap2">${b.status === 'apartado' ? `<button type="button" class="btn" data-a="tgopay" data-v="${b.id}">Pagar ahora</button>` : ''}
      ${b.status === 'pagado' && d.status === 'abierta' ? `<button type="button" class="btn2" data-a="tride">🛵 Pedir moto o carro para llegar</button>` : ''}
      ${['apartado', 'reportado', 'pagado'].includes(b.status) && d.status === 'abierta' ? `<button type="button" class="btn3" data-a="tcancel" data-v="${b.id}">Cancelar</button>` : ''}</div></div>`;
}
function mineHTML() {
  const L = (t.d && t.d.mine) || [];
  return L.length ? L.map(ticket).join('') + `<p class="mut small">El pasaje se lo pagas directo al chofer. Si cancelas después de pagar, arregla la devolución con él por WhatsApp.</p>`
    : window.MGE('Todavía no tienes boletos', 'Cuando compres tu pasaje, lo verás aquí con su código.', '<button type="button" class="btn" data-a="ttab" data-v="buy">Ver salidas</button>');
}

/* ---------- Chofer o dueño ---------- */
function regHTML(o) {
  const x = o || {};
  return `<form class="card" id="treg"><h3>${o ? 'Editar mi vehículo' : 'Registrar mi vehículo'}</h3>
    <div class="seg" role="group" aria-label="Tipo">${Object.entries(KIND).map(([k, v]) => `<label class="chip"><input type="radio" name="kind" value="${k}" ${(x.kind || 'buseta') === k ? 'checked' : ''}> ${v[0]} ${v[1]}</label>`).join('')}</div>
    <label>Línea o cooperativa<input name="line" required maxlength="80" list="tlines" value="${esc(x.line_name || '')}" placeholder="Ej. Línea Machiques–Maracaibo"></label>
    <datalist id="tlines">${((t.d && t.d.lines) || []).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <p class="small mut">Si tu línea ya aparece en la lista, elígela tal cual para que quedes junto a tus compañeros.</p>
    <div class="grid2"><label>Placa<input name="plate" required maxlength="12" value="${esc(x.plate || '')}" autocapitalize="characters"></label>
    <label>Puestos para pasajeros<input name="seats" type="number" required min="2" max="60" value="${x.seats || ''}"></label></div>
    <label>Vehículo (marca, modelo, color)<input name="desc" required maxlength="80" value="${esc(x.vehicle_desc || '')}" placeholder="Ej. Encava blanca"></label>
    <label>Permiso de la ruta (número o cooperativa)<input name="permit" maxlength="200" value="${esc(x.permit || '')}"></label>
    <p style="font-weight:700">Tu Pago Móvil (aquí te pagan los pasajeros)</p>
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
    <p class="small mut">${feeTxt()}</p>
    <button class="btn" ${t.busy ? 'disabled' : ''}>Publicar</button><button type="button" class="btn3" data-a="tpubx">Cancelar</button></form>`;
}
function opDep(d) {
  const open = d.status === 'abierta', mine = t.opSel === d.id, B = d.bookings || [], by = Object.fromEntries(B.map(b => [b.seat, b]));
  const paid = B.filter(b => b.status === 'pagado' || b.status === 'abordo'), wait = B.filter(b => b.status === 'apartado' || b.status === 'reportado');
  const seats = (t.op && t.op.op && t.op.op.seats) || 4;
  const cls = n => { const b = by[n]; return !b ? '' : b.status === 'terminal' ? 'term' : b.status === 'abordo' ? 'ab' : b.status === 'pagado' ? 'paid' : 'hold'; };
  return `<div class="card"><button type="button" class="row between tophead" data-a="topsel" data-v="${d.id}" aria-expanded="${mine}"><b>${esc(d.origin)} → ${esc(d.dest)}</b><span class="badge">${open ? (wait.length ? `🟡 ${wait.length} por confirmar` : paid.length + ' confirmados') : d.status === 'salio' ? 'Salió' + (+d.fee ? ' · ' + fx(d.fee) : '') : 'Cancelada'}</span></button>
    <p class="small">${when(d)} · ${fx(d.price)}${d.meet ? ' · 📍 ' + esc(d.meet) : ''}</p>
    ${mine ? `${seatMap(seats, [], null, cls)}
      <p class="small mut tleg"><i class="tseat sm hold"></i> Por confirmar <i class="tseat sm paid"></i> Confirmado <i class="tseat sm ab"></i> Abordó <i class="tseat sm term"></i> Vendido en terminal</p>
      ${wait.length ? `<div class="list">${wait.map(b => `<div class="it"><b>🟡 Puesto ${b.seat} · ${esc(b.name)}</b><p class="small">${b.status === 'reportado' ? '💸 Dice que ya te pagó' : 'Apartó, todavía no avisa que pagó'}${b.ref ? ' · Ref ' + esc(b.ref) : ''} · ${esc(phoneFmt(b.phone))}</p>
        <div class="row wrap2"><button type="button" class="btn" data-a="topok" data-v="${b.id}">✅ Me llegó el pago</button><button type="button" class="btn3 danger" data-a="topno" data-v="${b.id}">No llegó</button>${b.phone ? `<a class="btn3" href="${waLink(b.phone, `Hola ${b.name}, es sobre tu puesto ${b.seat} (${d.origin} → ${d.dest}).`)}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ''}</div></div>`).join('')}</div>` : ''}
      ${open ? '<p class="small">Toca un puesto libre para marcarlo <b>vendido en el terminal</b>. Tócalo otra vez para liberarlo.</p>' : ''}
      ${paid.length ? `<div class="list">${paid.map(b => `<div class="it row between"><span><b>Puesto ${b.seat}</b> · ${esc(b.name)}<br><small>${esc(b.code)} · ${esc(phoneFmt(b.phone))}</small></span>${b.status === 'abordo' ? '<span class="ok">✅ Abordó</span>' : open ? `<button type="button" class="btn2" data-a="tboard" data-v="${esc(b.code)}">Abordó</button>` : ''}</div>`).join('')}</div>` : '<p class="mut small">Todavía no hay puestos confirmados por la app.</p>'}
      ${open ? `<form class="row" data-dep="${d.id}" id="tbcode"><input name="code" placeholder="Código del boleto (MG-…)" autocapitalize="characters" maxlength="10" aria-label="Código del boleto"><button class="btn2">Verificar</button></form>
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
      <p class="small">${feeTxt()}</p>
      <div class="row between"><span>Le debes a ${brand}</span><b class="gbig">${fx(Math.max(0, +v.owed || 0))}</b></div>
      ${+v.owed > 0 && v.mg_pm ? `<details class="pmore"><summary>Pagarle a ${brand}</summary>${pmBox(`Pago Móvil de ${brand}`, v.mg_pm, +v.owed, +v.app_rate || rate(), '<p class="mut small">Cuando pagues, avísale a ' + brand + ' con la referencia.</p>')}</details>` : ''}
      ${weeksHTML(v.weeks)}
      <form id="trate" class="row"><label style="flex:1">Mi tasa (Bs por $)<input name="rate" type="number" step="0.01" min="0" inputmode="decimal" value="${o.bs_rate || ''}" placeholder="${v.app_rate ? 'La de la app: ' + v.app_rate : 'Ej. 300'}"></label><button class="btn2">Guardar</button></form>
      <p class="small mut">Con esta tasa los pasajeros ven tu pasaje en bolívares. Déjala vacía para usar la de la app.</p>
      ${(v.pays || []).length ? `<details class="pmore"><summary>Pagos que hiciste</summary><div class="list">${v.pays.map(p => `<div class="it row between"><span>${new Date(p.at).toLocaleDateString('es-VE')}${p.ref ? ' · Ref ' + esc(p.ref) : ''}</span><b>${fx(p.amount)}</b></div>`).join('')}</div></details>` : ''}</div>
    ${t.pub ? pubHTML() : '<button type="button" class="btn" data-a="tpub">➕ Publicar una salida</button>'}
    ${(v.deps || []).map(opDep).join('') || '<p class="mut">Todavía no has publicado salidas.</p>'}`;
}

function feeTxt() {
  const v = t.op || {}, l = v.line || {}, p = v.per != null ? +v.per : 0.30;
  const base = `Pagas <b>${fx(p)}</b> a ${brand} por cada persona con puesto confirmado por la app. El pasaje cuesta lo mismo para el pasajero. Se cobra cada semana (te avisamos el lunes). Lo que vendas en el terminal no paga.`;
  return l.trial ? `🎁 <b>Gratis</b> hasta el ${new Date(l.trial_until).toLocaleDateString('es-VE')}. Después, ${base.charAt(0).toLowerCase() + base.slice(1)}` : base;
}

const dm = x => { const [y, m, d] = String(x).split('-'); return `${d}/${m}`; };
const addD = (x, n) => { const d = new Date(x + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
function weeksHTML(W) {
  W = W || [];
  if (!W.length) return '<p class="small mut">📊 Aquí verás cuántas personas llevaste por la app cada semana.</p>';
  return `<details class="pmore" open><summary>📊 Personas que llevaste por la app</summary><div class="list">${W.map((w, i) => `<div class="it row between"><span><b>${i === 0 && w.from === W[0].from && addD(w.from, 7) > new Date().toISOString().slice(0, 10) ? 'Esta semana' : 'Del ' + dm(w.from) + ' al ' + dm(addD(w.from, 6))}</b><br><small>${+w.pax} ${+w.pax === 1 ? 'persona' : 'personas'} · ${+w.trips} ${+w.trips === 1 ? 'salida' : 'salidas'}</small></span><b>${fx(+w.fee)}</b></div>`).join('')}</div></details>`;
}

/* ---------- Vista principal ---------- */
// Para pasajeros abre solo cuando hay salidas publicadas; los choferes siempre pueden registrarse
const soon = () => !(S.profile && S.profile.role === 'admin') && t.tab !== 'op' && !(t.d && (t.d.deps || []).length) && !(t.d && (t.d.mine || []).length);
function html() {
  const bk = '<button type="button" class="bkbtn" data-a="goview" data-v="h">Volver a Inicio</button>';
  if (soon()) return `<div class="pad">${bk}<div class="tsoon"><div class="ts-sky" aria-hidden="true"><i class="ts-sun"></i><i class="ts-c a"></i><i class="ts-c b"></i><i class="ts-m"></i><i class="ts-m m2"></i><i class="ts-road"></i><span class="ts-bus">🚌</span></div>
      <div class="ts-b"><span class="ts-tag">Muy pronto</span><h2>Líneas de transporte</h2><p>Vas a apartar tu puesto en buseta o carro por puesto <b>sin salir de tu casa</b>.</p>
      <ul><li><span aria-hidden="true">🕐</span>Mira a qué hora sale</li><li><span aria-hidden="true">💺</span>Escoge tu puesto</li><li><span aria-hidden="true">🎟️</span>Aparta desde el teléfono</li></ul></div></div>
    <div class="card"><p style="font-weight:700">¿Eres chofer de buseta o carro por puesto?</p><p class="mut small">Regístrate y publica tus salidas. Los pasajeros te pagan directo a ti.</p><button type="button" class="btn2" data-a="ttab" data-v="op">Registrar mi vehículo</button></div></div>`;
  if (!t.d) return '<div class="pad"><p class="mut">Cargando las líneas de transporte…</p></div>';
  const nMine = (t.d.mine || []).filter(b => ['apartado', 'reportado', 'pagado'].includes(b.status)).length;
  const head = bk + `<div class="hero" style="padding-bottom:8px"><h2>🚌 Líneas de transporte</h2><p class="mut">Aparta tu puesto en buseta o carro por puesto desde tu casa.</p></div>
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
async function loadAdmin() { const { data, error } = await sb.rpc('term_admin'); if (error) toastErr(error); t.a = data || { lines: [], ops: [], deps: [] }; }
const wk = o => { const W = o.weeks || []; return W.length ? ' · ' + W.map(w => `sem. ${dm(w.from)}: ${+w.pax} pers.`).join(' · ') : ''; };
function adminHTML() {
  const a = t.a || { lines: [], ops: [], deps: [] }, s = S.settings || {};
  const pend = a.ops.filter(o => o.status === 'pendiente'), owe = a.ops.filter(o => +o.owed > 0);
  const total = owe.reduce((x, o) => x + +o.owed, 0);
  return `<div class="card"><h3>🚌 Líneas de transporte · Tabulador</h3><p class="small mut">Al salir, cada buseta o carro debe este monto por cada persona con puesto confirmado por la app. Los pasajeros le pagan directo al chofer; el cobro es semanal (aviso los lunes).</p>
      <form id="tfee" class="grid2"><label>$ por persona (buseta y carro)<input name="per" type="number" step="0.01" min="0" max="20" value="${s.term_fee_person ?? 0.30}"></label><button class="btn2">Guardar</button></form>
      <p class="small">Por cobrar en total: <b>${fx(total)}</b> · Salidas abiertas: <b>${a.deps.length}</b></p></div>
    <div class="card"><h3>🏢 Líneas (${a.lines.length})</h3>${a.lines.length ? `<div class="list">${a.lines.map(l => `<div class="it"><div class="row between"><b>${esc(l.name)}</b><span class="badge${l.status === 'activa' ? '' : ' w'}">${l.status === 'activa' ? (l.trial ? '🎁 Gratis hasta ' + new Date(l.trial_until).toLocaleDateString('es-VE') : 'Activa') : 'Suspendida'}</span></div>
        <p class="small mut">${l.units} ${+l.units === 1 ? 'unidad aprobada' : 'unidades aprobadas'}${+l.pending ? ` · <span class="bad">${l.pending} por aprobar</span>` : ''} · ${l.trips} salidas (30 días) · Debe ${fx(Math.max(0, +l.owed))}</p>
        <button type="button" class="btn3${l.status === 'activa' ? ' danger' : ''}" data-a="tline" data-v="${l.id}|${l.status === 'activa' ? 'suspendida' : 'activa'}">${l.status === 'activa' ? 'Suspender línea' : 'Reactivar línea'}</button></div>`).join('')}</div>` : '<p class="mut small">Todavía no hay líneas.</p>'}</div>
    <div class="card"><h3>💸 Por cobrar</h3>${owe.length ? `<div class="list">${owe.map(o => `<div class="it"><div class="row between"><b>${esc(o.line_name)} · ${esc(o.owner || '')}</b><b>${fx(o.owed)}</b></div>
        <p class="small mut">Placa ${esc(o.plate)} · ${esc(phoneFmt(o.owner_phone))}${wk(o)}</p>
        <form class="row" id="tpo" data-op="${o.id}"><input name="amount" type="number" step="0.01" min="0.01" value="${(+o.owed).toFixed(2)}" aria-label="Monto que pagó"><input name="ref" placeholder="Referencia" maxlength="40" aria-label="Referencia"><button class="btn2">Registrar pago</button></form></div>`).join('')}</div>` : '<p class="mut small">Nadie debe por ahora.</p>'}</div>
    <div class="card"><h3>🚐 Vehículos (${a.ops.length})${pend.length ? ` · <span class="bad">${pend.length} por aprobar</span>` : ''}</h3>${a.ops.length ? `<div class="list">${a.ops.map(o => `<div class="it"><div class="row between"><b>${KIND[o.kind][0]} ${esc(o.line_name)}</b><span class="badge">${esc(o.status)}</span></div>
        <p class="small">${esc(o.owner || '')} · ${esc(phoneFmt(o.owner_phone))} · ${esc(o.vehicle_desc)} · Placa ${esc(o.plate)} · ${o.seats} puestos</p>${(o.weeks || []).length ? `<p class="small mut">👥 ${wk(o).slice(3)}</p>` : ''}${o.permit ? `<p class="small mut">Permiso: ${esc(o.permit)}</p>` : ''}
        <div class="row wrap2">${o.status !== 'aprobado' ? `<button type="button" class="btn" data-a="topst" data-v="${o.id}|aprobado">Aprobar</button>` : ''}${o.status === 'pendiente' ? `<button type="button" class="btn3" data-a="topst" data-v="${o.id}|rechazado">Rechazar</button>` : ''}${o.status === 'aprobado' ? `<button type="button" class="btn3 danger" data-a="topst" data-v="${o.id}|suspendido">Suspender</button>` : ''}</div></div>`).join('')}</div>` : '<p class="mut small">Nadie se ha registrado todavía. Comparte el enlace de registro con las líneas.</p>'}</div>
    ${a.deps.length ? `<div class="card"><h3>🕐 Salidas abiertas</h3><div class="list">${a.deps.map(d => `<div class="it row between"><span><b>${esc(d.origin)} → ${esc(d.dest)}</b><br><small>${esc(d.when)} · ${esc(d.line)} · ${d.sold}/${d.seats} confirmados por app · ${fx(d.price)}</small></span><button type="button" class="btn3 danger" data-a="tadcancel" data-v="${d.id}">Cancelar</button></div>`).join('')}</div></div>` : ''}`;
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
    if (!confirm(paid ? '¿Cancelar tu puesto? Como ya le pagaste al chofer, arregla la devolución con él por WhatsApp.' : '¿Soltar este puesto?')) return;
    await busy(async () => { const { error } = await sb.rpc('term_cancel', { p_booking: +v }); if (error) { toastErr(error); return; }
      toast(paid ? 'Puesto cancelado. Le avisamos al chofer.' : 'Puesto liberado.', 'ok'); t.bk = null; await load(true); });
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
    if (v === 'cancelada') { why = prompt('¿Por qué cancelas la salida? Se lo diremos a los pasajeros. Si alguien ya te pagó, devuélveselo.'); if (why === null) return; }
    else if (!confirm('¿Marcar que ya salió? Ya no se venderán más puestos.')) return;
    await busy(async () => { const { error } = await sb.rpc('term_dep_status', { p_dep: d.id, p_status: v, p_reason: why }); if (error) { toastErr(error); return; } toast(v === 'salio' ? '¡Buen viaje!' : 'Salida cancelada. Avisamos a los pasajeros.', 'ok'); await loadOp(); });
  }
  else if (a === 'topok' || a === 'topno') {
    if (a === 'topno' && !confirm('¿No te llegó el pago? El puesto se libera y le avisamos al pasajero.')) return;
    await busy(async () => { const { error } = await sb.rpc('term_op_confirm', { p_booking: +v, p_ok: a === 'topok' }); if (error) toastErr(error); else toast(a === 'topok' ? 'Puesto confirmado. Le avisamos al pasajero.' : 'Puesto liberado.', 'ok'); await loadOp(); });
  }
  else if (a === 'tline') { const [id, st] = v.split('|'); if (st === 'suspendida' && !confirm('¿Suspender la línea? Sus salidas dejan de verse.')) return;
    await busy(async () => { const { error } = await sb.rpc('term_admin_line', { p_line: +id, p_months: 0, p_status: st }); if (error) toastErr(error); await loadAdmin(); }); }
  else if (a === 'topst') { const [id, st] = v.split('|'); let note = null; if (st !== 'aprobado') { note = prompt('Motivo (se lo enviamos):', ''); if (note === null) return; }
    await busy(async () => { const { error } = await sb.rpc('term_admin_op', { p_op: +id, p_status: st, p_note: note }); if (error) toastErr(error); await loadAdmin(); }); }
  else if (a === 'tadcancel') { const why = prompt('¿Por qué se cancela? Se lo diremos a los pasajeros.'); if (why === null) return;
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
    t.bk = { ...data, dep: t.sel }; toast(`Puesto ${data.seat} apartado por 15 minutos.`, 'ok'); await load(true); window.scrollTo(0, 0);
  });
  else if (id === 'tpay') await busy(async () => {
    const { error } = await sb.rpc('term_pay', { p_booking: t.bk.id, p_ref: F.get('ref') || null, p_proof: null });
    if (error) { toastErr(error); return; }
    toast('¡Listo! Le avisamos al chofer. Cuando confirme tu pago te llega una notificación.', 'ok'); t.bk = null; t.sel = null; t.seat = null; t.tab = 'mine'; await load(true); M.push && M.push('ask');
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
    const { error } = await sb.rpc('term_fee_paid', { p_op: +f.dataset.op, p_amount: parseFloat(F.get('amount')), p_ref: F.get('ref') });
    if (error) toastErr(error); else toast('Pago registrado. Le avisamos al chofer.', 'ok'); await loadAdmin();
  });
  else if (id === 'trate') await busy(async () => {
    const raw = String(F.get('rate') || '').trim(), x = raw ? parseFloat(raw.replace(',', '.')) : null;
    if (raw && (!isFinite(x) || x <= 0)) { toast('Pon tu tasa en Bs por cada $.', 'err'); return; }
    const { error } = await sb.rpc('term_op_rate', { p_rate: x });
    if (error) toastErr(error); else toast(x ? 'Tasa guardada: ' + x + ' Bs por $.' : 'Usarás la tasa de la app.', 'ok'); await loadOp();
  });
  else if (id === 'tfee') await busy(async () => {
    const x = parseFloat(F.get('per')); if (!isFinite(x) || x < 0 || x > 20) { toast('Pon un monto en $ (ej. 0.30).', 'err'); return; }
    const up = { term_fee_person: x };
    const { error } = await sb.from('app_settings').update(up).eq('id', 1);
    if (error) toastErr(error); else { toast('Tabulador guardado.', 'ok'); if (S.settings) Object.assign(S.settings, up); }
  });
});

return { hasDeps: () => !!((t.d && t.d.deps) || []).length, homeDeps, pick, load, enter, html, key, route, ADMIN_TABS, loadAdmin, adminHTML, peek: () => t.d };
};
