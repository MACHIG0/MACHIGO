// MachiGo: Última Entrega · prototipo 1.
// Mundo abierto pequeño (centro), moto con conductor MachiGo, misiones de recoger y entregar,
// atardecer (por defecto), noche, día y lluvia; tráfico, perros, huecos; cámara de persecución (por defecto) y primera persona.
// Dentro de MachiGo se abre en un iframe: escucha {type:'machigo:driver_arrived'} y {type:'machigo:eta', text}.
import * as THREE from 'three';
import { buildWorld, buildOSM, W, rng } from './world.js';
import { buildMoto, buildCar, buildDog } from './moto.js';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../vendor/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from '../vendor/jsm/postprocessing/OutputPass.js';

const $ = s => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const R = rng(Date.now() & 0xffff);

// ---------- Render ----------
const dpr = Math.min(window.devicePixelRatio || 1, 2);
const MOBILE = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
let quality = qs.get('q') || (MOBILE ? 'media' : 'alta');
const renderer = new THREE.WebGLRenderer({ antialias: dpr < 2, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(dpr, quality === 'alta' ? 1.75 : 1));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = quality === 'alta'; // en teléfono las sombras cuestan mucho renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('#stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 420);
// Post-proceso tipo cámara: brillo en luces (bloom), viñeta, grano y un toque de color de cine
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.5, 0.55, 0.82); composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, vig: { value: 0.35 }, grain: { value: 0.035 }, spd: { value: 0 }, warm: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float t, vig, grain, spd, warm; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + t) * 43758.5453); }
    void main(){ vec2 dir = (vUv - vec2(.5, .55)); float edge = smoothstep(.12, .6, length(dir));
      vec3 c = vec3(0.); for (int i = 0; i < 6; i++) c += texture2D(tDiffuse, vUv - dir * spd * edge * float(i) * .012).rgb; c /= 6.; // desenfoque de velocidad en los bordes
      c = mix(c, c * vec3(1.10, 0.98, 0.84) + vec3(.03, .012, 0.) , warm);  // tono dorado de atardecer
      c = mix(vec3(dot(c, vec3(.299,.587,.114))), c, 1.08);              // saturación
      c = c * vec3(1.02, 1.0, 0.97) + vec3(-0.01, 0.0, 0.015) * (1.0 - c); // sombras frías, luces cálidas
      float d = distance(vUv, vec2(.5)); c *= 1.0 - vig * smoothstep(.35, .85, d);
      c += (h(vUv * 900.) - .5) * grain;
      gl_FragColor = vec4(c, 1.); }` });
composer.addPass(grade);
const usePost = () => quality === 'alta'; // bloom y filtro de cine solo en computadora
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

// Mapa: calles reales de Machiques (OpenStreetMap). ?mapa=grid vuelve a la ciudad de prueba.
const OSM = qs.get('mapa') !== 'grid';
const world = OSM ? buildOSM(scene, quality, await (await fetch('assets/data/machiques.json')).json(), +(qs.get('radio') || 560)) : buildWorld(scene, quality);
const hemi = new THREE.HemisphereLight(0xbfd4e6, 0x3a3428, 1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 }); sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// Reflejos (para el asfalto mojado): un cielo con degradado convertido en mapa de entorno
const pmrem = new THREE.PMREMGenerator(renderer);
function envFrom(top, bottom) {
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 24, 12), c = [], p = g.attributes.position, a = new THREE.Color(top), b = new THREE.Color(bottom);
  for (let i = 0; i < p.count; i++) { const t = THREE.MathUtils.clamp(p.getY(i) / 10 * 0.5 + 0.5, 0, 1); const k = a.clone().lerp(b, 1 - t); c.push(k.r, k.g, k.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  return pmrem.fromScene(s, 0.02).texture;
}

// Luces reales solo en los 4 faroles más cercanos (los demás usan el charco de luz pintado)
const lampLights = (quality === 'alta' ? [0, 1, 2, 3] : [0, 1]).map(() => { const l = new THREE.PointLight(0xffc47a, 0, 22, 1.5); scene.add(l); return l; });
let lampT = 0;
function updateLamps(dt) { lampT -= dt; if (lampT > 0) return; lampT = 0.4;
  const near = world.lamps.map(l => [Math.hypot(l.x - P.x, l.z - P.z), l]).sort((a, b) => a[0] - b[0]).slice(0, lampLights.length);
  near.forEach(([, l], i) => lampLights[i].position.set(l.x, l.y - 0.2, l.z)); }

// ---------- Jugador ----------
const moto = buildMoto(); scene.add(moto.root);
const head = new THREE.SpotLight(0xfff1d6, 0, 60, 0.5, 0.5, 1.1); head.position.set(0, 1.0, 0.85); moto.root.add(head);
const headT = new THREE.Object3D(); headT.position.set(0, 0, 14); moto.root.add(headT); head.target = headT;
const tailGlow = new THREE.PointLight(0xff2a10, 0, 4, 2); tailGlow.position.set(0, 0.8, -1.1); moto.root.add(tailGlow);
const blob = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false }));
blob.rotation.x = -Math.PI / 2; blob.scale.set(0.6, 1.5, 1); blob.position.y = 0.02; scene.add(blob);

const P = { x: OSM ? world.start.x : W.PX * 1, z: OSM ? world.start.z : W.PZ * 1 + 2, h: OSM ? world.start.h : Math.PI / 2, v: 0, steer: 0, lean: 0, bumpT: 0, shake: 0 };
const MAXV = 20; // m/s ≈ 72 km/h

// ---------- Tráfico y perros ----------
const cars = [];
const ring = (i, j, lane) => { const x0 = i * W.PX + W.SW / 2, z0 = j * W.PZ + W.SW / 2; const o = W.SW / 2 - lane; return [[x0 - o, z0 - o], [x0 + W.BW + o, z0 - o], [x0 + W.BW + o, z0 + W.BD + o], [x0 - o, z0 + W.BD + o]]; };
// recorrido cerrado: en la ciudad real, una calle larga de ida y su vuelta por el otro carril
const loopOf = line => { const off = (pts, o) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / L * o, p[1] + (b[0] - a[0]) / L * o]; });
  return off(line, 2).concat(off(line.slice().reverse(), 2)); };
const carColors = [0xf2f2f2, 0x9b1c1c, 0x8a9096, 0x2b4a6b, 0xd9c9a3, 0x1f2937, 0xe5e7eb, 0x7c2d12];
const carPaths = OSM ? world.carRoutes.slice(0, 8).map(loopOf) : [[0, 0], [2, 1], [1, 2], [3, 0], [0, 2]].map(([i, j]) => ring(i, j, 3.2));
carPaths.forEach((pts, k) => {
  const g = buildCar(carColors[k % carColors.length]); scene.add(g); const L = [];
  let tot = 0; for (let n = 0; n < pts.length; n++) { const a = pts[n], b = pts[(n + 1) % pts.length]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]); L.push(d); tot += d; }
  cars.push({ g, pts, L, tot, s: R() * tot, v: 7 + R() * 3, dir: OSM ? 1 : k % 2 ? 1 : -1, x: 0, z: 0, h: 0 });
});
const dogs = [];
const streetPoint = OSM ? world.streetPoint : () => R() < 0.5 ? [R() * W.SIZEX, Math.round(R() * W.NZ) * W.PZ + (R() - 0.5) * 7] : [Math.round(R() * W.NX) * W.PX + (R() - 0.5) * 7, R() * W.SIZEZ];
for (let k = 0; k < (OSM ? 14 : 5); k++) { const g = buildDog(); scene.add(g); const p = OSM ? streetPoint() : [W.PX * (1 + (k % 3)), W.PZ * (k % 2 ? 1 : 2) + (R() - 0.5) * 6]; dogs.push({ g, x: p[0], z: p[1], tx: 0, tz: 0, wait: R() * 3, t: R() * 9 }); }

// ---------- Misiones ----------
const beacon = new THREE.Group();
const bcol = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 40, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
bcol.position.y = 20; beacon.add(bcol);
const bring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.8, 40), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
bring.rotation.x = -Math.PI / 2; bring.position.y = 0.05; beacon.add(bring); scene.add(beacon);
const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.75, 4), new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false, transparent: true, opacity: 0.95 }));
arrow.rotation.x = Math.PI / 2; const arrowPivot = new THREE.Group(); arrowPivot.add(arrow); arrow.position.z = 0.6; scene.add(arrowPivot); arrow.renderOrder = 10;

const G = { state: 'pickup', shop: null, lot: null, t: 0, score: 0, done: 0, target: { x: 0, z: 0 }, paused: false, started: false, crashT: 0 };
const curbPoint = l => l.cx !== undefined ? { x: l.cx, z: l.cz } : ({ x: l.x + l.nx * (W.SIDE + 2.2), z: l.z + l.nz * (W.SIDE + 2.2) });
function newOrder() {
  G.state = 'pickup';
  const shops = world.shops.slice().sort((a, b) => dist(curbPoint(a)) - dist(curbPoint(b)));
  G.shop = shops[Math.min(shops.length - 1, Math.floor(R() * 2))];
  G.target = curbPoint(G.shop); moto.cargo.visible = false;
  hud.order(`📦 Nuevo pedido: recoge en <b>${G.shop.name}</b>`, 'Sigue la flecha amarilla');
}
function pickedUp() {
  const homes = world.lots.filter(l => l.type === 'casa' && dist(curbPoint(l)) > (OSM ? 120 : 70) && dist(curbPoint(l)) < (OSM ? 420 : 190));
  G.lot = homes[Math.floor(R() * homes.length)] || world.lots[0];
  G.target = curbPoint(G.lot); G.state = 'deliver'; moto.cargo.visible = cam === 'tercera';
  G.t = Math.round(dist(G.target) / 9 + 22);
  sfx.ding(); hud.toast('¡Pedido en la caja! Llévalo antes de que se enfríe 🔥');
  hud.order('🏠 Lleva el pedido a la casa marcada', G.lot.street ? G.lot.street : '');
}
function delivered() {
  const bonus = Math.max(0, Math.round(G.t)) * 10, tip = G.crashT > 0 ? 0 : 50;
  G.score += 100 + bonus + tip; G.done++;
  sfx.ding(); hud.toast(`✅ ¡Entregado! +${100 + bonus}${tip ? ` · propina +${tip}` : ''}`);
  setTimeout(newOrder, 1200); G.state = 'wait';
}
const dist = p => Math.hypot(p.x - P.x, p.z - P.z);

// ---------- Cielo (degradado con sol) ----------
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0.6, 0.12, 0.8).normalize() }, sunAmt: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({ uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform vec3 top, hor, sunC, sunDir; uniform float sunAmt; varying vec3 vD;
    void main(){ float y = max(vD.y, 0.); vec3 c = mix(hor, top, pow(y, .55));
      float s = max(dot(normalize(vD), sunDir), 0.); c += sunC * (pow(s, 6.) * .55 + pow(s, 600.) * 6.) * sunAmt;
      c = mix(c, hor * .6, smoothstep(0., -.15, vD.y)); gl_FragColor = vec4(c, 1.); }` }));
sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

// ---------- Clima ----------
let mode = qs.get('modo') || 'tarde';
const rainN = 1400, rainGeo = new THREE.BufferGeometry(), rainPos = new Float32Array(rainN * 6);
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.45 }));
rain.frustumCulled = false; scene.add(rain);
for (let i = 0; i < rainN; i++) { const x = (R() - 0.5) * 50, y = R() * 22, z = (R() - 0.5) * 50; rainPos.set([x, y, z, x, y - 0.6, z], i * 6); }
function setMode(m) {
  mode = m; world.setMode(m);
  const night = m === 'noche', wet = m === 'lluvia', dusk = m === 'tarde';
  // cielo: arriba, horizonte, color del sol
  const SK = { noche: [0x02040a, 0x0b1220, 0x000000], dia: [0x7f9bb8, 0xd3dbe2, 0xffffff], lluvia: [0x6c747c, 0x9aa2aa, 0x000000], tarde: [0x2f4a78, 0xf2a35e, 0xffb067] }[m];
  skyU.top.value.set(SK[0]); skyU.hor.value.set(SK[1]); skyU.sunC.value.set(SK[2]); skyU.sunAmt.value = dusk ? 1 : m === 'dia' ? 0.25 : 0;
  scene.background = new THREE.Color(SK[1]);
  scene.fog = new THREE.FogExp2(night ? 0x0b1018 : dusk ? 0xd59a6a : SK[1], night ? 0.022 : wet ? 0.028 : dusk ? 0.0105 : 0.0095);
  hemi.color.set(night ? 0x3a4a66 : wet ? 0xa8b4c0 : dusk ? 0x8fa6d6 : 0xdfe8f0); hemi.groundColor.set(night ? 0x0d0c0a : dusk ? 0x5a3c26 : 0x4a4236);
  hemi.intensity = night ? 0.55 : wet ? 1.1 : dusk ? 0.9 : 1.6;
  sun.intensity = night ? 0.12 : wet ? 0.35 : dusk ? 2.6 : 1.5; sun.color.set(night ? 0x8fa4d0 : dusk ? 0xffa45c : 0xfff3e0);
  sun.castShadow = !night && !wet && quality === 'alta';
  head.intensity = night ? 320 : wet ? 90 : dusk ? 40 : 0; tailGlow.intensity = night ? 0.5 : wet ? 0.3 : dusk ? 0.2 : 0;
  lampLights.forEach(l => l.intensity = night ? 55 : wet ? 12 : 0);
  renderer.toneMappingExposure = night ? 1.35 : wet ? 0.95 : dusk ? 1.05 : 1.0;
  bloom.strength = night ? 0.55 : wet ? 0.35 : dusk ? 0.35 : 0.2; bloom.threshold = night ? 1.6 : dusk ? 0.95 : 1.1; bloom.radius = dusk ? 0.6 : 0.45;
  grade.uniforms.warm.value = dusk ? 0.55 : 0;
  scene.environment = envFrom(night ? 0x0a1020 : wet ? 0x9aa3ad : dusk ? 0x6f86b8 : 0xdde6ee, night ? 0x050505 : dusk ? 0x7a4a2a : 0x4a4740);
  scene.environmentIntensity = night ? 0.5 : 0.8;
  rain.visible = wet; sfx.weather(m);
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
}

// ---------- Controles ----------
const K = { gas: 0, brake: 0, left: 0, right: 0 };
const keymap = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
addEventListener('keydown', e => { if (keymap[e.code]) { K[keymap[e.code]] = 1; e.preventDefault(); } if (e.code === 'KeyH') sfx.horn(); if (e.code === 'KeyC') toggleCam(); });
addEventListener('keyup', e => { if (keymap[e.code]) K[keymap[e.code]] = 0; });
document.querySelectorAll('[data-k]').forEach(b => {
  const k = b.dataset.k, on = e => { e.preventDefault(); K[k] = 1; b.classList.add('down'); }, off = e => { e.preventDefault(); K[k] = 0; b.classList.remove('down'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
});
let cam = qs.get('cam') === '1' ? 'primera' : 'tercera';
function applyCam() { const fpv = cam === 'primera'; moto.rider.visible = !fpv; moto.fp.visible = fpv; moto.steer.visible = !fpv; moto.cargo.visible = !fpv && G.state === 'deliver'; camera.fov = fpv ? 88 : 62; camera.near = fpv ? 0.03 : 0.08; camera.updateProjectionMatrix(); $('#bcam').textContent = fpv ? '🎥 3ª' : '👀 1ª'; $('#nav').hidden = !fpv; document.querySelector('.dash').hidden = fpv; }
function toggleCam() { cam = cam === 'tercera' ? 'primera' : 'tercera'; applyCam(); }
$('#bcam').onclick = toggleCam; $('#bhorn').onclick = () => sfx.horn();
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
$('#bpause').onclick = () => pause(!G.paused);

// ---------- Sonido (sintetizado, original) ----------
const sfx = (() => {
  let ctx = null, eng = null, rainG = null, crick = 0;
  const noise = () => { const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s; };
  function start() {
    if (ctx) return; ctx = new (window.AudioContext || window.webkitAudioContext)();
    // motor: grabación real de una moto (dklon, CC-BY-SA 3.0; ver assets/audio/CREDITOS.txt) en bucle
    const load = async u => ctx.decodeAudioData(await (await fetch(u)).arrayBuffer());
    Promise.all([load('assets/audio/motor-loop.mp3'), load('assets/audio/motor-acelerada.mp3')]).then(([loop, rev]) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = loop; src.loop = true;
      f.type = 'lowpass'; f.frequency.value = 5200; g.gain.value = 0; src.connect(f).connect(g).connect(ctx.destination); src.start();
      const wb = noise(), bp = ctx.createBiquadFilter(), wg = ctx.createGain(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.6; wg.gain.value = 0;
      wb.connect(bp).connect(wg).connect(ctx.destination); wb.start();
      eng = { src, g, rev, wg, lastRev: -9 };
    }).catch(() => { /* sin sonido de motor */ });
    const n = noise(), bp = ctx.createBiquadFilter(); bp.type = 'highpass'; bp.frequency.value = 1200; rainG = ctx.createGain(); rainG.gain.value = 0;
    n.connect(bp); bp.connect(rainG); rainG.connect(ctx.destination); n.start();
    weather(mode);
  }
  // marchas: dentro de cada cambio las revoluciones suben y al cambiar bajan de golpe
  const GEARS = [0, 15, 28, 42, 56, 99], M = { gear: 0, rpm: 0, last: 0 };
  function engine(v, thr) {
    const kmh = v * 3.6; let gr = 1; while (gr < 5 && kmh >= GEARS[gr]) gr++; if (kmh < 1.5) gr = 0;
    const lo = GEARS[gr - 1] ?? 0, hi = GEARS[gr] ?? 15, rpm = gr === 0 ? 0.12 : 0.22 + 0.78 * Math.min(1, (kmh - lo) / (hi - lo));
    if (eng && gr > M.last && M.last > 0) shift();
    if (eng && thr && kmh < 8 && ctx.currentTime - eng.lastRev > 4) { eng.lastRev = ctx.currentTime; const b = ctx.createBufferSource(), g = ctx.createGain(); b.buffer = eng.rev; g.gain.value = 0.45; b.connect(g).connect(ctx.destination); b.start(); }
    M.last = gr; M.gear = gr; M.rpm += (rpm + (thr && gr === 0 ? 0.25 : 0) - M.rpm) * 0.25;
    if (!eng) return; const t = ctx.currentTime;
    eng.src.playbackRate.setTargetAtTime(0.72 + M.rpm * 1.15 + M.gear * 0.04, t, 0.06);
    eng.g.gain.setTargetAtTime(G.paused ? 0 : 0.3 + M.rpm * 0.4 + (thr ? 0.1 : 0), t, 0.1);
    eng.wg.gain.setTargetAtTime(G.paused ? 0 : Math.max(0, v - 6) * 0.008, t, 0.3);
  }
  function shift() { const t = ctx.currentTime, o = ctx.createOscillator(), gn = ctx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.06);
    gn.gain.setValueAtTime(0.06, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.08); o.connect(gn).connect(ctx.destination); o.start(t); o.stop(t + 0.1); }
  function beep(freq, dur, type = 'square', vol = 0.12, when = 0) { if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = freq; g.gain.value = vol; g.gain.setTargetAtTime(0, ctx.currentTime + when + dur * 0.7, 0.03); o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + when); o.stop(ctx.currentTime + when + dur + 0.2); }
  function weather(m) { if (!rainG) return; rainG.gain.setTargetAtTime(m === 'lluvia' ? 0.09 : 0, ctx.currentTime, 0.4); }
  function tick(dt) { if (!ctx || mode !== 'noche' || G.paused) return; crick -= dt; if (crick < 0) { crick = 0.9 + Math.random() * 2.5; for (let i = 0; i < 3; i++) beep(4200 + Math.random() * 300, 0.03, 'sine', 0.012, i * 0.07); } }
  return { start, engine, weather, tick, gear: () => M.gear,
    horn: () => { beep(415, 0.35, 'square', 0.09); beep(523, 0.35, 'square', 0.07); },
    ding: () => { beep(880, 0.12, 'sine', 0.15); beep(1320, 0.2, 'sine', 0.12, 0.1); },
    bump: () => beep(70, 0.12, 'triangle', 0.25),
    crash: () => { beep(90, 0.3, 'sawtooth', 0.2); beep(60, 0.4, 'square', 0.15, 0.05); },
    bark: () => { beep(520, 0.08, 'sawtooth', 0.08); beep(480, 0.08, 'sawtooth', 0.08, 0.14); },
    pause: p => { if (ctx) p ? ctx.suspend() : ctx.resume(); } };
})();

// ---------- HUD ----------
const hud = (() => {
  const mm = $('#minimap'), mx = mm.getContext('2d'), base = document.createElement('canvas');
  if (OSM) { mm.width = mm.height = 150; } // radar: calles alrededor de la moto (300 m)
  const S = 150 / Math.max(W.SIZEX, W.SIZEZ) * 0.95; base.width = 150; base.height = Math.round(W.SIZEZ * S + 12); if (!OSM) mm.height = base.height;
  const bx = base.getContext('2d'); bx.fillStyle = 'rgba(10,14,18,.85)'; bx.fillRect(0, 0, base.width, base.height);
  bx.fillStyle = '#2d3a35'; for (let i = 0; i < W.NX; i++) for (let j = 0; j < W.NZ; j++) bx.fillRect(6 + (i * W.PX + W.SW / 2) * S, 6 + (j * W.PZ + W.SW / 2) * S, W.BW * S, W.BD * S);
  const toMM = (x, z) => [6 + x * S, 6 + z * S];
  let toastT = 0;
  const RS = 150 / 300; // 300 m de lado
  function radar() {
    mx.fillStyle = 'rgba(10,14,18,.88)'; mx.fillRect(0, 0, 150, 150);
    mx.save(); mx.translate(75, 75); mx.rotate(P.h + Math.PI); mx.scale(RS, RS); mx.translate(-P.x, -P.z);
    mx.strokeStyle = '#3a4a44'; mx.lineCap = 'round';
    for (const s of world.segs) { if (Math.abs(s.ax - P.x) > 260 && Math.abs(s.bx - P.x) > 260 || Math.abs(s.az - P.z) > 260 && Math.abs(s.bz - P.z) > 260) continue; mx.lineWidth = s.w + 2; mx.beginPath(); mx.moveTo(s.ax, s.az); mx.lineTo(s.bx, s.bz); mx.stroke(); }
    mx.fillStyle = '#e5e7eb'; for (const c of cars) mx.fillRect(c.x - 3, c.z - 3, 6, 6);
    mx.restore();
    // objetivo (si queda fuera, se pega al borde)
    const dx = G.target.x - P.x, dz = G.target.z - P.z, a = -P.h - Math.PI, rx = (dx * Math.cos(a) - dz * Math.sin(a)) * RS, rz = (dx * Math.sin(a) + dz * Math.cos(a)) * RS;
    const k = Math.min(1, 68 / Math.max(Math.abs(rx), Math.abs(rz), 1));
    mx.fillStyle = G.state === 'pickup' ? '#34d399' : '#fbbf24'; mx.beginPath(); mx.arc(75 + rx * k, 75 + rz * k, 5, 0, 7); mx.fill();
    mx.fillStyle = '#fbbf24'; mx.beginPath(); mx.moveTo(75, 68); mx.lineTo(80, 80); mx.lineTo(75, 77); mx.lineTo(70, 80); mx.fill();
  }
  return {
    order(a, b) { $('#order').innerHTML = `<b>${a}</b>${b ? `<small>${b}</small>` : ''}`; },
    toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600); },
    frame() {
      if (OSM) { radar(); return this.rest(); }
      mx.drawImage(base, 0, 0);
      const [tx, tz] = toMM(G.target.x, G.target.z); mx.fillStyle = G.state === 'pickup' ? '#34d399' : '#fbbf24'; mx.beginPath(); mx.arc(tx, tz, 5, 0, 7); mx.fill();
      mx.fillStyle = '#e5e7eb'; for (const c of cars) { const [cx, cz] = toMM(c.x, c.z); mx.fillRect(cx - 1.5, cz - 1.5, 3, 3); }
      const [px, pz] = toMM(P.x, P.z); mx.save(); mx.translate(px, pz); mx.rotate(-P.h + Math.PI); mx.fillStyle = '#fbbf24'; mx.beginPath(); mx.moveTo(0, -7); mx.lineTo(5, 5); mx.lineTo(0, 2); mx.lineTo(-5, 5); mx.fill(); mx.restore();
      this.rest();
    },
    rest() {
      $('#kmh').textContent = Math.round(Math.abs(P.v) * 3.6);
      $('#gear').textContent = sfx.gear() || 'N';
      $('#score').textContent = G.score;
      const tEl = $('#timer');
      if (G.state === 'deliver') { tEl.textContent = '⏱ ' + Math.max(0, Math.ceil(G.t)) + ' s'; tEl.classList.toggle('late', G.t < 10); tEl.hidden = false; } else tEl.hidden = true;
      $('#dist').textContent = Math.round(dist(G.target)) + ' m';
    },
  };
})();

// ---------- Pausa e integración con MachiGo ----------
function pause(p, why) {
  G.paused = p; sfx.pause(p); $('#pause').hidden = !p;
  if (why) { $('#pause h2').textContent = why.title; $('#pause p').textContent = why.text; $('#bback').hidden = !why.back; }
  else { $('#pause h2').textContent = 'Pausa'; $('#pause p').textContent = 'Toca Seguir para volver a manejar.'; $('#bback').hidden = true; }
}
$('#bresume').onclick = () => pause(false);
$('#bback').onclick = () => { try { parent.postMessage({ type: 'machigo:close' }, '*'); } catch (e) { /* fuera de la app */ } pause(false); };
addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'machigo:driver_arrived') { navigator.vibrate && navigator.vibrate([200, 100, 200]); sfx.horn(); pause(true, { title: '🏍️ ¡Tu conductor llegó!', text: 'Sal a buscarlo. Tu partida queda guardada para la próxima.', back: true }); }
  if (d.type === 'machigo:eta' && typeof d.text === 'string') { const el = $('#eta'); el.textContent = d.text.slice(0, 80); el.hidden = !d.text; }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && G.started) pause(true); });
try { const s = JSON.parse(localStorage.getItem('mgjuego') || '{}'); G.score = s.score || 0; G.done = s.done || 0; } catch (e) { /* nada */ }
setInterval(() => { try { localStorage.setItem('mgjuego', JSON.stringify({ score: G.score, done: G.done })); } catch (e) { /* nada */ } }, 5000);

// ---------- Física ----------
function collide() {
  const r = 0.55;
  for (const s of world.solids) {
    const cx = Math.max(s.x0, Math.min(P.x, s.x1)), cz = Math.max(s.z0, Math.min(P.z, s.z1));
    const dx = P.x - cx, dz = P.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      const d = Math.sqrt(d2) || 0.001; P.x = cx + dx / d * r; P.z = cz + dz / d * r;
      if (Math.abs(P.v) > 5) { sfx.bump(); P.shake = 0.35; if (Math.abs(P.v) > 11) { G.crashT = 1; hud.toast('¡Pendiente con el brocal! 😬'); } }
      P.v *= 0.45;
    }
  }
  if (OSM) world.collide(P, () => { if (Math.abs(P.v) > 5) { sfx.bump(); P.shake = 0.35; if (Math.abs(P.v) > 12 && G.crashT <= 0) { G.crashT = 1; hud.toast('¡Pendiente con la pared! 😬'); } } P.v *= 0.92; });
  else { P.x = THREE.MathUtils.clamp(P.x, -4, W.SIZEX + 4); P.z = THREE.MathUtils.clamp(P.z, -4, W.SIZEZ + 4); }
}
function step(dt) {
  const thr = K.gas, brk = K.brake, st = K.right - K.left;
  if (thr) P.v += (P.v < 0 ? 14 : 7.5 * (1 - P.v / MAXV)) * dt;
  if (brk) P.v -= (P.v > 0.5 ? 16 : 3) * dt;
  if (!thr && !brk) P.v -= Math.sign(P.v) * Math.min(Math.abs(P.v), 1.6 * dt);
  P.v = THREE.MathUtils.clamp(P.v, -3, MAXV);
  P.steer += (st - P.steer) * Math.min(1, dt * (st ? 9 : 12)); // responde rápido y vuelve al centro al soltar
  const turn = P.steer * 2.1 * Math.min(1, Math.abs(P.v) / 2.5) / (1 + Math.abs(P.v) * 0.03);
  P.h -= turn * dt * Math.sign(P.v || 1);
  P.x += Math.sin(P.h) * P.v * dt; P.z += Math.cos(P.h) * P.v * dt;
  collide();
  // huecos
  P.bumpT -= dt;
  for (const h of world.holes) if (P.bumpT < 0 && Math.hypot(P.x - h.x, P.z - h.z) < h.r + 0.2 && Math.abs(P.v) > 3) { P.bumpT = 0.6; P.shake = 0.5; P.v *= 0.8; sfx.bump(); hud.toast('¡Hueco! 🕳️'); }
  // carros
  for (const c of cars) if (Math.hypot(P.x - c.x, P.z - c.z) < 2.3) { const a = Math.atan2(P.x - c.x, P.z - c.z); P.x = c.x + Math.sin(a) * 2.35; P.z = c.z + Math.cos(a) * 2.35; if (Math.abs(P.v) > 2 || c.v > 2) { if (G.crashT <= 0) { sfx.crash(); hud.toast('¡Choque! Pierdes la propina'); } G.crashT = 2; P.shake = 0.8; } P.v *= 0.3; }
  for (const d of dogs) if (Math.hypot(P.x - d.x, P.z - d.z) < 1.1 && Math.abs(P.v) > 2) { P.v *= 0.5; d.x += Math.sin(P.h) * 1.5; d.z += Math.cos(P.h) * 1.5; sfx.bark(); hud.toast('¡Cuidado con el perro! 🐕'); }
  G.crashT -= dt;
  P.lean += ((-P.steer * Math.min(1, Math.abs(P.v) / 7) * 0.55) - P.lean) * Math.min(1, dt * 6);
  sfx.engine(Math.abs(P.v), thr);
  // misión
  const d = dist(G.target);
  if (G.state === 'pickup' && d < 4 && Math.abs(P.v) < 5) pickedUp();
  else if (G.state === 'deliver') { G.t -= dt; if (d < 4 && Math.abs(P.v) < 5) delivered(); else if (G.t < -20) { hud.toast('Se enfrió… el cliente canceló 😢'); newOrder(); } }
}
function stepNPC(dt, time) {
  for (const c of cars) {
    const near = Math.hypot(P.x - c.x, P.z - c.z) < 7 && Math.cos(Math.atan2(P.x - c.x, P.z - c.z) - c.h) > 0.6;
    const v = near ? 0 : c.v; c.s = (c.s + v * dt * c.dir + c.tot) % c.tot;
    let s = c.s, n = 0; while (s > c.L[n]) { s -= c.L[n]; n = (n + 1) % 4; }
    const a = c.pts[n], b = c.pts[(n + 1) % 4], t = s / c.L[n];
    c.x = a[0] + (b[0] - a[0]) * t; c.z = a[1] + (b[1] - a[1]) * t;
    let h = Math.atan2(b[0] - a[0], b[1] - a[1]); if (c.dir < 0) h += Math.PI;
    c.h = h; c.g.position.set(c.x, 0, c.z); c.g.rotation.y = h;
  }
  for (const d of dogs) {
    d.wait -= dt;
    if (d.wait < 0) { if (!d.tx || Math.hypot(d.tx - d.x, d.tz - d.z) < 0.5) { const p = streetPoint(); if (Math.hypot(p[0] - d.x, p[1] - d.z) > 40) { d.wait = 1; continue; } d.tx = p[0]; d.tz = p[1]; if (R() < 0.4) d.wait = 2 + R() * 5; }
      const a = Math.atan2(d.tx - d.x, d.tz - d.z); d.x += Math.sin(a) * 1.3 * dt; d.z += Math.cos(a) * 1.3 * dt; d.g.rotation.y = a; d.t += dt * 9;
      d.g.userData.legs.forEach((l, i) => l.rotation.x = Math.sin(d.t + (i % 2) * Math.PI) * 0.5); }
    d.g.position.set(d.x, 0, d.z);
  }
}

// ---------- Cámara ----------
const camPos = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3();
function placeCamera(dt, time) {
  const shake = P.shake > 0 ? (P.shake -= dt, P.shake) : 0;
  const jitter = () => (Math.random() - 0.5) * shake * 0.25;
  if (cam === 'primera') {
    moto.head.getWorldPosition(tmp);
    camera.position.set(tmp.x + jitter(), tmp.y + jitter() + Math.sin(time * 18) * 0.004 * P.v, tmp.z + jitter());
    look.set(tmp.x + Math.sin(P.h) * 6, tmp.y - 1.45, tmp.z + Math.cos(P.h) * 6);
    camera.up.set(Math.cos(P.h) * -P.lean * 0.7, 1, Math.sin(P.h) * P.lean * 0.7).normalize();
    camera.lookAt(look);
    return;
  }
  // cámara de persecución baja, se aleja y abre el ángulo con la velocidad, y se inclina un poco en las curvas
  const sp = Math.abs(P.v) / 20;
  const back = 3.9 + sp * 1.6, up = 1.55 + sp * 0.25;
  tmp.set(P.x - Math.sin(P.h) * back, up, P.z - Math.cos(P.h) * back);
  camPos.lerp(tmp, 1 - Math.exp(-dt * 6));
  camera.position.set(camPos.x + jitter(), camPos.y + jitter() + Math.sin(time * 22) * 0.006 * sp, camPos.z + jitter());
  const fov = 60 + sp * 14; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
  camera.up.set(Math.cos(P.h) * -P.lean * 0.18, 1, Math.sin(P.h) * P.lean * 0.18).normalize();
  look.set(P.x + Math.sin(P.h) * 4, 1.05, P.z + Math.cos(P.h) * 4);
  camera.lookAt(look);
}

// ---------- Bucle ----------
const clock = new THREE.Clock(); let fpsT = 0, fpsN = 0, tuned = false, gaugeT = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;
  if (G.started && !G.paused) { step(dt); stepNPC(dt, time); sfx.tick(dt); }
  updateLamps(dt); if (world.cull) world.cull(P.x, P.z, dt);
  // moto
  moto.root.position.set(P.x, 0, P.z); moto.root.rotation.y = P.h;
  moto.lean.rotation.z = P.lean; moto.steer.rotation.y = -P.steer * 0.35;
  moto.wheels.forEach(w => w.rotation.x += P.v * dt / 0.37);
  moto.fp.rotation.y = -P.steer * 0.3; moto.tag.rotation.x = Math.sin(time * 9) * 0.12 * Math.min(1, P.v / 4) - P.v * 0.01;
  gaugeT -= dt; if (gaugeT < 0 && cam === 'primera') { gaugeT = 0.12; moto.drawGauges(Math.abs(P.v) * 3.6, P.v < 0.3 ? 'N' : Math.min(5, 1 + Math.floor(P.v / 4.4))); }
  if (cam === 'primera' && G.state !== 'wait') { const a = Math.atan2(G.target.x - P.x, G.target.z - P.z) - P.h; $('#navarr').style.transform = `rotate(${-a}rad)`; }
  blob.position.set(P.x, 0.02, P.z); blob.rotation.z = -P.h;
  { const d = skyU.sunDir.value, lo = mode === 'tarde'; sun.position.set(P.x + (lo ? d.x * 60 : 25), lo ? 14 : 40, P.z + (lo ? d.z * 60 : 18)); }
  sun.target.position.set(P.x, 0, P.z); sky.position.copy(camera.position);
  // objetivo
  beacon.position.set(G.target.x, 0, G.target.z); bring.scale.setScalar(1 + Math.sin(time * 4) * 0.08);
  bcol.material.color.set(G.state === 'pickup' ? 0x34d399 : 0xfbbf24);
  arrowPivot.position.set(P.x, 2.6, P.z); arrowPivot.rotation.y = Math.atan2(G.target.x - P.x, G.target.z - P.z); arrowPivot.visible = G.state !== 'wait' && cam === 'tercera';
  // lluvia alrededor de la cámara
  if (rain.visible) { for (let i = 0; i < rainN; i++) { let y = rainPos[i * 6 + 1] - dt * 18; if (y < 0) { y += 22; rainPos[i * 6] = camera.position.x + (Math.random() - 0.5) * 50; rainPos[i * 6 + 2] = camera.position.z + (Math.random() - 0.5) * 50; rainPos[i * 6 + 3] = rainPos[i * 6] + 0.05; rainPos[i * 6 + 5] = rainPos[i * 6 + 2]; } rainPos[i * 6 + 1] = y; rainPos[i * 6 + 4] = y - 0.7; } rainGeo.attributes.position.needsUpdate = true; }
  placeCamera(dt, time);
  if (usePost()) { grade.uniforms.t.value = time % 10; grade.uniforms.spd.value = cam === 'tercera' ? Math.max(0, Math.abs(P.v) - 8) / 12 : 0; composer.render(dt); } else renderer.render(scene, camera);
  if (G.started) hud.frame();
  // calidad automática: si va lento, baja la resolución
  if (!tuned && G.started) { fpsT += dt; fpsN++; if (fpsT > 4) { tuned = true; if (fpsN / fpsT < 30) { renderer.setPixelRatio(0.8); quality = 'baja'; if (world.setDraw) world.setDraw(170); } } }
  requestAnimationFrame(frame);
}

// ---------- Inicio ----------
setMode(mode); applyCam();
camPos.set(P.x - 6, 3, P.z);
$('#bplay').onclick = () => {
  sfx.start(); $('#start').hidden = true; $('#hud').hidden = false; G.started = true; setMode(mode); newOrder();
  try { document.documentElement.requestFullscreen && !parent.length && innerWidth < 900 && document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { /* nada */ }
};
$('#loading').hidden = true; $('#bplay').disabled = false;
requestAnimationFrame(frame);
window.__mg = { P, G, setMode, toggleCam, K, renderer, sfx }; // para pruebas
