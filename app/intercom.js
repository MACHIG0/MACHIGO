// MachiGo · Intercomunicador: abono voluntario del conductor de moto con sus carreras.
// Los montos, el reparto y los permisos los controla la base de datos (intercom_me, intercom_mode, admin_intercom).
window.MGIC = function (M) {
'use strict';
const { S, sb, $, panel, esc, fx, toast, toastErr, render } = M;
const r = { me: null, ask: null, ref: null, open: null, busy: false, adm: null };
const n = x => Number(x || 0), pc = x => String(n(x)).replace('.', ',') + '%';
async function load() {
  if (!S.driver) { r.me = null; return; }
  const { data, error } = await sb.rpc('intercom_me');
  if (error) console.warn('intercom', error.message); else r.me = data;
}
const owed = () => r.me ? n(r.me.owed) : 0;
const ICO = '<span class="ic-ico" aria-hidden="true">🎧</span>';

/* ---------- Conductor ---------- */
function card() {
  const m = r.me; if (!m || !(m.joined || (m.on && m.moto))) return '';
  const goal = n(m.goal), saved = n(m.saved), left = Math.max(0, goal - saved), pct = Math.min(100, saved / goal * 100), ab = m.mode === 'abono';
  const head = (t, s) => `<div class="row" style="justify-content:flex-start">${ICO}<div><h3>${t}</h3><p class="mut small">${s}</p></div></div>`;
  if (m.installed_at) return `<section class="card ic" id="iccard">${head('Intercomunicador instalado ✅', 'Tus dos cascos ya están conectados. ¡Servicio de primera!')}</section>`;
  let h = `<section class="card ic" id="iccard">${head('Intercomunicador', 'Tu pasajero te escucha claro, sin ruido del viento y sin que voltees la cabeza.')}
    <div class="ic-price"><div><b>${fx(m.price)}</b><span>Precio total</span></div><div class="me"><b>${fx(goal)}</b><span>Pones tú</span></div><div><b>${fx(m.mg)}</b><span>Pone MachiGo</span></div></div>
    <p class="small">Dos intercomunicadores Bluetooth, uno para cada casco, con <b>envío e instalación incluidos</b>.</p>`;
  if (m.joined || saved > 0) h += `<div class="ic-prog"><div class="row between small"><span>Llevas abonado</span><b>${fx(saved)} de ${fx(goal)}</b></div>
      <div class="ic-bar" role="progressbar" aria-label="Abono del intercomunicador" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${saved}"><i style="width:${pct}%"></i></div>
      <p class="small">${left ? `Te faltan <b>${fx(left)}</b>.` : '<b>¡Abono completo!</b> Ya volviste a tu comisión normal.'}</p>
      ${saved > 0 ? `<div class="ic-split small"><span>Ya entregado a MachiGo <b>${fx(m.paid)}</b></span><span>Por entregar <b>${fx(m.owed)}</b></span></div>` : ''}</div>`;
  if (m.completed_at) return h + `<p class="note small">${n(m.owed) > 0 ? `Para instalarlo, entrega los <b>${fx(m.owed)}</b> pendientes. Los ves en «Comisiones MachiGo», aquí abajo.` : 'Ya entregaste todo. <b>MachiGo te escribe para coordinar la instalación.</b> Lleva tus dos cascos cerrados.'}</p></section>`;
  if (!m.on && !ab) return h + '<p class="mut small">El beneficio está en pausa por ahora. Lo que llevas abonado sigue guardado.</p></section>';
  const opt = (k, on, t, p, d) => `<button type="button" class="ic-opt" data-a="ic-ask" data-v="${k}" aria-pressed="${on}"><span class="ic-dot" aria-hidden="true"></span><span><b>${t}</b><small>${d}</small></span><em>${p}</em></button>`;
  h += `<p class="ic-q">¿Cómo quieres pagar por carrera?</p><div class="ic-opts">
      ${opt('normal', !ab, 'Modo normal', pc(m.com), 'Solo tu comisión de siempre')}
      ${opt('abono', ab, 'Modo abono', pc(n(m.com) + n(m.pct)), `${pc(m.com)} de comisión + ${pc(m.pct)} para tu fondo`)}</div>`;
  if (r.ask) h += confirmBox(m);
  h += `<p class="mut small">🪖 Requisito: dos cascos cerrados, el tuyo y el del pasajero. <b>No es obligatorio:</b> entras cuando quieras y pausas cuando quieras, sin perder lo abonado. Si te retiras antes de instalarlo, <b>MachiGo te devuelve lo que ya entregaste</b>.</p></section>`;
  return h;
}
function confirmBox(m) {
  const p = 2, c = p * n(m.com) / 100, a = p * n(m.pct) / 100;
  if (r.ask === 'normal') return `<div class="ic-ask" role="group" aria-label="Confirmar modo normal"><b>¿Pausar el abono?</b>
    <p class="small">Vuelves a pagar solo tu ${pc(m.com)} desde la próxima carrera que termines. Tus ${fx(m.saved)} abonados quedan guardados y puedes seguir cuando quieras.</p>
    <div class="row wrap2"><button type="button" class="btn2" data-a="ic-go" data-v="normal">Sí, pausar</button><button type="button" class="btn3" data-a="ic-no">Seguir abonando</button></div></div>`;
  return `<div class="ic-ask" role="group" aria-label="Confirmar modo abono"><b>Así queda una carrera de ${fx(p)}</b>
    <ul><li><span>Comisión de siempre (${pc(m.com)})</span><b>${fx(c)}</b></li><li><span>Abono a tu intercomunicador (${pc(m.pct)})</span><b>${fx(a)}</b></li><li class="t"><span>Te queda a ti</span><b>${fx(p - c - a)}</b></li></ul>
    <p class="small">Cobras completo al pasajero, como siempre. El abono se suma a lo que le entregas a MachiGo, en una cuenta aparte. Al llegar a ${fx(m.goal)} vuelves solo al ${pc(m.com)}. Si te retiras antes de instalarlo, te devolvemos lo que ya hayas entregado.</p>
    <label class="chk"><input type="checkbox" id="ic-hel"${m.helmets ? ' checked' : ''}> Tengo dos cascos cerrados: el mío y el del pasajero</label>
    <div class="row wrap2"><button type="button" class="btn2" data-a="ic-go" data-v="abono">Activar modo abono</button><button type="button" class="btn3" data-a="ic-no">Ahora no</button></div></div>`;
}
const paint = () => { const e = $('#iccard'); if (e) e.outerHTML = card(); };

/* ---------- Admin ---------- */
async function loadAdmin() {
  const { data, error } = await sb.rpc('admin_intercom');
  if (error) toastErr(error); else r.adm = data || [];
}
const admOwed = id => { const x = (r.adm || []).find(q => q.id === id); return x ? n(x.owed) : 0; };
function adminHTML() {
  const A = r.adm; if (!A) return '';
  const L = A.filter(x => !x.left_at), gone = A.filter(x => x.left_at);
  const sum = k => L.reduce((a, x) => a + n(x[k]), 0), ready = L.filter(x => !x.installed_at && n(x.paid) >= n(x.goal));
  return `<details class="card ic" id="icadm"${(r.open === null ? ready.length : r.open) ? ' open' : ''}><summary style="cursor:pointer;font-weight:700;min-height:28px">🎧 Intercomunicadores · ${L.length}${ready.length ? ` <span class="badge w">${ready.length} por instalar</span>` : ''}</summary>
    ${L.length ? `<div class="stats"><div><b>${fx(sum('saved'))}</b><span>Abonado</span></div><div><b>${fx(sum('paid'))}</b><span>Ya recibido</span></div><div><b>${fx(sum('owed'))}</b><span>Por recibir</span></div></div>
    <p class="mut small">Esta plata es de los intercomunicadores, no es comisión. Aporte de MachiGo si todos completan: <b>${fx(sum('mg'))}</b>.</p>
    <div class="list">${L.map(x => { const ok = n(x.paid) >= n(x.goal), tel = String(x.phone || '').replace(/\D/g, '').replace(/^(58)?0?/, '');
      return `<div class="it"><div class="row between"><b>${esc(x.name || 'Conductor')}${x.plate ? ' · ' + esc(x.plate) : ''}</b><span class="badge ${x.installed_at ? '' : ok ? 'w' : x.mode === 'abono' ? '' : 'x'}">${x.installed_at ? 'instalado' : ok ? 'por instalar' : x.completed_at ? 'falta que entregue' : x.mode === 'abono' ? 'abonando' : 'en pausa'}</span></div>
        <div class="ic-bar"><i style="width:${Math.min(100, n(x.saved) / n(x.goal) * 100)}%"></i></div>
        <p class="small">Abonado <b>${fx(x.saved)}</b> de ${fx(x.goal)} en ${x.trips} ${x.trips === 1 ? 'carrera' : 'carreras'} · recibido <b>${fx(x.paid)}</b> · por recibir <b>${fx(x.owed)}</b></p>
        <p class="mut small">Comisión de esas mismas carreras: ${fx(x.commission)} (cuenta aparte)</p>
        <div class="row wrap2">${tel ? `<a class="btn3" href="https://wa.me/58${esc(tel)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${x.installed_at ? `<button type="button" class="btn3" data-a="ic-inst" data-v="${x.id}|0">Deshacer instalado</button>` : ok ? `<button type="button" class="btn2" data-a="ic-inst" data-v="${x.id}|1">Marcar instalado</button>` : ''}${!x.installed_at && r.ref !== x.id ? `<button type="button" class="btn3 danger" data-a="ic-ref" data-v="${x.id}">Se retira</button>` : ''}</div>
        ${r.ref === x.id ? `<div class="ic-ask"><b>${n(x.paid) > 0 ? `Devuélvele ${fx(x.paid)}` : 'No hay nada que devolver'}</b>
          <p class="small">${n(x.paid) > 0 ? 'Es lo que ya te entregó. Hazle primero el pago y después regístralo aquí.' : 'Todavía no te ha entregado nada de su abono.'}${n(x.owed) > 0 ? ` Los ${fx(x.owed)} que tenía por entregar se anulan.` : ''} Su comisión pendiente no cambia.</p>
          <div class="row wrap2"><button type="button" class="btn2" data-a="ic-refgo" data-v="${x.id}">${n(x.paid) > 0 ? `Ya le devolví ${fx(x.paid)}` : 'Retirarlo'}</button><button type="button" class="btn3" data-a="ic-ref" data-v="">Cancelar</button></div></div>` : ''}</div>`; }).join('')}</div>` : '<p class="mut small">Todavía ningún conductor está en el plan.</p>'}
    ${gone.length ? `<p class="mut small">Se retiraron: ${gone.map(x => `${esc(x.name || 'Conductor')} (devuelto ${fx(x.refunded)})`).join(', ')}.</p>` : ''}</details>`;
}
panel.addEventListener('toggle', e => { if (e.target.id === 'icadm') r.open = e.target.open; }, true);
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a^="ic-"]'); if (!b || r.busy) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'ic-ask') { r.ask = r.me && v === r.me.mode ? null : v; paint(); const q = $('.ic-ask'); if (q) q.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  else if (a === 'ic-no') { r.ask = null; paint(); }
  else if (a === 'ic-go') {
    const c = $('#ic-hel'); if (v === 'abono' && c && !c.checked) { toast('Marca que tienes dos cascos cerrados para continuar.', 'err'); return; }
    r.busy = true; b.disabled = true;
    const { data, error } = await sb.rpc('intercom_mode', { p_abono: v === 'abono', p_helmets: !!(c && c.checked) });
    r.busy = false; b.disabled = false;
    if (error) { toastErr(error); return; }
    r.me = data; r.ask = null; toast(v === 'abono' ? 'Modo abono activado. Empieza con tu próxima carrera.' : 'Abono en pausa. Lo que llevas sigue guardado.', 'ok'); render();
  } else if (a === 'ic-ref') { r.ref = v || null; render();
  } else if (a === 'ic-refgo') {
    const x = (r.adm || []).find(q => q.id === v); if (!x) return;
    r.busy = true; b.disabled = true;
    const { error } = await sb.rpc('admin_intercom_refund', { p_driver: v, p_amount: x.paid });
    r.busy = false; b.disabled = false; if (error) toastErr(error); else { r.ref = null; toast('Retiro registrado.', 'ok'); }
    await loadAdmin(); render();
  } else if (a === 'ic-inst') {
    const [id, on] = v.split('|'); r.busy = true;
    const { error } = await sb.rpc('admin_intercom_installed', { p_driver: id, p_done: on === '1' });
    r.busy = false; if (error) { toastErr(error); return; }
    await loadAdmin(); toast(on === '1' ? 'Marcado como instalado.' : 'Listo, volvió a «por instalar».', 'ok'); render();
  }
});
return { load, card, owed, loadAdmin, adminHTML, admOwed };
};
