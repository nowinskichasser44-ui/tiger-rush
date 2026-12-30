import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex,
  PALETTE,
  mat,
  solid,
  wallMaterial,
  plainRedBrickMaterial,
  roofMaterial,
  scoreboardTexture,
  stadiumFasciaTexture,
  midfieldLogoTexture,
  stankowskiLogoTexture,
  championsJumboTexture,
  endzoneWordTexture,
  hotelSignTexture,
  lampPoolTexture,
  runningTrackTexture,
  waterRippleTexture,
  waterfallTexture,
  applyWindSway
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
 * Round low-poly trees; supports spring redbuds (pink), autumn foliage, and snowy winter evergreens + snow caps.
 */
export function buildTrees(points, seed = 11, redbudShare = 0.18, autumn = false, winter = false) {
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

  const leafColors = winter ? PALETTE.winterLeaves : autumn ? PALETTE.autumnLeaves : PALETTE.leaves;
  const effectiveRedbud = autumn || winter ? 0 : redbudShare;

  const items = points.map((p) => ({
    ...p,
    s: p.s ?? (0.8 + r() * 0.6),
    rot: r() * 6.28,
    kind: !p.noRedbud && r() < effectiveRedbud ? 'redbud' : Math.floor(r() * leafColors.length)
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
    const crownMat = mat(`treeCrownWind:${color.toString(16)}`, () =>
      applyWindSway(
        new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true }),
        { sway: 0.22, freq: 1.75, maxDist: 92, minDist: 42, mode: 'crown' }
      )
    );
    const crowns = instanced(crownGeo, crownMat, sub, (d, it) => {
      const sc = it.s * (k === 'redbud' ? 0.8 : 1);
      d.position.set(it.x, 3.2 * it.s + 1.6 * sc, it.z);
      d.rotation.set(0, it.rot, 0);
      d.scale.setScalar(sc);
    });
    if (crowns) group.add(crowns);
  }

  // Winter snow caps resting atop every tree crown (1 instanced draw call)
  if (winter && items.length) {
    const capGeo = new THREE.SphereGeometry(2.38, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.46);
    capGeo.scale(1.0, 0.62, 1.0);
    const capMat = mat('treeSnowCapWind', () =>
      applyWindSway(
        new THREE.MeshStandardMaterial({ color: PALETTE.snowBase, roughness: 0.92, flatShading: true }),
        { sway: 0.22, freq: 1.75, maxDist: 92, minDist: 42, mode: 'crown' }
      )
    );
    const caps = instanced(capGeo, capMat, items, (d, it) => {
      d.position.set(it.x, 3.2 * it.s + 2.48 * it.s, it.z);
      d.rotation.set(0, it.rot, 0);
      d.scale.setScalar(it.s);
    });
    if (caps) {
      caps.castShadow = false;
      group.add(caps);
    }
  }
  return group;
}

/**
 * Stylized low-poly 3D grass blade tufts (or frosted winter snow mounds when winter=true),
 * rendered in 1 single non-shadowed InstancedMesh draw call.
 */
export function buildGrassTufts(points, winter = false) {
  if (!points.length) return null;
  const group = new THREE.Group();
  group.name = 'GrassTufts';
  const blades = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.25;
    const cone = new THREE.ConeGeometry(winter ? 0.30 : 0.16, winter ? 0.30 : 0.52, winter ? 4 : 3, 1);
    cone.translate(0, winter ? 0.12 : 0.24, 0);
    if (!winter) cone.rotateZ(0.26);
    cone.rotateY(a);
    cone.translate(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
    const ni = cone.index ? cone.toNonIndexed() : cone;
    ni.deleteAttribute('uv');
    blades.push(ni);
  }
  const tuftGeo = mergeGeometries(blades, false);
  blades.forEach((b) => b.dispose());

  const tuftMat = mat(winter ? 'snowTuftMat' : 'grassTuftMat', () =>
    new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true })
  );
  const mesh = new THREE.InstancedMesh(tuftGeo, tuftMat, points.length);
  const colors = winter
    ? [0xe6eff6, 0xd4e2ee, 0xc9d9e6, 0xedf4fa]
    : [0x5e9a45, 0x6faa4e, 0x4f8a3c, 0x7cb356];
  const col = new THREE.Color();
  points.forEach((p, i) => {
    dummy.position.set(p.x, 0.01, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.s, winter ? p.sy * 0.72 : p.sy, p.s);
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
export function buildTreeline(bbox, autumn = false, blocked = () => false, winter = false) {
  const group = new THREE.Group();
  group.name = 'Treeline';
  const cx = (bbox.minX + bbox.maxX) / 2, cy = (bbox.minY + bbox.maxY) / 2;
  const rx = (bbox.maxX - bbox.minX) / 2 + 70, ry = (bbox.maxY - bbox.minY) / 2 + 70;
  const colors = winter
    ? [0xd5e2ee, 0xb4c8da, 0x496a64]
    : autumn
    ? [0x9a6a3a, 0xa8432b, 0x7d7f42]
    : [0x4b7a3f, 0x5c8a4a, 0x3f6b3a];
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


/** Knee-high posts with a sagging chain between them along perimeter edges; never bridges across deleted gaps. */
export function buildChainFence(ringXZ, spacing = 3.2, keepPoint = null) {
  const runs = [];
  let cur = [];
  const flush = () => {
    if (cur.length >= 2) runs.push(cur);
    cur = [];
  };
  for (let i = 0; i < ringXZ.length - 1; i++) {
    const [ax, az] = ringXZ[i];
    const [bx, bz] = ringXZ[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / spacing));
    for (let k = 0; k < n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      if (keepPoint && !keepPoint(x, z)) {
        flush();
      } else {
        cur.push({ x, z });
      }
    }
  }
  flush();

  const pts = runs.flat();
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
  for (const run of runs) {
    for (let i = 0; i < run.length - 1; i++) {
      const a = run[i];
      const b = run[i + 1];
      if (Math.hypot(b.x - a.x, b.z - a.z) > spacing * 1.55) continue;
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      seg.push(a.x, 0.68, a.z, mx, 0.5, mz, mx, 0.5, mz, b.x, 0.68, b.z);
    }
  }
  if (seg.length) {
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    g.add(new THREE.LineSegments(lg, mat('chainLine', () => new THREE.LineBasicMaterial({ color: PALETTE.ironBlack }))));
  }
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


/** Jesse Hall: Beaux-Arts multi-tiered colonnaded dome + proportioned 4-column portico over rusticated stone base. */
export function buildJesseAccents(x, z, roofY, porticoZ, track = null) {
  const g = new THREE.Group();
  g.name = 'JesseAccents';
  const white = solid(PALETTE.whiteTrim, { roughness: 0.68 });
  const stone = solid(0xe5dbc2, { roughness: 0.78 });
  const dark = solid(PALETTE.domeDark, { roughness: 0.52, metalness: 0.16 });
  const glass = solid(PALETTE.glass, { roughness: 0.28 });
  const gold = solid(PALETTE.gold, { roughness: 0.4, metalness: 0.35 });
  const brick = wallMaterial('brick_arched');

  // 1. Multi-tier Classical Dome (square clock base -> colonnaded drum -> ribbed slate dome with oculi -> lantern & spire)
  const drum = new THREE.Group();
  drum.position.set(x, roofY, z);
  const add = (geo, m, y, ox = 0, oz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(ox, y, oz);
    drum.add(o);
    return o;
  };
  // Square Beaux-Arts clock pedestal with corner pilasters & 4 clock dials
  add(new THREE.BoxGeometry(15.4, 3.6, 15.4), white, 1.8);
  add(new THREE.BoxGeometry(16.4, 0.7, 16.4), stone, 3.85);
  const clockDial = new THREE.CylinderGeometry(1.35, 1.35, 0.24, 16);
  const clockRim = new THREE.TorusGeometry(1.4, 0.14, 6, 16);
  for (const [cx0, cz0, rx0, rz0, ry0] of [
    [0, -7.75, Math.PI / 2, 0, 0],
    [0, 7.75, Math.PI / 2, 0, 0],
    [-7.75, 0, 0, Math.PI / 2, Math.PI / 2],
    [7.75, 0, 0, Math.PI / 2, Math.PI / 2]
  ]) {
    const d0 = add(clockDial, dark, 2.0, cx0, cz0);
    d0.rotation.set(rx0, 0, rz0);
    const r0 = add(clockRim, gold, 2.0, cx0 * 1.01, cz0 * 1.01);
    r0.rotation.y = ry0;
  }

  // Octagonal transition plinth + round colonnaded drum with 12 engaged white columns & tall arched windows
  add(new THREE.CylinderGeometry(8.5, 8.9, 1.6, 16), stone, 4.9);
  add(new THREE.CylinderGeometry(7.0, 7.2, 8.6, 20), white, 9.9);
  const winGeo = new THREE.BoxGeometry(1.15, 5.1, 0.35);
  const drumColGeo = new THREE.CylinderGeometry(0.32, 0.36, 8.2, 8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const w = new THREE.Mesh(winGeo, glass);
    w.position.set(Math.sin(a) * 7.12, 9.9, Math.cos(a) * 7.12);
    w.rotation.y = a;
    drum.add(w);
    const ca = a + Math.PI / 12;
    const dc = new THREE.Mesh(drumColGeo, white);
    dc.position.set(Math.sin(ca) * 7.55, 9.9, Math.cos(ca) * 7.55);
    drum.add(dc);
  }
  add(new THREE.CylinderGeometry(7.9, 7.7, 0.95, 20), white, 14.5);

  // Dark-slate ribbed dome + 4 cardinal white dormer oculi + slender white lantern & golden finial
  add(new THREE.SphereGeometry(7.15, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), dark, 14.95);
  const rib = new THREE.TorusGeometry(7.2, 0.16, 4, 18, Math.PI / 2);
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(rib, white);
    m.position.y = 14.95;
    m.rotation.set(0, (i / 12) * Math.PI * 2, 0);
    drum.add(m);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const oc = add(new THREE.BoxGeometry(1.7, 2.2, 1.5), white, 17.4, Math.sin(a) * 6.0, Math.cos(a) * 6.0);
    oc.rotation.y = a;
    const ow = add(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 12), glass, 17.5, Math.sin(a) * 6.72, Math.cos(a) * 6.72);
    ow.rotation.x = Math.PI / 2;
    ow.rotation.z = -a;
  }
  add(new THREE.CylinderGeometry(2.1, 2.3, 1.0, 12), white, 22.2);
  add(new THREE.CylinderGeometry(1.65, 1.8, 3.6, 12), white, 24.4);
  add(new THREE.SphereGeometry(1.72, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 26.2);
  add(new THREE.ConeGeometry(0.65, 3.8, 10), white, 29.4);
  add(new THREE.SphereGeometry(0.42, 10, 8), gold, 31.4);
  g.add(drum);

  // 2. Proportioned Beaux-Arts North Portico:
  //    1-story rusticated white-stone triple-entrance base -> 4 tall columns spanning floors 2-3 ->
  //    flat entablature & open white balustrade terrace -> upper central pavilion pediment behind!
  const p = new THREE.Group();
  p.position.set(x, 0, porticoZ);

  // Rusticated 1-story white-limestone ground base (y = 0..4.35 m) with 3 dark recessed entrance portals
  const base = new THREE.Mesh(new THREE.BoxGeometry(20.6, 4.35, 4.6), stone);
  base.position.set(0, 2.175, -2.3);
  const baseCap = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.42, 5.0), white);
  baseCap.position.set(0, 4.38, -2.35);
  p.add(base, baseCap);
  for (const dx of [-5.8, 0, 5.8]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.3, 0.45), glass);
    door.position.set(dx, 1.75, -4.45);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.35, 0.65), white);
    frame.position.set(dx, 3.5, -4.5);
    p.add(door, frame);
  }
  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(19.6 - s * 0.8, 0.26 * (s + 1), 2.4 - s * 0.55), solid(PALETTE.stepsStone));
    step.position.set(0, 0.13 * (s + 1), -5.3 + s * 0.35);
    p.add(step);
  }

  // 4 stately white columns standing on the 1st-floor base (y = 4.55..13.05 m)
  const colShaft = new THREE.CylinderGeometry(0.46, 0.54, 8.1, 12);
  const colBase = new THREE.BoxGeometry(1.4, 0.45, 1.4);
  const colCap = new THREE.BoxGeometry(1.55, 0.55, 1.55);
  for (const cx0 of [-7.5, -2.5, 2.5, 7.5]) {
    const cb = new THREE.Mesh(colBase, white);
    cb.position.set(cx0, 4.78, -4.0);
    const cs = new THREE.Mesh(colShaft, white);
    cs.position.set(cx0, 8.95, -4.0);
    const cc = new THREE.Mesh(colCap, white);
    cc.position.set(cx0, 13.15, -4.0);
    p.add(cb, cs, cc);
  }

  // Classical white entablature + open balustrade terrace at y = 13.4..15.1 m
  const ent = new THREE.Mesh(new THREE.BoxGeometry(20.8, 1.15, 4.9), white);
  ent.position.set(0, 13.95, -2.35);
  const railTop = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.22, 0.45), white);
  railTop.position.set(0, 15.25, -4.45);
  p.add(ent, railTop);
  const balGeo = new THREE.BoxGeometry(0.22, 0.72, 0.22);
  for (let bx = -9.6; bx <= 9.61; bx += 0.96) {
    const bal = new THREE.Mesh(balGeo, stone);
    bal.position.set(bx, 14.85, -4.45);
    p.add(bal);
  }

  // Proportioned white-trimmed brick pediment crowning the 4th-story raised central pavilion (y = 18.2 m)
  // + Full 3D 4th-story raised central brick attic block & East/West pedimented end pavilions!
  const centralBlock = new THREE.Mesh(createWorldUvBox(25.6, 18.2, 16.0), brick);
  centralBlock.position.set(0, 9.1, 6.8);
  const centralCornice = new THREE.Mesh(new THREE.BoxGeometry(26.6, 0.65, 16.8), white);
  centralCornice.position.set(0, 18.2, 6.8);
  p.add(centralBlock, centralCornice);

  const pedOuter = new THREE.Shape();
  pedOuter.moveTo(-11.6, 0); pedOuter.lineTo(11.6, 0); pedOuter.lineTo(0, 3.4); pedOuter.closePath();
  const pedTrim = new THREE.Mesh(new THREE.ExtrudeGeometry(pedOuter, { depth: 1.4, bevelEnabled: false }), white);
  pedTrim.position.set(0, 18.4, -1.75);
  const pedInner = new THREE.Shape();
  pedInner.moveTo(-9.8, 0.28); pedInner.lineTo(9.8, 0.28); pedInner.lineTo(0, 2.92); pedInner.closePath();
  const pedBrick = new THREE.Mesh(new THREE.ExtrudeGeometry(pedInner, { depth: 1.5, bevelEnabled: false }), brick);
  pedBrick.position.set(0, 18.4, -1.8);
  p.add(pedTrim, pedBrick);

  // Symmetrical East & West projecting end pavilions with rusticated white-stone ground bases & brick pediments
  // Set slightly back (+6.2 m South from porticoZ) and corridor-checked so Grand Tour's NE exit at (151, 604) stays 100% clear!
  const slateMat = solid(PALETTE.slateRoof, { roughness: 0.72 });
  for (const ex of [-44.5, 44.5]) {
    const worldEx = x + ex;
    const localEz = 6.2;
    const worldEz = porticoZ + localEz;
    if (track && !track.isBoxClearOfCorridor(worldEx, worldEz, 21.6, 6.2, 1.0)) continue;
    const endPav = new THREE.Mesh(createWorldUvBox(20.5, 14.8, 5.2), brick);
    endPav.position.set(ex, 7.4, localEz);
    const endBase = new THREE.Mesh(new THREE.BoxGeometry(21.1, 4.35, 5.6), stone);
    endBase.position.set(ex, 2.175, localEz - 0.05);
    const endCornice = new THREE.Mesh(new THREE.BoxGeometry(21.5, 0.6, 5.8), white);
    endCornice.position.set(ex, 14.9, localEz - 0.05);
    p.add(endPav, endBase, endCornice);
    for (const wx of [-5.4, 0, 5.4]) {
      const gw = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.5, 0.25), glass);
      gw.position.set(ex + wx, 2.1, localEz - 2.82);
      p.add(gw);
    }
    const eOuter = new THREE.Shape();
    eOuter.moveTo(-10.8, 0); eOuter.lineTo(10.8, 0); eOuter.lineTo(0, 4.2); eOuter.closePath();
    const eTrim = new THREE.Mesh(new THREE.ExtrudeGeometry(eOuter, { depth: 5.4, bevelEnabled: false }), white);
    eTrim.position.set(ex, 15.1, localEz - 2.8);
    const eInner = new THREE.Shape();
    eInner.moveTo(-9.0, 0.3); eInner.lineTo(9.0, 0.3); eInner.lineTo(0, 3.65); eInner.closePath();
    const eBrick = new THREE.Mesh(new THREE.ExtrudeGeometry(eInner, { depth: 5.55, bevelEnabled: false }), brick);
    eBrick.position.set(ex, 15.1, localEz - 2.88);
    p.add(eTrim, eBrick);
  }
  // White gabled roof dormers along the East & West wings between center & end pavilions
  for (const dx of [-27, -20, 20, 27]) {
    const dm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 3.2), white);
    dm.position.set(dx, 15.6, 3.2);
    const dw = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, 0.2), glass);
    dw.position.set(dx, 15.6, 1.55);
    const dr = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.2, 4).rotateY(Math.PI / 4), slateMat);
    dr.position.set(dx, 17.2, 3.2);
    p.add(dm, dw, dr);
  }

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

  // Iconic 50-Yard-Line Center-Field Oval Roaring Tiger Head Emblem (sits cleanly above turf strip at y = 0.095)
  const logoMat = mat(`midfieldLogoMat:${isLit}`, () =>
    new THREE.MeshBasicMaterial({
      map: midfieldLogoTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3
    })
  );
  const centerLogo = new THREE.Mesh(new THREE.PlaneGeometry(38, 23.75), logoMat);
  centerLogo.rotation.x = -Math.PI / 2;
  // Rotated 90 deg clockwise from prior Math.PI orientation (Math.PI - Math.PI/2 = Math.PI/2)
  centerLogo.rotation.z = Math.PI / 2;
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

  // Athletic Mizzou Black & Gold launch gate pylons framing the Rock M take-off crest
  const beaconMat = mat(`rockMBeacon:${isLit}`, () =>
    new THREE.MeshStandardMaterial({
      color: PALETTE.goldBright,
      emissive: PALETTE.gold,
      emissiveIntensity: isLit ? 1.5 : 0.65,
      roughness: 0.25
    })
  );
  for (const s of [-1, 1]) {
    const px = fx + s * (chuteHalf + 0.15);
    if (track.isBoxClearOfCorridor(px, launchZ, 1.3, 1.3, 0.5)) {
      const pg = new THREE.Group();
      pg.position.set(px, 0, launchZ);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.8, 1.15), darkConcrete);
      plinth.position.y = 0.4;
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.82, 3.2, 0.82), black);
      shaft.position.y = 2.4;
      const band1 = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.42, 0.88), gold);
      band1.position.y = 1.65;
      const band2 = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.42, 0.88), gold);
      band2.position.y = 2.85;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.26, 1.06), gold);
      cap.position.y = 4.1;
      const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), beaconMat);
      crown.position.y = 4.6;
      pg.add(plinth, shaft, band1, band2, cap, crown);
      g.add(pg);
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


/**
 * Rec Turn 1 landmark: Iconic Mizzou Tiger-Striped Vintage School Bus ("MIZZOU" header,
 * golden-yellow body with black tiger stripes, black fenders/grille/headlights) parked on a
 * raised cedar-wood display deck with steps & colorful autumn shrubs facing Hitt St!
 */
export function buildTigerBusPavilion(track) {
  const cx = 404.8, cz = -134.0;
  if (track && !track.isBoxClearOfCorridor(cx, cz, 9.2, 10.6, 0.8)) return null;

  const g = new THREE.Group();
  g.name = 'TigerBusPavilion';
  g.position.set(cx, 0, cz);
  // Face North-West toward drivers rounding Rec Turn 1 onto Hitt St
  g.rotation.y = -2.42;

  const wood = solid(0xc99f6e, { roughness: 0.85 });
  const woodEdge = solid(0xb28452, { roughness: 0.88 });
  const black = solid(0x16171a, { roughness: 0.65 });
  const tire = solid(0x111214, { roughness: 0.9 });
  const glass = solid(0x1e2a34, { roughness: 0.22, metalness: 0.2 });
  const chrome = solid(0xd8dce0, { roughness: 0.3, metalness: 0.6 });
  const lamp = solid(0xfff1c2, { emissive: 0xffd275, emissiveIntensity: 0.65, roughness: 0.3 });
  const amber = solid(0xff981a, { emissive: 0xff8800, emissiveIntensity: 0.7, roughness: 0.35 });

  const stripeBodyMat = mat('tigerBusStripeMat', () => {
    const map = canvasTex(512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f2ae1c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#141518';
      for (let i = -40; i < w + 60; i += 46) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 18, 0);
        ctx.lineTo(i - 6, h * 0.52);
        ctx.lineTo(i + 14, h);
        ctx.lineTo(i - 4, h);
        ctx.lineTo(i - 22, h * 0.5);
        ctx.closePath();
        ctx.fill();
      }
    }, { repeat: true });
    return new THREE.MeshStandardMaterial({ map, roughness: 0.48, metalness: 0.08 });
  });

  const headerMat = mat('tigerBusHeaderMat', () => {
    const map = canvasTex(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#f2ae1c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d95b16';
      for (const ox of [54, 92, w - 92, w - 54]) {
        ctx.beginPath();
        ctx.arc(ox, h * 0.54, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#141518';
      ctx.font = '900 84px "Saira Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MIZZOU', w / 2, h * 0.56);
    }, { repeat: false });
    return new THREE.MeshStandardMaterial({ map, roughness: 0.45 });
  });

  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  // 1. Raised wooden timber display deck + 3 wooden front-left steps
  add(new THREE.BoxGeometry(5.2, 0.58, 8.6), woodEdge, 0, 0.29, 0);
  add(new THREE.BoxGeometry(5.0, 0.08, 8.4), wood, 0, 0.6, 0);
  for (let s = 0; s < 3; s++) {
    add(new THREE.BoxGeometry(1.3, 0.19 * (s + 1), 1.9), wood, -3.1 + s * 0.35, 0.095 * (s + 1), 2.7);
  }
  // Landscaped planter box with colorful red/gold/green shrubs beside the deck
  add(new THREE.BoxGeometry(2.2, 0.52, 4.8), woodEdge, 3.65, 0.26, 0.6);
  for (const [bx, bz, col, sc] of [
    [3.65, -1.0, 0x4f8a3c, 0.85],
    [3.7, 0.3, 0xc84b31, 0.95],
    [3.6, 1.6, 0xd9a441, 0.9],
    [3.8, 2.5, 0x5e9a45, 0.78]
  ]) {
    add(new THREE.IcosahedronGeometry(sc, 1), solid(col, { roughness: 0.9, flatShading: true }), bx, 0.92, bz);
  }

  // 2. Mizzou Tiger-Striped Vintage School Bus (local +Z = front nose facing the road!)
  const yDeck = 0.64;
  // Support plinth & chassis rails
  add(new THREE.BoxGeometry(1.8, 0.52, 5.8), black, 0, yDeck + 0.26, -0.3);
  // 4 chunky tires + gold hubs + flared black front fenders
  const wheelGeo = new THREE.CylinderGeometry(0.58, 0.58, 0.38, 14).rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.42, 10).rotateZ(Math.PI / 2);
  const goldSolid = solid(PALETTE.gold, { roughness: 0.4, metalness: 0.25 });
  for (const [wx, wz] of [[-1.32, 2.15], [1.32, 2.15], [-1.32, -1.95], [1.32, -1.95]]) {
    add(wheelGeo, tire, wx, yDeck + 0.58, wz);
    add(hubGeo, goldSolid, wx, yDeck + 0.58, wz);
  }
  for (const sx of [-1.22, 1.22]) {
    add(new THREE.BoxGeometry(0.46, 0.42, 1.45), black, sx, yDeck + 1.05, 2.15);
  }

  // Protruding tiger-striped snub nose hood + black grille + headlights + front bumper
  add(new THREE.BoxGeometry(2.05, 1.22, 1.85), stripeBodyMat, 0, yDeck + 1.38, 2.35);
  add(new THREE.BoxGeometry(2.68, 0.28, 0.32), black, 0, yDeck + 0.78, 3.35);
  add(new THREE.BoxGeometry(1.22, 0.68, 0.14), black, 0, yDeck + 1.35, 3.28);
  for (const sx of [-0.76, 0.76]) {
    add(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 12).rotateX(Math.PI / 2), chrome, sx, yDeck + 1.35, 3.28);
    add(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 12).rotateX(Math.PI / 2), lamp, sx, yDeck + 1.35, 3.3);
    add(new THREE.BoxGeometry(0.22, 0.12, 0.12), amber, sx, yDeck + 1.04, 3.29);
  }

  // Main passenger cabin + arched golden roof + MIZZOU destination header above split windshield
  add(new THREE.BoxGeometry(2.65, 2.15, 5.1), stripeBodyMat, 0, yDeck + 1.92, -1.05);
  // Black rub-rails along both sides
  for (const sx of [-1.35, 1.35]) {
    add(new THREE.BoxGeometry(0.06, 0.12, 5.12), black, sx, yDeck + 1.45, -1.05);
    add(new THREE.BoxGeometry(0.06, 0.1, 5.12), black, sx, yDeck + 2.02, -1.05);
  }
  // Curved golden-yellow roof cap + MIZZOU front header sign
  const roofCap = new THREE.CylinderGeometry(1.34, 1.34, 5.15, 14, 1, false, 0, Math.PI);
  roofCap.rotateZ(Math.PI / 2);
  roofCap.rotateY(Math.PI / 2);
  roofCap.scale(1, 0.34, 1);
  add(roofCap, goldSolid, 0, yDeck + 2.98, -1.05);
  add(
    new THREE.BoxGeometry(2.42, 0.56, 0.24),
    [goldSolid, goldSolid, goldSolid, goldSolid, headerMat, goldSolid],
    0,
    yDeck + 3.04,
    1.46
  );

  // Split dark front windshield + side passenger windows + black West-Coast side mirrors
  for (const sx of [-0.58, 0.58]) {
    add(new THREE.BoxGeometry(0.98, 0.76, 0.12), glass, sx, yDeck + 2.38, 1.48);
  }
  add(new THREE.BoxGeometry(0.1, 0.8, 0.14), black, 0, yDeck + 2.38, 1.49);
  for (let wz = -3.0; wz <= 0.8; wz += 0.92) {
    add(new THREE.BoxGeometry(2.71, 0.72, 0.68), glass, 0, yDeck + 2.38, wz);
  }
  for (const sx of [-1.48, 1.48]) {
    add(new THREE.BoxGeometry(0.14, 0.52, 0.08), black, sx, yDeck + 2.35, 1.38);
  }

  return g;
}


/**
 * Rec Turn 3 landmark: Stankowski Athletic Field (West of 9th St straight, x: 56..182, y: 55..215).
 * Replaces the obstructing red building & roadside trees with an authentic aerial-matched stadium pitch:
 * terracotta 8-lane running track, 3 cross-field mowed green soccer pitches, 6 bright Mizzou Gold
 * sideline rectangular boxes, round Mizzou Gold "MU" center emblem, white goals & floodlights.
 */
export function buildStankowskiField(track) {
  const g = new THREE.Group();
  g.name = 'StankowskiField';
  const cx = 119, cz = -136; // map (119, 136), right alongside Rec's West straight (x = 195)
  const trackW = 124, trackL = 158;
  const turfW = 98, turfL = 134;

  const trackMat = mat('stankowskiTrackMat', () =>
    new THREE.MeshStandardMaterial({ map: runningTrackTexture(), roughness: 0.93 })
  );
  const turfDark = solid(PALETTE.turfDark, { roughness: 0.97 });
  const turfLight = solid(PALETTE.turfLight, { roughness: 0.97 });
  const lineMat = solid(PALETTE.turfLine, { roughness: 0.88 });
  const goldMat = solid(PALETTE.gold, { roughness: 0.75 });
  const iron = solid(PALETTE.ironBlack, { roughness: 0.6 });
  const flood = solid(PALETTE.lampGlow, { emissive: PALETTE.lampGlow, emissiveIntensity: 0.85 });

  // 1. Terracotta-red 8-lane running track perimeter with rounded corners & white lane lines
  const rr = 18;
  const trShape = new THREE.Shape();
  const hw = trackW / 2, hl = trackL / 2;
  trShape.moveTo(-hw + rr, -hl);
  trShape.lineTo(hw - rr, -hl);
  trShape.quadraticCurveTo(hw, -hl, hw, -hl + rr);
  trShape.lineTo(hw, hl - rr);
  trShape.quadraticCurveTo(hw, hl, hw - rr, hl);
  trShape.lineTo(-hw + rr, hl);
  trShape.quadraticCurveTo(-hw, hl, -hw, hl - rr);
  trShape.lineTo(-hw, -hl + rr);
  trShape.quadraticCurveTo(-hw, -hl, -hw + rr, -hl);
  const trGeo = new THREE.ShapeGeometry(trShape, 12);
  trGeo.rotateX(-Math.PI / 2);
  const trMesh = new THREE.Mesh(trGeo, trackMat);
  trMesh.position.set(cx, 0.05, cz);
  trMesh.receiveShadow = true;
  g.add(trMesh);

  // Crisp white running-lane boundary rings on the terracotta track
  for (const inset of [2.5, 6.0, 9.5]) {
    const w0 = trackW - inset * 2, l0 = trackL - inset * 2;
    for (const sx of [-1, 1]) {
      const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.28, l0 - 24), lineMat);
      ln.rotation.x = -Math.PI / 2;
      ln.position.set(cx + sx * (w0 / 2), 0.054, cz);
      g.add(ln);
    }
    for (const sz of [-1, 1]) {
      const ln = new THREE.Mesh(new THREE.PlaneGeometry(w0 - 24, 0.28), lineMat);
      ln.rotation.x = -Math.PI / 2;
      ln.position.set(cx, 0.054, cz + sz * (l0 / 2));
      g.add(ln);
    }
  }

  // 2. Two-tone mowed green intramural soccer turf field
  const baseTurf = new THREE.Mesh(new THREE.PlaneGeometry(turfW, turfL), turfDark);
  baseTurf.rotation.x = -Math.PI / 2;
  baseTurf.position.set(cx, 0.058, cz);
  baseTurf.receiveShadow = true;
  g.add(baseTurf);

  for (let zOff = -turfL / 2 + 5.5; zOff < turfL / 2; zOff += 11.2) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(turfW, 5.6), turfLight);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(cx, 0.061, cz + zOff);
    stripe.receiveShadow = true;
    g.add(stripe);
  }

  // 3. Six bright Mizzou Gold rectangular endzone/team boxes (3 per East/West sideline, matching aerial photo!)
  const subCenters = [-42, 0, 42];
  for (const side of [-1, 1]) {
    for (const zc of subCenters) {
      const goldBox = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 34.0), goldMat);
      goldBox.rotation.x = -Math.PI / 2;
      goldBox.position.set(cx + side * (turfW / 2 - 5.2), 0.066, cz + zc);
      g.add(goldBox);
    }
  }

  // 4. White touchlines, 3 cross-field soccer pitches, center circles, penalty boxes & 6 soccer goals
  const flatLine = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.068, z);
    g.add(m);
  };
  const pitchXSpan = turfW - 20.5;
  for (const zc of subCenters) {
    const pz = cz + zc;
    // Outer boundary of each cross-field
    flatLine(pitchXSpan, 0.36, cx, pz - 17);
    flatLine(pitchXSpan, 0.36, cx, pz + 17);
    flatLine(0.36, 34, cx - pitchXSpan / 2, pz);
    flatLine(0.36, 34, cx + pitchXSpan / 2, pz);
    // Halfway line & center circle (skip center circle on middle pitch where the gold MU medallion sits)
    flatLine(0.32, 34, cx, pz);
    if (zc !== 0) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(4.8, 5.15, 24), lineMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cx, 0.069, pz);
      g.add(ring);
    }
    // Penalty boxes & white soccer goal frames on East & West ends
    for (const s of [-1, 1]) {
      const gx = cx + s * (pitchXSpan / 2);
      flatLine(9.5, 0.32, gx - s * 4.75, pz - 8.5);
      flatLine(9.5, 0.32, gx - s * 4.75, pz + 8.5);
      flatLine(0.32, 17.0, gx - s * 9.5, pz);
      // White soccer goal posts + crossbar
      for (const gz of [-2.8, 2.8]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.3, 6), lineMat);
        post.position.set(gx + s * 0.4, 1.15, pz + gz);
        g.add(post);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 5.76), lineMat);
      bar.position.set(gx + s * 0.4, 2.28, pz);
      g.add(bar);
    }
  }

  // 5. Giant round Mizzou Gold center medallion with bold black "MU" emblem
  const muMat = mat('stankowskiCenterLogoMat', () =>
    new THREE.MeshBasicMaterial({
      map: stankowskiLogoTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3
    })
  );
  const muLogo = new THREE.Mesh(new THREE.PlaneGeometry(19.5, 19.5), muMat);
  muLogo.rotation.x = -Math.PI / 2;
  // Upright when viewed from the road on the East looking West across the field
  muLogo.rotation.z = Math.PI / 2;
  muLogo.position.set(cx, 0.074, cz);
  muLogo.renderOrder = 3;
  g.add(muLogo);

  // 6. Slim athletic perimeter floodlight poles outside the running track
  for (const lx of [cx - trackW / 2 - 2.2, cx + trackW / 2 + 1.8]) {
    for (const lz of [cz - 54, cz, cz + 54]) {
      if (track && !track.isBoxClearOfCorridor(lx, lz, 2.0, 2.0, 1.2)) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 18, 7), iron);
      pole.position.set(lx, 9, lz);
      pole.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 3.2), flood);
      head.position.set(lx, 18.2, lz);
      g.add(pole, head);
    }
  }

  return g;
}


/**
 * Quad North Turnaround landmark: Semicircular raised rough-cut tan-limestone retaining-wall flower bed
 * with overhanging grey limestone coping cap, dark cobble border apron, soil & spring blooms.
 */
/**
 * Quad North Turnaround landmark (B5 fix): Authentic semicircular / crescent raised rough-cut
 * warm-tan limestone retaining-wall flower bed hugging the inside left curve of the 8th St Circle turnaround,
 * with overhanging segmented light-grey stone coping cap, dark slate-cobble border apron, dark mulch & spring blooms.
 */
export function buildQuadNorthPlanter(track, isWinter = false) {
  // Center placed so the R = 6.4 m NE-facing stone crescent hugs ~1.3 m outside the left trackside railing!
  const cx = 103.6, cz = -796.8;
  const R = 6.4, H = 0.96;

  // Verify every point of the semicircular planter footprint clears the driving corridor
  if (track) {
    for (let a = 0; a <= Math.PI * 2; a += Math.PI / 4) {
      if (!track.isBoxClearOfCorridor(cx + Math.cos(a) * (R + 0.4), cz + Math.sin(a) * (R + 0.4), 0.6, 0.6, 0.55)) {
        return null;
      }
    }
  }

  const g = new THREE.Group();
  g.name = 'QuadNorthPlanter';
  g.position.set(cx, 0, cz);
  // Orient the 180° curved stone face toward North-East (+X, -Z in world) so it hugs the road bend!
  g.rotation.y = 2.32;

  const stoneWall = wallMaterial('sandstone');
  const coping = solid(0xc6c3ba, { roughness: 0.68 });
  const copingJoint = solid(0x96938b, { roughness: 0.8 });
  const cobble = solid(0x35393f, { roughness: 0.92 });
  const grassPadMat = solid(isWinter ? PALETTE.snowBase : PALETTE.lawn, { roughness: 0.96 });
  const soil = solid(0x3e2d20, { roughness: 0.98 });
  const foliage = solid(0x5b8f3d, { roughness: 0.88, flatShading: true });
  const daffodil = solid(0xf5e99c, { roughness: 0.78, flatShading: true });
  const creamBloom = solid(0xf7f4e8, { roughness: 0.78, flatShading: true });

  // Green lawn base mask (y = 0.048) hiding any stray grey background street ribbon underneath the planter
  const lawnMask = new THREE.Mesh(new THREE.CircleGeometry(R + 3.2, 24), grassPadMat);
  lawnMask.rotation.x = -Math.PI / 2;
  lawnMask.position.set(-1.2, 0.048, 0.4);
  lawnMask.receiveShadow = true;
  g.add(lawnMask);

  // True 180° D-shaped / semicircular cross-section (curved wall on +Z local side facing the road bend, flat chord back)
  const makeHalfDisk = (rad, depth) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, rad, 0, Math.PI, false);
    s.lineTo(-rad, 0);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 24 });
    geo.rotateX(Math.PI / 2); // shape XY -> XZ (+Y shape -> +Z local outward bulge), extrude +Z -> -Y (downward)
    return geo;
  };

  // Dark cobblestone border apron hugging the base of the curved stone wall (as seen in Google Street View!)
  const cobbleGeo = makeHalfDisk(R + 0.92, 0.07);
  const cobbleMesh = new THREE.Mesh(cobbleGeo, cobble);
  cobbleMesh.position.y = 0.115;
  cobbleMesh.receiveShadow = true;
  g.add(cobbleMesh);

  // Curved coursed warm-tan limestone retaining wall (world-meter UVs so individual rough-cut stones read crisply!)
  const arcSpan = Math.PI * 1.04;
  const arcStart = -Math.PI * 0.52;
  const cyl = new THREE.CylinderGeometry(R, R + 0.1, H, 26, 1, true, arcStart, arcSpan);
  const uv = cyl.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * (arcSpan * R * 0.85), (1 - uv.getY(i)) * H * 1.15);
  }
  // Rotate so cylinder theta=0 (+Z) aligns with our half-disk +Z bulge!
  const curvedWall = new THREE.Mesh(cyl, stoneWall);
  curvedWall.position.y = H / 2 + 0.05;
  curvedWall.castShadow = true;
  curvedWall.receiveShadow = true;
  g.add(curvedWall);

  // Straight back stone closure wall along the chord
  const backWall = new THREE.Mesh(createWorldUvBox(R * 2, H, 0.55), stoneWall);
  backWall.position.set(0, H / 2 + 0.05, -0.15);
  backWall.castShadow = true;
  g.add(backWall);

  // Thick overhanging light-grey cut-limestone coping cap + radial stone joint lines
  const capShape = new THREE.Shape();
  capShape.absarc(0, 0, R + 0.26, -0.04, Math.PI + 0.04, false);
  capShape.lineTo(-(R + 0.26), -0.42);
  capShape.lineTo(R + 0.26, -0.42);
  capShape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, R - 0.42, 0.02, Math.PI - 0.02, false);
  hole.lineTo(-(R - 0.42), 0.02);
  hole.closePath();
  capShape.holes.push(hole);
  const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: 0.16, bevelEnabled: false, curveSegments: 26 });
  capGeo.rotateX(Math.PI / 2);
  const capMesh = new THREE.Mesh(capGeo, coping);
  capMesh.position.y = H + 0.21;
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  g.add(capMesh);

  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    const jnt = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.17, 0.7), copingJoint);
    jnt.position.set(Math.cos(a) * (R - 0.08), H + 0.135, Math.sin(a) * (R - 0.08));
    jnt.rotation.y = Math.PI / 2 - a;
    g.add(jnt);
  }

  // Raised dark mulch soil interior (or snow-blanketed winter bed when isWinter=true)
  const soilMesh = new THREE.Mesh(makeHalfDisk(R - 0.35, 0.88), isWinter ? solid(PALETTE.snowBase, { roughness: 0.92 }) : soil);
  soilMesh.position.y = H - 0.02;
  soilMesh.receiveShadow = true;
  g.add(soilMesh);

  const winterLeaf = isWinter ? solid(0x2f5a46, { roughness: 0.9, flatShading: true }) : foliage;
  const winterCapA = isWinter ? solid(PALETTE.snowBase, { roughness: 0.9, flatShading: true }) : daffodil;
  const winterCapB = isWinter ? solid(PALETTE.snowShadow, { roughness: 0.9, flatShading: true }) : creamBloom;
  for (let ring = 1.8; ring <= R - 0.85; ring += 0.95) {
    const steps = Math.max(7, Math.round(ring * 3.8));
    for (let i = 0; i <= steps; i++) {
      const a = 0.08 + ((Math.PI - 0.16) * i) / steps;
      const px = Math.cos(a) * ring, pz = Math.sin(a) * ring;
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), winterLeaf);
      leaf.scale.set(1.2, 0.48, 1.2);
      leaf.position.set(px, H + 0.04, pz);
      g.add(leaf);
      if ((i + Math.round(ring * 2)) % 2 === 0) {
        const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), i % 2 ? winterCapA : winterCapB);
        fl.position.set(px * 0.98, H + 0.24, pz * 0.98);
        g.add(fl);
      }
    }
  }

  return g;
}


/**
 * Lowry Mall West Plaza Easter Eggs:
 * 1) "LOWRY MALL" upright tan-limestone waterfall fountain monolith with bronze plaques & cascading water
 * 2) Compact tilted dark-bronze Sundial Needle & Sphere sculpture in a raised limestone curb bed
 */
export function buildLowryMallSculptures(track) {
  const g = new THREE.Group();
  g.name = 'LowryMallSculptures';

  const stone = solid(0xcab48c, { roughness: 0.84 });
  const stoneCap = solid(0xd8c5a0, { roughness: 0.78 });
  const bronze = solid(0x3a2b22, { roughness: 0.42, metalness: 0.55 });
  const plaque = solid(0x23262b, { roughness: 0.45, metalness: 0.4 });
  const water = mat('lowryFountainWater', () => {
    const wfTex = waterfallTexture();
    wfTex.repeat.set(1.2, 1.8);
    return new THREE.MeshStandardMaterial({
      map: wfTex,
      color: 0xd9eef7,
      emissive: 0x89c4dc,
      emissiveIntensity: 0.24,
      roughness: 0.18,
      transparent: true,
      opacity: 0.84
    });
  });
  const headerMat = mat('lowryMallMonolithSign', () => {
    const map = canvasTex(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#d4c09a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#5c4c35';
      ctx.font = '700 54px "Saira Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LOWRY  MALL', w / 2, h / 2 + 2);
    }, { repeat: false });
    return new THREE.MeshStandardMaterial({ map, roughness: 0.78 });
  });

  // Easter Egg 1: Enlarged LOWRY MALL Stone Waterfall Monolith (1.75x) at map (211.0, 549.5) -> world (211.0, 0, -549.5)
  const fx = 211.0, fz = -549.5;
  if (!track || track.isBoxClearOfCorridor(fx, fz, 5.6, 4.0, 0.8)) {
    const fnt = new THREE.Group();
    fnt.position.set(fx, 0, fz);
    // Face South-East toward drivers entering Lowry Mall
    fnt.rotation.y = 0.62;
    fnt.scale.setScalar(1.75);

    const addF = (geo, m, x, y, z, rx = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.rotation.x = rx;
      o.castShadow = true;
      o.receiveShadow = true;
      fnt.add(o);
      return o;
    };
    addF(new THREE.BoxGeometry(3.2, 0.14, 2.0), stoneCap, 0, 0.07, 0);
    // Left & right upright stone piers flanking central vertical water chute
    addF(new THREE.BoxGeometry(0.92, 2.25, 0.64), stone, -0.68, 1.2, 0);
    addF(new THREE.BoxGeometry(0.92, 2.25, 0.64), stone, 0.68, 1.2, 0);
    addF(new THREE.BoxGeometry(0.44, 2.15, 0.42), bronze, 0, 1.15, -0.04);
    // Top inscribed "LOWRY MALL" lintel block
    addF(
      new THREE.BoxGeometry(2.36, 0.52, 0.7),
      [stoneCap, stoneCap, stoneCap, stoneCap, headerMat, headerMat],
      0,
      2.58,
      0
    );
    // Dark bronze dedication plaques on both sides + cascading water ribbons
    addF(new THREE.BoxGeometry(0.62, 0.34, 0.05), plaque, -0.68, 1.38, 0.33);
    addF(new THREE.BoxGeometry(0.62, 0.28, 0.05), plaque, 0.68, 1.48, 0.33);
    addF(new THREE.BoxGeometry(0.58, 0.24, 0.05), plaque, 0.68, 1.12, 0.33);
    addF(new THREE.BoxGeometry(0.36, 1.92, 0.12), water, 0, 1.08, 0.18, 0.08);
    addF(new THREE.BoxGeometry(0.76, 0.05, 0.55), water, 0, 0.16, 0.42);
    g.add(fnt);
  }

  // Easter Egg 2: Enlarged Tilted Bronze Sundial Needle & Sphere Sculpture (1.70x) at map (217.2, 558.6) -> world (217.2, 0, -558.6)
  const sx = 217.2, sz = -558.6;
  if (!track || track.isBoxClearOfCorridor(sx, sz, 5.8, 5.8, 0.8)) {
    const sc = new THREE.Group();
    sc.position.set(sx, 0, sz);
    sc.rotation.y = 0.45;
    sc.scale.setScalar(1.70);

    // Low limestone planter curb around the sculpture
    const curb = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.42, 3.3), stoneCap);
    curb.position.y = 0.21;
    const mulch = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.08, 2.85), solid(0x523c2b));
    mulch.position.y = 0.43;
    sc.add(curb, mulch);

    // Tilted dark-bronze disc ring base + slender tapered 5.6 m needle + perched bronze sphere near tip
    const disc = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.2, 8, 18), bronze);
    disc.position.set(0.1, 0.72, 0);
    disc.rotation.set(0.85, 0.2, -0.35);
    sc.add(disc);

    const pivot = new THREE.Group();
    pivot.position.set(0.05, 0.55, 0);
    pivot.rotation.z = 0.22; // characteristic lean from the reference photo
    const needle = new THREE.Mesh(new THREE.ConeGeometry(0.19, 5.8, 8), bronze);
    needle.position.y = 2.9;
    needle.castShadow = true;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), bronze);
    orb.position.set(0.28, 4.55, 0);
    orb.castShadow = true;
    pivot.add(needle, orb);
    sc.add(pivot);
    g.add(sc);
  }

  return g;
}


/**
 * Lowry Final Turn Vista: Tiger Plaza Blue Reflecting Pool + Bronze Prowling Tiger Statue
 * on stepped limestone waterfall pedestal with flower bed, opening onto the broad green Mel Carnahan Quad lawn!
 */
/**
 * Lowry Final Turn Vista (B1 + B2 + A4 + A5):
 * Authentic Tiger Plaza "OLD MISSOURI" Waterfall Fountain & Bronze Tiger Statue relocated to the South head
 * of the Mel Carnahan Quad central grass mall (map 150, 266 — matching the red arrow in B2 & aerial A5!):
 * - Rounded D-shaped red-brick & cream-limestone-coped bright azure-blue front pool
 * - Raised red-brick & stone-capped waterfall wall with "OLD MISSOURI" carved lyric plaque & cascading water sheet
 * - Heroic Bronze Prowling Tiger perched ON TOP of the waterfall wall, flanked by lush ornamental planters
 * - Circular tan campus walkways framing the wide open tree-free central grass mall behind it!
 */
export function buildTigerPlazaFountain(track) {
  const cx = 150.0, cz = -266.0; // South head of the open central Mel Carnahan Quad lawn (per B2 red arrow!)
  if (track && !track.isBoxClearOfCorridor(cx, cz, 18, 18, 1.0)) return null;

  const g = new THREE.Group();
  g.name = 'TigerPlazaFountain';
  g.position.set(cx, 0, cz);
  // Rotated 90 deg clockwise so the azure-blue front basin & "OLD MISSOURI" waterfall face outward toward grey Rollins St!
  g.rotation.y = -0.25;

  const stone = solid(0xe5d9be, { roughness: 0.75 });
  const brick = solid(0xa24d38, { roughness: 0.86 });
  const poolWater = mat('tigerPlazaWater', () => {
    const ripTex = waterRippleTexture();
    ripTex.repeat.set(0.35, 0.35);
    return new THREE.MeshStandardMaterial({
      map: ripTex,
      color: 0x32ace8,
      emissive: 0x0e5e94,
      emissiveIntensity: 0.32,
      roughness: 0.14,
      metalness: 0.1
    });
  });
  const waterfallMat = mat('tigerPlazaWaterfall', () => {
    const wfTex = waterfallTexture();
    wfTex.repeat.set(2.4, 1.0);
    return new THREE.MeshStandardMaterial({
      map: wfTex,
      color: 0xe6f8ff,
      emissive: 0x8ad2f5,
      emissiveIntensity: 0.34,
      roughness: 0.16,
      transparent: true,
      opacity: 0.78
    });
  });
  const plaqueMat = mat('oldMissouriPlaque', () => {
    const map = canvasTex(512, 192, (ctx, w, h) => {
      ctx.fillStyle = '#cfc4ab';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#9f947c';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#3b352a';
      ctx.textAlign = 'center';
      ctx.font = '800 34px "Saira Condensed", Georgia, serif';
      ctx.fillText('OLD  MISSOURI', w / 2, 46);
      ctx.font = '600 18px Georgia, serif';
      ctx.fillText('Old Missouri, Fair Missouri, Dear Old Varsity!', w / 2, 86);
      ctx.fillText('Ours Are Hearts That Fondly Love Thee, Here Is Health To Thee!', w / 2, 118);
      ctx.fillText('Proud Art Thou In Classic Beauty Of Thy Noble Past.', w / 2, 150);
    }, { repeat: false });
    return new THREE.MeshStandardMaterial({ map, roughness: 0.72 });
  });
  const bronze = solid(0x6e4e27, { metalness: 0.65, roughness: 0.36, flatShading: true });
  const darkBronze = solid(0x362512, { metalness: 0.5, roughness: 0.46, flatShading: true });
  const palmLeaf = solid(0x5a9438, { roughness: 0.85, flatShading: true });
  const goldFlower = solid(PALETTE.gold, { roughness: 0.8, flatShading: true });

  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  // 1. Paved plaza apron + flanking low red-brick & cream-stone wing walls (as in B1!)
  const apron = new THREE.Mesh(new THREE.CircleGeometry(10.5, 28), solid(PALETTE.plaza, { roughness: 0.94 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.056, 1.5);
  apron.receiveShadow = true;
  g.add(apron);

  for (const sx of [-7.4, 7.4]) {
    add(new THREE.BoxGeometry(0.95, 0.95, 5.2), brick, sx, 0.52, 2.6);
    add(new THREE.BoxGeometry(1.18, 0.18, 5.45), stone, sx, 1.08, 2.6);
    add(new THREE.BoxGeometry(1.35, 1.18, 1.35), brick, sx, 0.64, 5.1);
    add(new THREE.BoxGeometry(1.58, 0.22, 1.58), stone, sx, 1.32, 5.1);
  }

  // 2. Rounded D-shaped red-brick & cream-stone-coped bright azure-blue front pool (local +Z = front)
  const poolR = 5.4;
  const makeBasin = (rad, h) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, rad, 0, Math.PI, false);
    s.lineTo(-rad, -1.8);
    s.lineTo(rad, -1.8);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 24 });
    geo.rotateX(Math.PI / 2);
    return geo;
  };
  add(makeBasin(poolR, 0.52), brick, 0, 0.57, 2.2);
  // Overhanging cream-stone coping rim around the rounded blue basin
  const rimShape = new THREE.Shape();
  rimShape.absarc(0, 0, poolR + 0.34, 0, Math.PI, false);
  rimShape.lineTo(-(poolR + 0.34), -1.85);
  rimShape.lineTo(poolR + 0.34, -1.85);
  rimShape.closePath();
  const rimHole = new THREE.Path();
  rimHole.absarc(0, 0, poolR - 0.52, 0.03, Math.PI - 0.03, false);
  rimHole.lineTo(-(poolR - 0.52), -1.55);
  rimHole.lineTo(poolR - 0.52, -1.55);
  rimHole.closePath();
  rimShape.holes.push(rimHole);
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, { depth: 0.16, bevelEnabled: false, curveSegments: 24 });
  rimGeo.rotateX(Math.PI / 2);
  add(rimGeo, stone, 0, 0.72, 2.2);
  // Bright blue pool water surface + white waterfall splash foam strip
  add(makeBasin(poolR - 0.45, 0.12), poolWater, 0, 0.62, 2.15);
  add(new THREE.BoxGeometry(6.8, 0.08, 0.75), waterfallMat, 0, 0.65, 1.15);

  // 3. Raised Red-Brick Waterfall Wall with "OLD MISSOURI" Carved Stone Plaque & Cascading Water Sheet
  add(new THREE.BoxGeometry(9.6, 2.05, 2.4), brick, 0, 1.08, -0.45);
  add(new THREE.BoxGeometry(10.1, 0.24, 2.75), stone, 0, 2.2, -0.45);
  // Recessed "OLD MISSOURI" stone plaque + blue spillway lip + translucent waterfall sheet
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.45), plaqueMat);
  plaque.position.set(0, 1.38, 0.78);
  g.add(plaque);
  add(new THREE.BoxGeometry(7.5, 0.16, 0.42), poolWater, 0, 2.12, 0.78);
  add(new THREE.BoxGeometry(7.2, 1.55, 0.08), waterfallMat, 0, 1.34, 0.92, 0.05, 0, 0);

  // 4. Heroic Bronze Prowling Tiger Statue perched ON TOP of the waterfall wall + flanking green planters (as in B1!)
  add(new THREE.BoxGeometry(2.6, 0.28, 3.6), stone, 0, 2.44, -0.45);
  for (const sx of [-2.9, 2.9]) {
    for (let f = 0; f < 5; f++) {
      const ang = (f / 5) * Math.PI * 2;
      const frond = add(
        new THREE.ConeGeometry(0.28, 1.65, 4),
        palmLeaf,
        sx + Math.cos(ang) * 0.45,
        2.95,
        -0.35 + Math.sin(ang) * 0.4,
        Math.sin(ang) * 0.55,
        0,
        -Math.cos(ang) * 0.55
      );
      frond.scale.set(1.2, 1, 0.45);
    }
    add(new THREE.IcosahedronGeometry(0.32, 0), goldFlower, sx * 0.78, 2.52, 0.15);
  }

  const tiger = new THREE.Group();
  tiger.position.set(0, 2.56, -0.45);
  tiger.scale.setScalar(1.48);
  const tAdd = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    tiger.add(mesh);
    return mesh;
  };
  tAdd(new THREE.CylinderGeometry(0.52, 0.6, 2.4, 7, 1), bronze, 0, 1.12, -0.1, Math.PI / 2 - 0.08, 0, 0);
  tAdd(new THREE.SphereGeometry(0.66, 8, 6), bronze, 0, 1.2, 0.95);
  tAdd(new THREE.SphereGeometry(0.6, 8, 6), bronze, 0, 1.08, -1.2);
  for (const [lx, lz, rz] of [[-0.36, 1.05, 0.05], [0.36, 1.2, -0.05], [-0.38, -1.25, 0.04], [0.38, -1.05, -0.04]]) {
    tAdd(new THREE.CylinderGeometry(0.17, 0.21, 1.05, 6), bronze, lx, 0.52, lz, 0.12 * Math.sign(lz), 0, rz);
    tAdd(new THREE.BoxGeometry(0.34, 0.16, 0.42), bronze, lx, 0.08, lz + 0.1);
  }
  tAdd(new THREE.CylinderGeometry(0.36, 0.5, 0.7, 7), bronze, 0, 1.62, 1.28, 0.75, 0, 0);
  tAdd(new THREE.SphereGeometry(0.46, 8, 6), bronze, 0, 1.98, 1.62);
  tAdd(new THREE.BoxGeometry(0.42, 0.3, 0.42), bronze, 0, 1.88, 2.0);
  for (const s of [-1, 1]) {
    tAdd(new THREE.ConeGeometry(0.13, 0.26, 4), bronze, s * 0.3, 2.36, 1.56, 0, 0, -s * 0.3);
  }
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) tAdd(new THREE.BoxGeometry(0.07, 0.55, 0.11), darkBronze, s * 0.55, 1.2, -1.0 + i * 0.45, 0, 0, s * 0.35);
  }
  g.add(tiger);

  return g;
}


/**
 * Stadium Champions Dr Left-Horizon Landmark:
 * Multi-tiered South Endzone Champions Club Pavilion crowned by a massive glowing orange-gold
 * "MIZZOU / HOME" jumbo LED board & stadium floodlight racks, filling the open left vista on Champions Dr!
 */
export function buildStadiumChampionsComplex(track, preset = 'afternoon') {
  const cx = -236.0, cz = 676.0; // map (-236, -676), 30+ m clear between Champions Dr & Faurot South Endzone
  if (track && !track.isBoxClearOfCorridor(cx, cz, 78, 26, 1.5)) return null;

  const isLit = preset === 'night' || preset === 'dusk';
  const g = new THREE.Group();
  g.name = 'StadiumChampionsComplex';
  g.position.set(cx, 0, cz);
  // Angled slightly West-South-West so drivers coming East along Champions Dr see the full glowing facade!
  g.rotation.y = -0.22;

  const concrete = solid(PALETTE.stadium, { roughness: 0.86 });
  const dark = solid(0x181a1e, { roughness: 0.65 });
  const brick = wallMaterial('red_brick', isLit);
  const glass = solid(0x243442, { roughness: 0.22, metalness: 0.25 });
  const gold = solid(PALETTE.gold, { roughness: 0.42, emissive: PALETTE.gold, emissiveIntensity: isLit ? 0.35 : 0.08 });
  const emeraldLed = solid(0x1fa855, { emissive: 0x1fa855, emissiveIntensity: 0.65, roughness: 0.35 });
  const crimsonLed = solid(0xd9381e, { emissive: 0xd9381e, emissiveIntensity: 0.65, roughness: 0.35 });
  const screenMat = mat(`championsJumboMat:${isLit}`, () =>
    new THREE.MeshStandardMaterial({
      map: championsJumboTexture(),
      emissive: 0xffffff,
      emissiveMap: championsJumboTexture(),
      emissiveIntensity: isLit ? 1.15 : 0.62,
      roughness: 0.35
    })
  );

  const add = (geo, m, x, y, z) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  // Multi-tier stadium club & suite pavilion (74 m wide x 20 m deep x 19 m tall)
  add(createWorldUvBox(72, 7.2, 18), brick, 0, 3.6, 0);
  // Colonade concrete piers across lower & upper club decks
  for (let px = -33; px <= 33.1; px += 6.6) {
    add(new THREE.BoxGeometry(1.3, 18.4, 19.6), concrete, px, 9.2, 0);
  }
  // Glazed club suites + cantilevered concourse decks + colorful stadium LED ribbon boards (as in photo!)
  add(new THREE.BoxGeometry(69, 4.4, 16.5), glass, 0, 10.2, 0);
  add(new THREE.BoxGeometry(74, 1.1, 21.0), concrete, 0, 7.5, 0);
  add(new THREE.BoxGeometry(74.4, 0.75, 21.3), emeraldLed, 0, 8.2, 0);
  add(new THREE.BoxGeometry(69, 3.8, 15.6), glass, 0, 15.2, 0);
  add(new THREE.BoxGeometry(75, 1.2, 21.4), dark, 0, 13.0, 0);
  add(new THREE.BoxGeometry(75.4, 0.75, 21.6), crimsonLed, 0, 13.7, 0);
  add(new THREE.BoxGeometry(76, 1.5, 22.0), dark, 0, 18.4, 0);
  add(new THREE.BoxGeometry(76.4, 0.65, 22.3), gold, 0, 19.3, 0);

  // Giant glowing orange-gold "HOME" Mizzou Jumbotron rising to y = 35 m above the roof deck!
  add(new THREE.BoxGeometry(52, 16.2, 2.8), dark, 0, 27.6, 0);
  add(new THREE.BoxGeometry(22, 2.4, 2.9), gold, 0, 36.6, 0);
  // Double-sided glowing LED screen (visible from both Champions Dr South & Start Straight North!)
  for (const [sz, ry] of [[1.48, 0], [-1.48, Math.PI]]) {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(48.5, 14.4), screenMat);
    scr.position.set(0, 27.6, sz);
    scr.rotation.y = ry;
    g.add(scr);
  }
  // Flanking black wing pylons beside the jumbotron
  for (const sx of [-28.5, 28.5]) {
    add(new THREE.BoxGeometry(4.2, 15.4, 3.2), dark, sx, 27.2, 0);
    add(new THREE.BoxGeometry(0.6, 14.2, 3.4), gold, sx, 27.2, 0);
  }

  return g;
}

/**
 * Quad landmark: Swallow Hall's iconic 4.5-story central square red-brick Bell/Entrance Tower
 * facing West toward The Columns, topped with a steep 4-sided pyramidal dark-slate spire & lucarne.
 */
export function buildSwallowTower(b, track, isNight = false) {
  const cz = -(b.minY + b.maxY) / 2;
  // Position flush at Swallow Hall's West front facing The Columns (clear of Quad's East brick road at x = 145)
  const cx = Math.max(b.minX + 3.4, 156.6);
  if (track && !track.isBoxClearOfCorridor(cx, cz, 8.4, 8.4, 0.8)) return null;

  const g = new THREE.Group();
  g.name = 'SwallowBellTower';
  g.position.set(cx, 0, cz);

  const brick = wallMaterial('brick_arched', isNight);
  const brickSolid = solid(0x984d3b, { roughness: 0.88 });
  const white = solid(PALETTE.whiteTrim, { roughness: 0.72 });
  const stone = solid(0xe5dbc2, { roughness: 0.8 });
  const slate = solid(PALETTE.slateRoof, { roughness: 0.7 });
  const glass = solid(PALETTE.glass, { roughness: 0.28 });

  const tw = 8.0, tH = 21.0, spireH = 9.4;
  const shaft = new THREE.Mesh(createWorldUvBox(tw, tH, tw), brick);
  shaft.position.y = tH / 2;
  shaft.castShadow = shaft.receiveShadow = true;
  g.add(shaft);

  for (const y of [1.2, 4.6, 8.2, 11.8, 15.4, tH - 0.35]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.45, 0.34, tw + 0.45), white);
    band.position.y = y;
    g.add(band);
  }
  // West-facing (local -X) white-stone arched entrance portal + triple arched belfry windows (as in A2 & A3!)
  const portal = new THREE.Mesh(new THREE.BoxGeometry(0.65, 4.4, 4.8), stone);
  portal.position.set(-tw / 2 - 0.2, 2.2, 0);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.75, 3.4, 2.6), glass);
  door.position.set(-tw / 2 - 0.25, 1.7, 0);
  g.add(portal, door);

  for (const wz of [-1.5, 1.5]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.9, 1.55), white);
    frame.position.set(-tw / 2 - 0.05, 13.4, wz);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.5, 1.18), glass);
    win.position.set(-tw / 2 - 0.08, 13.4, wz);
    g.add(frame, win);
  }
  for (const wz of [-2.1, 0, 2.1]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.3, 1.45), white);
    frame.position.set(-tw / 2 - 0.06, 17.6, wz);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.9, 1.08), glass);
    win.position.set(-tw / 2 - 0.09, 17.6, wz);
    g.add(frame, win);
  }

  // Steep 4-sided pyramidal dark-slate spire + iconic white-trimmed brick gable clock peak on West face (A2/A3!)
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.9, 0.55, tw + 0.9), white);
  cornice.position.y = tH + 0.2;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.78, spireH, 4).rotateY(Math.PI / 4), slate);
  spire.position.y = tH + 0.45 + spireH / 2;
  spire.castShadow = true;

  const pkShape = new THREE.Shape();
  pkShape.moveTo(-2.4, 0); pkShape.lineTo(2.4, 0); pkShape.lineTo(0, 3.2); pkShape.closePath();
  const pkTrim = new THREE.Mesh(new THREE.ExtrudeGeometry(pkShape, { depth: 1.6, bevelEnabled: false }), white);
  pkTrim.rotation.y = -Math.PI / 2;
  pkTrim.position.set(-tw / 2 + 1.45, tH + 0.45, 0);
  const pkIn = new THREE.Shape();
  pkIn.moveTo(-1.85, 0.22); pkIn.lineTo(1.85, 0.22); pkIn.lineTo(0, 2.68); pkIn.closePath();
  const pkBrick = new THREE.Mesh(new THREE.ExtrudeGeometry(pkIn, { depth: 1.72, bevelEnabled: false }), brickSolid);
  pkBrick.rotation.y = -Math.PI / 2;
  pkBrick.position.set(-tw / 2 + 1.5, tH + 0.45, 0);
  const oculus = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.3, 12).rotateZ(Math.PI / 2), white);
  oculus.position.set(-tw / 2 - 0.18, tH + 1.65, 0);
  g.add(cornice, spire, pkTrim, pkBrick, oculus);

  // Three crisp white gabled dormers on EACH wing (North & South of the central tower, facing The Columns as in A2 & A3!)
  for (const dz of [-15.8, -11.6, -7.4, 7.4, 11.6, 15.8]) {
    if (track && !track.isBoxClearOfCorridor(cx + 0.8, cz + dz, 3.2, 2.6, 0.6)) continue;
    const dm = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.1, 2.15), white);
    dm.position.set(0.8, 11.6, dz);
    const dw = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.2, 12).rotateZ(Math.PI / 2), glass);
    dw.position.set(-0.62, 11.75, dz);
    const dr = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.25, 4).rotateY(Math.PI / 4), slate);
    dr.position.set(0.8, 13.2, dz);
    g.add(dm, dw, dr);
  }

  return g;
}

/**
 * Quad Turn 1 Right Building (Residence on Francis Quad): Symmetrical Victorian Romanesque
 * Red-Brick Hall with TWO octagonal corner towers + steep dark-slate conical spires,
 * central tall 3-window peaked red-brick gable, and twin stone Romanesque archway entrances!
 */
export function buildTwinSpireFacade(b, track, isNight = false) {
  const westX = b.minX + 1.2;
  const cz = -(b.minY + b.maxY) / 2;
  const span = Math.max(26, b.maxY - b.minY);
  if (track && !track.isBoxClearOfCorridor(westX, cz, 8.0, span + 4, 1.0)) return null;

  const g = new THREE.Group();
  g.name = 'TwinSpireRomanesqueFacade';
  g.position.set(westX, 0, cz);

  const brick = wallMaterial('brick_arched', isNight);
  const brickSolid = solid(0x984d3b, { roughness: 0.88 });
  const white = solid(PALETTE.whiteTrim, { roughness: 0.72 });
  const stone = solid(0xdcceB4, { roughness: 0.82 });
  const slate = solid(PALETTE.slateRoof, { roughness: 0.7 });
  const glass = solid(PALETTE.glass, { roughness: 0.28 });
  const darkArch = solid(0x1b1615, { roughness: 0.85 });

  const H = 12.2;
  // Unify the stepped Overture West wall into one clean symmetrical 3-part Romanesque front
  const body = new THREE.Mesh(createWorldUvBox(4.2, H, span - 2.0), brick);
  body.position.set(1.4, H / 2, 0);
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  for (const y of [1.2, 4.7, 8.4, H - 0.25]) {
    const belt = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.28, span - 1.6), white);
    belt.position.set(1.4, y, 0);
    g.add(belt);
  }

  // 1. Two symmetrical octagonal red-brick corner towers with steep dark-slate conical spires
  const r = 2.85, tH = 15.0, spireH = 7.2;
  const octGeo = new THREE.CylinderGeometry(r, r, tH, 8);
  const ringGeo = new THREE.CylinderGeometry(r + 0.16, r + 0.16, 0.3, 8);
  const coneGeo = new THREE.ConeGeometry(r + 0.42, spireH, 8);
  for (const tz of [-(span / 2 - 2.6), span / 2 - 2.6]) {
    const tow = new THREE.Mesh(octGeo, brickSolid);
    tow.position.set(-0.6, tH / 2, tz);
    tow.castShadow = tow.receiveShadow = true;
    g.add(tow);
    for (const ry of [1.2, 4.7, 8.4, 12.0, tH - 0.25]) {
      const rg = new THREE.Mesh(ringGeo, white);
      rg.position.set(-0.6, ry, tz);
      g.add(rg);
    }
    for (const wy of [6.4, 10.2, 13.4]) {
      for (const wz of [-0.95, 0.95]) {
        const wf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, 1.05), white);
        wf.position.set(-0.6 - r * 0.92, wy, tz + wz * 0.7);
        const wg = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.85, 0.76), glass);
        wg.position.set(-0.6 - r * 0.94, wy, tz + wz * 0.7);
        g.add(wf, wg);
      }
    }
    const sp = new THREE.Mesh(coneGeo, slate);
    sp.position.set(-0.6, tH + spireH / 2, tz);
    sp.castShadow = true;
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.1, 8), white);
    fin.position.set(-0.6, tH + spireH + 0.45, tz);
    g.add(sp, fin);
  }

  // 2. Central projecting peaked red-brick gable with triple tall arched windows
  const gw = 10.6;
  const centerPav = new THREE.Mesh(createWorldUvBox(2.4, H + 1.0, gw), brick);
  centerPav.position.set(-0.4, (H + 1.0) / 2, 0);
  centerPav.castShadow = true;
  g.add(centerPav);
  for (const wz of [-2.8, 0, 2.8]) {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6.6, 2.0), white);
    wf.position.set(-1.62, 7.6, wz);
    const wg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.1, 1.56), glass);
    wg.position.set(-1.65, 7.6, wz);
    g.add(wf, wg);
  }
  // Peaked red-brick triangular gable + white stone coping + triple upper arches
  const gShape = new THREE.Shape();
  gShape.moveTo(-gw / 2 - 0.3, 0);
  gShape.lineTo(gw / 2 + 0.3, 0);
  gShape.lineTo(0, 4.8);
  gShape.closePath();
  const gTrim = new THREE.Mesh(new THREE.ExtrudeGeometry(gShape, { depth: 2.5, bevelEnabled: false }), white);
  gTrim.rotation.y = -Math.PI / 2;
  gTrim.position.set(0.85, H + 1.0, 0);
  const gIn = new THREE.Shape();
  gIn.moveTo(-gw / 2 + 0.35, 0.25);
  gIn.lineTo(gw / 2 - 0.35, 0.25);
  gIn.lineTo(0, 4.3);
  gIn.closePath();
  const gBrick = new THREE.Mesh(new THREE.ExtrudeGeometry(gIn, { depth: 2.62, bevelEnabled: false }), brickSolid);
  gBrick.rotation.y = -Math.PI / 2;
  gBrick.position.set(0.91, H + 1.0, 0);
  g.add(gTrim, gBrick);
  for (const wz of [-1.5, 0, 1.5]) {
    const aw = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.8, 0.95), glass);
    aw.position.set(-1.72, H + 2.3, wz);
    g.add(aw);
  }

  // 3. Twin Richardsonian Romanesque round-arched stone entrance portals flanking the central gable
  const archSpan = (span / 2 - 2.6 + gw / 2) * 0.5;
  for (const az of [-archSpan, archSpan]) {
    const surround = new THREE.Mesh(new THREE.BoxGeometry(1.5, 4.4, 4.8), stone);
    surround.position.set(-0.25, 2.2, az);
    const archCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 1.65, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), darkArch);
    archCyl.position.set(-0.3, 2.2, az);
    const archBox = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.2, 3.3), darkArch);
    archBox.position.set(-0.3, 1.1, az);
    g.add(surround, archCyl, archBox);
  }

  return g;
}

/**
 * Francis Quad West Landmark: Historic Lafferre Hall (1893 Engineering East) facing East
 * toward Francis Quadrangle & The Columns.
 * Features: continuous central red-brick square bell tower + steep dark-slate 4-sided spire
 * with white-trimmed triangular gable & circular oculus, bold white tower cornice, triple arched
 * belfry windows, light-limestone arched portal + double doors + stone steps, recessed connector
 * bays, symmetrical red-brick wings with white belt courses, slender rectangular multi-pane
 * windows, steep dark-slate mansard/hipped wing roofs with recessed light flat inner deck, and
 * 3 white-trimmed peaked gable dormers on each wing roof. Merged by material (~8 draw calls).
 */
export function buildLafferreHall(track, isNight = false, isWinter = false) {
  const cx = 45.7;
  const cz = -694.2;
  const yaw = -0.034; // aligns East facade dead-parallel to Francis Quad west walkway (v14->v19)
  if (track && !track.isBoxClearOfCorridor(cx, cz, 18.4, 43.2, 0.4)) return null;

  const g = new THREE.Group();
  g.name = 'LafferreHall';
  g.position.set(cx, 0, cz);
  g.rotation.y = yaw;

  const brickMat = plainRedBrickMaterial();
  const brickSolid = solid(PALETTE.redBrick, { roughness: 0.9 });
  const stone = solid(PALETTE.limestone, { roughness: 0.84 });
  const white = solid(PALETTE.whiteTrim, { roughness: 0.74 });
  const slate = solid(isWinter ? 0x626c78 : PALETTE.slateRoof, { roughness: 0.72 });
  const deckMat = solid(isWinter ? PALETTE.snowBase : PALETTE.stepsStone, { roughness: 0.9 });
  const glass = isNight
    ? mat('lafferreGlassNight', () =>
        new THREE.MeshStandardMaterial({
          color: PALETTE.glass,
          emissive: PALETTE.windowLit,
          emissiveIntensity: 0.42,
          roughness: 0.28,
          metalness: 0.15
        })
      )
    : solid(PALETTE.glass, { roughness: 0.25, metalness: 0.2 });
  const doorMat = solid(PALETTE.domeDark, { roughness: 0.65 });
  const shrubMat = solid(isWinter ? 0xd2e1ee : PALETTE.leaves[3], { roughness: 0.92, flatShading: true });

  // Merge meshes by material so the entire hero landmark renders in ~8 draw calls
  const uvGeos = [];
  const plainBuckets = new Map();
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();

  const pushGeo = (rawGeo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, keepUv = false) => {
    const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
    if (!keepUv && geo.attributes.uv) geo.deleteAttribute('uv');
    tmpE.set(rx, ry, rz);
    tmpQ.setFromEuler(tmpE);
    tmpP.set(x, y, z);
    tmpS.set(1, 1, 1);
    tmpM.compose(tmpP, tmpQ, tmpS);
    geo.applyMatrix4(tmpM);
    if (keepUv) {
      uvGeos.push(geo);
    } else {
      if (!plainBuckets.has(material)) plainBuckets.set(material, []);
      plainBuckets.get(material).push(geo);
    }
  };

  const addBox = (w, h, d, material, x, y, z, rx = 0, ry = 0, rz = 0) => {
    if (material === brickMat) {
      pushGeo(createWorldUvBox(w, h, d), brickMat, x, y, z, rx, ry, rz, true);
    } else {
      pushGeo(new THREE.BoxGeometry(w, h, d), material, x, y, z, rx, ry, rz, false);
    }
  };

  const makeTriGeo = (positions) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  };

  const pushQuad = (arr, a, b, c, d) => {
    arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  };

  // Helper: clean CCW hipped/mansard slate roof with recessed light flat inner deck (matching aerial photo!)
  const addMansardRoof = (x0, x1, z0, z1, yBot, yTop, inX, inZ, { deck = true } = {}) => {
    const tx0 = x0 + inX;
    const tx1 = x1 - inX;
    const tz0 = z0 + inZ;
    const tz1 = z1 - inZ;
    const slPos = [];
    // East (+X), West (-X), South (+Z), North (-Z) sloped slate faces (verified CCW outward normals)
    pushQuad(slPos, [x1, yBot, z1], [x1, yBot, z0], [tx1, yTop, tz0], [tx1, yTop, tz1]);
    pushQuad(slPos, [x0, yBot, z0], [x0, yBot, z1], [tx0, yTop, tz1], [tx0, yTop, tz0]);
    pushQuad(slPos, [x0, yBot, z1], [x1, yBot, z1], [tx1, yTop, tz1], [tx0, yTop, tz1]);
    pushQuad(slPos, [x1, yBot, z0], [x0, yBot, z0], [tx0, yTop, tz0], [tx1, yTop, tz0]);
    pushGeo(makeTriGeo(slPos), slate);
    // Crisp white ridge/deck rim framing + recessed light flat inner roof deck
    if (deck && tx1 > tx0 + 0.5 && tz1 > tz0 + 0.5) {
      const dkPos = [];
      pushQuad(dkPos, [tx0, yTop - 0.08, tz1], [tx1, yTop - 0.08, tz1], [tx1, yTop - 0.08, tz0], [tx0, yTop - 0.08, tz0]);
      pushGeo(makeTriGeo(dkPos), deckMat);
      // Thin dark-slate coping strips around inner roof perimeter
      const rimH = 0.24;
      const rimT = 0.34;
      addBox(tx1 - tx0 + rimT, rimH, rimT, slate, (tx0 + tx1) / 2, yTop + rimH / 2 - 0.08, tz0);
      addBox(tx1 - tx0 + rimT, rimH, rimT, slate, (tx0 + tx1) / 2, yTop + rimH / 2 - 0.08, tz1);
      addBox(rimT, rimH, tz1 - tz0 + rimT, slate, tx0, yTop + rimH / 2 - 0.08, (tz0 + tz1) / 2);
      addBox(rimT, rimH, tz1 - tz0 + rimT, slate, tx1, yTop + rimH / 2 - 0.08, (tz0 + tz1) / 2);
    }
  };

  // Helper: slender rectangular white-framed multi-pane window on an East (+X), West (-X), North (-Z), or South (+Z) wall
  const addRectWindow = (face, u, yCenter, w, h, wallCoord, { arched = false, sill = true, lintel = true } = {}) => {
    const dir = face === 'E' || face === 'S' ? 1 : -1;
    const alongZ = face === 'E' || face === 'W';
    const place = (matRef, depth, bh, bw, offOut, dy = 0, du = 0) => {
      if (alongZ) {
        addBox(depth, bh, bw, matRef, wallCoord + dir * offOut, yCenter + dy, u + du);
      } else {
        addBox(bw, bh, depth, matRef, u + du, yCenter + dy, wallCoord + dir * offOut);
      }
    };
    const rectH = arched ? h - w * 0.45 : h;
    const rectY = arched ? -w * 0.225 : 0;
    // Outer white frame + recessed dark glass + classic multi-pane muntin crossbars
    place(white, 0.16, rectH + 0.14, w + 0.16, 0.06, rectY);
    place(glass, 0.20, rectH - 0.08, w - 0.18, 0.08, rectY);
    // Vertical center mullion + two horizontal muntin bars
    place(white, 0.23, rectH - 0.04, 0.08, 0.09, rectY);
    place(white, 0.23, 0.08, w - 0.14, 0.09, rectY + rectH * 0.14);
    place(white, 0.23, 0.08, w - 0.14, 0.09, rectY - rectH * 0.18);
    if (arched) {
      const rOut = w / 2 + 0.09;
      const rIn = w / 2 - 0.08;
      const archY = yCenter + h / 2 - w * 0.45;
      const archOut = new THREE.CylinderGeometry(rOut, rOut, 0.18, 12, 1, false, 0, Math.PI);
      const archIn = new THREE.CylinderGeometry(rIn, rIn, 0.22, 12, 1, false, 0, Math.PI);
      if (alongZ) {
        archOut.rotateZ(Math.PI / 2);
        archIn.rotateZ(Math.PI / 2);
        pushGeo(archOut, white, wallCoord + dir * 0.06, archY, u);
        pushGeo(archIn, glass, wallCoord + dir * 0.08, archY, u);
      } else {
        archOut.rotateZ(Math.PI / 2);
        archOut.rotateY(Math.PI / 2);
        archIn.rotateZ(Math.PI / 2);
        archIn.rotateY(Math.PI / 2);
        pushGeo(archOut, white, u, archY, wallCoord + dir * 0.06);
        pushGeo(archIn, glass, u, archY, wallCoord + dir * 0.08);
      }
      // Transom bar across arch springline
      place(white, 0.23, 0.09, w - 0.12, 0.09, h / 2 - w * 0.45);
    }
    if (sill) place(stone, 0.34, 0.18, w + 0.34, 0.14, -h / 2 - 0.09);
    if (lintel && !arched) place(stone, 0.28, 0.26, w + 0.30, 0.11, h / 2 + 0.13);
  };

  // =========================================================================
  // 1. SYMMETRICAL SOUTH & NORTH WINGS (z: +8.0..+21.8 and -21.8..-8.0)
  // =========================================================================
  const wingD = 18.6; // x: -9.6 .. +9.0
  const wingW = 13.8;
  const wingX = -0.3;
  const eaveY = 10.85;

  for (const s of [-1, 1]) {
    const zc = s * 14.9;
    // Limestone foundation plinth + white water-table cap
    addBox(wingD + 0.28, 1.45, wingW + 0.28, stone, wingX, 0.725, zc);
    addBox(wingD + 0.40, 0.22, wingW + 0.40, white, wingX, 1.50, zc);
    // Main 2-story red-brick wing mass
    addBox(wingD, eaveY - 1.45, wingW, brickMat, wingX, 1.45 + (eaveY - 1.45) / 2, zc);
    // Horizontal limestone/white belt course between 1st & 2nd floor + bold overhanging white cornice
    addBox(wingD + 0.30, 0.30, wingW + 0.30, stone, wingX, 5.75, zc);
    addBox(wingD + 0.26, 0.28, wingW + 0.26, white, wingX, 10.55, zc);
    addBox(wingD + 0.68, 0.44, wingW + 0.68, white, wingX, 10.95, zc);

    // 4 slender rectangular 6-over-6 windows per floor on East facade facing Francis Quad
    for (const wz of [s * 9.9, s * 13.2, s * 16.5, s * 19.8]) {
      addRectWindow('E', wz, 3.55, 1.32, 2.85, 9.0);
      addRectWindow('E', wz, 7.90, 1.32, 2.85, 9.0);
    }
    // 4 matching windows per floor on outer South (+21.8) / North (-21.8) side wall
    const sideFace = s > 0 ? 'S' : 'N';
    const sideZ = s * 21.8;
    for (const wx of [-6.0, -1.8, 2.4, 6.4]) {
      addRectWindow(sideFace, wx, 3.55, 1.32, 2.85, sideZ);
      addRectWindow(sideFace, wx, 7.90, 1.32, 2.85, sideZ);
    }

    // Steep dark-slate hipped wing roof with recessed light inner flat deck
    const z0 = s > 0 ? 7.80 : -22.15;
    const z1 = s > 0 ? 22.15 : -7.80;
    addMansardRoof(-9.85, 9.32, z0, z1, 11.15, 14.85, 3.35, 2.85, { deck: true });

    // 3 crisp white-trimmed peaked gable dormers on EACH wing's East roof slope!
    for (const dz of [s * 11.3, s * 14.9, s * 18.5]) {
      // Dormer box anchored deep into the slate slope (zero floating edges)
      addBox(2.9, 1.60, 1.98, white, 7.12, 11.98, dz);
      // Recessed arched/rectangular dormer window on East front (x = 8.58)
      addBox(0.18, 1.12, 0.96, glass, 8.56, 11.98, dz);
      addBox(0.22, 1.12, 0.08, white, 8.58, 11.98, dz);
      addBox(0.22, 0.08, 0.96, white, 8.58, 12.02, dz);
      // White triangular gable pediment on front (x = 8.58) + dark-slate pitched mini-roof back into main roof
      const gHalfW = 1.16;
      const gPeakH = 1.05;
      const gBaseY = 12.76;
      const gFrontX = 8.64;
      const gBackX = 5.45;
      // Front white gable triangle (extruded thin slab facing +X)
      const gShape = new THREE.Shape();
      gShape.moveTo(-gHalfW, 0);
      gShape.lineTo(gHalfW, 0);
      gShape.lineTo(0, gPeakH);
      gShape.closePath();
      const gTrim = new THREE.ExtrudeGeometry(gShape, { depth: 0.24, bevelEnabled: false });
      gTrim.rotateY(Math.PI / 2);
      pushGeo(gTrim, white, gFrontX - 0.20, gBaseY, dz);
      // Dark-slate pitched dormer roof slabs running cleanly back into main roof
      const dmRoof = [];
      const ridgeY = gBaseY + gPeakH + 0.06;
      const eaveZ0 = dz - gHalfW - 0.14;
      const eaveZ1 = dz + gHalfW + 0.14;
      // North roof pitch (-Z outward, +Y)
      pushQuad(dmRoof, [gBackX, gBaseY - 0.04, eaveZ0], [gFrontX + 0.10, gBaseY - 0.04, eaveZ0], [gFrontX + 0.10, ridgeY, dz], [gBackX, ridgeY, dz]);
      // South roof pitch (+Z outward, +Y)
      pushQuad(dmRoof, [gFrontX + 0.10, gBaseY - 0.04, eaveZ1], [gBackX, gBaseY - 0.04, eaveZ1], [gBackX, ridgeY, dz], [gFrontX + 0.10, ridgeY, dz]);
      pushGeo(makeTriGeo(dmRoof), slate);
    }

    // Tidy low foundation hedges along wing plinth (strictly <= x=10.3, well clear of Quad railing)
    for (let hz = 9.0; hz <= 20.8; hz += 2.1) {
      const bush = new THREE.IcosahedronGeometry(0.76, 1);
      bush.scale(0.95, 0.72, 1.18);
      pushGeo(bush, shrubMat, 9.55, 0.52, s * hz);
    }
  }

  // =========================================================================
  // 2. RECESSED CONNECTOR BAYS (z: -8.0..-3.8 and +3.8..+8.0, x: -9.6..+7.9)
  // =========================================================================
  const connD = 17.5; // x: -9.6 .. +7.9
  const connX = -0.85;
  addBox(connD + 0.24, 1.45, 16.2, stone, connX, 0.725, 0);
  addBox(connD + 0.34, 0.22, 16.3, white, connX, 1.50, 0);
  addBox(connD, eaveY - 1.45, 16.0, brickMat, connX, 1.45 + (eaveY - 1.45) / 2, 0);
  addBox(connD + 0.26, 0.30, 16.2, stone, connX, 5.75, 0);
  addBox(connD + 0.58, 0.44, 16.3, white, connX, 10.95, 0);
  // Continuous center roof joining both wings seamlessly behind & flanking the tower
  addMansardRoof(-9.85, 8.22, -8.8, 8.8, 11.15, 14.68, 3.15, 0.35, { deck: true });

  // Twin tall slender vertical multi-pane windows flanking the central tower (exact match to aerial photo)
  for (const s of [-1, 1]) {
    for (const wz of [s * 4.95, s * 6.75]) {
      addRectWindow('E', wz, 3.55, 1.12, 3.00, 7.9);
      addRectWindow('E', wz, 7.90, 1.12, 3.10, 7.9);
    }
  }

  // =========================================================================
  // 3. CENTRAL TALL SQUARE RED-BRICK BELL TOWER (continuous y = 0 .. 21.8 m)
  // =========================================================================
  const tX0 = 0.2;
  const tX1 = 9.2;
  const tD = tX1 - tX0; // 9.0 m E-W
  const tXc = (tX0 + tX1) / 2; // 4.7 m
  const tW = 7.6; // z: -3.8 .. +3.8
  const tH = 21.4;

  // Continuous plinth & square red-brick tower shaft rising straight through wing roofs
  addBox(tD + 0.32, 1.45, tW + 0.32, stone, tXc, 0.725, 0);
  addBox(tD + 0.44, 0.22, tW + 0.44, white, tXc, 1.50, 0);
  addBox(tD, tH - 1.45, tW, brickMat, tXc, 1.45 + (tH - 1.45) / 2, 0);

  // Crisp horizontal limestone/white belt bands wrapping all 4 faces of the tower
  addBox(tD + 0.36, 0.34, tW + 0.36, stone, tXc, 5.75, 0);
  addBox(tD + 0.44, 0.36, tW + 0.44, white, tXc, 10.95, 0);
  addBox(tD + 0.42, 0.34, tW + 0.42, white, tXc, 16.05, 0);

  // Grand stone steps (5 stepped risers from ground y=0 up to portal landing y=1.38) + stone cheek walls
  for (let i = 0; i < 5; i++) {
    const stepH = 1.38 * ((5 - i) / 5);
    const stepFront = 9.2 + 0.37 * (i + 1); // reaches local x = 11.05 (world x ~ 56.75, clear of West track wall at 57.55!)
    addBox(0.42, stepH, 4.4, stone, stepFront - 0.21, stepH / 2, 0);
  }
  for (const sz of [-2.42, 2.42]) {
    addBox(1.95, 1.65, 0.46, stone, 10.15, 0.825, sz);
    addBox(2.05, 0.16, 0.56, white, 10.15, 1.72, sz);
  }

  // Light-limestone semicircular arched entrance portal + double doors + glazed fanlight transom
  addBox(0.62, 4.15, 4.95, stone, 9.48, 3.45, 0);
  addBox(0.72, 0.28, 5.20, white, 9.52, 5.56, 0); // cornice cap above portal
  // Recessed dark doorway & semicircular fanlight arch
  addBox(0.68, 2.15, 2.75, doorMat, 9.52, 2.48, 0);
  // Twin double door panels with white center stile & side jambs
  addBox(0.74, 2.12, 0.10, white, 9.55, 2.46, 0);
  for (const dz of [-1.38, 1.38]) {
    addBox(0.74, 2.18, 0.16, white, 9.55, 2.49, dz);
  }
  // Semicircular fanlight arch above doors (y = 3.55 .. 4.95)
  const fanOut = new THREE.CylinderGeometry(1.52, 1.52, 0.72, 16, 1, false, 0, Math.PI);
  fanOut.rotateZ(Math.PI / 2);
  pushGeo(fanOut, white, 9.54, 3.55, 0);
  const fanIn = new THREE.CylinderGeometry(1.32, 1.32, 0.78, 16, 1, false, 0, Math.PI);
  fanIn.rotateZ(Math.PI / 2);
  pushGeo(fanIn, glass, 9.56, 3.55, 0);
  // White transom bar & radiating fanlight mullion
  addBox(0.82, 0.14, 2.86, white, 9.58, 3.55, 0);
  addBox(0.82, 1.30, 0.08, white, 9.58, 4.20, 0);
  // Limestone stone nameplate tablet directly above entrance arch
  addBox(0.24, 0.56, 4.4, stone, 9.28, 5.88, 0);

  // Tower 2nd story (y: 6.3 .. 10.4): Triple vertical windows above entrance arch
  for (const wz of [-1.95, 0, 1.95]) {
    addRectWindow('E', wz, 8.20, 1.12, 3.15, tX1);
  }

  // Tower 3rd story (y: 11.4 .. 15.7, rising above wing roofs): Paired tall windows on all 4 sides
  for (const wz of [-1.25, 1.25]) {
    addRectWindow('E', wz, 13.55, 1.22, 3.20, tX1, { arched: true });
    addRectWindow('W', wz, 13.55, 1.22, 3.20, tX0, { arched: true });
  }
  for (const wx of [tXc - 1.45, tXc + 1.45]) {
    addRectWindow('N', wx, 13.55, 1.22, 3.20, -tW / 2, { arched: true });
    addRectWindow('S', wx, 13.55, 1.22, 3.20, tW / 2, { arched: true });
  }

  // Tower 4th / Belfry story (y: 16.5 .. 21.1): Triple round-arched belfry windows on all 4 faces!
  for (const wz of [-2.05, 0, 2.05]) {
    addRectWindow('E', wz, 18.75, 1.24, 3.45, tX1, { arched: true });
    addRectWindow('W', wz, 18.75, 1.24, 3.45, tX0, { arched: true });
  }
  for (const wx of [tXc - 2.35, tXc, tXc + 2.35]) {
    addRectWindow('N', wx, 18.75, 1.24, 3.45, -tW / 2, { arched: true });
    addRectWindow('S', wx, 18.75, 1.24, 3.45, tW / 2, { arched: true });
  }

  // Bold overhanging white bracketed tower cornice (y = 21.3 .. 22.15)
  addBox(tD + 0.56, 0.34, tW + 0.56, white, tXc, 21.45, 0);
  addBox(tD + 1.10, 0.48, tW + 1.10, white, tXc, 21.88, 0);

  // =========================================================================
  // 4. STEEP DARK-SLATE 4-SIDED PYRAMIDAL SPIRE + TRIANGULAR GABLE & OCULUS
  // =========================================================================
  const spY0 = 22.12;
  const spH = 9.0;
  const spTopY = spY0 + spH;
  const sx0 = tX0 - 0.38;
  const sx1 = tX1 + 0.38;
  const sz0 = -tW / 2 - 0.38;
  const sz1 = tW / 2 + 0.38;
  const apex = [tXc, spTopY, 0];

  // Exact CCW 4-sided pyramid (matches tower rectangular base with zero distortion!)
  const spirePos = [
    // East face (+X, +Y)
    sx1, spY0, sz1, sx1, spY0, sz0, ...apex,
    // West face (-X, +Y)
    sx0, spY0, sz0, sx0, spY0, sz1, ...apex,
    // South face (+Z, +Y)
    sx0, spY0, sz1, sx1, spY0, sz1, ...apex,
    // North face (-Z, +Y)
    sx1, spY0, sz0, sx0, spY0, sz0, ...apex
  ];
  pushGeo(makeTriGeo(spirePos), slate);
  // Crisp white apex cap & finial spire
  pushGeo(new THREE.ConeGeometry(0.42, 1.35, 4).rotateY(Math.PI / 4), white, tXc, spTopY + 0.55, 0);

  // Iconic East (and West) triangular spire gable (lucarne) with bold white trim, red-brick tympanum & white round oculus!
  const sgHalfW = 2.45;
  const sgH = 4.35;
  for (const side of [1, -1]) {
    const faceX = side > 0 ? tX1 + 0.08 : tX0 - 0.08;
    const innerX = side > 0 ? tX1 - 2.8 : tX0 + 2.8;
    // Outer white triangular gable border
    const outTri = new THREE.Shape();
    outTri.moveTo(-sgHalfW, 0);
    outTri.lineTo(sgHalfW, 0);
    outTri.lineTo(0, sgH);
    outTri.closePath();
    const trimGeo = new THREE.ExtrudeGeometry(outTri, { depth: 0.34, bevelEnabled: false });
    trimGeo.rotateY(Math.PI / 2);
    pushGeo(trimGeo, white, side > 0 ? faceX - 0.16 : faceX - 0.18, spY0, 0);

    // Inner red-brick triangular tympanum
    const inTri = new THREE.Shape();
    inTri.moveTo(-sgHalfW + 0.44, 0.22);
    inTri.lineTo(sgHalfW - 0.44, 0.22);
    inTri.lineTo(0, sgH - 0.56);
    inTri.closePath();
    const brickTri = new THREE.ExtrudeGeometry(inTri, { depth: 0.44, bevelEnabled: false });
    brickTri.rotateY(Math.PI / 2);
    pushGeo(brickTri, brickSolid, side > 0 ? faceX - 0.18 : faceX - 0.26, spY0, 0);

    // White circular oculus ring + dark circular eye centered inside the gable
    const ocOut = new THREE.CylinderGeometry(0.72, 0.72, 0.68, 16).rotateZ(Math.PI / 2);
    const ocIn = new THREE.CylinderGeometry(0.46, 0.46, 0.76, 16).rotateZ(Math.PI / 2);
    pushGeo(ocOut, white, faceX, spY0 + 1.55, 0);
    pushGeo(ocIn, glass, faceX, spY0 + 1.55, 0);

    // Dark-slate pitched roof backing behind the triangular gable seamlessly intersecting the main pyramid
    const bkPos = [];
    const ridgeY = spY0 + sgH + 0.08;
    const xFront = side > 0 ? faceX + 0.24 : faceX - 0.24;
    if (side > 0) {
      pushQuad(bkPos, [innerX, spY0, -sgHalfW - 0.12], [xFront, spY0, -sgHalfW - 0.12], [xFront, ridgeY, 0], [innerX, ridgeY, 0]);
      pushQuad(bkPos, [xFront, spY0, sgHalfW + 0.12], [innerX, spY0, sgHalfW + 0.12], [innerX, ridgeY, 0], [xFront, ridgeY, 0]);
    } else {
      pushQuad(bkPos, [xFront, spY0, -sgHalfW - 0.12], [innerX, spY0, -sgHalfW - 0.12], [innerX, ridgeY, 0], [xFront, ridgeY, 0]);
      pushQuad(bkPos, [innerX, spY0, sgHalfW + 0.12], [xFront, spY0, sgHalfW + 0.12], [xFront, ridgeY, 0], [innerX, ridgeY, 0]);
    }
    pushGeo(makeTriGeo(bkPos), slate);
  }

  // Merge all geometries by material into clean low-draw-call meshes
  if (uvGeos.length) {
    const mergedUv = mergeGeometries(uvGeos, false);
    uvGeos.forEach((geo) => geo.dispose());
    const mesh = new THREE.Mesh(mergedUv, brickMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  for (const [material, list] of plainBuckets.entries()) {
    const merged = mergeGeometries(list, false);
    list.forEach((geo) => geo.dispose());
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  return g;
}

/**
 * Lightweight 1-draw-call winter snowfall Points volume centered smoothly around the camera.
 * Uses GPU point sprites with soft circular falloff, zero per-frame allocations, and respects
 * quality tiers & Reduced Motion.
 */
export function buildSnowfall(count = 850) {
  const SPAN_XZ = 110;
  const SPAN_Y = 36;
  const halfXZ = SPAN_XZ * 0.5;
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 3); // x: fall speed, y: phase, z: size
  let s = 202612;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rand() - 0.5) * SPAN_XZ;
    pos[i * 3 + 1] = rand() * SPAN_Y;
    pos[i * 3 + 2] = (rand() - 0.5) * SPAN_XZ;
    seed[i * 3] = 2.8 + rand() * 2.4;
    seed[i * 3 + 1] = rand() * Math.PI * 2;
    seed[i * 3 + 2] = 0.24 + rand() * 0.26;
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, (_, i) => seed[i * 3 + 2])), 1));

  const snowMat = new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: 420 },
      uOpacity: { value: 0.78 }
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      uniform float uScale;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        gl_PointSize = clamp(aSize * uScale / dist, 1.5, 9.0);
        vFade = smoothstep(58.0, 22.0, dist) * smoothstep(1.2, 4.0, dist);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vFade;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float soft = smoothstep(1.0, 0.2, d);
        gl_FragColor = vec4(0.95, 0.98, 1.0, soft * uOpacity * vFade);
      }`,
    transparent: true,
    depthWrite: false
  });

  const pts = new THREE.Points(geo, snowMat);
  pts.name = 'WinterSnowfall';
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  pts.userData.noMerge = true;

  let initialized = false;
  pts.userData.update = (dt, time, camPos, { reducedMotion = false, scale = 1.0 } = {}) => {
    const activeCount = Math.max(0, Math.floor(count * scale));
    pts.visible = activeCount > 0;
    if (!pts.visible || !camPos) return;
    geo.setDrawRange(0, activeCount);
    snowMat.uniforms.uOpacity.value = reducedMotion ? 0.45 : 0.80;
    const speedMul = reducedMotion ? 0.35 : 1.0;
    const cx = camPos.x;
    const cz = camPos.z;
    const cyMin = Math.max(0.2, camPos.y - 10);

    if (!initialized) {
      for (let i = 0; i < count; i++) {
        pos[i * 3] += cx;
        pos[i * 3 + 1] = cyMin + (pos[i * 3 + 1] % SPAN_Y);
        pos[i * 3 + 2] += cz;
      }
      initialized = true;
    }

    const driftX = Math.sin(time * 0.45) * 1.1 * speedMul;
    const driftZ = Math.cos(time * 0.38) * 0.9 * speedMul;
    for (let i = 0; i < activeCount; i++) {
      const i3 = i * 3;
      const fall = seed[i3] * speedMul;
      const ph = seed[i3 + 1];
      let x = pos[i3] + (driftX + Math.sin(time * 1.4 + ph) * 0.65 * speedMul) * dt;
      let y = pos[i3 + 1] - fall * dt;
      let z = pos[i3 + 2] + (driftZ + Math.cos(time * 1.2 + ph) * 0.55 * speedMul) * dt;

      // Wrap seamlessly into camera-centered box
      const dx = x - cx;
      if (dx > halfXZ) x -= SPAN_XZ;
      else if (dx < -halfXZ) x += SPAN_XZ;
      const dz = z - cz;
      if (dz > halfXZ) z -= SPAN_XZ;
      else if (dz < -halfXZ) z += SPAN_XZ;
      if (y < cyMin) y += SPAN_Y;
      else if (y > cyMin + SPAN_Y) y -= SPAN_Y;

      pos[i3] = x;
      pos[i3 + 1] = y;
      pos[i3 + 2] = z;
    }
    posAttr.needsUpdate = true;
  };
  return pts;
}
