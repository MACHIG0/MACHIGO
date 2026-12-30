/* «Escanea tus productos»: lee el código de barras con la cámara y llena nombre y detalles.
   Datos: catálogo de las tiendas de la app y Open Food Facts (base abierta, ODbL). Se descarga solo al abrirlo. */
(() => {
const FM = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
// Dígito de control: descarta lecturas malas
const okCode = c => { if (!/^\d{8}$|^\d{12,14}$/.test(c)) return false; const d = [...c].map(Number), k = d.pop(); return (10 - d.reverse().reduce((s, n, i) => s + n * (i % 2 ? 1 : 3), 0) % 10) % 10 === k; };
const can = c => c.length === 12 ? '0' + c : c; // UPC-A y EAN-13 son el mismo código
const low = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const SEC = [[/alcoholic-bev|beers|wines|liquors|spirits|rums|whisk/, 'Licores'], [/baby|diaper/, 'Bebés'], [/perfum|fragrance/, 'Perfumes'], [/medicine|drug|pharma/, 'Farmacia'], [/make-?up|lipstick|cosmetic|sun-?care|sunscreen|face|hair|shampoo|soap|hygiene|body|deodorant|skin|beauty/, 'Cuidado personal'], [/pet-food|dog|cat-food/, 'Mascotas'], [/dairies|dairy|milk|cheese|yogurt|butter/, 'Lácteos'], [/biscuit|cookie|snack|chip|chocolate|candies|confection|sweet/, 'Snacks y dulces'], [/bread|pastr/, 'Panadería'], [/sauce|condiment|mayonnaise|ketchup|spice|dressing|margarine|oil/, 'Salsas y aderezos'], [/(^|:)beverages|waters|sodas|juices|coffee|teas/, 'Bebidas'], [/meat|fish|sausage|ham|tuna|seafood/, 'Carnes y pescados'], [/cereal|flour|pasta|rice|legume|canned|sugar|food|meal/, 'Víveres'], [/clean|detergent|laundry/, 'Limpieza']];
const UN = { g: 'g', gr: 'g', grs: 'g', gramos: 'g', kg: 'kg', kgs: 'kg', ml: 'ml', l: 'L', lt: 'L', lts: 'L', litro: 'L', litros: 'L', cl: 'cl', oz: 'oz' };
function size(q) { const m = /(\d+(?:[.,]\d+)?)\s*(kgs?|grs?|gramos|g|ml|cl|litros?|lts?|l|oz|tabletas|capsulas|cápsulas|unidades|und|sobres|rollos|panales|pañales)\b/i.exec(q || ''); if (!m) return ''; const u = m[2].toLowerCase(); return m[1].replace(',', '.') + ' ' + (UN[u] || u); }
const cap = s => { s = s.trim().replace(/\s+/g, ' '); if (s === s.toUpperCase() || s === s.toLowerCase()) s = s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\s(De|La|El|Los|Las|Con|Sin|Y|Para|En|Del)(?=\s)/g, m => m.toLowerCase()); return s.charAt(0).toUpperCase() + s.slice(1); };
// Ficha pública → { name, section, description }
function tidy(p) {
  let n = cap(String(p.product_name_es || p.product_name || '')); if (n.length < 2) return null;
  const br = cap(String(p.brands || '').split(',')[0]), sz = size(p.quantity), flat = s => low(s).replace(/[^a-z0-9]/g, '');
  n = n.replace(/\*\s*\d+\s*(\(.*\))?\s*$/, '').trim(); // «445G*12 (Btos)» es la caja, no el producto
  if (br.length > 1 && !flat(n).includes(flat(br))) n += ' ' + br;
  if (sz && !flat(n).includes(flat(sz))) n += ' ' + sz;
  const g = cap(String(p.generic_name_es || '')), t = (p.categories_tags || []).join(' '), s = SEC.find(x => (p.categories_tags || []).some(c => x[0].test(c)));
  const d = [g && !flat(n).includes(flat(g)) ? g : '', br.length > 1 ? 'Marca: ' + br : '', sz ? 'Contenido: ' + sz : ''].filter(Boolean).join(' · ');
  return { name: n.slice(0, 80), section: s && t ? s[1] : '', description: d.slice(0, 300) };
}
window.MGSC_t = { okCode, can, size, tidy };

window.MGSC = function (A) { // A: { sb, b, have, esc, fx, toast, buzz, next(items) }
  const { sb, have, esc, fx, toast } = A, L = []; let stream = null, det = null, wasm = null, run = true, sid = 0, last = '', lastT = 0, torch = false, tick = 0, ac = null;
  const ov = document.createElement('div'); ov.className = 'vpov zc-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Escanear productos');
  ov.innerHTML = `<div class="vpov-box zc"><div class="zc-cam"><video playsinline muted autoplay aria-label="Cámara"></video><div class="zc-fr" aria-hidden="true"><i></i><i></i><i></i><i></i><u></u></div>
      <p class="zc-ms" role="status">Abriendo la cámara…</p><button type="button" class="zc-b zc-x" data-q="x" aria-label="Cerrar">✕</button><button type="button" class="zc-b zc-t" data-q="t" aria-label="Linterna" hidden>🔦</button></div>
    <div class="zc-in"><form class="zc-m" novalidate><input inputmode="numeric" maxlength="14" placeholder="…o escribe el número del código" aria-label="Número del código de barras" autocomplete="off"><button class="btn3">Buscar</button></form>
      <div class="zc-l" aria-live="polite"></div></div>
    <div class="zc-f"><button type="button" class="btn vbig" data-q="go" disabled>Escanea el primero</button><small>Datos: tiendas de ${esc(A.app)} y Open Food Facts</small></div></div>`;
  document.body.appendChild(ov); const $ = q => ov.querySelector(q), v = $('video'), ms = $('.zc-ms'), say = (t, c) => { ms.textContent = t; ms.className = 'zc-ms ' + (c || ''); };
  const beep = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 1180; g.gain.setValueAtTime(.18, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .13); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .14); } catch (e) { /* sin sonido */ } if (A.buzz) A.buzz(); };
  const cta = () => { const n = L.filter(x => !x.old).length, g = $('[data-q=go]'), w = L.some(x => x.st === 'wait'); g.disabled = !L.length || w; g.textContent = !L.length ? 'Escanea el primero' : w ? 'Buscando…' : n ? `Continuar con ${n} ${n === 1 ? 'producto' : 'productos'}` : 'Cambiar precios'; };
  const card = x => `<div class="zc-i ${x.st}" data-id="${x.id}"><div class="zc-c">${x.st === 'wait' ? '<b class="zc-sk"></b><small>Buscando…</small>' : `<input class="zc-n" value="${esc(x.name)}" maxlength="80" placeholder="Nombre del producto" aria-label="Nombre" autocomplete="off">${x.st === 'new' ? '<small class="zc-w">Nadie lo ha registrado. Escribe el nombre con su tamaño: queda guardado para la próxima.</small>' : `<small>${x.old ? `Ya lo tienes a ${fx(x.old.price)}` : esc(x.description || x.section || '')}</small>`}`}<small class="zc-k">${x.code}</small></div>
      <span class="vprin"><b aria-hidden="true">$</b><input class="zc-p" inputmode="decimal" value="${x.p || ''}" placeholder="0.00" aria-label="Precio en dólares" autocomplete="off"></span><button type="button" class="zc-r" data-q="r" aria-label="Quitar">✕</button></div>`;
  const draw = x => { const e = $(`[data-id="${x.id}"]`); if (!e) return; const a = document.activeElement, f = e.contains(a) && a.className; e.outerHTML = card(x); if (f) { const z = $(`[data-id="${x.id}"] .${f}`); if (z) z.focus(); } cta(); };

  async function look(x) {
    let r = null; try { const { data } = await sb.rpc('barcode_get', { p_code: x.code }); r = data; } catch (e) { /* seguimos con la pública */ }
    if (!r) { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const q = await fetch(`https://world.openfoodfacts.org/api/v2/product/${x.code}.json?product_type=all&lc=es&fields=product_name,product_name_es,generic_name_es,brands,quantity,categories_tags`, { signal: c.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); const j = await q.json(); r = j.status === 1 && j.product ? tidy(j.product) : null; } catch (e) { /* sin señal o no está */ } clearTimeout(t); }
    if (!L.includes(x)) return; x.st = r ? 'ok' : 'new'; if (r) { x.name = r.name; x.section = r.section || ''; x.description = r.description || ''; } else x.learn = true;
    draw(x); say(r ? '✓ ' + x.name.slice(0, 44) : 'Este no lo conocemos: escribe el nombre', r ? 'ok' : 'new');
  }
  function add(raw) {
    const code = can(raw), i = L.findIndex(x => x.code === code);
    if (i >= 0) { const e = $(`[data-id="${L[i].id}"]`); if (e) { e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } say('Ese ya lo escaneaste', 'ok'); return; }
    if (L.length >= 100) { toast('Vamos de 100 en 100. Publica estos primero.'); return; }
    beep(); const old = have.find(p => p.barcode === code), x = { id: ++sid, code, st: old ? 'ok' : 'wait', name: old ? old.name : '', section: '', description: '', p: '', old: old || null }; L.unshift(x);
    $('.zc-l').insertAdjacentHTML('afterbegin', card(x)); const fr = $('.zc-fr'); fr.classList.remove('got'); void fr.offsetWidth; fr.classList.add('got'); cta(); if (old) say('Ya lo tienes: puedes cambiarle el precio', 'ok'); else { say('Buscando…'); look(x); }
  }
  // Lectura: la del teléfono si la trae (Android); si no, la nuestra (iPhone)
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  async function reader() {
    if ('BarcodeDetector' in window) { try { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('ean_13')) { det = new window.BarcodeDetector({ formats: FM.filter(z => f.includes(z)) }); return; } } catch (e) { /* usamos la nuestra */ } }
    if (!window.ZXingWASM) await new Promise((ok, no) => { const j = document.createElement('script'); j.src = 'vendor/zxing/reader.js'; j.onload = ok; j.onerror = () => { j.remove(); no(new Error('lector')); }; document.head.append(j); });
    await window.ZXingWASM.prepareZXingModule({ overrides: { locateFile: p => p.endsWith('.wasm') ? new URL('vendor/zxing/zxing_reader.wasm', document.baseURI).href : p }, fireImmediately: true }); wasm = window.ZXingWASM;
  }
  async function scan() {
    if (!run) return; const t = Date.now();
    if (v.readyState >= 2 && !document.hidden) try {
      const W = v.videoWidth, H = v.videoHeight, w = Math.round(W * .9), h = Math.round(Math.min(H * .7, w * .75)), k = Math.min(1, 960 / w); cv.width = w * k; cv.height = h * k; cx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h, 0, 0, cv.width, cv.height);
      const R = det ? (await det.detect(cv)).map(r => r.rawValue) : (await wasm.readBarcodes(cx.getImageData(0, 0, cv.width, cv.height), { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: tick++ % 2 === 0, maxNumberOfSymbols: 1 })).map(r => r.text);
      const c = R.map(z => z.replace(/\D/g, '')).find(okCode);
      // dos lecturas iguales seguidas: evita códigos mal leídos
      if (c) { if (c === last && t - lastT < 1500) { if (!scan.b || scan.c !== c || t - scan.b > 2500) { scan.c = c; add(c); } scan.b = Date.now(); } last = c; lastT = t; }
    } catch (e) { if (!scan.e) { scan.e = 1; console.warn('escáner', e); } }
    if (run) setTimeout(scan, Math.max(60, 160 - (Date.now() - t)));
  }
  async function cam() {
    try { if (!navigator.mediaDevices) throw 0; stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (e) { ov.classList.add('nocam'); say(e && e.name === 'NotAllowedError' ? 'La cámara está bloqueada. Dale permiso en los ajustes del teléfono, o escribe el número del código aquí abajo.' : 'No pudimos abrir la cámara. Escribe el número del código aquí abajo.', 'new'); return; }
    if (!run) { off(); return; } v.srcObject = stream; v.play().catch(() => {});
    const tr = stream.getVideoTracks()[0], cp = tr.getCapabilities ? tr.getCapabilities() : {}; if (cp.torch) $('.zc-t').hidden = false; if ((cp.focusMode || []).includes('continuous')) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    say('Preparando el lector…'); try { await reader(); } catch (e) { say('No cargó el lector. Revisa tu conexión, o escribe el número.', 'new'); return; } if (!run) return; say('Apunta al código de barras'); ov.classList.add('zc-live'); scan();
  }
  const off = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
  const end = () => { run = false; off(); if (ac) ac.close().catch(() => {}); ov.remove(); document.removeEventListener('keydown', key); };
  const close = () => { if (L.length && !window.confirm('¿Salir sin guardar lo que escaneaste?')) return; end(); };
  const key = e => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', key);
  ov.addEventListener('click', e => {
    const q = e.target.closest('[data-q]'); if (!q) return; const a = q.dataset.q;
    if (a === 'x') close(); else if (a === 't') { torch = !torch; stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch }] }).catch(() => {}); q.classList.toggle('on', torch); }
    else if (a === 'r') { const c = q.closest('.zc-i'), i = L.findIndex(x => x.id === +c.dataset.id); if (i >= 0) L.splice(i, 1); c.remove(); cta(); }
    else if (a === 'go') { const bad = L.find(x => x.name.trim().length < 2); if (bad) { toast('Escribe el nombre del que falta, o quítalo con la ✕.', 'err'); const i = $(`[data-id="${bad.id}"] .zc-n`); if (i) i.focus(); return; } const I = [...L].reverse(); end(); A.next(I); }
  });
  ov.addEventListener('input', e => { const c = e.target.closest('.zc-i'), x = c && L.find(y => y.id === +c.dataset.id); if (!x) return; if (e.target.classList.contains('zc-n')) x.name = e.target.value; else x.p = e.target.value; });
  $('.zc-m').addEventListener('submit', e => { e.preventDefault(); e.stopPropagation(); const i = $('.zc-m input'), c = i.value.replace(/\D/g, ''); if (!okCode(c)) { toast('Ese número no está completo. Escribe todos los números de abajo del código.', 'err'); return; } i.value = ''; i.blur(); add(c); });
  cam();
};
})();
