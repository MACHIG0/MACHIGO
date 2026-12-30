/* Amigos y chats: agregar gente por teléfono, código o amigos en común; escribirse, mandarse productos, sitios y el viaje; y grupos.
   Se descarga solo al abrirlo. En vivo únicamente mientras hay un chat abierto. */
window.MGAM = function (A) { // A: { S, sb, esc, uid, avatarIn, toast, toastErr, sfx, first, fx, VEH, link, brand, ask(friend), home(D), closed(), qr(), scan(), places(q), find(q), shop(biz, prod), goto(n, ll), photo(u) }
  const { S, sb, esc, uid, avatarIn, toast, toastErr, fx } = A;
  let D = null, cur = null, msgs = [], ch = null, busy = false, inv = null, tick = 0, el = null, draft = '', box = null, prev = null;
  let v = 'list', sheet = '', tray = '', q = '', tel = '', found = null, gname = '', pick = new Set(), give = null, prods = null, prodT = 0, spots = null, seq = 0, anim = true, only = false;
  const nm = x => A.first(x.name) || 'Tu amigo', drv = x => x && x.driver, key = x => x.k + x.id;
  const hr = d => new Date(d).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' }), sameDay = (a, b) => a.toDateString() === b.toDateString();
  const day = d => { const t = new Date(d), n = new Date(), y = new Date(n - 864e5); return sameDay(t, n) ? 'Hoy' : sameDay(t, y) ? 'Ayer' : t.toLocaleDateString('es-VE', { day: 'numeric', month: 'long' }); };
  const when = d => { const k = day(d); return k === 'Hoy' ? hr(d) : k === 'Ayer' ? k : new Date(d).toLocaleDateString('es-VE', { day: 'numeric', month: 'short' }); };
  const face = x => avatarIn({ avatar_url: x.avatar_url, full_name: x.name });
  const av = (x, c) => x.k === 'g' ? `<span class="am-av g ${c || ''}" aria-hidden="true">${x.members.slice(0, 4).map(m => `<i>${face(m)}</i>`).join('')}</span>` : `<span class="am-av ${c || ''}${x.driver && x.driver.online ? ' on' : ''}" aria-hidden="true">${face(x)}</span>`;
  const state = x => x.k === 'g' ? x.members.map(m => m.uid === uid() ? 'tú' : nm(m)).join(', ') : !drv(x) ? 'Tu amigo' : drv(x).busy ? 'En un viaje ahora' : drv(x).online ? 'Disponible ahora' : 'Conductor, desconectado';
  const fri = () => D.list.filter(x => x.st === 'amigos'), all = () => fri().concat(D.groups).sort((a, b) => (b.unread > 0) - (a.unread > 0) || Date.parse(b.last ? b.last.at : 0) - Date.parse(a.last ? a.last.at : 0));
  const byKey = k => all().find(x => key(x) === k);
  async function load() {
    const { data, error } = await sb.rpc('friends_home');
    if (error) { toastErr(error); D = D || { list: [], sug: [], mut: [], groups: [], code: null, prefs: {}, bad: true }; }
    else { D = data; D.list.forEach(x => { x.k = 'f'; }); D.groups = (D.groups || []).map(g => ({ ...g, k: 'g' })); D.mut = D.mut || []; D.prefs = D.prefs || {}; }
    if (cur) cur = byKey(key(cur)) || cur; count();
  }
  const count = () => { if (!D.bad) A.home(D); };
  const P = { back: 'M15 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18', s: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4', qr: 'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h2v2M20 14v6h-6', cam: 'M4 8h4l2-3h4l2 3h4v11H4ZM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', grp: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 19c0-3 2-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6M17 14c3 0 4 2 4 5', pin: 'M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21ZM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z', ok: 'M5 12l5 5 9-10', bag: 'M5 8h14l-1 12H6ZM9 8V6a3 3 0 0 1 6 0v2', moto: 'M6 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM9 16h4l3-6h-5l-3 3M14 6h2l2 7', dots: 'M5 12h.01M12 12h.01M19 12h.01', mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3', stk: 'M20 13V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h6zM13 20v-4a3 3 0 0 1 3-3h4M9 10h.01M14 10h.01M9 13.500c.8.700 1.700 1 2.700 1', del: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13' };
  const ic = (k, s = 24) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[k]}"/></svg>`;
  const ib = (k, l, i, s) => `<button type="button" class="am-ib" data-q="${k}" aria-label="${l}">${ic(i, s)}</button>`;
  const top = (t, r = '') => `<header class="am-h">${ib('back', 'Volver', 'back')}<h2>${t}</h2>${r}</header>`;

  /* ---------- lista de chats ---------- */
  const pv = x => { const l = x.last; if (!l) return x.k === 'g' ? 'Grupo nuevo' : 'Escríbele algo'; const by = x.k === 'g' && !l.mine ? x.members.find(m => m.uid === l.by) : null; return (l.mine ? 'Tú: ' : by ? nm(by) + ': ' : '') + l.body.replace(/^(Te mandó|Mandó) un sticker$/, 'Sticker'); };
  const row = x => `<button type="button" class="am-r${x.unread ? ' un' : ''}" data-q="open" data-v="${key(x)}">${av(x)}<span class="am-t"><b>${esc(x.name)}</b><small>${esc(pv(x))}</small></span><span class="am-e">${x.last ? when(x.last.at) : ''}${x.unread ? `<i aria-label="${x.unread} sin leer">${x.unread}</i>` : x.muted ? '<em>Silenciado</em>' : ''}</span></button>`;
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const rows = () => { const L = all().filter(x => norm(x.name).includes(norm(q.trim()))); return L.map(row).join('') || `<p class="am-mut">No tienes un chat con ese nombre.</p>`; };
  const person = (x, sub, btn) => `<div class="am-r">${av(x)}<span class="am-t"><b>${esc(x.name)}</b><small>${sub}</small></span>${btn}</div>`;
  const go = (k, t, val, c = '') => `<button type="button" class="am-go ${c}" data-q="${k}" data-v="${val}">${t}</button>`;
  function sugs() {
    const have = new Set(), L = [];
    D.sug.forEach(x => { have.add(x.uid); L.push(person(x, `${x.drove ? 'Te llevó' : 'Viajó contigo'} ${x.trips} ${x.trips === 1 ? 'vez' : 'veces'}`, go('add', 'Agregar', x.uid))); });
    D.mut.forEach(x => { if (!have.has(x.uid)) L.push(person(x, `${x.n} ${x.n === 1 ? 'amigo' : 'amigos'} en común`, go('add', 'Agregar', x.uid))); });
    return L.length ? `<section><h3>Quizás los conoces</h3>${L.join('')}</section>` : '';
  }
  const ask = x => `<div class="am-box w"><div class="am-r">${av(x)}<span class="am-t"><b>${esc(x.name)}</b><small>${drv(x) ? 'Conductor. ' : ''}Quiere agregarte</small></span></div><div class="am-2">${go('no', 'Ahora no', x.id, 'l')}${go('yes', 'Aceptar', x.id)}</div></div>`;
  const hero = () => `<div class="am-hero"><img src="st/dias.webp" width="150" height="150" alt=""><h2>Escríbete con tu gente</h2><p>Manda un sticker, una tienda o avisa que vas llegando.</p><button type="button" class="am-go y" data-q="toadd">Buscar amigos</button></div>`;
  function list() {
    const L = all(), I = D.list.filter(x => x.st === 'in'), B = D.list.filter(x => x.st === 'bloqueado');
    return top('Chats', ib('togroup', 'Nuevo grupo', 'grp') + ib('toadd', 'Agregar amigos', 'plus', 27)) + `<div class="am-b">
      ${inv ? `<div class="am-box w c">${av(inv, 'lg')}<h3>${esc(inv.name)} te invitó</h3><p>${inv.driver ? 'Maneja con ' + A.brand + '. Agrégalo para pedirle viajes directo.' : 'Agréguense para escribirse por ' + A.brand + '.'}</p><div class="am-2">${go('invno', 'Ahora no', '', 'l')}${go('invok', 'Agregar', '')}</div></div>` : ''}
      ${I.map(ask).join('')}
      ${L.length ? `${L.length > 5 ? `<label class="am-f">${ic('s', 21)}<input id="am-q" placeholder="Buscar un chat" value="${esc(q)}" autocomplete="off" aria-label="Buscar un chat"></label>` : ''}<div id="am-ls">${rows()}</div>` : inv || I.length ? '' : hero()}
      ${sugs()}
      ${B.length ? `<details class="am-bl"><summary>Bloqueados (${B.length})</summary>${B.map(x => person(x, 'No puede escribirte', go('unb', 'Desbloquear', x.id, 'l'))).join('')}</details>` : ''}
      ${D.bad ? go('again', 'Reintentar', '') : ''}</div>`;
  }
  /* ---------- agregar ---------- */
  function foundHTML() {
    if (!found) return ''; const x = found;
    if (x.none) return `<div class="am-box w"><b>Ese número no aparece</b><p>Puede que no use ${A.brand} o que prefiera no salir. Mándale tu enlace.</p>${go('share', 'Mandar mi enlace', '')}</div>`;
    if (x.me) return '<div class="am-box"><b>Ese es tu número</b><p>Busca el de un amigo.</p></div>';
    return `<div class="am-box">${person(x, x.driver ? 'Conductor de ' + A.brand : 'Usa ' + A.brand, x.st === 'amigos' ? '<em>Ya son amigos</em>' : x.st === 'out' ? '<em>Enviada</em>' : go('addtel', x.st === 'in' ? 'Aceptar' : 'Agregar', ''))}</div>`;
  }
  const sw = (k, t, on) => `<button type="button" class="am-sw" role="switch" aria-checked="${!!on}" data-q="pref" data-v="${k}"><span>${t}</span><i></i></button>`;
  function addV() {
    const O = D.list.filter(x => x.st === 'out');
    return top('Agregar amigos') + `<div class="am-b"><section><h3>¿Tienes su número?</h3><form class="am-f" data-f="tel"><input id="am-tel" type="tel" inputmode="tel" placeholder="0412 123 4567" value="${esc(tel)}" autocomplete="off" aria-label="Número de teléfono"><button class="am-go">Buscar</button></form><div id="am-fd" aria-live="polite">${foundHTML()}</div></section>
      <div class="am-2"><button type="button" class="am-ti" data-q="toqr"><span>${ic('qr')}</span>Mi código<small>Para que te escaneen</small></button><button type="button" class="am-ti" data-q="scan"><span>${ic('cam')}</span>Escanear<small>El código de tu amigo</small></button></div>
      <button type="button" class="am-go w l" data-q="share">Mandar mi enlace por WhatsApp</button>
      ${sugs()}
      ${O.length ? `<section><h3>Esperando respuesta</h3>${O.map(x => person(x, 'Le avisamos que lo quieres agregar', `<button type="button" class="am-ib m" data-q="del" data-v="${x.id}" aria-label="Cancelar solicitud a ${esc(x.name)}">${ic('x', 20)}</button>`)).join('')}</section>` : ''}
      <section><h3>Quién te encuentra</h3>${sw('phone', 'Quien ya tiene mi número', D.prefs.phone)}${sw('friends', 'Los amigos de mis amigos', D.prefs.friends)}<p class="am-mut">Nadie te puede escribir hasta que lo aceptes, y tu número nunca se muestra.</p></section></div>`;
  }
  const qrV = () => top('Mi código') + `<div class="am-b"><div class="am-qr">${av({ name: (S.profile || {}).full_name, avatar_url: (S.profile || {}).avatar_url }, 'lg')}<h2>Agrégame en ${A.brand}</h2><div id="am-qr"></div><p>Que lo escanee con la cámara del teléfono.</p></div><button type="button" class="am-go w" data-q="share">Mandar mi enlace</button><button type="button" class="am-go w l" data-q="scan">Escanear el de un amigo</button></div>`;
  async function drawQR() { try { const Q = await A.qr(), k = Q(0, 'M'); k.addData(A.link + D.code); k.make(); const e = box && box.querySelector('#am-qr'); if (e) { e.innerHTML = k.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); const s = e.querySelector('svg'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Tu código QR'); } } catch (e) { toast('No se pudo preparar el código. Revisa tu conexión.', 'err'); } }
  /* ---------- grupos ---------- */
  function groupV() {
    const g = v === 'gadd' ? cur : null, inn = new Set(g ? g.members.map(m => m.uid) : []), F = fri().filter(x => !inn.has(x.uid)), n = pick.size, left = 20 - (g ? g.members.length : 1);
    return top(g ? 'Agregar al grupo' : 'Nuevo grupo') + `<div class="am-b">${g ? '' : `<label class="am-f"><input id="am-gn" maxlength="30" placeholder="Nombre del grupo" value="${esc(gname)}" autocomplete="off" aria-label="Nombre del grupo"></label>`}
      <section><div class="am-sec"><h3>¿Quiénes van?</h3><small id="am-gc">${20 - left + n} de 20</small></div>${F.length ? F.map(x => `<button type="button" class="am-r" data-q="pick" data-v="${x.uid}" aria-pressed="${pick.has(x.uid)}">${av(x)}<span class="am-t"><b>${esc(x.name)}</b><small>${state(x)}</small></span><span class="am-ck">${ic('ok', 17)}</span></button>`).join('') : `<p class="am-mut">${g ? 'Ya están todos tus amigos en este grupo.' : 'Agrega amigos primero para armar un grupo.'}</p>${go('toadd', 'Buscar amigos', '')}`}</section></div>
      <div class="am-w"><button type="button" class="am-go w" id="am-mk" data-q="mk" ${ready() ? '' : 'disabled'}>${mkT()}</button></div>`;
  }
  const ready = () => v === 'gadd' ? pick.size > 0 : pick.size > 1 && gname.trim(), mkT = () => v === 'gadd' ? 'Agregar' : pick.size < 2 ? 'Escoge al menos 2 amigos' : gname.trim() ? 'Crear grupo' : 'Ponle nombre al grupo';
  const mkPaint = () => { const b = box.querySelector('#am-mk'); if (b) { b.disabled = !ready(); b.textContent = mkT(); } const c = box.querySelector('#am-gc'); if (c) c.textContent = (v === 'gadd' ? cur.members.length : 1) + pick.size + ' de 20'; };
  /* ---------- stickers y notas de voz ---------- */
  const STK = { voy: '¡Voy saliendo!', aqui: 'Aquí mismito', dale: '¡Dale pues!', llegue: '¡Ya llegué!', cinco: '5 minuticos', donde: '¿Dónde estás?', gracias: '¡Gracias!', cambio: '¿Tienes cambio?', dias: '¡Buenos días!', calor: '¡Qué calor!', luz: 'Se fue la luz', molleja: '¡Qué molleja!' };
  const MAX = 60, mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const SEND = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 20.500 21 12 3 3.500l2.200 7L14 12l-8.800 1.500z"/></svg>';
  const PLAY = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.500v15l12-7.500z"/></svg>', PAUSE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
  let rec = null, au = null, playing = null; const blobs = new Map(), trips = new Map();
  // Onda fija según el id: adorno, no mide el audio
  const wave = id => Array.from({ length: 26 }, (_, i) => `<i style="height:${28 + Math.abs(Math.sin(id * 1.7 + i * 1.3) * 42 + Math.sin(i * .7 + id) * 26)}%"></i>`).join('');
  const pic = (u, k) => u ? `<img src="${esc(A.photo(u))}" alt="" loading="lazy" decoding="async">` : ic(k, 30);
  function liveHTML(m) {
    const t = trips.get(m.id), me = m.sender === uid(), who = me ? 'Vas' : (cur.k === 'g' ? nm(member(m.sender)) : nm(cur)) + ' va', on = !t || !['fin', 'no'].includes(t.st) && !t.off;
    const p = t && t.st === 'en_viaje' && t.left != null && t.km ? Math.max(.08, Math.min(.92, 1 - t.left / t.km)) : t && t.st === 'en_viaje' ? .4 : .08, min = t && t.left != null ? Math.max(1, Math.round(t.left / 24 * 60)) : 0;
    const s = !t ? 'Buscando por dónde va…' : t.st === 'fin' ? 'Ya llegó' : t.st === 'no' ? 'El viaje se canceló' : t.off ? 'Terminó' : t.st === 'en_viaje' ? (min ? `Llega en unos ${min} min` : 'Va en camino') : 'El conductor lo está buscando';
    return `<div class="am-lv${on ? '' : ' end'}"><div class="am-rt" aria-hidden="true"><i style="--p:${p * 100}%"><b>${ic(m.data && m.data.v === 'carro' ? 'pin' : 'moto', 20)}</b></i></div><b>${t && t.st === 'fin' ? 'Viaje terminado' : who + ' en camino'}</b><small>A ${esc((m.data || {}).d || 'su destino')}</small><p>${s}</p></div>`;
  }
  function inner(m) {
    const d = m.data || {};
    if (m.kind === 'sticker' && STK[m.media]) return `<img class="am-st s-${m.media}" src="st/${m.media}.webp" width="150" height="150" alt="${STK[m.media]}">`;
    if (m.kind === 'voz') return `<div class="am-v" data-m="${m.id}"><button type="button" data-q="play" data-v="${m.id}" aria-label="Escuchar nota de voz de ${m.secs} segundos">${PLAY}</button><span class="am-wv" aria-hidden="true">${wave(m.id)}</span><time>${mmss(m.secs || 0)}</time></div>`;
    if (m.kind === 'producto' && d.biz) return `<div class="am-pd"><span class="i">${pic(d.img, 'bag')}</span><b>${esc(d.n)}</b><small>${esc(d.b)} · ${fx(d.p)}</small><button type="button" class="am-go" data-q="shop" data-v="${+d.biz}|${+d.id}">Ver y pedir</button></div>`;
    if (m.kind === 'tienda' && d.id) return `<div class="am-pd t"><span class="i">${pic(d.img, 'bag')}</span><b>${esc(d.n)}</b><button type="button" class="am-go" data-q="shop" data-v="${+d.id}|">Ver tienda</button></div>`;
    if (m.kind === 'lugar' && d.lat != null) return `<div class="am-pl"><b>${ic('pin', 22)}${esc(d.n)}</b><button type="button" class="am-go" data-q="goto" data-v="${m.id}">Ir para allá</button></div>`;
    if (m.kind === 'viaje') return liveHTML(m);
    return `<span>${esc(m.body)}</span>`;
  }
  /* Los audios viven en el teléfono (IndexedDB). El servidor solo los pasa: al llegar se borran de allá. */
  let dbP = null; const VDB = 'machigo-voces', KEEP = 80;
  const idb = () => dbP || (dbP = new Promise((ok, no) => { const q = indexedDB.open(VDB, 1); q.onupgradeneeded = () => q.result.createObjectStore('v', { keyPath: 'k' }).createIndex('t', 't'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }).catch(e => { dbP = null; throw e; }));
  const vTx = async (mode, f) => { const d = await idb(); return new Promise((ok, no) => { const t = d.transaction('v', mode), q = f(t.objectStore('v')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); }); };
  async function vPut(k, blob) {
    const buf = await blob.arrayBuffer(); await vTx('readwrite', o => o.put({ k, t: Date.now(), ty: blob.type, buf }));
    try { const K = await vTx('readonly', o => o.index('t').getAllKeys()); if (K && K.length > KEEP) await vTx('readwrite', o => { K.slice(0, K.length - KEEP).forEach(x => o.delete(x)); return null; }); } catch (e) { /* luego */ }
  }
  const vGet = async k => { try { const x = await vTx('readonly', o => o.get(k)); return x ? new Blob([x.buf], { type: x.ty }) : null; } catch (e) { return null; } };
  const vJobs = new Map();
  // Devuelve la dirección para oírla. Si viene de camino, la guarda en este teléfono y la borra del servidor.
  function vLoad(m) {
    if (blobs.has(m.media)) return Promise.resolve(blobs.get(m.media)); if (vJobs.has(m.media)) return vJobs.get(m.media);
    const j = (async () => {
      let b = await vGet(m.media);
      if (!b) {
        const { data, error } = await sb.storage.from('friend-voices').download(m.media); if (error || !data) throw error || new Error('sin audio'); b = data;
        if (m.sender !== uid()) { try { await vPut(m.media, b); sb.storage.from('friend-voices').remove([m.media]).then(() => {}, () => {}); } catch (e) { /* sin espacio: queda allá hasta que venza */ } }
      }
      const u = URL.createObjectURL(b); blobs.set(m.media, u); return u;
    })().finally(() => vJobs.delete(m.media)); vJobs.set(m.media, j); return j;
  }
  const vTake = L => L.filter(m => m.kind === 'voz' && m.sender !== uid() && Date.now() - Date.parse(m.created_at) < 1728e5).forEach(m => vLoad(m).catch(() => {}));
  const vEl = id => box && box.querySelector(`.am-v[data-m="${id}"]`);
  function vPaint(m, on, k) { const e = vEl(m.id); if (!e) return; const b = e.querySelector('button'); if (b.dataset.on !== String(on)) { b.dataset.on = on; b.innerHTML = on ? PAUSE : PLAY; } e.classList.remove('ld'); e.querySelectorAll('.am-wv i').forEach((x, i) => x.classList.toggle('on', i / 26 < k)); e.querySelector('time').textContent = mmss(on || k ? (m.secs || 0) * k : m.secs || 0); }
  function hush() { if (au) { au.onended = au.ontimeupdate = au.onerror = null; au.pause(); } if (playing) vPaint(playing, false, 0); playing = null; }
  async function play(id) {
    const m = msgs.find(x => x.id === id); if (!m) return;
    if (playing === m && au) { if (au.paused) { au.play().catch(() => {}); vPaint(m, true, au.currentTime / m.secs); } else { au.pause(); vPaint(m, false, au.currentTime / m.secs); } return; }
    hush(); playing = m; au = au || new Audio();
    let u = blobs.get(m.media);
    if (!u) { // todavía no ha llegado o no se ha abierto
      const e = vEl(id); if (e) e.classList.add('ld'); au.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='; au.onerror = null; au.play().catch(() => {}); // iPhone: el permiso para sonar se pide en el toque
      try { u = await vLoad(m); } catch (x) { if (playing === m) playing = null; toast(navigator.onLine === false ? 'Sin conexión. Intenta otra vez.' : 'Esta nota de voz ya no está en este teléfono.', 'err'); return; } finally { if (e) e.classList.remove('ld'); }
    }
    if (playing !== m) return;
    au.src = u; au.ontimeupdate = () => vPaint(m, !au.paused, Math.min(1, au.currentTime / (m.secs || 1))); au.onended = () => { playing = null; vPaint(m, false, 0); };
    au.onerror = () => { hush(); toast('Tu teléfono no puede reproducir esta nota de voz.', 'err'); };
    try { await au.play(); vPaint(m, true, 0); } catch (e) { if (playing === m) { vPaint(m, false, 0); playing = null; } }
  }
  const recHTML = () => `<div class="am-rec" role="group" aria-label="Grabando nota de voz"><button type="button" class="del" data-q="recx" aria-label="Borrar">${ic('del')}</button><span class="am-rd${rec.done ? ' off' : ''}"></span><b id="am-rt">${mmss(rec.s)}</b><span class="am-mt" aria-hidden="true">${'<i></i>'.repeat(18)}</span><button type="button" class="go" data-q="recgo" aria-label="Enviar nota de voz" ${rec.busy ? 'disabled' : ''}>${SEND}</button></div>`;
  function recPaint() { const f = box && box.querySelector('.am-bt'); if (f) f.innerHTML = bottom(); }
  async function recStart() {
    if (rec || busy || cur.k !== 'f') return; hush(); tray = ''; recPaint();
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('Tu teléfono no permite grabar aquí. Actualiza el navegador.', 'err'); return; }
    const me = rec = { s: 0, parts: [], wait: true }; let st;
    try { st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); }
    catch (e) { if (rec === me) rec = null; toast(e.name === 'NotAllowedError' ? 'Activa el permiso del micrófono para MachiGo y vuelve a tocar.'.replace('MachiGo', A.brand) : 'No encontramos el micrófono.', 'err'); return; }
    if (rec !== me || !cur) { st.getTracks().forEach(t => t.stop()); if (rec === me) rec = null; return; }
    // m4a primero: lo reproducen iPhone y Android por igual
    const ty = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    try { me.mr = new MediaRecorder(st, { ...(ty ? { mimeType: ty } : {}), audioBitsPerSecond: 24000 }); } catch (e) { st.getTracks().forEach(t => t.stop()); rec = null; toast('Tu teléfono no permite grabar aquí.', 'err'); return; }
    me.st = st; me.wait = false; me.t0 = performance.now(); me.mr.ondataavailable = e => { if (e.data.size) me.parts.push(e.data); };
    me.end = new Promise(ok => { me.mr.onstop = ok; }); me.mr.start();
    try { const C = window.AudioContext || window.webkitAudioContext; me.ac = new C(); me.an = me.ac.createAnalyser(); me.an.fftSize = 256; me.ac.createMediaStreamSource(st).connect(me.an); } catch (e) { /* sin medidor */ }
    if (navigator.vibrate) navigator.vibrate(30); recPaint(); const lv = [], buf = new Uint8Array(128);
    me.tk = setInterval(() => {
      me.s = Math.min(MAX, (performance.now() - me.t0) / 1000); const t = box && box.querySelector('#am-rt'); if (t) { t.textContent = mmss(me.s); t.classList.toggle('end', me.s > MAX - 10); }
      if (me.an) { me.an.getByteTimeDomainData(buf); let k = 0; for (const v of buf) k = Math.max(k, Math.abs(v - 128)); lv.push(Math.min(1, k / 60)); if (lv.length > 18) lv.shift(); box.querySelectorAll('.am-mt i').forEach((e, i) => { e.style.transform = `scaleY(${.12 + .88 * (lv[lv.length - 18 + i] || 0)})`; }); }
      if (me.s >= MAX) { recStop(me); toast('Llegaste a 1 minuto. Toca enviar o bórrala.'); recPaint(); }
    }, 90);
  }
  function recStop(r) { if (!r || r.done) return; r.done = true; clearInterval(r.tk); try { if (r.mr && r.mr.state !== 'inactive') r.mr.stop(); } catch (e) { /* ya paró */ } if (r.st) r.st.getTracks().forEach(t => t.stop()); if (r.ac) r.ac.close().catch(() => {}); }
  function recDrop() { const r = rec; rec = null; recStop(r); }
  async function recSend() {
    const r = rec; if (!r || r.wait || r.busy || !cur) return; if (r.s < 1) { recDrop(); recPaint(); toast('Muy corta. Habla al menos 1 segundo.'); return; }
    r.busy = true; const id = cur.id; recStop(r); recPaint(); await r.end;
    const ty = (r.mr.mimeType || r.parts[0] && r.parts[0].type || 'audio/webm').split(';')[0], ext = /mp4|aac|m4a/.test(ty) ? 'm4a' : /ogg/.test(ty) ? 'ogg' : 'webm', blob = new Blob(r.parts, { type: ty });
    try {
      if (!r.path) { const path = `${id}/${uid()}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`; const up = await sb.storage.from('friend-voices').upload(path, blob, { contentType: ty, cacheControl: '0' }); if (up.error) throw up.error; r.path = path; await vPut(path, blob).catch(() => {}); }
      const { data, error } = await sb.rpc('friend_send', { p_id: id, p_body: '', p_kind: 'voz', p_media: r.path, p_secs: Math.max(1, Math.min(MAX, Math.round(r.s))) }); if (error) throw error;
      blobs.set(r.path, URL.createObjectURL(blob)); if (rec === r) rec = null; if (cur && cur.k === 'f' && cur.id === id) { recPaint(); add(data, true); } A.sfx('ok');
    } catch (e) { r.busy = false; if (rec === r) recPaint(); toastErr(e); } // queda grabada: puede reintentar
  }
  const rpcSend = p => cur.k === 'g' ? sb.rpc('group_send', { p_id: cur.id, ...p }) : sb.rpc('friend_send', { p_id: cur.id, ...p });
  async function post(p, ok) {
    if (busy || !cur) return false; busy = true; const k = key(cur); const { data, error } = await rpcSend(p); busy = false;
    if (error) { toastErr(error); return false; } if (ok) ok(); if (cur && key(cur) === k) add(data, true); return true;
  }
  const sticker = k => STK[k] && post({ p_body: '', p_kind: 'sticker', p_media: k }, () => { tray = ''; recPaint(); });
  const attach = (kind, data) => post({ p_body: '', p_kind: kind, p_data: data }, () => { tray = ''; sheet = ''; paintSheet(); recPaint(); });
  const X = [['shop0', 'bag', '#B45309', 'Tienda o producto'], ['live', 'moto', '#065F46', 'Voy en camino'], ['meet', 'pin', '#1D4ED8', 'Vernos en un sitio'], ['rec', 'mic', '#7C3AED', 'Nota de voz']];
  const bottom = () => rec && !rec.wait ? recHTML() : `<form class="am-in${draft.trim() ? ' tx' : ''}" data-f="msg"><button type="button" class="ex${tray === 'x' ? ' on' : ''}" data-q="tray" data-v="x" aria-label="Mandar algo" aria-expanded="${tray === 'x'}">${ic('plus', 26)}</button><input maxlength="300" placeholder="Mensaje" autocomplete="off" enterkeyhint="send" aria-label="Mensaje" value="${esc(draft)}"><button type="button" class="ex" data-q="tray" data-v="s" aria-label="Stickers" aria-expanded="${tray === 's'}">${ic('stk')}</button>${cur.k === 'f' ? `<button type="button" class="mic" data-q="rec" aria-label="Grabar nota de voz">${ic('mic')}</button>` : ''}<button class="snd" aria-label="Enviar">${SEND}</button></form>
      ${tray === 'x' ? `<div class="am-x4">${X.filter(x => cur.k === 'f' || x[0] !== 'rec').map((x, i) => `<button type="button" data-q="${x[0]}" style="--i:${i}"><span style="background:${x[2]}">${ic(x[1], 26)}</span>${x[3]}</button>`).join('')}</div>` : tray === 's' ? `<div class="am-tr">${Object.entries(STK).map(([k, n], i) => `<button type="button" data-q="stk" data-v="${k}" aria-label="${n}" style="--i:${i}"><img src="st/${k}.webp" width="92" height="92" alt=""></button>`).join('')}</div>` : ''}`;
  /* ---------- chat ---------- */
  const member = u => (cur.members || []).find(m => m.uid === u) || { name: 'Alguien', gone: true };
  const card = m => ['producto', 'tienda', 'viaje', 'lugar'].includes(m.kind) && m.data;
  function bub(m) {
    if (m.kind === 'aviso') return `<p class="am-d">${m.sender === uid() ? 'Tú' : esc(nm(member(m.sender)))} ${esc(m.body)}</p>`.replace('Tú creó', 'Creaste').replace('Tú salió', 'Saliste');
    const me = m.sender === uid(); return `<div class="am-m${me ? ' me' : ''}${m.pop ? ' pop' : ''}${m.kind === 'sticker' && STK[m.media] ? ' sk' : ''}${card(m) ? ' cd' : ''}" data-id="${m.id}">${cur.k === 'g' && !me ? `<strong>${esc(nm(member(m.sender)))}</strong>` : ''}${inner(m)}<small class="h">${hr(m.created_at)}</small></div>`;
  }
  function flow() { let k = ''; return msgs.map(m => { const d = day(m.created_at), h = d !== k ? `<p class="am-d">${d}</p>` : ''; k = d; return h + bub(m); }).join('') || `<p class="am-d">${cur.k === 'g' ? 'Escribe el primer mensaje.' : 'Salúdalo. Tu número no se comparte.'}</p>`; }
  const quick = x => x.k === 'g' ? [] : drv(x) ? ['¿Estás disponible?', '¿Cuánto tardas en llegar?'] : ['¡Hola! 👋', '¿Qué haces?'];
  function chat() {
    const x = cur, d = drv(x);
    return `<header class="am-h ch">${ib('back', 'Volver', 'back')}${av(x, 's')}<div><b>${esc(x.name)}</b><small>${esc(state(x))}</small></div>${d ? '<button type="button" class="am-go y" data-q="ask">Pedir</button>' : ''}${ib('menu', 'Más opciones', 'dots')}</header>
      <div class="am-c" aria-live="polite">${msgs.length || x.ready ? flow() : ''}</div>
      <div class="am-w"><div class="am-qk">${!x.last ? quick(x).map(t => `<button type="button" data-q="qk">${t}</button>`).join('') : ''}</div><div class="am-bt">${bottom()}</div></div>`;
  }
  /* ---------- hojas ---------- */
  const mi = (k, t, bad) => `<button type="button" class="am-mi${bad ? ' bad' : ''}" data-q="${k}">${t}</button>`;
  function prodList() {
    if (!prods) return '<div class="am-sk"></div><div class="am-sk"></div><div class="am-sk"></div>';
    const s = prods.shops.map(b => `<button type="button" class="am-r" data-q="gshop" data-v="${b.id}"><span class="am-im">${pic(b.logo_url, 'bag')}</span><span class="am-t"><b>${esc(b.name)}</b><small>Tienda</small></span></button>`), p = prods.items.map(x => `<button type="button" class="am-r" data-q="gprod" data-v="${x.id}"><span class="am-im">${pic(x.photo_url, 'bag')}</span><span class="am-t"><b>${esc(x.name)}</b><small>${esc(x.biz)} · ${fx(x.price)}</small></span></button>`);
    return s.concat(p).join('') || '<p class="am-mut">No encontramos eso. Prueba con otra palabra.</p>';
  }
  const spotList = () => (spots || []).map((p, i) => `<button type="button" class="am-r" data-q="gspot" data-v="${i}"><span class="am-im">${ic('pin')}</span><span class="am-t"><b>${esc(p.n)}</b></span></button>`).join('') || '<p class="am-mut">No encontramos ese sitio. Prueba con otra palabra.</p>';
  const SH = {
    menu: () => `<h2>${esc(cur.name)}</h2>${cur.k === 'g' ? mi('mem', 'Ver quiénes están') + (cur.mine ? mi('togadd', 'Agregar a alguien') : '') + mi('mute', cur.muted ? 'Activar los avisos' : 'Silenciar el grupo') + mi('leave', 'Salir del grupo') + mi('grep', 'Reportar a ' + A.brand, 1) : mi('del', 'Quitar de mis amigos') + mi('blk', 'Bloquear') + mi('rep', 'Reportar a ' + A.brand, 1)}`,
    mem: () => `<h2>${cur.members.length} en el grupo</h2>${cur.members.map(m => { const f = D.list.find(x => x.uid === m.uid); return person(m, m.uid === uid() ? 'Tú' : f && f.st === 'amigos' ? 'Tu amigo' : 'En el grupo', m.uid === uid() ? '' : cur.mine ? go('kick', 'Sacar', m.uid, 'l') : f ? '' : go('add', 'Agregar', m.uid)); }).join('')}`,
    shop0: () => `<h2>¿Qué le mandas?</h2><label class="am-f">${ic('s', 21)}<input id="am-pq" placeholder="Buscar tienda o producto" autocomplete="off" aria-label="Buscar tienda o producto"></label><div id="am-pl">${prodList()}</div>`,
    meet: () => `<h2>¿Dónde se ven?</h2><label class="am-f">${ic('s', 21)}<input id="am-sq" placeholder="Buscar un sitio" autocomplete="off" aria-label="Buscar un sitio"></label><div id="am-sl">${spotList()}</div>`,
    give: () => `<div class="am-gv"><span class="am-im">${pic(give.img, give.kind === 'viaje' ? 'moto' : 'bag')}</span><div><h2>${give.kind === 'viaje' ? 'Avisa que vas en camino' : 'Mándaselo a un amigo'}</h2><small>${esc(give.title)}</small></div></div>${!D ? '<div class="am-sk"></div><div class="am-sk"></div>' : all().length ? all().map(x => person(x, x.k === 'g' ? 'Grupo' : state(x), go('giveto', 'Mandar', key(x)))).join('') : `<p class="am-mut">Todavía no tienes amigos agregados.</p>${go('toadd', 'Buscar amigos', '', 'w')}`}`
  };
  function paintSheet() {
    if (!box) return; const o = box.querySelector('.am-sh'); if (o) o.remove();
    if (sheet) box.insertAdjacentHTML('beforeend', `<div class="am-sh" data-q="shx"><div role="dialog" aria-modal="true">${SH[sheet]()}<button type="button" class="am-go w l" data-q="shx">Cerrar</button></div></div>`);
  }
  const V = { list, add: addV, qr: qrV, group: groupV, gadd: groupV, chat };
  function paint() {
    if (!el) return; box.className = 'am' + (only ? ' only' : '') + (anim ? ' in' : ''); anim = false; const o = box.querySelector('.am-b'), y = o && o.dataset.s === v ? o.scrollTop : 0;
    box.innerHTML = only ? '' : !D ? top('Chats') + '<div class="am-b">' + '<div class="am-sk"></div>'.repeat(5) + '</div>' : V[v](); const b = box.querySelector('.am-b'); if (b) { b.dataset.s = v; b.scrollTop = y; }
    paintSheet(); if (v === 'chat') down(); if (v === 'qr') drawQR();
  }
  const nav = n => { v = n; sheet = ''; anim = true; paint(); };
  const down = () => { const c = box.querySelector('.am-c'); if (c) c.scrollTop = c.scrollHeight; };
  const reflow = () => { const c = box && box.querySelector('.am-c'); if (c) { c.innerHTML = flow(); if (playing && au) vPaint(playing, !au.paused, au.currentTime / (playing.secs || 1)); } };
  const read = () => cur && sb.rpc(cur.k === 'g' ? 'group_read' : 'friend_read', { p_id: cur.id }).then(() => {}, () => {});
  function add(m, live) {
    if (!cur || (cur.k === 'g' ? m.group_id : m.friend_id) !== cur.id || msgs.some(x => x.id === m.id)) return; const mine = m.sender === uid(), c = box.querySelector('.am-c'), low = !c || c.scrollHeight - c.scrollTop - c.clientHeight < 160;
    msgs.push({ ...m, pop: live }); msgs.sort((a, b) => a.id - b.id); cur.last = { body: m.body, at: m.created_at, mine, by: m.sender }; reflow(); if (low || mine || !live) down(); msgs.forEach(x => { x.pop = false; });
    const k = box.querySelector('.am-qk'); if (k) k.innerHTML = '';
    if (m.kind === 'viaje') follow(); if (live && !mine) { A.sfx('alert'); if (!document.hidden) read(); }
  }
  // Viaje en vivo: solo se pregunta por los que siguen andando, con el chat abierto
  async function follow() {
    const L = msgs.filter(m => m.kind === 'viaje').slice(-3).filter(m => { const t = trips.get(m.id); return !(t && (t.off || t.st === 'fin' || t.st === 'no')); }), k = cur && key(cur); let ch2 = false;
    for (const m of L) {
      let t; if (Date.now() - Date.parse(m.created_at) > 108e5) t = { off: true }; else { const r = await sb.rpc('friend_trip', { p_msg: m.id, p_group: cur.k === 'g' }); if (r.error) continue; t = r.data || { off: true }; }
      if (!cur || key(cur) !== k) return; trips.set(m.id, t); ch2 = true;
      const e = box.querySelector(`.am-m[data-id="${m.id}"] .am-lv`); if (e) e.outerHTML = liveHTML(m);
    }
    if (ch2) { const c = box.querySelector('.am-c'); if (c && c.scrollHeight - c.scrollTop - c.clientHeight < 160) down(); }
  }
  const off = () => { recDrop(); hush(); tray = ''; sheet = ''; if (ch) sb.removeChannel(ch); ch = null; clearInterval(tick); };
  const tbl = () => cur.k === 'g' ? ['friend_group_messages', 'group_id'] : ['friend_messages', 'friend_id'];
  async function pull() {
    const k = key(cur), [t, c] = tbl(), last = msgs.length ? msgs[msgs.length - 1].id : 0; let s = sb.from(t).select('*').eq(c, cur.id); s = last ? s.gt('id', last).order('id').limit(100) : s.order('id', { ascending: false }).limit(60);
    const { data, error } = await s; if (!cur || key(cur) !== k) return; cur.ready = !error; const N = (data || []).slice().sort((a, b) => a.id - b.id);
    if (!last) { msgs = N.concat(msgs.filter(m => !N.some(n => n.id === m.id))); reflow(); down(); follow(); } else N.forEach(m => add(m, true)); if (cur.k === 'f') vTake(N);
  }
  async function open(k) {
    const x = byKey(k); if (!x) return; off(); cur = x; msgs = []; draft = ''; const un = x.unread; x.unread = 0; count(); nav('chat'); const [t, c] = tbl();
    ch = sb.channel('amigo-' + k).on('postgres_changes', { event: 'INSERT', schema: 'public', table: t, filter: c + '=eq.' + x.id }, p => { add(p.new, true); if (x.k === 'f') vTake([p.new]); }).subscribe();
    tick = setInterval(() => { if (document.hidden) return; pull(); follow(); }, 30000); // respaldo si se corta la conexión en vivo
    await pull(); if (un) read();
  }
  async function send(t) { t = String(t || '').trim(); if (!t) return; if (await post({ p_body: t }) && t === draft.trim()) { draft = ''; const f = box.querySelector('.am-in'); if (f) { f.querySelector('input').value = ''; f.classList.remove('tx'); } } }
  const toList = async () => { off(); cur = null; await load(); nav('list'); };
  async function act(id, a, msg) { const { error } = await sb.rpc('friend_answer', { p_id: id, p_action: a }); if (error) { toastErr(error); return false; } if (msg) toast(msg, 'ok'); if (cur) await toList(); else { await load(); paint(); } return true; }
  async function gact(a, msg, users) { const { error } = await sb.rpc('group_act', { p_id: cur.id, p_action: a, ...(users ? { p_users: users } : {}) }); if (error) { toastErr(error); return false; } if (msg) toast(msg, 'ok'); return true; }
  async function plus(p) { const { data, error } = await sb.rpc('friend_add', p); if (error) { toastErr(error); return false; } toast(data === 'amigos' ? '¡Ya son amigos!' : 'Solicitud enviada. Te avisamos cuando acepte.', 'ok'); A.sfx('ok'); if (found && p.p_phone) found.st = data === 'amigos' ? 'amigos' : 'out'; await load(); paint(); return true; }
  async function search() {
    const n = tel.replace(/\D/g, ''); if (n.length < 10) { toast('Escribe el número completo. Ejemplo: 0412 123 4567.', 'err'); return; } if (busy) return; busy = true; const { data, error } = await sb.rpc('friend_find', { p_phone: tel }); busy = false;
    if (error) { toastErr(error); return; } found = data ? { ...data, tel } : { none: true }; const e = box && box.querySelector('#am-fd'); if (e) e.innerHTML = foundHTML();
  }
  async function shopQ(t) { const n = ++seq; try { const r = await A.find(t); if (n !== seq) return; prods = r; } catch (e) { if (n !== seq) return; prods = { shops: [], items: [] }; toast('No se pudo buscar. Revisa tu conexión.', 'err'); } const e = box && box.querySelector('#am-pl'); if (e) e.innerHTML = prodList(); }
  async function code(c) { const { data: p } = await sb.rpc('friend_card', { p_code: c }); if (!el) return; if (!p) toast('Ese código no sirve. Pide uno nuevo.', 'err'); else if (p.uid === uid()) toast('Ese es tu propio código. Mándaselo a tus amigos.'); else { const x = D.list.find(y => y.uid === p.uid && y.st !== 'in'); if (x && x.st === 'amigos') { open(key(x)); return; } if (x) toast(x.st === 'out' ? 'Ya le mandaste la solicitud. Falta que acepte.' : 'Tienes a esa persona bloqueada.'); else inv = { ...p, code: c }; } }
  async function share() {
    if (!D.code) return; const u = A.link + D.code, d = S.driver && S.driver.status === 'aprobado', t = d ? `¡Hola! Soy conductor de ${A.brand}. Agrégame como amigo y pídeme tus viajes directo por la app 🛵` : `Agrégame en ${A.brand} para escribirnos y pedir viajes 🛵`;
    if (navigator.share) try { await navigator.share({ title: A.brand, text: t, url: u }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(t + ' ' + u), '_blank', 'noopener');
  }
  function close() { off(); blobs.forEach(u => URL.revokeObjectURL(u)); blobs.clear(); trips.clear(); cur = null; inv = null; found = null; tel = ''; q = ''; give = null; v = 'list'; const was = only; only = false; if (el) el.remove(); el = null; box = null; document.removeEventListener('keydown', esc_); if (!was) A.closed(); if (prev && prev.focus) prev.focus({ preventScroll: true }); }
  const esc_ = e => { if (e.key !== 'Escape' || document.querySelector('.qrscan')) return; if (sheet && !only) { sheet = ''; paintSheet(); } else close(); };
  const back = () => { if (v === 'list') close(); else if (v === 'qr') nav('add'); else if (v === 'gadd') { nav('chat'); } else if (v === 'chat') { off(); cur = null; nav('list'); } else nav('list'); };
  const C = {
    back, open: b => open(b.dataset.v), toadd: () => { only = false; give = null; if (cur) { off(); cur = null; } nav('add'); }, togroup: () => { pick = new Set(); gname = ''; nav('group'); }, togadd: () => { pick = new Set(); nav('gadd'); }, toqr: () => nav('qr'), share,
    menu: () => { sheet = 'menu'; paintSheet(); }, mem: () => { sheet = 'mem'; paintSheet(); }, qk: b => send(b.textContent),
    tray: b => { tray = tray === b.dataset.v ? '' : b.dataset.v; recPaint(); down(); }, stk: b => sticker(b.dataset.v), rec: recStart, recx: () => { recDrop(); recPaint(); }, recgo: recSend, play: b => play(+b.dataset.v),
    shop0: () => { sheet = 'shop0'; paintSheet(); if (!prods) shopQ(''); }, meet: () => { spots = A.places(''); sheet = 'meet'; paintSheet(); }, live: () => attach('viaje', {}),
    gprod: b => attach('producto', { id: +b.dataset.v }), gshop: b => attach('tienda', { id: +b.dataset.v }), gspot: b => { const p = spots[+b.dataset.v]; return attach('lugar', { n: p.n, lat: p.ll[0], lng: p.ll[1] }); },
    shop: b => { const [s, p] = b.dataset.v.split('|'); close(); A.shop(+s, +p || null); }, goto: b => { const m = msgs.find(x => x.id === +b.dataset.v); if (m && A.goto(m.data.n, [m.data.lat, m.data.lng])) close(); },
    invno: () => { inv = null; paint(); }, again: async () => { D = null; paint(); await load(); paint(); },
    scan: async () => { const t = await A.scan('Apunta al código de tu amigo'), m = /[?&]amigo=([\w-]{4,40})/.exec(t || ''); if (!t || !el) return; if (!m) { toast('Ese código no es de un amigo. Pídele que abra «Mi código».', 'err'); return; } v = 'list'; await code(m[1]); if (!cur) nav('list'); },
    pick: b => { const u = b.dataset.v; if (!pick.delete(u)) { if (pick.size + (v === 'gadd' ? cur.members.length : 1) >= 20) { toast('El grupo es de máximo 20 personas.'); return; } pick.add(u); } b.setAttribute('aria-pressed', pick.has(u)); mkPaint(); },
    pref: async b => { const k = b.dataset.v, n = { ...D.prefs, [k]: !D.prefs[k] }; b.setAttribute('aria-checked', n[k]); const { error } = await sb.rpc('friend_prefs', { p_phone: !!n.phone, p_friends: !!n.friends }); if (error) { b.setAttribute('aria-checked', !n[k]); toastErr(error); } else D.prefs = n; }
  };
  // Los que esperan respuesta del servidor: el botón se apaga mientras tanto
  const W = {
    mk: async () => { if (v === 'gadd') { if (await gact('agregar', 'Listo, ya están en el grupo.', [...pick])) { await load(); nav('chat'); if (ch) pull(); return true; } return false; } const { data, error } = await sb.rpc('group_make', { p_name: gname, p_users: [...pick] }); if (error) { toastErr(error); return false; } A.sfx('ok'); await load(); open('g' + data); return true; },
    ask: async () => { if (await A.ask(cur)) { close(); return true; } return false; },
    giveto: async b => { const x = byKey(b.dataset.v), p = { p_id: x.id, p_body: '', p_kind: give.kind, p_data: { id: give.id } }, { error } = await sb.rpc(x.k === 'g' ? 'group_send' : 'friend_send', p); if (error) { toastErr(error); return false; } b.textContent = 'Listo'; b.classList.add('l'); A.sfx('ok'); toast(`Se lo mandaste a ${x.k === 'g' ? x.name : nm(x)}.`, 'ok'); x.last = { body: '', at: new Date().toISOString(), mine: true }; return true; },
    addtel: () => plus({ p_phone: found.tel }), add: b => plus({ p_user: b.dataset.v }), invok: async () => { const c = inv; inv = null; const ok = await plus({ p_code: c.code }); if (!ok) inv = c; return ok; },
    mute: async () => { const m = !cur.muted; if (!await gact(m ? 'silenciar' : 'activar', m ? 'Grupo silenciado. Los mensajes te esperan aquí.' : 'Avisos activados.')) return false; cur.muted = m; sheet = ''; paintSheet(); return true; },
    leave: async () => window.confirm(`¿Salir de ${cur.name}? No podrán volver a agregarte.`) && await gact('salir') && (await toList(), true),
    grep: async () => window.confirm(`¿Reportar el grupo ${cur.name}? ${A.brand} recibe una copia de los últimos mensajes y tú sales del grupo.`) && await gact('reportar', 'Recibimos tu reporte. Lo vamos a revisar.') && (await toList(), true),
    kick: async b => { const m = member(b.dataset.v); if (!window.confirm(`¿Sacar a ${nm(m)} del grupo?`) || !await gact('sacar', null, [m.uid])) return false; cur.members = cur.members.filter(x => x !== m); paint(); return true; },
    yes: b => act(+b.dataset.v, 'aceptar', '¡Ya son amigos! Escríbanse.'), no: b => act(+b.dataset.v, 'rechazar'), unb: b => act(+b.dataset.v, 'desbloquear'),
    del: async b => cur ? window.confirm(`¿Quitar a ${nm(cur)}? Se borra el chat.`) && act(cur.id, 'quitar') : act(+b.dataset.v, 'quitar'),
    blk: async () => window.confirm(`¿Bloquear a ${nm(cur)}? No podrá escribirte ni volver a agregarte.`) && act(cur.id, 'bloquear', 'Bloqueado.'),
    rep: async () => window.confirm(`¿Reportar a ${nm(cur)}? ${A.brand} recibe una copia de los últimos mensajes y la persona queda bloqueada.`) && act(cur.id, 'reportar', 'Recibimos tu reporte. Lo vamos a revisar.')
  };
  async function click(e) {
    const b = e.target.closest('[data-q]'); if (!b || b.disabled) return; const k = b.dataset.q;
    if (k === 'shx') { if (b.classList.contains('am-sh') && e.target !== b) return; if (only) close(); else { sheet = ''; paintSheet(); } return; }
    if (C[k]) { C[k](b); return; } if (!W[k]) return; b.disabled = true; let ok = false; try { ok = await W[k](b); } catch (x) { toastErr(x); } if (!ok) b.disabled = false;
  }
  function input(e) {
    const t = e.target, i = t.id, f = t.closest('.am-in');
    if (f) { draft = t.value; f.classList.toggle('tx', !!draft.trim()); } else if (i === 'am-q') { q = t.value; box.querySelector('#am-ls').innerHTML = rows(); } else if (i === 'am-tel') tel = t.value; else if (i === 'am-gn') { gname = t.value; mkPaint(); }
    else if (i === 'am-sq') { spots = A.places(t.value); box.querySelector('#am-sl').innerHTML = spotList(); } else if (i === 'am-pq') { clearTimeout(prodT); prodT = setTimeout(() => shopQ(t.value.trim()), 450); }
  }
  function mount() {
    if (el) return; prev = document.activeElement; el = document.createElement('div'); el.className = 'am-ov'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Chats'); box = document.createElement('div'); el.append(box); document.body.append(el); anim = true;
    el.addEventListener('click', click); el.addEventListener('input', input); el.addEventListener('submit', e => { e.preventDefault(); e.stopPropagation(); if (e.target.dataset.f === 'tel') search(); else send(draft); }); document.addEventListener('keydown', esc_);
  }
  return {
    async open(o = {}) { // o: { code } enlace de invitación · { chat } abre el chat con esa clave · { add } pantalla de agregar
      mount(); off(); only = false; give = null; cur = null; v = o.add ? 'add' : 'list'; paint(); await load(); if (!el) return;
      if (o.code) await code(o.code); if (!el || cur) return; if (o.chat && byKey(o.chat)) open(o.chat); else paint();
    },
    async give(x) { mount(); off(); only = true; cur = null; give = x; sheet = 'give'; paint(); await load(); if (el && only) paintSheet(); }, // x: { kind, id, title, img }
    close, isOpen: () => !!el, refresh: async () => { if (el && !cur && v === 'list') { await load(); if (el && v === 'list') paint(); } }
  };
};
