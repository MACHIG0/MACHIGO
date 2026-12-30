// VillaGo · Inglés diario (juego): camino de niveles, vidas, combos, liga semanal, mascota «Machi» y animaciones.
// Las lecciones están en ingles-data.js. El servidor solo guarda el avance y da puntos/XP (english_me, english_done, english_league).
window.MGI = function (M) {
'use strict';
const { sb, esc, toastErr, sfx } = M;
const HEARTS = 3;
const st = { en: null, lg: null, open: false, tab: 'path', ls: null, rev: 0, mood: 'idle', tip: 0 };
if (/[?&]entest\b/.test(location.search)) window.__enst = st; // solo para pruebas automáticas
const L = () => window.MG_EN || [];
const U = () => window.MG_EN_UNITS || [];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const shuf = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const normEn = t => String(t).toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
const num = n => Number(n || 0).toLocaleString('es-VE');
function lev(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

/* ---------- Voz (la del teléfono, gratis) ---------- */
let voice = null;
const pickVoice = () => { try { const vs = speechSynthesis.getVoices(); voice = vs.find(v => /^en[-_]US/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null; } catch (e) { /* */ } };
try { if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.addEventListener('voiceschanged', pickVoice); } } catch (e) { /* */ }
const canSay = () => 'speechSynthesis' in window;
function say(t, slow) {
  if (!canSay()) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = slow ? 0.55 : 0.85; if (voice) u.voice = voice; speechSynthesis.speak(u); } catch (e) { /* */ }
}
// Sonidos propios del juego (WebAudio, sin archivos)
let ac = null;
function tone(seq) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    let t = ac.currentTime;
    for (const [f, d, type] of seq) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.8;
    }
  } catch (e) { /* */ }
}
const SND = {
  ok: () => tone([[660, 0.09], [880, 0.14]]),
  bad: () => tone([[220, 0.16, 'square'], [170, 0.22, 'square']]),
  combo: () => tone([[660, 0.07], [880, 0.07], [1100, 0.07], [1320, 0.16]]),
  win: () => tone([[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.3]]),
  pop: () => tone([[1200, 0.05, 'triangle']])
};
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* */ } };

/* ---------- Mascota «Villi» (dibujo propio) ---------- */
function machi(mood, size) {
  const mouth = mood === 'sad' ? 'M40 68 Q50 60 60 68' : mood === 'happy' || mood === 'party' ? 'M36 62 Q50 78 64 62 Z' : 'M40 64 Q50 71 60 64';
  return `<svg class="machi m-${mood || 'idle'}" viewBox="0 0 100 110" width="${size || 96}" height="${(size || 96) * 1.1}" aria-hidden="true">
    <ellipse cx="50" cy="104" rx="26" ry="5" fill="rgba(0,0,0,.25)" class="msh"/>
    <g class="mbody">
      <path d="M14 58 Q14 18 50 16 Q86 18 86 58 Q86 96 50 96 Q14 96 14 58Z" fill="#3B82F6"/>
      <path d="M26 66 Q50 100 74 66 Q74 90 50 92 Q26 90 26 66Z" fill="#BFDBFE" opacity=".55"/>
      <path d="M16 44 Q18 14 50 12 Q82 14 84 44 Q70 30 50 30 Q30 30 16 44Z" fill="#FF8A1F"/>
      <rect x="44" y="12" width="12" height="20" rx="4" fill="#F0700F"/>
      <text x="50" y="27" font-size="11" font-weight="900" text-anchor="middle" fill="#0B4A8B" font-family="system-ui">M</text>
      <g class="meyes"><ellipse cx="38" cy="50" rx="6" ry="${mood === 'sad' ? 4 : 7}" fill="#fff"/><ellipse cx="62" cy="50" rx="6" ry="${mood === 'sad' ? 4 : 7}" fill="#fff"/>
        <circle cx="39" cy="51" r="3.4" fill="#0F172A"/><circle cx="63" cy="51" r="3.4" fill="#0F172A"/><circle cx="40" cy="49.5" r="1.1" fill="#fff"/><circle cx="64" cy="49.5" r="1.1" fill="#fff"/></g>
      ${mood === 'happy' || mood === 'party' ? '<circle cx="29" cy="61" r="4" fill="#F472B6" opacity=".6"/><circle cx="71" cy="61" r="4" fill="#F472B6" opacity=".6"/>' : ''}
      <path d="${mouth}" fill="${mood === 'happy' || mood === 'party' ? '#7F1D1D' : 'none'}" stroke="#083A6E" stroke-width="3" stroke-linecap="round"/>
      <path class="marm l" d="M15 62 Q4 58 6 46" stroke="#3B82F6" stroke-width="8" stroke-linecap="round" fill="none"/>
      <path class="marm r" d="M85 62 Q96 58 94 46" stroke="#3B82F6" stroke-width="8" stroke-linecap="round" fill="none"/>
    </g></svg>`;
}
const TIPS = ['Little by little, every day! 💪 Poquito a poquito, todos los días.', '¡Tu racha te espera! Keep going! 🔥', 'Practice makes perfect: la práctica hace al maestro.',
  '¿Sabías que con 10 minutos al día aprendes cientos de palabras en un año?', 'You can do it! ¡Tú puedes!', 'En la liga de esta semana todavía puedes subir. Let’s go! 🚀'];

/* ---------- Datos ---------- */
async function load() {
  const { data, error } = await sb.rpc('english_me');
  if (!error && data) st.en = data;
  return st.en;
}
async function loadLeague() {
  const { data, error } = await sb.rpc('english_league');
  if (!error && data) { st.lg = data; bump(); M.render(); }
}
const ready = () => !!(st.en && !st.en.done_today);
const bump = () => { st.rev++; };

/* ---------- Lecciones ---------- */
const lessonFor = n => L().length ? L()[(n - 1) % L().length] : null;
const unitOf = n => Math.floor(((n - 1) % L().length) / 5);
function poolFor(n, skip) {
  const upto = L().slice(0, Math.max(5, Math.min(L().length, n)));
  return upto.flatMap(x => x.w).filter(w => !skip.some(y => y[0] === w[0]));
}
function opts(w, key, pool, sib) {
  const others = shuf(sib.filter(y => y !== w)).concat(shuf(pool)).map(y => y[key]).filter((v, i, a) => v !== w[key] && a.indexOf(v) === i);
  return shuf([w[key], ...others.slice(0, 3)]);
}
function buildLesson(n, practice) {
  const X = lessonFor(n); if (!X) return null;
  const u = unitOf(n), w = X.w, pool = poolFor(n, w), ex = [];
  const learn = x => ({ k: 'learn', w: x });
  const mean = x => ({ k: 'mean', w: x, o: opts(x, 1, pool, w), a: x[1] });
  const listen = x => ({ k: 'listen', w: x, o: opts(x, 0, pool, w), a: x[0] });
  const sayit = x => ({ k: 'sayit', w: x, o: opts(x, 0, pool, w), a: x[0] });
  const type = x => ({ k: 'type', w: x, a: x[0] });
  const dict = x => ({ k: 'dict', w: x, a: x[0] });
  const build = s => {
    const words = s[0].replace(/[?!.,]/g, '').split(' ');
    const extra = shuf(pool.map(y => y[0]).filter(y => !y.includes(' ') && !words.map(normEn).includes(normEn(y)))).slice(0, 2 + Math.min(2, u));
    return { k: 'build', s, tiles: shuf(words.concat(extra)), a: words.join(' ') };
  };
  const fill = () => ({ k: 'fill', f: X.f, o: shuf(X.f[2]), a: X.f[1] });
  const pairs = () => ({ k: 'pairs', l: shuf(w.map((x, i) => i)), r: shuf(w.map((x, i) => i)), w, sel: null, done: [], miss: 0 });
  const r = shuf(w);
  if (!practice) ex.push(learn(w[0]), mean(w[0]), learn(w[1]), canSay() ? listen(w[1]) : sayit(w[1]), learn(w[2]), sayit(w[2]), learn(w[3]), mean(w[3]));
  else ex.push(mean(r[0]), sayit(r[1]));
  ex.push(pairs(), fill(), build(X.s[0]));
  ex.push(u >= 1 || practice ? type(r[2]) : (canSay() ? listen(r[2]) : sayit(r[2])));
  if ((u >= 2 || practice) && canSay()) ex.push(dict(r[3])); else if (u >= 1) ex.push(type(r[3])); else ex.push(mean(r[3]));
  ex.push(build(X.s[1]));
  return { n, X, u, ex, i: 0, ok: 0, total: ex.filter(x => x.k !== 'learn').length, hearts: HEARTS, combo: 0, best: 0, ans: null, built: [], typed: '', done: null, busy: false, practice: !!practice, over: false };
}

/* ---------- Tarjeta en Premios ---------- */
function card() {
  if (!L().length) return '';
  const e = st.en || { lesson: 0, days: 0, xp: 0 }, next = e.lesson + 1, X = lessonFor(next), un = U()[unitOf(next)] || {};
  return `<button type="button" class="encard" data-a="mgen" aria-label="Abrir Inglés diario">
    <div class="encard-t"><span class="encard-k">🇺🇸 INGLÉS DIARIO · GRATIS</span>
      <b>${e.done_today ? '✅ ¡Lección de hoy lista!' : `Lección ${next}: ${esc(X.e)} ${esc(X.t)}`}</b>
      <span>${e.done_today ? 'Mañana se abre la siguiente. Puedes practicar y subir en la liga.' : `Unidad ${unitOf(next) + 1} · ${esc(un.t || '')} · gana ⭐ ${(e.points) || 10} VillaPuntos`}</span>
      <span class="encard-s">⚡ ${num(e.week_xp)} XP esta semana · 📚 ${e.lesson} lecciones</span></div>
    ${machi(e.done_today ? 'happy' : 'idle', 78)}</button>`;
}

/* ---------- Pantalla principal (camino + liga) ---------- */
function home() {
  const e = st.en || { lesson: 0, days: 0, xp: 0, week_xp: 0, practice_left: 2 }, total = L().length;
  const cur = e.lesson + 1;
  const tip = TIPS[st.tip % TIPS.length];
  let path = '';
  const shown = Math.max(total, Math.ceil(cur / 5) * 5);
  for (let n = 1; n <= shown; n++) {
    const ui = unitOf(n), un = U()[ui] || {};
    if ((n - 1) % 5 === 0) path += `<div class="enunit" style="--uc:${un.c || '#3B82F6'}"><span>${n > total ? 'Repaso · ' : ''}Unidad ${ui + 1}</span><b>${esc(un.e || '')} ${esc(un.t || '')}</b></div>`;
    const X = lessonFor(n), done = n <= e.lesson, isCur = n === cur, chest = n % 5 === 0;
    const off = Math.round(Math.sin((n - 1) * 1.1) * 70);
    const cls = done ? 'done' : isCur ? (e.done_today ? 'wait' : 'cur') : 'lock';
    const ico = done ? (chest ? '🎁' : '✓') : isCur ? (e.done_today ? '🌙' : chest ? '🎁' : X.e) : chest ? '🎁' : '🔒';
    path += `<div class="ennode-w" style="transform:translateX(${off}px)">
      ${isCur && !e.done_today ? '<span class="enstart">¡EMPIEZA!</span>' : ''}${isCur && e.done_today ? `<span class="enstart dim">Mañana</span>` : ''}
      <button type="button" class="ennode ${cls}${chest ? ' chest' : ''}" style="--uc:${un.c || '#3B82F6'}" data-a="${isCur && !e.done_today ? 'mgenst' : done ? 'mgenpr' : 'mgenlk'}" data-v="${n}"
        aria-label="Lección ${n}: ${esc(X.t)}${done ? ', terminada' : isCur ? (e.done_today ? ', se abre mañana' : ', toca para empezar') : ', bloqueada'}">${ico}</button>
      <small>${esc(X.t)}</small></div>`;
  }
  const lg = st.lg;
  const league = `<div class="enleague">${!lg ? '<p class="enmut">Cargando la liga…</p>' : `
    <p class="enmut">🏆 Liga de Villa del Rosario · termina el ${new Date(lg.ends + 'T00:00:00').toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric' })}. Gana XP con tu lección diaria y practicando.</p>
    ${(lg.top || []).map(x => `<div class="enrow${x.me ? ' me' : ''}"><span class="enr">${x.r === 1 ? '🥇' : x.r === 2 ? '🥈' : x.r === 3 ? '🥉' : x.r}</span><b>${esc(x.n)}${x.me ? ' (tú)' : ''}</b><span class="enxp">${num(x.xp)} XP</span></div>`).join('') || '<p class="enmut">Todavía nadie suma XP esta semana. ¡Sé el primero!</p>'}
    ${lg.me && lg.me > 10 ? `<div class="enrow me"><span class="enr">${lg.me}</span><b>Tú</b><span class="enxp">${num(e.week_xp)} XP</span></div>` : ''}
    ${!lg.me ? '<p class="enmut">Haz tu lección de hoy para entrar a la liga.</p>' : ''}
    <p class="enmut small">${num(lg.n)} ${lg.n === 1 ? 'persona compite' : 'personas compiten'} esta semana.</p>`}</div>`;
  return `<div class="enfs enhome" role="dialog" aria-modal="true" aria-label="Inglés diario">
    <div class="entop"><button type="button" class="enx" data-a="mgenx" aria-label="Cerrar">✕</button>
      <span class="enchip" title="Días estudiados">🔥 ${e.days}</span><span class="enchip" title="XP de la semana">⚡ ${num(e.week_xp)}</span><span class="enchip" title="Vidas por lección">❤️ ${HEARTS}</span></div>
    <div class="enhero">${machi(e.done_today ? 'happy' : 'idle', 92)}<div class="enbubble">${esc(tip)}</div></div>
    <div class="entabs" role="tablist"><button type="button" role="tab" aria-selected="${st.tab === 'path'}" data-a="mgentab" data-v="path">🗺️ Camino</button><button type="button" role="tab" aria-selected="${st.tab === 'league'}" data-a="mgentab" data-v="league">🏆 Liga</button></div>
    ${st.tab === 'league' ? league : `<div class="enpath">${path}</div>
      ${e.lesson ? `<div class="enpractice"><button type="button" class="en3d alt" data-a="mgenpr" data-v="0" ${e.practice_left > 0 ? '' : 'disabled'}>🔁 Practicar (+XP) · ${Math.max(0, e.practice_left)} hoy</button></div>` : ''}`}
  </div>`;
}

/* ---------- Lección ---------- */
function lessonHTML() {
  const ls = st.ls;
  const hearts = Array.from({ length: HEARTS }, (_, i) => `<span class="${i < ls.hearts ? '' : 'lost'}">❤️</span>`).join('');
  const head = `<div class="entop"><button type="button" class="enx" data-a="mgenq" aria-label="Salir de la lección">✕</button>
    <div class="enbar" role="progressbar" aria-valuemin="0" aria-valuemax="${ls.ex.length}" aria-valuenow="${ls.i}"><i style="width:${Math.round(ls.i / ls.ex.length * 100)}%"></i></div>
    <span class="enhearts" aria-label="${ls.hearts} vidas">${hearts}</span></div>`;
  if (ls.quit) return `<div class="enfs enl">${head}<div class="enend">${machi('sad', 120)}<h2>¿Seguro que quieres salir?</h2><p class="enmut">Si sales ahora pierdes el avance de esta lección.</p>
    <button type="button" class="en3d" data-a="mgenqn">Seguir aprendiendo</button><button type="button" class="enlink" data-a="mgenqy">Salir</button></div></div>`;
  if (ls.over) return `<div class="enfs enl">${head}<div class="enend">${machi('sad', 130)}<h2>💔 Te quedaste sin vidas</h2><p class="enmut">No pasa nada, así se aprende. Inténtalo otra vez: ahora ya conoces las respuestas.</p>
    <button type="button" class="en3d" data-a="mgenre">🔁 Intentar otra vez</button><button type="button" class="enlink" data-a="mgenqy">Salir</button></div></div>`;
  if (ls.done) {
    const d = ls.done, pct = Math.round(ls.ok / ls.total * 100);
    return `<div class="enfs enl enwin"><canvas class="enconf" aria-hidden="true"></canvas><div class="enend">${machi('party', 140)}
      <h2>${ls.practice ? '¡Práctica terminada!' : pct === 100 ? '¡Lección perfecta! 🌟' : `¡Lección ${ls.n} terminada!`}</h2>
      <div class="enstats"><div class="xp"><span>XP</span><b data-count="${d.xp_given || 0}">0</b></div><div class="acc"><span>Aciertos</span><b>${pct}%</b></div><div class="cb"><span>Mejor combo</span><b>🔥${ls.best}</b></div></div>
      ${d.chest ? `<div class="enchest" role="status"><span class="enchest-i">🎁</span><b>¡Cofre de fin de unidad!</b><span>Ganaste puntos dobles.</span></div>` : ''}
      ${d.given ? `<p class="engive">⭐ +${d.given} VillaPuntos</p>` : `<p class="enmut">${ls.practice ? 'La práctica suma XP para la liga.' : 'Los puntos de hoy ya los ganaste.'}</p>`}
      <p class="enmut small">Frase de hoy: <b lang="en">${esc(ls.X.s[1][0])}</b> = ${esc(ls.X.s[1][1])}</p>
      <button type="button" class="en3d" data-a="mgenfin">Continuar</button></div></div>`;
  }
  const x = ls.ex[ls.i], A = ls.ans;
  const spk = (t, big) => canSay() ? `<button type="button" class="enspk${big ? ' big' : ''}" data-a="mgensay" data-v="${esc(t)}" aria-label="Escuchar">🔊</button>` : '';
  const slow = t => canSay() ? `<button type="button" class="enspk slow" data-a="mgensay" data-v="${esc(t)}" data-slow="1" aria-label="Escuchar despacio">🐢</button>` : '';
  let body = '', canCheck = false;
  if (x.k === 'learn') {
    body = `<p class="enk"><span class="ennew">NUEVA</span> Aprende esta palabra</p>
      <div class="enflip" data-a="mgenflip" role="button" tabindex="0" aria-label="Voltear la tarjeta"><div class="enflip-i${x.flip ? ' on' : ''}">
        <div class="enface"><span class="enemo">${esc(x.w[3])}</span><b class="enen" lang="en">${esc(x.w[0])}</b><span class="enmut">Suena: «${esc(x.w[2])}»</span><span class="enhint">Toca para ver qué significa</span></div>
        <div class="enface back"><span class="enemo">${esc(x.w[3])}</span><b class="enes">${esc(x.w[1])}</b><span class="enmut" lang="en">${esc(x.w[0])}</span></div></div></div>
      <div class="row center gap">${spk(x.w[0], true)}${slow(x.w[0])}</div>`;
  } else if (x.k === 'pairs') {
    const side = (arr, s, key) => arr.map(i => { const dn = x.done.includes(i), sel = x.sel && x.sel[0] === s && x.sel[1] === i, bad = x.bad && x.bad.includes(s + i);
      return `<button type="button" class="enpair${dn ? ' ok' : ''}${sel ? ' sel' : ''}${bad ? ' shake bad' : ''}" data-a="mgenpair" data-v="${s}${i}" ${dn ? 'disabled' : ''} ${s === 'l' ? 'lang="en"' : ''}>${esc(x.w[i][key])}</button>`; }).join('');
    body = `<p class="enk">Une las parejas</p><div class="enpairs"><div>${side(x.l, 'l', 0)}</div><div>${side(x.r, 'r', 1)}</div></div>`;
  } else if (x.k === 'build') {
    body = `<p class="enk">Traduce esta frase</p><div class="ensay">${machi('idle', 64)}<div class="enbubble sm">${esc(x.s[1])}</div></div>
      <div class="enslot" aria-label="Tu respuesta">${ls.built.map((ti, j) => `<button type="button" class="entile on pop" data-a="mgenun" data-v="${j}" lang="en" ${A ? 'disabled' : ''}>${esc(x.tiles[ti])}</button>`).join('')}</div>
      <div class="entiles">${x.tiles.map((t, ti) => `<button type="button" class="entile" data-a="mgentile" data-v="${ti}" lang="en" ${ls.built.includes(ti) || A ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div>`;
    canCheck = ls.built.length > 0;
  } else if (x.k === 'type' || x.k === 'dict') {
    body = x.k === 'type' ? `<p class="enk">Escríbelo en inglés</p><div class="enq"><span class="enemo sm">${esc(x.w[3])}</span><b class="enes">«${esc(x.w[1])}»</b></div>`
      : `<p class="enk">Escucha y escribe lo que oyes</p><div class="enq row center gap">${spk(x.w[0], true)}${slow(x.w[0])}</div>`;
    body += `<input id="enin" class="enin" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" lang="en" placeholder="Escribe en inglés…" value="${esc(ls.typed)}" ${A ? 'disabled' : ''} aria-label="Tu respuesta en inglés">`;
    canCheck = true;
  } else {
    const q = x.k === 'mean' ? `<p class="enk">¿Qué significa?</p><div class="enq row center gap">${spk(x.w[0])}<b class="enen" lang="en">${esc(x.w[0])}</b></div>`
      : x.k === 'listen' ? `<p class="enk">¿Qué escuchaste?</p><div class="enq row center gap">${spk(x.w[0], true)}${slow(x.w[0])}</div>`
      : x.k === 'fill' ? `<p class="enk">Completa la frase</p><div class="enq"><b class="enen sm" lang="en">${esc(x.f[0]).replace('___', '<span class="engap">___</span>')}</b><span class="enmut">💡 ${esc(x.f[3])}</span></div>`
      : `<p class="enk">¿Cómo se dice en inglés?</p><div class="enq"><span class="enemo sm">${esc(x.w[3])}</span><b class="enes">«${esc(x.w[1])}»</b></div>`;
    body = q + `<div class="enopts${x.o.length > 3 ? ' g2' : ''}">${x.o.map((o, j) => {
      const cls = A ? (o === x.a ? ' good' : A.pick === j ? ' bad shake' : ' dim') : '';
      return `<button type="button" class="enopt${cls}" data-a="mgenp" data-v="${j}" ${x.k !== 'mean' ? 'lang="en"' : ''} ${A ? 'disabled' : ''}><kbd>${j + 1}</kbd>${esc(o)}</button>`; }).join('')}</div>`;
  }
  const fresh = st.animI !== ls.i; st.animI = ls.i;
  const combo = ls.combo >= 3 && !A && fresh ? `<div class="encombo" aria-live="polite">🔥 ¡Combo x${ls.combo}!</div>` : '';
  const foot = A ? `<div class="enfb ${A.ok ? 'good' : 'bad'}" role="status"><div><b>${A.ok ? (A.near ? '✅ ¡Casi perfecto!' : ['✅ ¡Excelente!', '✅ ¡Muy bien!', '✅ Nice!', '✅ ¡Eso es!'][ls.i % 4]) : '❌ Respuesta correcta:'}</b>
      ${A.ok && !A.near ? (ls.combo >= 3 ? `<span>🔥 ${ls.combo} seguidas</span>` : '') : `<span lang="${x.k === 'mean' ? 'es' : 'en'}">${esc(x.k === 'pairs' ? '' : x.a)}</span>`}${A.near ? '<span>Ojo con la ortografía.</span>' : ''}</div>
      <button type="button" class="en3d ${A.ok ? '' : 'red'}" data-a="mgenok">Continuar</button></div>`
    : x.k === 'learn' ? `<div class="enfoot"><button type="button" class="en3d" data-a="mgenok">Ya me la sé 👍</button></div>`
    : x.k === 'pairs' ? '' : canCheck || x.k === 'build' ? `<div class="enfoot"><button type="button" class="en3d" data-a="mgenchk" ${canCheck ? '' : 'disabled'}>Comprobar</button></div>` : '';
  if (A && !A.ok) A.shook = true;
  return `<div class="enfs enl">${head}${combo}<div class="enbody${fresh ? ' enanim' : ''}${A && !A.ok && !A.shook ? ' shake' : ''}">${body}</div>${foot}</div>`;
}

function answer(ok, near) {
  const ls = st.ls, x = ls.ex[ls.i];
  ls.ans = Object.assign(ls.ans || {}, { ok, near });
  if (ok) {
    if (!x.again) ls.ok++;
    ls.combo++; ls.best = Math.max(ls.best, ls.combo);
    if (ls.combo >= 3 && ls.combo % 3 === 0) SND.combo(); else SND.ok();
    buzz(30);
  } else {
    ls.combo = 0; ls.hearts--; SND.bad(); buzz([60, 40, 60]);
    if (!x.again && x.k !== 'pairs') ls.ex.push(Object.assign({}, x, { again: true, o: x.o ? shuf(x.o) : x.o, tiles: x.tiles ? shuf(x.tiles) : x.tiles }));
  }
  if (['listen', 'sayit', 'type', 'dict'].includes(x.k)) say(x.a); else if (x.k === 'build' && ok) say(x.s[0]); else if (x.k === 'fill') say(x.f[0].replace('___', x.a));
  bump(); M.render();
}
async function finish() {
  const ls = st.ls; if (ls.busy) return; ls.busy = true;
  const { data, error } = await sb.rpc('english_done', { p_lesson: ls.n, p_correct: Math.min(20, ls.ok), p_total: Math.min(20, ls.total), p_practice: ls.practice });
  ls.busy = false;
  if (error) { toastErr(error); st.ls = null; await load(); bump(); M.render(); return; }
  st.en = data; ls.done = data; SND.win(); buzz([80, 60, 120]);
  bump(); M.render(); afterWin();
}
function afterWin() {
  requestAnimationFrame(() => {
    document.querySelectorAll('.enstats [data-count]').forEach(el => {
      const to = +el.dataset.count, t0 = performance.now();
      const step = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    const c = document.querySelector('.enconf'); if (!c || reduced()) return;
    const g = c.getContext('2d'), W = c.width = c.offsetWidth * 2, H = c.height = c.offsetHeight * 2;
    const cols = ['#3B82F6', '#FF8A1F', '#3B82F6', '#EC4899', '#8B5CF6', '#fff'];
    const P = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * 0.35, vx: (Math.random() - 0.5) * 34, vy: -Math.random() * 34 - 8, r: Math.random() * 10 + 6, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6, s: Math.random() * 0.4 - 0.2 }));
    const t0 = performance.now();
    const fr = t => { g.clearRect(0, 0, W, H); for (const p of P) { p.vy += 1.1; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.a += p.s; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); }
      if (t - t0 < 3500 && document.body.contains(c)) requestAnimationFrame(fr); else g.clearRect(0, 0, W, H); };
    requestAnimationFrame(fr);
  });
}
function start(n, practice) {
  st.animI = -1; st.ls = buildLesson(n, practice); if (!st.ls) return;
  const x = st.ls.ex[0]; setTimeout(() => { if (x.k === 'learn' || x.k === 'listen') say(x.w[0]); }, 350);
}
function next() {
  const ls = st.ls;
  if (ls.hearts <= 0) { ls.over = true; bump(); M.render(); return; }
  ls.ans = null; ls.built = []; ls.typed = ''; ls.i++;
  if (ls.i >= ls.ex.length) { finish(); return; }
  const n = ls.ex[ls.i];
  setTimeout(() => { if (n.k === 'learn' || n.k === 'listen' || n.k === 'dict') say(n.w[0]); }, 280);
  bump(); M.render();
  setTimeout(() => { const i = document.getElementById('enin'); if (i) i.focus(); }, 60);
}
function check() {
  const ls = st.ls, x = ls.ex[ls.i]; if (ls.ans) return;
  if (x.k === 'build') { ls.ans = {}; answer(normEn(ls.built.map(i => x.tiles[i]).join(' ')) === normEn(x.a)); return; }
  if (x.k === 'type' || x.k === 'dict') {
    const el = document.getElementById('enin'), v = normEn(el ? el.value : ls.typed), a = normEn(x.a);
    if (!v) return;
    ls.typed = el ? el.value : ls.typed; ls.ans = {};
    if (v === a) answer(true); else if (a.length > 4 && lev(v, a) <= 1) answer(true, true); else answer(false);
  }
}
function pair(v) {
  const ls = st.ls, x = ls.ex[ls.i], s = v[0], i = +v.slice(1);
  x.bad = null;
  if (!x.sel || x.sel[0] === s) { x.sel = [s, i]; SND.pop(); if (s === 'l') say(x.w[i][0]); bump(); M.render(); return; }
  const li = s === 'l' ? i : x.sel[1], ri = s === 'r' ? i : x.sel[1];
  if (li === ri) { x.done.push(li); x.sel = null; SND.ok(); buzz(20); if (s === 'r') say(x.w[li][0]); }
  else { x.bad = ['l' + li, 'r' + ri]; x.sel = null; x.miss++; ls.hearts--; ls.combo = 0; SND.bad(); buzz([60, 40, 60]); if (ls.hearts <= 0) { ls.over = true; } }
  if (x.done.length === x.w.length && !ls.over) { // la vida ya se descontó en cada error
    const ok = x.miss === 0; ls.ans = { ok };
    if (ok) { if (!x.again) ls.ok++; ls.combo++; ls.best = Math.max(ls.best, ls.combo); SND.combo(); }
  }
  bump(); M.render();
}

/* ---------- Eventos ---------- */
function act(a, v, b) {
  const ls = st.ls;
  if (a === 'mgen') { st.open = true; st.tab = 'path'; st.tip++; bump(); M.render(); load().then(() => { bump(); M.render(); }); window.scrollTo(0, 0); return; }
  if (a === 'mgenx') { st.open = false; st.ls = null; bump(); M.render(); return; }
  if (a === 'mgentab') { st.tab = v; bump(); M.render(); if (v === 'league') loadLeague(); return; }
  if (a === 'mgenlk') { SND.bad(); buzz(40); const n = document.querySelector(`.ennode[data-v="${v}"]`); if (n) { n.classList.remove('shake'); void n.offsetWidth; n.classList.add('shake'); } return; }
  if (a === 'mgenst') { start((st.en ? st.en.lesson : 0) + 1, false); bump(); M.render(); return; }
  if (a === 'mgenpr') {
    const e = st.en; if (!e || !e.lesson) return;
    if (e.practice_left <= 0) { M.toast && M.toast('Ya practicaste 2 veces hoy. ¡Vuelve mañana!', 'warn'); return; }
    const n = +v > 0 ? +v : 1 + Math.floor(Math.random() * Math.min(e.lesson, L().length));
    start(n, true); bump(); M.render(); return;
  }
  if (a === 'mgensay') { say(v, b && b.dataset.slow); return; }
  if (!ls) return;
  const x = ls.ex[ls.i];
  if (a === 'mgenq') { ls.quit = true; bump(); M.render(); return; }
  if (a === 'mgenqn') { ls.quit = false; bump(); M.render(); return; }
  if (a === 'mgenqy') { try { speechSynthesis.cancel(); } catch (e) { /* */ } st.ls = null; bump(); M.render(); return; }
  if (a === 'mgenre') { start(ls.n, ls.practice); bump(); M.render(); return; }
  if (a === 'mgenfin') { st.ls = null; st.tip++; bump(); M.render(); return; }
  if (a === 'mgenflip' && x && x.k === 'learn') { x.flip = !x.flip; SND.pop(); const f = document.querySelector('.enflip-i'); if (f) f.classList.toggle('on', x.flip); if (!x.flip) say(x.w[0]); return; }
  if (a === 'mgenp' && !ls.ans) { ls.ans = { pick: +v }; answer(x.o[+v] === x.a); return; }
  if (a === 'mgenpair' && !ls.ans) { pair(v); return; }
  if (a === 'mgentile' && !ls.ans) { if (!ls.built.includes(+v)) ls.built.push(+v); SND.pop(); say(x.tiles[+v]); bump(); M.render(); return; }
  if (a === 'mgenun' && !ls.ans) { ls.built.splice(+v, 1); bump(); M.render(); return; }
  if (a === 'mgenchk') { check(); return; }
  if (a === 'mgenok') { if (x.k === 'learn') { SND.pop(); } next(); }
}
// Teclado: Enter comprueba / continúa; 1-4 eligen opción
document.addEventListener('keydown', e => {
  if (!st.open || !st.ls) return;
  const ls = st.ls, x = ls.ex[ls.i]; if (!x || ls.done || ls.over) return;
  if (e.key === 'Enter') { e.preventDefault(); if (ls.ans || x.k === 'learn') next(); else check(); }
  else if (/^[1-4]$/.test(e.key) && x.o && !ls.ans && e.target.id !== 'enin') { const j = +e.key - 1; if (x.o[j] != null) { ls.ans = { pick: j }; answer(x.o[j] === x.a); } }
});
document.addEventListener('input', e => { if (e.target && e.target.id === 'enin' && st.ls) st.ls.typed = e.target.value; });

function html() {
  document.body.classList.toggle('enlock', st.open);
  return st.ls ? lessonHTML() : home();
}
return { machi, load, ready, card, html, act, active: () => st.open, key: () => 'E' + st.rev, close: () => { st.open = false; st.ls = null; document.body.classList.remove('enlock'); } };
};
