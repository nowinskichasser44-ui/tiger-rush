import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex,
  PALETTE,
  mat,
  solid,
  wallMaterial,
  roofMaterial,
  scoreboardTexture,
  stadiumFasciaTexture,
  midfieldLogoTexture,
  endzoneWordTexture,
  hotelSignTexture,
  lampPoolTexture
} from './style.js';
import { HALF_ROAD_WIDTH, CURB_W } from './track.js';

const dummy = new THREE.Object3D();

function instanced(geo, material, items, place) {
  if (!items.length) return null;
  const m = new THREE.InstancedMesh(geo, material, items.length);
  items.forEach((it, i) => {
    place(dummy, it, i);
    dummy.updateMatrix();
    m.setMatrixAt(i, dummy.matrix);
  });
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * Scale BoxGeometry side UVs to world meters so wallMaterial() bay/floor textures
 * tile at the exact same architectural scale as OSM extruded buildings.
 */
function createWorldUvBox(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  // BoxGeometry face order: +x (d x h), -x (d x h), +y (w x d), -y (w x d), +z (w x h), -z (w x h)
  const faceDims = [
    [d, h], [d, h],
    [w, d], [w, d],
    [w, h], [w, h]
  ];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = faceDims[f];
    const base = f * 4;
    // Flip V on side walls so windows read upright (matching facadeTexture flipY=false)
    const isSide = f !== 2 && f !== 3;
    for (let k = 0; k < 4; k++) {
      const u0 = uv.getX(base + k);
      const v0 = uv.getY(base + k);
      uv.setXY(base + k, u0 * fw, isSide ? (1 - v0) * fh : v0 * fh);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Round low-poly trees; supports spring redbuds (pink) and autumn foliage palette.
 */
export function buildTrees(points, seed = 11, redbudShare = 0.18, autumn = false) {
  let s = seed;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const group = new THREE.Group();
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6);
  trunkGeo.translate(0, 1.6, 0);
  const crownGeo = new THREE.IcosahedronGeometry(2.6, 1);
  const pos = crownGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = 0.88 + ((((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1) * 0.22;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.82, pos.getZ(i) * k);
  }
  crownGeo.computeVertexNormals();

  const leafColors = autumn ? PALETTE.autumnLeaves : PALETTE.leaves;
  const effectiveRedbud = autumn ? 0 : redbudShare;

  const items = points.map((p) => ({
    ...p,
    s: 0.8 + r() * 0.6,
    rot: r() * 6.28,
    kind: r() < effectiveRedbud ? 'redbud' : Math.floor(r() * leafColors.length)
  }));

  const trunks = instanced(trunkGeo, solid(PALETTE.trunk, { roughness: 1 }), items, (d, it) => {
    d.position.set(it.x, 0, it.z);
    d.rotation.set(0, it.rot, 0);
    d.scale.setScalar(it.s);
  });
  if (trunks) group.add(trunks);

  const kinds = effectiveRedbud > 0 ? ['redbud', ...leafColors.keys()] : [...leafColors.keys()];
  for (const k of kinds) {
    const sub = items.filter((it) => it.kind === k);
    const color = k === 'redbud' ? PALETTE.redbud : leafColors[k];
    const crowns = instanced(crownGeo, solid(color, { roughness: 0.9, flatShading: true }), sub, (d, it) => {
      const sc = it.s * (k === 'redbud' ? 0.8 : 1);
      d.position.set(it.x, 3.2 * it.s + 1.6 * sc, it.z);
      d.rotation.set(0, it.rot, 0);
      d.scale.setScalar(sc);
    });
    if (crowns) group.add(crowns);
  }
  return group;
}

/**
 * Stylized low-poly 3D grass blade tufts & clover clusters (1 single non-shadowed InstancedMesh draw call)
 * adding rich diorama turf depth along lawns and grassy shoulders with negligible GPU cost.
 */
export function buildGrassTufts(points) {
  if (!points.length) return null;
  const group = new THREE.Group();
  group.name = 'GrassTufts';
  const blades = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.25;
    const cone = new THREE.ConeGeometry(0.16, 0.52, 3, 1);
    cone.translate(0, 0.24, 0);
    cone.rotateZ(0.26);
    cone.rotateY(a);
    cone.translate(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
    const ni = cone.index ? cone.toNonIndexed() : cone;
    ni.deleteAttribute('uv');
    blades.push(ni);
  }
  const tuftGeo = mergeGeometries(blades, false);
  blades.forEach((b) => b.dispose());

  const tuftMat = mat('grassTuftMat', () =>
    new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true })
  );
  const mesh = new THREE.InstancedMesh(tuftGeo, tuftMat, points.length);
  const colors = [0x5e9a45, 0x6faa4e, 0x4f8a3c, 0x7cb356];
  const col = new THREE.Color();
  points.forEach((p, i) => {
    dummy.position.set(p.x, 0.01, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.s, p.sy, p.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(colors[i % colors.length]));
  });
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

/** Wooded Missouri hills around the edge of the map, so the horizon is never an empty line. */
export function buildTreeline(bbox, autumn = false, blocked = () => false) {
  const group = new THREE.Group();
  group.name = 'Treeline';
  const cx = (bbox.minX + bbox.maxX) / 2, cy = (bbox.minY + bbox.maxY) / 2;
  const rx = (bbox.maxX - bbox.minX) / 2 + 70, ry = (bbox.maxY - bbox.minY) / 2 + 70;
  const colors = autumn ? [0x9a6a3a, 0xa8432b, 0x7d7f42] : [0x4b7a3f, 0x5c8a4a, 0x3f6b3a];
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const n = Math.min(260, Math.round((rx + ry) * 0.42));
  const lists = [[], [], []];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, k = (((Math.sin(i * 91.7) * 43758.5) % 1) + 1) % 1;
    const p = 4; // rounded-rectangle ring that hugs the map
    const c = Math.cos(a), s = Math.sin(a), r = 1 / Math.pow(Math.abs(c) ** p + Math.abs(s) ** p, 1 / p);
    const it = { x: cx + c * r * (rx + k * 60), z: -(cy + s * r * (ry + k * 60)), w: 17 + k * 14, h: 9 + k * 10, rot: k * 6 };
    if (!blocked(it.x, it.z, it.w)) lists[i % 3].push(it);
  }
  lists.forEach((items, i) => {
    const m = instanced(geo, solid(colors[i], { roughness: 1, flatShading: true }), items, (d, it) => {
      d.position.set(it.x, 1, it.z);
      d.rotation.set(0, it.rot, 0);
      d.scale.set(it.w, it.h, it.w);
    });
    if (m) { m.castShadow = false; group.add(m); }
  });
  return group;
}

/**
 * Black campus lampposts with cached glow pool texture (0 texture leak)
 * and 4 dynamic pooled PointLights at dusk/night.
 */
export function buildLampposts(points, preset = 'afternoon') {
  const g = new THREE.Group();
  const isNight = preset === 'night';
  const isDusk = preset === 'dusk';
  const litUp = isNight || isDusk;

  const iron = solid(PALETTE.ironBlack, { roughness: 0.6 });
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.14, 4.2, 6);
  poleGeo.translate(0, 2.1, 0);
  const headGeo = new THREE.SphereGeometry(0.32, 8, 6);
  headGeo.translate(0, 4.45, 0);
  const capGeo = new THREE.ConeGeometry(0.3, 0.35, 6);
  capGeo.translate(0, 4.85, 0);
  const litMat = mat(`lampHead:${preset}`, () =>
    new THREE.MeshStandardMaterial({
      color: PALETTE.lampGlow,
      emissive: PALETTE.lampGlow,
      emissiveIntensity: isNight ? 2.1 : isDusk ? 1.4 : 0.35,
      roughness: 0.35
    })
  );
  const place = (d, p) => {
    d.position.set(p.x, 0, p.z);
    d.rotation.set(0, 0, 0);
    d.scale.setScalar(1);
  };
  for (const [geo, m] of [[poleGeo, iron], [headGeo, litMat], [capGeo, iron]]) {
    const mesh = instanced(geo, m, points, place);
    if (mesh) {
      mesh.castShadow = geo === poleGeo;
      g.add(mesh);
    }
  }

  const pooledLights = [];
  if (litUp && points.length > 0) {
    const poolGeo = new THREE.PlaneGeometry(14, 14);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = mat(`lampPoolMat:${isNight}`, () =>
      new THREE.MeshBasicMaterial({
        map: lampPoolTexture(isNight),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    const pools = instanced(poolGeo, poolMat, points, (d, p) => {
      d.position.set(p.x, 0.11, p.z);
      d.rotation.set(0, 0, 0);
      d.scale.setScalar(1);
    });
    if (pools) {
      pools.castShadow = false;
      pools.receiveShadow = false;
      g.add(pools);
    }

    const lightCount = Math.min(4, points.length);
    for (let i = 0; i < lightCount; i++) {
      const pl = new THREE.PointLight(PALETTE.lampGlow, isNight ? 36 : 20, isNight ? 34 : 26, 1.7);
      pl.position.set(points[i].x, 4.8, points[i].z);
      g.add(pl);
      pooledLights.push(pl);
    }
  }

  g.userData.updateLights = (targetPos) => {
    if (!pooledLights.length || !points.length) return;
    const best = [];
    for (let i = 0; i < points.length; i++) {
      const dx = points[i].x - targetPos.x;
      const dz = points[i].z - targetPos.z;
      const d2 = dx * dx + dz * dz;
      if (best.length < pooledLights.length) {
        best.push({ p: points[i], d2 });
        best.sort((a, b) => a.d2 - b.d2);
      } else if (d2 < best[best.length - 1].d2) {
        best[best.length - 1] = { p: points[i], d2 };
        best.sort((a, b) => a.d2 - b.d2);
      }
    }
    for (let i = 0; i < best.length; i++) {
      pooledLights[i].position.set(best[i].p.x, 4.8, best[i].p.z);
    }
  };

  return g;
}

/** Knee-high posts with a sagging chain between them, along a ring of [x,z] points. */
export function buildChainFence(ringXZ, spacing = 3.2) {
  const pts = [];
  for (let i = 0; i < ringXZ.length - 1; i++) {
    const [ax, az] = ringXZ[i];
    const [bx, bz] = ringXZ[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / spacing));
    for (let k = 0; k < n; k++) pts.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n });
  }
  const g = new THREE.Group();
  const postGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.75, 5);
  postGeo.translate(0, 0.375, 0);
  const posts = instanced(postGeo, solid(PALETTE.ironBlack, { roughness: 0.6 }), pts, (d, p) => {
    d.position.set(p.x, 0, p.z);
    d.rotation.set(0, 0, 0);
    d.scale.setScalar(1);
  });
  if (posts) {
    posts.castShadow = false;
    g.add(posts);
  }
  const seg = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (Math.hypot(b.x - a.x, b.z - a.z) > spacing * 2) continue;
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    seg.push(a.x, 0.68, a.z, mx, 0.5, mz, mx, 0.5, mz, b.x, 0.68, b.z);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  g.add(new THREE.LineSegments(lg, mat('chainLine', () => new THREE.LineBasicMaterial({ color: PALETTE.ironBlack }))));
  return g;
}

/**
 * The six Ionic columns on Francis Quad (photos 06, 12). Built ~15% over life size so they
 * read from the kart: stepped stone platform, square plinths, torus bases, fluted shafts with
 * entasis, Ionic capitals (echinus, paired volutes, thin abacus). No entablature — as on site.
 */
export function buildTheColumns(x, z) {
  const g = new THREE.Group();
  g.name = 'TheColumns';
  g.position.set(x, 0, z);
  const stone = solid(PALETTE.columnsStone, { roughness: 0.78 });
  const shade = solid(0xd9cfb8, { roughness: 0.85 });
  const S = 1.15;
  // two-step platform
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(27.5, 0.45, 5.6), shade);
  step1.position.y = 0.225;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(26.2, 0.45, 4.4), stone);
  step2.position.y = 0.675;
  g.add(step1, step2);

  // fluted shaft with entasis: 20 flutes carved into the radius
  const H = 10.2 * S;
  const shaft = new THREE.CylinderGeometry(0.6 * S, 0.72 * S, H, 40, 8);
  const p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const r = Math.hypot(px, pz);
    if (r < 0.05) continue;
    const t = (py + H / 2) / H; // 0 bottom .. 1 top
    const entasis = 1 + 0.06 * Math.sin(Math.PI * Math.min(1, t * 1.6)) ;
    const ang = Math.atan2(pz, px);
    const flute = 1 - 0.05 * Math.max(0, Math.cos(ang * 20));
    const k = entasis * flute;
    p.setXYZ(i, px * k, py, pz * k);
  }
  shaft.computeVertexNormals();
  const plinthGeo = new THREE.BoxGeometry(1.9 * S, 0.5, 1.9 * S);
  const torus1 = new THREE.TorusGeometry(0.8 * S, 0.17 * S, 6, 24).rotateX(Math.PI / 2);
  const torus2 = new THREE.TorusGeometry(0.74 * S, 0.12 * S, 6, 24).rotateX(Math.PI / 2);
  const echinus = new THREE.CylinderGeometry(0.82 * S, 0.66 * S, 0.45 * S, 24);
  const cushion = new THREE.CylinderGeometry(0.38 * S, 0.38 * S, 1.5 * S, 16).rotateX(Math.PI / 2); // runs front-back
  const volute = new THREE.TorusGeometry(0.3 * S, 0.1 * S, 6, 14); // spiral face, front & back
  const abacus = new THREE.BoxGeometry(2.05 * S, 0.22 * S, 1.75 * S);
  const top = 0.9 + 0.5 + 0.35 + H;
  for (let i = 0; i < 6; i++) {
    const cx = (-10 + i * 4) * 1.02;
    const add = (geo, m, y, xo = 0, zo = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(cx + xo, y, zo);
      g.add(o);
      return o;
    };
    add(plinthGeo, stone, 0.9 + 0.25);
    add(torus1, stone, 1.4 + 0.12);
    add(torus2, stone, 1.4 + 0.34);
    add(shaft, stone, 1.75 + H / 2);
    add(echinus, stone, top + 0.18 * S);
    for (const sx of [-1, 1]) {
      add(cushion, stone, top + 0.62 * S, sx * 0.62 * S);
      for (const sz of [-1, 1]) add(volute, shade, top + 0.62 * S, sx * 0.62 * S, sz * 0.76 * S);
    }
    add(abacus, stone, top + 1.05 * S);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** Jesse Hall: white drum, dark ribbed dome, lantern, and white north portico. */
export function buildJesseAccents(x, z, roofY, porticoZ) {
  const g = new THREE.Group();
  g.name = 'JesseAccents';
  const white = solid(PALETTE.whiteTrim, { roughness: 0.7 });
  const dark = solid(PALETTE.domeDark, { roughness: 0.55, metalness: 0.15 });
  const drum = new THREE.Group();
  drum.position.set(x, roofY, z);
  const add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; drum.add(o); return o; };
  add(new THREE.CylinderGeometry(8.6, 9.0, 3.2, 16), white, 1.6);
  add(new THREE.CylinderGeometry(7.2, 7.4, 8.8, 16), white, 7.6);
  const winGeo = new THREE.BoxGeometry(1.1, 4.6, 0.3);
  const glass = solid(PALETTE.glass, { roughness: 0.3 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const w = new THREE.Mesh(winGeo, glass);
    w.position.set(Math.sin(a) * 7.3, 7.8, Math.cos(a) * 7.3);
    w.rotation.y = a;
    drum.add(w);
  }
  add(new THREE.CylinderGeometry(7.6, 7.6, 0.8, 16), white, 12.3);
  add(new THREE.SphereGeometry(7.0, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), dark, 12.7);
  const rib = new THREE.TorusGeometry(7.05, 0.18, 4, 16, Math.PI / 2);
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(rib, white);
    m.position.y = 12.7;
    m.rotation.set(0, (i / 12) * Math.PI * 2, 0);
    drum.add(m);
  }
  add(new THREE.CylinderGeometry(1.6, 1.8, 3.4, 10), white, 21.2);
  add(new THREE.ConeGeometry(1.5, 4.5, 10), white, 25.1);
  g.add(drum);

  const p = new THREE.Group();
  p.position.set(x, 0, porticoZ);
  const col = new THREE.CylinderGeometry(0.45, 0.52, 10.5, 10);
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(col, white);
    c.position.set(-9.5 + i * 3.8, 5.25, -2.6);
    p.add(c);
  }
  const ent = new THREE.Mesh(new THREE.BoxGeometry(23, 1.4, 6), white);
  ent.position.set(0, 11.2, -1.5);
  p.add(ent);
  const ped = new THREE.Shape();
  ped.moveTo(-11.8, 0); ped.lineTo(11.8, 0); ped.lineTo(0, 4); ped.closePath();
  const pm = new THREE.Mesh(new THREE.ExtrudeGeometry(ped, { depth: 6, bevelEnabled: false }), white);
  pm.position.set(0, 11.9, -4.5);
  p.add(pm);
  const steps = new THREE.Mesh(new THREE.BoxGeometry(24, 0.9, 4), solid(PALETTE.stepsStone));
  steps.position.set(0, 0.45, -5.5);
  p.add(steps);
  g.add(p);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** Distant skyline: two power-plant smokestacks. */
export function buildSmokestacks(points) {
  const g = new THREE.Group();
  const m = solid(PALETTE.waterTowerWhite, { roughness: 0.8 });
  const band = solid(PALETTE.smokestackBand, { roughness: 0.8 });
  for (const [x, z] of points) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 72, 12), m);
    s.position.set(x, 36, z);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.3, 3, 12), band);
    b.position.set(x, 68, z);
    g.add(s, b);
  }
  return g;
}

/** Distant skyline: White Water Tower. */
export function buildWaterTower(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const white = solid(PALETTE.waterTowerWhite, { roughness: 0.72 });
  const stem = solid(PALETTE.leadRoof, { roughness: 0.75 });
  const riser = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 44, 10), white);
  riser.position.y = 22;
  g.add(riser);
  const legGeo = new THREE.CylinderGeometry(0.45, 0.55, 44, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const leg = new THREE.Mesh(legGeo, stem);
    leg.position.set(Math.cos(a) * 6.5, 21.5, Math.sin(a) * 6.5);
    leg.rotation.z = Math.cos(a) * 0.08;
    leg.rotation.x = -Math.sin(a) * 0.08;
    g.add(leg);
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 8.8, 12, 16), white);
  tank.position.y = 50;
  const domeTop = new THREE.Mesh(new THREE.SphereGeometry(9.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), white);
  domeTop.position.y = 56;
  const domeBot = new THREE.Mesh(new THREE.SphereGeometry(8.8, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), white);
  domeBot.position.y = 44;
  const finial = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.0, 8), white);
  finial.position.y = 67.2;
  g.add(tank, domeTop, domeBot, finial);
  return g;
}

/**
 * Lowry & Grand landmark 2 (P0 #3): Authentic Memorial Union Gothic Bell Tower & Pointed Archway.
 * Aligned directly to the track frame passing through the tower.
 * - True extruded Gothic pointed stone arch portal (opening 13.8 m wide, apex 9.2 m high >= 6 m)
 * - Side stone walls sit strictly outside the road corridor (corridor_scan safe!)
 * - Square Gothic belfry with lancet windows, round clocks, crenellated parapet & corner pinnacles
 *   (no hardcoded barrierPts; inner bend barrier is generated from track.frames in track.js).
 */
export function buildMemorialUnionArch(towerBBox, track, preset = 'afternoon') {
  const g = new THREE.Group();
  g.name = 'MemorialUnionArch';
  const isLit = preset === 'night' || preset === 'dusk';

  const stone = wallMaterial('ashlar'); // rough-cut stone, as on the building wings
  const trim = solid(0xe6dabd, { roughness: 0.78 });
  const glass = solid(PALETTE.glass, { roughness: 0.3 });
  const iron = solid(PALETTE.ironBlack, { roughness: 0.6 });
  const clockFaceMat = mat(`muClock:${isLit}`, () =>
    new THREE.MeshStandardMaterial({
      color: PALETTE.whiteTrim,
      emissive: isLit ? PALETTE.windowLit : 0x000000,
      emissiveIntensity: isLit ? 0.9 : 0,
      roughness: 0.45
    })
  );

  // Align tower center & orientation directly to the track frame passing through Memorial Union Tower
  const rawX = (towerBBox.minX + towerBBox.maxX) / 2;
  const rawZ = -(towerBBox.minY + towerBBox.maxY) / 2;
  const near = track.getNearestTrackFrame(rawX, rawZ);
  const frame = near.frame;

  const tower = new THREE.Group();
  tower.position.set(frame.pos.x, 0, frame.pos.z);
  // Local +Z = road tangent direction, local +X = road right direction
  tower.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);

  // 1. Extruded Gothic Pointed Arch Portal spanning across the road (local X = width, local Z = tunnel depth)
  // Opening derives from the road: half-width + curb + trackside wall + 0.3 m air on each side.
  const openHalfW = HALF_ROAD_WIDTH + CURB_W + 1.1;
  const portalHalfW = openHalfW + 3.7;
  const springY = 6.0;
  const apexY = 10.8; // >= 6 m overhead clearance
  const portalTopY = 16.0;
  const tunnelDepth = 12.6;

  const archShape = new THREE.Shape();
  archShape.moveTo(-portalHalfW, 0);
  archShape.lineTo(-openHalfW, 0);
  archShape.lineTo(-openHalfW, springY);
  archShape.quadraticCurveTo(-openHalfW * 0.58, apexY * 0.92, 0, apexY);
  archShape.quadraticCurveTo(openHalfW * 0.58, apexY * 0.92, openHalfW, springY);
  archShape.lineTo(openHalfW, 0);
  archShape.lineTo(portalHalfW, 0);
  archShape.lineTo(portalHalfW, portalTopY);
  archShape.lineTo(-portalHalfW, portalTopY);
  archShape.closePath();

  const portalGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: tunnelDepth,
    bevelEnabled: false,
    curveSegments: 14
  });
  portalGeo.translate(0, 0, -tunnelDepth / 2);
  const portalMesh = new THREE.Mesh(portalGeo, stone);
  tower.add(portalMesh);

  // Crisp Gothic stone molding / arch hood outline on entry & exit faces (local z = ±tunnelDepth/2)
  const trimShape = new THREE.Shape();
  const mOut = openHalfW + 0.55;
  const mApex = apexY + 0.65;
  trimShape.moveTo(-mOut, springY);
  trimShape.quadraticCurveTo(-mOut * 0.58, mApex * 0.92, 0, mApex);
  trimShape.quadraticCurveTo(mOut * 0.58, mApex * 0.92, mOut, springY);
  trimShape.lineTo(openHalfW, springY);
  trimShape.quadraticCurveTo(openHalfW * 0.58, apexY * 0.92, 0, apexY);
  trimShape.quadraticCurveTo(-openHalfW * 0.58, apexY * 0.92, -openHalfW, springY);
  trimShape.closePath();

  const moldGeo = new THREE.ExtrudeGeometry(trimShape, { depth: 0.45, bevelEnabled: false, curveSegments: 14 });
  const moldEntry = new THREE.Mesh(moldGeo, trim);
  moldEntry.position.z = -tunnelDepth / 2 - 0.25;
  const moldExit = new THREE.Mesh(moldGeo, trim);
  moldExit.position.z = tunnelDepth / 2 - 0.2;
  tower.add(moldEntry, moldExit);

  // Horizontal Gothic stringcourse belt above the portal
  const belt = new THREE.Mesh(new THREE.BoxGeometry(portalHalfW * 2 + 0.8, 0.85, tunnelDepth + 0.8), trim);
  belt.position.y = portalTopY + 0.35;
  tower.add(belt);

  // 2. Square Gothic Bell Tower rising above the arch
  const shaftW = portalHalfW * 2 - 4.8;
  const shaftD = tunnelDepth;
  const shaftH = 28.5;
  const shaft = new THREE.Mesh(createWorldUvBox(shaftW, shaftH, shaftD), stone);
  shaft.position.y = portalTopY + shaftH / 2;
  tower.add(shaft);

  // Stepped corner buttresses on all 4 corners (placed outside road at x = ±9.4 -> strictly outside corridor!)
  const buttressGeo = createWorldUvBox(2.0, portalTopY + 28.7, 2.0);
  for (const bx of [-(shaftW / 2 + 0.6), shaftW / 2 + 0.6]) {
    for (const bz of [-shaftD / 2, shaftD / 2]) {
      const bMesh = new THREE.Mesh(buttressGeo, stone);
      bMesh.position.set(bx, (portalTopY + 28.7) / 2, bz);
      tower.add(bMesh);
    }
  }

  // Tall Gothic lancet window pairs on entry & exit faces (local -Z and +Z)
  const lancetGeo = new THREE.BoxGeometry(1.5, 8.2, 0.35);
  const lancetMullGeo = new THREE.BoxGeometry(0.18, 8.2, 0.42);
  for (const fz of [-shaftD / 2 - 0.08, shaftD / 2 + 0.08]) {
    // Upper tall belfry lancets (y = 33.5)
    for (const lx of [-4.2, -2.0, 2.0, 4.2]) {
      const w = new THREE.Mesh(lancetGeo, glass);
      w.position.set(lx, 33.5, fz);
      const m = new THREE.Mesh(lancetMullGeo, trim);
      m.position.set(lx, 33.5, fz);
      tower.add(w, m);
    }
    // Lower side lancets flanking the clock (y = 22.5)
    for (const lx of [-4.6, 4.6]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5.2, 0.35), glass);
      w.position.set(lx, 22.5, fz);
      tower.add(w);
    }
  }

  // 3. Round Gothic Clocks on all 4 faces at y = 22.8 m
  const clockGeo = new THREE.CylinderGeometry(2.3, 2.3, 0.35, 18);
  const rimGeo = new THREE.TorusGeometry(2.35, 0.2, 6, 18);
  const handH = new THREE.BoxGeometry(0.2, 1.4, 0.45);
  const handM = new THREE.BoxGeometry(1.2, 0.2, 0.45);

  for (const s of [-1, 1]) {
    // Front/back faces along road (local Z)
    const cf = new THREE.Mesh(clockGeo, clockFaceMat);
    cf.position.set(0, 22.8, s * (shaftD / 2 + 0.1));
    cf.rotation.x = Math.PI / 2;
    const cr = new THREE.Mesh(rimGeo, trim);
    cr.position.set(0, 22.8, s * (shaftD / 2 + 0.25));
    const h1 = new THREE.Mesh(handH, iron);
    h1.position.set(0, 23.3, s * (shaftD / 2 + 0.28));
    const h2 = new THREE.Mesh(handM, iron);
    h2.position.set(0.45, 22.8, s * (shaftD / 2 + 0.28));
    tower.add(cf, cr, h1, h2);

    // Side faces (local X)
    const sf = new THREE.Mesh(clockGeo, clockFaceMat);
    sf.position.set(s * (shaftW / 2 + 0.1), 22.8, 0);
    sf.rotation.z = Math.PI / 2;
    tower.add(sf);
  }

  // 4. Flat Gothic Crenellated Parapet Crown + 4 Tall Corner Pinnacles (faithful to reference photos)
  const crownY = portalTopY + shaftH; // 43.0 m
  const crownBelt = new THREE.Mesh(new THREE.BoxGeometry(shaftW + 1.4, 1.2, shaftD + 1.4), trim);
  crownBelt.position.y = crownY;
  tower.add(crownBelt);

  // Parapet battlements along all 4 edges
  const merlonGeo = new THREE.BoxGeometry(1.1, 2.2, 0.9);
  for (let mx = -(shaftW / 2 - 2.2); mx <= shaftW / 2 - 2.1; mx += 2.4) {
    for (const mz of [-shaftD / 2 + 0.2, shaftD / 2 - 0.2]) {
      const m = new THREE.Mesh(merlonGeo, stone);
      m.position.set(mx, crownY + 1.6, mz);
      tower.add(m);
    }
  }
  for (let mz = -4.2; mz <= 4.2; mz += 2.1) {
    for (const mx of [-shaftW / 2 + 0.2, shaftW / 2 - 0.2]) {
      const m = new THREE.Mesh(merlonGeo, stone);
      m.position.set(mx, crownY + 1.6, mz);
      m.rotation.y = Math.PI / 2;
      tower.add(m);
    }
  }

  // 4 tall iconic Gothic corner pinnacles + intermediate spirelets
  const pinShaftGeo = new THREE.BoxGeometry(1.7, 4.8, 1.7);
  const pinSpireGeo = new THREE.ConeGeometry(1.25, 6.2, 4);
  for (const bx of [-shaftW / 2 + 0.2, shaftW / 2 - 0.2]) {
    for (const bz of [-shaftD / 2 + 0.2, shaftD / 2 - 0.2]) {
      const ps = new THREE.Mesh(pinShaftGeo, stone);
      ps.position.set(bx, crownY + 2.4, bz);
      const pc = new THREE.Mesh(pinSpireGeo, trim);
      pc.position.set(bx, crownY + 7.9, bz);
      pc.rotation.y = Math.PI / 4;
      tower.add(ps, pc);
    }
  }
  // Intermediate smaller gothic finials
  const smallFinial = new THREE.ConeGeometry(0.55, 3.2, 4);
  for (const ix of [-3.2, 0, 3.2]) {
    for (const iz of [-shaftD / 2 + 0.2, shaftD / 2 - 0.2]) {
      const sf = new THREE.Mesh(smallFinial, trim);
      sf.position.set(ix, crownY + 4.1, iz);
      sf.rotation.y = Math.PI / 4;
      tower.add(sf);
    }
  }

  g.add(tower);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** Lowry landmark 3: Speakers Circle circular paved plaza. */
export function buildSpeakersCircle(x, z) {
  const g = new THREE.Group();
  g.name = 'SpeakersCircle';
  g.position.set(x, 0.055, z);
  const outer = new THREE.Mesh(new THREE.RingGeometry(13.5, 16.5, 32), solid(PALETTE.stepsStone, { roughness: 0.95 }));
  outer.rotation.x = -Math.PI / 2;
  const inner = new THREE.Mesh(new THREE.CircleGeometry(13.5, 32), solid(PALETTE.plaza, { roughness: 0.95 }));
  inner.rotation.x = -Math.PI / 2;
  const accentRing = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.6, 32), solid(PALETTE.brickPaver, { roughness: 0.95 }));
  accentRing.rotation.x = -Math.PI / 2;
  accentRing.position.y = 0.008;
  g.add(outer, inner, accentRing);
  return g;
}

/**
 * Build a triangular prism grass hillside sloping DOWN toward +Z (South, facing Faurot Field).
 * North ridge at z = zNorth has height `crestH`, sloping smoothly to height 0 at z = zSouth.
 */
function buildSouthFacingSlopeMesh(xMin, xMax, zNorth, zSouth, crestH, matGrass) {
  const width = xMax - xMin;
  const depth = zSouth - zNorth;
  // Build cross-section in local XY where local X = south distance (0..depth), local Y = height (crestH..0)
  // Include a brief back ramp on the north side so the hill looks solid from the north approach too.
  const backLen = 9;
  const shape = new THREE.Shape();
  shape.moveTo(-backLen, 0);
  shape.lineTo(0, crestH);       // crest ridge at north
  shape.lineTo(depth, 0);        // foot of south-facing slope at Faurot Field
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  // Rotate so local X -> +Z (South), local Y -> +Y (Up), local Z (extrude 0..width) -> +X (East)
  geo.rotateY(-Math.PI / 2);
  // After rotateY(-pi/2): (x, y, z) -> (-z, y, x). So z in [0..width] maps to x in [-width..0].
  geo.translate(xMax, 0, zNorth);
  const mesh = new THREE.Mesh(geo, matGrass);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Build an unmistakable extruded white-stone capital "M" laid directly onto a south-facing slope,
 * oriented UPRIGHT when viewed from the South (Faurot Field & Grandstands).
 */
function buildWhiteRockM(cx, zNorth, zSouth, crestH, widthM, heightM, matWhite) {
  const hw = widthM * 0.5;
  const hh = heightM * 0.5;
  const stem = widthM * 0.18;

  // Capital "M" in 2D (u: West->East, v: Bottom/South -> Top/North)
  // Center V apex points DOWN/SOUTH so viewed from South it reads "M" (never "W")!
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh);
  s.lineTo(-hw, hh);
  s.lineTo(-hw + stem, hh);
  s.lineTo(0, -hh * 0.15);          // upper valley of center V
  s.lineTo(hw - stem, hh);
  s.lineTo(hw, hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw - stem, -hh);
  s.lineTo(hw - stem, hh * 0.25);
  s.lineTo(0, -hh * 0.85);          // lower tip of center V pointing South
  s.lineTo(-hw + stem, hh * 0.25);
  s.lineTo(-hw + stem, -hh);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.45, bevelEnabled: false });
  const depth = zSouth - zNorth;
  const slopeAngle = Math.atan2(crestH, depth);
  const mesh = new THREE.Mesh(geo, matWhite);
  // Tilt so +Y (top of M) goes Up+North along the slope, +Z (face) points Up+South toward the field!
  mesh.rotation.x = -(Math.PI / 2 - slopeAngle);
  const midZ = (zNorth + zSouth) * 0.5;
  const midY = crestH * 0.5 + 0.12;
  mesh.position.set(cx, midY, midZ);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Stadium & Grand landmark (P0 #1 + P1 #5):
 * - Grandstands sized & checked via track.isBoxClearOfCorridor (zero overlap at (-166, -559)!)
 * - Authentic North South-Facing Grassy Rock M Slope (~8.2 m crest) with huge upright white "M"
 * - Faurot Field yard lines, Black & Gold endzones, South Scoreboard, 4 Light Towers
 * - Braking warning signs ahead of Rock M crest on Grand Tour.
 */
function crowdTexture() {
  return canvasTex(512, 256, (g, w, h) => {
    const rows = 14, rh = h / rows;
    let s = 77;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const shirts = ['#f1b82d', '#f1b82d', '#17181b', '#17181b', '#f4efe6', '#d9a020'];
    const skin = ['#e0b48c', '#b98460', '#8a5a3c', '#f0cba6'];
    for (let i = 0; i < rows; i++) {
      g.fillStyle = i % 2 ? '#a9a498' : '#9d988c';
      g.fillRect(0, i * rh, w, rh);
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.fillRect(0, i * rh + rh - 3, w, 3);
      for (let x = 4; x < w; x += 11) {
        if (r() < 0.16) continue;
        g.fillStyle = shirts[Math.floor(r() * shirts.length)];
        g.fillRect(x, i * rh + 6, 8, rh - 8);
        g.fillStyle = skin[Math.floor(r() * skin.length)];
        g.fillRect(x + 2, i * rh + 1, 4.5, 5);
      }
    }
    g.fillStyle = '#b9b3a6';
    g.fillRect(0, 0, 12, h); // aisle stairs
  });
}

export function buildMemorialStadium(stadiumBBox, track, preset = 'afternoon', showRockMWarning = false) {
  const g = new THREE.Group();
  g.name = 'MemorialStadium';
  const isLit = preset === 'night' || preset === 'dusk';

  const concrete = solid(PALETTE.stadium, { roughness: 0.88 });
  const darkConcrete = solid(PALETTE.stadiumDark, { roughness: 0.85 });
  const gold = solid(PALETTE.gold, {
    roughness: 0.45,
    emissive: isLit ? PALETTE.gold : 0x000000,
    emissiveIntensity: isLit ? 0.25 : 0
  });
  const black = solid(PALETTE.black, { roughness: 0.7 });
  const whiteStone = solid(PALETTE.waterTowerWhite, { roughness: 0.85 });
  const grassSlope = solid(PALETTE.lawnLight, { roughness: 0.94 });
  const iron = solid(PALETTE.ironBlack, { roughness: 0.6 });
  const floodMat = mat(`stadiumFlood:${isLit}`, () =>
    new THREE.MeshStandardMaterial({
      color: PALETTE.lampGlow,
      emissive: PALETTE.lampGlow,
      emissiveIntensity: isLit ? 2.2 : 0.7
    })
  );

  // Derive field center & Rock M launch coordinates from track turf frames + stadium bbox
  const jump = track.jumps?.[0];
  let launchFrame = null;
  if (jump) {
    launchFrame = track.frames.find((f) => f.arcLen >= jump.at_m) || null;
  }
  const fx = launchFrame ? launchFrame.pos.x : stadiumBBox ? (stadiumBBox.minX + stadiumBBox.maxX) / 2 - 5 : -275;
  const fieldCenterZ = stadiumBBox ? -(stadiumBBox.minY + stadiumBBox.maxY) / 2 + 4 : 460;
  const launchZ = launchFrame ? launchFrame.pos.z : 334;

  // 1. East & West terraced concrete grandstands (strictly checked against track corridor!)
  const standLen = 160;
  const standCenterZ = fieldCenterZ - 4; // z ≈ 376..536 (clear of Mick Deaver Dr curve at z=546..570!)
  const crowd = mat(`stadiumCrowd:${isLit}`, () => {
    const map = crowdTexture();
    return new THREE.MeshStandardMaterial({ map, roughness: 0.95, emissive: isLit ? 0xffffff : 0x000000, emissiveMap: map, emissiveIntensity: isLit ? 0.22 : 0 });
  });
  const pale = solid(0xcfc8b8, { roughness: 0.85 });
  const glassMat = solid(PALETTE.glass, { roughness: 0.25, metalness: 0.2 });
  const box = (m, w, h, d, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
  for (const side of [-1, 1]) {
    // how deep can this stand be without touching a road?
    let depth = 0;
    for (let tier = 0; tier < 4 && track.isBoxClearOfCorridor(fx + side * (50 + tier * 8.4), standCenterZ, 9.6, standLen, 1.2); tier++) depth = 9.6 + tier * 8.4;
    if (!depth) continue;
    const x0 = 45.2, z0 = standCenterZ - standLen / 2, z1 = standCenterZ + standLen / 2;
    // lower and upper bowl: raked seating with a walkway and a gold ribbon board between them
    const split = depth > 20 ? 0.52 : 1;
    const rake = (d0, y0, d1, y1) => {
      const a = [fx + side * (x0 + d0), y0], b = [fx + side * (x0 + d1), y1];
      const len = Math.hypot(d1 - d0, y1 - y0), pos = [], uv = [];
      const P = [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]];
      const U = [[0, 0], [0, len / 12], [standLen / 24, len / 12], [standLen / 24, 0]];
      for (const k of side > 0 ? [0, 3, 2, 0, 2, 1] : [0, 1, 2, 0, 2, 3]) { pos.push(...P[k]); uv.push(...U[k]); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      g.add(new THREE.Mesh(geo, crowd));
    };
    const dLow = depth * split - 1.5, yLow = 2.2 + dLow * 0.5;
    box(concrete, 0.8, 2.2, standLen, fx + side * x0, 1.1, standCenterZ);
    rake(0, 2.2, dLow, yLow);
    let top = yLow;
    if (split < 1) {
      box(gold, 0.6, 1.5, standLen, fx + side * (x0 + dLow + 1.2), yLow + 3.3, standCenterZ);
      box(darkConcrete, 0.5, 3, standLen, fx + side * (x0 + dLow + 1.8), yLow + 1.4, standCenterZ);
      top = yLow + 4 + (depth - dLow - 1.5) * 0.66;
      rake(dLow + 1.2, yLow + 4, depth, top);
    }
    // outside wall: concrete frame with open arches between the piers, as seen from the road
    const xb = fx + side * (x0 + depth);
    box(darkConcrete, 0.5, top, standLen, xb, top / 2, standCenterZ);
    for (let z = z0; z <= z1 + 0.1; z += 10) box(pale, 1.6, top + 1.2, 1.4, xb + side * 0.6, (top + 1.2) / 2, z);
    for (const y of [5.2, top * 0.62, top]) box(pale, 1.2, 0.8, standLen, xb + side * 0.5, y, standCenterZ);
    box(gold, 0.3, 1.2, standLen, xb + side * 1.2, top - 1.6, standCenterZ);
    for (const z of [z0, z1]) {
      const sh = new THREE.Shape();
      sh.moveTo(side * x0, 0); sh.lineTo(side * (x0 + depth), 0); sh.lineTo(side * (x0 + depth), top); sh.lineTo(side * (x0 + dLow), yLow); sh.lineTo(side * x0, 2.2); sh.closePath();
      const end = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }), concrete);
      end.position.set(fx, 0, z - 0.3);
      g.add(end);
    }
    // press box and suites on the west side
    if (side < 0 && depth > 20) {
      box(glassMat, 7, 5.4, standLen * 0.62, xb + 2.4, top + 3.2, standCenterZ);
      box(black, 8.4, 1.4, standLen * 0.64, xb + 2.4, top + 6.4, standCenterZ);
      box(gold, 8.6, 0.5, standLen * 0.645, xb + 2.4, top + 0.4, standCenterZ);
    }
  }

  // 2. Faurot Field: athletic turf apron + Black & Gold endzones + crisp white yard lines & sideline benches
  const fieldPad = new THREE.Mesh(new THREE.PlaneGeometry(86, 212), solid(PALETTE.turfDark, { roughness: 0.98 }));
  fieldPad.rotation.x = -Math.PI / 2;
  fieldPad.position.set(fx, 0.048, fieldCenterZ + 6);
  fieldPad.receiveShadow = true;
  g.add(fieldPad);

  // Subtle alternating mowed 10-yard turf bands across Faurot Field
  const turfStripeMat = solid(PALETTE.turfLight, { roughness: 0.98 });
  for (let yz = fieldCenterZ - 44; yz <= fieldCenterZ + 64; yz += 24) {
    const band = new THREE.Mesh(new THREE.PlaneGeometry(72, 12), turfStripeMat);
    band.rotation.x = -Math.PI / 2;
    band.position.set(fx, 0.056, yz);
    band.receiveShadow = true;
    g.add(band);
  }

  for (const [ez, word, rotZ] of [
    [fieldCenterZ - 64, 'MIZZOU', Math.PI],
    [fieldCenterZ + 84, 'TIGERS', Math.PI]
  ]) {
    const endzone = new THREE.Mesh(new THREE.PlaneGeometry(72, 18), black);
    endzone.rotation.x = -Math.PI / 2;
    endzone.position.set(fx, 0.088, ez);
    const trimN = new THREE.Mesh(new THREE.PlaneGeometry(72, 1.4), gold);
    trimN.rotation.x = -Math.PI / 2;
    trimN.position.set(fx, 0.092, ez - 8.5);
    const trimS = new THREE.Mesh(new THREE.PlaneGeometry(72, 1.4), gold);
    trimS.rotation.x = -Math.PI / 2;
    trimS.position.set(fx, 0.092, ez + 8.5);
    // Bold collegiate gold endzone lettering ("MIZZOU" / "TIGERS")
    const wordMat = mat(`ezWordMat:${word}`, () =>
      new THREE.MeshBasicMaterial({
        map: endzoneWordTexture(word),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      })
    );
    const wordPlane = new THREE.Mesh(new THREE.PlaneGeometry(54, 13.5), wordMat);
    wordPlane.rotation.x = -Math.PI / 2;
    wordPlane.rotation.z = rotZ;
    wordPlane.position.set(fx, 0.094, ez);
    wordPlane.castShadow = false;
    wordPlane.renderOrder = 2;
    g.add(endzone, trimN, trimS, wordPlane);
  }
  const yardMat = solid(PALETTE.turfLine, { roughness: 0.9 });
  const fiftyZ = fieldCenterZ + 10; // exact 50-yard line midpoint between North & South goal lines
  for (let yz = fieldCenterZ - 50; yz <= fieldCenterZ + 70; yz += 12) {
    const isFifty = Math.abs(yz - fiftyZ) < 0.5;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(70, isFifty ? 0.85 : 0.45), isFifty ? gold : yardMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(fx, 0.089, yz);
    g.add(line);
    // NCAA hash marks & yard-line number diamonds outside the center driving lane
    if (!isFifty) {
      for (const hx of [-24, -11, 11, 24]) {
        const hash = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.45), yardMat);
        hash.rotation.x = -Math.PI / 2;
        hash.position.set(fx + hx, 0.089, yz + 6);
        g.add(hash);
      }
    }
  }

  // Iconic 50-Yard-Line Center-Field Mizzou Block "M" Logo Medallion (sits cleanly above turf strip at y = 0.095)
  const logoMat = mat(`midfieldLogoMat:${isLit}`, () =>
    new THREE.MeshBasicMaterial({
      map: midfieldLogoTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3
    })
  );
  const centerLogo = new THREE.Mesh(new THREE.PlaneGeometry(25, 25), logoMat);
  centerLogo.rotation.x = -Math.PI / 2;
  // Orient upright for players plunging South off Rock M down Faurot Field!
  centerLogo.rotation.z = Math.PI;
  centerLogo.position.set(fx, 0.095, fiftyZ);
  centerLogo.castShadow = false;
  centerLogo.renderOrder = 3;
  g.add(centerLogo);
  // White sideline boundaries + sideline team benches & shelters (36 m off centerline, strictly outside road!)
  for (const side of [-1, 1]) {
    const sideline = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 166), yardMat);
    sideline.rotation.x = -Math.PI / 2;
    sideline.position.set(fx + side * 35.5, 0.088, fieldCenterZ + 10);
    g.add(sideline);
    for (const bz of [fieldCenterZ - 16, fieldCenterZ + 28]) {
      const bx = fx + side * 39.5;
      if (!track.isBoxClearOfCorridor(bx, bz, 3.0, 14, 1.0)) continue;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.55, 11.5), iron);
      bench.position.set(bx, 0.28, bz);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 12.5), side > 0 ? gold : black);
      canopy.position.set(bx + side * 0.4, 2.55, bz);
      g.add(bench, canopy);
    }
  }

  // 3. South Endzone Building + Giant Gold Scoreboard (centered on Faurot Field centerline, clear of exit bend)
  const sbX = fx;
  const sbZ = stadiumBBox ? -stadiumBBox.minY + 38 : 634;
  if (track.isBoxClearOfCorridor(sbX, sbZ, 74, 18, 1.0)) {
    const sbGroup = new THREE.Group();
    sbGroup.position.set(sbX, 0, sbZ);

    // Terraced south seating: steps up toward the south so the side facing the
    // field (and the Stadium Run start) reads as stands, not a blank wall.
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const h = 3.6 * (i + 1);
      const d = 16 - i * 3.2;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(74, h, d), i % 2 ? darkConcrete : concrete);
      tier.position.set(0, h / 2, 8 - d / 2);
      tier.castShadow = true;
      tier.receiveShadow = true;
      sbGroup.add(tier);
      // Seat rail on every step lip: alternating gold / black rows
      const rail = new THREE.Mesh(new THREE.BoxGeometry(74, 0.5, 0.5), i % 2 ? gold : black);
      rail.position.set(0, h + 0.25, 8 - d + 0.3);
      sbGroup.add(rail);
    }
    const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(76, 1.8, 4), gold);
    goldTrim.position.set(0, 18.9, 6);
    sbGroup.add(goldTrim);
    const fascia = new THREE.Mesh(
      new THREE.PlaneGeometry(72, 72 / 16),
      mat(`stadiumFascia:${isLit}`, () =>
        new THREE.MeshStandardMaterial({
          map: stadiumFasciaTexture(),
          emissive: 0xffffff,
          emissiveMap: stadiumFasciaTexture(),
          emissiveIntensity: isLit ? 0.55 : 0.12,
          roughness: 0.6
        })
      )
    );
    fascia.position.set(0, 72 / 32 + 0.4, -8.03);
    fascia.rotation.y = Math.PI;
    sbGroup.add(fascia);

    const sbFrame = new THREE.Mesh(new THREE.BoxGeometry(54, 24, 3.2), black);
    sbFrame.position.set(0, 32, 5.4);
    const sbBorder = new THREE.Mesh(new THREE.BoxGeometry(56, 26, 2.2), gold);
    sbBorder.position.set(0, 32, 6.2);
    const sbScreenMat = mat(`scoreboardMat:${isLit}`, () =>
      new THREE.MeshStandardMaterial({
        map: scoreboardTexture(),
        emissive: PALETTE.gold,
        emissiveMap: scoreboardTexture(),
        emissiveIntensity: isLit ? 1.15 : 0.45,
        roughness: 0.4
      })
    );
    const sbScreen = new THREE.Mesh(new THREE.PlaneGeometry(50, 21), sbScreenMat);
    sbScreen.position.set(0, 32, 3.65);
    sbScreen.rotation.y = Math.PI;
    sbGroup.add(sbBorder, sbFrame, sbScreen);
    g.add(sbGroup);
  }

  // 4. North Rock M South-Facing Grassy Hillside (crest ~8.5 m at north, steep 14° slope facing South!)
  // Central road chute x = fx ± 7.2 m stays clear for corridor_scan; ONE iconic giant white-stone "M"
  // laid flat on the wide south-facing hillside so it reads unmistakably as "M" from Faurot Field & grandstands!
  const zNorth = launchZ - 2;
  const zSouth = launchZ + 33; // 35 m steep south-facing slope (14° pitch, dramatic silhouette)
  const crestH = 8.5;

  // West main hillside carrying the giant Rock "M" (clear outside pylons at fx - 7.4)
  const westXMin = fx - 52;
  const chuteHalf = HALF_ROAD_WIDTH + CURB_W + 1.3; // pylons sit just outside the trackside wall
  const westXMax = fx - chuteHalf - 1.0;
  if (track.isBoxClearOfCorridor((westXMin + westXMax) / 2, (zNorth + zSouth) / 2, westXMax - westXMin, zSouth - zNorth, 0.6)) {
    g.add(buildSouthFacingSlopeMesh(westXMin, westXMax, zNorth, zSouth, crestH, grassSlope));
    g.add(buildWhiteRockM((westXMin + westXMax) / 2, zNorth, zSouth, crestH, 30, 24, whiteStone));
  }

  // Matching East south-facing lush green hillside framing the jump chute (clear outside pylons at fx + 7.4)
  const eastXMin = fx + chuteHalf + 1.0;
  const eastXMax = fx + 45;
  if (track.isBoxClearOfCorridor((eastXMin + eastXMax) / 2, (zNorth + zSouth) / 2, eastXMax - eastXMin, zSouth - zNorth, 0.6)) {
    g.add(buildSouthFacingSlopeMesh(eastXMin, eastXMax, zNorth, zSouth, crestH, grassSlope));
    // Low white limestone retaining curb at the foot of the east slope
    const footCurb = new THREE.Mesh(new THREE.BoxGeometry(eastXMax - eastXMin, 0.9, 1.2), whiteStone);
    footCurb.position.set((eastXMin + eastXMax) / 2, 0.45, zSouth + 0.4);
    g.add(footCurb);
  }

  // Gold launch pylons framing the Rock M take-off crest (strictly outside corridor at ±7.4 m)
  for (const s of [-1, 1]) {
    const px = fx + s * chuteHalf;
    if (track.isBoxClearOfCorridor(px, launchZ, 1.2, 1.2, 0.6)) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.95, 4.4, 0.95), gold);
      pylon.position.set(px, 2.2, launchZ);
      g.add(pylon);
    }
  }

  // Braking/caution chevron boards ahead of Rock M entry crest for Grand Tour (~7 m entry turn)
  if (showRockMWarning && launchFrame) {
    const redMat = solid(PALETTE.barrierRed, {
      emissive: isLit ? PALETTE.barrierRed : 0x000000,
      emissiveIntensity: isLit ? 0.35 : 0
    });
    const whiteMat = solid(PALETTE.barrierWhite, {
      emissive: isLit ? PALETTE.barrierWhite : 0x000000,
      emissiveIntensity: isLit ? 0.25 : 0
    });
    // Derive warning sign positions along the outside of the approach bend before Rock M
    const preIdx = Math.max(0, launchFrame.index - 18);
    for (const offIdx of [0, 4, 8]) {
      const f = track.frames[Math.min(track.frames.length - 1, preIdx + offIdx)];
      const wx = f.pos.x - f.right.x * 8.2;
      const wz = f.pos.z - f.right.z * 8.2;
      if (!track.isBoxClearOfCorridor(wx, wz, 2.8, 1.2, 0.6)) continue;
      const ry = Math.atan2(f.tangent.x, f.tangent.z);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.6, 0.25), iron);
      post.position.set(wx, 1.3, wz);
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 0.18), redMat);
      board.position.set(wx, 2.5, wz);
      board.rotation.y = ry;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.12, 0.22), whiteMat);
      stripe.position.set(wx, 2.5, wz);
      stripe.rotation.y = ry;
      g.add(post, board, stripe);
    }
  }

  // 5. Four tall stadium light towers (checked clear of track corridor)
  const towerPositions = [
    [fx - 76, standCenterZ - 76],
    [fx + 76, standCenterZ - 76],
    [fx - 76, standCenterZ + 76],
    [fx + 76, standCenterZ + 76]
  ];
  for (const [lx, lz] of towerPositions) {
    if (!track.isBoxClearOfCorridor(lx, lz, 4, 4, 1.0)) continue;
    const lt = new THREE.Group();
    lt.position.set(lx, 0, lz);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.5, 48, 8), iron);
    mast.position.y = 24;
    const rack = new THREE.Mesh(new THREE.BoxGeometry(11, 5.5, 1.8), iron);
    rack.position.y = 48.5;
    rack.rotation.y = lx < fx ? Math.PI / 4 : -Math.PI / 4;
    const bank = new THREE.Mesh(new THREE.BoxGeometry(9.8, 4.4, 2.1), floodMat);
    bank.position.y = 48.5;
    bank.rotation.y = rack.rotation.y;
    lt.add(mast, rack, bank);
    g.add(lt);
  }

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** Grand Tour landmark: elevated CH-HSMB Skybridge (bottom at y = 7.2 m >= 5 m). */
export function buildSkybridge(b, track) {
  const g = new THREE.Group();
  g.name = 'Skybridge';
  const cx = (b.minX + b.maxX) / 2;
  const cz = -(b.minY + b.maxY) / 2;
  const dx = b.maxX - b.minX;
  const dz = b.maxY - b.minY;
  const length = Math.hypot(dx, dz) + 6;

  const stone = solid(PALETTE.limestone, { roughness: 0.78 });
  const glass = solid(PALETTE.skybridgeGlass, { roughness: 0.25, metalness: 0.35 });
  const roof = solid(PALETTE.slateRoof, { roughness: 0.8 });

  const span = new THREE.Group();
  span.position.set(cx, 7.2, cz);
  const yaw = Math.atan2(dz, dx) * -0.35;
  span.rotation.y = yaw;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(length, 1.0, 5.4), stone);
  deck.position.y = 0.5;
  const winBand = new THREE.Mesh(new THREE.BoxGeometry(length - 1, 2.6, 5.1), glass);
  winBand.position.y = 2.3;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(length + 0.6, 0.9, 5.8), roof);
  cap.position.y = 4.05;
  span.add(deck, winBand, cap);

  const pierGeo = new THREE.BoxGeometry(2.2, 7.4, 4.4);
  for (const px of [-length * 0.42, length * 0.42]) {
    const worldPx = cx + px * Math.cos(yaw);
    const worldPz = cz - px * Math.sin(yaw);
    if (track && !track.isBoxClearOfCorridor(worldPx, worldPz, 3.0, 4.8, 0.6)) continue;
    const pier = new THREE.Mesh(pierGeo, stone);
    pier.position.set(px, -3.5, 0);
    span.add(pier);
  }
  g.add(span);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** Downtown landmark 1: Boone County Courthouse freestanding columns + clock cupola dome. */
export function buildCourthouseAccents(b, height) {
  const g = new THREE.Group();
  g.name = 'CourthouseAccents';
  const cx = (b.minX + b.maxX) / 2;
  const cz = -(b.minY + b.maxY) / 2;
  const southZ = -b.minY;

  const stone = solid(PALETTE.columnsStone, { roughness: 0.78 });
  const white = solid(PALETTE.whiteTrim, { roughness: 0.72 });
  const roof = solid(PALETTE.slateRoof, { roughness: 0.65 });

  const cols = new THREE.Group();
  cols.position.set(cx, 0, southZ + 5.5);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(24, 0.9, 3.6), stone);
  plinth.position.y = 0.45;
  cols.add(plinth);
  const shaftGeo = new THREE.CylinderGeometry(0.55, 0.66, 9.6, 12);
  const capGeo = new THREE.BoxGeometry(1.7, 0.5, 1.7);
  for (let i = 0; i < 6; i++) {
    const ox = -10 + i * 4;
    const s = new THREE.Mesh(shaftGeo, stone);
    s.position.set(ox, 5.7, 0);
    const c = new THREE.Mesh(capGeo, white);
    c.position.set(ox, 10.75, 0);
    cols.add(s, c);
  }
  g.add(cols);

  const cupola = new THREE.Group();
  cupola.position.set(cx, height, cz);
  const base = new THREE.Mesh(new THREE.BoxGeometry(10, 4.5, 10), white);
  base.position.y = 2.25;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 6.0, 12), white);
  drum.position.y = 7.5;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), roof);
  dome.position.y = 10.5;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.8, 3.6, 8), white);
  spire.position.y = 16.2;
  cupola.add(base, drum, dome, spire);
  g.add(cupola);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/**
 * Downtown landmark 2 (P1 #7): Retro hotel tower using the same lit-window facade material
 * as surrounding downtown buildings, rooftop "GRAND HOTEL" marquee, and flush vertical neon blade sign.
 */
export function buildHotelNeonSign(b, height, preset = 'afternoon') {
  const g = new THREE.Group();
  g.name = 'HotelLandmark';
  const cx = (b.minX + b.maxX) / 2;
  const cz = -(b.minY + b.maxY) / 2;
  const isNight = preset === 'night';

  const wallMat = wallMaterial('red_brick', isNight);
  const roofMat = roofMaterial('red_brick');
  const trim = solid(PALETTE.whiteTrim, { roughness: 0.7 });
  const iron = solid(PALETTE.ironBlack, { roughness: 0.6 });

  // Upper vintage hotel tower with properly world-scaled UVs & lit night windows
  const towerW = Math.min(26, (b.maxX - b.minX) * 0.88);
  const towerD = Math.min(34, (b.maxY - b.minY) * 0.85);
  const towerH = Math.max(24, height + 20);
  const towerGeo = createWorldUvBox(towerW, towerH, towerD);
  const tower = new THREE.Mesh(towerGeo, [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
  tower.position.set(cx, towerH / 2, cz);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(towerW + 1.2, 1.2, towerD + 1.2), trim);
  cornice.position.set(cx, towerH + 0.6, cz);
  g.add(tower, cornice);

  // Rooftop glowing neon marquee mounted right along the SE roof parapet facing approaching 8th St
  const signMat = mat(`hotelSignMat:${isNight}`, () =>
    new THREE.MeshStandardMaterial({
      map: hotelSignTexture(),
      emissive: PALETTE.neonWarm,
      emissiveMap: hotelSignTexture(),
      emissiveIntensity: isNight ? 1.9 : 0.4,
      roughness: 0.35
    })
  );
  const signBack = solid(PALETTE.black, { roughness: 0.6 });
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(16.0, 6.2, 0.9),
    [signBack, signBack, signBack, signBack, signMat, signMat]
  );
  signBoard.position.set(cx + towerW * 0.14, towerH + 6.1, cz + towerD * 0.38);
  signBoard.rotation.y = 0.42;

  for (const sx of [-5.2, 5.2]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.4, 0.45), iron);
    leg.position.set(
      signBoard.position.x + sx * Math.cos(signBoard.rotation.y),
      towerH + 2.4,
      signBoard.position.z - sx * Math.sin(signBoard.rotation.y)
    );
    g.add(leg);
  }
  g.add(signBoard);

  // Vertical neon blade sign mounted flush on the East facade facing 8th St
  const eastFaceX = cx + towerW * 0.5;
  const neonGlow = mat(`hotelBladeGlow:${isNight}`, () =>
    new THREE.MeshStandardMaterial({
      color: PALETTE.neonCyan,
      emissive: PALETTE.neonCyan,
      emissiveIntensity: isNight ? 2.1 : 0.35,
      roughness: 0.3
    })
  );
  const blade = new THREE.Mesh(new THREE.BoxGeometry(1.4, 13.0, 0.75), solid(PALETTE.black));
  blade.position.set(eastFaceX + 0.7, 13.5, cz + 4.0);
  const bladeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 12.2, 0.92), neonGlow);
  bladeStrip.position.set(eastFaceX + 1.35, 13.5, cz + 4.0);
  // Wall mounting brackets connecting blade flush into east facade
  for (const by of [8.5, 13.5, 18.5]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.28), iron);
    br.position.set(eastFaceX + 0.35, by, cz + 4.0);
    g.add(br);
  }
  g.add(blade, bladeStrip);

  return g;
}
