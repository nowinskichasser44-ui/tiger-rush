import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, solid } from './style.js';
import { hash01 } from './buildings.js';

/*
 * Site furniture (v0.6): fills the open ground beside the road so the campus feels lived in.
 * Walks along the track and, wherever a free rectangle is found, drops one "scene":
 *   tailgate  parked cars, black and gold canopies, grills, flags (around the stadium)
 *   garden    clipped hedge ring with gold mums, benches (campus)
 *   terrace   picnic tables with black and gold umbrellas, bike rack (campus)
 *   bed       long flower bed with shrubs (narrow leftover strips)
 * All parts are instanced, one draw call per shape and material.
 */

const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const merge = (...g) => mergeGeometries(g.map((q) => { const n = q.index ? q.toNonIndexed() : q; n.deleteAttribute('uv'); return n; }));

const SHAPES = {
  carBody: () => merge(box(1.85, 0.62, 4.5, 0, 0.66, 0), box(1.6, 0.16, 3.9, 0, 1.0, 0), box(1.5, 0.1, 1.9, 0, 1.56, -0.25)),
  carGlass: () => merge(box(1.55, 0.5, 2.3, 0, 1.28, -0.25)),
  carDark: () => merge(...[[-0.8, -1.4], [0.8, -1.4], [-0.8, 1.4], [0.8, 1.4]].map(([x, z]) => new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10).rotateZ(Math.PI / 2).translate(x, 0.34, z)), box(1.9, 0.18, 4.6, 0, 0.36, 0)),
  tentTop: () => merge(new THREE.ConeGeometry(2.55, 1.1, 4, 1).rotateY(Math.PI / 4).translate(0, 3.1, 0), box(3.6, 0.35, 3.6, 0, 2.42, 0)),
  tentLegs: () => merge(...[[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]].map(([x, z]) => box(0.09, 2.4, 0.09, x, 1.2, z)), box(2.2, 0.08, 0.9, 0, 0.85, 0.3), box(0.08, 0.85, 0.7, -0.9, 0.42, 0.3), box(0.08, 0.85, 0.7, 0.9, 0.42, 0.3)),
  flag: () => merge(box(0.07, 5.6, 0.07, 0, 2.8, 0)),
  flagCloth: () => merge(box(0.05, 1.0, 1.7, 0, 5.0, 0.88)),
  hedge: () => merge(box(1, 0.85, 1, 0, 0.42, 0)),
  shrub: () => merge(new THREE.IcosahedronGeometry(0.75, 1).scale(1, 0.8, 1).translate(0, 0.5, 0)),
  mums: () => merge(new THREE.IcosahedronGeometry(0.34, 0).translate(0, 0.3, 0), new THREE.IcosahedronGeometry(0.3, 0).translate(0.5, 0.26, 0.2), new THREE.IcosahedronGeometry(0.3, 0).translate(-0.45, 0.26, 0.28)),
  soil: () => merge(new THREE.CylinderGeometry(1, 1, 0.12, 20).translate(0, 0.06, 0)),
  bench: () => merge(box(1.9, 0.1, 0.5, 0, 0.48, 0), box(1.9, 0.5, 0.08, 0, 0.8, -0.24), box(0.1, 0.48, 0.45, -0.8, 0.24, 0), box(0.1, 0.48, 0.45, 0.8, 0.24, 0)),
  table: () => merge(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 10).translate(0, 0.8, 0), box(0.1, 2.5, 0.1, 0, 1.25, 0), box(1.9, 0.08, 0.35, 0, 0.45, 1.1), box(1.9, 0.08, 0.35, 0, 0.45, -1.1), box(0.08, 0.45, 2.2, 0.5, 0.22, 0), box(0.08, 0.45, 2.2, -0.5, 0.22, 0)),
  umbrella: () => merge(new THREE.ConeGeometry(1.7, 0.75, 8, 1).translate(0, 2.65, 0)),
  asphalt: () => merge(box(1, 0.04, 1, 0, 0.035, 0)),
  stall: () => merge(box(0.12, 0.02, 4.8, 0, 0.065, 0)),
  person: () => merge(new THREE.CylinderGeometry(0.2, 0.27, 1.1, 7).translate(0, 0.75, 0), new THREE.IcosahedronGeometry(0.19, 1).translate(0, 1.5, 0))
};

export function buildSite({ track, clearOfBuildings, isPaved, inSightline, trees, zone, isWinter = false }) {
  const group = new THREE.Group();
  group.name = 'Site';
  const lists = new Map();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const put = (shape, color, x, z, yaw = 0, sx = 1, sy = 1, sz = 1) => {
    const key = `${shape}:${color}`;
    if (!lists.has(key)) lists.set(key, { shape, color, items: [] });
    lists.get(key).items.push(m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(sx, sy, sz)).clone());
  };

  const used = [];
  const roadGap = (x, z) => {
    const n = track.getNearestTrackFrame(x, z);
    let d = n.dist - Math.max(-n.frame.leftOffset, n.frame.rightOffset);
    for (const f of track.leadFrames || []) d = Math.min(d, Math.hypot(f.pos.x - x, f.pos.z - z) - 6);
    return d;
  };
  const inReservedZone = (x, z) => {
    const my = -z;
    // Keep Stankowski Field, Mel Carnahan Quad / Tiger Plaza lawn, Quad North Planter, & Memorial Stadium / Rock M hillside open
    if (x > 42 && x < 193 && my > 40 && my < 224) return true;
    if (x > 64 && x < 198 && my > 248 && my < 436) return true;
    if (x > 88 && x < 112 && my > 794 && my < 818) return true;
    if (x > -365 && x < -185 && my > -608 && my < -296) return true;
    return false;
  };
  const free = (cx, cz, f, along, deep, allowPaved = false) => {
    const n1 = Math.ceil(along / 4), n2 = Math.max(1, Math.ceil(deep / 4));
    for (let i = 0; i <= n1; i++) for (let j = 0; j <= n2; j++) {
      const a = (i / n1 - 0.5) * along, b = (j / n2 - 0.5) * deep;
      const x = cx + f.tangent.x * a + f.right.x * b, z = cz + f.tangent.z * a + f.right.z * b;
      if (inReservedZone(x, z)) return false;
      if (roadGap(x, z) < 2.6 || !clearOfBuildings(x, z, 0.5, 0.5, 2.5) || (!allowPaved && isPaved(x, z))) return false;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4)) return false;
      if (used.some((u) => Math.hypot(u.x - x, u.z - z) < u.r)) return false;
    }
    used.push({ x: cx, z: cz, r: Math.max(along, deep) / 2 + 3.2 });
    return true;
  };

  const CARS = [0xe8e6e0, 0x23262b, 0xa9adb2, 0x7d2a22, 0x2c4a6e, 0xf1b82d, 0x5d6268];
  const SHIRTS = [PALETTE.gold, 0x17181b, 0xf4efe6];

  function tailgate(cx, cz, f, along, deep, seed) {
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    const at = (a, b) => [cx + f.tangent.x * a + f.right.x * b, cz + f.tangent.z * a + f.right.z * b];
    put('asphalt', 0x5f6063, cx, cz, yaw, deep, 1, along);
    const rows = deep > 18 ? [-deep / 2 + 3.2, deep / 2 - 3.2] : [deep / 2 - 3.2];
    for (const b of rows) for (let a = -along / 2 + 1.5, i = 0; a <= along / 2 - 1.5; a += 3, i++) {
      put('stall', 0xf0ece0, ...at(a - 1.5, b), yaw + Math.PI / 2);
      const r = hash01(seed + i, b, 1);
      if (r < 0.78) {
        const [x, z] = at(a, b), y = yaw + (r < 0.39 ? 1 : -1) * (Math.PI / 2);
        put('carBody', CARS[Math.floor(hash01(i, seed, b) * CARS.length)], x, z, y);
        put('carGlass', 0x22303b, x, z, y);
        put('carDark', 0x111214, x, z, y);
      }
    }
    // canopies in the open middle (or on the road side), where the players see them
    const mid = rows.length > 1 ? 0 : -deep / 2 + 3;
    for (let a = -along / 2 + 3, i = 0; a <= along / 2 - 3; a += 6.0, i++) {
      if (hash01(seed, i, 8) < 0.16) continue;
      const [x, z] = at(a, mid);
      put('tentTop', i % 2 ? PALETTE.gold : 0x17181b, x, z, yaw);
      put('tentLegs', 0xd8d5cc, x, z, yaw);
      for (let p = 0; p < 5; p++) { const h = hash01(i, p, seed); const [px, pz] = at(a + (h - 0.5) * 4.4, mid + (hash01(p, i, seed) - 0.5) * 3.4); put('person', SHIRTS[Math.floor(h * 97) % 3], px, pz, 0, 1, 0.92 + h * 0.14, 1); }
      if (i % 2) { const [fx, fz] = at(a + 2.6, mid + 1); put('flag', 0xd8d5cc, fx, fz, yaw); put('flagCloth', i % 4 === 1 ? PALETTE.gold : 0x17181b, fx, fz, yaw + 0.4); }
    }
  }

  const HEDGE_COL = isWinter ? 0x2f5a46 : 0x3f6b33;
  const SHRUB_COL = isWinter ? 0xd9e6f2 : 0x4d7d3b;
  const SOIL_COL = isWinter ? PALETTE.snowShadow : 0x6a4d38;
  const BLOOM_A = isWinter ? PALETTE.snowBase : PALETTE.gold;
  const BLOOM_B = isWinter ? 0xd2e1ee : 0xf4efe6;

  function garden(cx, cz, f, r) {
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    put('soil', SOIL_COL, cx, cz, 0, r * 0.62, 1, r * 0.62);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      if (i % 4) put('hedge', HEDGE_COL, cx + Math.sin(a) * r * 0.72, cz + Math.cos(a) * r * 0.72, a, r * 0.3, 0.8, 0.8);
      put('mums', i % 2 ? BLOOM_A : BLOOM_B, cx + Math.sin(a) * r * 0.45, cz + Math.cos(a) * r * 0.45, a);
      if (i % 2) put('mums', BLOOM_A, cx + Math.sin(a) * r * 0.2, cz + Math.cos(a) * r * 0.2, a);
    }
    put('shrub', SHRUB_COL, cx, cz, 0, 1.3, 1.9, 1.3);
    for (const s of [-1, 1]) put('bench', 0x23262b, cx + f.tangent.x * s * (r + 0.6), cz + f.tangent.z * s * (r + 0.6), yaw + (s > 0 ? Math.PI : 0));
  }

  function terrace(cx, cz, f, along, deep, seed) {
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    put('asphalt', 0xb9785e, cx, cz, yaw, deep, 1, along);
    for (let a = -along / 2 + 2.4, i = 0; a <= along / 2 - 2; a += 4.2, i++) {
      const b = (i % 2 ? 1 : -1) * deep * 0.2;
      const x = cx + f.tangent.x * a + f.right.x * b, z = cz + f.tangent.z * a + f.right.z * b;
      put('table', 0x3a3d42, x, z, yaw);
      put('umbrella', i % 2 ? PALETTE.gold : 0x17181b, x, z, yaw);
      if (hash01(i, seed) < 0.75) put('person', SHIRTS[i % 3], x + f.right.x * 1.5, z + f.right.z * 1.5, 0, 1, 0.75, 1);
    }
    for (const s of [-1, 1]) put('hedge', HEDGE_COL, cx + f.tangent.x * s * (along / 2 + 0.6), cz + f.tangent.z * s * (along / 2 + 0.6), yaw, deep, 0.9, 0.9);
  }

  function bed(cx, cz, f, along) {
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    put('asphalt', SOIL_COL, cx, cz, yaw, 2.2, 1.6, along);
    for (let a = -along / 2 + 0.8, i = 0; a < along / 2; a += 1.3, i++) {
      const x = cx + f.tangent.x * a, z = cz + f.tangent.z * a;
      put(i % 3 === 2 ? 'shrub' : 'mums', i % 3 === 2 ? SHRUB_COL : i % 3 ? BLOOM_A : BLOOM_B, x, z, i, 1, 1, 1);
    }
  }

  // Dedicated campus surface parking lot west of Hitt St / Kuhlman Court (Lowry & Grand open right-hand ground)
  if (zone === 'lowry' || zone === 'grand') {
    const pcx = 348, pcz = -380; // map (348, 380), west of Hitt St (x = 382)
    if (roadGap(pcx, pcz) > 18 && clearOfBuildings(pcx, pcz, 18, 32, 2.0)) {
      put('asphalt', 0x56585c, pcx, pcz, 0, 34, 1, 62);
      for (const rowX of [pcx - 10.5, pcx + 10.5]) {
        for (let z = pcz - 27, i = 0; z <= pcz + 27; z += 3.2, i++) {
          put('stall', 0xf0ece0, rowX, z - 1.6, Math.PI / 2);
          const r = hash01(i, rowX, 19);
          if (r < 0.72) {
            const yaw = (rowX < pcx ? 1 : -1) * (Math.PI / 2);
            put('carBody', CARS[Math.floor(hash01(rowX, i, 7) * CARS.length)], rowX, z, yaw);
            put('carGlass', 0x22303b, rowX, z, yaw);
            put('carDark', 0x111214, rowX, z, yaw);
          }
        }
      }
      used.push({ x: pcx, z: pcz, r: 36 });
    }
  }

  const stadiumSide = zone === 'stadium';
  const F = track.frames;
  for (let i = 4; i < F.length; i += 4) {
    const f = F[i];
    if (f.surface === 'turf') continue;
    for (const side of [-1, 1]) {
      const edge = side < 0 ? -f.leftOffset : f.rightOffset;
      const spot = (off) => [f.pos.x + f.right.x * side * (edge + off), f.pos.z + f.right.z * side * (edge + off)];
      const seed = i + side * 0.37;
      const nearStadium = stadiumSide || (zone === 'grand' && f.pos.z > 230 && f.pos.x < 0);
      if (nearStadium) {
        if (free(...spot(20), f, 44, 28, true)) { const [x, z] = spot(20); tailgate(x, z, f, 44, 28, seed); continue; }
        if (free(...spot(12), f, 28, 15, true)) { const [x, z] = spot(12); tailgate(x, z, f, 28, 15, seed); continue; }
        if (free(...spot(8), f, 16, 8, true)) { const [x, z] = spot(8); terrace(x, z, f, 16, 8, seed); continue; }
      }
      if (zone !== 'downtown') {
        const h = hash01(i, side, 21);
        if (inSightline(...spot(9))) { if (h < 0.72 && free(...spot(4.4), f, 9, 1.6)) { const [x, z] = spot(4.4); bed(x, z, f, 9); } continue; }
        if (h < 0.45 && free(...spot(10), f, 11, 11)) { const [x, z] = spot(10); garden(x, z, f, 4.2); continue; }
        if (h > 0.5 && free(...spot(9), f, 16, 7)) { const [x, z] = spot(9); terrace(x, z, f, 16, 7, seed); continue; }
      } else if (hash01(i, side, 29) < 0.45 && free(...spot(5.0), f, 10, 3.2, true)) {
        const [x, z] = spot(5.0);
        terrace(x, z, f, 10, 3.2, seed);
        continue;
      }
      if (hash01(i, side, 33) < 0.72 && free(...spot(4.6), f, 9, 1.6, zone === 'downtown')) { const [x, z] = spot(4.6); bed(x, z, f, 9); }
    }
  }

  const noShadow = new Set(['asphalt', 'stall', 'soil', 'mums', 'person']);
  for (const { shape, color, items } of lists.values()) {
    const mesh = new THREE.InstancedMesh(SHAPES[shape](), solid(color, { roughness: 0.85, flatShading: shape === 'shrub' || shape === 'mums' }), items.length);
    items.forEach((mm, i) => mesh.setMatrixAt(i, mm));
    mesh.castShadow = !noShadow.has(shape);
    mesh.receiveShadow = true;
    mesh.name = `Site:${shape}`;
    group.add(mesh);
  }
  group.userData.used = used;
  return group;
}
