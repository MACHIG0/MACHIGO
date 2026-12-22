// MachiGo: Última Entrega · La ciudad.
// Cuadras, aceras con brocal, casas de una y dos plantas, muros con portón, postes con su enredo de cables,
// faroles, árboles, huecos y parcheo. Texturas sacadas de videos de las calles de Machiques.
// Todo se une en pocas geometrías (una por material) para que corra en teléfonos sencillos.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

export const W = { NX: 4, NZ: 3, BW: 56, BD: 46, SW: 12, SIDE: 2 };
W.PX = W.BW + W.SW; W.PZ = W.BD + W.SW;
W.SIZEX = W.NX * W.PX; W.SIZEZ = W.NZ * W.PZ;

export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const R = rng(2027);
const rr = (a, b) => a + (b - a) * R();
const pick = a => a[Math.floor(R() * a.length)];

export function blockRect(i, j) { const x0 = i * W.PX + W.SW / 2, z0 = j * W.PZ + W.SW / 2; return { x0, z0, x1: x0 + W.BW, z1: z0 + W.BD }; }

const loader = new THREE.TextureLoader();
function tex(name, aniso) {
  const t = loader.load(`assets/tex/${name}.jpg`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso || 4;
  return t;
}

// Caja con UV en metros (la textura se repite cada `ts` metros) y color por vértice.
function box(w, h, d, ts, color, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / ts, uv.getY(i) * dims[f][1] / ts); }
  paint(g, color); g.translate(x, y, z); return g;
}
function paint(g, color) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const place = (g, x, z, rot) => { g.rotateY(rot); g.translate(x, 0, z); return g; };
const merge = list => { const m = mergeGeometries(list, false); list.forEach(g => g.dispose()); return m; };

// Colores de las casas de aquí: pasteles gastados, blanco hueso, verde agua, amarillo, rosado.
const WALLS = ['#e8e2d0', '#f1ede2', '#cfe8d8', '#9fd8b6', '#f2d36b', '#f0b7c4', '#a9d6e5', '#e9c99a', '#d9d4c7', '#c7e3a8', '#f4e4b8', '#b5c9d6'];
const BANDS = ['#1f7a4d', '#6b6b63', '#7a4b2a', '#2f5d7c', '#8c8c80', '#a23b3b'];

function rejaTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.clearRect(0, 0, 128, 128); x.fillStyle = '#fff';
  for (let i = 0; i < 128; i += 16) x.fillRect(i + 6, 0, 4, 128);
  x.fillRect(0, 0, 128, 5); x.fillRect(0, 123, 128, 5); x.fillRect(0, 60, 128, 4);
  x.lineWidth = 3; x.strokeStyle = '#fff';
  for (let i = 0; i < 128; i += 32) { x.beginPath(); x.arc(i + 16, 30, 9, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.arc(i + 16, 94, 9, 0, Math.PI * 2); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
function signTexture(top, bottom) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#065F46'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#FBBF24'; x.fillRect(0, 108, 512, 20);
  x.fillStyle = '#FBBF24'; x.font = 'bold 54px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText(top, 256, 62);
  x.fillStyle = '#ECFDF5'; x.font = '600 28px system-ui,sans-serif'; x.fillText(bottom, 256, 98);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildWorld(scene, quality) {
  const aniso = quality === 'alta' ? 8 : 4;
  const T = { asfalto: tex('asfalto', aniso), acera: tex('acera', aniso), friso: tex('friso', aniso), porton: tex('porton', aniso), hojas: tex('hojas', aniso), muro: tex('muro', aniso) };
  const G = { facade: [], porton: [], glass: [], reja: [], acera: [], concrete: [], lamp: [], zinc: [] };
  const lots = [], shops = [], lamps = [], solids = [];

  // ---------- Piso: asfalto + huecos + parcheo ----------
  const pad = 60, gw = W.SIZEX + pad * 2, gd = W.SIZEZ + pad * 2;
  const ground = new THREE.PlaneGeometry(gw, gd); ground.rotateX(-Math.PI / 2); ground.translate(W.SIZEX / 2, 0, W.SIZEZ / 2);
  { const uv = ground.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * gw / 3.2, uv.getY(i) * gd / 3.2); }
  const roadMat = new THREE.MeshStandardMaterial({ map: T.asfalto, color: 0x8d8d8d, roughness: 0.92, metalness: 0 });
  const road = new THREE.Mesh(ground, roadMat); road.receiveShadow = true; scene.add(road);

  const holes = [], patches = [];
  const holeG = [], patchG = [];
  for (let n = 0; n < 70; n++) {
    // sobre las calles: elige una calle horizontal o vertical
    let x, z;
    if (R() < 0.5) { x = rr(0, W.SIZEX); z = Math.round(rr(0, W.NZ)) * W.PZ + rr(-3.5, 3.5); }
    else { z = rr(0, W.SIZEZ); x = Math.round(rr(0, W.NX)) * W.PX + rr(-3.5, 3.5); }
    const isHole = R() < 0.45, r = isHole ? rr(0.35, 0.8) : rr(0.8, 2.2);
    const g = new THREE.CircleGeometry(r, 9); const p = g.attributes.position;
    for (let i = 1; i < p.count; i++) { const s = rr(0.7, 1.25); p.setXY(i, p.getX(i) * s, p.getY(i) * s * rr(0.6, 1)); }
    g.rotateX(-Math.PI / 2); g.rotateY(rr(0, 6.28)); g.translate(x, isHole ? 0.012 : 0.008, z);
    paint(g, isHole ? '#1d1c1a' : pick(['#8f8b83', '#77736b', '#a39d92']));
    (isHole ? holeG : patchG).push(g); if (isHole) holes.push({ x, z, r });
  }
  const decal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  scene.add(new THREE.Mesh(merge(holeG), decal), new THREE.Mesh(merge(patchG), new THREE.MeshStandardMaterial({ map: T.acera, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 })));

  // ---------- Cuadras ----------
  const S = W.SIDE;
  for (let i = 0; i < W.NX; i++) for (let j = 0; j < W.NZ; j++) {
    const b = blockRect(i, j);
    solids.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, kind: 'acera' });
    // acera con brocal
    G.acera.push(box(W.BW, 0.2, W.BD, 2.5, '#d6d1c4', b.x0 + W.BW / 2, 0.1, b.z0 + W.BD / 2));
    // brocal amarillo cerca de las esquinas (como en las fotos)
    for (const [cx, cz, along] of [[b.x0, b.z0, 'x'], [b.x1, b.z0, 'x'], [b.x0, b.z1, 'x'], [b.x1, b.z1, 'x']]) {
      const L = rr(3, 7), sx = cx === b.x0 ? 1 : -1, sz = cz === b.z0 ? 1 : -1;
      G.acera.push(box(L, 0.22, 0.22, 1, '#e7b928', cx + sx * L / 2, 0.11, cz + (sz > 0 ? 0.1 : -0.1)));
      G.acera.push(box(0.22, 0.22, L, 1, '#e7b928', cx + (sx > 0 ? 0.1 : -0.1), 0.11, cz + sz * L / 2));
    }
    const X0 = b.x0 + S, X1 = b.x1 - S, Z0 = b.z0 + S, Z1 = b.z1 - S;
    // lados: [inicio, fin, eje fijo, normal]
    const sides = [
      { a: X0, b: X1, fixed: Z0, axis: 'x', rot: Math.PI, nx: 0, nz: -1 },
      { a: X0, b: X1, fixed: Z1, axis: 'x', rot: 0, nx: 0, nz: 1 },
      { a: Z0 + 13, b: Z1 - 13, fixed: X0, axis: 'z', rot: -Math.PI / 2, nx: -1, nz: 0 },
      { a: Z0 + 13, b: Z1 - 13, fixed: X1, axis: 'z', rot: Math.PI / 2, nx: 1, nz: 0 },
    ];
    for (const sd of sides) {
      let c = sd.a;
      while (sd.b - c > 5) {
        let w = rr(7, 12.5); if (sd.b - c - w < 6) w = sd.b - c;
        const mid = c + w / 2, px = sd.axis === 'x' ? mid : sd.fixed, pz = sd.axis === 'x' ? sd.fixed : mid;
        const depth = sd.axis === 'x' ? rr(9, 12.5) : rr(8, 12);
        const lot = { x: px, z: pz, rot: sd.rot, nx: sd.nx, nz: sd.nz, w, block: [i, j] };
        const t = R();
        if (!shops.length || (t < 0.07 && shops.length < 6)) { lot.type = 'tienda'; house(lot, depth, true); shops.push(lot); }
        else if (t < 0.27) { lot.type = 'muro'; wallLot(lot, depth); }
        else { lot.type = 'casa'; house(lot, depth, false); }
        lots.push(lot); c += w;
      }
    }
  }

  function house(lot, d, shop) {
    const { w } = lot, two = !shop && R() < 0.28, h = two ? rr(5.8, 6.6) : rr(3.1, 3.6);
    const col = pick(WALLS), band = pick(BANDS), L = [];
    const Lf = [], Lp = [], Lg = [], Lr = [], Lz = [];
    Lf.push(box(w - 0.1, h, d, 3, col, 0, h / 2, -d / 2));
    Lf.push(box(w - 0.04, 0.9, 0.06, 1.5, band, 0, 0.45, 0.03));
    Lf.push(box(w + 0.3, 0.2, d + 0.6, 3, '#cfcac0', 0, h + 0.1, -d / 2 + 0.3));
    if (two) Lf.push(box(w - 0.04, 0.16, 0.12, 2, '#cfcac0', 0, 3.2, 0.06));
    const doorX = rr(-w / 2 + 1.2, w / 2 - 1.2);
    if (shop) {
      // local: santamaría + toldo + letrero
      Lp.push(box(Math.min(w - 2, 4.2), 2.5, 0.06, 2.5, '#9aa0a3', 0, 1.25, 0.04));
      Lz.push(box(w + 0.2, 0.06, 1.8, 2, '#7b8a8f', 0, 2.85, 0.9));
    } else {
      Lp.push(box(1.0, 2.15, 0.05, 2.2, pick(['#6b4a2b', '#4a5560', '#7d2f2f', '#2f4f3f']), doorX, 1.075, 0.03));
      for (const wx of [-w / 4, w / 4]) {
        if (Math.abs(wx - doorX) < 1.4) continue;
        Lg.push(box(1.3, 1.1, 0.04, 1, '#1d262b', wx, 1.65, 0.03));
        Lr.push(box(1.45, 1.25, 0.02, 1.45, '#2b2b2b', wx, 1.65, 0.07));
        if (two) { Lg.push(box(1.3, 1.1, 0.04, 1, '#1d262b', wx, 4.6, 0.03)); Lr.push(box(1.45, 1.25, 0.02, 1.45, '#2b2b2b', wx, 4.6, 0.07)); }
      }
      if (R() < 0.3) { // techito de zinc al frente, con dos columnas
        const ew = rr(3, Math.min(w - 0.5, 6)), ex = rr(-w / 2 + ew / 2, w / 2 - ew / 2);
        Lz.push(box(ew, 0.05, 1.7, 2, '#a7adb0', ex, 2.6, 0.85));
        Lf.push(box(0.12, 2.6, 0.12, 1, '#e8e4dc', ex - ew / 2 + 0.1, 1.3, 1.6), box(0.12, 2.6, 0.12, 1, '#e8e4dc', ex + ew / 2 - 0.1, 1.3, 1.6));
      }
    }
    for (const [arr, dst] of [[Lf, G.facade], [Lp, G.porton], [Lg, G.glass], [Lr, G.reja], [Lz, G.zinc]]) for (const g of arr) dst.push(place(g, lot.x, lot.z, lot.rot));
    lot.h = h;
  }
  function wallLot(lot, d) {
    const { w } = lot, col = pick(WALLS);
    const Lf = [box(w - 0.05, 2.4, 0.25, 3, col, 0, 1.2, -0.12), box(w - 4, 3.3, d - 5, 3, pick(WALLS), 0, 1.65, -d / 2 - 1.5),
      box(w - 3.7, 0.18, d - 4.6, 3, '#cfcac0', 0, 3.38, -d / 2 - 1.5)];
    const gw = Math.min(w - 1.5, 4.2);
    const Lp = [box(gw, 2.2, 0.07, 2.2, '#8a5a44', rr(-w / 2 + gw / 2 + 0.3, w / 2 - gw / 2 - 0.3), 1.1, 0.03)];
    for (const g of Lf) G.facade.push(place(g, lot.x, lot.z, lot.rot));
    for (const g of Lp) G.porton.push(place(g, lot.x, lot.z, lot.rot));
    lot.h = 2.4;
  }

  // ---------- Postes, faroles y el enredo de cables ----------
  const wires = [];
  const cat = (a, b, sag) => { const n = 14; for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n; for (const t of [t0, t1]) { wires.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * (1 - (2 * t - 1) ** 2), a.z + (b.z - a.z) * t); } } };
  for (let j = 0; j <= W.NZ; j++) {
    const z = j * W.PZ + W.SW / 2 + 0.7; let prev = null;
    for (let x = 6; x < W.SIZEX - 2; x += rr(24, 32)) {
      const near = Math.abs(((x % W.PX) + W.PX) % W.PX); if (near < W.SW / 2 + 1 || near > W.PX - W.SW / 2 - 1) { prev = null; continue; }
      const hP = rr(8.6, 9.4);
      const pole = new THREE.CylinderGeometry(0.11, 0.17, hP, 7); paint(pole, '#b9b5ac'); pole.translate(x, hP / 2, z); G.concrete.push(pole);
      G.concrete.push(box(0.12, 0.12, 1.7, 1, '#8b8680', x, hP - 0.5, z));
      if (R() < 0.35) { const tr = new THREE.CylinderGeometry(0.32, 0.32, 0.9, 9); paint(tr, '#7d8487'); tr.translate(x + 0.4, hP - 1.6, z); G.concrete.push(tr); }
      // farol hacia la calle
      G.concrete.push(box(0.07, 0.07, 1.9, 1, '#9a958c', x, hP - 2.1, z - 0.9));
      G.lamp.push(box(0.42, 0.12, 0.26, 1, '#ffffff', x, hP - 2.18, z - 1.8));
      lamps.push({ x, y: hP - 2.3, z: z - 1.8 });
      solids.push({ x0: x - 0.3, z0: z - 0.3, x1: x + 0.3, z1: z + 0.3, kind: 'poste' });
      const tops = [-0.75, -0.3, 0.3, 0.75].map(o => new THREE.Vector3(x, hP - 0.45, z + o));
      tops.push(new THREE.Vector3(x, hP - 2.8, z + 0.1));
      if (prev) prev.forEach((p, k) => cat(p, tops[k], rr(0.45, 1.1)));
      // acometidas a las casas (cables que bajan en diagonal)
      for (let k = 0; k < 2; k++) if (R() < 0.6) cat(tops[4], new THREE.Vector3(x + rr(-7, 7), rr(3.0, 3.4), z + W.SIDE - 0.65), rr(0.2, 0.5));
      prev = tops;
    }
  }
  const wireGeo = new THREE.BufferGeometry(); wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x141414 })));

  // ---------- Árboles (mangos y samanes) ----------
  const trunkG = [], leafG = [];
  const tree = (x, z, s) => {
    const t = new THREE.CylinderGeometry(0.22 * s, 0.38 * s, 3.2 * s, 7); paint(t, '#5b4a3a'); t.translate(x, 1.6 * s, z); trunkG.push(t);
    const nb = 4 + Math.floor(R() * 3);
    for (let k = 0; k < nb; k++) {
      const r = rr(1.6, 2.6) * s, g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const f = rr(0.82, 1.15); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.8, p.getZ(i) * f); }
      g.translate(x + rr(-2, 2) * s, (3.6 + rr(0, 1.8)) * s, z + rr(-2, 2) * s);
      paint(g, pick(['#ffffff', '#e6f0dc', '#d2e3c2', '#f0f5e8'])); leafG.push(g);
    }
  };
  for (let i = 0; i < W.NX; i++) for (let j = 0; j < W.NZ; j++) {
    const b = blockRect(i, j), n = 2 + Math.floor(R() * 3);
    for (let k = 0; k < n; k++) tree(rr(b.x0 + 16, b.x1 - 16), rr(b.z0 + 15, b.z1 - 15), rr(1.1, 1.6));
  }
  // afuera de la cuadrícula: monte y árboles grandes que cierran la vista
  for (let k = 0; k < 46; k++) {
    const side = k % 4, t = R();
    const x = side < 2 ? t * W.SIZEX : side === 2 ? -rr(10, 40) : W.SIZEX + rr(10, 40);
    const z = side >= 2 ? t * W.SIZEZ : side === 0 ? -rr(10, 40) : W.SIZEZ + rr(10, 40);
    tree(x, z, rr(1.4, 2.3));
  }
  const leafMat = new THREE.MeshStandardMaterial({ map: T.hojas, vertexColors: true, roughness: 1 });
  scene.add(new THREE.Mesh(merge(trunkG), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), new THREE.Mesh(merge(leafG), leafMat));

  // ---------- Letreros de las tiendas (espacio para patrocinadores) ----------
  shops.forEach((s, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), new THREE.MeshBasicMaterial({ map: signTexture('TU TIENDA AQUÍ', 'Patrocina el juego MachiGo'), toneMapped: false }));
    m.position.set(s.x + s.nx * 0.12, 3.25, s.z + s.nz * 0.12); m.rotation.y = s.rot; scene.add(m); s.sign = m; s.name = 'Tienda ' + (k + 1);
  });

  // ---------- Mallas finales ----------
  const mats = {
    facade: new THREE.MeshStandardMaterial({ map: T.friso, vertexColors: true, roughness: 0.96 }),
    porton: new THREE.MeshStandardMaterial({ map: T.porton, vertexColors: true, roughness: 0.7, metalness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.4 }),
    reja: new THREE.MeshStandardMaterial({ map: rejaTexture(), vertexColors: true, alphaTest: 0.5, transparent: false, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide }),
    acera: new THREE.MeshStandardMaterial({ map: T.acera, vertexColors: true, roughness: 0.97 }),
    concrete: new THREE.MeshStandardMaterial({ map: T.acera, vertexColors: true, roughness: 0.9 }),
    zinc: new THREE.MeshStandardMaterial({ map: T.porton, vertexColors: true, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }),
    lamp: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffd9a0, emissiveIntensity: 0 }),
  };
  mats.reja.map.repeat.set(1, 1);
  for (const k in G) if (G[k].length) { const m = new THREE.Mesh(merge(G[k]), mats[k]); m.castShadow = k === 'facade'; m.receiveShadow = true; scene.add(m); }

  // charcos de luz de los faroles (baratos: un plano con degradado, sin luces reales)
  const glow = glowTexture();
  const poolG = [];
  for (const l of lamps) { const g = new THREE.PlaneGeometry(13, 13); g.rotateX(-Math.PI / 2); g.translate(l.x, 0.03, l.z); poolG.push(g); }
  const poolMat = new THREE.MeshBasicMaterial({ map: glow, color: 0xffc77a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const pools = new THREE.Mesh(merge(poolG), poolMat); scene.add(pools);
  const haloMat = new THREE.SpriteMaterial({ map: glow, color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const halos = new THREE.Group(); for (const l of lamps) { const s = new THREE.Sprite(haloMat); s.position.set(l.x, l.y, l.z); s.scale.set(3.2, 3.2, 1); halos.add(s); } scene.add(halos);

  function setMode(mode) {
    const night = mode === 'noche', rain = mode === 'lluvia';
    mats.lamp.emissiveIntensity = night ? 2.2 : rain ? 0.6 : 0;
    poolMat.opacity = night ? 0.7 : rain ? 0.15 : 0;
    haloMat.opacity = night ? 0.85 : rain ? 0.3 : 0;
    roadMat.roughness = rain ? 0.32 : 0.92; roadMat.metalness = rain ? 0.15 : 0;
    roadMat.color.set(rain ? 0x5e5e5e : 0x8d8d8d);
    mats.acera.roughness = rain ? 0.55 : 0.97;
  }
  return { lots, shops, lamps, holes, solids, setMode, mats };
}

// =====================================================================================================
// Ciudad desde el mapa real de Machiques (OpenStreetMap, ODbL): calles con su ancho, aceras con brocal,
// casas en fila a cada lado, plaza, iglesia, colegios y canchas donde están. Se arma por cuadros de 120 m
// (una malla por material en cada cuadro) para que el teléfono solo dibuje lo que está cerca.
// =====================================================================================================
export function buildOSM(scene, quality, data, radius = 560) {
  const aniso = quality === 'alta' ? 8 : 4;
  const T = { asfalto: tex('asfalto', aniso), acera: tex('acera', aniso), friso: tex('friso', aniso), porton: tex('porton', aniso), hojas: tex('hojas', aniso), muro: tex('muro', aniso) };
  const N = data.nodes, C = (() => { const pl = data.areas.find(a => a.k === 'plaza' && /bol[ií]var/i.test(a.n || '')) || data.areas.find(a => a.k === 'plaza'); if (!pl) return [0, 0]; const s = pl.p.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]); return [s[0] / pl.p.length, s[1] / pl.p.length]; })();
  const inR = p => Math.hypot(p[0] - C[0], p[1] - C[1]) < radius;
  // segmentos de calle dentro del radio
  const segs = [], deg = new Map();
  for (const w of data.ways) for (let k = 0; k < w.p.length - 1; k++) {
    const a = N[w.p[k]], b = N[w.p[k + 1]]; if (!inR(a) && !inR(b)) continue;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
    segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], L, w: Math.max(6, w.w || 7), name: w.n || '', ia: w.p[k], ib: w.p[k + 1], way: w });
    deg.set(w.p[k], (deg.get(w.p[k]) || 0) + 1); deg.set(w.p[k + 1], (deg.get(w.p[k + 1]) || 0) + 1);
  }
  // rejilla para buscar la calle más cercana rápido
  const CELL = 30, grid = new Map(), key = (i, j) => i * 100003 + j;
  segs.forEach((s, idx) => {
    const pad = s.w / 2 + 14;
    const i0 = Math.floor((Math.min(s.ax, s.bx) - pad) / CELL), i1 = Math.floor((Math.max(s.ax, s.bx) + pad) / CELL);
    const j0 = Math.floor((Math.min(s.az, s.bz) - pad) / CELL), j1 = Math.floor((Math.max(s.az, s.bz) + pad) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(idx); }
  });
  function nearest(x, z) {
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); let best = null, bd = 1e9;
    if (list) for (const idx of list) {
      const s = segs[idx], dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (s.L * s.L)));
      const px = s.ax + dx * t, pz = s.az + dz * t, d = Math.hypot(x - px, z - pz) - s.w / 2;
      if (d < bd) { bd = d; best = { s, px, pz, t, d }; }
    }
    return best || { d: 1e9 };
  }
  // ocupación del suelo (casas, plaza, edificios) en celdas de 2 m
  const occ = new Set(), O = 2, ok = (x, z) => !occ.has(key(Math.floor(x / O), Math.floor(z / O)));
  const mark = (x, z) => occ.add(key(Math.floor(x / O), Math.floor(z / O)));
  const inPoly = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };

  // ---------- cuadros (chunks) ----------
  const CH = 120, chunks = new Map();
  const chunk = (x, z) => { const k = key(Math.floor(x / CH), Math.floor(z / CH)); if (!chunks.has(k)) chunks.set(k, { road: [], acera: [], facade: [], porton: [], glass: [], reja: [], zinc: [], concrete: [], lamp: [], trunk: [], leaf: [], grass: [], decal: [], patch: [] }); return chunks.get(k); };
  const lots = [], shops = [], lamps = [], holes = [], wires = [];

  // suelo de tierra y monte bajo todo
  const gsz = radius * 2 + 400, ground = new THREE.PlaneGeometry(gsz, gsz); ground.rotateX(-Math.PI / 2); ground.translate(C[0], -0.02, C[1]);
  { const uv = ground.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * gsz / 4, uv.getY(i) * gsz / 4); }
  scene.add(new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ map: T.hojas, color: 0x55613a, roughness: 1 })));

  // ---------- calles: cinta de asfalto + disco en cada nodo para que las esquinas cierren ----------
  const ribbon = (s, half, y, ts, color, trimA = 0, trimB = 0, off = 0) => {
    const ux = (s.bx - s.ax) / s.L, uz = (s.bz - s.az) / s.L, nx = -uz, nz = ux;
    const ax = s.ax + ux * trimA + nx * off, az = s.az + uz * trimA + nz * off, bx = s.bx - ux * trimB + nx * off, bz = s.bz - uz * trimB + nz * off;
    const L = Math.hypot(bx - ax, bz - az); if (L < 0.3) return null;
    const g = new THREE.BufferGeometry(), p = [ax + nx * half, y, az + nz * half, ax - nx * half, y, az - nz * half, bx + nx * half, y, bz + nz * half, bx - nx * half, y, bz - nz * half];
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, half * 2 / ts, 0, 0, L / ts, half * 2 / ts, L / ts], 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 2, 1, 1, 2, 3]); paint(g, color); return g;
  };
  const nodeW = new Map();
  for (const s of segs) {
    const g = ribbon(s, s.w / 2, 0.02, 3.2, s.way.s === 'unpaved' || s.way.s === 'dirt' ? '#a08f74' : '#5e5e5e'); if (g) chunk((s.ax + s.bx) / 2, (s.az + s.bz) / 2).road.push(g);
    if (s.w >= 9) { const ln = ribbon(s, 0.07, 0.025, 3, '#e8e2c8', s.w / 2, s.w / 2); if (ln) chunk((s.ax + s.bx) / 2, (s.az + s.bz) / 2).acera.push(ln); }
    nodeW.set(s.ia, Math.max(nodeW.get(s.ia) || 0, s.w)); nodeW.set(s.ib, Math.max(nodeW.get(s.ib) || 0, s.w));
  }
  for (const [ni, w] of nodeW) { const p = N[ni], g = new THREE.CircleGeometry(w / 2, 14); g.rotateX(-Math.PI / 2); g.translate(p[0], 0.021, p[1]);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3.2, uv.getY(i) * w / 3.2); paint(g, '#5e5e5e'); chunk(p[0], p[1]).road.push(g); }

  // ---------- plazas, canchas y edificios del mapa ----------
  const extr = (pts, h, y0 = 0) => { const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))); const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3); return g; };
  const treeAt = (x, z, s) => {
    const ch = chunk(x, z), t = new THREE.CylinderGeometry(0.22 * s, 0.38 * s, 3.2 * s, 6); paint(t, '#5b4a3a'); t.translate(x, 1.6 * s, z); ch.trunk.push(t);
    const nb = 3 + Math.floor(R() * 3);
    for (let k = 0; k < nb; k++) { const r = rr(1.6, 2.6) * s, g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const f = rr(0.82, 1.15); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.8, p.getZ(i) * f); }
      g.translate(x + rr(-2, 2) * s, (3.6 + rr(0, 1.8)) * s, z + rr(-2, 2) * s); paint(g, pick(['#ffffff', '#e6f0dc', '#d2e3c2', '#f0f5e8'])); ch.leaf.push(g); }
  };
  const landmarks = [];
  for (const a of data.areas) {
    if (!a.p.some(inR)) continue;
    const xs = a.p.map(p => p[0]), zs = a.p.map(p => p[1]), cx = xs.reduce((s, v) => s + v, 0) / xs.length, cz = zs.reduce((s, v) => s + v, 0) / zs.length;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += O) for (let z = Math.min(...zs); z < Math.max(...zs); z += O) if (inPoly(x, z, a.p)) mark(x, z);
    const ch = chunk(cx, cz);
    if (a.k === 'plaza') {
      const g = extr(a.p, 0.18); paint(g, '#cfc8b6'); ch.acera.push(g);
      const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs));
      for (let k = 0; k < Math.min(26, area / 140); k++) { const x = rr(Math.min(...xs), Math.max(...xs)), z = rr(Math.min(...zs), Math.max(...zs)); if (inPoly(x, z, a.p)) treeAt(x, z, rr(1.1, 1.6)); }
      landmarks.push({ k: 'plaza', n: a.n, x: cx, z: cz });
    } else if (a.k === 'cancha') { const g = extr(a.p, 0.06); paint(g, '#3f7f5a'); ch.grass.push(g); }
    else {
      const h = a.h > 0 ? a.h : a.k === 'iglesia' ? 11 : a.k === 'colegio' ? 4.2 : rr(4, 7.5);
      const g = extr(a.p, h); paint(g, a.k === 'iglesia' ? '#f4f1ea' : a.k === 'colegio' ? '#e9d9a6' : pick(WALLS)); ch.facade.push(g);
      const r = extr(a.p, 0.2, h); paint(r, '#cfcac0'); ch.concrete.push(r);
      if (a.k === 'iglesia') { const t = box(4.5, 22, 4.5, 3, '#f4f1ea', cx, 11, cz); ch.facade.push(t); const top = new THREE.ConeGeometry(3.4, 5, 4); top.rotateY(Math.PI / 4); paint(top, '#b4472f'); top.translate(cx, 24.5, cz); ch.facade.push(top); }
      landmarks.push({ k: a.k, n: a.n, x: cx, z: cz });
    }
  }

  // ---------- aceras, casas, postes y cables a lo largo de cada calle ----------
  const SIDE = 2;
  for (const s of segs) {
    const ux = (s.bx - s.ax) / s.L, uz = (s.bz - s.az) / s.L, nx = -uz, nz = ux;
    const tA = (deg.get(s.ia) || 0) > 1 ? (nodeW.get(s.ia) || s.w) / 2 + 0.2 : 0, tB = (deg.get(s.ib) || 0) > 1 ? (nodeW.get(s.ib) || s.w) / 2 + 0.2 : 0;
    const mid = chunk((s.ax + s.bx) / 2, (s.az + s.bz) / 2);
    for (const side of [1, -1]) {
      // acera elevada con brocal (se corta en las esquinas)
      const g = ribbon(s, SIDE / 2, 0.16, 2.5, '#d6d1c4', tA, tB, side * (s.w / 2 + SIDE / 2)); if (g) mid.acera.push(g);
      const cb = ribbon(s, 0.11, 0.17, 1, R() < 0.25 ? '#e7b928' : '#bdb7aa', tA, tB, side * (s.w / 2 + 0.11)); if (cb) mid.acera.push(cb);
      // casas en fila
      const off = s.w / 2 + SIDE, rot = Math.atan2(-nx * side, -nz * side); // el frente mira a la calle
      let c = tA + 3;
      while (c < s.L - tB - 3) {
        let w = rr(7, 12); if (c + w > s.L - tB - 2) break;
        const d = rr(8.5, 12), m = c + w / 2;
        const fx = s.ax + ux * m + nx * side * off, fz = s.az + uz * m + nz * side * off;
        const bx = fx + nx * side * d, bz = fz + nz * side * d;
        // el lote no puede pisar otra calle ni otra casa
        let free = ok(fx + nx * side * 1.5, fz + nz * side * 1.5) && ok(bx - nx * side, bz - nz * side) && ok(fx + nx * side * d / 2 + ux * w / 2.4, fz + nz * side * d / 2 + uz * w / 2.4) && ok(fx + nx * side * d / 2 - ux * w / 2.4, fz + nz * side * d / 2 - uz * w / 2.4);
        if (free) for (const q of [[fx + nx * side * 1, fz + nz * side * 1], [bx, bz], [fx + nx * side * d / 2 + ux * w / 2, fz + nz * side * d / 2 + uz * w / 2], [fx + nx * side * d / 2 - ux * w / 2, fz + nz * side * d / 2 - uz * w / 2]]) { const nn = nearest(q[0], q[1]); if (nn.s && nn.s !== s && nn.d < SIDE + 0.5) { free = false; break; } }
        if (free && R() > 0.06) {
          for (let a = -w / 2; a <= w / 2; a += O) for (let b = 0; b <= d; b += O) mark(fx + ux * a + nx * side * b, fz + uz * a + nz * side * b);
          const lot = { x: fx, z: fz, rot, nx: -nx * side, nz: -nz * side, w, street: s.name, cx: fx - nx * side * (SIDE + 1.6), cz: fz - nz * side * (SIDE + 1.6) };
          const t = R();
          const ch = chunk(fx, fz);
          if (t < 0.045) { lot.type = 'tienda'; houseO(ch, lot, d, true); shops.push(lot); }
          else if (t < 0.24) { lot.type = 'muro'; wallO(ch, lot, d); }
          else { lot.type = 'casa'; houseO(ch, lot, d, false); }
          lots.push(lot);
        } else if (free && R() < 0.5) treeAt(fx + nx * side * rr(3, 6), fz + nz * side * rr(3, 6), rr(1, 1.5));
        c += w;
      }
      // postes con farol de un solo lado, cables entre ellos y acometidas a las casas
      if (side === 1) {
        let prev = null;
        for (let t0 = tA + rr(4, 12); t0 < s.L - tB - 2; t0 += rr(26, 34)) {
          const px = s.ax + ux * t0 + nx * (s.w / 2 + 0.6), pz = s.az + uz * t0 + nz * (s.w / 2 + 0.6), hP = rr(8.6, 9.4), ch = chunk(px, pz);
          const pole = new THREE.CylinderGeometry(0.11, 0.17, hP, 6); paint(pole, '#b9b5ac'); pole.translate(px, hP / 2, pz); ch.concrete.push(pole);
          const arm = box(0.07, 0.07, 1.9, 1, '#9a958c', 0, hP - 2.1, -0.9); arm.rotateY(Math.atan2(nx, nz)); arm.translate(px, 0, pz); ch.concrete.push(arm);
          const lx = px - nx * 1.8, lz = pz - nz * 1.8; ch.lamp.push(box(0.42, 0.12, 0.26, 1, '#ffffff', lx, hP - 2.18, lz)); lamps.push({ x: lx, y: hP - 2.3, z: lz });
          const tops = [-0.75, -0.3, 0.3, 0.75].map(o => new THREE.Vector3(px + nx * o, hP - 0.45, pz + nz * o)); tops.push(new THREE.Vector3(px, hP - 2.8, pz));
          if (prev) prev.forEach((p, k) => cat(p, tops[k], rr(0.45, 1.1)));
          for (let k = 0; k < 2; k++) if (R() < 0.5) cat(tops[4], new THREE.Vector3(px + ux * rr(-7, 7) + nx * (SIDE + 0.2), rr(3.0, 3.4), pz + uz * rr(-7, 7) + nz * (SIDE + 0.2)), rr(0.2, 0.5));
          prev = tops;
        }
      }
    }
    // huecos y parcheo sobre la calle
    const nh = Math.floor(s.L / 45 + R());
    for (let k = 0; k < nh; k++) {
      const t = rr(0.1, 0.9) * s.L, o = rr(-s.w / 2 + 1, s.w / 2 - 1), x = s.ax + ux * t + nx * o, z = s.az + uz * t + nz * o;
      const isHole = R() < 0.45, r = isHole ? rr(0.35, 0.8) : rr(0.8, 2.2), g = new THREE.CircleGeometry(r, 9), p = g.attributes.position;
      for (let i = 1; i < p.count; i++) { const f = rr(0.7, 1.25); p.setXY(i, p.getX(i) * f, p.getY(i) * f * rr(0.6, 1)); }
      g.rotateX(-Math.PI / 2); g.rotateY(rr(0, 6.28)); g.translate(x, isHole ? 0.032 : 0.028, z); paint(g, isHole ? '#1d1c1a' : pick(['#8f8b83', '#77736b', '#a39d92']));
      (isHole ? chunk(x, z).decal : chunk(x, z).patch).push(g); if (isHole) holes.push({ x, z, r });
    }
  }
  function cat(a, b, sag) { const n = 12; for (let k = 0; k < n; k++) for (const t of [k / n, (k + 1) / n]) wires.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * (1 - (2 * t - 1) ** 2), a.z + (b.z - a.z) * t); }

  // casa típica: friso, zócalo de color, platabanda, puerta, ventanas con reja, a veces techito de zinc
  function houseO(ch, lot, d, shop) {
    const { w } = lot, two = !shop && R() < 0.22, h = two ? rr(5.8, 6.6) : rr(3.1, 3.7), col = pick(WALLS), band = pick(BANDS);
    const F = [box(w - 0.1, h, d, 3, col, 0, h / 2, -d / 2), box(w - 0.04, 0.9, 0.06, 1.5, band, 0, 0.45, 0.03), box(w + 0.3, 0.2, d + 0.6, 3, '#cfcac0', 0, h + 0.1, -d / 2 + 0.3)];
    const Pt = [], Gl = [], Rj = [], Zn = [];
    const doorX = rr(-w / 2 + 1.2, w / 2 - 1.2);
    if (shop) { Pt.push(box(Math.min(w - 2, 4.2), 2.5, 0.06, 2.5, '#9aa0a3', 0, 1.25, 0.04)); Zn.push(box(w + 0.2, 0.06, 1.8, 2, '#7b8a8f', 0, 2.85, 0.9)); }
    else {
      Pt.push(box(1.0, 2.15, 0.05, 2.2, pick(['#6b4a2b', '#4a5560', '#7d2f2f', '#2f4f3f']), doorX, 1.075, 0.03));
      for (const wx of [-w / 4, w / 4]) { if (Math.abs(wx - doorX) < 1.4) continue;
        Gl.push(box(1.3, 1.1, 0.04, 1, '#1d262b', wx, 1.65, 0.03)); Rj.push(box(1.45, 1.25, 0.02, 1.45, '#2b2b2b', wx, 1.65, 0.07));
        if (two) { Gl.push(box(1.3, 1.1, 0.04, 1, '#1d262b', wx, 4.6, 0.03)); Rj.push(box(1.45, 1.25, 0.02, 1.45, '#2b2b2b', wx, 4.6, 0.07)); } }
      if (R() < 0.3) { const ew = rr(3, Math.min(w - 0.5, 6)), ex = rr(-w / 2 + ew / 2, w / 2 - ew / 2);
        Zn.push(box(ew, 0.05, 1.7, 2, '#a7adb0', ex, 2.6, 0.85)); F.push(box(0.12, 2.6, 0.12, 1, '#e8e4dc', ex - ew / 2 + 0.1, 1.3, 1.6), box(0.12, 2.6, 0.12, 1, '#e8e4dc', ex + ew / 2 - 0.1, 1.3, 1.6)); }
    }
    for (const [arr, dst] of [[F, ch.facade], [Pt, ch.porton], [Gl, ch.glass], [Rj, ch.reja], [Zn, ch.zinc]]) for (const g of arr) dst.push(place(g, lot.x, lot.z, lot.rot));
    lot.h = h;
  }
  function wallO(ch, lot, d) {
    const { w } = lot;
    ch.facade.push(place(box(w - 0.05, 2.4, 0.25, 3, pick(WALLS), 0, 1.2, -0.12), lot.x, lot.z, lot.rot), place(box(w - 4, 3.3, d - 5, 3, pick(WALLS), 0, 1.65, -d / 2 - 1.5), lot.x, lot.z, lot.rot),
      place(box(w - 3.7, 0.18, d - 4.6, 3, '#cfcac0', 0, 3.38, -d / 2 - 1.5), lot.x, lot.z, lot.rot));
    const gw = Math.min(w - 1.5, 4.2); ch.porton.push(place(box(gw, 2.2, 0.07, 2.2, '#8a5a44', rr(-w / 2 + gw / 2 + 0.3, w / 2 - gw / 2 - 0.3), 1.1, 0.03), lot.x, lot.z, lot.rot));
    lot.h = 2.4;
  }

  // ---------- letreros para patrocinadores ----------
  const signMat = new THREE.MeshBasicMaterial({ map: signTexture('TU TIENDA AQUÍ', 'Patrocina el juego MachiGo'), toneMapped: false });
  shops.forEach((s, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), signMat); m.position.set(s.x - s.nx * -0.12, 3.25, s.z - s.nz * -0.12); m.rotation.y = s.rot; scene.add(m); s.name = (s.street ? s.street.replace(/^(Calle|Avenida)\s*/i, '') + ' · ' : '') + 'Tienda ' + (k + 1); });

  // ---------- mallas finales por cuadro ----------
  const mats = {
    road: new THREE.MeshStandardMaterial({ map: T.asfalto, vertexColors: true, roughness: 0.92, metalness: 0 }),
    facade: new THREE.MeshStandardMaterial({ map: T.friso, vertexColors: true, roughness: 0.96 }),
    porton: new THREE.MeshStandardMaterial({ map: T.porton, vertexColors: true, roughness: 0.7, metalness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.4 }),
    reja: new THREE.MeshStandardMaterial({ map: rejaTexture(), vertexColors: true, alphaTest: 0.5, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide }),
    acera: new THREE.MeshStandardMaterial({ map: T.acera, vertexColors: true, roughness: 0.97 }),
    concrete: new THREE.MeshStandardMaterial({ map: T.acera, vertexColors: true, roughness: 0.9 }),
    zinc: new THREE.MeshStandardMaterial({ map: T.porton, vertexColors: true, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }),
    lamp: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffd9a0, emissiveIntensity: 0 }),
    trunk: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    leaf: new THREE.MeshStandardMaterial({ map: T.hojas, vertexColors: true, roughness: 1 }),
    grass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    decal: new THREE.MeshStandardMaterial({ map: T.acera, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }),
    patch: new THREE.MeshStandardMaterial({ map: T.acera, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }),
  };
  // menos materiales = menos llamadas de dibujo (lo que más traba al teléfono)
  for (const ch of chunks.values()) { ch.facade.push(...ch.glass); ch.glass = []; ch.porton.push(...ch.zinc); ch.zinc = []; ch.concrete.push(...ch.trunk); ch.trunk = []; ch.acera.push(...ch.grass); ch.grass = []; ch.decal.push(...ch.patch); ch.patch = []; }
  let tris = 0; const chunkMeshes = [];
  for (const [ck, ch] of chunks) for (const k in ch) if (ch[k].length) {
    const geo = mergeGeometries(ch[k].map(g => g.index ? g.toNonIndexed() : g), false); ch[k].forEach(g => g.dispose());
    if (!geo) continue; geo.computeBoundingSphere(); tris += geo.attributes.position.count / 3;
    const m = new THREE.Mesh(geo, mats[k]); m.castShadow = k === 'facade'; m.receiveShadow = k !== 'lamp'; scene.add(m);
    chunkMeshes.push({ m, x: geo.boundingSphere.center.x, z: geo.boundingSphere.center.z, r: geo.boundingSphere.radius });
  }
  const wireGeo = new THREE.BufferGeometry(); wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x141414 })));
  // charcos de luz y halos de los faroles
  const glow = glowTexture(), poolG = [];
  for (const l of lamps) { const g = new THREE.PlaneGeometry(13, 13); g.rotateX(-Math.PI / 2); g.translate(l.x, 0.04, l.z); poolG.push(g); }
  const poolMat = new THREE.MeshBasicMaterial({ map: glow, color: 0xffc77a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  if (poolG.length) scene.add(new THREE.Mesh(merge(poolG), poolMat));
  // halos de los faroles: un solo dibujo para todos (antes eran 700 sprites sueltos)
  const haloMat = new THREE.PointsMaterial({ map: glow, color: 0xffd9a0, size: 3.2, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(l => [l.x, l.y, l.z]), 3)); scene.add(new THREE.Points(hg, haloMat));

  function setMode(mode) {
    const night = mode === 'noche', rain = mode === 'lluvia';
    mats.lamp.emissiveIntensity = night ? 2.2 : rain ? 0.6 : 0; poolMat.opacity = night ? 0.7 : rain ? 0.15 : 0; haloMat.opacity = night ? 0.85 : rain ? 0.3 : 0;
    mats.road.roughness = rain ? 0.32 : 0.92; mats.road.metalness = rain ? 0.15 : 0; mats.road.color.set(rain ? 0xa8a8a8 : 0xffffff);
    mats.acera.roughness = rain ? 0.55 : 0.97;
  }
  // la moto va por la calle y puede subirse un poco a la acera; no atraviesa casas
  function collide(P, onHit) {
    const n = nearest(P.x, P.z); if (!n.s) return;
    const lim = SIDE - 0.4; if (n.d <= lim) return;
    const dx = P.x - n.px, dz = P.z - n.pz, d = Math.hypot(dx, dz) || 1, r = n.s.w / 2 + lim;
    P.x = n.px + dx / d * r; P.z = n.pz + dz / d * r; onHit && onHit();
  }
  // un punto cualquiera sobre una calle (para perros y carros)
  const longSegs = segs.filter(s => s.L > 20);
  function streetPoint() { const s = pick(longSegs), t = rr(0.1, 0.9), o = rr(-s.w / 2 + 1, s.w / 2 - 1), ux = (s.bx - s.ax) / s.L, uz = (s.bz - s.az) / s.L;
    return [s.ax + (s.bx - s.ax) * t - uz * o, s.az + (s.bz - s.az) * t + ux * o]; }
  // rutas de carros: calles largas, ida y vuelta por su carril
  const carRoutes = data.ways.filter(w => w.p.length > 3).map(w => w.p.map(i => N[i]).filter(inR)).filter(p => p.length > 3).sort((a, b) => b.length - a.length).slice(0, 10);
  // arranque: la calle más cerca de la plaza
  let st = { d: 1e9 }; for (const [ox, oz] of [[70, 0], [0, 70], [-70, 0], [0, -70], [0, 0]]) { const q = nearest(C[0] + ox, C[1] + oz); if (q.s && q.s.L > 40 && q.d < 15) { st = q; break; } } if (!st.s) st = nearest(C[0] + 0.1, C[1] + 0.1); const sAng = st.s ? Math.atan2(st.s.bx - st.s.ax, st.s.bz - st.s.az) : 0;
  const start = st.s ? { x: st.px, z: st.pz, h: sAng } : { x: C[0], z: C[1], h: 0 };
  console.info('Machiques', { calles: segs.length, casas: lots.length, tiendas: shops.length, faroles: lamps.length, cuadros: chunks.size, triangulos: Math.round(tris) });
  // solo se dibuja lo cercano; lo lejano lo tapa la neblina
  let drawDist = quality === 'alta' ? 330 : 230, cullT = 0;
  function cull(x, z, dt) { cullT -= dt; if (cullT > 0) return; cullT = 0.25; for (const c of chunkMeshes) c.m.visible = Math.hypot(c.x - x, c.z - z) - c.r < drawDist; }
  const setDraw = d => { drawDist = d; cullT = 0; };
  return { osm: true, cull, setDraw, drawDist: () => drawDist, lots, shops, lamps, holes, solids: [], setMode, mats, collide, nearest, streetPoint, carRoutes, start, center: C, segs, landmarks, radius };
}
