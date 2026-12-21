// Mizzou game-day dressing for every track (STYLE.md §12):
// lamppost banners, trackside boards, cheering grandstands, a branded start arch,
// a road wordmark before the line, paw prints on the lead-in, a bronze tiger statue,
// and finish confetti. Everything is placed procedurally from track frames and kept
// clear of the driving corridor (track.isBoxClearOfCorridor) and of buildings.
import * as THREE from 'three';
import { PALETTE } from './style.js';

const GOLD = '#f1b82d';
const INK = '#111215';
const FONT = "'Saira Condensed', 'Arial Narrow', sans-serif";

function canvasTex(w, h, draw, { repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function paw(g, cx, cy, s, color) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(cx, cy + s * 0.28, s * 0.42, s * 0.34, 0, 0, Math.PI * 2);
  g.fill();
  for (const [dx, dy, r] of [[-0.46, -0.12, 0.16], [-0.17, -0.42, 0.17], [0.17, -0.42, 0.17], [0.46, -0.12, 0.16]]) {
    g.beginPath();
    g.ellipse(cx + dx * s, cy + dy * s, r * s, r * s * 1.25, dx * 0.6, 0, Math.PI * 2);
    g.fill();
  }
}

function stripes(g, x, y, w, h, color, n = 6, slant = 0.5) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const px = x + (i + 0.5) * (w / n);
    const sw = (w / n) * (0.28 + 0.18 * ((i * 7) % 3));
    g.beginPath();
    g.moveTo(px - sw, y);
    g.lineTo(px + sw * 0.2, y);
    g.lineTo(px + sw * 0.2 + h * slant, y + h);
    g.lineTo(px - sw * 0.4 + h * slant, y + h);
    g.closePath();
    g.fill();
  }
}

function text(g, str, x, y, size, color, { align = 'center', italic = true, weight = 800, stroke = null, spacing = 0 } = {}) {
  g.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  if (spacing && 'letterSpacing' in g) g.letterSpacing = `${spacing}px`;
  if (stroke) {
    g.lineWidth = stroke[1];
    g.strokeStyle = stroke[0];
    g.lineJoin = 'round';
    g.strokeText(str, x, y);
  }
  g.fillStyle = color;
  g.fillText(str, x, y);
  if (spacing && 'letterSpacing' in g) g.letterSpacing = '0px';
}

/* ---------- textures (built once per track, disposed with the scene) ---------- */
function boardAtlas() {
  // 4 rows of 1024x128 board faces
  return canvasTex(1024, 512, (g) => {
    // 0: MIZZOU on black
    g.fillStyle = INK;
    g.fillRect(0, 0, 1024, 128);
    stripes(g, 0, 0, 170, 128, GOLD, 3);
    stripes(g, 854, 0, 170, 128, GOLD, 3);
    text(g, 'MIZZOU', 512, 68, 104, GOLD, { spacing: 14 });
    // 1: M-I-Z  Z-O-U on gold
    g.fillStyle = GOLD;
    g.fillRect(0, 128, 1024, 128);
    text(g, 'M-I-Z!', 300, 196, 92, INK, { spacing: 6 });
    text(g, 'Z-O-U!', 724, 196, 92, INK, { spacing: 6 });
    paw(g, 512, 192, 64, INK);
    // 2: TIGER RUSH on black w/ gold rule
    g.fillStyle = INK;
    g.fillRect(0, 256, 1024, 128);
    g.fillStyle = GOLD;
    g.fillRect(0, 256, 1024, 10);
    g.fillRect(0, 374, 1024, 10);
    text(g, 'TIGER', 380, 322, 96, '#f7f3ea', { spacing: 8 });
    text(g, 'RUSH', 660, 322, 96, GOLD, { spacing: 8 });
    // 3: tiger stripes + GO TIGERS
    g.fillStyle = GOLD;
    g.fillRect(0, 384, 1024, 128);
    stripes(g, 0, 384, 1024, 128, INK, 16, 0.35);
    g.fillStyle = INK;
    g.fillRect(292, 404, 440, 88);
    text(g, 'GO TIGERS', 512, 450, 76, GOLD, { spacing: 4 });
  });
}

function bannerAtlas() {
  // 4 columns of 128x320 vertical banners
  return canvasTex(512, 320, (g) => {
    // 0: black, gold M
    g.fillStyle = INK;
    g.fillRect(0, 0, 128, 320);
    g.fillStyle = GOLD;
    g.fillRect(0, 0, 128, 14);
    stripes(g, 0, 250, 128, 70, GOLD, 3);
    text(g, 'M', 64, 128, 150, GOLD, { stroke: [INK, 4] });
    // 1: gold, black paw
    g.fillStyle = GOLD;
    g.fillRect(128, 0, 128, 320);
    paw(g, 192, 140, 86, INK);
    g.fillStyle = INK;
    g.fillRect(128, 296, 128, 24);
    // 2: black, vertical MIZZOU
    g.fillStyle = INK;
    g.fillRect(256, 0, 128, 320);
    'MIZZOU'.split('').forEach((ch, i) => text(g, ch, 320, 36 + i * 50, 54, GOLD, { italic: false }));
    // 3: stripes
    g.fillStyle = GOLD;
    g.fillRect(384, 0, 128, 320);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = INK;
      g.beginPath();
      const y = 20 + i * 52;
      g.moveTo(384, y);
      g.lineTo(470, y + 14);
      g.lineTo(384, y + 30);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(512, y + 26);
      g.lineTo(440, y + 38);
      g.lineTo(512, y + 50);
      g.closePath();
      g.fill();
    }
  });
}

function archSignTex() {
  return canvasTex(1024, 192, (g) => {
    g.fillStyle = INK;
    g.fillRect(0, 0, 1024, 192);
    g.strokeStyle = GOLD;
    g.lineWidth = 10;
    g.strokeRect(8, 8, 1008, 176);
    stripes(g, 20, 20, 150, 152, GOLD, 3);
    stripes(g, 854, 20, 150, 152, GOLD, 3);
    text(g, 'TIGER RUSH', 512, 74, 92, '#f7f3ea', { spacing: 6 });
    text(g, 'MIZZOU · CAMPUS GRAND PRIX', 512, 146, 42, GOLD, { spacing: 6, weight: 700 });
  });
}

function roadWordTex() {
  return canvasTex(1024, 256, (g) => {
    g.clearRect(0, 0, 1024, 256);
    text(g, 'MIZZOU', 512, 134, 230, 'rgba(241,184,45,0.92)', { spacing: 18, stroke: ['rgba(17,18,21,0.85)', 14] });
  });
}

function pawTex() {
  return canvasTex(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    paw(g, 64, 66, 70, 'rgba(241,184,45,0.95)');
  });
}

/* ---------- builders ---------- */
function atlasPlane(w, h, col, cols, row, rows) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (col + uv.getX(i)) / cols, 1 - (row + 1 - uv.getY(i)) / rows);
  }
  return geo;
}

function instancedFrom(geo, mat, transforms) {
  if (!transforms.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, transforms.length);
  const o = new THREE.Object3D();
  transforms.forEach((tr, i) => {
    o.position.copy(tr.pos);
    o.rotation.set(0, tr.yaw, 0);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  });
  m.instanceMatrix.needsUpdate = true;
  m.castShadow = true;
  return m;
}

function frameYaw(f) {
  return Math.atan2(f.tangent.x, f.tangent.z);
}

function buildTigerStatue() {
  const g = new THREE.Group();
  const bronze = new THREE.MeshStandardMaterial({ color: 0x7c5a2e, metalness: 0.65, roughness: 0.42, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3b2a16, metalness: 0.5, roughness: 0.5, flatShading: true });
  const stone = new THREE.MeshStandardMaterial({ color: PALETTE.limestone, roughness: 0.85, flatShading: true });
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  // plinth
  add(new THREE.BoxGeometry(2.6, 1.5, 4.4), stone, 0, 0.75, 0);
  add(new THREE.BoxGeometry(2.9, 0.22, 4.7), stone, 0, 1.6, 0);
  const goldPlate = new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.7, roughness: 0.35 });
  add(new THREE.BoxGeometry(1.4, 0.45, 0.05), goldPlate, 0, 0.85, 2.22);
  const y0 = 1.71;
  // body: low-poly, slightly crouched, head up (a prowling tiger)
  add(new THREE.CylinderGeometry(0.52, 0.6, 2.4, 7, 1), bronze, 0, y0 + 1.12, -0.1, Math.PI / 2 - 0.08, 0, 0);
  add(new THREE.SphereGeometry(0.66, 8, 6), bronze, 0, y0 + 1.2, 0.95).scale.set(0.95, 0.95, 0.85);
  add(new THREE.SphereGeometry(0.6, 8, 6), bronze, 0, y0 + 1.08, -1.2).scale.set(0.95, 0.9, 1);
  // legs
  for (const [x, z, rz] of [[-0.36, 1.05, 0.05], [0.36, 1.2, -0.05], [-0.38, -1.25, 0.04], [0.38, -1.05, -0.04]]) {
    add(new THREE.CylinderGeometry(0.17, 0.21, 1.05, 6), bronze, x, y0 + 0.52, z, 0.12 * Math.sign(z), 0, rz);
    add(new THREE.BoxGeometry(0.34, 0.16, 0.42), bronze, x, y0 + 0.08, z + 0.1);
  }
  // neck + head
  add(new THREE.CylinderGeometry(0.36, 0.5, 0.7, 7), bronze, 0, y0 + 1.62, 1.28, 0.75, 0, 0);
  const head = new THREE.Group();
  head.position.set(0, y0 + 1.98, 1.62);
  head.rotation.y = -0.35;
  g.add(head);
  const hadd = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    head.add(mesh);
    return mesh;
  };
  hadd(new THREE.SphereGeometry(0.44, 8, 6), bronze, 0, 0, 0).scale.set(1.08, 0.92, 1);
  hadd(new THREE.BoxGeometry(0.42, 0.3, 0.4), bronze, 0, -0.1, 0.38);
  hadd(new THREE.BoxGeometry(0.18, 0.12, 0.08), dark, 0, -0.02, 0.6);
  hadd(new THREE.BoxGeometry(0.36, 0.1, 0.32), bronze, 0, -0.27, 0.32, 0.25, 0, 0); // open jaw
  for (const s of [-1, 1]) {
    hadd(new THREE.ConeGeometry(0.13, 0.24, 4), bronze, s * 0.3, 0.38, -0.05, 0, 0, -s * 0.3);
    hadd(new THREE.SphereGeometry(0.17, 6, 5), bronze, s * 0.26, -0.08, 0.3).scale.set(1, 0.8, 0.9); // cheek ruff
  }
  // stripes (dark inlays) on body
  for (let i = 0; i < 5; i++) {
    const z = -1.0 + i * 0.45;
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.55, 0.1), dark, s * 0.55, y0 + 1.2, z, 0, 0, s * 0.35);
  }
  // tail: curve up behind
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, y0 + 1.15, -1.7),
    new THREE.Vector3(0.1, y0 + 0.75, -2.15),
    new THREE.Vector3(0.25, y0 + 0.85, -2.45),
    new THREE.Vector3(0.3, y0 + 1.35, -2.5)
  ]);
  add(new THREE.TubeGeometry(curve, 10, 0.1, 5, false), bronze, 0, 0, 0);
  return g;
}

function buildGrandstand(len, seed) {
  // Stepped stand (3 rows) + instanced fans in black/gold/white.
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.7 });
  const goldM = new THREE.MeshStandardMaterial({ color: PALETTE.gold, roughness: 0.55 });
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5 + r * 0.55, len), black);
    step.position.set(r * 1.1, (0.5 + r * 0.55) / 2, 0);
    step.castShadow = step.receiveShadow = true;
    g.add(step);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, len), goldM);
    trim.position.set(r * 1.1 - 0.56, 0.5 + r * 0.55 - 0.06, 0);
    g.add(trim);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.6, len), goldM);
  back.position.set(rows * 1.1 - 0.4, 1.3, 0);
  g.add(back);

  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const fans = [];
  for (let r = 0; r < rows; r++) {
    const n = Math.floor(len / 0.85);
    for (let i = 0; i < n; i++) {
      if (rnd() < 0.12) continue;
      fans.push({ x: r * 1.1, y: 0.5 + r * 0.55, z: -len / 2 + 0.45 + i * 0.85 + (rnd() - 0.5) * 0.2, phase: rnd() * 6.28, speed: 6 + rnd() * 5, pom: rnd() < 0.4 });
    }
  }
  const shirtCols = [0xf1b82d, 0x161616, 0xf1b82d, 0xf4efe6, 0x161616, 0xf1b82d];
  const skinCols = [0xf1c9a5, 0xd9a47c, 0x9c6b45, 0x6b4428, 0xe8b894];
  const bodyGeo = new THREE.CapsuleGeometry(0.24, 0.5, 3, 6);
  const headGeo = new THREE.SphereGeometry(0.2, 7, 5);
  const pomGeo = new THREE.IcosahedronGeometry(0.2, 0);
  const bodyMesh = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), fans.length);
  const headMesh = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), fans.length);
  const poms = fans.filter((f) => f.pom);
  const pomMesh = new THREE.InstancedMesh(pomGeo, new THREE.MeshStandardMaterial({ color: PALETTE.gold, roughness: 0.4, flatShading: true }), Math.max(1, poms.length));
  pomMesh.count = poms.length;
  const c = new THREE.Color();
  fans.forEach((f, i) => {
    bodyMesh.setColorAt(i, c.setHex(shirtCols[Math.floor(rnd() * shirtCols.length)]));
    headMesh.setColorAt(i, c.setHex(skinCols[Math.floor(rnd() * skinCols.length)]));
  });
  bodyMesh.castShadow = true;
  g.add(bodyMesh, headMesh, pomMesh);
  const o = new THREE.Object3D();
  function animate(t, excite) {
    let pi = 0;
    fans.forEach((f, i) => {
      const hop = Math.max(0, Math.sin(t * f.speed + f.phase)) * (0.06 + 0.28 * excite);
      o.position.set(f.x, f.y + 0.5 + hop, f.z);
      o.rotation.set(0, 0, 0);
      o.updateMatrix();
      bodyMesh.setMatrixAt(i, o.matrix);
      o.position.y = f.y + 1.02 + hop;
      o.updateMatrix();
      headMesh.setMatrixAt(i, o.matrix);
      if (f.pom) {
        const wave = Math.sin(t * f.speed * 1.4 + f.phase);
        o.position.set(f.x - 0.1, f.y + 1.35 + hop + 0.12 * excite + 0.1 * wave, f.z + 0.25 * wave);
        o.updateMatrix();
        pomMesh.setMatrixAt(pi++, o.matrix);
      }
    });
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    pomMesh.instanceMatrix.needsUpdate = true;
  }
  animate(0, 0);
  return { group: g, animate };
}

function buildArchDressing(frame, isNight) {
  // Sign above the existing start gantry + black/gold balloon columns.
  const g = new THREE.Group();
  g.position.copy(frame.pos);
  g.rotation.y = frameYaw(frame);
  const span = 5.5 + 1.2;
  const signMat = new THREE.MeshStandardMaterial({
    map: archSignTex(),
    emissive: 0xffffff,
    emissiveMap: null,
    emissiveIntensity: isNight ? 0.0 : 0
  });
  if (isNight) {
    signMat.emissiveMap = signMat.map;
    signMat.emissiveIntensity = 0.9;
  }
  const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(span * 1.5, span * 1.5 * (192 / 1024), 0.3), [black, black, black, black, signMat, signMat]);
  sign.position.y = 9.55;
  sign.castShadow = true;
  g.add(sign);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.4, 0.25), black);
    post.position.set(s * span * 0.55, 8.4, 0);
    g.add(post);
  }
  const balloonGeo = new THREE.SphereGeometry(0.62, 10, 8);
  const goldB = new THREE.MeshStandardMaterial({ color: PALETTE.gold, roughness: 0.25, metalness: 0.2 });
  const blackB = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.25, metalness: 0.2 });
  for (const s of [-1, 1]) {
    for (let k = 0; k < 9; k++) {
      for (let j = 0; j < 3; j++) {
        const b = new THREE.Mesh(balloonGeo, (k + j) % 2 ? blackB : goldB);
        const a = (j / 3) * Math.PI * 2 + k * 0.5;
        b.position.set(s * (span + 1.35) + Math.cos(a) * 0.45, 0.6 + k * 0.82, Math.sin(a) * 0.45);
        b.castShadow = true;
        g.add(b);
      }
    }
  }
  return g;
}

/**
 * @returns {{group: THREE.Group, update(t:number, carPos:THREE.Vector3, leadInActive:boolean):void, burst(pos?:THREE.Vector3):void}}
 */
export function buildMizzouDressing(scene, track, world, { preset = 'afternoon', trackId = '' } = {}) {
  const group = new THREE.Group();
  group.name = 'MizzouDressing';
  const isNight = preset === 'night';
  const frames = track.frames;
  const n = frames.length;
  const leadPts = (track.leadIn2D || []).map(([x, y]) => [x, -y]);
  function farFromLead(x, z, min = 7) {
    for (let i = 0; i < leadPts.length - 1; i++) {
      const [ax, az] = leadPts[i], [bx, bz] = leadPts[i + 1];
      const dx = bx - ax, dz = bz - az;
      const L2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      if (Math.hypot(ax + dx * u - x, az + dz * u - z) < min) return false;
    }
    return true;
  }
  /** Rectangle beside frame f on `side`, spanning offsets off0..off1 from the centreline, ±along metres. */
  function footprintClear(f, side, off0, off1, along, pad = 0.6) {
    const stepU = Math.max(1, along / 3);
    for (let u = -along; u <= along + 1e-6; u += stepU) {
      for (const v of [off0, (off0 + off1) / 2, off1]) {
        const x = f.pos.x + f.tangent.x * u + f.right.x * v * side;
        const z = f.pos.z + f.tangent.z * u + f.right.z * v * side;
        if (!track.isBoxClearOfCorridor(x, z, 0.2, 0.2, pad)) return false;
        if (!world.isClearOfBuildings(x, z, 0.3, 0.3, 0.6)) return false;
        if (!farFromLead(x, z)) return false;
      }
    }
    return true;
  }

  /* 1. Lamppost banners (two per post, facing traffic) */
  const bTex = bannerAtlas();
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bTex,
    side: THREE.DoubleSide,
    roughness: 0.8,
    emissive: isNight ? 0xffffff : 0x000000,
    emissiveMap: isNight ? bTex : null,
    emissiveIntensity: isNight ? 0.35 : 0
  });
  const bannerSets = [[], [], [], []];
  (world.lampPoints || []).forEach((p, i) => {
    const near = track.getNearestTrackFrame(p.x, p.z);
    const f = near.frame;
    const yaw = frameYaw(f);
    // offset the banner toward the road side of the pole so it hangs off the arm
    const side = Math.sign((p.x - f.pos.x) * f.right.x + (p.z - f.pos.z) * f.right.z) || 1;
    const pos = new THREE.Vector3(p.x - f.right.x * side * 0.42, 3.05, p.z - f.right.z * side * 0.42);
    bannerSets[i % 4].push({ pos, yaw });
  });
  bannerSets.forEach((set, k) => {
    const m = instancedFrom(atlasPlane(0.68, 1.7, k, 4, 0, 1), bannerMat, set);
    if (m) group.add(m);
  });
  // arm brackets
  const armSet = [];
  (world.lampPoints || []).forEach((p) => {
    const f = track.getNearestTrackFrame(p.x, p.z).frame;
    const side = Math.sign((p.x - f.pos.x) * f.right.x + (p.z - f.pos.z) * f.right.z) || 1;
    armSet.push({ pos: new THREE.Vector3(p.x - f.right.x * side * 0.4, 3.95, p.z - f.right.z * side * 0.4), yaw: frameYaw(f) });
  });
  const arms = instancedFrom(new THREE.BoxGeometry(0.85, 0.06, 0.06), new THREE.MeshStandardMaterial({ color: PALETTE.ironBlack }), armSet);
  if (arms) group.add(arms);

  /* 2. Trackside boards on straights */
  const boardTex = boardAtlas();
  const boardMat = new THREE.MeshStandardMaterial({
    map: boardTex,
    roughness: 0.7,
    emissive: isNight ? 0xffffff : 0x000000,
    emissiveMap: isNight ? boardTex : null,
    emissiveIntensity: isNight ? 0.45 : 0
  });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.6 });
  const boardSets = [[], [], [], []];
  const legSet = [];
  const spacing = Math.max(6, Math.round(34 / 2));
  let flip = 0;
  for (let i = 4; i < (track.isClosed ? n : n - 4); i += spacing) {
    const f = frames[i];
    const fa = frames[(i + 4) % n];
    const turn = Math.abs(f.tangent.x * fa.tangent.z - f.tangent.z * fa.tangent.x);
    if (turn > 0.12) continue; // straights only
    const side = flip++ % 2 ? 1 : -1;
    const edge = side < 0 ? Math.abs(f.leftOffset) : f.rightOffset;
    const off = edge + 2.1;
    const x = f.pos.x + f.right.x * off * side;
    const z = f.pos.z + f.right.z * off * side;
    if (!footprintClear(f, side, off - 0.2, off + 0.3, 2.2, 0.3)) continue;
    const yaw = frameYaw(f) + (side < 0 ? -Math.PI / 2 : Math.PI / 2); // face the road
    boardSets[(i / spacing) % 4 | 0].push({ pos: new THREE.Vector3(x, 0.95, z), yaw });
    legSet.push({ pos: new THREE.Vector3(x, 0.45, z), yaw });
  }
  boardSets.forEach((set, k) => {
    const m = instancedFrom(atlasPlane(4.2, 0.62, 0, 1, k, 4), boardMat, set);
    if (m) {
      m.material = boardMat;
      group.add(m);
    }
  });
  const legs = instancedFrom(new THREE.BoxGeometry(4.2, 0.9, 0.12).translate(0, 0, -0.08), legMat, legSet);
  if (legs) group.add(legs);

  /* 3. Start arch dressing + road wordmark */
  const sf = track.checkpoints[track.startFinishIdx];
  const sfFrame = sf ? frames[sf.frameIndex] : frames[0];
  group.add(buildArchDressing(sfFrame, isNight));
  const wordTex = roadWordTex();
  const wordMat = new THREE.MeshBasicMaterial({ map: wordTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const before = track.isClosed ? frames[(sfFrame.index - 9 + n) % n] : frames[Math.max(0, sfFrame.index - 9)];
  const word = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.4), wordMat);
  word.rotation.order = 'YXZ';
  word.rotation.set(-Math.PI / 2, frameYaw(before) + Math.PI, 0);
  word.position.set(before.pos.x, 0.13, before.pos.z);
  word.renderOrder = 2;
  group.add(word);

  /* 4. Grandstands with fans near the start/finish and two more checkpoints */
  const stands = [];
  const wantIdx = new Set([track.startFinishIdx]);
  if (track.checkpoints.length > 3) {
    wantIdx.add(Math.floor(track.checkpoints.length / 3));
    wantIdx.add(Math.floor((track.checkpoints.length * 2) / 3));
  }
  let seed = 77;
  for (const ci of wantIdx) {
    const cp = track.checkpoints[ci];
    if (!cp) continue;
    let placed = false;
    for (const along of [6, 14, -6, 22, -14, 30]) {
      for (const side of [1, -1]) {
        const fi = track.isClosed ? (cp.frameIndex + along + n) % n : Math.max(0, Math.min(n - 1, cp.frameIndex + along));
        const f = frames[fi];
        const edge = side < 0 ? Math.abs(f.leftOffset) : f.rightOffset;
        const off = edge + 4.0;
        const x = f.pos.x + f.right.x * off * side;
        const z = f.pos.z + f.right.z * off * side;
        const len = 12;
        if (!footprintClear(f, side, off - 0.6, off + 3.4, len / 2 + 0.5, 0.8)) continue;
        const stand = buildGrandstand(len, seed++);
        const yaw = frameYaw(f);
        // stand local +x points away from the road
        stand.group.position.set(x, 0, z);
        stand.group.rotation.y = yaw + (side > 0 ? Math.PI : 0);
        group.add(stand.group);
        world.addBoxCollider?.('Grandstand', x + f.right.x * side * 1.4, z + f.right.z * side * 1.4, len / 2, 2.0, yaw);
        stands.push({ ...stand, pos: new THREE.Vector3(x, 0, z) });
        placed = true;
        break;
      }
      if (placed) break;
    }
  }

  /* 5. Paw prints along the lead-in (Tiger Walk) */
  const pawGroup = new THREE.Group();
  pawGroup.userData.noMerge = true;
  if (track.leadIn2D && track.leadIn2D.length > 1) {
    const pawMat = new THREE.MeshBasicMaterial({ map: pawTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const pts = track.leadIn2D.map(([x, y]) => new THREE.Vector3(x, 0, -y));
    const pawSet = [];
    let carry = 0;
    let k = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const L = a.distanceTo(b);
      const dir = new THREE.Vector3().subVectors(b, a).normalize();
      const right = new THREE.Vector3(-dir.z, 0, dir.x);
      for (let d = carry; d < L; d += 2.6) {
        const s = k++ % 2 ? 0.75 : -0.75;
        const p = a.clone().addScaledVector(dir, d).addScaledVector(right, s);
        p.y = 0.14;
        pawSet.push({ pos: p, yaw: Math.atan2(dir.x, dir.z) });
      }
      carry = (carry + 2.6 - (L % 2.6)) % 2.6;
    }
    const geo = new THREE.PlaneGeometry(1.1, 1.1);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI);
    const m = instancedFrom(geo, pawMat, pawSet);
    if (m) {
      m.castShadow = false;
      m.renderOrder = 3;
      pawGroup.add(m);
    }
  }
  group.add(pawGroup);

  /* 6. Bronze tiger statue near the start, facing the road */
  {
    let done = false;
    for (const along of [-12, -20, 10, -28, 18, 26, -36]) {
      for (const side of [-1, 1]) {
        const fi = track.isClosed ? (sfFrame.index + along + n) % n : Math.max(0, Math.min(n - 1, sfFrame.index + along));
        const f = frames[fi];
        const edge = side < 0 ? Math.abs(f.leftOffset) : f.rightOffset;
        const off = edge + 5.2;
        const x = f.pos.x + f.right.x * off * side;
        const z = f.pos.z + f.right.z * off * side;
        if (!footprintClear(f, side, off - 2.6, off + 2.6, 2.6, 1.0)) continue;
        const statue = buildTigerStatue();
        statue.position.set(x, 0, z);
        // statue +z (its face) toward the road centre
        statue.rotation.y = Math.atan2(f.pos.x - x, f.pos.z - z) + 0.6 * side;
        group.add(statue);
        world.addBoxCollider?.('TigerStatue', x, z, 2.4, 1.5, statue.rotation.y);
        done = true;
        break;
      }
      if (done) break;
    }
  }

  /* 7. Confetti */
  const confN = 260;
  const confGeo = new THREE.PlaneGeometry(0.22, 0.14);
  const confMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const conf = new THREE.InstancedMesh(confGeo, confMat, confN);
  conf.frustumCulled = false;
  conf.visible = false;
  const confState = [];
  const cc = new THREE.Color();
  for (let i = 0; i < confN; i++) {
    conf.setColorAt(i, cc.setHex([PALETTE.gold, 0x111111, 0xffffff, PALETTE.gold][i % 4]));
    confState.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3() });
  }
  group.add(conf);
  let confT = 0;
  const co = new THREE.Object3D();

  scene.add(group);

  let last = 0;
  return {
    group,
    update(t, carPos, leadInActive) {
      const dt = Math.min(0.05, Math.max(0, t - last));
      last = t;
      pawGroup.visible = !!leadInActive;
      for (const s of stands) {
        const d = carPos ? s.pos.distanceTo(carPos) : 999;
        const excite = Math.max(0, Math.min(1, 1 - (d - 12) / 45));
        s.animate(t, excite);
      }
      if (confT > 0) {
        confT -= dt;
        for (let i = 0; i < confN; i++) {
          const c = confState[i];
          c.v.y -= 6.5 * dt;
          c.v.multiplyScalar(1 - 1.4 * dt);
          c.p.addScaledVector(c.v, dt);
          if (c.p.y < 0.15) {
            c.p.y = 0.15;
            c.v.set(0, 0, 0);
          }
          c.r.addScaledVector(c.w, dt);
          co.position.copy(c.p);
          co.rotation.set(c.r.x, c.r.y, c.r.z);
          co.updateMatrix();
          conf.setMatrixAt(i, co.matrix);
        }
        conf.instanceMatrix.needsUpdate = true;
        if (confT <= 0) conf.visible = false;
      }
    },
    burst(pos) {
      const c0 = pos || sfFrame.pos;
      for (const c of confState) {
        c.p.set(c0.x + (Math.random() - 0.5) * 10, 8 + Math.random() * 3, c0.z + (Math.random() - 0.5) * 10);
        c.v.set((Math.random() - 0.5) * 9, 2 + Math.random() * 6, (Math.random() - 0.5) * 9);
        c.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        c.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      }
      confT = 7;
      conf.visible = true;
    }
  };
}
