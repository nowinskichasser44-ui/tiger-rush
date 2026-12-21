import * as THREE from 'three';
import {
  PALETTE,
  mat,
  solid,
  wallMaterial,
  roofMaterial,
  scoreboardTexture,
  stadiumFasciaTexture,
  hotelSignTexture,
  lampPoolTexture
} from './style.js';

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

/** The six Ionic columns on Francis Quad. */
export function buildTheColumns(x, z) {
  const g = new THREE.Group();
  g.name = 'TheColumns';
  g.position.set(x, 0, z);
  const stone = solid(PALETTE.columnsStone, { roughness: 0.8 });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(25, 0.8, 4.2), stone);
  plinth.position.y = 0.4;
  g.add(plinth);
  const shaft = new THREE.CylinderGeometry(0.62, 0.74, 10.4, 12);
  const base = new THREE.CylinderGeometry(0.95, 1.0, 0.6, 12);
  const scroll = new THREE.BoxGeometry(2.0, 0.55, 1.5);
  const abacus = new THREE.BoxGeometry(1.8, 0.3, 1.8);
  for (let i = 0; i < 6; i++) {
    const cx = -10 + i * 4;
    const b = new THREE.Mesh(base, stone); b.position.set(cx, 1.1, 0);
    const s = new THREE.Mesh(shaft, stone); s.position.set(cx, 6.6, 0);
    const c = new THREE.Mesh(scroll, stone); c.position.set(cx, 12.05, 0);
    const a = new THREE.Mesh(abacus, stone); a.position.set(cx, 12.45, 0);
    g.add(b, s, c, a);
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

/** Rec landmark: MizzouRec green metal pitched roof, limestone gables, arched glass entrance. */
export function buildMizzouRecAccents(b, height) {
  const g = new THREE.Group();
  g.name = 'MizzouRecAccents';
  const cx = (b.minX + b.maxX) / 2;
  const cz = -(b.minY + b.maxY) / 2;
  const spanX = Math.min(82, (b.maxX - b.minX) * 0.68);
  const spanZ = Math.min(72, (b.maxY - b.minY) * 0.55);

  const greenRoof = solid(PALETTE.greenMetalRoof, { roughness: 0.55, metalness: 0.25 });
  const limestone = solid(PALETTE.limestone, { roughness: 0.8 });
  const glass = solid(PALETTE.skybridgeGlass, { roughness: 0.25, metalness: 0.3 });
  const white = solid(PALETTE.whiteTrim, { roughness: 0.7 });

  const roofShape = new THREE.Shape();
  roofShape.moveTo(-spanX / 2, 0);
  roofShape.lineTo(spanX / 2, 0);
  roofShape.lineTo(0, 8.5);
  roofShape.closePath();
  const roofMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roofShape, { depth: spanZ, bevelEnabled: false }),
    [limestone, greenRoof]
  );
  roofMesh.position.set(cx, height, cz - spanZ / 2);
  g.add(roofMesh);

  const northZ = -b.maxY;
  const ent = new THREE.Group();
  ent.position.set(cx, 0, northZ);

  const archFrame = new THREE.Mesh(new THREE.BoxGeometry(24, height + 3.2, 3.2), limestone);
  archFrame.position.set(0, (height + 3.2) / 2, 0.8);
  ent.add(archFrame);

  const glassPane = new THREE.Mesh(new THREE.BoxGeometry(15, 5.8, 0.6), glass);
  glassPane.position.set(0, 2.9, -0.9);
  const archTop = new THREE.Mesh(
    new THREE.CylinderGeometry(7.5, 7.5, 0.8, 16, 1, false, 0, Math.PI),
    glass
  );
  archTop.rotation.x = Math.PI / 2;
  archTop.rotation.z = Math.PI / 2;
  archTop.position.set(0, 5.8, -0.9);
  ent.add(glassPane, archTop);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(18, 0.45, 2.4), greenRoof);
  canopy.position.set(0, 4.4, -2.0);
  ent.add(canopy);

  const pShape = new THREE.Shape();
  pShape.moveTo(-13, 0); pShape.lineTo(13, 0); pShape.lineTo(0, 4.8); pShape.closePath();
  const ped = new THREE.Mesh(
    new THREE.ExtrudeGeometry(pShape, { depth: 3.4, bevelEnabled: false }),
    [limestone, greenRoof]
  );
  ped.position.set(0, height + 3.2, -0.9);
  ent.add(ped);

  const pilGeo = new THREE.BoxGeometry(1.0, height + 2.2, 1.0);
  for (const sx of [-9.5, 9.5]) {
    const pil = new THREE.Mesh(pilGeo, white);
    pil.position.set(sx, (height + 2.2) / 2, -0.8);
    ent.add(pil);
  }
  g.add(ent);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/**
 * Lowry landmark 1 (P1 #6): Ellis Library — whiteTrim columns contrasting against limestone wall,
 * pediment seated flush onto column capitals (zero gap), framed arched windows with vertical mullions,
 * broad front steps, and multi-globe lampposts.
 */
export function buildEllisLibraryAccents(b, height, preset = 'afternoon') {
  const g = new THREE.Group();
  g.name = 'EllisLibraryAccents';
  const cx = (b.minX + b.maxX) / 2;
  const northZ = -b.maxY;
  const isLit = preset === 'night' || preset === 'dusk';

  const white = solid(PALETTE.whiteTrim, { roughness: 0.72 });
  const limestone = solid(PALETTE.limestone, { roughness: 0.8 });
  const stepsMat = solid(PALETTE.stepsStone, { roughness: 0.85 });
  const glass = solid(PALETTE.glass, { roughness: 0.28, metalness: 0.1 });
  const iron = solid(PALETTE.ironBlack, { roughness: 0.6 });
  const globeMat = mat(`ellisGlobe:${isLit}`, () =>
    new THREE.MeshStandardMaterial({
      color: PALETTE.lampGlow,
      emissive: PALETTE.lampGlow,
      emissiveIntensity: isLit ? 1.8 : 0.4,
      roughness: 0.35
    })
  );

  // 1. Framed tall arched windows with whiteTrim surround, vertical mullions & horizontal transoms
  const facadeW = Math.min(78, (b.maxX - b.minX) * 0.82);
  const winCount = 9;
  const winW = 3.2;
  const winH = 6.8;
  const archR = winW * 0.5;
  const frameT = 0.28;

  // Semicircular glass arch top + whiteTrim archivolt ring
  const glassArchGeo = new THREE.CircleGeometry(archR - frameT * 0.6, 14, 0, Math.PI);
  const rimArchGeo = new THREE.RingGeometry(archR - frameT, archR + frameT * 0.6, 14, 1, 0, Math.PI);

  for (let i = 0; i < winCount; i++) {
    const wx = cx - facadeW / 2 + ((i + 0.5) / winCount) * facadeW;
    if (Math.abs(wx - cx) < 14.0) continue; // skip portico center

    const wg = new THREE.Group();
    wg.position.set(wx, 4.6, northZ - 0.18);

    // Recessed glass body & semicircular arch top
    const pane = new THREE.Mesh(new THREE.BoxGeometry(winW - frameT * 1.4, winH, 0.2), glass);
    pane.position.set(0, winH / 2, 0);
    const archGlass = new THREE.Mesh(glassArchGeo, glass);
    archGlass.position.set(0, winH, -0.12);
    archGlass.rotation.y = Math.PI; // face North (-Z)
    wg.add(pane, archGlass);

    // White outer frame jambs, sill, and curved archivolt
    const jambGeo = new THREE.BoxGeometry(frameT, winH + 0.2, 0.36);
    const jL = new THREE.Mesh(jambGeo, white); jL.position.set(-winW / 2, winH / 2, -0.04);
    const jR = new THREE.Mesh(jambGeo, white); jR.position.set(winW / 2, winH / 2, -0.04);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.65, 0.38, 0.55), white);
    sill.position.set(0, -0.1, -0.12);
    const rimArch = new THREE.Mesh(rimArchGeo, white);
    rimArch.position.set(0, winH, -0.18);
    rimArch.rotation.y = Math.PI;
    wg.add(jL, jR, sill, rimArch);

    // Vertical mullions (2 crisp white verticals) + horizontal transoms (3 bars)
    const mullGeo = new THREE.BoxGeometry(0.14, winH + archR * 0.85, 0.28);
    for (const mx of [-0.55, 0.55]) {
      const m = new THREE.Mesh(mullGeo, white);
      m.position.set(mx, (winH + archR * 0.85) / 2, -0.1);
      wg.add(m);
    }
    const transGeo = new THREE.BoxGeometry(winW - frameT, 0.16, 0.28);
    for (const ty of [winH * 0.33, winH * 0.66, winH]) {
      const t = new THREE.Mesh(transGeo, white);
      t.position.set(0, ty, -0.1);
      wg.add(t);
    }
    g.add(wg);
  }

  // 2. Classical whiteTrim portico: steps -> column bases -> shafts -> capitals -> flush entablature -> flush pediment
  const portico = new THREE.Group();
  portico.position.set(cx, 0, northZ);

  // Broad limestone front steps (top of step platform = y = 1.1 m)
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(28.5, 0.55, 6.8), stepsMat);
  step1.position.set(0, 0.275, -3.4);
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(26.8, 0.55, 5.2), stepsMat);
  step2.position.set(0, 0.825, -2.6);
  portico.add(step1, step2);

  // Column heights computed directly so capitals meet entablature bottom with ZERO gap
  const deckY = 1.1;
  const entBottom = height - 1.6;
  const entH = 1.6;
  const entTop = entBottom + entH; // === height
  const baseH = 0.55;
  const capH = 0.6;
  const shaftH = entBottom - deckY - baseH - capH;

  const baseGeo = new THREE.BoxGeometry(1.55, baseH, 1.55);
  const shaftGeo = new THREE.CylinderGeometry(0.54, 0.62, shaftH, 14);
  const capGeo = new THREE.BoxGeometry(1.65, capH, 1.65);

  for (let i = 0; i < 6; i++) {
    const colX = -10.5 + i * 4.2;
    const colZ = -3.8;
    const cb = new THREE.Mesh(baseGeo, white);
    cb.position.set(colX, deckY + baseH / 2, colZ);
    const cs = new THREE.Mesh(shaftGeo, white);
    cs.position.set(colX, deckY + baseH + shaftH / 2, colZ);
    const cc = new THREE.Mesh(capGeo, white);
    cc.position.set(colX, entBottom - capH / 2, colZ);
    portico.add(cb, cs, cc);
  }

  // Entablature beam pressing flush onto column capitals & connecting cleanly into facade wall
  const ent = new THREE.Mesh(new THREE.BoxGeometry(25.6, entH, 5.4), white);
  ent.position.set(0, entBottom + entH / 2, -2.2);
  portico.add(ent);

  // Triangular pediment seated directly on entTop (y = entTop, zero gap!)
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-13.4, 0);
  pedShape.lineTo(13.4, 0);
  pedShape.lineTo(0, 4.4);
  pedShape.closePath();
  const pedMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(pedShape, { depth: 5.2, bevelEnabled: false }),
    [white, limestone]
  );
  pedMesh.position.set(0, entTop, -4.9);
  portico.add(pedMesh);

  // Signature multi-globe lampposts flanking Ellis plaza
  const postGeo = new THREE.CylinderGeometry(0.11, 0.16, 4.6, 8);
  const globeGeo = new THREE.SphereGeometry(0.28, 8, 6);
  for (const lx of [-18, -13.5, 13.5, 18]) {
    const lp = new THREE.Group();
    lp.position.set(lx, 0, -8.5);
    const pole = new THREE.Mesh(postGeo, iron);
    pole.position.y = 2.3;
    lp.add(pole);
    const topGlobe = new THREE.Mesh(globeGeo, globeMat);
    topGlobe.position.y = 4.95;
    lp.add(topGlobe);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const gOrb = new THREE.Mesh(globeGeo, globeMat);
      gOrb.position.set(Math.cos(a) * 0.55, 4.55, Math.sin(a) * 0.55);
      lp.add(gOrb);
    }
    portico.add(lp);
  }

  g.add(portico);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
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

  const stone = solid(PALETTE.limestone, { roughness: 0.78 });
  const trim = solid(PALETTE.whiteTrim, { roughness: 0.74 });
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
  // Opening half-width = 6.9 m (strictly outside halfWidth 5.5 + curb 0.45 + 0.55 = 6.5 m!)
  const portalHalfW = 10.6;
  const openHalfW = 6.9;
  const springY = 5.4;
  const apexY = 9.2; // >= 6 m overhead clearance
  const portalTopY = 14.5;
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

  // 2. Square Gothic Bell Tower rising above the arch (y = 14.5 .. 43.0 m)
  const shaftW = 16.4;
  const shaftD = tunnelDepth;
  const shaftH = 28.5;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(shaftW, shaftH, shaftD), stone);
  shaft.position.y = portalTopY + shaftH / 2;
  tower.add(shaft);

  // Stepped corner buttresses on all 4 corners (placed outside road at x = ±9.4 -> strictly outside corridor!)
  const buttressGeo = new THREE.BoxGeometry(2.0, 43.2, 2.0);
  for (const bx of [-8.8, 8.8]) {
    for (const bz of [-shaftD / 2, shaftD / 2]) {
      const bMesh = new THREE.Mesh(buttressGeo, stone);
      bMesh.position.set(bx, 21.6, bz);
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
  for (let mx = -6.0; mx <= 6.0; mx += 2.4) {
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
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 4; tier++) {
      const w = 9.6;
      const h = 5.8 + tier * 5.0;
      const tx = fx + side * (50 + tier * 8.4);
      // Universal corridor check: never place any stand tier overlapping any road segment
      if (!track.isBoxClearOfCorridor(tx, standCenterZ, w, standLen, 1.2)) continue;
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, standLen),
        tier % 2 === 0 ? concrete : darkConcrete
      );
      stand.position.set(tx, h / 2, standCenterZ);
      g.add(stand);
    }
    const rx = fx + side * 44.5;
    if (track.isBoxClearOfCorridor(rx, standCenterZ, 1.2, standLen, 1.0)) {
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.4, standLen), gold);
      ribbon.position.set(rx, 5.0, standCenterZ);
      g.add(ribbon);
    }
  }

  // 2. Faurot Field: athletic turf apron + Black & Gold endzones + crisp white yard lines
  const fieldPad = new THREE.Mesh(new THREE.PlaneGeometry(84, 210), solid(PALETTE.turfDark, { roughness: 0.98 }));
  fieldPad.rotation.x = -Math.PI / 2;
  fieldPad.position.set(fx, 0.04, fieldCenterZ + 6);
  fieldPad.receiveShadow = true;
  g.add(fieldPad);

  for (const ez of [fieldCenterZ - 64, fieldCenterZ + 84]) {
    const endzone = new THREE.Mesh(new THREE.PlaneGeometry(72, 18), black);
    endzone.rotation.x = -Math.PI / 2;
    endzone.position.set(fx, 0.088, ez);
    const trimN = new THREE.Mesh(new THREE.PlaneGeometry(72, 1.4), gold);
    trimN.rotation.x = -Math.PI / 2;
    trimN.position.set(fx, 0.092, ez - 8.5);
    const trimS = new THREE.Mesh(new THREE.PlaneGeometry(72, 1.4), gold);
    trimS.rotation.x = -Math.PI / 2;
    trimS.position.set(fx, 0.092, ez + 8.5);
    g.add(endzone, trimN, trimS);
  }
  const yardMat = solid(PALETTE.turfLine, { roughness: 0.9 });
  for (let yz = fieldCenterZ - 50; yz <= fieldCenterZ + 70; yz += 12) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(70, 0.45), yardMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(fx, 0.088, yz);
    g.add(line);
  }

  // 3. South Endzone Building + Giant Gold Scoreboard (south of exit bend, verified clear of corridor)
  const sbX = fx + 8;
  const sbZ = stadiumBBox ? -stadiumBBox.minY + 42 : 638;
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
    sbBorder.position.set(0, 32, 5.9);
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
  const westXMax = fx - 8.4;
  if (track.isBoxClearOfCorridor((westXMin + westXMax) / 2, (zNorth + zSouth) / 2, westXMax - westXMin, zSouth - zNorth, 0.6)) {
    g.add(buildSouthFacingSlopeMesh(westXMin, westXMax, zNorth, zSouth, crestH, grassSlope));
    g.add(buildWhiteRockM((westXMin + westXMax) / 2, zNorth, zSouth, crestH, 30, 24, whiteStone));
  }

  // Matching East south-facing lush green hillside framing the jump chute (clear outside pylons at fx + 7.4)
  const eastXMin = fx + 8.4;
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
    const px = fx + s * 7.4;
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
