import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, ROOF_COLORS, wallMaterial, solid, mat } from './style.js';

/*
 * Building generator v2 (v0.6). Turns a footprint (map-space rings) into a building with
 * layers, so that the campus no longer reads as identical extruded boxes:
 *
 *   plinth (stone base, slightly proud)  →  facade walls with windows  →  cornice / parapet
 *   →  roof: hipped or gabled slate / green metal (rectangular footprints) or flat with parapet
 *   →  occasional extras: white cupola, Collegiate-Gothic tower with spire, chimneys, rooftop plant.
 *
 * Everything is pushed into per-material buckets and merged once per track.
 */

const PLINTH_H = 1.1;
const PLINTH_OUT = 0.14;
const CORNICE_OUT = 0.32;

export function hash01(a, b = 0, c = 0) {
  const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return h - Math.floor(h);
}

export function ringArea(ring) {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return -s * 0.5; // >0 = counter-clockwise in map space (x east, y north)
}

export function openRing(ring) {
  const r = ring.slice();
  if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  return r;
}

function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Minimum-area oriented bounding box (map space). */
export function orientedBox(ring) {
  const hull = convexHull(ring);
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const q of hull) {
      const u = q[0] * ux + q[1] * uy, v = -q[0] * uy + q[1] * ux;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u);
      minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (!best || area < best.area) {
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      best = { area, cx: cu * ux - cv * uy, cy: cu * uy + cv * ux, ux, uy, hu: (maxU - minU) / 2, hv: (maxV - minV) / 2 };
    }
  }
  if (!best) return null;
  // long axis first
  if (best.hv > best.hu) best = { ...best, ux: -best.uy, uy: best.ux, hu: best.hv, hv: best.hu };
  return best;
}

/* ------------------------------------------------------------------ geometry helpers */

class Buckets {
  constructor() {
    this.map = new Map(); // key -> { material, geos: [] , uv:boolean }
  }
  add(key, material, geo) {
    let b = this.map.get(key);
    if (!b) this.map.set(key, (b = { material, geos: [] }));
    b.geos.push(geo);
  }
  /**
   * One mesh per textured material and map cell; every plain-coloured part goes into a single
   * vertex-coloured material per cell. Few draw calls, and cells behind the camera are culled.
   */
  build(group, namePrefix) {
    const out = new Map(); // key -> { material, geos, shadow }
    const plain = mat('buildings:plain', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
    const c = new THREE.Vector3();
    for (const [key, b] of this.map) {
      const m = b.material;
      const isPlain = !m.map && m.emissive.getHex() === 0 && !m.transparent;
      const shadow = !key.startsWith('kit') || key.startsWith('kituv'); // trims and mullions cast nothing
      const size = isPlain ? 260 : 520;
      for (const g of b.geos) {
        if (!g) continue;
        g.computeBoundingBox();
        g.boundingBox.getCenter(c);
        const k = [isPlain ? 'plain' : m.uuid, shadow, Math.floor(c.x / size), Math.floor(c.z / size)].join('|');
        if (!out.has(k)) out.set(k, { material: isPlain ? plain : m, geos: [], shadow, name: isPlain ? 'plain' : key });
        if (isPlain) {
          const n = g.attributes.position.count, a = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) { a[i * 3] = m.color.r; a[i * 3 + 1] = m.color.g; a[i * 3 + 2] = m.color.b; }
          g.setAttribute('color', new THREE.BufferAttribute(a, 3));
          g.deleteAttribute('uv');
        }
        out.get(k).geos.push(g);
      }
    }
    for (const { material, geos, shadow, name } of out.values()) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) { console.error('building merge failed', name); continue; }
      const m = new THREE.Mesh(merged, material);
      m.name = `${namePrefix}:${name}`;
      m.userData.noMerge = true; // already batched
      m.castShadow = shadow;
      m.receiveShadow = true;
      group.add(m);
    }
    this.map.clear();
    return out.size;
  }
}

/** Collect triangles; `uv` optional. Triangles are auto-oriented away from `inside` when given. */
class TriBuilder {
  constructor(withUv) {
    this.pos = [];
    this.uv = withUv ? [] : null;
  }
  tri(a, b, c, uva, uvb, uvc, inside) {
    if (inside) {
      const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
      const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const mx = (a[0] + b[0] + c[0]) / 3 - inside[0], my = (a[1] + b[1] + c[1]) / 3 - inside[1], mz = (a[2] + b[2] + c[2]) / 3 - inside[2];
      if (nx * mx + ny * my + nz * mz < 0) {
        [b, c] = [c, b];
        [uvb, uvc] = [uvc, uvb];
      }
    }
    this.pos.push(...a, ...b, ...c);
    if (this.uv) this.uv.push(...(uva || [0, 0]), ...(uvb || [0, 0]), ...(uvc || [0, 0]));
  }
  quad(a, b, c, d, uvs, inside) {
    this.tri(a, b, c, uvs?.[0], uvs?.[1], uvs?.[2], inside);
    this.tri(a, c, d, uvs?.[0], uvs?.[2], uvs?.[3], inside);
  }
  geometry() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

/**
 * Vertical band along a ring. Map ring (x,y) → world (x, y0..y1, -y).
 * `out` pushes the band outward (along the outward edge normal) by that many metres.
 * `faceOut` = true: faces outward (walls); the ring orientation decides which side that is.
 */
function ringBand(tb, ring, y0, y1, out, withUv) {
  const n = ring.length;
  const ccw = ringArea(ring) > 0;
  // vertex offsets (miter, clamped)
  const off = ring.map((p, i) => {
    if (!out) return [p[0], p[1]];
    const a = ring[(i - 1 + n) % n], c = ring[(i + 1) % n];
    const e1 = norm2(p[0] - a[0], p[1] - a[1]), e2 = norm2(c[0] - p[0], c[1] - p[1]);
    // outward normal for a CCW ring is the right-hand normal (dy, -dx)
    const s = ccw ? 1 : -1;
    const n1 = [e1[1] * s, -e1[0] * s], n2 = [e2[1] * s, -e2[0] * s];
    let mx = n1[0] + n2[0], my = n1[1] + n2[1];
    const ml = Math.hypot(mx, my) || 1;
    mx /= ml; my /= ml;
    const cos = Math.max(0.35, mx * n1[0] + my * n1[1]);
    return [p[0] + (mx * out) / cos, p[1] + (my * out) / cos];
  });
  let u = 0;
  for (let i = 0; i < n; i++) {
    const a = off[i], b = off[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.02) continue;
    const s = ccw ? 1 : -1;
    // world-space outward normal of this edge: map (dy,-dx)*s → world (nx, -ny)
    const nmx = ((b[1] - a[1]) / len) * s, nmy = (-(b[0] - a[0]) / len) * s;
    const A0 = [a[0], y0, -a[1]], B0 = [b[0], y0, -b[1]], B1 = [b[0], y1, -b[1]], A1 = [a[0], y1, -a[1]];
    const midX = (a[0] + b[0]) / 2 - nmx, midZ = -((a[1] + b[1]) / 2 - nmy);
    const inside = [midX, (y0 + y1) / 2, midZ];
    const uvs = withUv ? [[u, 1 - y0], [u + len, 1 - y0], [u + len, 1 - y1], [u, 1 - y1]] : null;
    tb.quad(A0, B0, B1, A1, uvs, inside);
    u += len;
  }
  return off;
}

function norm2(x, y) {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

/** Horizontal cap between an inner ring and the same ring pushed out (cornice top / plinth top). */
function ringLedge(tb, inner, outer, y) {
  const n = inner.length;
  for (let i = 0; i < n; i++) {
    const a = inner[i], b = inner[(i + 1) % n], c = outer[(i + 1) % n], d = outer[i];
    const A = [a[0], y, -a[1]], B = [b[0], y, -b[1]], C = [c[0], y, -c[1]], D = [d[0], y, -d[1]];
    tb.quad(A, B, C, D, null, [(a[0] + b[0]) / 2, y - 5, -(a[1] + b[1]) / 2]);
  }
}

function flatCap(rings, y) {
  const shape = new THREE.Shape(rings[0].map(([x, yy]) => new THREE.Vector2(x, yy)));
  for (let h = 1; h < rings.length; h++) shape.holes.push(new THREE.Path(rings[h].map(([x, yy]) => new THREE.Vector2(x, yy))));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  const ni = g.toNonIndexed();
  g.dispose();
  ni.deleteAttribute('uv');
  return ni;
}

function prim(geo, { x, y, z, ry = 0, sx = 1, sy = 1, sz = 1 }) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.scale(sx, sy, sz);
  g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const OCT = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
const OCT_CONE = new THREE.ConeGeometry(1, 1, 8, 1);
const SQ_CONE = new THREE.ConeGeometry(Math.SQRT2 / 2, 1, 4, 1).rotateY(Math.PI / 4);
const DOME = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);

/* ------------------------------------------------------------------ styles */

/** Pick a facade + roof style from the building's data and a stable hash. */
export function pickStyle({ name = '', style = null, cx = 0, cy = 0, zone = 'campus', height = 10, area = 400 }) {
  const h = hash01(cx, cy, name.length);
  const h2 = hash01(cy, cx, 7);
  let facade;
  if (style === 'limestone') facade = h < 0.5 ? 'limestone' : 'stone_gothic';
  else if (style === 'red_brick') facade = h < 0.55 ? 'brick_arched' : 'red_brick';
  else if (style === 'stadium') facade = 'stadium';
  else if (zone === 'downtown') facade = ['brick_dark', 'brick_tan', 'filler_brick', 'modern', 'filler_stone', 'red_brick'][Math.floor(h * 6)];
  else if (zone === 'medical' || height > 24) facade = h < 0.6 ? 'modern' : 'filler_grey';
  else facade = h < 0.3 ? 'red_brick' : h < 0.45 ? 'brick_arched' : h < 0.6 ? 'brick_dark' : h < 0.72 ? 'brick_tan' : h < 0.84 ? 'filler_stone' : h < 0.93 ? 'stone_gothic' : 'modern';
  const brick = /brick/.test(facade);
  const roofColor = facade === 'limestone' || facade === 'stone_gothic' ? (h2 < 0.55 ? 'green' : 'lead') : brick ? (h2 < 0.85 ? 'slate' : 'green') : 'tar';
  const trim = brick ? PALETTE.whiteTrim : facade === 'modern' ? 0xbdb8ae : 0xe4d9bd;
  return { facade, brick, roofColor, trim, h, h2 };
}

/**
 * Add one building to `buckets`.
 * @param {Buckets} buckets
 * @param {Array} rings  map-space rings (outer first), closed or open
 * @param {object} o     { height, name, style, zone, isNight, landmark }
 */
export function addBuilding(buckets, rings, o) {
  const outer = openRing(rings[0]);
  if (outer.length < 3) return null;
  const area = Math.abs(ringArea(outer));
  if (area < 4) return null;
  const cxy = outer.reduce((a, p) => [a[0] + p[0] / outer.length, a[1] + p[1] / outer.length], [0, 0]);
  const st = pickStyle({ ...o, cx: cxy[0], cy: cxy[1], area });
  if (o.facade) {
    st.facade = o.facade;
    st.brick = /brick/.test(o.facade);
    st.trim = st.brick ? PALETTE.whiteTrim : 0xe4d9bd;
    if (!st.brick && st.roofColor === 'slate') st.roofColor = 'lead';
  }
  const isNight = !!o.isNight;
  const isWinter = !!o.isWinter;
  const height = Math.max(4.5, o.height);
  const box = orientedBox(outer);
  const fill = box ? area / (4 * box.hu * box.hv) : 0;
  const holes = rings.slice(1).map(openRing).filter((r) => r.length >= 3);

  // roof type
  const rectish = box && fill > 0.8 && box.hv <= 17 && box.hv >= 3 && holes.length === 0;
  let roof = 'flat';
  if (rectish && st.facade !== 'modern' && st.facade !== 'stadium' && height < 30) {
    roof = st.brick ? (area < 260 || st.h2 > 0.7 ? 'gable' : 'hip') : st.h2 < 0.5 ? 'hip' : 'flat';
  }
  let roofH = roof === 'flat' ? 0 : Math.min(8.5, Math.max(2.4, box.hv * 0.62));
  let eave = roof === 'flat' ? height : Math.max(4.2, height - roofH * 0.6);
  if (o.roof && box) {
    // landmark override, e.g. Jesse Hall's low hipped slate roof under the dome
    roof = o.roof.type;
    roofH = o.roof.h;
    eave = o.roof.eave;
    if (o.roof.facade) st.facade = o.roof.facade;
    if (o.roof.color) st.roofColor = o.roof.color;
    st.h = 1; // no random extras on landmarks
  }

  const result = { eave, ridge: eave + roofH, box, facade: st.facade, roofType: roof };
  const wallMat = wallMaterial(st.facade, isNight);
  const trimMat = solid(st.trim, { roughness: 0.75 });
  const plinthMat = solid(st.brick ? 0xcfc3a6 : 0xb7ad97, { roughness: 0.9 });
  const roofMat = solid(isWinter ? PALETTE.snowRoof : ROOF_COLORS[st.roofColor], { roughness: isWinter ? 0.9 : 0.85 });

  // 1. plinth + facade walls (outer ring and courtyard holes)
  for (const ring of [outer, ...holes]) {
    const isHole = ring !== outer;
    const r = isHole ? (ringArea(ring) > 0 ? ring.slice().reverse() : ring) : ringArea(ring) > 0 ? ring : ring.slice().reverse();
    const pl = new TriBuilder(false);
    const plOut = ringBand(pl, r, 0, PLINTH_H, PLINTH_OUT, false);
    ringLedge(pl, r, plOut, PLINTH_H);
    buckets.add('plinth' + plinthMat.uuid, plinthMat, pl.geometry());
    const w = new TriBuilder(true);
    ringBand(w, r, PLINTH_H * 0.5, eave, 0, true);
    buckets.add('wall:' + st.facade, wallMat, w.geometry());
    // cornice (pitched) or parapet (flat)
    const tr = new TriBuilder(false);
    if (roof === 'flat') {
      const p = ringBand(tr, r, eave - 0.35, eave + 0.95, 0.18, false);
      ringLedge(tr, r, p, eave + 0.95);
    } else {
      const p = ringBand(tr, r, eave - 0.45, eave + 0.05, CORNICE_OUT, false);
      ringLedge(tr, r, p, eave - 0.45);
    }
    buckets.add('trim' + trimMat.uuid, trimMat, tr.geometry());
  }

  // 2. roof
  if (roof === 'flat') {
    buckets.add('roof' + roofMat.uuid, roofMat, flatCap([outer, ...holes], eave + 0.6));
    // rooftop plant on larger roofs
    if (area > 500) {
      const plant = solid(0x8d8a84, { roughness: 0.8 });
      const k = 1 + Math.floor(st.h * 2.5);
      for (let i = 0; i < k && box; i++) {
        const u = (hash01(i, cxy[0]) - 0.5) * box.hu, v = (hash01(cxy[1], i) - 0.5) * box.hv;
        const x = box.cx + box.ux * u - box.uy * v, y = box.cy + box.uy * u + box.ux * v;
        buckets.add('plant' + plant.uuid, plant, prim(UNIT_BOX, { x, y: eave + 1.5, z: -y, sx: 3 + 3 * st.h, sy: 1.8, sz: 2.5 + 2 * st.h2, ry: Math.atan2(box.uy, box.ux) }));
      }
    }
  } else {
    pitchedRoof(buckets, box, eave, roofH, roof, roofMat, wallMat, trimMat, st);
    // chimneys
    if (st.brick && area > 220) {
      const ch = solid(0x8f3f2a, { roughness: 0.9 });
      for (const s of [-1, 1]) {
        if (hash01(s, cxy[0], cxy[1]) < 0.35) continue;
        const u = s * box.hu * 0.55, v = box.hv * 0.25;
        const x = box.cx + box.ux * u - box.uy * v, y = box.cy + box.uy * u + box.ux * v;
        buckets.add('chim' + ch.uuid, ch, prim(UNIT_BOX, { x, y: eave + roofH * 0.7 + 0.8, z: -y, sx: 0.9, sy: roofH * 0.9 + 1.6, sz: 1.4, ry: -Math.atan2(box.uy, box.ux) }));
      }
    }
  }

  // 3. character extras (stable per building)
  const bigAcademic = st.brick && area > 650 && height >= 9 && box && !o.roof;
  if (bigAcademic && roof === 'hip' && st.h < 0.4) cupola(buckets, box, eave + roofH, st);
  else if (bigAcademic && (o.name || st.h > 0.75) && st.h2 < 0.45) gothicTower(buckets, box, eave, roofH, wallMat, roofMat, trimMat, st);
  return result;
}

function pitchedRoof(buckets, box, eave, H, type, roofMat, wallMat, trimMat, st) {
  const ov = 0.45; // overhang
  const L = box.hu + ov, W = box.hv + ov;
  const ux = box.ux, uy = box.uy;
  const P = (u, v, y) => [box.cx + ux * u - uy * v, y, -(box.cy + uy * u + ux * v)];
  const base = eave - 0.15;
  const top = eave + H;
  const center = [box.cx, base - 1, -box.cy];
  const tb = new TriBuilder(false);
  const c00 = P(-L, -W, base), c10 = P(L, -W, base), c11 = P(L, W, base), c01 = P(-L, W, base);
  if (type === 'hip') {
    const r = Math.max(0, L - W);
    const r0 = P(-r, 0, top), r1 = P(r, 0, top);
    tb.quad(c00, c10, r1, r0, null, center);
    tb.quad(c11, c01, r0, r1, null, center);
    tb.tri(c10, c11, r1, null, null, null, center);
    tb.tri(c01, c00, r0, null, null, null, center);
  } else {
    const r0 = P(-L, 0, top), r1 = P(L, 0, top);
    tb.quad(c00, c10, r1, r0, null, center);
    tb.quad(c11, c01, r0, r1, null, center);
    // gable end walls: match brick wall tone on brick buildings (instead of giant blank white slabs)
    const g = new TriBuilder(false);
    const e = box.hu + 0.02;
    for (const s of [-1, 1]) {
      g.tri(P(s * e, -box.hv, base + 0.1), P(s * e, box.hv, base + 0.1), P(s * e, 0, top - 0.25), null, null, null, [box.cx, base, -box.cy]);
    }
    const gableMat = st.brick
      ? solid(st.facade === 'brick_dark' ? 0x84402c : st.facade === 'brick_tan' ? 0xc79a6b : PALETTE.redBrick, { roughness: 0.9 })
      : trimMat;
    buckets.add('gable' + gableMat.uuid, gableMat, g.geometry());
  }
  buckets.add('roof' + roofMat.uuid, roofMat, tb.geometry());
}

function cupola(buckets, box, ridgeY, st) {
  const white = solid(PALETTE.whiteTrim, { roughness: 0.6 });
  const dark = solid(PALETTE.domeDark, { roughness: 0.5, metalness: 0.15 });
  const x = box.cx, z = -box.cy;
  const r = Math.min(2.4, Math.max(1.4, box.hv * 0.22));
  buckets.add('cup' + white.uuid, white, prim(UNIT_BOX, { x, y: ridgeY - 0.3, z, sx: r * 2.4, sy: 1.2, sz: r * 2.4, ry: -Math.atan2(box.uy, box.ux) }));
  buckets.add('cup' + white.uuid, white, prim(OCT, { x, y: ridgeY + 1.4, z, sx: r, sy: 2.6, sz: r }));
  buckets.add('cupd' + dark.uuid, dark, prim(DOME, { x, y: ridgeY + 2.7, z, sx: r * 1.05, sy: r * 1.1, sz: r * 1.05 }));
  buckets.add('cup' + white.uuid, white, prim(OCT, { x, y: ridgeY + 2.7 + r * 1.1 + 0.5, z, sx: 0.32, sy: 1.0, sz: 0.32 }));
  buckets.add('cupd' + dark.uuid, dark, prim(OCT_CONE, { x, y: ridgeY + 2.7 + r * 1.1 + 1.6, z, sx: 0.36, sy: 1.6, sz: 0.36 }));
}

function gothicTower(buckets, box, eave, roofH, wallMat, roofMat, trimMat, st) {
  // square brick tower at one end of the long axis, rising above the roof with a steep spire
  const s = st.h < 0.6 ? 1 : -1;
  const side = Math.min(6.5, Math.max(4.2, box.hv * 0.55));
  const u = s * (box.hu - side * 0.5 - 0.3);
  const v = box.hv * (st.h2 < 0.2 ? 0 : 0.35) - side * 0.15;
  const cx = box.cx + box.ux * u - box.uy * v, cy = box.cy + box.uy * u + box.ux * v;
  const top = eave + roofH + 6.5;
  const half = side / 2;
  const ang = Math.atan2(box.uy, box.ux);
  const ring = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([a, b]) => [
    cx + Math.cos(ang) * a - Math.sin(ang) * b,
    cy + Math.sin(ang) * a + Math.cos(ang) * b
  ]);
  const w = new TriBuilder(true);
  ringBand(w, ring, eave - 1, top, 0, true);
  buckets.add('wall:tower' + wallMat.uuid, wallMat, w.geometry());
  const tr = new TriBuilder(false);
  const p = ringBand(tr, ring, top - 0.2, top + 0.6, 0.35, false);
  ringLedge(tr, ring, p, top + 0.6);
  buckets.add('trim' + trimMat.uuid, trimMat, tr.geometry());
  const spireMat = solid(PALETTE.slateRoof, { roughness: 0.7 });
  buckets.add('roof' + spireMat.uuid, spireMat, prim(SQ_CONE, { x: cx, y: top + 0.6 + side * 0.9, z: -cy, sx: side * 1.12, sy: side * 1.8, sz: side * 1.12, ry: -ang }));
  // small corner pinnacles
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = cx + Math.cos(ang) * a * half - Math.sin(ang) * b * half;
    const py = cy + Math.sin(ang) * a * half + Math.cos(ang) * b * half;
    buckets.add('roof' + spireMat.uuid, spireMat, prim(SQ_CONE, { x: px, y: top + 1.6, z: -py, sx: 0.7, sy: 2.0, sz: 0.7, ry: -ang }));
  }
}

export function createBuildingBuckets() {
  return new Buckets();
}

/** For tests / tools: the material key set in use. */
export function buildingMaterialKeys(buckets) {
  return [...buckets.map.keys()];
}

export { mat };
