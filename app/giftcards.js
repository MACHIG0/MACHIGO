// MachiGo · Gift cards: catálogo estilo gamer, compra con captura del pago, "Mis gift cards" y su admin.
// Lo que decide (precios, tasa Binance + extra, horario, cupos, códigos) vive en Supabase:
// gc_catalog, gc_buy, admin_gc, admin_gc_deliver, admin_gc_add_codes, admin_gc_clear_codes y la función gc-rate.
// app.js llama a window.MGC(api) y usa lo que devuelve.
window.MGC = function (M) {
'use strict';
const { S, sb, panel, esc, fx, toast, toastErr, pmBox, zelleBox, toJpeg, uid } = M;
const g = { cat: null, mine: [], loaded: 0, sel: null, method: 'pago_movil', proof: null, proofUrl: null, busy: false, show: {}, showMine: false,
  a: null, aBusy: false, edit: null, codes: {}, shots: {}, img: null, imgUrl: null, confirm: null };
const ADMIN_TABS = [['gc', '🎁 Gift Cards']];
const isAdm = () => !!(S.profile && S.profile.role === 'admin');
const st = () => S.settings || {};
const visible = () => !!(st().gc_on || isAdm());
const bs = n => 'Bs ' + Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const h12 = t => { if (!t) return ''; const [hh, mm] = t.split(':').map(Number); return `${(hh % 12) || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`; };
const dShort = iso => new Date(iso).toLocaleString('es-VE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const STATUS = { pendiente: ['⏳', 'Verificando tu pago'], entregado: ['✅', 'Entregada'], rechazado: ['❌', 'Rechazado'] };
const TERMS_KEY = 'mg_gc_terms_v2';
const termsOk = () => { try { return localStorage.getItem(TERMS_KEY) === '1'; } catch (e) { return false; } };
const regionTxt = r => r === 'Venezuela' ? '🇻🇪 Venezuela' : r === 'Global' ? '🌎 Global' : '🇺🇸 USA';
const SNOW = Array.from({ length: 18 }, (_, i) => `<i style="left:${(i * 53) % 100}%;animation-delay:${-((i * 0.73) % 6).toFixed(2)}s;animation-duration:${5 + (i % 4)}s"></i>`).join('');

/* ---------- Datos ---------- */
async function refreshRate() { try { await sb.functions.invoke('gc-rate', { body: {} }); } catch (e) { /* si Binance no responde, queda la última tasa */ } }
async function load(force) {
  if (!S.session) return;
  if (!force && Date.now() - g.loaded < 30000) return;
  await refreshRate();
  const [c, o] = await Promise.all([
    sb.rpc('gc_catalog'),
    sb.from('gc_orders').select('id, ref, product_id, brand, label, region, price, amount_bs, method, status, code, note, created_at').order('created_at', { ascending: false }).limit(50)
  ]);
  if (c.error) toastErr(c.error);
  g.cat = c.data || { products: [] }; g.mine = o.data || []; g.loaded = Date.now();
  if (g.sel) g.sel = g.cat.products.find(p => p.id === g.sel.id) || null;
}

/* ---------- Cliente ---------- */
function cardArt(p, big) {
  return `<div class="gcart${big ? ' big' : ''}${p.image_url ? ' photo' : ''}" style="--gc:${esc(p.color || '#111827')}">
    ${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.brand)} ${esc(p.label)}" loading="lazy">` : `<span class="gce" aria-hidden="true">${esc(p.emoji || '🎁')}</span>`}
    <span class="gctx"><b>${esc(p.brand)}</b><i>${esc(p.label)}</i><small>${regionTxt(p.region)}</small></span></div>`;
}
function head(cat) {
  return `<div class="gchero"><div class="gclights" aria-hidden="true">${'<i></i>'.repeat(14)}</div>
    <p class="gckick">🎄 MachiGo · Player 1</p><h2 class="gctitle" data-t="GIFT CARDS">GIFT CARDS</h2>
    <p class="gcsub">Juegos, streaming y más. Pagas en bolívares y tu código llega aquí mismo.</p>
    <div class="gcbadges"><span>⏱️ Llega en ${esc(cat.eta || '15 a 20 minutos')}</span><span>🕗 Hasta las ${h12(cat.closes || '20:00')}</span><span>📱 Pago Móvil${st().gc_zelle_id ? ' · Zelle' : ''}</span></div></div>`;
}
function html() {
  if (!visible()) return '<p class="mut">Muy pronto.</p>';
  const cat = g.cat || { products: [], eta: '15 a 20 minutos' };
  let h = `<div class="gcx"><div class="gcsnow" aria-hidden="true">${SNOW}</div>`;
  if (!st().gc_on) h += '<p class="gcnote">🔒 Solo tú ves esta sección. Ábrela en Admin → 🎁 Gift Cards.</p>';
  if (!termsOk()) return h + head(cat) + gateHTML(cat) + '</div>';
  if (g.sel) return h + buyHTML(cat) + '</div>';
  h += head(cat);
  h += '<p class="gcnote" style="margin-top:8px">🌎 Nuestras tarjetas son de región <b>Estados Unidos (USA)</b>; las de <b>Venezuela</b> o <b>Global</b> están marcadas. Tu cuenta debe ser de la misma región.</p>';
  if (g.cat && !cat.open) h += `<div class="gcclosed">🌙 <b>Tienda cerrada.</b> Abrimos todos los días de ${h12(cat.opens)} a ${h12(cat.closes)}. Puedes ver el catálogo.</div>`;
  const pend = g.mine.filter(o => o.status === 'pendiente').length;
  if (g.mine.length) h += `<button type="button" class="gcbtn2" data-a="gc-mine">🧾 Mis gift cards${pend ? ` · <b>${pend} en verificación</b>` : ` · ${g.mine.length}`}</button>`;
  if (g.showMine) h += mineHTML();
  const brands = [...new Set(cat.products.map(p => p.brand))];
  h += brands.map(b => `<h3 class="gcbrand">▸ ${esc(b)}</h3><div class="gcgrid">${cat.products.filter(p => p.brand === b).map(p => {
    const out = p.left <= 0;
    return `<button type="button" class="gcitem${out ? ' out' : ''}" data-a="gc-pick" data-v="${p.id}" ${out ? 'aria-disabled="true"' : ''}>${cardArt(p)}
      <span class="gcp"><b>${bs(p.price_bs)}</b></span>
      <span class="gcleft ${out ? 'out' : p.left <= 5 ? 'low' : ''}">${out ? 'AGOTADA' : p.left <= 5 ? `¡QUEDAN ${p.left}!` : 'DISPONIBLE'}</span></button>`;
  }).join('')}</div>`).join('') || (g.cat ? '<p class="gcsub">Muy pronto tendremos tarjetas aquí. 🎮</p>' : '<p class="gcsub">Cargando…</p>');
  return h + termsHTML(cat) + '</div>';
}
function gateHTML(cat) {
  return `<form class="gcpanel" id="fgcterms"><h3>▶ Antes de entrar</h3>
    <p class="small">Lee y acepta las condiciones para ver las tarjetas:</p>${termsList(cat)}
    <label class="gcterms"><input type="checkbox" name="ok" required><span class="small">Leí y acepto los términos y condiciones de las gift cards. Entiendo que las tarjetas son de región <b>Estados Unidos (USA)</b> (o Venezuela / Global si lo dice), que revisar mi cuenta es mi responsabilidad y que un código entregado no tiene devolución.</span></label>
    <button class="gcbtn">Acepto · continuar</button></form>`;
}
function termsList(cat) {
  const eta = esc((cat && cat.eta) || '15 a 20 minutos'), op = h12((cat && cat.opens) || '08:00'), cl = h12((cat && cat.closes) || '20:00');
  return `<div class="gcul-wrap"><p class="gcsec">1. Qué vendemos</p><ul class="gcul">
    <li>MachiGo revende tarjetas de regalo (gift cards) originales que compramos en Binance. <b>No somos Garena, Netflix, Roblox ni Google</b>, ni tenemos relación con ellos. Las marcas e imágenes son de sus dueños y se usan solo como referencia.</li>
    <li>Cada plataforma tiene sus propias reglas y puede cambiar precios, planes o condiciones. MachiGo no responde por esos cambios ni por cuentas suspendidas o bloqueadas por la plataforma.</li></ul>
    <p class="gcsec">2. Región</p><ul class="gcul">
    <li>Las tarjetas son de región <b>Estados Unidos (USA)</b>, salvo las marcadas 🇻🇪 Venezuela o 🌎 Global (sirven en cualquier país). Las de región USA solo funcionan en cuentas de esa región.</li>
    <li>Revisar que tu cuenta sea compatible <b>es tu responsabilidad antes de pagar</b>. Un código que no puedas canjear por ser de otra región no tiene devolución.</li></ul>
    <p class="gcsec">3. Cómo usar cada tarjeta</p><ul class="gcul">
    <li><b>Free Fire:</b> los diamantes se canjean con tu ID de jugador en la página oficial de canje de Garena. Revisa bien tu ID: si canjeas en otra cuenta, no se puede revertir.</li>
    <li><b>Netflix:</b> el código agrega saldo a tu cuenta; no es una suscripción por sí solo. Si tu plan cuesta más que el saldo, la plataforma cobra la diferencia a tu método de pago.</li>
    <li><b>Roblox:</b> el código se canjea en roblox.com/redeem y suma Robux o saldo a la cuenta que tenga la sesión abierta. Revisa que sea la cuenta correcta: lo canjeado no se puede pasar a otra cuenta.</li>
    <li><b>Google Play (USA):</b> solo se canjea en cuentas de Google con país <b>Estados Unidos</b> en Google Play. En una cuenta de Venezuela u otro país no funciona y no tiene devolución.</li></ul>
    <p class="gcsec">4. Pago y precio</p><ul class="gcul">
    <li>El precio en bolívares sigue la tasa del día y se actualiza solo. Paga el monto exacto que ves al comprar, desde una cuenta tuya o de alguien que te autorizó.</li>
    <li>Si el pago no llega, está incompleto o los datos no coinciden, el pedido se rechaza. Lo que sí haya llegado se devuelve a la misma cuenta de origen.</li>
    <li>Pagos falsos, reversados o con datos de otra persona sin permiso anulan el pedido y pueden bloquear tu cuenta de MachiGo. Podemos pedirte verificar tu identidad.</li></ul>
    <p class="gcsec">5. Entrega</p><ul class="gcul">
    <li>Verificamos cada pago a mano y te entregamos el código aquí en la app en ${eta}, de ${op} a ${cl}. Si pagas cerca del cierre, llega al abrir.</li>
    <li>Puede tardar más por fallas del banco, de Binance o de internet. Si no conseguimos tu tarjeta, <b>te devolvemos el 100&nbsp;% de lo que pagaste</b>.</li></ul>
    <p class="gcsec">6. Tu código</p><ul class="gcul">
    <li>Cuando te entregamos el código, la venta es final: <b>no tiene cambio ni devolución</b>.</li>
    <li>Guárdalo y no lo compartas. <b>MachiGo nunca te pedirá tu código.</b> No respondemos por códigos que compartas, pierdas o te quiten con engaños.</li>
    <li>Si un código no funciona, avísanos <b>en las 24 horas</b> siguientes con tu número de pedido y una captura del error. Lo revisamos con el proveedor; si confirma la falla, te damos otro código o te devolvemos el dinero. Un código que ya fue canjeado no se repone.</li></ul>
    <p class="gcsec">7. Otras condiciones</p><ul class="gcul">
    <li>Hay un límite de tarjetas por persona cada semana. Podemos rechazar pedidos sospechosos.</li>
    <li>Si eres menor de edad, compra con permiso de tu representante.</li>
    <li>Podemos cambiar estos términos; los nuevos se te muestran para aceptarlos antes de tu próxima compra.</li></ul></div>`;
}
function termsHTML(cat) {
  return `<details class="gcterms-box"><summary>📜 Términos de las gift cards</summary>${termsList(cat)}</details>`;
}
function buyHTML(cat) {
  const p = g.sel, s = st(), zOk = !!s.gc_zelle_id;
  if (!zOk) g.method = 'pago_movil';
  const pm = g.method === 'pago_movil', open = cat.open !== false;
  const box = pm
    ? (s.mg_pm_phone ? pmBox('Paga por Pago Móvil a MachiGo', { bank: s.mg_pm_bank, phone: s.mg_pm_phone, id: s.mg_pm_id }, p.price, cat.rate, s.mg_pm_name ? `<p class="mut small">Titular: ${esc(s.mg_pm_name)}</p>` : '') : '<p class="bad">Falta configurar el Pago Móvil de MachiGo.</p>')
    : zelleBox('Paga por Zelle', { id: s.gc_zelle_id, name: s.gc_zelle_name || '' }, p.price);
  return `<button type="button" class="gcbtn2" data-a="gc-back">← Volver al catálogo</button>
    <div class="gcpanel">${cardArt(p, true)}
      <div class="row between" style="margin-top:12px"><b>${esc(p.brand)} ${esc(p.label)} · ${esc(p.region)}</b><b class="gcneon">${pm ? bs(p.price_bs) : fx(p.price)}</b></div>
      ${p.note ? `<p class="small">${esc(p.note)}</p>` : ''}
      <p class="small">⚠️ Tarjeta de la región <b>${esc(p.region)}</b>. Verifica que tu cuenta sea de esa región.</p>
      <p class="small">⏱️ Tu código llega en <b>${esc(cat.eta)}</b> después de verificar el pago.</p></div>
    ${open ? '' : `<div class="gcclosed">🌙 La tienda está cerrada. Abrimos de ${h12(cat.opens)} a ${h12(cat.closes)}. No pagues todavía.</div>`}
    <div class="gcpanel"><h3>1 · Paga</h3>
      ${zOk ? `<div class="chips"><button type="button" class="chip" data-a="gc-method" data-v="pago_movil" aria-pressed="${pm}">📱 Pago Móvil</button><button type="button" class="chip" data-a="gc-method" data-v="zelle" aria-pressed="${!pm}">💵 Zelle</button></div>` : ''}
      ${box}</div>
    <form class="gcpanel" id="fgcbuy"><h3>2 · Confirma tu pago</h3>
      ${pm ? '<label>Últimos 4 números de la referencia<input name="last4" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="1234" autocomplete="off"></label>'
           : '<label>Nombre del titular del Zelle<input name="holder" maxlength="80" required placeholder="Como aparece en Zelle" autocomplete="off"></label>'}
      <label><span>Captura del pago <b class="bad">*</b></span><input id="gcfile" type="file" accept="image/*" required></label>
      ${g.proofUrl ? `<img src="${g.proofUrl}" alt="Captura del pago" style="max-width:160px;border-radius:12px;margin-top:6px">` : ''}
      <label class="gcterms"><input type="checkbox" name="terms" required><span class="small">Revisé que mi cuenta sea de la región correcta y acepto los términos: el código entregado no tiene devolución.</span></label>
      <button class="gcbtn" ${g.busy || !open ? 'disabled' : ''}>${g.busy ? 'Enviando…' : open ? '▶ Enviar para verificar' : 'Tienda cerrada'}</button></form>${termsHTML(cat)}`;
}
// Mini tutorial de dónde canjear cada tarjeta
const lnk = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
function howTo(brand) {
  const b = String(brand || '').toLowerCase();
  if (b.includes('netflix')) return { t: 'Cómo usar tu Netflix', s: [
    `Copia tu código con el botón de arriba.`,
    `Entra a ${lnk('https://www.netflix.com/redeem', 'netflix.com/redeem')} desde el navegador (no desde la app) e inicia sesión con tu cuenta de Netflix.`,
    `Pega el código y toca <b>Canjear</b>. El saldo se suma a tu cuenta y Netflix lo usa para pagar tu plan cada mes.`],
    n: 'Tu cuenta debe ser de Estados Unidos. Si pagas Netflix por Apple o Google Play, el código no se puede aplicar.' };
  if (b.includes('disney')) return { t: 'Cómo usar tu Disney+', s: [
    `Copia tu código con el botón de arriba.`,
    `Entra a ${lnk('https://www.disneyplus.com/redeem', 'disneyplus.com/redeem')} desde el navegador e inicia sesión (o crea tu cuenta).`,
    `Pega el código en <b>Enter Code</b> y sigue los pasos para activar tu plan.`],
    n: `Si tu código trae número y PIN de seguridad, canjéalo en ${lnk('https://www.disneyplus.com/gift', 'disneyplus.com/gift')}. Tu cuenta debe ser de Estados Unidos.` };
  if (b.includes('google')) return { t: 'Cómo usar tu Google Play', s: [
    `Copia tu código con el botón de arriba.`,
    `Entra a ${lnk('https://play.google.com/redeem', 'play.google.com/redeem')} o abre Play Store → tu foto → <b>Pagos y suscripciones</b> → <b>Canjear código</b>.`,
    `Pega el código y confirma. El saldo queda en tu cuenta de Google Play.`],
    n: 'Tu cuenta de Google Play debe ser de Estados Unidos. En cuentas de Venezuela u otro país el código no funciona.' };
  if (b.includes('roblox')) return { t: 'Cómo usar tu Roblox', s: [
    `Copia tu código con el botón de arriba.`,
    `Entra a ${lnk('https://www.roblox.com/redeem', 'roblox.com/redeem')} desde el navegador (no desde la app) e inicia sesión con la cuenta del jugador.`,
    `Pega el código y toca <b>Canjear</b>. Luego puedes usar el saldo para comprar Robux.`],
    n: 'Fíjate en qué cuenta tienes la sesión abierta: lo canjeado no se puede pasar a otra cuenta.' };
  if (b.includes('free fire')) return { t: 'Cómo cargar tus diamantes', s: [
    `Copia tu código (PIN) con el botón de arriba.`,
    `Entra a ${lnk('https://shop2game.com', 'shop2game.com')} desde el navegador y elige <b>Free Fire</b>.`,
    `Inicia sesión con tu <b>ID de jugador</b> (lo ves en tu perfil dentro del juego).`,
    `Elige pagar con tarjeta o voucher de Garena, pega el código y confirma. Los diamantes llegan a tu cuenta en minutos.`],
    n: 'Revisa bien tu ID antes de confirmar: si los cargas en otra cuenta no se pueden devolver.' };
  return { t: 'Cómo usar tu tarjeta', s: [`Copia tu código con el botón de arriba.`, `Entra a la página oficial de ${esc(brand)}, inicia sesión y busca la opción <b>Canjear código</b> (Redeem).`, `Pega el código y confirma.`], n: '' };
}
function howHTML(brand) {
  const h = howTo(brand);
  return `<details class="gchow" open><summary>📖 ${h.t}</summary><ol>${h.s.map(x => `<li>${x}</li>`).join('')}</ol>${h.n ? `<p class="small">⚠️ ${h.n}</p>` : ''}<p class="small">¿No te funciona? Escríbenos en las 24 horas siguientes con tu pedido y una captura del error.</p></details>`;
}
function codeCard(o) {
  const p = (g.cat && g.cat.products.find(x => x.id === o.product_id)) || {};
  const shown = g.show[o.id];
  return `<div class="gccode" style="--gc:${esc(p.color || '#7c3aed')}">
    ${p.image_url ? `<img src="${esc(p.image_url)}" alt="">` : ''}<div class="gccode-in">
    <p class="gckick">🎁 TU GIFT CARD · ${esc(o.brand)} ${esc(o.label)} · ${regionTxt(o.region)}</p>
    <div class="gccode-n" aria-live="polite">${shown ? esc(o.code) : '•••• •••• ••••'}</div>
    <p class="gcwarn">🔒 Este es tu código. <b>No lo compartas con nadie.</b> MachiGo nunca te lo va a pedir.</p>
    <div class="row wrap2">${shown ? `<button type="button" class="copy" data-a="copy" data-v="${esc(o.code)}" aria-label="Copiar código">Copiar código</button>` : `<button type="button" class="gcbtn2" data-a="gc-show" data-v="${o.id}" style="margin:0">👀 Toca para ver tu código</button>`}</div>
    ${howHTML(o.brand)}
    <p class="small">Pedido ${esc(o.ref || '')}</p></div></div>`;
}
function mineHTML() {
  return `<div class="list" style="margin-bottom:12px">${g.mine.map(o => {
    const [ic, tx] = STATUS[o.status] || ['', o.status];
    return `<div class="it"><div class="row between"><b>${esc(o.brand)} ${esc(o.label)} · ${esc(o.region)}</b><span class="badge ${o.status === 'entregado' ? '' : 'w'}">${ic} ${tx}</span></div>
      <p class="small mut">Pedido ${esc(o.ref || '')} · ${o.method === 'zelle' ? fx(o.price) : bs(o.amount_bs)} · ${dShort(o.created_at)}</p>
      ${o.status === 'entregado' && o.code ? codeCard(o) : ''}
      ${o.status === 'rechazado' && o.note ? `<p class="small bad">${esc(o.note)}</p>` : ''}
      ${o.status === 'pendiente' ? `<p class="small">Estamos verificando tu pago. Tu código aparece aquí en ${esc((g.cat && g.cat.eta) || '15 a 20 minutos')}.</p>` : ''}</div>`;
  }).join('')}</div>`;
}

/* ---------- Admin ---------- */
async function loadAdmin() {
  await refreshRate();
  const [r, s] = await Promise.all([sb.rpc('admin_gc'), sb.from('app_settings').select('*').eq('id', 1).maybeSingle()]);
  if (r.error) { toastErr(r.error); g.a = { products: [], orders: [], week: {} }; } else g.a = r.data;
  if (s.data) S.settings = s.data;
}
function adminHTML() {
  if (!isAdm()) return '<p class="mut">Solo el administrador maneja las gift cards.</p>';
  const a = g.a || { products: [], orders: [], week: {} }, s = st(), w = a.week || {};
  const pend = a.orders.filter(o => o.status === 'pendiente');
  const low = [];
  let h = `<h2>🎁 Gift Cards</h2>
    <div class="stats s4"><div><b>${pend.length}</b><span>Por verificar</span></div><div><b>${w.n || 0}</b><span>Entregadas (semana)</span></div><div><b>${fx(w.sales)}</b><span>Ventas (semana)</span></div><div><b>${fx(w.profit)}</b><span>Ganancia (semana)</span></div></div>
    ${low.length ? `<p class="note small">⚠️ Quedan pocos códigos de: ${low.map(p => `<b>${esc(p.brand)} ${esc(p.label)}</b> (${p.codes})`).join(', ')}. Compra más y cárgalos abajo.</p>` : ''}`;
  h += `<h3>Por verificar (${pend.length})</h3><p class="small mut">1) Revisa que el pago llegó. 2) Compra la tarjeta en Binance. 3) Pega el código y toca "Pago verificado": al cliente le aparece su tarjeta con el código.</p>
    <div class="list">${pend.map(orderAdm).join('') || '<p class="mut">Nada pendiente.</p>'}</div>`;
  h += `<form class="card" id="fgcset" style="margin-top:14px"><h3>Precios y tienda</h3>
      <p class="small">Tasa Binance P2P: <b>${s.gc_binance_rate ? bs(s.gc_binance_rate) : '—'}</b>${s.gc_rate_at ? ` · ${dShort(s.gc_rate_at)}` : ''} → tasa de las gift cards: <b>${bs(a.rate)}</b> por $</p>
      <p class="small mut">Se actualiza sola cada 15 minutos cuando alguien abre la sección. Nunca queda por debajo de la tasa de la app.</p>
      <div class="grid2"><label>Comisión sobre tu costo (%)<input name="gc_margin_pct" type="number" min="0" max="200" step="0.5" value="${s.gc_margin_pct ?? 10}"></label>
      <label>Extra sobre la tasa Binance (%)<input name="gc_rate_pct" type="number" min="0" max="50" step="0.5" value="${s.gc_rate_pct ?? 3}"></label></div>
      <div class="grid2"><label>Abre<input name="gc_open" type="time" value="${esc((s.gc_open || '08:00').slice(0, 5))}"></label><label>Cierra<input name="gc_close" type="time" value="${esc((s.gc_close || '20:00').slice(0, 5))}"></label></div>
      <div class="grid2"><label>Tiempo de entrega (texto)<input name="gc_eta" maxlength="40" value="${esc(s.gc_eta || '15 a 20 minutos')}"></label>
      <label>Máximo por persona cada semana<input name="gc_user_week" type="number" min="1" max="100" value="${s.gc_user_week || 3}"></label></div>
      <div class="grid2"><label>Zelle (opcional)<input name="gc_zelle_id" maxlength="80" value="${esc(s.gc_zelle_id || '')}" placeholder="correo o teléfono"></label>
      <label>Titular del Zelle<input name="gc_zelle_name" maxlength="80" value="${esc(s.gc_zelle_name || '')}"></label></div>
      <label class="gcterms"><input type="checkbox" name="gc_on" ${s.gc_on ? 'checked' : ''}><b>Gift cards abiertas al público</b></label>
      <p class="small mut">Apagado, solo tú ves la sección. Ábrela cuando Google apruebe la app. Ahora la tienda está <b>${a.open ? 'en horario' : 'fuera de horario'}</b>.</p>
      <div class="row wrap2"><button class="btn">Guardar</button><button type="button" class="btn3" data-a="gc-announce">📣 Anunciar con flyer al entrar</button></div></form>`;
  h += `<h3 style="margin-top:16px">Catálogo · ${a.products.filter(p => p.active).length} de 50</h3><p class="small mut">Pon tu costo en $ y la app calcula el precio con tu comisión. El costo solo lo ves tú.</p>
    <div class="list">${a.products.map(p => g.edit === p.id ? prodForm(p) : prodRow(p, a.rate)).join('')}</div>
    ${g.edit === 'new' ? prodForm({}) : '<button type="button" class="btn" data-a="gc-edit" data-v="new" style="margin-top:8px">+ Agregar tarjeta</button>'}`;
  const done = a.orders.filter(o => o.status !== 'pendiente');
  if (done.length) h += `<h3 style="margin-top:16px">Últimos 14 días</h3><div class="list">${done.map(o => `<div class="it small"><div class="row between"><b>${esc(o.ref)} · ${esc(o.brand)} ${esc(o.label)}</b><span>${STATUS[o.status][0]} ${fx(o.price)}</span></div>
      <span class="mut">${esc(o.full_name || o.email || '')} · ${dShort(o.created_at)}${o.note ? ' · ' + esc(o.note) : ''}</span></div>`).join('')}</div>`;
  return h;
}
function prodRow(p, rate) {
  return `<div class="it"><div class="row between"><span class="row" style="gap:10px">${p.image_url ? `<img src="${esc(p.image_url)}" alt="" style="width:52px;height:52px;border-radius:12px;object-fit:cover;flex:none">` : `<span aria-hidden="true" style="flex:none;width:52px;height:52px;border-radius:12px;display:grid;place-items:center;font-size:26px;background:${esc(p.color || '#111827')}">${esc(p.emoji || '🎁')}</span>`}
      <span><b>${esc(p.brand)} ${esc(p.label)}</b><br><span class="small mut">${esc(p.region)} · ${p.active ? 'Visible' : 'Oculta'}</span></span></span>
      <span style="text-align:right">${p.eff_price == null ? '<b class="bad">Falta tu costo</b><br><span class="small mut">toca Editar</span>' : `<b>${fx(p.eff_price)}</b>`}${p.eff_price == null ? '' : `<br><span class="small ${p.fixed_bs != null ? '' : 'mut'}">${bs(p.eff_bs != null ? p.eff_bs : p.eff_price * (rate || 0))}${p.fixed_bs != null ? (+p.eff_bs === +p.fixed_bs ? ' · fijo' : ' · <b class="bad">fijo pausado (bajo tu costo)</b>') : ''}</span><br><span class="small mut">costo ${p.cost != null ? fx(p.cost) : '—'} · ganas ${p.cost != null ? fx(p.eff_price - p.cost) : '—'}</span>`}</span></div>
    <p class="small">🔑 Códigos listos: <b class="${p.codes < 3 ? 'bad' : ''}">${p.codes}</b> · vendidas esta semana: ${p.sold} de ${p.week_limit} · a la venta ahora: ${p.left_now}</p>
    <label class="small">Cargar códigos (uno por línea)<textarea data-gccodes="${p.id}" rows="2" placeholder="XXXX-XXXX-XXXX">${esc(g.codes['p' + p.id] || '')}</textarea></label>
    <div class="row wrap2"><button type="button" class="btn3" data-a="gc-addcodes" data-v="${p.id}">➕ Guardar códigos</button><button type="button" class="btn3" data-a="gc-edit" data-v="${p.id}">Editar</button><button type="button" class="btn3" data-a="gc-tog" data-v="${p.id}">${p.active ? 'Ocultar' : 'Mostrar'}</button>
    ${p.codes ? `<button type="button" class="btn3 danger" data-a="gc-clear" data-v="${p.id}">${g.confirm === 'c' + p.id ? '¿Seguro? Quitar' : 'Quitar códigos sin usar'}</button>` : ''}</div></div>`;
}
function orderAdm(o) {
  const pm = o.method === 'pago_movil';
  const prod = (g.a.products || []).find(p => p.id === o.product_id);
  return `<div class="it"><div class="row between"><b>${esc(o.ref)} · ${esc(o.brand)} ${esc(o.label)} · ${esc(o.region)}</b><b>${pm ? bs(o.amount_bs) : fx(o.price)}</b></div>
    <p class="small">${esc(o.full_name || 'Sin nombre')}${o.phone ? ` · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a>` : ''} · ${dShort(o.created_at)}</p>
    <p class="small">${pm ? `📱 Pago Móvil · debe llegar <b>${bs(o.amount_bs)}</b> · referencia termina en <b>${esc(o.pay_last4 || '')}</b>` : `💵 Zelle · <b>${fx(o.price)}</b> · titular <b>${esc(o.pay_holder || '')}</b>`}</p>
    ${g.shots[o.id] ? `<a href="${g.shots[o.id]}" target="_blank" rel="noopener"><img src="${g.shots[o.id]}" alt="Captura del pago" style="max-width:220px;border-radius:12px"></a>` : `<button type="button" class="btn3" data-a="gc-shot" data-v="${o.id}">🖼️ Ver captura</button>`}
    <p class="small">${prod && prod.codes ? `🔑 Tienes ${prod.codes} código(s) guardados: si no pegas uno, se entrega el siguiente guardado.` : '🛒 Compra esta tarjeta en Binance y pega el código aquí:'}</p>
    ${`<input data-gccode="${o.id}" value="${esc(g.codes[o.id] || '')}" maxlength="300" autocomplete="off" placeholder="Pega aquí el código" aria-label="Código de la tarjeta">`}
    <div class="row wrap2"><button type="button" class="btn" data-a="gc-deliver" data-v="${o.id}" ${g.aBusy ? 'disabled' : ''}>✅ Pago verificado</button>
    <button type="button" class="btn3 danger" data-a="gc-reject" data-v="${o.id}" ${g.aBusy ? 'disabled' : ''}>Rechazar</button></div></div>`;
}
function prodForm(p) {
  const n = p.id == null;
  return `<form class="card" id="fgcprod" data-id="${n ? '' : p.id}"><h3>${n ? 'Nueva tarjeta' : 'Editar tarjeta'}</h3>
    <div class="grid2"><label>Marca<input name="brand" maxlength="40" required value="${esc(p.brand || '')}" placeholder="Netflix, PlayStation, Free Fire…"></label>
    <label>Monto o paquete<input name="label" maxlength="40" required value="${esc(p.label || '')}" placeholder="$15 · 520 diamantes"></label></div>
    <div class="grid2"><label>Región<select name="region">${[['USA', '🇺🇸 Estados Unidos (USA)'], ['Venezuela', '🇻🇪 Venezuela'], ['Global', '🌎 Global (cualquier país)']].map(([k, n]) => `<option value="${k}" ${(p.region || 'USA') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Cupo por semana<input name="week_limit" type="number" min="0" max="10000" required value="${p.week_limit ?? 50}"></label></div>
    <div class="grid2"><label>Tu costo en $ (precio en Binance hoy)<input name="cost" type="number" min="0" step="0.01" required value="${p.cost ?? ''}"></label>
    <label>Precio fijo en $ (opcional)<input name="price" type="number" min="0.01" step="0.01" value="${p.price ?? ''}" placeholder="vacío = costo + comisión"></label></div>
    <label>Precio fijo en Bs (opcional)<input name="fixed_bs" type="number" min="1" step="0.01" value="${p.fixed_bs ?? ''}" placeholder="vacío = sigue la tasa del día"></label>
    <p class="mut small">Si pones un precio en Bs, se cobra ese monto exacto. Si la tasa sube tanto que queda por debajo de tu costo, la app vuelve sola al precio con la tasa para que no pierdas.</p>
    <label>Foto real de la tarjeta (recomendado)<input id="gcimg" type="file" accept="image/*"></label>
    ${g.imgUrl || p.image_url ? `<img src="${esc(g.imgUrl || p.image_url)}" alt="" style="max-width:180px;border-radius:12px;margin:4px 0">` : ''}
    <div class="grid2"><label>Emoji (si no hay foto)<input name="emoji" maxlength="8" value="${esc(p.emoji || '🎁')}"></label>
    <label>Color<input name="color" type="color" value="${esc(p.color || '#111827')}"></label></div>
    <div class="grid2"><label>Orden<input name="sort" type="number" value="${p.sort ?? 0}"></label><span></span></div>
    <label>Nota para el cliente (opcional)<input name="note" maxlength="200" value="${esc(p.note || '')}" placeholder="Ej.: solo para cuentas de EE. UU."></label>
    <div class="row wrap2"><button class="btn">Guardar</button><button type="button" class="btn3" data-a="gc-edit" data-v="">Cancelar</button>
    ${n ? '' : `<button type="button" class="btn3 danger" data-a="gc-del" data-v="${p.id}">${g.confirm === p.id ? '¿Seguro? Borrar' : 'Borrar'}</button>`}</div></form>`;
}

/* ---------- Eventos ---------- */
panel.addEventListener('input', e => {
  const d = e.target.dataset || {};
  if (d.gccode) g.codes[d.gccode] = e.target.value;
  if (d.gccodes) g.codes['p' + d.gccodes] = e.target.value;
});
panel.addEventListener('change', async e => {
  const id = e.target.id; if (id !== 'gcfile' && id !== 'gcimg') return;
  const f = e.target.files && e.target.files[0]; if (!f) return;
  if (!/^image\//.test(f.type)) { toast('Elige una imagen.', 'err'); return; }
  try {
    const blob = await toJpeg(f, id === 'gcimg' ? 900 : 1400, false), url = URL.createObjectURL(blob);
    if (id === 'gcfile') { g.proof = blob; g.proofUrl = url; } else { g.img = blob; g.imgUrl = url; }
  } catch (err) { toast('No pudimos leer esa imagen.', 'err'); }
});
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || !/^gc-/.test(b.dataset.a)) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'gc-pick') {
    const p = g.cat && g.cat.products.find(x => x.id === +v); if (!p || p.left <= 0) { toast('Esta tarjeta se agotó por ahora.'); return; }
    g.sel = p; g.proof = null; g.proofUrl = null; window.scrollTo(0, 0);
  } else if (a === 'gc-back') { g.sel = null; }
  else if (a === 'gc-method') { g.method = v; }
  else if (a === 'gc-mine') { g.showMine = !g.showMine; await load(true); }
  else if (a === 'gc-show') { g.show[v] = true; }
  else if (a === 'gc-edit') { g.edit = v === 'new' ? 'new' : v ? +v : null; g.confirm = null; g.img = null; g.imgUrl = null; }
  else if (a === 'gc-tog') {
    const p = g.a.products.find(x => x.id === +v); if (!p.active && p.eff_price == null) { toast('Primero pon tu costo (toca Editar).'); return; }
    const { error } = await sb.from('gc_products').update({ active: !p.active }).eq('id', p.id);
    if (error) { toastErr(error); return; } await loadAdmin();
  } else if (a === 'gc-del') {
    if (g.confirm !== +v) { g.confirm = +v; M.render(); return; }
    const { error } = await sb.from('gc_products').delete().eq('id', +v); if (error) { toastErr(error); return; }
    g.edit = null; toast('Tarjeta borrada.'); await loadAdmin();
  } else if (a === 'gc-addcodes') {
    const txt = g.codes['p' + v] || ''; if (!txt.trim()) { toast('Pega los códigos, uno por línea.'); return; }
    const { data, error } = await sb.rpc('admin_gc_add_codes', { p_product: +v, p_codes: txt }); if (error) { toastErr(error); return; }
    delete g.codes['p' + v]; toast(`${data} código(s) guardado(s).`, 'ok'); await loadAdmin();
  } else if (a === 'gc-clear') {
    if (g.confirm !== 'c' + v) { g.confirm = 'c' + v; M.render(); return; }
    const { data, error } = await sb.rpc('admin_gc_clear_codes', { p_product: +v }); if (error) { toastErr(error); return; }
    g.confirm = null; toast(`${data} código(s) quitado(s).`); await loadAdmin();
  } else if (a === 'gc-shot') {
    const o = g.a.orders.find(x => x.id === +v); const { data, error } = await sb.storage.from('gc-proofs').createSignedUrl(o.proof_path, 600);
    if (error) { toastErr(error); return; } g.shots[o.id] = data.signedUrl;
  } else if (a === 'gc-deliver' || a === 'gc-reject') {
    if (g.aBusy) return;
    if (a === 'gc-deliver' && !(g.codes[v] || '').trim()) { const o = g.a.orders.find(x => x.id === +v), pr = o && g.a.products.find(p => p.id === o.product_id); if (!pr || !pr.codes) { toast('Pega el código que compraste en Binance.'); return; } }
    const note = a === 'gc-reject' ? prompt('Motivo del rechazo (lo verá el cliente):', 'No encontramos el pago. Revisa la referencia.') : null;
    if (a === 'gc-reject' && note === null) return;
    g.aBusy = true;
    try {
      const r = a === 'gc-deliver' ? await sb.rpc('admin_gc_deliver', { p_order: +v, p_code: g.codes[v] || null }) : await sb.rpc('admin_gc_reject', { p_order: +v, p_note: note });
      if (r.error) { toastErr(r.error); return; }
      delete g.codes[v]; toast(a === 'gc-deliver' ? 'Código entregado al cliente.' : 'Pedido rechazado.', 'ok'); await loadAdmin();
    } finally { g.aBusy = false; }
  } else if (a === 'gc-announce') {
    const s = st(); if (!s.gc_on) { toast('Primero abre las gift cards al público.'); return; }
    const img = new URL('img/gc-flyer.jpg', location.href).href;
    const { error } = await sb.from('app_settings').update({ promo_active: true, promo_id: (s.promo_id || 0) + 1, promo_title: '¡Llegaron las Gift Cards! 🎮',
      promo_text: 'Free Fire, Netflix y Roblox. Pagas en bolívares y tu código llega en 15 a 20 minutos.', promo_image: img, promo_cta: '¡Ver gift cards!', promo_action: 'giftcards', promo_url: null, promo_freq: 'daily' }).eq('id', 1);
    if (error) { toastErr(error); return; } toast('Flyer de gift cards activado al entrar.', 'ok'); await loadAdmin();
  }
  M.render();
});
panel.addEventListener('submit', async e => {
  const id = e.target.id; if (!['fgcbuy', 'fgcset', 'fgcprod', 'fgcterms'].includes(id)) return;
  e.preventDefault();
  if (id === 'fgcterms') { try { localStorage.setItem(TERMS_KEY, '1'); } catch (err) { /* */ } M.render(); return; }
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
      toast(`Pedido ${data.ref} enviado. Tu código llega en ${(g.cat && g.cat.eta) || '15 a 20 minutos'}.`, 'ok');
      g.sel = null; g.proof = null; g.proofUrl = null; g.showMine = true; await load(true);
    } finally { g.busy = false; M.render(); }
  } else if (id === 'fgcset') {
    const num = k => Number(f.get(k));
    const row = { gc_on: f.get('gc_on') === 'on', gc_user_week: Math.round(num('gc_user_week')) || 3, gc_margin_pct: num('gc_margin_pct'), gc_rate_pct: num('gc_rate_pct'),
      gc_open: f.get('gc_open') || '08:00', gc_close: f.get('gc_close') || '20:00', gc_eta: String(f.get('gc_eta') || '').trim() || '15 a 20 minutos',
      gc_zelle_id: String(f.get('gc_zelle_id') || '').trim() || null, gc_zelle_name: String(f.get('gc_zelle_name') || '').trim() || null };
    if (row.gc_zelle_id && !row.gc_zelle_name) { toast('Escribe el titular del Zelle.'); return; }
    if (row.gc_open >= row.gc_close) { toast('La hora de cierre debe ser después de la de apertura.'); return; }
    const opening = row.gc_on && !st().gc_on;
    // Al abrir la tienda al público, sale solo el flyer de anuncio a todos al entrar
    if (opening) Object.assign(row, { promo_active: true, promo_id: (st().promo_id || 0) + 1, promo_title: '¡Llegaron las Gift Cards! 🎮',
      promo_text: 'Free Fire, Netflix y Roblox. Pagas en bolívares y tu código llega en 15 a 20 minutos.', promo_image: new URL('img/gc-flyer.jpg', location.href).href,
      promo_cta: '¡Ver gift cards!', promo_action: 'giftcards', promo_url: null, promo_freq: 'daily' });
    const { error } = await sb.from('app_settings').update(row).eq('id', 1);
    if (error) { toastErr(error); return; }
    if (opening) Object.assign(S.settings, row);
    toast(opening ? '¡Gift cards abiertas! Y el flyer ya sale a todos al entrar.' : 'Guardado.', 'ok'); await loadAdmin(); g.loaded = 0; M.render();
  } else {
    const num = k => f.get(k) === '' || f.get(k) == null ? null : Number(f.get(k));
    const row = { brand: String(f.get('brand')).trim(), label: String(f.get('label')).trim(), region: String(f.get('region')).trim(), price: num('price'), cost: num('cost'), fixed_bs: num('fixed_bs'),
      week_limit: Math.round(num('week_limit') ?? 0), emoji: String(f.get('emoji') || '').trim() || null, color: f.get('color') || '#111827', note: String(f.get('note') || '').trim() || null, sort: Math.round(num('sort') ?? 0) };
    if (row.cost === null || !(row.cost >= 0)) { toast('Pon tu costo en $.'); return; }
    if (g.img) {
      const path = `p-${Date.now()}.jpg`;
      const up = await sb.storage.from('gc-media').upload(path, g.img, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (up.error) { toastErr(up.error); return; }
      row.image_url = sb.storage.from('gc-media').getPublicUrl(path).data.publicUrl;
    }
    const pid = e.target.dataset.id;
    const { error } = pid ? await sb.from('gc_products').update(row).eq('id', +pid) : await sb.from('gc_products').insert(row);
    if (error) { toastErr(error); return; }
    g.edit = null; g.img = null; g.imgUrl = null; toast('Tarjeta guardada.', 'ok'); await loadAdmin(); g.loaded = 0; M.render();
  }
});

// Vitrina: una tarjeta de cada marca para "Aprovecha y pide"
let peekAt = 0;
async function peek() {
  if (!S.session || !visible() || Date.now() - peekAt < 300000) return false;
  peekAt = Date.now();
  const { data } = await sb.rpc('gc_catalog');
  if (data) { g.cat = data; return true; } return false;
}
function teaser() {
  if (!visible() || !g.cat || !g.cat.products) return [];
  const by = {};
  g.cat.products.filter(p => p.price_bs != null && p.left > 0).forEach(p => { if (!by[p.brand] || +p.price_bs < +by[p.brand].price_bs) by[p.brand] = p; });
  return Object.values(by);
}
function pick(id) { const p = g.cat && g.cat.products.find(x => x.id === +id); if (p && p.left > 0) { g.sel = p; g.proof = null; g.proofUrl = null; } }
return { load, html, visible, ADMIN_TABS, loadAdmin, adminHTML, peek, teaser, pick, bs };
};
