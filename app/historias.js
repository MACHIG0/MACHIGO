// MachiGo · Historias de los negocios ("Hoy en la Vitrina"): duran 24 horas, máximo 10 al día por negocio (private.story_max).
// vitrina.js llama a window.MGH(api). Los límites y permisos los controla la base de datos.
window.MGH = function (A) {
'use strict';
const { S, sb, esc, fx, toast, toastErr, timeAgo, toJpeg, sfx, st, rr, logoIn, isFull, vidLen, goShop } = A;
const MEDIA = 'business-media', MAXMB = 12, MAXSEC = 7.4, IMG_MS = 6000;
const url = p => sb.storage.from(MEDIA).getPublicUrl(p).data.publicUrl;
let feed = [], feedAt = 0, mine = null, adm = [];

/* ---------- Carga ---------- */
async function load(force) {
  if (!S.session || (!force && Date.now() - feedAt < 60000)) return;
  feedAt = Date.now();
  const { data, error } = await sb.rpc('stories_feed'); if (error) return;
  feed = data || [];
  const box = document.getElementById('vhis'); if (box) box.outerHTML = rowHTML();
}
async function loadMine() {
  const b = st.mine; mine = null; if (!b || b.status !== 'activo') return;
  const { data, error } = await sb.rpc('stories_mine', { p_business: b.id });
  if (!error && st.mine && st.mine.id === b.id) mine = { biz: b.id, ...data };
}
async function loadAdmin() { const { data, error } = await sb.rpc('stories_admin'); if (!error) adm = data || []; }

// Un grupo por negocio: primero los que tienen algo sin ver, y luego los más recientes
function groups() {
  const m = new Map();
  for (const s of feed) {
    const b = st.list.find(x => x.id === s.biz); if (!b) continue;
    if (!m.has(s.biz)) m.set(s.biz, { b, L: [] });
    m.get(s.biz).L.push(s);
  }
  return [...m.values()].map(g => ({ ...g, seen: g.L.every(s => s.seen), last: Date.parse(g.L[g.L.length - 1].at) }))
    .sort((x, y) => x.seen - y.seen || y.last - x.last);
}

/* ---------- Círculos en la Vitrina ---------- */
function rowHTML() {
  const G = groups(), own = st.mine && st.mine.status === 'activo' && !st.asAdmin;
  if (!G.length && !own) return '<div id="vhis" hidden></div>';
  return `<section id="vhis" class="vhis" aria-label="Historias de hoy"><h3 class="vsec">Hoy en la Vitrina</h3><div class="vhis-row">
    ${own ? `<label class="vhis-c add"><span class="vhis-o">${logoIn(st.mine)}<i aria-hidden="true">+</i></span><small>Tu historia</small><input type="file" accept="image/*,video/*" data-vhis="1" aria-label="Subir historia de tu negocio"></label>` : ''}
    ${G.map(g => `<button type="button" class="vhis-c${g.seen ? ' seen' : ''}" data-a="vhisopen" data-v="${g.b.id}" aria-label="Ver historia de ${esc(g.b.name)}"><span class="vhis-o">${logoIn(g.b)}</span><small>${esc(g.b.name)}</small></button>`).join('')}</div></section>`;
}

/* ---------- Visor ---------- */
function open(bizId) {
  const G = groups(); let gi = G.findIndex(g => g.b.id === bizId), si = 0; if (gi < 0) return;
  const first = g => { const i = g.L.findIndex(s => !s.seen); return i < 0 ? 0 : i; };
  si = first(G[gi]);
  const back = document.activeElement, ov = document.createElement('div');
  ov.className = 'vhv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  document.body.appendChild(ov); document.body.style.overflow = 'hidden';
  let raf = 0, spent = 0, last = 0, hold = false, ready = false, menu = false, dead = false;
  const cur = () => G[gi].L[si];
  const media = () => ov.querySelector('.vhv-m');
  function show() {
    cancelAnimationFrame(raf); spent = 0; last = 0; ready = false; hold = false; menu = false;
    const g = G[gi], s = cur();
    ov.setAttribute('aria-label', 'Historia de ' + g.b.name);
    ov.innerHTML = `<div class="vhv-box">${s.kind === 'vid' ? `<video class="vhv-m" src="${esc(url(s.path))}" playsinline autoplay></video>` : `<img class="vhv-m" src="${esc(url(s.path))}" alt="${esc(s.caption || 'Historia de ' + g.b.name)}">`}
      <button type="button" class="vhv-t l" data-h="prev" aria-label="Anterior"></button><button type="button" class="vhv-t r" data-h="next" aria-label="Siguiente"></button>
      <div class="vhv-h"><div class="vhv-bars" aria-hidden="true">${g.L.map((_, i) => `<i><b style="width:${i < si ? 100 : 0}%"></b></i>`).join('')}</div>
        <div class="vhv-u"><span class="vlogo sm round">${logoIn(g.b)}</span><span><b>${esc(g.b.name)}</b><small>${esc(timeAgo(s.at))}</small></span>
        ${s.kind === 'vid' ? '<button type="button" data-h="mute" aria-label="Sonido">🔊</button>' : ''}<button type="button" data-h="menu" aria-label="Reportar">⚑</button><button type="button" data-h="x" aria-label="Cerrar">✕</button></div></div>
      <div class="vhv-f">${s.caption ? `<p>${esc(s.caption)}</p>` : ''}
        ${s.product ? `<button type="button" class="btn acc" data-h="prod">🛒 ${esc(s.product.name)} · ${fx(s.product.price)}</button>` : `<button type="button" class="btn acc" data-h="biz">Ver ${isFull(g.b) ? 'tienda y pedir' : 'negocio'}</button>`}
        ${g.b.phone ? `<div class="vhv-q">${['¿Hay todavía?', '¡Qué bueno!', '¿Mandan?'].map(t => `<button type="button" data-h="say" data-v="${t}">${t}</button>`).join('')}</div>` : ''}<button type="button" class="vhv-g" data-h="give">Mandar a un amigo</button></div>
      <p class="vhv-w" role="status">Cargando…</p></div>`;
    const m = media(), w = ov.querySelector('.vhv-w');
    const go = () => { if (m !== media()) return; ready = true; w.hidden = true; seen(s); };
    m.addEventListener(s.kind === 'vid' ? 'playing' : 'load', go, { once: true });
    m.addEventListener('error', () => { if (m !== media()) return; w.hidden = false; w.textContent = 'No se pudo abrir esta historia en tu teléfono.'; ready = true; spent = IMG_MS - 2500; s.bad = true; });
    if (s.kind === 'vid') { m.addEventListener('ended', () => { if (m === media()) next(); }); play(m); }
    raf = requestAnimationFrame(tick);
  }
  // Algunos teléfonos no dejan arrancar con sonido: en ese caso empieza en silencio
  function play(m) { m.play().catch(e => { if (e && e.name === 'NotAllowedError' && !m.muted) { m.muted = true; const k = ov.querySelector('[data-h=mute]'); if (k) k.textContent = '🔇'; m.play().catch(() => {}); } }); }
  function tick(t) {
    if (dead) return; const s = cur(), m = media();
    const dt = last ? Math.min(100, t - last) : 0; last = t;
    if (ready && !hold && !menu) spent += dt;
    const vid = s.kind === 'vid' && !s.bad, p = vid ? (m.duration ? m.currentTime / m.duration : 0) : spent / IMG_MS;
    const bar = ov.querySelectorAll('.vhv-bars b')[si]; if (bar) bar.style.width = Math.min(100, p * 100) + '%';
    if (!vid && p >= 1) { next(); return; }
    raf = requestAnimationFrame(tick);
  }
  function seen(s) { if (s.seen) return; s.seen = true; sb.rpc('story_seen', { p_id: s.id }).then(() => {}, () => {}); }
  function next() { if (si < G[gi].L.length - 1) si++; else if (gi < G.length - 1) { gi++; si = first(G[gi]); } else { close(); return; } show(); }
  function prev() { if (si > 0) si--; else if (gi > 0) { gi--; si = G[gi].L.length - 1; } show(); }
  function close() {
    if (dead) return; dead = true; cancelAnimationFrame(raf); const m = media(); if (m && m.pause) m.pause();
    ov.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', vis);
    const box = document.getElementById('vhis'); if (box) box.outerHTML = rowHTML(); if (back && back.isConnected) back.focus({ preventScroll: true });
  }
  const pause = on => { hold = on; const m = media(); if (m && m.pause) { if (on) m.pause(); else play(m); } };
  const vis = () => pause(document.hidden);
  const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev(); };
  document.addEventListener('keydown', key); document.addEventListener('visibilitychange', vis);
  // Mantener presionado = pausa; deslizar hacia abajo = cerrar
  let t0 = 0, y0 = 0, held = false;
  ov.addEventListener('pointerdown', e => { if (!e.target.closest('.vhv-t')) return; t0 = Date.now(); y0 = e.clientY; held = true; pause(true); });
  const up = e => { if (!held) return; held = false; if (dead) return; if (e.type === 'pointerup' && e.clientY - y0 > 90) { t0 = 1; close(); return; } if (!menu) pause(false); };
  ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up); ov.addEventListener('contextmenu', e => e.preventDefault());
  ov.addEventListener('click', async e => {
    const k = e.target.closest('[data-h]'); if (!k || dead) return; const h = k.dataset.h, s = cur(), g = G[gi];
    if (h === 'next' || h === 'prev') { if (e.detail && Date.now() - t0 > 350) return; h === 'next' ? next() : prev(); }
    else if (h === 'x') close();
    else if (h === 'mute') { const m = media(); m.muted = !m.muted; k.textContent = m.muted ? '🔇' : '🔊'; }
    else if (h === 'say') window.open(A.waLink(g.b.phone, `Hola, vi tu historia en MachiGo${s.caption ? ` («${s.caption}»)` : ''}. ${k.dataset.v}`), '_blank', 'noopener');
    else if (h === 'give') { close(); A.give(s.product && isFull(g.b) ? { kind: 'producto', id: s.product.id, title: `${s.product.name} · ${fx(s.product.price)}`, img: g.b.logo_url } : { kind: 'tienda', id: g.b.id, title: g.b.name, img: g.b.logo_url }); }
    else if (h === 'biz' || h === 'prod') { close(); goShop(g.b.id, h === 'prod' ? s.product.id : null); }
    else if (h === 'menu') {
      menu = true; pause(true);
      if (window.confirm('¿Reportar esta historia a MachiGo? Úsalo si es ofensiva, engañosa o muestra algo prohibido.')) {
        const { error } = await sb.rpc('story_report', { p_id: s.id });
        if (error) toastErr(error); else toast('Gracias. MachiGo la va a revisar.', 'ok');
      }
      menu = false; if (!dead) pause(false);
    }
  });
  show();
}

/* ---------- Subir ---------- */
async function pick(file) {
  const b = st.mine; if (!b || !file) return;
  const vid = /^video\//.test(file.type);
  if (!vid && !/^image\//.test(file.type)) { toast('Elige una foto o un video.', 'err'); return; }
  let blob = file, ext = 'jpg';
  try {
    if (vid) {
      ext = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }[file.type.split(';')[0]];
      if (!ext) { toast('Ese tipo de video no sirve. Grábalo con la cámara del teléfono.', 'err'); return; }
      const d = await vidLen(file);
      if (d < 0) { toast('No pudimos leer ese video. Prueba con otro.', 'err'); return; }
      if (d > MAXSEC) { toast(`El video dura ${Math.round(d)} segundos. El máximo es 7: recórtalo y vuelve a subirlo.`, 'err'); return; }
      if (file.size > MAXMB * 1048576) { toast(`El video pesa mucho (máximo ${MAXMB} MB). Grábalo en menor calidad.`, 'err'); return; }
    } else blob = await toJpeg(file, 1440, false);
  } catch (err) { toastErr(err); return; }
  let prods = [];
  if (isFull(b)) { const { data } = await sb.from('products').select('id, name').eq('business_id', b.id).eq('available', true).order('name'); prods = data || []; }
  compose(b, { vid, blob, ext, prods });
}
function compose(b, f) {
  const src = URL.createObjectURL(f.blob), ov = document.createElement('div'); let busy = false;
  ov.className = 'vpov vhc'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Nueva historia');
  ov.innerHTML = `<form class="vpov-box"><button type="button" class="vpov-x" data-h="x" aria-label="Cerrar">✕</button>
    <div class="vhc-p">${f.vid ? `<video src="${src}" muted loop autoplay playsinline></video>` : `<img src="${src}" alt="Tu historia">`}</div>
    <div class="vhc-b"><h2>Nueva historia</h2><p class="mut small">De ${esc(b.name)}. Se ve por 24 horas y se borra sola.</p>
      <label>¿Qué hay hoy? (opcional)<input name="cap" maxlength="120" autocomplete="off" placeholder="Ej.: Hoy hay hallacas recién hechas 🔥"></label>
      ${f.prods.length ? `<label>Enlazar un producto (opcional)<select name="prod"><option value="">Ninguno: lleva a tu tienda</option>${f.prods.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>` : ''}
      <p class="note small">Sube solo fotos tuyas y cosas que de verdad tengas hoy. Pide permiso si salen personas.</p>
      <button class="btn">Publicar historia</button></div></form>`;
  document.body.appendChild(ov);
  const close = () => { if (busy) return; URL.revokeObjectURL(src); ov.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', key);
  ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-h=x]')) close(); });
  ov.addEventListener('submit', async e => {
    e.preventDefault(); e.stopPropagation(); if (busy) return;
    const F = new FormData(e.target), btn = e.target.querySelector('.btn'); busy = true; btn.disabled = true; btn.textContent = 'Subiendo…';
    const path = `${b.id}/s-${Date.now()}-${Math.round(Math.random() * 1e6)}.${f.ext}`; let up = false;
    try {
      const r = await sb.storage.from(MEDIA).upload(path, f.blob, { contentType: f.vid ? f.blob.type.split(';')[0] : 'image/jpeg', cacheControl: '86400' });
      if (r.error) throw r.error; up = true;
      const { error } = await sb.rpc('story_add', { p_business: b.id, p_kind: f.vid ? 'vid' : 'img', p_path: path, p_caption: String(F.get('cap') || '').trim() || null, p_product: F.get('prod') ? +F.get('prod') : null });
      if (error) throw error;
      busy = false; close(); sfx('ok'); toast('¡Historia publicada! Ya la ven en la Vitrina.', 'ok');
      await Promise.all([load(true), loadMine()]); rr();
    } catch (err) {
      if (up) sb.storage.from(MEDIA).remove([path]);
      busy = false; btn.disabled = false; btn.textContent = 'Publicar historia'; toastErr(err);
    }
  });
}

/* ---------- Mi negocio ---------- */
const thumb = s => s.kind === 'vid' ? `<video src="${esc(url(s.path))}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${esc(url(s.path))}" alt="" loading="lazy">`;
const leftTxt = t => { const h = Math.max(0, (Date.parse(t) - Date.now()) / 36e5); return h >= 1 ? `queda${Math.floor(h) === 1 ? '' : 'n'} ${Math.floor(h)} h` : 'queda menos de 1 h'; };
function mineHTML() {
  const b = st.mine; if (!b || b.status !== 'activo' || !mine || mine.biz !== b.id) return '';
  return `<div class="card vhm"><h3>📸 Historias de hoy</h3><p class="mut small">Muestra lo que tienes hoy. Salen arriba en la Vitrina por 24 horas.</p>
    ${mine.list.map(s => `<div class="vhm-i"><span class="vhm-t">${thumb(s)}</span><span class="vhm-x"><b>${s.caption ? esc(s.caption) : s.kind === 'vid' ? 'Video' : 'Foto'}</b><small class="mut">👁️ ${s.views} ${s.views === 1 ? 'persona' : 'personas'} · ${leftTxt(s.until)}</small>${s.hidden ? '<small class="badge x">En revisión</small>' : ''}</span>
      <button type="button" class="btn3 danger" data-a="vhisdel" data-v="${s.id}">${st.confirm === 'h' + s.id ? '¿Borrar?' : 'Borrar'}</button></div>`).join('')}
    ${mine.left ? `<label class="btn file vhm-up">${mine.list.length ? 'Subir otra' : 'Subir historia'}<input type="file" accept="image/*,video/*" data-vhis="1"></label><p class="mut small">Te ${mine.left === 1 ? 'queda 1' : `quedan ${mine.left}`} hoy · foto, o video de hasta 7 segundos</p>` : '<p class="note small">Ya subiste todas tus historias de hoy. Mañana puedes subir más.</p>'}</div>`;
}

/* ---------- Admin → Negocios ---------- */
function adminHTML() {
  const R = adm.filter(s => s.reports && !s.checked).length;
  return `<div class="card vhm"><h3>📸 Historias activas ${R ? `<span class="badge x">${R} reportada${R === 1 ? '' : 's'}</span>` : `<span class="mut small">· ${adm.length}</span>`}</h3>
    <p class="mut small">Con 3 reportes una historia se oculta sola hasta que la revises.</p>
    ${adm.slice(0, 120).map(s => `<div class="vhm-i"><a class="vhm-t" href="${esc(url(s.path))}" target="_blank" rel="noopener" aria-label="Abrir historia de ${esc(s.name)}">${thumb(s)}</a><span class="vhm-x"><b>${esc(s.name)}</b><small>${esc(s.caption || '')}</small><small class="mut">${esc(timeAgo(s.at))} · 👁️ ${s.views}${s.reports ? ` · ⚑ ${s.reports}` : ''}${s.hidden ? ' · oculta' : ''}</small></span>
      <span class="vhm-b">${s.reports && !s.checked ? `<button type="button" class="btn3" data-a="vhisok" data-v="${s.id}">Está bien</button>` : ''}<button type="button" class="btn3 danger" data-a="vhisdel" data-v="${s.id}">${st.confirm === 'h' + s.id ? '¿Borrar?' : 'Borrar'}</button></span></div>`).join('') || '<p class="mut small">Ahora no hay historias.</p>'}</div>`;
}

async function act(a, v) {
  if (a === 'vhisopen') { open(+v); return; }
  const redo = () => S.view === 'a' ? A.render() : rr();
  if (a === 'vhisdel' && st.confirm !== 'h' + v) { st.confirm = 'h' + v; redo(); return; }
  st.confirm = null;
  const { error } = await sb.rpc(a === 'vhisdel' ? 'story_delete' : 'story_check', { p_id: +v });
  if (error) toastErr(error); else toast(a === 'vhisdel' ? 'Historia borrada.' : 'Listo, se queda publicada.', 'ok');
  await Promise.all([load(true), S.view === 'a' ? loadAdmin() : loadMine()]); redo();
}
return { load, loadMine, loadAdmin, rowHTML, mineHTML, adminHTML, pick, act };
};
