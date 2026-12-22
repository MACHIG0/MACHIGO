// MachiGo: Última Entrega · La moto y el conductor con uniforme MachiGo.
// Modelo hecho con piezas (prototipo). Después se cambia por el modelo del artista 3D sin tocar el resto:
// buildMoto() devuelve las mismas piezas (pivote de inclinación, ruedas, manubrio, faro).
import * as THREE from 'three';

const GREEN = 0x065F46, YELLOW = 0xFBBF24;

function logoTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#065F46'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#FBBF24'; x.font = 'bold 58px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText('MachiGo', 128, 74);
  x.fillStyle = '#ECFDF5'; x.font = '600 20px system-ui,sans-serif'; x.fillText('CONDUCTOR', 128, 104);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildMoto() {
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o });
  const black = M(0x15171a, { roughness: 0.45, metalness: 0.4 }), chrome = M(0xd9dde0, { roughness: 0.18, metalness: 1 });
  const tank = M(GREEN, { roughness: 0.28, metalness: 0.35 }), rubber = M(0x101010, { roughness: 0.9 });
  const jacket = M(GREEN, { roughness: 0.85 }), stripe = M(YELLOW, { roughness: 0.6, emissive: 0x3a2a00, emissiveIntensity: 0.4 });
  const jeans = M(0x26364d, { roughness: 0.95 }), skin = M(0x8d5a3b, { roughness: 0.8 }), boots = M(0x2a2520, { roughness: 0.8 });
  const helmetM = M(0x111417, { roughness: 0.2, metalness: 0.3 }), visor = M(0x0b0d10, { roughness: 0.05, metalness: 0.9 });

  const root = new THREE.Group();          // posición y rumbo
  const lean = new THREE.Group(); root.add(lean); // inclinación en las curvas
  const add = (geo, mat, x, y, z, parent = lean) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };

  // ruedas (z+ es el frente)
  const wheel = () => { const g = new THREE.Group(); const tire = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.085, 10, 22), rubber); tire.rotation.y = Math.PI / 2; g.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 18), chrome); rim.rotation.z = Math.PI / 2; g.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 10), black); hub.rotation.z = Math.PI / 2; g.add(hub); return g; };
  const wF = wheel(), wR = wheel(); wF.position.set(0, 0.37, 0.68); wR.position.set(0, 0.37, -0.66); lean.add(wF, wR);
  // horquilla y manubrio (giran juntos)
  const steer = new THREE.Group(); steer.position.set(0, 0.37, 0.68); steer.rotation.x = -0.42; lean.add(steer);
  for (const sx of [-0.1, 0.1]) add(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 8), chrome, sx, 0.42, 0, steer);
  const bar = add(new THREE.CylinderGeometry(0.018, 0.018, 0.74, 8), chrome, 0, 0.86, -0.06, steer); bar.rotation.z = Math.PI / 2;
  for (const sx of [-0.33, 0.33]) add(new THREE.CylinderGeometry(0.026, 0.026, 0.13, 8), rubber, sx, 0.86, -0.06, steer).rotation.z = Math.PI / 2;
  // dos relojes redondos y faro doble, como las motos de aquí
  for (const sx of [-0.085, 0.085]) { const g = add(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16), black, sx, 0.93, 0.02, steer); g.rotation.x = Math.PI / 2 - 0.5; }
  const lightMat = M(0xffffff, { emissive: 0xfff4d6, emissiveIntensity: 2.5 });
  for (const sx of [-0.07, 0.07]) { const g = add(new THREE.CylinderGeometry(0.065, 0.065, 0.06, 16), lightMat, sx, 0.78, 0.12, steer); g.rotation.x = Math.PI / 2; }
  for (const sx of [-0.3, 0.3]) { add(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), chrome, sx * 0.9, 1.0, -0.06, steer); const m = add(new THREE.CylinderGeometry(0.06, 0.06, 0.015, 14), black, sx * 0.95, 1.16, -0.06, steer); m.rotation.x = Math.PI / 2; }

  // cuerpo
  add(new THREE.BoxGeometry(0.08, 0.08, 1.15), black, 0, 0.55, 0.0).rotation.x = -0.18;
  add(new THREE.BoxGeometry(0.3, 0.32, 0.36), black, 0, 0.45, 0.08); // motor
  const tk = add(new THREE.SphereGeometry(0.22, 14, 10), tank, 0, 0.83, 0.25); tk.scale.set(1.05, 0.72, 1.45);
  add(new THREE.BoxGeometry(0.06, 0.04, 0.3), stripe, 0.2, 0.85, 0.26); add(new THREE.BoxGeometry(0.06, 0.04, 0.3), stripe, -0.2, 0.85, 0.26);
  const seat = add(new THREE.BoxGeometry(0.28, 0.09, 0.62), M(0x1a1a1a, { roughness: 0.7 }), 0, 0.84, -0.27); seat.rotation.x = 0.05;
  add(new THREE.BoxGeometry(0.22, 0.07, 0.4), black, 0, 0.8, -0.72); // parrilla
  add(new THREE.BoxGeometry(0.12, 0.05, 0.03), M(0xff2a1a, { emissive: 0xff1a0a, emissiveIntensity: 1.8 }), 0, 0.82, -0.93);
  const ex = add(new THREE.CylinderGeometry(0.045, 0.055, 0.75, 10), chrome, 0.18, 0.4, -0.35); ex.rotation.x = Math.PI / 2 - 0.15;
  for (const sx of [-0.12, 0.12]) add(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), chrome, sx, 0.6, -0.55).rotation.x = 0.7; // amortiguadores
  // caja de delivery MachiGo
  const boxM = [stripe, stripe, jacket, jacket, new THREE.MeshStandardMaterial({ map: logoTexture(), roughness: 0.6 }), new THREE.MeshStandardMaterial({ map: logoTexture(), roughness: 0.6 })];
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.4, 0.42), boxM); cargo.position.set(0, 1.04, -0.74); cargo.rotation.y = Math.PI; cargo.castShadow = true; lean.add(cargo); cargo.visible = false;

  // ---------- conductor ----------
  const rider = new THREE.Group(); rider.position.set(0, 0.88, -0.18); lean.add(rider);
  const torso = add(new THREE.CapsuleGeometry(0.19, 0.34, 4, 10), jacket, 0, 0.36, 0.1, rider); torso.rotation.x = 0.42; torso.scale.set(1.12, 1, 0.78);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshStandardMaterial({ map: logoTexture(), roughness: 0.8 }));
  back.position.set(0, 0.42, -0.05); back.rotation.set(-0.42, Math.PI, 0); rider.add(back);
  for (const sx of [-0.2, 0.2]) { const s = add(new THREE.BoxGeometry(0.025, 0.05, 0.3), stripe, sx, 0.4, 0.12, rider); s.rotation.x = 0.42; }
  // brazos hacia el manubrio
  for (const sx of [-1, 1]) {
    const up = add(new THREE.CapsuleGeometry(0.06, 0.24, 3, 8), jacket, sx * 0.25, 0.47, 0.25, rider); up.rotation.set(1.05, 0, sx * -0.25);
    const lo = add(new THREE.CapsuleGeometry(0.05, 0.22, 3, 8), jacket, sx * 0.3, 0.32, 0.46, rider); lo.rotation.set(1.25, 0, sx * -0.1);
    add(new THREE.SphereGeometry(0.05, 8, 6), M(0x111111), sx * 0.32, 0.22, 0.6, rider);
    add(new THREE.BoxGeometry(0.03, 0.03, 0.18), stripe, sx * 0.3, 0.33, 0.46, rider).rotation.x = 1.25;
  }
  // piernas
  for (const sx of [-1, 1]) {
    const th = add(new THREE.CapsuleGeometry(0.085, 0.3, 3, 8), jeans, sx * 0.16, -0.02, 0.17, rider); th.rotation.set(1.35, 0, sx * 0.12);
    const sh = add(new THREE.CapsuleGeometry(0.07, 0.3, 3, 8), jeans, sx * 0.2, -0.27, 0.32, rider); sh.rotation.set(0.25, 0, 0);
    add(new THREE.BoxGeometry(0.11, 0.09, 0.24), boots, sx * 0.21, -0.48, 0.36, rider);
  }
  // cuello y casco
  add(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), skin, 0, 0.66, 0.22, rider);
  const helmet = add(new THREE.SphereGeometry(0.155, 18, 14), helmetM, 0, 0.8, 0.26, rider); helmet.scale.set(1, 1.05, 1.12);
  const vz = add(new THREE.SphereGeometry(0.158, 18, 10, -1.0, 2.0, 1.25, 0.75), visor, 0, 0.8, 0.27, rider); vz.scale.set(1.01, 1.05, 1.14);
  add(new THREE.BoxGeometry(0.05, 0.02, 0.3), stripe, 0, 0.955, 0.24, rider); // franja amarilla del casco

  // ---------- Cabina en primera persona (como los videos con lentes) ----------
  // Ojos del conductor: detrás y arriba del manubrio
  const eye = new THREE.Object3D(); eye.position.set(0, 1.6, -0.34); lean.add(eye);
  const fp = new THREE.Group(); fp.position.set(0, 1.12, 0.26); lean.add(fp); fp.visible = false; // gira con el manubrio
  const env = { envMapIntensity: 1.4 };
  const chromeFP = M(0xe8ecef, { roughness: 0.08, metalness: 1, ...env }), blackFP = M(0x0d0f12, { roughness: 0.35, metalness: 0.5, ...env });
  const addF = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); fp.add(m); return m; };
  // manubrio y puños
  addF(new THREE.CylinderGeometry(0.014, 0.014, 0.74, 10), chromeFP, 0, 0, 0).rotation.z = Math.PI / 2;
  for (const sx of [-1, 1]) {
    addF(new THREE.CylinderGeometry(0.019, 0.019, 0.14, 10), rubber, sx * 0.36, 0, 0).rotation.z = Math.PI / 2;
    const lever = addF(new THREE.BoxGeometry(0.17, 0.008, 0.02), blackFP, sx * 0.3, 0.005, 0.07); lever.rotation.y = sx * 0.25;
    const sw = addF(new THREE.BoxGeometry(0.06, 0.045, 0.05), blackFP, sx * 0.25, 0.005, 0); // mandos
    // espejos redondos sobre varillas
    const st = addF(new THREE.CylinderGeometry(0.006, 0.006, 0.33, 6), blackFP, sx * 0.25, 0.16, 0.02); st.rotation.z = sx * -0.35;
    const mir = addF(new THREE.CylinderGeometry(0.05, 0.05, 0.018, 20), [blackFP, M(0x8fa3b5, { roughness: 0.02, metalness: 1, envMapIntensity: 2 }), blackFP], sx * 0.33, 0.3, 0.03);
    mir.rotation.x = -Math.PI / 2 + 0.15;
  }
  for (const sx of [-0.1, 0.1]) addF(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 10), chromeFP, sx, -0.08, 0.06); // barras de la horquilla
  addF(new THREE.BoxGeometry(0.24, 0.05, 0.12), blackFP, 0, -0.02, 0.06); // tijera
  // dos relojes redondos con aro cromado, y la marcha en el medio
  const gauge = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { c, t }; };
  const gL = gauge(), gR = gauge(), gG = gauge();
  const faceMat = g => new THREE.MeshBasicMaterial({ map: g.t, toneMapped: false });
  for (const [sx, g] of [[-0.092, gL], [0.092, gR]]) {
    const d = addF(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 28), [blackFP, faceMat(g), blackFP], sx, 0.085, 0.05); d.rotation.x = -1.0;
    const ring = addF(new THREE.TorusGeometry(0.076, 0.007, 8, 28), chromeFP, sx, 0.085 + Math.cos(1.0) * 0.02, 0.05 - Math.sin(1.0) * 0.02); ring.rotation.x = -1.0 + Math.PI / 2;
  }
  const gear = addF(new THREE.PlaneGeometry(0.035, 0.05), faceMat(gG), 0, 0.075, 0.04); gear.rotation.x = -1.0 + Math.PI / 2 - Math.PI / 2; gear.rotation.x = -0.57;
  addF(new THREE.BoxGeometry(0.05, 0.075, 0.03), blackFP, 0, 0.07, 0.055).rotation.x = -0.57;
  // llave con el llavero naranja colgando
  addF(new THREE.BoxGeometry(0.012, 0.035, 0.006), chromeFP, 0.02, 0.0, -0.005);
  const tag = addF(new THREE.BoxGeometry(0.03, 0.07, 0.006), M(0xe0703a, { roughness: 0.8 }), 0.02, -0.06, -0.01); tag.userData.swing = true;
  // faro (se ve el borde al frente)
  addF(new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), blackFP, 0, -0.1, 0.18).rotation.x = Math.PI / 2;
  // manos con guantes y mangas verdes MachiGo
  for (const sx of [-1, 1]) {
    const glove = addF(new THREE.SphereGeometry(0.045, 10, 8), M(0x15171a, { roughness: 0.8 }), sx * 0.35, 0.012, -0.012); glove.scale.set(1.5, 0.95, 1.2);
    const fing = addF(new THREE.BoxGeometry(0.075, 0.025, 0.04), M(0x15171a, { roughness: 0.8 }), sx * 0.355, 0.03, 0.015);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.36, 4, 10), jacket); fp.add(arm);
    arm.position.set(sx * 0.33, -0.09, -0.22); arm.rotation.set(Math.PI / 2 + 0.42, 0, sx * 0.08);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), stripe); fp.add(cuff);
    cuff.position.set(sx * 0.345, -0.02, -0.06); cuff.rotation.set(Math.PI / 2 + 0.42, 0, 0);
  }
  function drawGauges(kmh, gearN) {
    for (const [g, big, small] of [[gL, Math.round(kmh / 10) * 1000 + '', 'km'], [gR, String(Math.round(kmh)), 'km/h']]) {
      const x = g.c.getContext('2d'); x.clearRect(0, 0, 128, 128);
      const gr = x.createRadialGradient(64, 54, 6, 64, 64, 64); gr.addColorStop(0, '#d8f3ea'); gr.addColorStop(1, '#7fb5a4');
      x.fillStyle = gr; x.beginPath(); x.arc(64, 64, 64, 0, 7); x.fill();
      x.strokeStyle = 'rgba(20,40,35,.5)'; x.lineWidth = 3;
      for (let i = 0; i < 9; i++) { const a = Math.PI * (0.8 + i * 0.175); x.beginPath(); x.moveTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52); x.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); x.stroke(); }
      x.fillStyle = '#10302a'; x.textAlign = 'center';
      if (g === gR) { x.font = 'bold 48px monospace'; x.fillText(big, 64, 76); x.font = '14px monospace'; x.fillText(small, 64, 98); }
      else { x.font = 'bold 18px monospace'; x.fillText('ODO', 64, 44); x.font = 'bold 22px monospace'; x.fillText(String(1024 + Math.floor(kmh)), 64, 74); x.fillText('▮▮▮▮▯', 64, 100); }
      g.t.needsUpdate = true;
    }
    const x = gG.c.getContext('2d'); x.fillStyle = '#120404'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#ff2a1a'; x.font = 'bold 100px monospace'; x.textAlign = 'center'; x.fillText(String(gearN), 64, 102); gG.t.needsUpdate = true;
  }
  drawGauges(0, 'N');
  const head = eye;
  return { root, lean, steer, wheels: [wF, wR], cargo, rider, head, fp, tag, drawGauges };
}

// Carro sencillo para el tráfico (prototipo)
export function buildCar(color) {
  const g = new THREE.Group(), M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.3, ...o });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.62, 4.2), M(color, { roughness: 0.25, metalness: 0.5 })); body.position.y = 0.62; g.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.55, 2.1), M(0x1a2228, { roughness: 0.1, metalness: 0.8 })); cab.position.set(0, 1.18, -0.2); g.add(cab);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 1.7), M(color)); roof.position.set(0, 1.47, -0.25); g.add(roof);
  for (const [x, z] of [[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14), M(0x111111, { roughness: 0.9 })); w.rotation.z = Math.PI / 2; w.position.set(x, 0.32, z); g.add(w); }
  const hl = M(0xffffff, { emissive: 0xfff2cc, emissiveIntensity: 2 }), tl = M(0xff2200, { emissive: 0xff1100, emissiveIntensity: 1.6 });
  for (const x of [-0.6, 0.6]) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.04), hl); a.position.set(x, 0.72, 2.11); g.add(a); const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.04), tl); b.position.set(x, 0.72, -2.11); g.add(b); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Perro callejero (prototipo)
export function buildDog() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xa0784e, roughness: 0.95 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.45, 3, 8), m); body.rotation.x = Math.PI / 2; body.position.y = 0.48; g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.28), m); head.position.set(0, 0.62, 0.42); g.add(head);
  const legs = [];
  for (const [x, z] of [[-0.1, 0.22], [0.1, 0.22], [-0.1, -0.22], [0.1, -0.22]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.4, 6), m); l.position.set(x, 0.2, z); g.add(l); legs.push(l); }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.3, 5), m); tail.position.set(0, 0.62, -0.42); tail.rotation.x = -0.8; g.add(tail);
  g.userData.legs = legs; return g;
}
