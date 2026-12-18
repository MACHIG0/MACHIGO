// MachiGo · Gift cards: catálogo, compra con captura del pago, "Mis gift cards" y su admin.
// Lo que decide (stock semanal, límites, quién ve el código) vive en Supabase: gc_stock, gc_buy, admin_gc, admin_gc_deliver, admin_gc_reject.
// app.js llama a window.MGC(api) y usa lo que devuelve.
window.MGC = function (M) {
'use strict';
const { S, sb, $, panel, esc, fx, bsf, toast, toastErr, pmBox, zelleBox, toJpeg, uid } = M;
const g = { list: [], stock: {}, mine: [], loaded: 0, sel: null, method: 'pago_movil', proof: null, proofUrl: null, busy: false, show: {}, a: null, aBusy: false, edit: null, codes: {}, shots: {} };
const ADMIN_TABS = [['gc', '🎁 Gift Cards']];
const isAdm = () => !!(S.profile && S.profile.role === 'admin');
const st = () => S.settings || {};
const visible = () => !!(st().gc_on || isAdm());
const rate = () => Number(st().bs_rate || 0);
const dShort = iso => new Date(iso).toLocaleString('es-VE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const left = p => g.stock[p.id] ?? 0;
const STATUS = { pendiente: ['⏳', 'Verificando tu pago'], entregado: ['✅', 'Entregada'], rechazado: ['❌', 'Rechazado'] };

/* ---------- Cliente ---------- */
async function load(force) {
  if (!S.session) return;
  if (!force && Date.now() - g.loaded < 30000) return;
  const [p, s, o] = await Promise.all([
    sb.from('gc_products').select('id, brand, label, region, price, week_limit, emoji, color, note, active, sort').eq('active', true).order('sort').order('id'),
    sb.rpc('gc_stock'),
    sb.from('gc_orders').select('id, ref, brand, label, region, price, bs_rate, method, status, code, note, created_at').order('created_at', { ascending: false }).limit(50)
  ]);
  if (p.error) toastErr(p.error);
  g.list = p.data || []; g.stock = {}; (s.data || []).forEach(x => { g.stock[x.product_id] = x.left_week; }); g.mine = o.data || []; g.loaded = Date.now();
}
function cardArt(p, big) {
  return `<div class="gcart${big ? ' big' : ''}" style="--gc:${esc(p.color || '#111827')}"><span class="gce" aria-hidden="true">${esc(p.emoji || '🎁')}</span>
    <b>${esc(p.brand)}</b><i>${esc(p.label)}</i><small>${esc(p.region)}</small></div>`;
}
function html() {
  if (!visible()) return '<p class="mut">Muy pronto.</p>';
  let h = st().gc_on ? '' : '<p class="note small">🔒 Solo tú ves esta sección. Prende las gift cards en Admin → 🎁 Gift Cards cuando quieras abrirla.</p>';
  if (g.sel) return h + buyHTML();
  const pend = g.mine.filter(o => o.status === 'pendiente').length;
  h += `<h2>🎁 Gift Cards</h2><p class="mut">Tarjetas para juegos y servicios. Pagas por Pago Móvil${st().gc_zelle_id ? ' o Zelle' : ''}, verificamos tu pago y te llega el código aquí mismo.</p>`;
  if (g.mine.length) h += `<button type="button" class="btn3" data-a="gc-mine" style="margin:6px 0 12px">🧾 Mis gift cards${pend ? ` · <b>${pend} en verificación</b>` : ` · ${g.mine.length}`}</button>`;
  if (g.showMine) h += mineHTML();
  const brands = [...new Set(g.list.map(p => p.brand))];
  h += brands.map(b => `<h3 style="margin-top:14px">${esc(b)}</h3><div class="gcgrid">${g.list.filter(p => p.brand === b).map(p => {
    const l = left(p), out = l <= 0;
    return `<button type="button" class="gcitem${out ? ' out' : ''}" data-a="gc-pick" data-v="${p.id}" ${out ? 'aria-disabled="true"' : ''}>${cardArt(p)}
      <span class="gcp"><b>${fx(p.price)}</b><small>${bsf(p.price, rate())}</small></span>
      <span class="small ${out ? 'bad' : 'mut'}">${out ? 'Agotada esta semana' : l <= 10 ? `¡Quedan ${l} esta semana!` : 'Disponible'}</span></button>`;
  }).join('')}</div>`).join('') || '<p class="mut">Todavía no hay tarjetas en el catálogo.</p>';
  h += termsHTML();
  return h;
}
function termsHTML() {
  return `<details class="card small" style="margin-top:14px"><summary><b>Términos de las gift cards</b></summary>
    <ul style="margin:8px 0 0 18px;padding:0">
      <li>Verificamos cada pago a mano antes de entregar el código. Normalmente tarda unos minutos en horario de atención.</li>
      <li>Revisa la <b>región</b> de la tarjeta antes de comprar: una tarjeta de una región no sirve en cuentas de otra.</li>
      <li>Un código entregado no tiene cambio ni devolución. Si un código no funciona, escríbenos con tu número de pedido y lo revisamos con el proveedor.</li>
      <li>Hay un límite de tarjetas por persona cada semana y un cupo semanal por tarjeta.</li>
      <li>Si el pago no aparece o los datos no coinciden, el pedido se rechaza y te avisamos aquí.</li>
      <li>MachiGo vende las tarjetas como revendedor; las marcas son de sus dueños.</li></ul></details>`;
}
function buyHTML() {
  const p = g.sel, s = st(), zOk = !!s.gc_zelle_id;
  if (!zOk) g.method = 'pago_movil';
  const pm = g.method === 'pago_movil';
  const box = pm
    ? (s.mg_pm_phone ? pmBox('Paga por Pago Móvil a MachiGo', { bank: s.mg_pm_bank, phone: s.mg_pm_phone, id: s.mg_pm_id }, p.price, rate(), s.mg_pm_name ? `<p class="mut small">Titular: ${esc(s.mg_pm_name)}</p>` : '') : '<p class="bad">Falta configurar el Pago Móvil de MachiGo.</p>')
    : zelleBox('Paga por Zelle', { id: s.gc_zelle_id, name: s.gc_zelle_name || '' }, p.price);
  return `<button type="button" class="btn3" data-a="gc-back" style="margin-bottom:10px">← Volver</button>
    <div class="card">${cardArt(p, true)}
      <div class="row between" style="margin-top:10px"><b>${esc(p.brand)} ${esc(p.label)} · ${esc(p.region)}</b><b>${fx(p.price)}</b></div>
      ${p.note ? `<p class="small mut">${esc(p.note)}</p>` : ''}
      <p class="small">⚠️ Esta tarjeta es de la región <b>${esc(p.region)}</b>. Verifica que tu cuenta sea de esa región.</p></div>
    <div class="card"><h3>1. Paga</h3>
      ${zOk ? `<div class="chips"><button type="button" class="chip" data-a="gc-method" data-v="pago_movil" aria-pressed="${pm}">📱 Pago Móvil</button><button type="button" class="chip" data-a="gc-method" data-v="zelle" aria-pressed="${!pm}">💵 Zelle</button></div>` : ''}
      ${box}</div>
    <form class="card" id="fgcbuy"><h3>2. Confirma tu pago</h3>
      ${pm ? '<label>Últimos 4 números de la referencia<input name="last4" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="1234" autocomplete="off"></label>'
           : '<label>Nombre del titular del Zelle<input name="holder" maxlength="80" required placeholder="Como aparece en Zelle" autocomplete="off"></label>'}
      <label><span>Captura del pago <b class="bad">*</b></span><input id="gcfile" type="file" accept="image/*" required></label>
      ${g.proofUrl ? `<img src="${g.proofUrl}" alt="Captura del pago" style="max-width:160px;border-radius:12px;margin-top:6px">` : ''}
      <label class="gcterms"><input type="checkbox" name="terms" required><span class="small">Revisé la región y acepto los términos: el código entregado no tiene devolución.</span></label>
      <button class="btn" ${g.busy ? 'disabled' : ''}>${g.busy ? 'Enviando…' : 'Enviar para verificar'}</button></form>${termsHTML()}`;
}
function mineHTML() {
  return `<div class="list" style="margin-bottom:12px">${g.mine.map(o => {
    const [ic, tx] = STATUS[o.status] || ['', o.status];
    return `<div class="it"><div class="row between"><b>${esc(o.brand)} ${esc(o.label)} · ${esc(o.region)}</b><span class="badge ${o.status === 'entregado' ? '' : 'w'}">${ic} ${tx}</span></div>
      <p class="small mut">Pedido ${esc(o.ref || '')} · ${fx(o.price)} · ${dShort(o.created_at)}</p>
      ${o.status === 'entregado' && o.code ? (g.show[o.id]
        ? `<div class="pm"><div class="pmrow"><span>Código</span><b style="word-break:break-all">${esc(o.code)}</b><button type="button" class="copy" data-a="copy" data-v="${esc(o.code)}" aria-label="Copiar código">Copiar</button></div></div>`
        : `<button type="button" class="btn3" data-a="gc-show" data-v="${o.id}">👀 Toca para ver tu código</button>`) : ''}
      ${o.status === 'rechazado' && o.note ? `<p class="small bad">${esc(o.note)}</p>` : ''}
      ${o.status === 'pendiente' ? '<p class="small">Estamos verificando tu pago. Te aparecerá el código aquí.</p>' : ''}</div>`;
  }).join('')}</div>`;
}

/* ---------- Admin ---------- */
async function loadAdmin() {
  const { data, error } = await sb.rpc('admin_gc');
  if (error) { toastErr(error); g.a = { products: [], orders: [], week: {} }; return; }
  g.a = data;
}
function adminHTML() {
  if (!isAdm()) return '<p class="mut">Solo el administrador maneja las gift cards.</p>';
  const a = g.a || { products: [], orders: [], week: {} }, s = st(), w = a.week || {};
  const pend = a.orders.filter(o => o.status === 'pendiente');
  let h = `<h2>🎁 Gift Cards</h2>
    <div class="stats s4"><div><b>${pend.length}</b><span>Por verificar</span></div><div><b>${w.n || 0}</b><span>Entregadas (semana)</span></div><div><b>${fx(w.sales)}</b><span>Ventas (semana)</span></div><div><b>${fx(w.profit)}</b><span>Ganancia (semana)</span></div></div>
    <form class="card" id="fgcset"><h3>Ajustes</h3>
      <label class="gcterms"><input type="checkbox" name="gc_on" ${s.gc_on ? 'checked' : ''}><b>Gift cards abiertas al público</b></label>
      <p class="small mut">Apagado, solo tú ves la sección (para probar). Ábrela cuando Google apruebe la app.</p>
      <label>Máximo de tarjetas por persona cada semana<input name="gc_user_week" type="number" min="1" max="100" value="${s.gc_user_week || 3}"></label>
      <div class="grid2"><label>Zelle para gift cards (opcional)<input name="gc_zelle_id" maxlength="80" value="${esc(s.gc_zelle_id || '')}" placeholder="correo o teléfono"></label>
      <label>Titular del Zelle<input name="gc_zelle_name" maxlength="80" value="${esc(s.gc_zelle_name || '')}"></label></div>
      <p class="small mut">El Pago Móvil es el mismo de MachiGo (Admin → Tarifas).</p>
      <button class="btn">Guardar ajustes</button></form>`;
  h += `<h3>Por verificar (${pend.length})</h3><div class="list">${pend.map(o => orderAdm(o)).join('') || '<p class="mut">Nada pendiente.</p>'}</div>`;
  h += `<h3 style="margin-top:16px">Catálogo</h3><p class="small mut">El costo solo lo ves tú. "Cupo" es cuántas se venden por semana; se renueva cada lunes.</p>
    <div class="list">${a.products.map(p => g.edit === p.id ? prodForm(p) : `<div class="it"><div class="row between"><span class="row" style="gap:10px"><span aria-hidden="true" style="flex:none;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;font-size:24px;background:${esc(p.color || '#111827')}">${esc(p.emoji || '🎁')}</span><span><b>${esc(p.brand)} ${esc(p.label)}</b><br><span class="small mut">${esc(p.region)} · ${p.active ? 'Visible' : 'Oculta'}</span></span></span>
      <span style="text-align:right"><b>${fx(p.price)}</b><br><span class="small mut">costo ${p.cost != null ? fx(p.cost) : '—'} · gana ${p.cost != null ? fx(p.price - p.cost) : '—'}</span></span></div>
      <p class="small">Esta semana: <b>${p.sold}</b> de ${p.week_limit}</p>
      <div class="row wrap2"><button type="button" class="btn3" data-a="gc-edit" data-v="${p.id}">Editar</button><button type="button" class="btn3" data-a="gc-tog" data-v="${p.id}">${p.active ? 'Ocultar' : 'Mostrar'}</button></div></div>`).join('')}</div>
    ${g.edit === 'new' ? prodForm({}) : '<button type="button" class="btn" data-a="gc-edit" data-v="new" style="margin-top:8px">+ Agregar tarjeta</button>'}`;
  const done = a.orders.filter(o => o.status !== 'pendiente');
  if (done.length) h += `<h3 style="margin-top:16px">Últimos 14 días</h3><div class="list">${done.map(o => `<div class="it small"><div class="row between"><b>${esc(o.ref)} · ${esc(o.brand)} ${esc(o.label)}</b><span>${STATUS[o.status][0]} ${fx(o.price)}</span></div>
      <span class="mut">${esc(o.full_name || o.email || '')} · ${dShort(o.created_at)}${o.note ? ' · ' + esc(o.note) : ''}</span></div>`).join('')}</div>`;
  return h;
}
function orderAdm(o) {
  const pm = o.method === 'pago_movil';
  return `<div class="it"><div class="row between"><b>${esc(o.ref)} · ${esc(o.brand)} ${esc(o.label)} · ${esc(o.region)}</b><b>${fx(o.price)}</b></div>
    <p class="small">${esc(o.full_name || 'Sin nombre')}${o.phone ? ` · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a>` : ''} · ${dShort(o.created_at)}</p>
    <p class="small">${pm ? `📱 Pago Móvil · <b>${bsf(o.price, o.bs_rate)}</b> · referencia termina en <b>${esc(o.pay_last4 || '')}</b>` : `💵 Zelle · <b>${fx(o.price)}</b> · titular <b>${esc(o.pay_holder || '')}</b>`}</p>
    ${g.shots[o.id] ? `<a href="${g.shots[o.id]}" target="_blank" rel="noopener"><img src="${g.shots[o.id]}" alt="Captura del pago" style="max-width:220px;border-radius:12px"></a>` : `<button type="button" class="btn3" data-a="gc-shot" data-v="${o.id}">🖼️ Ver captura</button>`}
    <label class="small" style="margin-top:8px">Código de la tarjeta<input data-gccode="${o.id}" value="${esc(g.codes[o.id] || '')}" maxlength="300" autocomplete="off" placeholder="Pega aquí el código"></label>
    <div class="row wrap2"><button type="button" class="btn3" data-a="gc-deliver" data-v="${o.id}" ${g.aBusy ? 'disabled' : ''}>✅ Pago verificado · entregar código</button>
    <button type="button" class="btn3 danger" data-a="gc-reject" data-v="${o.id}" ${g.aBusy ? 'disabled' : ''}>Rechazar</button></div></div>`;
}
function prodForm(p) {
  const n = p.id == null;
  return `<form class="card" id="fgcprod" data-id="${n ? '' : p.id}"><h3>${n ? 'Nueva tarjeta' : 'Editar tarjeta'}</h3>
    <div class="grid2"><label>Marca<input name="brand" maxlength="40" required value="${esc(p.brand || '')}" placeholder="Netflix, PlayStation, Free Fire…"></label>
    <label>Monto o paquete<input name="label" maxlength="40" required value="${esc(p.label || '')}" placeholder="$10 · 520 diamantes"></label></div>
    <div class="grid2"><label>Región<input name="region" maxlength="30" required value="${esc(p.region || 'USA')}"></label>
    <label>Cupo por semana<input name="week_limit" type="number" min="0" max="10000" required value="${p.week_limit ?? 50}"></label></div>
    <div class="grid2"><label>Precio de venta ($)<input name="price" type="number" min="0.01" step="0.01" required value="${p.price ?? ''}"></label>
    <label>Tu costo ($, solo tú lo ves)<input name="cost" type="number" min="0" step="0.01" value="${p.cost ?? ''}"></label></div>
    <div class="grid2"><label>Emoji<input name="emoji" maxlength="8" value="${esc(p.emoji || '🎁')}"></label>
    <label>Color de la tarjeta<input name="color" type="color" value="${esc(p.color || '#111827')}"></label></div>
    <div class="grid2"><label>Orden<input name="sort" type="number" value="${p.sort ?? 0}"></label><span></span></div>
    <label>Nota para el cliente (opcional)<input name="note" maxlength="200" value="${esc(p.note || '')}" placeholder="Ej.: solo para cuentas de EE. UU."></label>
    <div class="row wrap2"><button class="btn">Guardar</button><button type="button" class="btn3" data-a="gc-edit" data-v="">Cancelar</button>
    ${n ? '' : `<button type="button" class="btn3 danger" data-a="gc-del" data-v="${p.id}">${g.confirm === p.id ? '¿Seguro? Borrar' : 'Borrar'}</button>`}</div></form>`;
}

/* ---------- Eventos ---------- */
panel.addEventListener('input', e => { const id = e.target.dataset && e.target.dataset.gccode; if (id) g.codes[id] = e.target.value; });
panel.addEventListener('change', async e => {
  if (e.target.id !== 'gcfile') return;
  const f = e.target.files && e.target.files[0]; if (!f) return;
  if (!/^image\//.test(f.type)) { toast('Elige una imagen.', 'err'); return; }
  try { g.proof = await toJpeg(f, 1400, false); if (g.proofUrl) URL.revokeObjectURL(g.proofUrl); g.proofUrl = URL.createObjectURL(g.proof); }
  catch (err) { toast('No pudimos leer esa imagen.', 'err'); }
});
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || !/^gc-/.test(b.dataset.a)) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'gc-pick') { const p = g.list.find(x => x.id === +v); if (!p || left(p) <= 0) { toast('Esta tarjeta se agotó esta semana.'); return; } g.sel = p; g.proof = null; g.proofUrl = null; window.scrollTo(0, 0); }
  else if (a === 'gc-back') { g.sel = null; }
  else if (a === 'gc-method') { g.method = v; }
  else if (a === 'gc-mine') { g.showMine = !g.showMine; await load(true); }
  else if (a === 'gc-show') { g.show[v] = true; }
  else if (a === 'gc-edit') { g.edit = v === 'new' ? 'new' : v ? +v : null; g.confirm = null; }
  else if (a === 'gc-tog') {
    const p = g.a.products.find(x => x.id === +v); const { error } = await sb.from('gc_products').update({ active: !p.active }).eq('id', p.id);
    if (error) { toastErr(error); return; } await loadAdmin();
  } else if (a === 'gc-del') {
    if (g.confirm !== +v) { g.confirm = +v; M.render(); return; }
    const { error } = await sb.from('gc_products').delete().eq('id', +v); if (error) { toastErr(error); return; }
    g.edit = null; toast('Tarjeta borrada.'); await loadAdmin();
  } else if (a === 'gc-shot') {
    const o = g.a.orders.find(x => x.id === +v); const { data, error } = await sb.storage.from('gc-proofs').createSignedUrl(o.proof_path, 600);
    if (error) { toastErr(error); return; } g.shots[o.id] = data.signedUrl;
  } else if (a === 'gc-deliver' || a === 'gc-reject') {
    if (g.aBusy) return; g.aBusy = true;
    try {
      const r = a === 'gc-deliver' ? await sb.rpc('admin_gc_deliver', { p_order: +v, p_code: g.codes[v] || '' })
        : await sb.rpc('admin_gc_reject', { p_order: +v, p_note: prompt('Motivo del rechazo (lo verá el cliente):', 'No encontramos el pago. Revisa la referencia.') || '' });
      if (r.error) { toastErr(r.error); return; }
      delete g.codes[v]; toast(a === 'gc-deliver' ? 'Código entregado.' : 'Pedido rechazado.', 'ok'); await loadAdmin();
    } finally { g.aBusy = false; }
  }
  M.render();
});
panel.addEventListener('submit', async e => {
  const id = e.target.id; if (!['fgcbuy', 'fgcset', 'fgcprod'].includes(id)) return;
  e.preventDefault();
  const f = new FormData(e.target);
  if (id === 'fgcbuy') {
    if (g.busy) return;
    if (!g.proof) { toast('Sube la captura del pago.'); return; }
    g.busy = true; M.render();
    try {
      const path = `${uid()}/${Date.now()}.jpg`;
      const up = await sb.storage.from('gc-proofs').upload(path, g.proof, { contentType: 'image/jpeg' });
      if (up.error) { toastErr(up.error); return; }
      const { data, error } = await sb.rpc('gc_buy', { p_product: g.sel.id, p_method: g.method, p_last4: String(f.get('last4') || '').trim() || null, p_holder: String(f.get('holder') || '').trim() || null, p_proof: path });
      if (error) { toastErr(error); return; }
      toast(`Pedido ${data.ref} enviado. Te avisamos aquí cuando verifiquemos el pago.`, 'ok');
      g.sel = null; g.proof = null; g.proofUrl = null; g.showMine = true; await load(true);
    } finally { g.busy = false; M.render(); }
  } else if (id === 'fgcset') {
    const row = { gc_on: f.get('gc_on') === 'on', gc_user_week: Math.round(Number(f.get('gc_user_week')) || 3),
      gc_zelle_id: String(f.get('gc_zelle_id') || '').trim() || null, gc_zelle_name: String(f.get('gc_zelle_name') || '').trim() || null };
    if (row.gc_zelle_id && !row.gc_zelle_name) { toast('Escribe el titular del Zelle.'); return; }
    const { error } = await sb.from('app_settings').update(row).eq('id', 1);
    if (error) { toastErr(error); return; }
    Object.assign(S.settings, row); toast(row.gc_on ? 'Gift cards abiertas al público.' : 'Ajustes guardados (cerradas al público).', 'ok'); M.render();
  } else {
    const num = k => f.get(k) === '' || f.get(k) == null ? null : Number(f.get(k));
    const row = { brand: String(f.get('brand')).trim(), label: String(f.get('label')).trim(), region: String(f.get('region')).trim(), price: num('price'), cost: num('cost'),
      week_limit: Math.round(num('week_limit') ?? 0), emoji: String(f.get('emoji') || '').trim() || null, color: f.get('color') || '#111827', note: String(f.get('note') || '').trim() || null, sort: Math.round(num('sort') ?? 0) };
    if (!(row.price > 0)) { toast('Pon el precio de venta.'); return; }
    const pid = e.target.dataset.id;
    const { error } = pid ? await sb.from('gc_products').update(row).eq('id', +pid) : await sb.from('gc_products').insert(row);
    if (error) { toastErr(error); return; }
    g.edit = null; toast('Tarjeta guardada.', 'ok'); await loadAdmin(); g.loaded = 0; M.render();
  }
});

return { load, html, visible, ADMIN_TABS, loadAdmin, adminHTML };
};
