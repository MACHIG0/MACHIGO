// MachiGo · Premios: Ruleta diaria, MachiPuntos y rachas, Mis cupones, anuncio "Novedades" y su admin.
// Toda la lógica que da premios vive en Supabase (spin_wheel, redeem_reward, checkin, my_rewards).
// app.js llama a window.MGP(api) y usa lo que devuelve.
window.MGP = function (M) {
'use strict';
const { S, sb, $, panel, esc, fx, toast, toastErr, sfx, timeAgo, toJpeg } = M;
const g = { rw: null, rot: 0, spinning: false, res: null, confirm: null, a: { prizes: [], rewards: [], spins: [], n1: 0, n7: 0 }, edit: null, editR: null, busy: false, en: null, ls: null };
S.rw = null;
const SVC = { all: 'viajes y envíos', viaje: 'solo viajes', envio: 'solo envíos y delivery' };
const VEHS = { all: '', moto: ' en moto', carro: ' en carro' };
const PROMO_KEY = 'machigo-novedades';
const BUCKET = 'promo';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const dShort = iso => new Date(iso).toLocaleDateString('es-VE', { day: 'numeric', month: 'short' });
function venceTxt(iso) {
  if (!iso) return '';
  const d = Math.ceil((new Date(iso) - Date.now()) / 864e5);
  return d <= 1 ? 'vence hoy' : d === 2 ? 'vence mañana' : 'vence el ' + dShort(iso);
}
const offTxt = c => (c.type || c.discount_type) === 'pct' ? (+c.value === 100 ? 'Gratis' : Number(c.value) + '% menos') : fx(c.value) + ' menos';
const pts = n => Number(n || 0).toLocaleString('es-VE');

/* ---------- Datos ---------- */
async function loadEn() {
  const { data, error } = await sb.rpc('english_me');
  if (!error && data) g.en = data;
}
async function load() {
  const [{ data, error }] = await Promise.all([sb.rpc('my_rewards'), loadEn()]);
  if (error) { console.warn('premios', error.message); return null; }
  set(data); return data;
}
function set(d) { g.rw = d; S.rw = d; refreshBits(); }
async function checkin() {
  const [{ data, error }] = await Promise.all([sb.rpc('checkin'), loadEn()]);
  if (error) { console.warn('checkin', error.message); return; }
  set(data);
}
// Actualiza solo los trocitos de la pantalla del pasajero (no borra lo que esté escribiendo)
function refreshBits() {
  const b = $('#rwbar'); if (b) b.innerHTML = bar();
  const c = $('#mycups'); if (c) c.innerHTML = cupChips();
  if (S.view === 'g' && !g.spinning) M.render();
}
const canSpin = () => false; // la ruleta se reemplazó por Inglés diario
const enReady = () => !!(g.en && !g.en.done_today);

/* ---------- Barra en la pantalla del pasajero ---------- */
function bar() {
  const r = g.rw; if (!r) return '';
  return `<button type="button" class="rwbar${enReady() ? ' hot' : ''}" data-a="mggo" aria-label="Premios MachiGo: ${r.points} puntos, racha de ${r.streak} días${enReady() ? ', tu lección de inglés de hoy está lista' : ''}">
    <span class="rwi${r.streak_active ? ' fire' : ''}">🔥 <b>${r.streak}</b></span><span class="rwi">⭐ <b>${pts(r.points)}</b> pts</span>
    <span class="rwgo">${enReady() ? '🇺🇸 ¡Lección lista!' : 'Premios'} <span aria-hidden="true">›</span></span></button>`;
}
// Cupones propios que sirven para lo que está pidiendo ahora
function cupChips() {
  const r = g.rw; if (!r || !r.coupons || !r.coupons.length || S.trip) return '';
  const svc = S.svc === 'envio' ? 'envio' : 'viaje';
  const ok = r.coupons.filter(c => (c.service === 'all' || c.service === svc) && c.code !== S.code);
  if (!ok.length) return '';
  return `<p class="small" style="font-weight:600">🎟️ Tus cupones</p><div class="chips">${ok.map(c => `<button type="button" class="chip cupchip" data-a="mgcup" data-v="${esc(c.code)}"><b>${esc(offTxt(c))}</b> · ${esc(c.title)}</button>`).join('')}</div>`;
}
// Tarjeta al terminar un viaje o envío
function doneCard() {
  const r = g.rw; if (!r) return '';
  const p = r.rules || {}, base = +p.per_service || 0, bonus = r.streak_active ? Math.round(base * (+p.bonus_pct || 0) / 100) : 0;
  return `<button type="button" class="card rwdone" data-a="mggo"><b>⭐ +${base + bonus} MachiPuntos${bonus ? ` <small>(🔥 +${bonus} por tu racha)</small>` : ''}</b>
    <span>${enReady() ? '🇺🇸 ¿Y tu lección de inglés de hoy? Son 2 minutos y ganas más puntos.' : `Ya tienes ${pts(r.points)} puntos. Toca para ver tus premios.`}</span></button>`;
}

/* ---------- Ruleta (SVG) ---------- */
const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; };
function lines(t) {
  if (t.length <= 13) return [t];
  const mid = t.length / 2; let best = -1;
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return best < 0 ? [t] : [t.slice(0, best), t.slice(best + 1)];
}
function wheelSVG(list) {
  const n = list.length || 1, R = 140, seg = 360 / n;
  const P = a => [R * Math.sin(a * Math.PI / 180), -R * Math.cos(a * Math.PI / 180)].map(v => v.toFixed(2)).join(' ');
  let s = '';
  list.forEach((p, i) => {
    const a0 = i * seg, a1 = a0 + seg, mid = a0 + seg / 2, fg = lum(p.color) > 0.62 ? '#0B2B22' : '#fff';
    const L = lines(p.label), fs = n > 10 ? 9.5 : 11;
    s += n === 1 ? `<circle r="${R}" fill="${p.color}"/>` : `<path d="M0 0L${P(a0)}A${R} ${R} 0 ${seg > 180 ? 1 : 0} 1 ${P(a1)}Z" fill="${esc(p.color)}"/>`;
    s += `<g transform="rotate(${mid})"><text transform="translate(0 -84) rotate(-90)" text-anchor="middle" dominant-baseline="middle" fill="${fg}" font-size="${fs}" font-weight="700">${L.map((l, k) => `<tspan x="0" dy="${k === 0 ? (L.length > 1 ? -fs * 0.6 : 0) : fs * 1.2}">${esc(l)}</tspan>`).join('')}</text></g>`;
  });
  for (let i = 0; i < n; i++) s += `<circle cx="${(R - 7) * Math.sin(i * seg * Math.PI / 180)}" cy="${-(R - 7) * Math.cos(i * seg * Math.PI / 180)}" r="2.6" fill="#FDE68A"/>`;
  return `<svg viewBox="-150 -150 300 300" aria-hidden="true"><circle r="149" fill="#064E3B"/>${s}<circle r="${R}" fill="none" stroke="#FBBF24" stroke-width="3"/></svg>`;
}
function cdText(iso) {
  const ms = Math.max(0, new Date(iso) - Date.now());
  const h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4), s = Math.floor(ms % 6e4 / 1e3);
  return `${h} h ${String(m).padStart(2, '0')} min ${String(s).padStart(2, '0')} s`;
}
setInterval(() => {
  const el = $('#gcd'); if (!el || !g.rw || !g.rw.next_spin_at) return;
  if (new Date(g.rw.next_spin_at) <= Date.now()) { el.textContent = '¡Ya puedes girar!'; if (!g.spinning) load(); return; }
  el.textContent = cdText(g.rw.next_spin_at);
}, 1000);

async function spin() {
  if (g.spinning || !canSpin()) return;
  const list = g.rw.prizes || [];
  g.spinning = true; g.res = null;
  const btn = $('#gspin'), rot = $('#grot'), res = $('#gres');
  if (btn) { btn.disabled = true; btn.textContent = 'Girando…'; }
  if (res) res.innerHTML = '';
  const { data, error } = await sb.rpc('spin_wheel');
  if (error) { g.spinning = false; toastErr(error); await load(); M.render(); return; }
  let i = list.findIndex(p => p.id === data.prize_id); if (i < 0) i = 0;
  const seg = 360 / (list.length || 1), center = (i + 0.5) * seg + (Math.random() - 0.5) * seg * 0.6;
  g.rot = g.rot - (g.rot % 360) + 360 * 6 + (360 - center);
  const ms = reduced() ? 400 : 4800;
  if (rot) { rot.style.transition = `transform ${ms}ms cubic-bezier(.12,.72,.1,1)`; rot.style.transform = `rotate(${g.rot}deg)`; }
  // Clic de la ruleta al pasar los premios
  if (!reduced()) { let k = 0; const tick = () => { if (k++ > 22) return; sfx('tap'); setTimeout(tick, 60 + k * k * 0.9); }; tick(); }
  setTimeout(async () => {
    g.spinning = false; g.res = data;
    if (data.kind === 'nada') sfx('err'); else { sfx('ok'); try { navigator.vibrate && navigator.vibrate([80, 60, 120]); } catch (e) { /* */ } }
    await load(); M.render();
    const r = $('#gres'); if (r) r.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
  }, ms + 150);
}
function resHTML() {
  const r = g.res; if (!r) return '';
  if (r.kind === 'coupon' && r.coupon) return `<div class="card gwin pop" role="status"><p class="big">🎉 ¡Ganaste ${esc(r.label)}!</p>
    <p>Tu cupón <b class="code">${esc(r.coupon.code)}</b> ya está guardado en <b>Mis cupones</b> · ${venceTxt(r.coupon.expires_at)}</p>
    <button type="button" class="btn" data-a="mguse" data-v="${esc(r.coupon.code)}">Usarlo ahora</button></div>`;
  if (r.kind === 'points') return `<div class="card gwin pop" role="status"><p class="big">⭐ ¡+${r.points} MachiPuntos!</p><p>Ya se sumaron a tu saldo. Júntalos y cámbialos por cupones.</p></div>`;
  return `<div class="card gwin nada pop" role="status"><p class="big">😅 Sigue intentando</p><p>${g.rw && g.rw.spin_extra ? '¡Todavía tienes un giro extra!' : 'Mañana tienes otro giro. Si completas un viaje o pedido hoy, ganas uno extra.'}</p></div>`;
}

/* ---------- Inglés diario (reemplaza a la ruleta) ---------- */
const EN = () => window.MG_EN || [];
const shuf = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const normEn = t => String(t).toLowerCase().replace(/[^a-z' ]/g, '').replace(/\s+/g, ' ').trim();
let enVoice = null;
function pickVoice() {
  try { const vs = speechSynthesis.getVoices(); enVoice = vs.find(v => /^en[-_]US/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null; } catch (e) { /* */ }
}
try { if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; } } catch (e) { /* */ }
const canSay = () => 'speechSynthesis' in window;
function say(t, slow) {
  if (!canSay()) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = slow ? 0.6 : 0.85; if (enVoice) u.voice = enVoice;
    speechSynthesis.speak(u);
  } catch (e) { /* */ }
}
// Lección que toca: la siguiente a la última terminada (después de la 30 se repasan desde la 1)
function lessonFor(n) { const L = EN(); return L.length ? L[(n - 1) % L.length] : null; }
function buildLesson(n) {
  const L = lessonFor(n); if (!L) return null;
  const all = EN(), upto = all.slice(0, Math.min(all.length, Math.max(n, 3)));
  const pool = upto.flatMap(x => x.w).filter(w => !L.w.some(y => y[0] === w[0]));
  const opts = (w, key) => shuf([w[key], ...shuf(pool.concat(L.w.filter(y => y !== w))).map(y => y[key]).filter((v, i, a) => v !== w[key] && a.indexOf(v) === i).slice(0, 2)]);
  const w = L.w, ex = [];
  const learn = x => ({ k: 'learn', w: x });
  const mean = x => ({ k: 'mean', w: x, o: opts(x, 1), a: x[1] });
  const listen = x => ({ k: 'listen', w: x, o: opts(x, 0), a: x[0] });
  const sayit = x => ({ k: 'say', w: x, o: opts(x, 0), a: x[0] });
  ex.push(learn(w[0]), learn(w[1]), mean(w[0]), mean(w[1]), learn(w[2]), learn(w[3]), mean(w[2]), mean(w[3]));
  const r = shuf(w);
  ex.push(listen(r[0]), sayit(r[1]), listen(r[2]));
  const words = L.s[0].replace(/[?!.,]/g, '').split(' ');
  const extra = shuf(pool.map(y => y[0]).filter(y => !y.includes(' ') && !words.includes(y))).slice(0, 2);
  ex.push({ k: 'build', s: L.s, tiles: shuf(words.concat(extra)), a: words.join(' ') });
  return { n, L, ex, i: 0, ok: 0, total: ex.filter(x => x.k !== 'learn').length, ans: null, built: [], retry: new Set(), done: null, busy: false };
}
function enCard() {
  const e = g.en, L = EN();
  if (!L.length) return '';
  const next = (e ? e.lesson : 0) + 1, Lx = lessonFor(next), done = e && e.done_today;
  const dots = Array.from({ length: 7 }, (_, i) => `<i class="${e && i < Math.min(7, e.days) ? 'on' : ''}"></i>`).join('');
  return `<section class="card gen" aria-labelledby="gent"><h3 id="gent">🇺🇸 Inglés diario <span class="badge">Gratis</span></h3>
    <p class="mut small">Una lección de 2 minutos al día, con sonido. Aprende poquito a poco palabras que usas todos los días.</p>
    ${done ? `<div class="gendone"><b>✅ ¡Lección de hoy lista!</b><span>Mañana se abre la lección ${next}: <b>${esc(Lx.e)} ${esc(Lx.t)}</b>.</span></div>
      <button type="button" class="btn3" data-a="mgenrev">🔁 Repasar la lección de hoy (sin puntos)</button>`
    : `<div class="genx"><span class="genico" aria-hidden="true">${esc(Lx.e)}</span><div><b>Lección ${next}${next > L.length ? ' · repaso' : ''}</b><span>${esc(Lx.t)}</span></div></div>
      <button type="button" class="btn gspin" data-a="mgen">▶️ Empezar lección</button><p class="mut small">Al terminarla ganas <b>⭐ ${(e && e.points) || 10} MachiPuntos</b>.</p>`}
    ${e && e.days ? `<div class="sdots" aria-label="Has estudiado ${e.days} días">${dots}</div><p class="mut small">Has estudiado <b>${e.days} ${e.days === 1 ? 'día' : 'días'}</b> · ${e.lesson} ${e.lesson === 1 ? 'lección terminada' : 'lecciones terminadas'}.</p>` : ''}
    ${M.pushAsk ? M.pushAsk('¿Te recordamos tu lección de inglés cada tarde? Así no pierdes tu racha.') : ''}</section>`;
}
function lessonHTML() {
  const ls = g.ls;
  const head = `<div class="row between enhead"><button type="button" class="linkbtn" data-a="mgenx" aria-label="Salir de la lección">✕</button>
    <div class="enbar" role="progressbar" aria-valuemin="0" aria-valuemax="${ls.ex.length}" aria-valuenow="${ls.i}"><i style="width:${Math.round(ls.i / ls.ex.length * 100)}%"></i></div></div>`;
  if (ls.done) {
    const d = ls.done;
    return `<div class="pad prem enl">${head}<div class="card gwin pop" role="status"><p class="big">🎉 ¡Lección ${ls.n} terminada!</p>
      <p>Acertaste <b>${ls.ok} de ${ls.total}</b>.</p>
      ${d.given ? `<p class="gbig">⭐ +${d.given} MachiPuntos</p>` : `<p class="mut small">${ls.review ? 'Fue un repaso, sin puntos.' : 'Los puntos de hoy ya los ganaste.'}</p>`}
      <p class="mut small">Frase de hoy: <b>${esc(ls.L.s[0])}</b> = ${esc(ls.L.s[1])}</p>
      <button type="button" class="btn" data-a="mgenx">Listo</button></div></div>`;
  }
  const x = ls.ex[ls.i], A = ls.ans;
  const spk = (t, lbl) => canSay() ? `<button type="button" class="enspk" data-a="mgensay" data-v="${esc(t)}" aria-label="${lbl || 'Escuchar'}">🔊</button>` : '';
  let body = '';
  if (x.k === 'learn') {
    body = `<p class="enk">Palabra nueva</p><div class="card enword"><span class="enemo" aria-hidden="true">${esc(x.w[3])}</span>
      <div class="row center">${spk(x.w[0])}<b class="enen" lang="en">${esc(x.w[0])}</b></div>
      <p class="enes">${esc(x.w[1])}</p><p class="mut small">Suena como: <b>«${esc(x.w[2])}»</b></p>
      ${canSay() ? `<button type="button" class="btn3" data-a="mgensay" data-v="${esc(x.w[0])}" data-slow="1">🐢 Más despacio</button>` : ''}</div>
      <button type="button" class="btn" data-a="mgenok">Siguiente</button>`;
  } else if (x.k === 'build') {
    const used = ls.built;
    body = `<p class="enk">Arma la frase en inglés</p><div class="card enq"><p class="enes">«${esc(x.s[1])}»</p></div>
      <div class="enslot" aria-label="Tu respuesta">${used.map((ti, j) => `<button type="button" class="entile on" data-a="mgenun" data-v="${j}" lang="en" ${A ? 'disabled' : ''}>${esc(x.tiles[ti])}</button>`).join('') || '<span class="mut small">Toca las palabras en orden</span>'}</div>
      <div class="entiles">${x.tiles.map((t, ti) => `<button type="button" class="entile" data-a="mgentile" data-v="${ti}" lang="en" ${used.includes(ti) || A ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div>
      ${A ? '' : `<button type="button" class="btn" data-a="mgenchk" ${used.length ? '' : 'disabled'}>Comprobar</button>`}`;
  } else {
    const q = x.k === 'mean' ? `<p class="enk">¿Qué significa?</p><div class="card enq"><div class="row center">${spk(x.w[0])}<b class="enen" lang="en">${esc(x.w[0])}</b></div></div>`
      : x.k === 'listen' ? `<p class="enk">Escucha y elige lo que oíste</p><div class="card enq">${canSay() ? `<button type="button" class="enspk big" data-a="mgensay" data-v="${esc(x.w[0])}" aria-label="Escuchar otra vez">🔊</button><button type="button" class="btn3" data-a="mgensay" data-v="${esc(x.w[0])}" data-slow="1">🐢 Despacio</button>` : `<p class="enes">Suena como «${esc(x.w[2])}»</p>`}</div>`
      : `<p class="enk">¿Cómo se dice en inglés?</p><div class="card enq"><p class="enes">«${esc(x.w[1])}» ${esc(x.w[3])}</p></div>`;
    body = q + `<div class="enopts">${x.o.map((o, j) => {
      const cls = A ? (o === x.a ? ' good' : A.pick === j ? ' bad' : '') : '';
      return `<button type="button" class="enopt${cls}" data-a="mgenp" data-v="${j}" ${x.k !== 'mean' ? 'lang="en"' : ''} ${A ? 'disabled' : ''}>${esc(o)}</button>`; }).join('')}</div>`;
  }
  const fb = A ? `<div class="enfb ${A.ok ? 'good' : 'bad'}" role="status"><b>${A.ok ? '✅ ¡Muy bien!' : '❌ Casi'}</b>${A.ok ? '' : `<span>Respuesta: <b lang="${x.k === 'mean' ? 'es' : 'en'}">${esc(x.a)}</b></span>`}
    <button type="button" class="btn" data-a="mgenok">Continuar</button></div>` : '';
  return `<div class="pad prem enl">${head}${body}${fb}</div>`;
}
function answer(ok) {
  const ls = g.ls, x = ls.ex[ls.i];
  ls.ans = Object.assign(ls.ans || {}, { ok });
  if (ok && !ls.retry.has(ls.i)) ls.ok++;
  if (!ok && !x.again) { ls.ex.push(Object.assign({}, x, { again: true })); ls.retry.add(ls.ex.length - 1); }
  sfx(ok ? 'ok' : 'err');
  if (x.k !== 'mean' && x.k !== 'build') say(x.a); else if (x.k === 'build' && ok) say(x.s[0]);
  M.render();
}
async function finishLesson() {
  const ls = g.ls; if (ls.busy) return; ls.busy = true;
  if (ls.review) { ls.done = { given: 0 }; M.render(); return; }
  const { data, error } = await sb.rpc('english_done', { p_lesson: ls.n, p_correct: Math.min(20, ls.ok) });
  ls.busy = false;
  if (error) { toastErr(error); g.ls = null; await load(); M.render(); return; }
  g.en = data; ls.done = data;
  if (data.given) { sfx('ok'); try { navigator.vibrate && navigator.vibrate([80, 60, 120]); } catch (e) { /* */ } }
  M.render(); load();
}
function enAct(a, v, b) {
  const ls = g.ls;
  if (a === 'mgen' || a === 'mgenrev') {
    if (!EN().length) return;
    const e = g.en || { lesson: 0 };
    g.ls = buildLesson(a === 'mgenrev' ? Math.max(1, e.lesson) : e.lesson + 1);
    if (g.ls) { g.ls.review = a === 'mgenrev'; const x = g.ls.ex[0]; if (x.k === 'learn') setTimeout(() => say(x.w[0]), 250); }
    M.render(); window.scrollTo(0, 0); return;
  }
  if (a === 'mgenx') { try { speechSynthesis.cancel(); } catch (e) { /* */ } g.ls = null; M.render(); return; }
  if (!ls) return;
  const x = ls.ex[ls.i];
  if (a === 'mgensay') { say(v, b.dataset.slow); return; }
  if (a === 'mgenp' && !ls.ans) { ls.ans = { pick: +v }; answer(x.o[+v] === x.a); return; }
  if (a === 'mgentile' && !ls.ans) { if (!ls.built.includes(+v)) ls.built.push(+v); sfx('tap'); M.render(); return; }
  if (a === 'mgenun' && !ls.ans) { ls.built.splice(+v, 1); M.render(); return; }
  if (a === 'mgenchk' && !ls.ans) { answer(normEn(ls.built.map(i => x.tiles[i]).join(' ')) === normEn(x.a)); return; }
  if (a === 'mgenok') {
    ls.ans = null; ls.built = []; ls.i++;
    if (ls.i >= ls.ex.length) { finishLesson(); return; }
    const n = ls.ex[ls.i];
    if (n.k === 'learn') setTimeout(() => say(n.w[0]), 200); else if (n.k === 'listen') setTimeout(() => say(n.w[0]), 300);
    M.render(); window.scrollTo(0, 0);
  }
}

/* ---------- Pantalla Premios ---------- */
function html() {
  if (g.ls) return lessonHTML();
  const r = g.rw;
  if (!r) return `<div class="pad"><button type="button" class="linkbtn" data-a="mgback">← Volver</button><p class="mut"><span class="spin" aria-hidden="true"></span> Cargando tus premios…</p></div>`;
  const list = r.prizes || [], rules = r.rules || {};
  const next = (r.rewards || []).find(x => x.cost > r.points);
  const top = next || (r.rewards || []).slice(-1)[0];
  const pct = top ? Math.min(100, Math.round(r.points / top.cost * 100)) : 0;
  let spinState;
  if (r.spin_daily) spinState = `<button type="button" class="btn gspin" id="gspin" data-a="mgspin">🎡 ¡Girar ahora!</button><p class="mut small">Tu giro gratis del día.</p>`;
  else if (r.spin_extra) spinState = `<button type="button" class="btn gspin" id="gspin" data-a="mgspin">🎁 Usar mi giro extra</button><p class="mut small">Lo ganaste por completar un servicio hoy.</p>`;
  else spinState = `<div class="gwait"><span>Próximo giro en</span><b id="gcd">${r.next_spin_at ? cdText(r.next_spin_at) : '—'}</b></div>
    <p class="mut small">${r.extra_used ? 'Ya usaste tu giro extra de hoy.' : '💡 Completa un viaje o pedido hoy y ganas un giro extra.'}</p>`;
  const weekDots = Array.from({ length: rules.week_services || 3 }, (_, i) => `<i class="${i < r.week_services ? 'on' : ''}"></i>`).join('');
  return `<div class="pad prem">
    <button type="button" class="linkbtn" data-a="mgback">← Volver</button>
    <div><h2>🎁 Premios MachiGo</h2><p class="mut">Aprende inglés gratis, suma puntos y ahorra en tus viajes y deliverys.</p></div>
    <div class="stats gst"><div><b>⭐ ${pts(r.points)}</b><span>MachiPuntos</span></div><div class="${r.streak_active ? 'fire' : ''}"><b>🔥 ${r.streak}</b><span>${r.streak === 1 ? 'día' : 'días'} de racha</span></div><div><b>🎟️ ${(r.coupons || []).length}</b><span>Cupones</span></div></div>
${enCard()}
    <section class="card" id="gpts" aria-labelledby="gpt"><div class="row between"><h3 id="gpt">⭐ MachiPuntos</h3><b class="gbig">${pts(r.points)}</b></div>
      ${top ? `<div class="prog"><div class="row between small"><span>${next ? `Te faltan <b>${pts(next.cost - r.points)} puntos</b> para <b>${esc(next.title)}</b>` : '¡Ya puedes canjear cualquier premio!'}</span><span class="mut">${pts(r.points)}/${pts(top.cost)}</span></div><i style="--p:${pct}%"></i></div>` : ''}
      <div class="streak${r.streak_active ? ' on' : ''}"><div><b>${r.streak_active ? '🔥 ¡Racha activa!' : '🔥 Activa tu racha'}</b>
        <span>${r.streak_active ? `Ganas +${rules.bonus_pct}% de puntos en cada servicio.` : `Entra ${rules.streak_days} días seguidos o haz ${rules.week_services} servicios esta semana y gana +${rules.bonus_pct}% de puntos.`}</span></div>
        <div class="sdots" aria-label="${r.week_services} de ${rules.week_services} servicios esta semana">${weekDots}</div></div>
      <p class="mut small">Ganas ${rules.per_service} puntos por cada viaje o envío completado.${r.best_streak > 1 ? ` Tu mejor racha: ${r.best_streak} días.` : ''}</p>
      <h3>Cambia tus puntos</h3>
      <div class="list">${(r.rewards || []).map(x => { const ok = x.cost <= r.points, ask = g.confirm === x.id;
        return `<div class="it grw${ok ? ' ok' : ''}"><div class="row between"><b>${esc(x.title)}</b><span class="badge ${ok ? '' : 'w'}">⭐ ${pts(x.cost)}</span></div>
          <p class="mut small">${SVC[x.service]}${VEHS[x.vehicle]}</p>
          ${ok ? `<button type="button" class="btn2" data-a="mgredeem" data-v="${x.id}" ${g.busy ? 'disabled' : ''}>${ask ? `¿Seguro? Cambiar ${pts(x.cost)} puntos` : 'Canjear'}</button>` : `<p class="small">Te faltan ${pts(x.cost - r.points)} puntos</p>`}</div>`; }).join('') || '<p class="mut">Pronto habrá premios para canjear.</p>'}</div>
      </section>
    <section class="card" id="gcups" aria-labelledby="gct"><h3 id="gct">🎟️ Mis cupones</h3>
      <div class="list">${(r.coupons || []).map(c => `<div class="it gcup"><div class="row between"><b>${esc(c.title)}</b><span class="badge">${esc(offTxt(c))}</span></div>
        <p class="mut small">Código <b class="code">${esc(c.code)}</b> · ${SVC[c.service]}${VEHS[c.vehicle]} · ${venceTxt(c.expires_at)}</p>
        <button type="button" class="btn2" data-a="mguse" data-v="${esc(c.code)}">Usar</button></div>`).join('') || '<p class="mut">Todavía no tienes cupones. ¡Haz tu lección de inglés y canjea tus puntos!</p>'}</div></section>
    <details class="card"><summary style="cursor:pointer;font-weight:700">¿Cómo funciona?</summary>
      <ul class="small glist"><li>🇺🇸 Cada día se abre <b>1 lección de inglés de 2 minutos</b>. Al terminarla ganas <b>${(g.en && g.en.points) || 10} puntos</b>. Al día siguiente sigue la próxima.</li>
      <li>⭐ Cada viaje o envío completado suma <b>${rules.per_service} puntos</b>.</li>
      <li>🔥 Con tu racha activa ganas <b>+${rules.bonus_pct}%</b>. Si pasas más de un día sin entrar, la racha se reinicia.</li>
      <li>🎟️ Los cupones son tuyos, de un solo uso y tienen fecha de vencimiento. El descuento lo pone MachiGo: el conductor cobra completo.</li></ul></details>
  </div>`;
}
async function enter() { if (!g.rw) M.render(); await load(); M.render(); }

function useCoupon(code) {
  const c = g.rw && (g.rw.coupons || []).find(x => x.code === code);
  S.code = code; S.codeInput = code; S.cupMsg = '';
  if (c && c.service === 'envio') S.svc = 'envio'; else if (c && c.service === 'viaje') S.svc = 'viaje';
  if (c && c.vehicle !== 'all') S.veh = c.vehicle;
  g.res = null;
  toast(c && c.service === 'envio' ? 'Cupón listo. Sirve en envíos y en el delivery de la Vitrina.' : 'Cupón listo. Elige a dónde vas.', 'ok');
  M.goView('p');
  setTimeout(() => M.requote(), 50);
}

/* ---------- Anuncio "Novedades MachiGo" ---------- */
const todayKey = () => new Date().toLocaleDateString('en-CA');
function promo(force) {
  const s = S.settings || {};
  if (!force && (!s.promo_active || S.trip || S.dTrip || $('#pmodal'))) return;
  if (!force) {
    let seen = {}; try { seen = JSON.parse(localStorage.getItem(PROMO_KEY)) || {}; } catch (e) { /* */ }
    if (seen.id === s.promo_id && (s.promo_freq === 'once' || seen.day === todayKey())) return;
    localStorage.setItem(PROMO_KEY, JSON.stringify({ id: s.promo_id, day: todayKey() }));
  }
  const old = $('#pmodal'); if (old) old.remove();
  const prev = document.activeElement;
  const el = document.createElement('div');
  el.id = 'pmodal'; el.className = 'pmodal';
  el.innerHTML = `<div class="pbox" role="dialog" aria-modal="true" aria-labelledby="pmt">
    <button type="button" class="px" data-pm="x" aria-label="Cerrar">×</button>
    ${s.promo_image ? `<img class="pimg" src="${esc(s.promo_image)}" alt="">` : `<div class="part" aria-hidden="true"><span>🎡</span><span>⭐</span><span>🔥</span></div>`}
    <div class="pbody"><p class="ptag">Novedades MachiGo</p><h2 id="pmt">${esc(s.promo_title || '¡Novedades en MachiGo!')}</h2>
      <p>${esc(s.promo_text || '').replace(/\n/g, '<br>')}</p>
      ${s.promo_action === 'cerrar' ? '' : `<button type="button" class="btn" data-pm="go">${esc(s.promo_cta || '¡Probar ahora!')}</button>`}
      <button type="button" class="btn3" data-pm="x">${s.promo_action === 'cerrar' ? 'Entendido' : 'Ahora no'}</button></div></div>`;
  const close = () => { el.classList.add('out'); document.removeEventListener('keydown', key); setTimeout(() => el.remove(), reduced() ? 0 : 180); if (prev && prev.focus) prev.focus(); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'Tab') { const f = [...el.querySelectorAll('button')]; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } } };
  el.addEventListener('click', e => {
    if (e.target === el) { close(); return; }
    const b = e.target.closest('[data-pm]'); if (!b) return;
    close();
    if (b.dataset.pm !== 'go') return;
    const a = s.promo_action;
    if (a === 'url' && s.promo_url) window.open(s.promo_url, '_blank', 'noopener');
    else if (a === 'ruleta' || a === 'puntos') { M.goView('g'); if (a === 'puntos') setTimeout(() => { const p = $('#gpts'); if (p) p.scrollIntoView({ block: 'start' }); }, 400); }
    else if (a === 'vitrina') M.goView('v');
    else if (a === 'giftcards') { M.goView('v'); setTimeout(() => { const g = document.querySelector('[data-a=vtab][data-v=gc]'); if (g) g.click(); }, 350); }
    else if (a === 'pasajero') M.goView('p');
  });
  document.addEventListener('keydown', key);
  document.body.appendChild(el);
  setTimeout(() => { const b = el.querySelector('[data-pm=go]') || el.querySelector('.px'); if (b) b.focus({ preventScroll: true }); }, 50);
}

/* ---------- Admin ---------- */
const ADMIN_TABS = [['wheel', '🎡 Ruleta'], ['points', '⭐ Puntos'], ['promo', '📣 Anuncio']];
async function loadAdmin(tab) {
  if (tab === 'wheel') {
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const [p, s, n1, n7] = await Promise.all([
      sb.from('wheel_prizes').select('*').order('sort').order('id'),
      sb.from('wheel_spins').select('label, kind, created_at, coupon_id, points').order('created_at', { ascending: false }).limit(12),
      sb.from('wheel_spins').select('id', { count: 'exact', head: true }).gte('created_at', day.toISOString()),
      sb.from('wheel_spins').select('id', { count: 'exact', head: true }).gte('created_at', new Date(Date.now() - 7 * 864e5).toISOString())
    ]);
    if (p.error) toastErr(p.error);
    Object.assign(g.a, { prizes: p.data || [], spins: s.data || [], n1: n1.count || 0, n7: n7.count || 0 });
  } else if (tab === 'points') {
    const [r, st] = await Promise.all([sb.from('point_rewards').select('*').order('cost').order('sort'), sb.from('app_settings').select('*').eq('id', 1).maybeSingle()]);
    if (r.error) toastErr(r.error); g.a.rewards = r.data || []; if (st.data) S.settings = st.data;
  } else if (tab === 'promo') {
    const st = await sb.from('app_settings').select('*').eq('id', 1).maybeSingle(); if (st.data) S.settings = st.data;
  }
}
const opt = (o, v) => Object.entries(o).map(([k, n]) => `<option value="${k}" ${String(v) === k ? 'selected' : ''}>${n}</option>`).join('');
const KIND = { coupon: '🎟️ Cupón de descuento', points: '⭐ MachiPuntos', nada: '😅 Sigue intentando' };
const DT = { pct: '% de descuento', fix: 'Monto fijo ($)' };
const VSEL = { all: 'Moto y carro', moto: 'Solo moto', carro: 'Solo carro' };
const SSEL = { all: 'Viajes y envíos', viaje: 'Solo viajes', envio: 'Solo envíos y delivery' };
function adminHTML(tab) {
  if (tab === 'wheel') {
    const A = g.a, e = A.prizes.find(p => p.id === g.edit) || { kind: 'coupon', weight: 10, discount_type: 'pct', vehicle: 'all', service: 'all', coupon_days: 7, color: '#065F46', active: true };
    const live = A.prizes.filter(p => p.active && p.weight > 0 && (!p.available_until || new Date(p.available_until) > Date.now()) && (!p.max_wins || p.wins_count < p.max_wins));
    const tw = live.reduce((s, p) => s + p.weight, 0);
    return `<h2>🎡 Ruleta diaria</h2>
      <div class="stats"><div><b>${A.n1}</b><span>Giros hoy</span></div><div><b>${A.n7}</b><span>Giros en 7 días</span></div><div><b>${live.length}</b><span>Premios en la ruleta</span></div></div>
      <div class="wheel sm"><div class="wptr" aria-hidden="true"></div><div class="wrot">${wheelSVG(live.map(p => ({ label: p.label, color: p.color })))}</div></div>
      <form id="fprize" class="card" novalidate><h3>${g.edit ? 'Editar premio' : 'Agregar premio'}</h3>
        <div class="grid2"><label>Texto en la ruleta<input name="label" maxlength="40" required value="${esc(e.label)}" placeholder="10% en delivery"></label>
        <label>Tipo<select name="kind">${opt(KIND, e.kind)}</select></label>
        <label>Peso (probabilidad)<input name="weight" type="number" min="0" max="1000" step="1" value="${e.weight}"></label>
        <label>Color<input name="color" type="color" value="${esc(e.color)}"></label>
        <label class="ifc">Descuento<select name="discount_type">${opt(DT, e.discount_type || 'pct')}</select></label>
        <label class="ifc">Valor<input name="value" type="number" min="0.1" step="0.1" value="${e.value ?? ''}" placeholder="10"></label>
        <label class="ifc">Sirve para<select name="service">${opt(SSEL, e.service)}</select></label>
        <label class="ifc">Vehículo<select name="vehicle">${opt(VSEL, e.vehicle)}</select></label>
        <label class="ifc">El cupón dura (días)<input name="coupon_days" type="number" min="1" max="90" value="${e.coupon_days}"></label>
        <label class="ifp">Puntos que gana<input name="points" type="number" min="1" max="10000" value="${e.points ?? ''}" placeholder="20"></label>
        <label>Máximo de ganadores<input name="max_wins" type="number" min="1" value="${e.max_wins ?? ''}" placeholder="Sin límite"></label>
        <label>Disponible hasta<input name="available_until" type="date" value="${e.available_until ? new Date(e.available_until).toLocaleDateString('en-CA') : ''}"></label>
        <label>Orden<input name="sort" type="number" step="1" value="${e.sort ?? A.prizes.length + 1}"></label></div>
        <label class="chk"><input type="checkbox" name="active" ${e.active ? 'checked' : ''}> Activo en la ruleta</label>
        <p class="mut small">El peso decide qué tan seguido sale: un premio con peso 20 sale el doble que uno con 10. “Máximo de ganadores” sirve para premios grandes (ej. solo 5 envíos gratis).</p>
        <div class="row">${g.edit ? '<button type="button" class="btn3" data-a="mgpnew">Cancelar</button>' : ''}<button class="btn">${g.edit ? 'Guardar cambios' : 'Agregar premio'}</button></div></form>
      <div class="list">${A.prizes.map(p => { const on = live.includes(p);
        return `<div class="it"><div class="row between"><b><span class="dot" style="background:${esc(p.color)}"></span> ${esc(p.label)}</b><span class="badge ${on ? '' : 'w'}">${on ? (tw ? (p.weight / tw * 100).toFixed(1).replace('.', ',') + ' %' : '—') : p.active ? 'Agotado' : 'Pausado'}</span></div>
        <p class="mut small">${KIND[p.kind]}${p.kind === 'coupon' ? ` · ${offTxt(p)} · ${SSEL[p.service].toLowerCase()} · ${VSEL[p.vehicle].toLowerCase()} · dura ${p.coupon_days} días` : p.kind === 'points' ? ` · +${p.points}` : ''} · peso ${p.weight} · ${p.wins_count}${p.max_wins ? '/' + p.max_wins : ''} ganados${p.available_until ? ' · hasta ' + dShort(p.available_until) : ''}</p>
        <div class="row wrap2"><button type="button" class="btn3" data-a="mgpedit" data-v="${p.id}">Editar</button><button type="button" class="btn3" data-a="mgptog" data-v="${p.id}">${p.active ? 'Pausar' : 'Activar'}</button>
        <button type="button" class="btn3 danger" data-a="mgpdel" data-v="${p.id}">${g.confirm === 'p' + p.id ? '¿Seguro? Borrar' : 'Borrar'}</button></div></div>`; }).join('') || '<p class="mut">No hay premios.</p>'}</div>
      ${A.spins.length ? `<h3>Últimos giros</h3><div class="list">${A.spins.map(x => `<div class="row between small"><span>${esc(x.label)}${x.kind === 'extra' ? ' <span class="badge">extra</span>' : ''}</span><span class="mut">${esc(timeAgo(x.created_at))}</span></div>`).join('')}</div>` : ''}`;
  }
  if (tab === 'points') {
    const s = S.settings || {}, e = g.a.rewards.find(r => r.id === g.editR) || { discount_type: 'pct', vehicle: 'all', service: 'all', coupon_days: 15, active: true };
    return `<h2>⭐ MachiPuntos y rachas</h2>
      <form id="fpts" class="card"><h3>Reglas</h3><div class="grid2">
        <label>Puntos por viaje o envío<input name="points_per_service" type="number" min="0" max="1000" value="${s.points_per_service ?? 10}"></label>
        <label>Bono de racha %<input name="streak_bonus_pct" type="number" min="0" max="500" value="${s.streak_bonus_pct ?? 50}"></label>
        <label>Racha: días seguidos entrando<input name="streak_days" type="number" min="2" max="30" value="${s.streak_days ?? 3}"></label>
        <label>…o servicios en la semana<input name="streak_week_services" type="number" min="1" max="30" value="${s.streak_week_services ?? 3}"></label></div>
        <p class="mut small">La racha se activa al entrar a la app varios días seguidos o al hacer varios servicios en la semana (lunes a domingo). Con la racha activa, cada servicio da el bono extra.</p>
        <button class="btn">Guardar reglas</button></form>
      <form id="freward" class="card" novalidate><h3>${g.editR ? 'Editar recompensa' : 'Nueva recompensa'}</h3><div class="grid2">
        <label>Nombre<input name="title" maxlength="60" required value="${esc(e.title)}" placeholder="Delivery gratis"></label>
        <label>Cuesta (puntos)<input name="cost" type="number" min="1" required value="${e.cost ?? ''}" placeholder="150"></label>
        <label>Descuento<select name="discount_type">${opt(DT, e.discount_type)}</select></label>
        <label>Valor<input name="value" type="number" min="0.1" step="0.1" required value="${e.value ?? ''}" placeholder="100"></label>
        <label>Sirve para<select name="service">${opt(SSEL, e.service)}</select></label>
        <label>Vehículo<select name="vehicle">${opt(VSEL, e.vehicle)}</select></label>
        <label>El cupón dura (días)<input name="coupon_days" type="number" min="1" max="180" value="${e.coupon_days}"></label></div>
        <label class="chk"><input type="checkbox" name="active" ${e.active ? 'checked' : ''}> Visible para canjear</label>
        <div class="row">${g.editR ? '<button type="button" class="btn3" data-a="mgrnew">Cancelar</button>' : ''}<button class="btn">${g.editR ? 'Guardar cambios' : 'Agregar recompensa'}</button></div></form>
      <div class="list">${g.a.rewards.map(r => `<div class="it"><div class="row between"><b>${esc(r.title)}</b><span class="badge ${r.active ? '' : 'w'}">⭐ ${pts(r.cost)}</span></div>
        <p class="mut small">${offTxt(r)} · ${SSEL[r.service].toLowerCase()} · ${VSEL[r.vehicle].toLowerCase()} · dura ${r.coupon_days} días${r.active ? '' : ' · oculta'}</p>
        <div class="row wrap2"><button type="button" class="btn3" data-a="mgredit" data-v="${r.id}">Editar</button><button type="button" class="btn3" data-a="mgrtog" data-v="${r.id}">${r.active ? 'Ocultar' : 'Mostrar'}</button>
        <button type="button" class="btn3 danger" data-a="mgrdel" data-v="${r.id}">${g.confirm === 'r' + r.id ? '¿Seguro? Borrar' : 'Borrar'}</button></div></div>`).join('') || '<p class="mut">No hay recompensas.</p>'}</div>`;
  }
  if (tab === 'promo') {
    const s = S.settings || {};
    return `<h2>📣 Anuncio al entrar</h2><p class="mut">Una ventana con tus novedades que aparece al abrir la app.</p>
      <div class="row between card soft"><div><p style="font-weight:700">${s.promo_active ? '✅ El anuncio está encendido' : '⏸️ El anuncio está apagado'}</p><p class="mut small">Campaña #${s.promo_id || 1}</p></div>
        <button type="button" class="switch" role="switch" aria-checked="${!!s.promo_active}" aria-label="Encender el anuncio" data-a="mgpromo"></button></div>
      <div class="card"><h3>Imagen (opcional)</h3>
        ${s.promo_image ? `<img class="pthumb" src="${esc(s.promo_image)}" alt="Imagen actual del anuncio">` : '<p class="mut small">Sin imagen: se muestra un dibujo de la ruleta.</p>'}
        <div class="row wrap2"><label class="btn2 file">${g.busy ? 'Subiendo…' : s.promo_image ? 'Cambiar imagen' : 'Subir imagen'}<input type="file" accept="image/*" data-gup="promo" ${g.busy ? 'disabled' : ''} aria-label="Imagen del anuncio"></label>
        ${s.promo_image ? '<button type="button" class="btn3 danger" data-a="mgnoimg">Quitar imagen</button>' : ''}</div>
        <p class="mut small">Usa una imagen horizontal o cuadrada (JPG, PNG o WebP). La achicamos para que cargue rápido.</p></div>
      <form id="fpromo" class="card"><h3>Texto y botón</h3>
        <label>Título<input name="promo_title" maxlength="60" required value="${esc(s.promo_title)}"></label>
        <label>Texto<textarea name="promo_text" maxlength="300" rows="4">${esc(s.promo_text)}</textarea></label>
        <div class="grid2"><label>Texto del botón<input name="promo_cta" maxlength="30" required value="${esc(s.promo_cta)}"></label>
        <label>El botón lleva a<select name="promo_action">${opt({ ruleta: '🎡 La ruleta', puntos: '⭐ MachiPuntos', vitrina: '🛍️ La Vitrina', giftcards: '🎁 Gift Cards', pasajero: '🛵 Pedir viaje', url: '🔗 Un enlace', cerrar: 'Solo cerrar' }, s.promo_action)}</select></label>
        <label>Enlace (si elegiste “Un enlace”)<input name="promo_url" type="url" maxlength="300" value="${esc(s.promo_url)}" placeholder="https://…"></label>
        <label>¿Cada cuánto se muestra?<select name="promo_freq">${opt({ daily: 'Una vez al día', once: 'Una sola vez' }, s.promo_freq)}</select></label></div>
        <button class="btn">Guardar anuncio</button></form>
      <div class="row wrap2"><button type="button" class="btn2" data-a="mgprev">👁️ Vista previa</button>
      <button type="button" class="btn3" data-a="mgreset">${g.confirm === 'reset' ? '¿Seguro? Todos lo verán otra vez' : '🔄 Reiniciar vista'}</button></div>
      <p class="mut small">“Reiniciar vista” hace que todos vuelvan a ver el anuncio la próxima vez que abran la app (útil cuando cambias el contenido).</p>`;
  }
  return '';
}
async function saveSettings(patch, msg) {
  const { error } = await sb.from('app_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) { toastErr(error); return false; }
  Object.assign(S.settings, patch); if (msg) toast(msg, 'ok'); M.render(); return true;
}
const promoPath = url => { const m = String(url || '').match(/\/promo\/([^?]+)/); return m ? decodeURIComponent(m[1]) : null; };

/* ---------- Eventos ---------- */
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || !/^mg[a-z]+$/.test(b.dataset.a)) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'mggo') M.goView('g');
  else if (a === 'mgback') M.goView('p');
  else if (a === 'mgspin') spin();
  else if (a.startsWith('mgen')) enAct(a, v, b);
  else if (a === 'mguse') useCoupon(v);
  else if (a === 'mgcup') { S.code = v; S.codeInput = v; S.cupMsg = ''; M.requote(); M.renderPanel(); }
  else if (a === 'mgredeem') {
    if (g.confirm !== +v) { g.confirm = +v; M.render(); return; }
    g.confirm = null; g.busy = true; M.render();
    const { data, error } = await sb.rpc('redeem_reward', { p_reward: +v });
    g.busy = false;
    if (error) { toastErr(error); await load(); M.render(); return; }
    sfx('ok'); g.res = { kind: 'coupon', label: data.title, coupon: data };
    await load(); M.render();
    const r = $('#gres'); if (r) r.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
  }
  // Admin
  else if (a === 'mgpedit') { g.edit = +v; M.render(); const f = $('#fprize'); if (f) f.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  else if (a === 'mgpnew') { g.edit = null; M.render(); }
  else if (a === 'mgptog') {
    const p = g.a.prizes.find(x => x.id === +v);
    const { error } = await sb.from('wheel_prizes').update({ active: !p.active }).eq('id', p.id);
    if (error) toastErr(error); else { await loadAdmin('wheel'); M.render(); }
  } else if (a === 'mgpdel') {
    if (g.confirm !== 'p' + v) { g.confirm = 'p' + v; M.render(); return; }
    g.confirm = null;
    const { error } = await sb.from('wheel_prizes').delete().eq('id', +v);
    if (error) toastErr(error); else { toast('Premio borrado.'); if (g.edit === +v) g.edit = null; await loadAdmin('wheel'); M.render(); }
  } else if (a === 'mgredit') { g.editR = +v; M.render(); const f = $('#freward'); if (f) f.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  else if (a === 'mgrnew') { g.editR = null; M.render(); }
  else if (a === 'mgrtog') {
    const r = g.a.rewards.find(x => x.id === +v);
    const { error } = await sb.from('point_rewards').update({ active: !r.active }).eq('id', r.id);
    if (error) toastErr(error); else { await loadAdmin('points'); M.render(); }
  } else if (a === 'mgrdel') {
    if (g.confirm !== 'r' + v) { g.confirm = 'r' + v; M.render(); return; }
    g.confirm = null;
    const { error } = await sb.from('point_rewards').delete().eq('id', +v);
    if (error) toastErr(error); else { toast('Recompensa borrada.'); if (g.editR === +v) g.editR = null; await loadAdmin('points'); M.render(); }
  } else if (a === 'mgpromo') saveSettings({ promo_active: !S.settings.promo_active }, !S.settings.promo_active ? 'Anuncio encendido.' : 'Anuncio apagado.');
  else if (a === 'mgprev') promo(true);
  else if (a === 'mgreset') {
    if (g.confirm !== 'reset') { g.confirm = 'reset'; M.render(); return; }
    g.confirm = null;
    await saveSettings({ promo_id: (S.settings.promo_id || 1) + 1 }, 'Listo: todos verán el anuncio otra vez.');
  } else if (a === 'mgnoimg') {
    const old = promoPath(S.settings.promo_image);
    if (await saveSettings({ promo_image: null }, 'Imagen quitada.') && old) sb.storage.from(BUCKET).remove([old]);
  }
});
panel.addEventListener('change', async e => {
  const el = e.target; if (el.dataset.gup !== 'promo') return;
  const file = el.files && el.files[0]; el.value = ''; if (!file) return;
  if (!/^image\//.test(file.type)) { toast('Elige una imagen (JPG, PNG o WebP).', 'err'); return; }
  g.busy = true; M.render();
  try {
    const blob = await toJpeg(file, 1080, false);
    const path = 'flyer-' + Date.now() + '.jpg';
    const up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (up.error) throw up.error;
    const url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, old = promoPath(S.settings.promo_image);
    g.busy = false;
    if (await saveSettings({ promo_image: url }, 'Imagen lista.')) { if (old) sb.storage.from(BUCKET).remove([old]); }
    else sb.storage.from(BUCKET).remove([path]);
  } catch (err) { g.busy = false; toastErr(err); M.render(); }
});
panel.addEventListener('submit', async e => {
  const f = e.target; if (!['fprize', 'fpts', 'freward', 'fpromo'].includes(f.id)) return;
  e.preventDefault();
  const F = new FormData(f), val = k => String(F.get(k) || '').trim(), int = k => { const n = parseInt(F.get(k), 10); return Number.isFinite(n) ? n : null; }, num = k => { const n = parseFloat(F.get(k)); return Number.isFinite(n) ? n : null; };
  const btn = f.querySelector('button:not([type=button])'); if (btn) btn.disabled = true;
  try {
    if (f.id === 'fprize') {
      const kind = F.get('kind'), row = {
        label: val('label'), kind, weight: Math.max(0, int('weight') ?? 10), color: F.get('color') || '#065F46', sort: int('sort') ?? 0,
        active: !!F.get('active'), max_wins: int('max_wins') || null,
        available_until: F.get('available_until') ? new Date(F.get('available_until') + 'T23:59:59-04:00').toISOString() : null,
        discount_type: kind === 'coupon' ? F.get('discount_type') : null, value: kind === 'coupon' ? num('value') : null,
        service: F.get('service'), vehicle: F.get('vehicle'), coupon_days: Math.min(90, Math.max(1, int('coupon_days') || 7)),
        points: kind === 'points' ? int('points') : null
      };
      if (row.label.length < 2) throw new Error('Escribe el texto del premio.');
      if (kind === 'coupon' && !(row.value > 0)) throw new Error('Pon el valor del descuento.');
      if (kind === 'coupon' && row.discount_type === 'pct' && row.value > 100) throw new Error('El porcentaje no puede pasar de 100.');
      if (kind === 'points' && !(row.points > 0)) throw new Error('Pon cuántos puntos gana.');
      const { error } = g.edit ? await sb.from('wheel_prizes').update(row).eq('id', g.edit) : await sb.from('wheel_prizes').insert(row);
      if (error) throw error;
      toast(g.edit ? 'Premio guardado.' : 'Premio agregado.', 'ok'); g.edit = null; await loadAdmin('wheel'); M.render();
    } else if (f.id === 'fpts') {
      await saveSettings({ points_per_service: Math.max(0, int('points_per_service') ?? 10), streak_bonus_pct: Math.max(0, int('streak_bonus_pct') ?? 50),
        streak_days: Math.max(2, int('streak_days') ?? 3), streak_week_services: Math.max(1, int('streak_week_services') ?? 3) }, 'Reglas guardadas.');
    } else if (f.id === 'freward') {
      const row = { title: val('title'), cost: int('cost'), discount_type: F.get('discount_type'), value: num('value'), service: F.get('service'), vehicle: F.get('vehicle'),
        coupon_days: Math.min(180, Math.max(1, int('coupon_days') || 15)), active: !!F.get('active') };
      if (row.title.length < 2) throw new Error('Escribe el nombre de la recompensa.');
      if (!(row.cost > 0)) throw new Error('Pon cuántos puntos cuesta.');
      if (!(row.value > 0)) throw new Error('Pon el valor del descuento.');
      if (row.discount_type === 'pct' && row.value > 100) throw new Error('El porcentaje no puede pasar de 100.');
      const { error } = g.editR ? await sb.from('point_rewards').update(row).eq('id', g.editR) : await sb.from('point_rewards').insert(row);
      if (error) throw error;
      toast(g.editR ? 'Recompensa guardada.' : 'Recompensa agregada.', 'ok'); g.editR = null; await loadAdmin('points'); M.render();
    } else if (f.id === 'fpromo') {
      const url = val('promo_url');
      if (F.get('promo_action') === 'url' && !/^https:\/\//.test(url)) throw new Error('El enlace debe empezar con https://');
      await saveSettings({ promo_title: val('promo_title'), promo_text: val('promo_text'), promo_cta: val('promo_cta') || '¡Probar ahora!',
        promo_action: F.get('promo_action'), promo_url: url || null, promo_freq: F.get('promo_freq') }, 'Anuncio guardado.');
    }
  } catch (err) { toastErr(err); }
  if (btn && btn.isConnected) btn.disabled = false;
});

return { load, checkin, bar, cupChips, doneCard, html, enter, promo, ADMIN_TABS, loadAdmin, adminHTML, key: () => 'g' + (g.rw ? 1 : 0) + (g.ls ? 'L' + g.ls.i + (g.ls.ans ? 'a' : '') + g.ls.built.length : '') };
};
