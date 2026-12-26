// MachiGo · Repartidor de la tienda: el negocio invita a su repartidor con un código de un solo uso y sus pedidos le llegan primero a él.
// Las reglas (límites, a quién le llega, qué cuenta en el Reto) viven en Supabase: biz_drivers, biz_driver_*, my_store_jobs, store_driver_card.
window.MGB = function (M) {
'use strict';
const { S, sb, $, panel, esc, toast, toastErr, render, uid } = M;
const KEY = 'mg_tienda';
const r = { biz: null, d: null, at: 0, jobs: null, jobsFor: null, inv: null, ask: null, busy: false };
const get = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }, put = v => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (e) { /* sin almacenamiento */ } };
{ const c = new URLSearchParams(location.search).get('tienda'); if (/^[0-9a-f]{8}$/i.test(c || '')) put(c.toUpperCase()); }
const pending = () => !!get();
const logo = u => u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">` : '🏪';
const link = c => new URL('./?v=d&tienda=' + c, location.href).href;
const paint = (id, html) => { const e = $(id); if (e) e.outerHTML = html; };

/* ---------- Tienda ---------- */
async function loadBiz(id) {
  if (r.loading === id) return; r.loading = id; r.at = Date.now();
  const { data, error } = await sb.rpc('biz_drivers', { p_business: id });
  r.loading = null; if (error) { console.warn('reparto', error.message); return; }
  r.biz = id; r.d = data; paint('#rpbiz', bizCard(r.b));
}
function bizCard(b) {
  if (!b || b.status !== 'activo') return ''; r.b = b;
  if (r.biz !== b.id || Date.now() - r.at > 60000) loadBiz(b.id);
  const D = r.biz === b.id ? r.d : null, L = D ? D.list : [], c = D && D.code;
  const st = x => x.status === 'falta' ? ['w', 'Falta que se registre'] : x.status === 'pendiente' ? ['w', 'En revisión'] : x.status !== 'aprobado' ? ['x', 'Suspendido'] : x.busy ? ['w', 'En una entrega'] : x.online ? ['', 'Conectado'] : ['x', 'Desconectado'];
  const msg = c ? `Hola, quiero que seas el repartidor de ${b.name} en MachiGo. Entra aquí, crea tu cuenta o abre la tuya, y acepta:\n${link(c)}\n\nSi te pide el código, es: ${c}` : '';
  return `<section class="card rp" id="rpbiz"><div class="row" style="justify-content:flex-start"><span class="ic-ico" aria-hidden="true">🏍️</span><div><h3>Mi repartidor</h3><p class="mut small">¿Ya tienes quien te haga el delivery? Agrégalo: tus pedidos le llegan primero a él.</p></div></div>
    ${L.map(x => { const [k, t] = st(x); return `<div class="rp-it"><span class="rp-av" aria-hidden="true">${x.avatar_url ? `<img src="${esc(x.avatar_url)}" alt="" loading="lazy">` : x.vehicle === 'carro' ? '🚗' : '🏍️'}</span><div><b>${esc(x.name || 'Repartidor')}</b><small>${x.done} ${x.done === 1 ? 'entrega' : 'entregas'} de tu tienda</small><span class="badge ${k}">${t}</span></div>
      <button type="button" class="btn3 danger" data-a="rp-del" data-v="${b.id}|${esc(x.id)}">${r.ask === x.id ? '¿Seguro?' : 'Quitar'}</button></div>`; }).join('')}
    ${c ? `<div class="rp-code"><p class="small">Mándale este enlace. Sirve una sola vez y vence en 7 días.</p><b>${esc(c)}</b><div class="row wrap2"><a class="btn2" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Enviar por WhatsApp</a><button type="button" class="btn3" data-a="rp-copy" data-v="${esc(c)}">Copiar enlace</button></div></div>`
      : L.length < 3 ? `<button type="button" class="btn2" data-a="rp-inv" data-v="${b.id}" ${D ? '' : 'disabled'}>➕ Agregar ${L.length ? 'otro ' : 'mi '}repartidor</button>` : ''}
    <details class="vmore"><summary>¿Cómo funciona?</summary><ul class="small"><li>Se registra como conductor MachiGo con sus documentos y MachiGo lo aprueba.</li><li>Tiene 90 segundos para aceptar cada pedido. Si no puede o está desconectado, le avisamos a los demás conductores.</li><li>MachiGo cobra la comisión normal del delivery (${Number(S.settings && S.settings.commission_pct || 15)}%). De tus ventas, nada.</li><li>También puede hacer carreras y participar en los premios de MachiGo.</li><li>Lo que le pagas aparte lo acuerdan ustedes: sigue trabajando contigo, no con MachiGo.</li></ul></details></section>`;
}

/* ---------- Repartidor ---------- */
async function loadJobs() {
  if (r.jl) return; r.jl = true; r.jobsFor = uid();
  const c = get();
  const [j, i] = await Promise.all([sb.rpc('my_store_jobs'), c ? sb.rpc('biz_driver_invite_info', { p_code: c }) : null]);
  r.jl = false; r.jobs = j.data || [];
  if (i) { if (i.data) r.inv = { ...i.data, code: c }; else if (!i.error) { put(''); r.inv = null; toast('Esa invitación de la tienda ya venció o se usó. Pide una nueva.', 'err'); } }
  paint('#rpdrv', driverCard());
}
function driverCard() {
  if (!S.session) return '';
  if (r.jobsFor !== uid()) { r.jobs = null; r.inv = null; loadJobs(); }
  const J = r.jobs || [], d = S.driver;
  if (r.inv) return `<section class="card rp hot" id="rpdrv"><div class="rp-it"><span class="rp-av" aria-hidden="true">${logo(r.inv.logo)}</span><div><b>${esc(r.inv.name)}</b><small>quiere que seas su repartidor</small></div></div>
    <p class="small">Los pedidos de esa tienda te llegarán primero a ti. La comisión de MachiGo es la de siempre, y también puedes hacer carreras y ganar premios.</p>
    <div class="row wrap2"><button type="button" class="btn" data-a="rp-join" data-v="${esc(r.inv.code)}">Aceptar</button><button type="button" class="btn3" data-a="rp-no">No, gracias</button></div></section>`;
  return `<section class="card rp" id="rpdrv"><div class="row" style="justify-content:flex-start"><span class="ic-ico" aria-hidden="true">🏪</span><div><h3>${J.length ? 'Repartidor de tienda' : '¿Haces delivery para una tienda?'}</h3><p class="mut small">${J.length ? 'Los pedidos de estas tiendas te llegan primero.' : 'Sigue trabajando con ella y gana también los premios de MachiGo.'}</p></div></div>
    ${J.map(x => `<div class="rp-it"><span class="rp-av" aria-hidden="true">${logo(x.logo)}</span><div><b>${esc(x.name)}</b><small>${x.done} ${x.done === 1 ? 'entrega' : 'entregas'}</small></div><button type="button" class="btn3 danger" data-a="rp-del" data-v="${x.id}|${esc(uid())}">${r.ask === 'j' + x.id ? '¿Seguro?' : 'Salir'}</button></div>`).join('')}
    ${J.length && !d ? '<p class="note small"><b>Te falta un paso:</b> regístrate aquí abajo como conductor para empezar a recibir los pedidos.</p>' : ''}
    ${J.length < 3 ? `<details class="vmore"${J.length ? '' : ''}><summary>Tengo un código de tienda</summary><p class="mut small">Pídeselo al dueño: lo saca en Mi negocio → Mi repartidor.</p><div class="row"><input id="rpcode" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="Ej. 7F3A91C2" aria-label="Código de la tienda"><button type="button" class="btn2" style="flex:none" data-a="rp-code">Buscar</button></div></details>` : ''}
    ${J.length ? '<p class="mut small">En el Reto cuentan hasta 3 entregas del mismo cliente con tu tienda. Los pedidos del dueño no cuentan.</p>' : ''}</section>`;
}
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a^="rp-"]'); if (!b || r.busy) return;
  const a = b.dataset.a, v = b.dataset.v, run = async p => { r.busy = true; b.disabled = true; const x = await p; r.busy = false; b.disabled = false; if (x.error) toastErr(x.error); return x; };
  if (a === 'rp-inv') { const { error } = await run(sb.rpc('biz_driver_invite', { p_business: +v })); if (!error) loadBiz(+v); }
  else if (a === 'rp-copy') { try { await navigator.clipboard.writeText(link(v)); toast('Enlace copiado.', 'ok'); } catch (x) { toast('No se pudo copiar. Usa el código: ' + v, 'err'); } }
  else if (a === 'rp-del') {
    const [biz, id] = v.split('|'), mine = !!b.closest('#rpdrv'), k = mine ? 'j' + biz : id;
    const re = () => mine ? paint('#rpdrv', driverCard()) : paint('#rpbiz', bizCard(r.b));
    if (r.ask !== k) { r.ask = k; re(); return; }
    r.ask = null; const { error } = await run(sb.rpc('biz_driver_remove', { p_business: +biz, p_user: id })); if (error) return;
    toast(mine ? 'Listo, ya no eres repartidor de esa tienda.' : 'Repartidor quitado de tu tienda.', 'ok'); if (mine) loadJobs(); else loadBiz(+biz);
  }
  else if (a === 'rp-code') { const c = ($('#rpcode').value || '').trim().toUpperCase(); if (!/^[0-9A-F]{8}$/.test(c)) { toast('El código tiene 8 letras o números.', 'err'); return; } put(c); loadJobs(); }
  else if (a === 'rp-no') { put(''); r.inv = null; paint('#rpdrv', driverCard()); }
  else if (a === 'rp-join') { const { data, error } = await run(sb.rpc('biz_driver_join', { p_code: v })); if (error) return; put(''); r.inv = null; toast(`¡Listo! Ya eres repartidor de ${data}.`, 'ok'); await loadJobs(); render(); }
});
return { bizCard, driverCard, pending };
};
