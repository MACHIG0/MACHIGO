'use strict';
/* Panel del conductor: mapa a pantalla completa, guía siempre encendida y una sola cosa a la vez en la hoja de abajo.
   Esperar → pedido → buscar → esperar al pasajero → llevar → cobrar. Lo demás vive en Ganancias, Programados y Mi cuenta. */
window.MGCD = M => {
const { S, $, panel, esc, fx, bsf, kmf, PAY, VEH, KIND, L, uid, first, isEnv, avatarIn } = M;
const I = (d, z = 24, w = 2.2) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const P = { moto: 'M6 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM9 16h4l3-6h-5l-3 3M14 6h2l2 7', carro: 'M4 16v-4l2-5h12l2 5v4ZM4 12h16M7 16v2M17 16v2', pow: 'M12 3v9M6.500 6.500a8 8 0 1 0 11 0', cash: 'M3 7h18v11H3ZM12 15a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z', cal: 'M5 6h14v14H5ZM5 11h14M9 3v4M15 3v4', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20c0-4 3-6 7-6s7 2 7 6', s: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4', ctr: 'M12 3 19 20l-7-4-7 4Z', msg: 'M4 5h16v11H10l-5 4v-4H4Z', tel: 'M6 3h4l1 5-2 2a12 12 0 0 0 5 5l2-2 5 1v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2Z', go: 'M5 12h14M13 6l6 6-6 6', back: 'M15 5l-7 7 7 7', box: 'M12 3 20 7v10l-8 4-8-4V7ZM4 7l8 4 8-4M12 11v10', qr: 'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h2v2h-2ZM18 18h2v2h-2ZM18 14h2M14 19v1', cam: 'M4 8h4l2-3h4l2 3h4v11H4ZM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', shirt: 'M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0Z', shop: 'M4 10h16v10H4ZM3 10l2-6h14l2 6M10 20v-6h4v6', fr: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2 20c0-4 3-6 7-6s7 2 7 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2.500.800 4 2.600 4 5.500', bell: 'M6 9a6 6 0 1 1 12 0c0 6 2 8 2 8H4s2-2 2-8M10 20a2 2 0 0 0 4 0', mic: 'M12 14a3 3 0 0 0 3-3V7a3 3 0 0 0-6 0v4a3 3 0 0 0 3 3ZM6 11a6 6 0 0 0 12 0M12 17v4', end: 'M6 21V4M6 5h12l-3 4 3 4H6', up: 'M12 20V5M6 11l6-6 6 6', warn: 'M12 4 21 20H3ZM12 10v4M12 17v.100', chk: 'M5 12l5 5 9-10' };
const ic = (k, z, w) => I(P[k], z, w), ART = M.bike;
// Pedidos por hora del último mes en Machiques (de 12 am a 11 pm)
const HRS = [18, 25, 4, 8, 7, 6, 3, 11, 10, 12, 14, 15, 16, 8, 11, 16, 14, 13, 13, 19, 35, 25, 22, 14], HMAX = 35;
const c = { pg: '', end: null, fin: null, skip: new Set(), i: 0, leg: '', more: false, ask: false, day: 6, slide: null, rad: null, no: 0, gain: null };
const NAV = () => M.nav(), on = () => S.view === 'd' && !!S.session && !S.recovery && !!S.driver && S.driver.status === 'aprobado';
const mins = km => Math.max(1, Math.round(km / 22 * 60)); // a unos 22 km/h, como se anda en el pueblo
const open = () => M.openSort().filter(t => !c.skip.has(t.id));

/* ---------- Piezas ---------- */
const btn = (txt, at, cls = '') => `<button type="button" class="cd-go ${cls}" ${at}>${txt}</button>`, tx = (txt, at) => `<button type="button" class="cd-tx" ${at}>${txt}</button>`;
const alert = (txt, sm, at) => `<button type="button" class="cd-al" ${at}>${ic('warn', 22)}<span><b>${txt}</b><small>${sm}</small></span><em aria-hidden="true">›</em></button>`;
const steps = n => `<div class="cd-st" role="img" aria-label="Paso ${n + 1} de 4">${['Buscar', 'Esperar', 'Llevar', 'Cobrar'].map((x, i) => `<span class="${i < n ? 'd' : i === n ? 'a' : ''}">${x}</span>`).join('')}</div>`;
const todo = d => [!(d.pm_phone && d.pm_bank && d.pm_id), !(S.profile && S.profile.avatar_url), S.act && (S.act.off_warned_at || (S.act.fail_prev && S.act.trips_month < S.act.min))].filter(Boolean).length;
const bdg = n => n ? `<em>${n}</em>` : '';
const trio = () => `<div class="cd-t3"><button type="button" data-a="cdpg" data-v="gan">${ic('cash')}Ganancias</button><button type="button" data-a="cdpg" data-v="pro">${ic('cal')}Programados${bdg(M.pg() ? M.pg().drvN() : 0)}</button><button type="button" data-a="cdpg" data-v="cue">${ic('user')}Mi cuenta${bdg(todo(S.driver))}</button></div>`;
const guide = () => NAV() ? `<button type="button" class="cd-gd" data-a="cdfind">${ic('s')}<b>¿A dónde vas? Te guío</b><span>${ic('ctr', 22)}</span></button>` : '';
const today = () => S.earn.total - S.earn.com;

/* ---------- Hoja según el momento ---------- */
function idle() {
  const d = S.driver, n = NAV();
  if (n && n.on()) return ['xlib', `<div class="cd-who"><span><small>Te guío a</small><b>${esc(n.name())}</b></span><button type="button" class="cd-ib" data-a="cdnx" aria-label="Terminar la guía">${I('M6 6l12 12M18 6 6 18')}</button></div>${ask()}<p class="mut">${d.online ? 'Sigues conectado. Si entra un viaje, sale aquí mismo.' : 'Estás desconectado: no te llegan viajes.'}</p>${d.online ? '' : btn(ic('pow', 25, 2.6) + 'Conectarme', 'data-a="online"', 'y')}`];
  if (!d.online) {
    const over = M.blocked(), a = S.av;
    return ['xoff', `${S.wantMe ? '<div class="cd-hey"><b>Un pasajero te está pidiendo a ti</b><span>Conéctate para ver el viaje.</span></div>' : ''}
      <div><h2>${a && a.off ? 'Te desconectamos por ahora' : 'Estás desconectado'}</h2><p class="mut">${a && a.off ? 'No contestaste si seguías disponible. Vuelve cuando quieras trabajar.' : 'Conéctate y te avisamos de los viajes cerca.'}</p></div>
      ${over ? alert(`Debes ${fx(S.bal.debt)} en comisiones`, 'Paga para volver a conectarte', 'data-a="cdpg" data-v="gan"') : btn(ic('pow', 25, 2.6) + 'Conectarme', 'data-a="online"', 'y')}${risk()}${guide()}${trio()}`];
  }
  const h = new Date().getHours(), pk = h >= 19 && h < 23;
  return ['xon', `${ask()}<div role="status"><h2>Buscando viajes para ti</h2><p class="mut">${pk ? 'Es la mejor hora: de 7 a 11 de la noche piden más.' : 'De 7 a 11 de la noche es cuando más piden.'}</p></div>
    <div class="cd-hr" role="img" aria-label="Pedidos por hora: el mejor momento es a las 8 de la noche">${HRS.map((v, i) => `<i style="--v:${Math.round(v / HMAX * 100)}%;--i:${i}" class="${i > 18 && i < 23 ? 'h' : ''}${i === h ? ' now' : ''}"></i>`).join('')}</div><div class="cd-hl" aria-hidden="true"><span>12 am</span><span>6 am</span><span>12 pm</span><span>6 pm</span><span>11 pm</span></div>
    ${c.skip.size && M.openSort().length ? tx(`Dejaste pasar ${M.openSort().length === 1 ? '1 viaje' : M.openSort().length + ' viajes'}. Verlo otra vez`, 'data-a="cdundo"') : ''}${S.pushOn || !M.pushCard() ? '' : alert('Activa las notificaciones', 'Te avisamos aunque la app esté cerrada', 'data-a="cdpg" data-v="c:push"')}${risk()}${guide()}${trio()}`];
}
// «¿Sigues disponible?» siempre de primero
const ask = () => S.driver.online ? M.availHTML() : '';
const risk = () => { const a = S.act; return a && a.on && (a.off_warned_at || (a.fail_prev && a.trips_month < a.min)) ? alert('Estás en riesgo de perder tu cuenta', 'Mira qué te falta este mes', 'data-a="cdpg" data-v="c:act"') : ''; };

function request(Q) {
  c.i %= Q.length; const t = Q[c.i], px = M.pax(t.id), env = isEnv(t), mine = t.requested_driver === uid(), far = S.me ? M.distKm(S.me, [t.origin_lat, t.origin_lng]) : null, more = Q.length - 1;
  const leg = (b, sm, em) => `<div><span><b>${esc(b)}</b>${sm ? `<small>${sm}</small>` : ''}</span>${em ? `<em>${em}</em>` : ''}</div>`;
  const notes = [t.big_load && 'Pedido grande: lleva a alguien que te ayude', env && esc(t.pkg_desc || ''), t.purchase_amount && `<b>Tú lo compras (≈ ${fx(t.purchase_amount)})</b> y el cliente te lo paga`, M.paxTxt(t), t.notes && 'Nota: ' + esc(t.notes), +t.discount && 'Usó un cupón: MachiGo te repone la diferencia'].filter(Boolean);
  return ['xrq' + t.id, `<div id="reqs" data-rq="${t.id}">${ask()}${mine ? `<p class="cd-tag">${t.store_driver ? 'Pedido de tu tienda: tienes 90 segundos' : `Te eligió a ti${t.requested_until ? ': tienes ' + M.minWord(M.pickMin(t)) : ''}`}</p>` : ''}
    <div class="cd-p">${!env && px ? `<button type="button" class="cd-av" data-a="phbig" data-v="${t.id}" ${px.avatar_url ? 'aria-label="Ver la foto en grande"' : 'disabled'}>${avatarIn(px)}</button>` : `<span class="cd-av ic">${ic(env ? 'box' : 'user', 34)}</span>`}
      <span><small>${env ? 'Te piden un envío' : `Te pide ${t.vehicle_type === 'moto' ? 'una moto' : 'un carro'}`}</small><h2>${esc(env ? KIND[t.pkg_kind] || 'Envío' : px && px.full_name || 'Pasajero')}</h2>${!env && px ? `<small>${px.trips ? `${px.trips} ${px.trips === 1 ? 'viaje hecho' : 'viajes hechos'}` : 'Es su primer viaje'}</small>` : ''}</span>
      <span class="cd-m"><small>Ganas</small><strong data-n="${(t.total - t.commission).toFixed(2)}">${fx(t.total - t.commission)}</strong></span></div>
    <div class="cd-lg">${leg(t.origin_label || (env ? 'Punto de recogida' : 'Donde está el pasajero'), esc(t.origin_note || '') || (far != null ? `A ${kmf(far)} de ti` : ''), far != null ? `~${mins(far)} min` : '')}${leg(t.dest_label || 'Punto en el mapa', `Cobras ${fx(t.total)} en ${PAY[t.payment_method]}`, kmf(t.distance_km))}</div>
    ${notes.length ? `<p class="cd-nt">${notes.join(' · ')}</p>` : ''}
    ${btn((env ? ic('box', 26) : ic(t.vehicle_type === 'moto' ? 'moto' : 'carro', 28)) + (env ? 'Aceptar envío' : 'Aceptar viaje'), `data-a="accept" data-v="${t.id}" ${S.busy ? 'disabled' : ''}`, 'y')}
    <div class="cd-2">${mine ? tx('No puedo, pásalo a otro', `data-a="release" data-v="${t.id}"`) : tx('Ahora no', `data-a="cdno" data-v="${t.id}"`)}${more ? tx(more === 1 ? 'Hay 1 más' : `Hay ${more} más`, 'data-a="cdmore"') : ''}</div></div>`];
}

// El viaje no se va a dar: el conductor lo cierra (sin cobro ni comisión) o lo pasa a otro
// Un envío que no se puede completar: el conductor dice qué pasó y queda libre sin llamar a nadie
function freeBox(t, k) {
  const shop = /^Pedido #/.test(t.pkg_desc || ''), at = k === 2 ? t.started_at : t.arrived_at, m = Math.ceil(5 - (Date.now() - new Date(at)) / 6e4);
  const W = k === 2 ? ['El cliente no aparece', 'El cliente no quiere pagar', 'La dirección está mal', 'Se dañó mi vehículo'] : [shop ? 'La tienda no me entrega el pedido' : 'No me entregan el envío', 'El cliente no ha pagado', 'Está tardando demasiado', 'Se dañó mi vehículo'];
  return `<div class="cd-ng cd-fr" role="group" aria-label="Liberarme de este envío"><b>¿Qué pasó?</b><p>${k === 2 ? 'Úsalo solo si no lo entregaste: ' + (shop ? 'le avisamos a MachiGo, a la tienda y al cliente.' : 'le avisamos a MachiGo y al cliente.') : 'Toca el motivo y quedas libre.'}</p>
    <div class="cd-fw">${W.map(w => `<button type="button" data-a="cdfw" data-v="${w}" aria-pressed="${c.why === w}">${w}</button>`).join('')}</div>
    <label>O escríbelo tú<textarea data-cdwhy rows="2" maxlength="140" placeholder="Ej: toqué tres veces y no salió nadie"></textarea></label>
    ${k === 2 ? `<p class="cd-fn">${shop ? '<b>Devuelve el pedido a la tienda.</b> Le avisamos que vas.' : '<b>Devuelve el paquete</b> a quien te lo dio.'}</p>` : ''}
    ${btn(m > 0 ? `Disponible en ${m} min` : S.busy ? 'Enviando…' : k === 2 ? 'Devolver el pedido' : 'Liberarme', `data-a="cdfree" ${m > 0 || S.busy ? 'disabled' : ''}`, k === 2 ? 'fr sm' : 'fr')}
    ${k === 2 ? '' : '<small>No cobras ni debes comisión por este envío.</small>'}${tx('Volver', 'data-a="cdask"')}</div>`;
}
function noGo(t, env, k) {
  const shop = env && /^Pedido #/.test(t.pkg_desc || ''), w = env ? 'El cliente' : 'El pasajero', m = k ? Math.ceil(5 - (Date.now() - new Date(t.arrived_at)) / 6e4) : 0;
  const o = (a, ti, su, dis) => `<button type="button" class="cd-op" ${a} ${dis || S.busy ? 'disabled' : ''}><b>${ti}</b><small>${su}</small></button>`;
  return `<div class="cd-ng" role="group" aria-label="¿Qué pasó?"><b>¿Qué pasó?</b>
    ${shop ? '' : o('data-a="cdnogo" data-v="no_va"', `${w} ya no va`, 'Se cancela. No cobras ni debes comisión.')}
    ${shop || !k ? '' : o('data-a="cdnogo" data-v="no_sale"', `Llegué y ${env ? 'no aparece' : 'no sale'}`, m > 0 ? `Podrás cancelar en ${m} min si no aparece.` : 'Ya esperaste 5 minutos: puedes cancelar.', m > 0)}
    ${env && k ? o('data-a="cdfopen"', shop ? 'No me entregan el pedido' : 'No me entregan el envío', 'Dices el motivo y quedas libre.') : ''}
    ${o('data-a="dcancel"', 'Yo no puedo ir', `${env ? 'El envío' : 'El viaje'} sigue y lo toma otro conductor.`)}
    ${tx('Volver', 'data-a="cdask"')}</div>`;
}
// El cliente paga antes: el conductor no gasta gasolina hasta que la tienda vea el dinero
const HOLD = { tienda: ['La tienda está buscando el pedido', 'Espera donde estás. Te avisamos.'], pago: ['El cliente está pagando', 'Espera aquí y ahorra gasolina.'], revisa: ['La tienda está viendo el pago', '¡Ya casi sales! Ten la moto lista.'] };
const hold = t => t.status === 'aceptado' && HOLD[t.hold];
const hdArt = t => t.vehicle_type === 'moto' ? ART : ic('carro', 60, 1.8);
const holdBox = t => `<div class="cd-hd" role="status"><div class="cd-hb" aria-hidden="true">${hdArt(t)}</div><small>No salgas todavía</small><b>${hold(t)[0]}</b><p>${t.vehicle_type === 'moto' ? hold(t)[1] : hold(t)[1].replace('Ten la moto lista', 'Ten el carro listo')}</p><div class="cd-hs" role="img" aria-label="Tienda, pago, confirmación y salida">${['Tienda', 'Pago', 'Confirma', '¡Sales!'].map((x, i) => { const n = ['tienda', 'pago', 'revisa'].indexOf(t.hold); return `<span class="${i < n ? 'd' : i === n ? 'a' : ''}"><i></i>${x}</span>`; }).join('')}</div></div>`;
function trip(t) {
  const p = S.dPass || {}, env = isEnv(t), n = first(p.full_name) || (env ? 'el cliente' : 'el pasajero'), st = t.status, k = { aceptado: 0, llego: 1, en_viaje: 2 }[st];
  M.chat(t, n); // enciende el chat del viaje
  const lbl = env ? ['Ve a recoger el pedido de', 'Recogiendo el pedido de', 'Entregas en'][k] : ['Ve a buscar a', 'Esperando a', `Llevas a ${n} a`][k], who = k === 2 ? t.dest_label || (env ? 'Punto de entrega' : 'Su destino') : p.full_name || (env ? 'Cliente' : 'Pasajero');
  const Q = env ? [['Voy a buscar el pedido', 'Estoy cerca'], ['Ya estoy en el sitio', '¿Está listo?'], ['Voy con tu pedido', 'Ya casi llego']][k] : [['Voy en camino', 'Estoy cerca', '¿Dónde estás?'], ['Llegué, estoy afuera', '¿Ya sales?'], []][k];
  const ph = M.passPhone(t), left = M.cdLeft(t), U = S.chat.unread;
  const next = env ? ['Llegué a recoger', 'Ya tengo el pedido', 'Desliza al entregar'] : ['Ya llegué', 'Ya se montó, arrancar', 'Desliza al llegar'];
  let h = `${steps(k)}<div class="cd-who">${env ? `<span class="cd-av ic">${ic('box', 28)}</span>` : `<button type="button" class="cd-av" data-a="phbig" data-v="d" ${p.avatar_url ? 'aria-label="Ver la foto en grande"' : 'disabled'}>${avatarIn(p)}</button>`}<span><small>${esc(lbl)}</small><b>${esc(who)}</b></span><button type="button" class="cd-ib chatopen" data-a="chatopen" aria-label="Chat con ${esc(n)}${U ? `, ${U} sin leer` : ''}">${ic('msg')}${U ? `<span class="cbadge">${U}</span>` : ''}</button></div>`;
  const hd = k === 0 && hold(t);
  if (hd) h += holdBox(t); else if (k === 0 && t.hold === 'ok') h += `<div class="cd-hd ok" role="status"><div class="cd-hb go" aria-hidden="true"><u></u>${hdArt(t)}</div><small>Ya pagaron</small><b>¡Ya puedes salir!</b><p>La tienda está preparando el pedido.</p></div>`;
  if (!hd && k === 0 && left > 0) h += `<div class="cd-cw" role="status"><b>Espera <span class="cdn">${Math.ceil(left / 1000)}</span> s antes de salir</b><small>${env ? 'El cliente' : 'El pasajero'} todavía puede cancelar</small><div class="cdbar" aria-hidden="true"><i style="width:${left / M.CW * 100}%"></i></div></div>`;
  h += M.gpsBox();
  if (t.big_load) h += '<p class="cd-nt w">Pedido grande: lleva a alguien que te ayude a cargarlo.</p>';
  if (k < 2 && M.pinAt(t)) h += `<p class="cd-nt ubi"><b>${esc(n)} te mandó su ubicación exacta.</b> ${k ? 'Es el punto que ves en el mapa.' : 'La guía ya va a ese punto.'}</p>`;
  if (k < 2 && t.origin_note) h += `<p class="cd-nt"><b>${env ? 'Dónde recoger' : 'Dónde está'}:</b> ${esc(t.origin_note)}</p>`;
  if (k === 2 && t.dest_note) h += `<p class="cd-nt"><b>Dónde ${env ? 'entregar' : 'dejarlo'}:</b> ${esc(t.dest_note)}</p>`;
  if (t.notes) h += `<p class="cd-nt"><b>Nota:</b> ${esc(t.notes)}</p>`;
  if (t.biz_pays) h += '<p class="cd-nt w"><b>No le cobres el delivery al cliente:</b> ya se lo pagó al negocio. El negocio te lo paga cuando recojas el pedido.</p>';
  if (M.buys(t)) h += M.buyCard(t, first(p.full_name));
  if (Q.length && !hd) h += `<div class="cd-ch">${Q.map(q => `<button type="button" data-a="cdmsg" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div>`;
  h += hd ? '' : k === 2 ? `<button type="button" class="cd-sl" data-sl="completado"><i></i><b>${next[2]}</b><u>${ic('go', 26, 2.8)}</u></button>` : btn((k ? ic(env ? 'box' : t.vehicle_type === 'moto' ? 'moto' : 'carro', 26) : '') + next[k], `data-a="advance" data-v="${k ? 'en_viaje' : 'llego'}"`, 'nx');
  const row = (a, b, cl = '') => `<div class="${cl}"><span>${a}</span><b>${b}</b></div>`;
  h += `<div class="cd-2">${k === 1 && ph ? `<a class="cd-tx" href="tel:${esc(ph)}">${ic('tel', 19)}Llamar</a>` : ''}${tx(c.more ? 'Menos' : `Cobras ${fx(t.total)} · Detalles`, `data-a="cddet" aria-expanded="${c.more}"`)}</div>`;
  if (env && k && c.ask && (k === 2 || c.ask === 'free')) h += freeBox(t, k);
  else if (k < 2) h += c.ask ? noGo(t, env, k) : tx(env ? '¿No se va a hacer el envío?' : '¿No se va a dar el viaje?', 'data-a="cdask"').replace('cd-tx', 'cd-tx q');
  if (c.more) h += `<div class="cd-dt">${t.origin_label ? row(env ? 'Recoger en' : 'Sale de', esc(t.origin_label)) : ''}${t.dest_label ? row(env ? 'Entregar en' : 'Va a', esc(t.dest_label)) : ''}${M.paxTxt(t) ? row('Van', M.paxTxt(t)) : ''}${row(t.biz_pays ? 'Te paga el negocio' : 'Cobras en ' + PAY[t.payment_method], fx(t.total))}${row('En bolívares', bsf(t.total, t.bs_rate))}${+t.discount ? row('Cupón (lo pone MachiGo)', fx(t.discount)) : ''}${row(+t.commission < 0 ? 'MachiGo te repone' : 'Comisión MachiGo', fx(Math.abs(t.commission)))}${row('Ganas', fx(t.total - t.commission), 'g')}</div>
    ${env ? M.pkgCard(t) : ''}${M.tip(t)}${k === 1 ? M.honkCard(t) : ''}${k < 2 ? M.muteBtn() : ''}${ph ? '' : `<p class="mut small">El número del ${env ? 'cliente' : 'pasajero'} es privado: escríbele por el chat. Si ya llegaste y no sale, aparece el botón para llamar.</p>`}
    ${k < 2 ? '' : '<a class="btn3 danger" href="tel:911">Emergencia: llamar al 911</a>'}${k === 2 && env && !c.ask ? '<button type="button" class="cd-pq" data-a="cdask">No pude entregarlo</button>' : ''}`;
  return ['x' + st, h];
}

function charge() {
  const t = c.end, n = first(t.p && t.p.full_name) || 'el cliente', gain = t.total - t.commission, pc = Math.max(20, Math.min(76, gain / Math.max(.01, t.total) * 100)), pm = PAY[t.payment_method];
  const usd = t.payment_method !== 'efectivo_bs', big = usd ? fx(t.total) : bsf(t.total, t.bs_rate), alt = usd ? bsf(t.total, t.bs_rate) : fx(t.total);
  return ['xcb', `${steps(3)}<div class="cd-pay"><b>${t.biz_pays ? 'No le cobres: te lo paga el negocio' : `Cóbrale a ${esc(n)} en ${esc(pm)}`}</b><strong class="${usd ? '' : 'bs'}" ${usd ? `data-n="${(+t.total).toFixed(2)}"` : ''}>${big}</strong><b class="mut">o ${alt}</b>${t.purchase_amount ? `<p class="cd-nt w">Más la compra que hiciste: <b>≈ ${fx(t.purchase_amount)}</b></p>` : ''}
    <div class="cd-sp"><span style="--w:${pc}%">Para ti ${fx(gain)}</span><span>${+t.commission > 0 ? fx(t.commission) : ''}</span></div></div>${btn(t.biz_pays ? 'Listo' : 'Ya me pagó', 'data-a="cdpaid"', 'y')}${M.tg() ? `<a class="cd-tx" href="${M.tg()}" target="_blank" rel="noopener">Tengo un problema con el pago</a>` : ''}`];
}

/* ---------- Arriba: lo ganado y el interruptor ---------- */
const week = () => S.earn.days || [];
function hud(k) {
  if (NAV() && NAV().on()) return ''; // arriba van las indicaciones
  if (k === 'xllego' || k === 'xcb') { const t = c.end || S.dTrip; return `<div class="cd-ar"><span>${ic('end', 34, 2.5)}</span><div><b>Llegaste</b><small>${esc(c.end ? t.dest_label || 'Al destino' : t.origin_note || t.origin_label || 'Avísale que estás afuera')}</small></div></div>`; }
  if (k.startsWith('xrq')) { const t = open()[c.i], f = S.me && t ? M.distKm(S.me, [t.origin_lat, t.origin_lng]) : null; return f == null ? '' : `<div class="cd-ar"><span>${ic('up', 34, 2.8)}</span><div><b>A ~${mins(f)} min</b><small>${kmf(f)} hasta ${isEnv(t) ? 'el pedido' : 'el pasajero'}</small></div></div>`; }
  if (S.dTrip) return '';
  const W = week(), mx = Math.max(1, ...W.map(x => x.v)), pt = W.map((x, i) => [i * 10, 30 - x.v / mx * 26]);
  return `<button type="button" class="cd-mn" data-a="cdpg" data-v="gan"><span><small>Ganaste hoy</small><b id="cdhoy">${fx(today())}</b></span>${pt.length > 1 ? `<svg viewBox="-3 -2 68 36" fill="none" aria-hidden="true"><polyline points="${pt.map(p => p.map(z => z.toFixed(1)).join(',')).join(' ')}" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${pt[pt.length - 1][0]}" cy="${pt[pt.length - 1][1].toFixed(1)}" r="4.500" fill="#FBBF24"/></svg>` : ''}</button>
    <button type="button" class="cd-on" data-a="online" role="switch" aria-checked="${!!S.driver.online}" aria-label="Recibir viajes"><span class="cd-sw"><i></i></span>${S.driver.online ? 'Conectado' : 'Apagado'}</button>`;
}

/* ---------- Ganancias, Programados y Mi cuenta ---------- */
const DIA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const dayTop = () => { const x = week()[c.day]; return x ? `<small>${c.day === 6 ? 'Hoy' : DIA[x.d]} · ${x.n} ${x.n === 1 ? 'viaje' : 'viajes'}</small><strong class="cd-nm">${fx(x.v)}</strong>` : ''; };
function gan() {
  const W = week(), mx = Math.max(1, ...W.map(x => x.v)), n = W.reduce((s, x) => s + x.n, 0);
  return `<div id="cdday" aria-live="polite">${dayTop()}</div><div class="cd-wk">${W.map((x, i) => `<button type="button" data-a="cdday" data-v="${i}" aria-pressed="${c.day === i}" aria-label="${i === 6 ? 'Hoy' : DIA[x.d]}: ${fx(x.v)}"><i style="--v:${Math.max(3, x.v / mx * 100).toFixed(0)}%;--i:${i}"></i>${i === 6 ? 'Hoy' : DIA[x.d]}</button>`).join('')}</div>
    <div class="cd-tot"><span><b>Últimos 7 días</b><small>${n} ${n === 1 ? 'viaje' : 'viajes'} · ya sin la comisión</small></span><strong>${fx(W.reduce((s, x) => s + x.v, 0))}</strong></div>${M.debtCard(S.driver)}${M.reto()}`;
}
const pro = () => { const G = M.pg(); return G ? (G.drvTrips() || `<div class="card"><h3>No hay viajes programados ahora</h3><p class="mut small">Anótate en las noches de abajo y te avisamos primero.</p></div>`) + G.drvGuard() : ''; };
const SUB = { pm: ['Tu Pago Móvil', d => M.pmCard(d)], uni: ['Uniforme MachiGo', d => M.uniCard(d)], qr: ['Tu código QR', d => M.qrCard(d)], shop: ['Tiendas', () => M.shopsCard() + M.storeCard()], ph: ['Tus fotos', d => M.profileCard(d) + M.vphotoCard(d)], alt: ['Tu otro vehículo', d => M.altVehCard(d)], act: ['Tu actividad', () => M.actCard()], ic: ['Intercomunicador', () => M.icCard()], push: ['Notificaciones', () => S.pushOn ? '<div class="card"><h3>Ya están activadas</h3><p class="mut small">Te avisamos de cada pedido nuevo aunque tengas la app cerrada.</p></div>' : M.pushCard()], help: ['Ayuda', () => M.helpCard()] };
function cue() {
  const d = S.driver, u = M.uniform(d), pm = d.pm_phone && d.pm_bank && d.pm_id, a = S.act, r = a && (a.off_warned_at || (a.fail_prev && a.trips_month < a.min));
  const T = [['pm', 'cash', 'Tu Pago Móvil', pm ? 'Listo para que te paguen' : 'Falta. Agrégalo para que te paguen', !pm], a && a.on && ['act', 'cal', 'Tu actividad', `${a.trips_month} de ${a.min} viajes en ${a.month}`, r], ['uni', 'shirt', 'Uniforme MachiGo', u.delivered ? 'Ya lo tienes' : u.earned ? '¡Desbloqueado!' : `Llevas ${u.trips} de ${u.minT} viajes`], ['qr', 'qr', 'Tu código QR', `Pégalo en ${d.vehicle_type === 'moto' ? 'la moto' : 'el carro'} y te piden a ti`], ['am', 'fr', 'Tus pasajeros', 'Te piden directo a ti', 0, S.amN], ['shop', 'shop', 'Tiendas', 'Conócelas y haz delivery para ellas'], ['ph', 'cam', 'Tus fotos', S.profile && S.profile.avatar_url ? d.vehicle_photo_url ? 'La tuya y la de tu vehículo' : 'Agrega la de tu vehículo' : 'Falta tu foto de perfil', !(S.profile && S.profile.avatar_url)], ['alt', d.vehicle_type === 'moto' ? 'carro' : 'moto', d.alt_status === 'aprobado' ? 'Cambiar de vehículo' : `¿Tienes ${d.vehicle_type === 'moto' ? 'carro' : 'moto'}?`, d.alt_status === 'pendiente' ? 'En revisión' : 'Trabaja también con él'], M.icCard() && ['ic', 'mic', 'Intercomunicador', 'Que tu pasajero te oiga claro'], ['push', 'bell', 'Notificaciones', S.pushOn ? 'Activadas' : 'Apagadas: actívalas', !S.pushOn], M.helpCard() && ['help', 'msg', 'Ayuda', 'Escríbele a MachiGo']].filter(Boolean);
  return `<div class="cd-id"><span class="cd-av">${avatarIn(S.profile)}</span><span><h2>${esc((S.profile || {}).full_name || 'Conductor')}</h2><small>${esc(d.vehicle_desc)} · ${esc(d.plate)}</small><b>★ ${Number(d.rating).toFixed(1).replace('.', ',')}${d.rating_count ? ` <small>en ${d.rating_count} ${d.rating_count === 1 ? 'calificación' : 'calificaciones'}</small>` : ''}</b></span></div>
    <div class="cd-cu">${T.map(x => `<button type="button" class="${x[4] ? 'f' : ''}" ${x[0] === 'am' ? 'data-a="amigos"' : `data-a="cdpg" data-v="c:${x[0]}"`}><span>${ic(x[1], 23)}</span><b>${x[2]}</b><small>${x[3]}</small>${x[5] ? `<em>${x[5]}</em>` : ''}</button>`).join('')}</div>`;
}
function page() {
  const g = c.pg; if (!g) return ''; const sub = g.startsWith('c:') && SUB[g.slice(2)], [t, h] = sub ? [sub[0], sub[1](S.driver)] : g === 'gan' ? ['Ganancias', gan()] : g === 'pro' ? ['Viajes programados', pro()] : ['Mi cuenta', cue()];
  return `<section class="cd-pg" data-pg-k="${g}" role="dialog" aria-label="${t}" tabindex="-1"><div class="cd-h"><button type="button" data-a="cdpg" data-v="${sub ? 'cue' : ''}" aria-label="Volver">${ic('back', 26)}</button><h2>${t}</h2></div><div class="cd-b">${h}</div></section>`;
}
function done() {
  const f = c.fin; if (!f) return ''; const u = M.uniform(S.driver), C = ['#FBBF24', '#6EE7B7', '#fff', '#F97316'];
  return `<section class="cd-dn" role="dialog" aria-label="Viaje terminado">${Array.from({ length: 22 }, (_, i) => `<i class="cf" style="--i:${i};--l:${i * 37 % 100}%;--dx:${(i % 5 - 2) * 26}px;--c:${C[i % 4]}"></i>`).join('')}<div class="bk">${ART}</div><h2>¡Buen viaje, ${esc(first((S.profile || {}).full_name) || 'conductor')}!</h2><strong data-n="${f.gain.toFixed(2)}">${fx(f.gain)}</strong><p>Hoy llevas <b>${fx(today())}</b> en ${S.earn.n} ${S.earn.n === 1 ? 'viaje' : 'viajes'}</p>
    ${u.earned || u.delivered ? '' : `<div class="gl"><b>Uniforme MachiGo: ${u.trips} de ${u.minT} viajes</b><div><i style="width:${Math.min(100, u.trips / u.minT * 100)}%"></i></div></div>`}${btn(S.driver.online ? 'Seguir recibiendo viajes' : 'Listo', 'data-a="cdfin"', 'y')}</section>`;
}

/* ---------- Pintar ---------- */
let key = '';
function html() {
  if (S.dTrip) { c.pg = ''; c.end = c.fin = null; }
  const Q = S.driver.online && !S.dTrip ? open() : [], [k, h] = S.dTrip ? trip(S.dTrip) : c.end ? charge() : Q.length ? request(Q) : idle();
  if (!S.dTrip) M.chat(null);
  const o = `<div class="vj-top cd-top">${hud(k)}</div>${k === 'xoff' ? `<div class="cd-rd" aria-hidden="true"><div>${ART}</div></div>` : ''}<div class="vj-bt">${k === 'xon' ? M.fab() : ''}<div class="pad vjs cd-s${k.startsWith('xrq') ? ' cdr' : ''}${k === key ? '' : ' in'}" data-k="${k}"><div class="vj-c">${h}</div></div></div>${page()}${done()}`;
  return o;
}
// Repintar sin perder el sitio, sin cortar el gesto de deslizar y sin reiniciar animaciones si nada cambió
function paint() {
  if (c.slide) return;
  const s = panel.querySelector('.cd-s'), g = panel.querySelector('.cd-pg'), k0 = s && s.dataset.k, y = s ? s.scrollTop : 0, g0 = g && g.dataset.pgK, gy = g ? g.querySelector('.cd-b').scrollTop : 0, dn = !!panel.querySelector('.cd-dn'), h = html(), cur = panel.firstElementChild;
  const flat = h.replace(/ in" data-k/, '" data-k');
  if (s && cur && cur._h === flat) return;
  const w0 = panel.querySelector('[data-cdwhy]'), wv = w0 && w0.value, wf = w0 && document.activeElement === w0, ws = wf && w0.selectionStart; // lo que va escribiendo no se pierde
  panel.innerHTML = h; panel.firstElementChild._h = flat;
  const w1 = wv && panel.querySelector('[data-cdwhy]'); if (w1) { w1.value = wv; if (wf) { w1.focus({ preventScroll: true }); w1.setSelectionRange(ws, ws); } }
  const n = panel.querySelector('.cd-s'), m = panel.querySelector('.cd-pg'), k = n.dataset.k; key = k;
  if (k0 === k) n.scrollTop = y; if (m) { if (g0 === m.dataset.pgK) m.querySelector('.cd-b').scrollTop = gy; else m.classList.add('in'); }
  const f = panel.querySelector('.cd-dn'); if (f && !dn) f.classList.add('in');
  if (k0 !== k) n.querySelectorAll('[data-n]').forEach(e => count(e)); if (f && !dn) f.querySelectorAll('[data-n]').forEach(e => count(e));
  const hoy = $('#cdhoy'); if (hoy && c.gain != null && !f) { const a = c.gain; c.gain = null; count(hoy, a, today()); }
}
function count(e, a = 0, b = +e.dataset.n) {
  const t0 = performance.now(), go = t => { if (!e.isConnected) return; const x = Math.min(1, (t - t0) / 800); e.textContent = fx(a + (b - a) * (1 - (1 - x) ** 3)); if (x < 1) requestAnimationFrame(go); }; if (!document.hidden && b > 0) requestAnimationFrame(go);
}
// Después de pintar: la guía arranca sola en cada tramo del viaje
function after() {
  const t = S.dTrip, n = NAV(), m = M.map(); const s = panel.querySelector('.cd-s'), k = s ? s.dataset.k : ''; document.body.classList.toggle('cdrq', k.startsWith('xrq')); document.body.classList.toggle('cdoff', k === 'xoff');
  if (!n || !m || !t || t.status === 'llego' || n.on()) return;
  const leg = t.id + t.status, re = c.leg === leg; c.leg = leg; n.start({ ...M.tripNav(t), re });
}
// Radar alrededor del conductor mientras espera
function radar(ll) {
  const m = M.map(); if (!ll) { if (c.rad && m) m.removeLayer(c.rad); c.rad = null; return; }
  if (c.rad) { c.rad.setLatLng(ll); return; }
  c.rad = L.marker(ll, { interactive: false, keyboard: false, zIndexOffset: -500, icon: L.divIcon({ className: '', iconSize: [300, 300], iconAnchor: [150, 150], html: '<div class="cd-rad"><u></u><i></i><i></i><i></i></div>' }) }).addTo(m);
}
// En qué momento está, para encuadrar el mapa una vez por cada uno
const mode = () => S.dTrip ? 't' : c.end ? 'c' : S.driver.online ? open().length ? 'r' : 'w' : 'o';

/* ---------- Buscar a dónde ir ---------- */
function find() {
  if ($('#hfind')) return; const prev = document.activeElement, el = document.createElement('div'); let seq = 0, tm = 0, q = '', web = [], busy = false, Lst = [];
  el.id = 'hfind'; el.className = 'hf'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '¿A dónde vas?');
  el.innerHTML = `<div class="hf-h"><button type="button" data-f="x" aria-label="Volver">${ic('back')}</button><input type="search" placeholder="Sitio, calle o tienda" maxlength="120" autocomplete="off" enterkeyhint="search" aria-label="Sitio, calle o tienda"></div><div class="hf-l"></div>`;
  const box = el.querySelector('.hf-l'), inp = el.querySelector('input'), nm = M.norm;
  const paintL = () => {
    const sh = M.shops().filter(b => b.lat != null && (!q || nm(b.name).includes(nm(q)))).map(b => ({ n: b.name, k: 'Tienda', ll: [b.lat, b.lng] })), P0 = q ? M.localSearch(q) : ['plaza bolivar', 'terminal', 'hospital', 'mercado'].flatMap(x => M.localSearch(x).slice(0, 1));
    Lst = P0.filter(x => x.ll).concat(sh.slice(0, q ? 8 : 6), web.filter(x => M.distKm(M.center, x.ll) < 60).slice(0, 5)).filter((x, i, A) => A.findIndex(y => nm(y.n) === nm(x.n)) === i);
    box.innerHTML = (Lst.length ? '<h3>Te llevamos calle por calle</h3>' + Lst.map((x, i) => `<button type="button" class="hf-i" data-f="${i}"><span>${ic(x.k === 'Tienda' ? 'shop' : 'end')}</span><span><b>${esc(x.n)}</b>${x.k ? `<small>${esc(x.k)}</small>` : ''}</span>${S.me ? `<strong>${kmf(M.distKm(S.me, x.ll))}</strong>` : ''}</button>`).join('') : busy ? '' : `<p class="hf-n">No encontramos «${esc(q)}». Prueba con un sitio cercano.</p>`) + (busy ? '<p class="hf-n" role="status">Buscando más…</p>' : '');
  };
  const close = () => { seq++; clearTimeout(tm); el.remove(); document.body.classList.remove('hf-on'); document.removeEventListener('keydown', esq); if (prev && prev.isConnected) prev.focus({ preventScroll: true }); }, esq = e => { if (e.key === 'Escape') close(); };
  const act = f => { const x = f === 'x' ? null : Lst[+f]; NAV().unlock(); close(); if (x) { c.pg = ''; NAV().start({ name: x.n, lat: x.ll[0], lng: x.ll[1], ico: x.k === 'Tienda' ? '🏪' : '🏁', k: x.k === 'Tienda' ? 'tienda' : 'destino' }); M.render(); } };
  el.addEventListener('input', () => { q = inp.value.trim(); web = []; clearTimeout(tm); const n = ++seq; busy = q.length >= 3; paintL(); if (busy) tm = setTimeout(() => M.photon(q).then(x => { if (n === seq) web = x || []; }).catch(() => {}).finally(() => { if (n === seq) { busy = false; paintL(); } }), 400); });
  el.addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) act(b.dataset.f); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (q && Lst.length && !busy) act('0'); else inp.blur(); } });
  document.addEventListener('keydown', esq); document.body.appendChild(el); document.body.classList.add('hf-on'); paintL(); inp.focus({ preventScroll: true });
}

/* ---------- Toques ---------- */
const goPage = v => { c.pg = v; if (v === 'gan') c.day = 6; M.render(); const h = panel.querySelector('.cd-pg'); if (h) h.focus({ preventScroll: true }); };
panel.addEventListener('click', e => {
  if (!on()) return; const sl = e.target.closest('.cd-sl');
  if (sl) { if (!e.detail && !sl._d) finish(sl); else if (!sl._d) { sl.classList.remove('hint'); void sl.offsetWidth; sl.classList.add('hint'); } return; } // un toque suelto no termina el viaje; con teclado o lector de pantalla, sí
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, v = b.dataset.v;
  if (NAV() && /^(online|accept|advance|dshnav|avok)$/.test(a)) NAV().unlock(); // el iPhone solo deja hablar después de un toque
  if (!a.startsWith('cd')) return;
  if (a === 'cdpg') goPage(v); else if (a === 'cdfind') find(); else if (a === 'cdnx') NAV().stop();
  else if (a === 'cdno') { c.skip.add(+v); c.i = 0; M.refit(); M.render(); } else if (a === 'cdundo') { c.skip.clear(); c.i = 0; M.refit(); M.render(); } else if (a === 'cdmore') { c.i++; M.refit(); M.render(); }
  else if (a === 'cdask') { c.ask = !c.ask; c.why = ''; M.render(); if (c.ask) { const g = panel.querySelector('.cd-ng'); if (g) g.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
  else if (a === 'cdfopen') { c.ask = 'free'; c.why = ''; M.render(); const g = panel.querySelector('.cd-fr'); if (g) g.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  else if (a === 'cdfw') { c.why = c.why === v ? '' : v; const x = panel.querySelector('[data-cdwhy]'); if (x) x.value = ''; panel.querySelectorAll('[data-a=cdfw]').forEach(y => y.setAttribute('aria-pressed', y.dataset.v === c.why)); }
  else if (a === 'cdfree') { const x = panel.querySelector('[data-cdwhy]'), w = ((x && x.value.trim()) || c.why || '').trim(); if (w.length < 5) { M.toast('Toca un motivo o escribe qué pasó.'); return; } M.free(w); }
  else if (a === 'cdnogo') M.noGo(v);
  else if (a === 'cddet') { c.more = !c.more; M.render(); }
  else if (a === 'cdmsg') { b.disabled = true; M.chatSend(v).then(ok => { if (ok) { b.classList.add('ok'); M.toast('Mensaje enviado.', 'ok'); } else b.disabled = false; }); }
  else if (a === 'cdday') { c.day = +v; panel.querySelectorAll('.cd-wk button').forEach((x, i) => x.setAttribute('aria-pressed', i === c.day)); const d = $('#cdday'); if (d) { const o = parseFloat(d.querySelector('strong').textContent.slice(1)) || 0; d.innerHTML = dayTop(); count(d.querySelector('strong'), o, week()[c.day].v); } }
  else if (a === 'cdpaid') { const t = c.end; c.end = null; c.fin = { gain: t.total - t.commission }; try { localStorage.removeItem('mg_cobro'); } catch (e2) { /* sin espacio */ } M.render(); }
  else if (a === 'cdfin') { c.gain = Math.max(0, today() - c.fin.gain); c.fin = null; M.refit(); M.render(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && on() && c.pg && !document.querySelector('.hf,.am-ov,.phbig,.csheet')) goPage(c.pg.startsWith('c:') ? 'cue' : ''); });
// Deslizar para terminar: evita finalizar por error
const finish = b => { b.style.setProperty('--x', b.clientWidth - 66 + 'px'); M.advance(b.dataset.sl, b).then(() => { if (b.isConnected && !b.disabled) back(b); }); };
const back = b => { b.classList.add('bk'); b.style.setProperty('--x', '0px'); };
panel.addEventListener('pointerdown', e => { const b = e.target.closest('.cd-sl'); if (!b || b.disabled) return; c.slide = { b, x: e.clientX, d: 0 }; b._d = 0; b.classList.remove('bk', 'hint'); try { b.setPointerCapture(e.pointerId); } catch (e2) { /* sin captura */ } });
panel.addEventListener('pointermove', e => { const s = c.slide; if (!s) return; s.d = Math.max(0, Math.min(s.b.clientWidth - 66, e.clientX - s.x)); if (s.d > 6) s.b._d = 1; s.b.style.setProperty('--x', s.d + 'px'); });
const drop = e => { const s = c.slide; if (!s) return; c.slide = null; if (e.type === 'pointerup' && s.d > (s.b.clientWidth - 66) * .7) finish(s.b); else back(s.b); setTimeout(() => { s.b._d = 0; }, 50); };
panel.addEventListener('pointerup', drop); panel.addEventListener('pointercancel', drop);

// El viaje terminó: queda en pantalla cuánto cobrar (si se cierra la app, vuelve a salir durante 20 minutos)
function ended(t, p) { c.more = c.ask = false; c.end = { ...t, p: p ? { full_name: p.full_name } : null }; try { localStorage.setItem('mg_cobro', JSON.stringify({ u: uid(), at: Date.now(), t: c.end })); } catch (e) { /* sin espacio */ } }
function restore() { try { const x = JSON.parse(localStorage.getItem('mg_cobro') || 'null'); if (!x) return; if (x.u === uid() && Date.now() - x.at < 12e5 && !S.dTrip) c.end = c.end || x.t; else localStorage.removeItem('mg_cobro'); } catch (e) { /* dato dañado */ } }
return { on, paint, after, radar, mode, ended, restore, reset: () => { c.ask = c.more = false; }, first: () => open()[c.i % Math.max(1, open().length)], list: open, page: v => { c.pg = v; }, home: () => { c.pg = ''; c.end = c.fin = null; }, idle: () => !c.end && !c.fin,
  typing: () => !!c.pg && !!document.activeElement && panel.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) };
};
