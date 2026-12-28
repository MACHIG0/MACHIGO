/* Amigos: agregar pasajeros y conductores de confianza, chatear y pedirles el viaje directo.
   Se descarga solo al abrirlo. En vivo únicamente mientras hay un chat abierto. */
window.MGAM = function (A) { // A: { S, sb, esc, uid, avatarIn, timeAgo, toast, toastErr, sfx, first, VEH, link, brand, ask(driverId), badge(n), closed() }
  const { S, sb, esc, uid, avatarIn, toast, toastErr } = A;
  let D = null, cur = null, msgs = [], ch = null, busy = false, menu = false, inv = null, tick = 0, el = null, draft = '', box = null, prev = null;
  const nm = x => A.first(x.name) || 'Tu amigo', drv = x => x.driver, hr = d => new Date(d).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
  const av = (x, c) => `<span class="am-av ${c || ''}${x.driver && x.driver.online ? ' on' : ''}" aria-hidden="true">${avatarIn({ avatar_url: x.avatar_url, full_name: x.name })}</span>`;
  const veh = d => d.vehicle_type === 'moto' ? '🛵' : '🚗';
  const state = x => !drv(x) ? 'Pasajero' : `${veh(drv(x))} ${drv(x).busy ? 'En un viaje ahora' : drv(x).online ? 'Disponible ahora' : 'Desconectado'}`;
  async function load() { const { data, error } = await sb.rpc('friends_home'); if (error) { toastErr(error); D = D || { list: [], sug: [], code: null, bad: true }; } else D = data; count(); if (cur) cur = D.list.find(x => x.id === cur.id) || cur; }
  const count = () => A.badge(D.list.reduce((n, x) => n + (x.st === 'in' || x.unread ? 1 : 0), 0));

  /* ---------- lista ---------- */
  function row(x) {
    const l = x.last, d = drv(x);
    return `<div class="am-r${x.unread ? ' un' : ''}"><button type="button" class="am-o" data-q="open" data-v="${x.id}">${av(x)}<span class="am-t"><b>${esc(x.name)}</b><small${d && d.online && !d.busy ? ' class="ok"' : ''}>${state(x)}</small>${l ? `<small class="am-l">${l.mine ? 'Tú: ' : ''}${esc(l.body)}</small>` : ''}</span>${x.unread ? `<i class="am-n" aria-label="${x.unread} sin leer">${x.unread}</i>` : ''}</button>
      ${d ? `<button type="button" class="am-go" data-q="ask" data-v="${x.id}">Pedir<br>viaje</button>` : `<button type="button" class="am-go alt" data-q="open" data-v="${x.id}">Escribir</button>`}</div>`;
  }
  function list() {
    const L = D.list, G = s => L.filter(x => x.st === s), F = G('amigos').sort((a, b) => (b.unread > 0) - (a.unread > 0) || !!(drv(b) && drv(b).online) - !!(drv(a) && drv(a).online)), I = G('in'), O = G('out'), B = G('bloqueado');
    return `<div class="am-h"><div><h2>Mis amigos</h2><p>Escríbanse y pídanse viajes directo.</p></div><button type="button" class="am-x" data-q="x" aria-label="Cerrar">✕</button></div>
    <div class="am-b">
      ${inv ? `<div class="am-inv">${av(inv, 'lg')}<h3>${esc(inv.name)} te invitó</h3><p>${inv.driver ? 'Maneja con ' + A.brand + '. Agrégalo para pedirle viajes directo.' : 'Agréguense para escribirse por ' + A.brand + '.'}</p><button type="button" class="btn" data-q="invok">Agregar a ${esc(inv.name)}</button><button type="button" class="linkbtn" data-q="invno">Ahora no</button></div>` : ''}
      ${I.length ? `<h3>Te quieren agregar</h3>${I.map(x => `<div class="am-r new"><div class="am-o">${av(x)}<span class="am-t"><b>${esc(x.name)}</b><small>${drv(x) ? veh(drv(x)) + ' Conductor' : 'Pasajero'}</small></span></div><button type="button" class="am-go" data-q="yes" data-v="${x.id}">Aceptar</button><button type="button" class="am-no" data-q="no" data-v="${x.id}" aria-label="Rechazar a ${esc(x.name)}">✕</button></div>`).join('')}` : ''}
      ${F.length ? F.map(row).join('') : inv || I.length ? '' : `<div class="am-e"><div class="am-ea" aria-hidden="true"><span>🛵</span><i>💬</i><span>🙋</span></div><h3>Tu gente de confianza, a un toque</h3><p>Agrega a ese conductor que siempre te busca, o a tus pasajeros fijos.</p></div>`}
      ${D.sug.length ? `<h3>Ya viajaron juntos</h3>${D.sug.map(x => `<div class="am-r"><div class="am-o">${av(x)}<span class="am-t"><b>${esc(x.name)}</b><small>${x.drove ? 'Te llevó' : 'Lo llevaste'} ${x.trips} ${x.trips === 1 ? 'vez' : 'veces'}</small></span></div><button type="button" class="am-go" data-q="add" data-v="${x.uid}">Agregar</button></div>`).join('').replace(/Lo llevaste/g, 'Viajó contigo')}` : ''}
      ${O.length ? `<h3>Esperando respuesta</h3>${O.map(x => `<div class="am-r"><div class="am-o">${av(x)}<span class="am-t"><b>${esc(x.name)}</b><small>Le avisamos que lo quieres agregar</small></span></div><button type="button" class="am-no" data-q="del" data-v="${x.id}" aria-label="Cancelar solicitud">✕</button></div>`).join('')}` : ''}
      ${B.length ? `<details class="am-bl"><summary>Bloqueados (${B.length})</summary>${B.map(x => `<div class="am-r"><div class="am-o">${av(x)}<span class="am-t"><b>${esc(x.name)}</b></span></div><button type="button" class="am-go alt" data-q="unb" data-v="${x.id}">Desbloquear</button></div>`).join('')}</details>` : ''}
      ${D.bad ? '<button type="button" class="btn2" data-q="again">Reintentar</button>' : ''}
    </div>
    <div class="am-f"><button type="button" class="btn vbig" data-q="share">Invitar con mi enlace</button></div>`;
  }
  /* ---------- chat ---------- */
  const bub = m => `<div class="am-m${m.sender === uid() ? ' me' : ''}${m.pop ? ' pop' : ''}"><span>${esc(m.body)}</span><small>${hr(m.created_at)}</small></div>`;
  const day = d => { const t = new Date(d), n = new Date(); return t.toDateString() === n.toDateString() ? 'Hoy' : t.toLocaleDateString('es-VE', { day: 'numeric', month: 'long' }); };
  function flow() { let k = ''; return msgs.map(m => { const d = day(m.created_at), h = d !== k ? `<p class="am-d">${d}</p>` : ''; k = d; return h + bub(m); }).join('') || `<p class="am-0">Salúdalo. Tu número no se comparte.</p>`; }
  const quick = x => drv(x) ? ['¿Estás disponible?', '¿Cuánto tardas en llegar?', 'Gracias 🙌'] : ['Estoy disponible 🛵', '¿Necesitas un viaje?', 'Voy en camino'];
  function chat() {
    const x = cur, d = drv(x);
    return `<div class="am-h ch"><button type="button" class="am-x" data-q="back" aria-label="Volver">‹</button>${av(x)}<div class="am-ht"><b>${esc(x.name)}</b><small>${state(x)}</small></div><button type="button" class="am-x" data-q="menu" aria-label="Más opciones" aria-expanded="${menu}">⋯</button></div>
      ${menu ? `<div class="am-mn"><button type="button" data-q="del" data-v="${x.id}">Quitar de mis amigos</button><button type="button" data-q="blk" data-v="${x.id}">Bloquear</button><button type="button" class="bad" data-q="rep" data-v="${x.id}">Reportar a ${A.brand}</button></div>` : ''}
      ${d ? `<div class="am-ride"><span><b>${esc(d.vehicle_desc || A.VEH[d.vehicle_type] || '')}</b><small>Placa ${esc(d.plate || '')} · ★ ${Number(d.rating || 5).toFixed(1).replace('.', ',')}</small></span><button type="button" class="btn" data-q="ask" data-v="${x.id}">Pedirle un viaje</button></div>` : ''}
      <div class="am-c" aria-live="polite">${flow()}</div>
      <div class="am-w"><div class="am-qk">${quick(x).map(q => `<button type="button" data-q="qk">${q}</button>`).join('')}</div>
      <form class="am-in"><input maxlength="300" placeholder="Escribe un mensaje…" autocomplete="off" enterkeyhint="send" aria-label="Mensaje" value="${esc(draft)}"><button aria-label="Enviar"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 20.5 21 12 3 3.5l2.2 7L14 12l-8.8 1.5z"/></svg></button></form></div>`;
  }
  function paint() { if (!el) return; box.className = 'vpov-box am' + (cur ? ' inch' : ''); box.innerHTML = !D ? '<div class="am-h"><h2>Mis amigos</h2><button type="button" class="am-x" data-q="x" aria-label="Cerrar">✕</button></div><div class="am-b">' + '<div class="am-sk"></div>'.repeat(4) + '</div>' : cur ? chat() : list(); if (cur) down(); }
  const down = () => { const c = box.querySelector('.am-c'); if (c) c.scrollTop = c.scrollHeight; };
  function add(m, live) {
    if (!cur || m.friend_id !== cur.id || msgs.some(x => x.id === m.id)) return; const mine = m.sender === uid(); msgs.push({ ...m, pop: live }); msgs.sort((a, b) => a.id - b.id);
    cur.last = { body: m.body, at: m.created_at, mine }; const c = box.querySelector('.am-c'); if (c) { c.innerHTML = flow(); down(); } msgs.forEach(x => { x.pop = false; });
    if (live && !mine) { A.sfx('alert'); if (!document.hidden) sb.rpc('friend_read', { p_id: cur.id }).then(() => {}, () => {}); }
  }
  const off = () => { if (ch) sb.removeChannel(ch); ch = null; clearInterval(tick); };
  async function pull(id) {
    const last = msgs.length ? msgs[msgs.length - 1].id : 0; let q = sb.from('friend_messages').select('*').eq('friend_id', id); q = last ? q.gt('id', last).order('id').limit(100) : q.order('id', { ascending: false }).limit(60);
    const { data } = await q; if (!cur || cur.id !== id) return; (data || []).slice().sort((a, b) => a.id - b.id).forEach(m => add(m, last > 0));
  }
  async function open(id) {
    const x = D.list.find(y => y.id === id && y.st === 'amigos'); if (!x) return; off(); cur = x; msgs = []; menu = false; draft = ''; const un = x.unread; x.unread = 0; count(); paint();
    ch = sb.channel('amigo-' + id).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'friend_messages', filter: 'friend_id=eq.' + id }, p => add(p.new, true)).subscribe();
    tick = setInterval(() => { if (!document.hidden) pull(id); }, 30000); // respaldo si se corta la conexión en vivo
    await pull(id); if (un) sb.rpc('friend_read', { p_id: id }).then(() => {}, () => {});
  }
  async function send(t) {
    t = String(t || '').trim(); if (!t || busy || !cur) return; busy = true; const id = cur.id, { data, error } = await sb.rpc('friend_send', { p_id: id, p_body: t }); busy = false; if (error) { toastErr(error); return; }
    if (t === draft.trim()) { draft = ''; const i = box.querySelector('.am-in input'); if (i) i.value = ''; } add(data, true);
  }
  async function act(id, a, msg) { const { error } = await sb.rpc('friend_answer', { p_id: id, p_action: a }); if (error) { toastErr(error); return false; } if (msg) toast(msg, 'ok'); off(); cur = null; await load(); paint(); return true; }
  async function plus(p) { const { data, error } = await sb.rpc('friend_add', p); if (error) { toastErr(error); return false; } toast(data === 'amigos' ? '¡Ya son amigos!' : 'Solicitud enviada. Te avisamos cuando acepte.', 'ok'); A.sfx('ok'); await load(); paint(); return true; }
  async function share() {
    if (!D.code) return; const u = A.link + D.code, d = S.driver && S.driver.status === 'aprobado', t = d ? `¡Hola! Soy conductor de ${A.brand}. Agrégame como amigo y pídeme tus viajes directo por la app 🛵` : `Agrégame en ${A.brand} para escribirnos y pedir viajes 🛵`;
    if (navigator.share) try { await navigator.share({ title: A.brand, text: t, url: u }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(t + ' ' + u); toast('Enlace copiado. Pégalo en WhatsApp.', 'ok'); } catch (e) { window.open('https://wa.me/?text=' + encodeURIComponent(t + ' ' + u), '_blank', 'noopener'); }
  }
  function close() { off(); cur = null; inv = null; if (el) el.remove(); el = null; document.removeEventListener('keydown', key); A.closed(); if (prev && prev.focus) prev.focus({ preventScroll: true }); }
  const key = e => { if (e.key === 'Escape') close(); };
  async function click(e) {
    if (e.target === el) { close(); return; } const b = e.target.closest('[data-q]'); if (!b) return; const q = b.dataset.q, id = +b.dataset.v, x = D && D.list.find(y => y.id === id);
    if (q === 'x') close(); else if (q === 'open') open(id); else if (q === 'back') { off(); cur = null; paint(); }
    else if (q === 'menu') { const i = box.querySelector('.am-in input'); draft = i ? i.value : ''; menu = !menu; paint(); } else if (q === 'qk') send(b.textContent); else if (q === 'share') share();
    else if (q === 'ask') { b.disabled = true; if (await A.ask(x)) close(); else b.disabled = false; }
    else if (q === 'invno') { inv = null; paint(); }
    else if (q === 'again') { D = null; paint(); await load(); paint(); }
    else {
      if (q === 'del' && x.st === 'amigos' && !window.confirm(`¿Quitar a ${nm(x)}? Se borra el chat.`)) return;
      if (q === 'blk' && !window.confirm(`¿Bloquear a ${nm(x)}? No podrá escribirte ni volver a agregarte.`)) return;
      if (q === 'rep' && !window.confirm(`¿Reportar a ${nm(x)}? ${A.brand} recibe una copia de los últimos mensajes y la persona queda bloqueada.`)) return;
      b.disabled = true; let ok = true;
      if (q === 'yes') ok = await act(id, 'aceptar', `¡Tú y ${nm(x)} ya son amigos!`); else if (q === 'no') ok = await act(id, 'rechazar'); else if (q === 'del') ok = await act(id, 'quitar'); else if (q === 'blk') ok = await act(id, 'bloquear', 'Bloqueado.'); else if (q === 'unb') ok = await act(id, 'desbloquear'); else if (q === 'rep') ok = await act(id, 'reportar', 'Recibimos tu reporte. Lo vamos a revisar.');
      else if (q === 'add') ok = await plus({ p_user: b.dataset.v }); else if (q === 'invok') { const c = inv; inv = null; ok = await plus({ p_code: c.code }); if (!ok) { inv = c; } }
      if (!ok) b.disabled = false;
    }
  }
  return {
    async open(o = {}) { // o: { code } enlace de invitación · { chat } abre el chat con esa persona (uid)
      if (!el) { prev = document.activeElement; el = document.createElement('div'); el.className = 'vpov am-ov'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Mis amigos'); box = document.createElement('div'); el.append(box); document.body.append(el);
        el.addEventListener('click', click); el.addEventListener('input', e => { if (e.target.closest('.am-in')) draft = e.target.value; }); el.addEventListener('submit', e => { e.preventDefault(); e.stopPropagation(); send(draft); }); document.addEventListener('keydown', key); }
      off(); cur = null; paint(); const [, c] = await Promise.all([load(), o.code ? sb.rpc('friend_card', { p_code: o.code }) : null]); if (!el) return;
      if (o.code) { const p = c && c.data; if (!p) toast('Ese enlace de amigo no sirve. Pide uno nuevo.', 'err'); else if (p.uid === uid()) toast('Ese es tu propio enlace. Mándaselo a tus amigos.'); else if (!D.list.some(x => x.uid === p.uid && x.st !== 'in')) inv = { ...p, code: o.code }; }
      paint(); const y = o.chat && D.list.find(x => x.uid === o.chat && x.st === 'amigos'); if (y) open(y.id);
    }, close, isOpen: () => !!el, refresh: async () => { if (el && !cur) { await load(); paint(); } }
  };
};
