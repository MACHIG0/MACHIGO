/* «Pega tu lista»: convierte una lista de precios escrita de cualquier forma en productos.
   Solo la descarga el comerciante cuando la abre. */
(() => {
const low = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const N1 = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, quinientos: 500 };
const UNIT = '(?:ml|cc|lts?|litros?|l|kgs?|kilos?|g|grs?|gramos?|mg|oz|onzas?|lbs?|libras?|cms?|mm|mts?|metros?|m|pulgadas?|pulg|und?s?|unidades|uds?|pzas?|piezas?|porciones|personas|anos?|meses|dias|horas?|min|gb|tb|mah|w|watts?|v|hp|k|%|"|°)';
const CUR = '(?:\\$|usd|us\\$|dolar(?:es)?|ref\\.?|bs\\.?|bolivares|bolos)';
const NUM = '\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
function num(t) { // 1.500,00 · 1,200.50 · 2,5 · 900
  const m = /[.,](\d{1,2})$/.exec(t); const i = m ? t.slice(0, m.index) : t; return +(i.replace(/[.,]/g, '') + (m ? '.' + m[1] : ''));
}
// «dos con cincuenta» → 2.50 (solo si el renglón no trae números y las palabras van al final)
function words(line) {
  if (/\d/.test(line)) return line;
  const t = line.trim().split(/\s+/), W = t.map(x => low(x).replace(/[.,;:]+$/, '')); let e = t.length, cur = '';
  while (e && /^(dolar|dolares|bs|bolivares|ref|\$)$/.test(W[e - 1])) { cur = W[e - 1]; e--; }
  let s = e; while (s && (W[s - 1] in N1 || (s < e && /^(y|con|punto|coma)$/.test(W[s - 1])) || (s === e && /^medio$/.test(W[s - 1])))) s--;
  while (s < e && !(W[s] in N1)) s++;
  if (s >= e || s === 0) return line;
  let a = 0, c = null, prev = 0;
  for (let i = s; i < e; i++) { const w = W[i];
    if (/^(con|punto|coma)$/.test(w)) { c = 0; continue; }
    if (w === 'y') continue; if (w === 'medio') { c = 50; continue; }
    const v = N1[w]; if (c !== null) { c += v; continue; }
    if (a && !(prev >= 100 && v < 100) && !(prev >= 30 && prev < 100 && v < 10 && W[i - 1] === 'y')) { a = v; s = i; } else a += v; prev = v; }
  if (c !== null && c < 10 && /punto|coma/.test(W.slice(s, e).join(' '))) c *= 10;
  return t.slice(0, s).join(' ') + ' ' + (a + (c || 0) / 100) + (cur ? ' ' + (/^b/.test(cur) ? 'bs' : '$') : '');
}
const NOISE = /^(lista( de)? precios?.*|precios?( actualizados?)?.*|menu( del dia)?|nuestro menu|catalogo|buen[oa]s? .*|hola.*|gracias.*|.*\b(delivery|domicilio|horario|direccion|ubicad[oa]s?|pedidos al|whatsapp|telefono|instagram|aceptamos|pago movil|zelle|tasa|abierto|abrimos|estamos en|siguenos|escribenos|promocion valida)\b.*)$/;
const clean = s => s.replace(/^[\s\-–—•·*.,;:=>|_]+|[\s\-–—•·*.,;:=>|_(]+$/g, '').replace(/\s{2,}/g, ' ').trim();
function nice(s) { s = clean(s); if (/[A-ZÁÉÍÓÚÑ]/.test(s) && s === s.toUpperCase() && s.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length > 4) s = s.toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
// Un renglón → { name, price, cur, warn } · price null si no trae
function one(raw) {
  let s = raw, L = low(s); // low() no cambia el largo en letras latinas compuestas
  if (L.length !== s.length) { s = s.normalize('NFC'); L = low(s); if (L.length !== s.length) { s = L; } }
  const en = /^\s*\d{1,3}\s*[.)\-]\s+(?=\D)/.exec(L); if (en && /\d/.test(L.slice(en[0].length))) { s = s.slice(en[0].length); L = L.slice(en[0].length); }
  const H = [], re = new RegExp(`(${CUR}\\s*)?(${NUM})(?![\\d])(\\s*${CUR}(?![a-z]))?`, 'g'); let m;
  while ((m = re.exec(L))) { if (!m[2] || (!m[1] && m.index && /[\d.,a-z]/.test(L[m.index - 1]) && !/[a-z][.,]$/.test(L.slice(0, m.index)))) continue; const after = L.slice(m.index + m[0].length), c = (m[1] || m[3] || '').trim();
    const unit = !c && new RegExp('^\\s*' + UNIT + '(?![a-z])').test(after), mult = !c && (/^\s*[x×]\s*\d/.test(after) || /\d\s*[x×]\s*$/.test(L.slice(0, m.index)) || /^\s*\/\s*\d/.test(after) || /^[a-z]/.test(after) || /(talla|tallas|numero|nro|no\.|#|modelo|n°)\s*$/.test(L.slice(0, m.index)));
    H.push({ i: m.index, e: m.index + m[0].length, v: num(m[2]), c: /^b/.test(c) ? 'bs' : c ? 'usd' : '', skip: unit || mult }); }
  const C = H.filter(h => h.c), P = C.length ? C : H.filter(h => !h.skip); if (!P.length) return { name: nice(s), price: null, cur: '', warn: '' };
  // «5$ / Bs 5500»: el mismo precio en dos monedas, vale el de dólares
  const U = P.filter(h => h.c === 'usd'), both = C.length > 1 && U.length === 1; const p = both ? U[0] : P[P.length - 1];
  const cut = both ? C : C.length ? [p] : [p]; let n = ''; let at = 0; for (const h of cut) { n += s.slice(at, h.i) + ' '; at = h.e; } n += s.slice(at);
  n = n.replace(/\(\s*\)/g, ' ').replace(/\s+(a|por|en|cuesta|vale|sale en|desde|c\/u|cada uno)\s*[:.\-]*\s*$/i, '');
  const warn = !both && C.length > 1 ? 'Vi varios precios' : !C.length && P.length === 1 && p.i < 3 && s.length > p.e + 2 ? 'Revisa el precio' : '';
  return { name: nice(n.replace(/[/|]\s*$/, '')), price: p.v, cur: p.c, warn };
}
const MONEY = /(\d|\b(?:uno|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|cien|medio))(\s*(?:d[oó]lar(?:es)?|\$|bs\.?|bol[ií]vares))\s+(?=[a-záéíóúñ]{3}|y\s)/gi;
function parse(text) {
  const out = [], skip = []; let sec = '', run = 0;
  let T = String(text || '').normalize('NFC').replace(/\r/g, '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\u00a0/g, ' ');
  T = T.split('\n').map(l => l.replace(/^\s*\[?\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}[^\]\-]*[\]\-]\s*[^:]{1,40}:\s*/, '').replace(/[*_~]+/g, ' ').replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200d\u2B00-\u2BFF]/gu, ' ').replace(/\t+/g, '  ').replace(/\.{2,}|…|_{2,}|-{2,}/g, ' ')).join('\n');
  const lines = [];
  for (const l of T.split('\n')) {
    // varios en un renglón: «hamburguesa 4, perro 2» o dictado «hamburguesa 4 dólares perro 2 dólares»
    let P = l.split(/[;|]\s*|,\s+(?=\D)/).filter(x => x.trim()); if (P.length > 1 && !P.every(x => one(words(x)).price != null)) P = [l];
    P = P.flatMap(x => { const c = x.replace(MONEY, '$1$2\n').split('\n').map(y => y.replace(/^\s*y\s+/i, '')).filter(y => y.trim()); return c.length > 1 && c.every(y => { const o = one(words(y)); return o.price != null && o.name.length > 2; }) ? c : [x]; });
    lines.push(...(P.length ? P : ['']));
  }
  const R = lines.map(l => { const t = clean(l); if (!t) return null; if (/\d[\d\s\-.]{8,}\d/.test(t) && t.replace(/\D/g, '').length >= 9) return { t, noise: 1 }; const o = one(words(l)); return { t, o, noise: NOISE.test(low(t)) && (o.price == null || /delivery|domicilio|tasa|pago movil/.test(low(t))) }; });
  const next = i => { for (let j = i + 1; j < R.length; j++) if (R[j]) return R[j]; return null; };
  for (let i = 0; i < R.length; i++) {
    const r = R[i]; if (!r) { if (run > 1 && R[i - 1]) sec = ''; run = 0; continue; } // bloque terminado: la sección no pasa al siguiente
    if (r.noise || !/[a-z]/i.test(low(r.t)) && !(r.o && r.o.price != null)) { skip.push(r.t); continue; }
    const o = r.o;
    if (o.price != null && o.name.replace(/[^a-záéíóúñ]/gi, '').length < 2) { const l = out[out.length - 1]; if (l && l.price == null) { l.price = o.price; l.cur = o.cur; l.warn = ''; } else skip.push(r.t); continue; }
    if (o.price == null) {
      const n = next(i), solo = n && !n.noise && n.o && n.o.price != null && n.o.name.replace(/[^a-záéíóúñ]/gi, '').length < 2;
      if (!solo && o.name.length <= 40 && (/:\s*$/.test(lines[i]) || (n && n.o && n.o.price != null && (i === 0 || !R[i - 1] || (r.t === r.t.toUpperCase() && r.t.length > 3))))) { sec = o.name; run = 0; continue; }
      const cap = r.t === r.t.toUpperCase() && r.t.length > 3;
      if (o.name.length < 2 || (!solo && !out.length && cap && n && n.o && n.o.price == null)) { skip.push(r.t); continue; }
    }
    run++; out.push({ name: o.name.slice(0, 80), price: o.price, cur: o.cur, warn: o.price == null ? 'Falta el precio' : o.warn, sec: sec.slice(0, 40) });
  }
  return { items: out, skip };
}

const EJ = 'HAMBURGUESAS\nSencilla 4\nDoble carne 6,50\n\nBEBIDAS\nRefresco 1.5 lt 2$\nJugo natural 1$';
const KEY = 'lista_borrador';
window.MGLP = function (A) { // A: { sb, b, have, rate, pre, esc, fx, bsf, norm, toast, toastErr, sfx, up, rm, done }
  const { sb, b, have, rate, esc, fx, bsf, norm, toast, toastErr } = A, room = Math.max(0, 300 - have.length), K = A.pre + KEY;
  let step = 1, I = [], skip = [], cur = 'usd', busy = false, saved = 0, made = [], sid = 0;
  let txt = ''; try { txt = localStorage.getItem(K) || ''; } catch (e) { /* sin memoria */ }
  const keep = v => { try { v ? localStorage.setItem(K, v.slice(0, 20000)) : localStorage.removeItem(K); } catch (e) { /* sin memoria */ } };
  const ov = document.createElement('div'); ov.className = 'vpov lp-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Pega tu lista');
  ov.innerHTML = '<div class="vpov-box lp"></div>'; document.body.appendChild(ov); const box = ov.firstChild, $ = q => box.querySelector(q);
  const head = (t, d) => `<div class="lp-h"><div class="lp-st" aria-label="Paso ${step} de 3">${[1, 2, 3].map(i => `<i class="${i < step ? 'ok' : i === step ? 'on' : ''}"></i>`).join('')}</div><button type="button" class="vqk-x" data-q="x" aria-label="Cerrar">✕</button><h2>${t}</h2><p class="mut">${d}</p></div>`;
  const pl = n => n + (n === 1 ? ' producto' : ' productos');

  function s1() {
    step = 1; box.innerHTML = head('Pega tu lista', 'Escríbela como la mandas por WhatsApp. Yo separo los nombres y los precios.') + `
      <div class="lp-ta"><textarea id="lpt" rows="8" maxlength="20000" aria-label="Tu lista de productos con precios" autocapitalize="sentences" spellcheck="false" placeholder="Hamburguesa sencilla 4&#10;Perro caliente 2,50&#10;Refresco 1.5 lt 2$">${esc(txt)}</textarea>
        <div class="lp-tb"><button type="button" class="btn3" data-q="paste">📋 Pegar</button><button type="button" class="btn3" data-q="ej">Ver un ejemplo</button><button type="button" class="btn3" data-q="clr" hidden>Borrar</button></div></div>
      <div class="lp-live" id="lpl" aria-live="polite"></div>
      <div class="lp-tips"><div><span aria-hidden="true">🎤</span><p><b>¿No la tienes escrita?</b> Toca el micrófono del teclado y dila: “hamburguesa cuatro dólares, perro caliente dos dólares”.</p></div>
        <div><span aria-hidden="true">📷</span><p><b>¿Tienes una foto del menú?</b> En muchos teléfonos puedes mantener el dedo sobre las letras de la foto, copiarlas y pegarlas aquí.</p></div></div>
      <div class="lp-f"><button type="button" class="btn vbig" data-q="go" disabled>Revisar productos</button></div>`;
    live();
  }
  let tm = 0, last = -1;
  function live() {
    const t = $('#lpt'); if (!t) return; txt = t.value; const r = parse(txt), n = r.items.length, k = r.items.filter(x => x.price == null).length, go = $('[data-q=go]');
    go.disabled = !n; go.textContent = n ? `Revisar ${pl(n)}` : 'Revisar productos'; $('[data-q=clr]').hidden = !txt; $('[data-q=ej]').hidden = !!txt;
    const l = $('#lpl'); l.className = 'lp-live' + (n ? ' on' : '');
    l.innerHTML = n ? `<b class="${n !== last ? 'pop' : ''}">${n}</b><span>${n === 1 ? 'producto encontrado' : 'productos encontrados'}${k ? `<small>${k === 1 ? 'A 1 le falta' : 'A ' + k + ' les falta'} el precio. Lo pones en el próximo paso.</small>` : ''}</span><div class="lp-ch" aria-hidden="true">${r.items.slice(-4).map(x => `<em>${esc(x.name.slice(0, 22))}</em>`).join('')}</div>` : txt.trim() ? '<span>Todavía no veo productos. Pon uno en cada renglón, con su precio al final.</span>' : '';
    last = n;
  }

  // Dólares de un renglón según su moneda; Bs se convierte con la tasa de la app
  const usd = x => { if (x.ed != null) return x.ed; if (x.price == null) return null; const c = x.cur || cur; return Math.round((c === 'bs' ? (rate > 0 ? x.price / rate : 0) : x.price) * 100) / 100 || null; };
  function review() {
    const r = parse(txt), H = new Map(have.map(p => [norm(p.name).trim(), p])), seen = new Set(); skip = r.skip;
    const no = r.items.filter(x => !x.cur && x.price != null).map(x => x.price).sort((a, z) => a - z), w = r.items.filter(x => x.cur), bs = w.filter(x => x.cur === 'bs').length;
    cur = rate > 0 && (w.length ? bs > w.length / 2 : no.length && no[no.length >> 1] >= 400) ? 'bs' : 'usd';
    I = r.items.map(x => { const k = norm(x.name).trim(), rep = seen.has(k); seen.add(k); return { ...x, id: ++sid, old: H.get(k) || null, warn: rep ? 'Está dos veces en tu lista' : x.warn }; });
    s2();
  }
  const same = x => x.old && usd(x) === +x.old.price;
  function meta(x) {
    if (x.err) return `<small class="bad">${esc(x.err)}</small>`; const v = usd(x); if (v == null) return '<small class="bad">Ponle el precio</small>';
    if (x.old) return same(x) ? '<small class="mut">Ya lo tienes con ese precio</small>' : `<small class="lp-up">Ya lo tienes: ${fx(x.old.price)} → <b>${fx(v)}</b></small>`;
    if (x.warn && x.ed == null) return `<small class="lp-w">⚠️ ${esc(x.warn)}</small>`;
    return x.ed == null && (x.cur || cur) === 'bs' ? `<small class="mut">Bs ${x.price.toLocaleString('es-VE')} a la tasa de hoy</small>` : rate > 0 ? `<small class="mut">≈ ${bsf(v, rate)}</small>` : '';
  }
  const row = (x, i) => `<div class="lp-i${usd(x) == null || x.err ? ' bad' : ''}" data-id="${x.id}" style="--d:${Math.min(i, 12) * 35}ms"><div class="lp-c"><input class="lp-n" value="${esc(x.name)}" maxlength="80" aria-label="Nombre" autocomplete="off"><div class="lp-m">${meta(x)}</div></div><span class="vprin"><b aria-hidden="true">$</b><input class="lp-p" type="text" inputmode="decimal" value="${usd(x) == null ? '' : usd(x).toFixed(2)}" placeholder="0.00" aria-label="Precio de ${esc(x.name)} en dólares" autocomplete="off"></span><button type="button" class="vqk-r" data-q="r" aria-label="Quitar ${esc(x.name)}">✕</button></div>`;
  function s2() {
    step = 2; const free = I.some(x => !x.cur && x.price != null && x.ed == null); let sec = null;
    box.innerHTML = head('Revisa y publica', 'Toca cualquier nombre o precio para corregirlo.') + `
      ${free && rate > 0 ? `<div class="lp-cur"><span>Tus precios están en</span><div class="lp-sg" role="group" aria-label="Moneda de la lista"><button type="button" data-q="cur" data-v="usd" aria-pressed="${cur === 'usd'}">$ Dólares</button><button type="button" data-q="cur" data-v="bs" aria-pressed="${cur === 'bs'}">Bs Bolívares</button></div></div>` : ''}
      <div class="lp-l">${I.map((x, i) => (x.sec !== sec ? ((sec = x.sec), sec ? `<h3>${esc(sec)}</h3>` : '') : '') + row(x, i)).join('')}</div>
      ${skip.length ? `<details class="lp-sk"><summary>${skip.length === 1 ? 'Dejé fuera 1 renglón' : `Dejé fuera ${skip.length} renglones`} que no parecen productos</summary>${skip.map(t => `<p>${esc(t.slice(0, 120))}</p>`).join('')}</details>` : ''}
      <div class="lp-f">${A.items ? '' : '<button type="button" class="btn3" data-q="back">← Mi lista</button>'}<button type="button" class="btn vbig" data-q="save"></button></div>`;
    cta(); box.scrollTop = 0;
  }
  function cta() {
    const g = $('[data-q=save]'); if (!g) return; const n = I.filter(x => !x.old).length, u = I.filter(x => x.old && usd(x) != null && !same(x)).length;
    g.textContent = n ? `Publicar ${pl(n)}` : u ? `Cambiar ${u} ${u === 1 ? 'precio' : 'precios'}` : 'No hay nada nuevo'; g.disabled = !n && !u;
    if (n && u) g.textContent += ` y cambiar ${u} ${u === 1 ? 'precio' : 'precios'}`;
  }
  async function save() {
    let bad = null; I.forEach(x => { x.err = ''; const v = usd(x); if (x.name.trim().length < 2) x.err = 'Ponle el nombre'; else if (v == null || !(v > 0 && v <= 100000)) x.err = 'Ponle el precio'; else if (/delivery|domicilio/i.test(x.name)) x.err = 'El delivery lo pone VillaGo. Quítalo de aquí.'.replace('VillaGo', A.app); if (x.err && !bad) bad = x; });
    if (bad) { paint(); const e = $(`[data-id="${bad.id}"]`); e.scrollIntoView({ block: 'center', behavior: 'smooth' }); e.querySelector(bad.err.includes('precio') ? '.lp-p' : '.lp-n').focus({ preventScroll: true }); toast('Falta corregir lo que está en rojo.', 'err'); return; }
    const N = I.filter(x => !x.old), U = I.filter(x => x.old && !same(x));
    if (N.length > room) { toast(room ? `Te caben ${room} productos más (máximo 300). Quita ${N.length - room}.` : 'Llegaste al máximo de 300 productos.', 'err'); return; }
    busy = true; const g = $('[data-q=save]'); g.disabled = true; box.classList.add('lp-busy'); const base = have.reduce((m, p) => Math.max(m, (p.sort || 0) + 1), 0);
    try {
      let k = 0;
      for (let i = 0; i < N.length; i += 50) { // de 50 en 50: una sola petición por grupo
        const c = N.slice(i, i + 50); g.textContent = 'Publicando…';
        const { data, error } = await sb.from('products').insert(c.map(x => ({ business_id: b.id, name: x.name.trim(), price: usd(x), section: x.sec || null, ...(x.code ? { barcode: x.code, description: x.description || null } : {}), available: true, media: [], sort: base + saved + k++ }))).select('id, name, price, sort');
        if (error) throw error; made.push(...(data || [])); have.push(...(data || [])); I = I.filter(x => !c.includes(x)); saved += c.length; k = 0;
      }
      for (const x of U) { g.textContent = 'Cambiando precios…'; const { error } = await sb.from('products').update({ price: usd(x) }).eq('id', x.old.id); if (error) throw error; x.old.price = usd(x); I = I.filter(y => y !== x); saved++; }
    } catch (err) { busy = false; box.classList.remove('lp-busy'); toastErr(err); s2(); if (made.length) toast(`Se publicaron ${made.length}. Faltan ${I.length}: toca Publicar otra vez.`); return; }
    busy = false; box.classList.remove('lp-busy'); txt = ''; keep(''); A.sfx('ok');
    const nw = N.filter(x => x.learn).map(x => ({ code: x.code, name: x.name.trim(), section: x.sec || null })); if (nw.length) sb.rpc('barcode_learn', { p_business: b.id, p_items: nw }).then(() => {}, () => {}); // para la próxima tienda
    s3(N.length, U.length);
  }
  const paint = () => I.forEach(x => { const e = $(`[data-id="${x.id}"]`); if (e) { e.classList.toggle('bad', !!x.err || usd(x) == null); e.querySelector('.lp-m').innerHTML = meta(x); } });

  function s3(n, u) {
    step = 3; box.innerHTML = head(made.length ? '¡Ya están en tu tienda!' : '¡Precios actualizados!', made.length ? 'Ahora ponles foto: con foto se venden mucho mejor y pueden salir en la portada.' : 'Tus clientes ya ven los precios nuevos.') + `
      <div class="lp-win" aria-hidden="true"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/><path d="m25 41 10 10 21-22"/></svg><b>${made.length || u}</b>${Array.from({ length: 14 }, (_, i) => `<i style="--a:${i * 25.7}deg;--c:${['#EA6C0A', '#0B4A8B', '#E4572E', '#2E86AB'][i % 4]}"></i>`).join('')}</div>
      ${made.length ? `<div class="lp-g">${made.map((p, i) => `<label class="lp-t" style="--d:${Math.min(i, 12) * 40}ms"><input type="file" accept="image/*" data-id="${p.id}"><span class="lp-ph"><b aria-hidden="true">📷</b><small>Poner foto</small></span><em>${esc(p.name)}</em></label>`).join('')}</div>` : ''}
      <div class="lp-f"><button type="button" class="btn vbig" data-q="x">${made.length ? 'Listo, las fotos después' : 'Listo'}</button></div>`; box.scrollTop = 0;
  }
  async function photo(el) {
    const f = el.files[0], t = el.closest('.lp-t'), id = el.dataset.id; el.value = ''; if (!f || t.classList.contains('up')) return; t.classList.add('up'); let u = null; const p = made.find(x => String(x.id) === id);
    try { u = await A.up(f, 'p' + id.slice(0, 6)); const { error } = await sb.from('products').update({ photo_url: u }).eq('id', id); if (error) throw error; if (p.photo_url) A.rm(p.photo_url); p.photo_url = u;
      t.querySelector('.lp-ph').innerHTML = `<img src="${esc(u)}" alt=""><i>✓</i>`; t.classList.add('ok'); const g = $('.lp-f .btn'); if (g) { const m = made.filter(x => !x.photo_url).length; g.textContent = m ? `Listo · ${m === 1 ? 'falta 1 foto' : `faltan ${m} fotos`}` : '¡Todo listo!'; } }
    catch (err) { if (u) A.rm(u); toastErr(err); }
    t.classList.remove('up');
  }
  const close = () => { if (busy || (box.querySelector('.up') && !window.confirm('Se está subiendo una foto. ¿Salir igual?'))) return; if (A.items) { if (step === 2 && !window.confirm('¿Salir sin publicar lo que escaneaste?')) return; } else { if (step === 1) keep(txt.trim()); if (step === 2 && !window.confirm('¿Salir sin publicar? Tu lista queda guardada en este teléfono.')) return; if (step === 2) keep(txt); } ov.remove(); document.removeEventListener('keydown', key); if (saved) A.done(); };
  const key = e => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', key);
  ov.addEventListener('click', async e => {
    if (e.target === ov) return close(); const q = e.target.closest('[data-q]'); if (!q || busy) return; const a = q.dataset.q, t = $('#lpt');
    if (a === 'x') close();
    else if (a === 'paste') { try { const v = await navigator.clipboard.readText(); if (!v.trim()) throw 0; t.value = (t.value.trim() ? t.value.trim() + '\n' : '') + v; live(); } catch (err) { t.focus(); toast('Mantén el dedo en el cuadro y toca Pegar.'); } }
    else if (a === 'ej') { t.value = EJ; live(); } else if (a === 'clr') { t.value = ''; keep(''); live(); t.focus(); }
    else if (a === 'go') { live(); review(); } else if (a === 'back') s1();
    else if (a === 'cur') { cur = q.dataset.v; I.forEach(x => { x.err = ''; }); const y = box.scrollTop; s2(); box.classList.add('still'); box.scrollTop = y; }
    else if (a === 'r') { const r = q.closest('.lp-i'); I = I.filter(x => x.id !== +r.dataset.id); r.classList.add('out'); setTimeout(() => { r.remove(); if (I.length) return; if (A.items) { step = 3; close(); } else s1(); }, 200); cta(); }
    else if (a === 'save') save();
  });
  ov.addEventListener('input', e => {
    if (e.target.id === 'lpt') { clearTimeout(tm); tm = setTimeout(live, 180); return; }
    const r = e.target.closest('.lp-i'), x = r && I.find(y => y.id === +r.dataset.id); if (!x) return; x.err = '';
    if (e.target.classList.contains('lp-n')) { x.name = e.target.value; x.old = have.find(p => (x.code && p.barcode === x.code) || norm(p.name).trim() === norm(x.name).trim()) || null; } else { const m = /^\s*\$?\s*(\d[\d.,]*)\s*$/.exec(e.target.value), v = m ? num(m[1]) : 0; x.ed = v > 0 ? Math.round(v * 100) / 100 : null; if (x.ed == null) x.price = null; }
    r.classList.toggle('bad', usd(x) == null); r.querySelector('.lp-m').innerHTML = meta(x); cta();
  });
  ov.addEventListener('change', e => { if (e.target.type === 'file') { e.stopPropagation(); photo(e.target); } });
  if (A.items) { // vienen del escáner: ya traen nombre, sección y código
    I = A.items.map(x => { const m = /^\s*\$?\s*(\d[\d.,]*)\s*$/.exec(x.p || ''), v = m ? num(m[1]) : 0, old = x.old || have.find(p => norm(p.name).trim() === norm(x.name).trim()) || null, pr = v > 0 ? Math.round(v * 100) / 100 : old ? +old.price : null;
      return { id: ++sid, name: x.name.trim(), price: pr, ed: pr, cur: 'usd', warn: '', sec: x.section || '', description: x.description || '', code: x.code, learn: x.learn, old }; }).sort((a, z) => a.sec.localeCompare(z.sec));
    txt = ''; s2(); return;
  }
  s1(); if (txt) toast('Tu lista anterior sigue aquí.');
};
window.MGLP_parse = parse;
if (typeof module !== 'undefined') module.exports = parse;
})();
