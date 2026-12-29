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
  /* ---------- stickers y notas de voz ---------- */
  const STK = { voy: '¡Voy saliendo!', aqui: 'Aquí mismito', dale: '¡Dale pues!', llegue: '¡Ya llegué!', cinco: '5 minuticos', donde: '¿Dónde estás?', gracias: '¡Gracias!', cambio: '¿Tienes cambio?', dias: '¡Buenos días!', calor: '¡Qué calor!', luz: 'Se fue la luz', molleja: '¡Qué molleja!' };
  const MAX = 60, mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const I = { mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>', stk: '<path d="M20 13V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h6z"/><path d="M13 20v-4a3 3 0 0 1 3-3h4M9 10h.01M14 10h.01M9 13.500c.8.700 1.700 1 2.700 1"/>', del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>' };
  const ic = k => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const SEND = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 20.5 21 12 3 3.5l2.2 7L14 12l-8.8 1.5z"/></svg>';
  const PLAY = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.500v15l12-7.500z"/></svg>', PAUSE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
  let tray = false, rec = null, au = null, playing = null; const blobs = new Map();
  // Onda fija según el id: adorno, no mide el audio
  const wave = id => Array.from({ length: 26 }, (_, i) => `<i style="height:${28 + Math.abs(Math.sin(id * 1.7 + i * 1.3) * 42 + Math.sin(i * .7 + id) * 26)}%"></i>`).join('');
  const inner = m => m.kind === 'sticker' && STK[m.media] ? `<img class="am-st s-${m.media}" src="st/${m.media}.webp" width="150" height="150" alt="${STK[m.media]}">`
    : m.kind === 'voz' ? `<div class="am-v" data-m="${m.id}"><button type="button" data-q="play" data-v="${m.id}" aria-label="Escuchar nota de voz de ${m.secs} segundos">${PLAY}</button><span class="am-wv" aria-hidden="true">${wave(m.id)}</span><time>${mmss(m.secs || 0)}</time></div>` : `<span>${esc(m.body)}</span>`;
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
  const recHTML = () => `<div class="am-rec" role="group" aria-label="Grabando nota de voz"><button type="button" class="del" data-q="recx" aria-label="Borrar">${ic('del')}</button><span class="am-rd${rec.done ? ' off' : ''}"></span><b id="am-rt">${mmss(rec.s)}</b><span class="am-lv" aria-hidden="true">${'<i></i>'.repeat(18)}</span><button type="button" class="go" data-q="recgo" aria-label="Enviar nota de voz" ${rec.busy ? 'disabled' : ''}>${SEND}</button></div>`;
  function recPaint() { const f = box && box.querySelector('.am-bt'); if (f) f.innerHTML = bottom(); }
  async function recStart() {
    if (rec || busy) return; hush(); tray = false;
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
      if (me.an) { me.an.getByteTimeDomainData(buf); let k = 0; for (const v of buf) k = Math.max(k, Math.abs(v - 128)); lv.push(Math.min(1, k / 60)); if (lv.length > 18) lv.shift(); box.querySelectorAll('.am-lv i').forEach((e, i) => { e.style.transform = `scaleY(${.12 + .88 * (lv[lv.length - 18 + i] || 0)})`; }); }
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
      blobs.set(r.path, URL.createObjectURL(blob)); if (rec === r) rec = null; if (cur && cur.id === id) { recPaint(); add(data, true); } A.sfx('ok');
    } catch (e) { r.busy = false; if (rec === r) recPaint(); toastErr(e); } // queda grabada: puede reintentar
  }
  async function sticker(k) {
    if (busy || !cur || !STK[k]) return; busy = true; const id = cur.id, { data, error } = await sb.rpc('friend_send', { p_id: id, p_body: '', p_kind: 'sticker', p_media: k }); busy = false;
    if (error) { toastErr(error); return; } tray = false; recPaint(); add(data, true);
  }
  const bottom = () => rec && !rec.wait ? recHTML() : `<form class="am-in${draft.trim() ? ' tx' : ''}"><button type="button" class="stk" data-q="tray" aria-label="Stickers" aria-expanded="${tray}">${ic('stk')}</button><input maxlength="300" placeholder="Escribe un mensaje…" autocomplete="off" enterkeyhint="send" aria-label="Mensaje" value="${esc(draft)}"><button type="button" class="mic" data-q="rec" aria-label="Grabar nota de voz">${ic('mic')}</button><button class="snd" aria-label="Enviar">${SEND}</button></form>
      ${tray ? `<div class="am-tr">${Object.entries(STK).map(([k, n], i) => `<button type="button" data-q="stk" data-k="${k}" aria-label="${n}" style="--i:${i}"><img src="st/${k}.webp" width="92" height="92" alt=""></button>`).join('')}</div>` : ''}`;
  /* ---------- chat ---------- */
  const bub = m => `<div class="am-m${m.sender === uid() ? ' me' : ''}${m.pop ? ' pop' : ''}${m.kind === 'sticker' && STK[m.media] ? ' sk' : ''}">${inner(m)}<small>${hr(m.created_at)}</small></div>`;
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
      <div class="am-bt">${bottom()}</div></div>`;
  }
  function paint() { if (!el) return; box.className = 'vpov-box am' + (cur ? ' inch' : ''); box.innerHTML = !D ? '<div class="am-h"><h2>Mis amigos</h2><button type="button" class="am-x" data-q="x" aria-label="Cerrar">✕</button></div><div class="am-b">' + '<div class="am-sk"></div>'.repeat(4) + '</div>' : cur ? chat() : list(); if (cur) down(); }
  const down = () => { const c = box.querySelector('.am-c'); if (c) c.scrollTop = c.scrollHeight; };
  function add(m, live) {
    if (!cur || m.friend_id !== cur.id || msgs.some(x => x.id === m.id)) return; const mine = m.sender === uid(); msgs.push({ ...m, pop: live }); msgs.sort((a, b) => a.id - b.id);
    cur.last = { body: m.body, at: m.created_at, mine }; const c = box.querySelector('.am-c'); if (c) { c.innerHTML = flow(); down(); if (playing && au) vPaint(playing, !au.paused, au.currentTime / (playing.secs || 1)); } msgs.forEach(x => { x.pop = false; });
    if (live && !mine) { A.sfx('alert'); if (!document.hidden) sb.rpc('friend_read', { p_id: cur.id }).then(() => {}, () => {}); }
  }
  const off = () => { recDrop(); hush(); tray = false; if (ch) sb.removeChannel(ch); ch = null; clearInterval(tick); };
  async function pull(id) {
    const last = msgs.length ? msgs[msgs.length - 1].id : 0; let q = sb.from('friend_messages').select('*').eq('friend_id', id); q = last ? q.gt('id', last).order('id').limit(100) : q.order('id', { ascending: false }).limit(60);
    const { data } = await q; if (!cur || cur.id !== id) return; const N = (data || []).slice().sort((a, b) => a.id - b.id); N.forEach(m => add(m, last > 0)); vTake(N);
  }
  async function open(id) {
    const x = D.list.find(y => y.id === id && y.st === 'amigos'); if (!x) return; off(); cur = x; msgs = []; menu = false; draft = ''; const un = x.unread; x.unread = 0; count(); paint();
    ch = sb.channel('amigo-' + id).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'friend_messages', filter: 'friend_id=eq.' + id }, p => { add(p.new, true); vTake([p.new]); }).subscribe();
    tick = setInterval(() => { if (!document.hidden) pull(id); }, 30000); // respaldo si se corta la conexión en vivo
    await pull(id); if (un) sb.rpc('friend_read', { p_id: id }).then(() => {}, () => {});
  }
  async function send(t) {
    t = String(t || '').trim(); if (!t || busy || !cur) return; busy = true; const id = cur.id, { data, error } = await sb.rpc('friend_send', { p_id: id, p_body: t }); busy = false; if (error) { toastErr(error); return; }
    if (t === draft.trim()) { draft = ''; const i = box.querySelector('.am-in input'); if (i) i.value = ''; const f = box.querySelector('.am-in'); if (f) f.classList.remove('tx'); } add(data, true);
  }
  async function act(id, a, msg) { const { error } = await sb.rpc('friend_answer', { p_id: id, p_action: a }); if (error) { toastErr(error); return false; } if (msg) toast(msg, 'ok'); off(); cur = null; await load(); paint(); return true; }
  async function plus(p) { const { data, error } = await sb.rpc('friend_add', p); if (error) { toastErr(error); return false; } toast(data === 'amigos' ? '¡Ya son amigos!' : 'Solicitud enviada. Te avisamos cuando acepte.', 'ok'); A.sfx('ok'); await load(); paint(); return true; }
  async function share() {
    if (!D.code) return; const u = A.link + D.code, d = S.driver && S.driver.status === 'aprobado', t = d ? `¡Hola! Soy conductor de ${A.brand}. Agrégame como amigo y pídeme tus viajes directo por la app 🛵` : `Agrégame en ${A.brand} para escribirnos y pedir viajes 🛵`;
    if (navigator.share) try { await navigator.share({ title: A.brand, text: t, url: u }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(t + ' ' + u); toast('Enlace copiado. Pégalo en WhatsApp.', 'ok'); } catch (e) { window.open('https://wa.me/?text=' + encodeURIComponent(t + ' ' + u), '_blank', 'noopener'); }
  }
  function close() { off(); blobs.forEach(u => URL.revokeObjectURL(u)); blobs.clear(); cur = null; inv = null; if (el) el.remove(); el = null; document.removeEventListener('keydown', key); A.closed(); if (prev && prev.focus) prev.focus({ preventScroll: true }); }
  const key = e => { if (e.key === 'Escape') close(); };
  async function click(e) {
    if (e.target === el) { close(); return; } const b = e.target.closest('[data-q]'); if (!b) return; const q = b.dataset.q, id = +b.dataset.v, x = D && D.list.find(y => y.id === id);
    if (q === 'x') close(); else if (q === 'open') open(id); else if (q === 'back') { off(); cur = null; paint(); }
    else if (q === 'menu') { const i = box.querySelector('.am-in input'); draft = i ? i.value : ''; menu = !menu; paint(); } else if (q === 'qk') send(b.textContent); else if (q === 'tray') { tray = !tray; recPaint(); down(); } else if (q === 'stk') sticker(b.dataset.k); else if (q === 'rec') recStart(); else if (q === 'recx') { recDrop(); recPaint(); } else if (q === 'recgo') recSend(); else if (q === 'play') play(id); else if (q === 'share') share();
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
        el.addEventListener('click', click); el.addEventListener('input', e => { const f = e.target.closest('.am-in'); if (f) { draft = e.target.value; f.classList.toggle('tx', !!draft.trim()); } }); el.addEventListener('submit', e => { e.preventDefault(); e.stopPropagation(); send(draft); }); document.addEventListener('keydown', key); }
      off(); cur = null; paint(); const [, c] = await Promise.all([load(), o.code ? sb.rpc('friend_card', { p_code: o.code }) : null]); if (!el) return;
      if (o.code) { const p = c && c.data; if (!p) toast('Ese enlace de amigo no sirve. Pide uno nuevo.', 'err'); else if (p.uid === uid()) toast('Ese es tu propio enlace. Mándaselo a tus amigos.'); else if (!D.list.some(x => x.uid === p.uid && x.st !== 'in')) inv = { ...p, code: o.code }; }
      paint(); const y = o.chat && D.list.find(x => x.uid === o.chat && x.st === 'amigos'); if (y) open(y.id);
    }, close, isOpen: () => !!el, refresh: async () => { if (el && !cur) { await load(); paint(); } }
  };
};
