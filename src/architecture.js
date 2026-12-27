import * as THREE from 'three';
import { PALETTE, wallMaterial, solid, mat, canvasTex } from './style.js';
import { hash01, orientedBox, ringArea, openRing } from './buildings.js';

/*
 * Architecture kit (v0.6): the relief that makes one campus building differ from the next.
 * addBuilding() makes the massing (walls, plinth, roof); the functions here dress the sides the
 * player can see, using the reference photos in docs/reference/photos as the model:
 *
 *   rec            MizzouRec — ashlar gables, dark gridded windows, green standing-seam roofs (04, 15)
 *   studentCenter  MU Student Center — stepped sandstone cubes, zinc window boxes, pier arcade (08, 10)
 *   ellis          Ellis Library — tall arched windows between engaged Ionic columns (03, 11, 20)
 *   gothic         Memorial Union and the White Campus — gabled bays, buttresses, pinnacles (05, 16, 18, 19)
 *   redCampus      Francis Quad — white belt courses, quoins, pedimented pavilions, dormers (06, 12, 17)
 *   cornell        Cornell Hall — brick, limestone base, octagonal turret (09, 14)
 *   arena          Hearnes Center / Mizzou Arena, and the vaulted indoor practice hall (07)
 *   storefront     downtown shops: lit windows, awnings, signs
 *   modern         sun-shades and a glass stair tower
 *
 * Every part lives in face space: u metres along the wall, y up, d metres out from the wall.
 */

const NEAR = 120; // only dress faces this close to the road
const M4 = new THREE.Matrix4();

/** One straight side of a building. `toWorld` maps (u, y, d) to world space. */
class Face {
  constructor(a, b, kit) {
    this.kit = kit;
    this.len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.ux = (b[0] - a[0]) / this.len;
    this.uz = -(b[1] - a[1]) / this.len;
    this.ox = a[0];
    this.oz = -a[1];
    this.nx = -this.uz; // outward
    this.nz = this.ux;
  }
  point(u, d = 0) {
    return [this.ox + this.ux * u + this.nx * d, this.oz + this.uz * u + this.nz * d];
  }
  /** Is the strip u0..u1, d metres deep, clear of the road and its walls? */
  clear(u0, u1, d) {
    const n = Math.max(1, Math.ceil((u1 - u0) / 3));
    for (let i = 0; i <= n; i++) {
      const [x, z] = this.point(u0 + ((u1 - u0) * i) / n, d);
      if (this.kit.roadDist(x, z) < 2.2) return false;
    }
    return true;
  }
  put(material, geo, u, y, d, key = '') {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!key.startsWith('uv')) g.deleteAttribute('uv');
    M4.set(this.ux, 0, this.nx, this.ox + this.ux * u + this.nx * d, 0, 1, 0, y, this.uz, 0, this.nz, this.oz + this.uz * u + this.nz * d, 0, 0, 0, 1);
    g.applyMatrix4(M4);
    this.kit.buckets.add(`kit${key}${material.uuid}`, material, g);
  }
  /** Solid box spanning u0..u1, y0..y1, d0..d1. */
  box(material, u0, u1, y0, y1, d0, d1) {
    const g = BOX.clone();
    g.scale(u1 - u0, y1 - y0, d1 - d0);
    this.put(material, g, (u0 + u1) / 2, (y0 + y1) / 2, (d0 + d1) / 2);
  }
  /** Projecting block faced with a facade texture (front and both sides) and a coping on top. */
  wall(kind, u0, u1, y0, y1, d, coping = null) {
    const w = u1 - u0;
    const pos = [], uv = [];
    const quad = (A, B, C, D, s) => {
      for (const p of [A, B, C, A, C, D]) { pos.push(...p); uv.push(s(p), 1 - p[1]); }
    };
    quad([0, y0, d], [w, y0, d], [w, y1, d], [0, y1, d], (p) => p[0]);
    quad([0, y0, 0], [0, y0, d], [0, y1, d], [0, y1, 0], (p) => p[2] - d);
    quad([w, y0, d], [w, y0, 0], [w, y1, 0], [w, y1, d], (p) => w + d - p[2]);
    this.put(this.kit.wallMat(kind), tris(pos, uv), u0, 0, 0, 'uv' + kind);
    if (coping) this.box(coping, u0 - 0.15, u1 + 0.15, y1, y1 + 0.45, -0.3, d + 0.18);
  }
  /** Triangular gable with coping, on a front `d` metres out; its roof runs `back` metres inwards. */
  gable(kind, roof, coping, uc, w, y, h, d, back) {
    const hw = w / 2;
    this.put(this.kit.wallMat(kind), tris([-hw, y, d, hw, y, d, 0, y + h, d], [0, 1 - y, w, 1 - y, hw, 1 - y - h]), uc, 0, 0, 'uv' + kind);
    const ov = 0.35;
    const L = [-hw - ov, y - 0.1, d - 0.35], R = [hw + ov, y - 0.1, d - 0.35], T = [0, y + h - 0.12, d - 0.35];
    const Lb = [L[0], L[1], -back], Rb = [R[0], R[1], -back], Tb = [0, T[1], -back];
    this.put(roof, tris([...L, ...T, ...Tb, ...L, ...Tb, ...Lb, ...T, ...R, ...Rb, ...T, ...Rb, ...Tb, ...Rb, ...Lb, ...Tb]), uc, 0, 0);
    const slope = Math.hypot(hw, h), ang = Math.atan2(h, hw);
    for (const s of [-1, 1]) {
      const g = BOX.clone().scale(slope + 0.5, 0.42, 0.75).rotateZ(-s * ang);
      this.put(coping, g, uc + (s * hw) / 2, y + h / 2 + 0.12, d - 0.05);
    }
  }
  /** Framed window with real depth. shape: 'arch' | 'pointed' | 'rect' | 'round'. */
  window(uc, y, w, h, { shape = 'rect', frame, glass, bars = 2, rows = 3, d = 0, t = 0.28 } = {}) {
    // Prevent windows from overflowing narrow or corridor-carved wall facets (fixes floating '[' bracket artifacts)
    if (w <= 0.4 || uc - w / 2 - t < 0.35 || uc + w / 2 + t > this.len - 0.35) return;
    const far = this.dist > 55, seg = far ? 4 : 7;
    if (far) { bars = Math.min(bars, 1); rows = Math.min(rows, 1); }
    const inner = outline(shape, w, h), outer = outline(shape, w + 2 * t, h + (shape === 'rect' ? 2 * t : t), -(shape === 'rect' || shape === 'round' ? t : 0));
    this.put(glass, new THREE.ShapeGeometry(inner, seg), uc, y, d + 0.08);
    outer.holes.push(inner);
    this.put(frame, new THREE.ExtrudeGeometry(outer, { depth: 0.22, bevelEnabled: false, curveSegments: seg }), uc, y, d + 0.02);
    if (shape === 'round') return;
    const top = shape === 'arch' ? h - w * 0.12 : shape === 'pointed' ? h - w * 0.25 : h;
    for (let i = 1; i <= bars; i++) {
      const x = -w / 2 + (w * i) / (bars + 1);
      const drop = shape === 'rect' ? 0 : (Math.abs(x) / (w / 2)) ** 2 * w * 0.42;
      this.box(frame, uc + x - 0.06, uc + x + 0.06, y, y + top - drop, d + 0.06, d + 0.18);
    }
    const flat = shape === 'rect' ? h : h - w / 2;
    for (let i = 1; i <= rows; i++) this.box(frame, uc - w / 2, uc + w / 2, y + (flat * i) / (rows + (shape === 'rect' ? 1 : 0)) - 0.06, y + (flat * i) / (rows + (shape === 'rect' ? 1 : 0)) + 0.06, d + 0.06, d + 0.17);
  }
  spire(material, uc, y, d, r, h) {
    this.put(material, CONE4.clone().scale(r, h, r), uc, y + h / 2, d);
  }
  column(material, uc, y0, y1, d, r) {
    this.put(material, CYL.clone().scale(r, y1 - y0 - 0.9, r), uc, (y0 + y1) / 2 - 0.05, d);
    this.box(material, uc - r * 1.35, uc + r * 1.35, y0, y0 + 0.4, d - r * 1.35, d + r * 1.35);
    this.box(material, uc - r * 1.55, uc + r * 1.55, y1 - 0.5, y1, d - r * 1.2, d + r * 1.35);
  }
  /** Text panel; the material's texture fills it. */
  sign(material, uc, y, w, h, d) {
    this.put(material, new THREE.PlaneGeometry(w, h), uc, y + h / 2, d, 'uvsign');
  }
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.9, 1, 1, 10, 1, true);
const CONE4 = new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4);
const CONE8 = new THREE.ConeGeometry(1, 1, 8, 1);
const OCT = new THREE.CylinderGeometry(1, 1, 1, 8, 1);

function tris(pos, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv || new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

function outline(shape, w, h, y0 = 0) {
  const s = new THREE.Shape(), r = w / 2;
  if (shape === 'round') { s.absarc(0, h / 2 + y0, r, 0, Math.PI * 2); return s; }
  s.moveTo(-r, y0);
  s.lineTo(r, y0);
  if (shape === 'arch') { s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI); }
  else if (shape === 'pointed') {
    s.lineTo(r, h - w * 0.8);
    s.quadraticCurveTo(r * 0.95, h - w * 0.25, 0, h);
    s.quadraticCurveTo(-r * 0.95, h - w * 0.25, -r, h - w * 0.8);
  } else { s.lineTo(r, h + y0); s.lineTo(-r, h + y0); }
  s.closePath();
  return s;
}

/** Drop collinear points so one straight wall is one face. */
function simplify(ring) {
  const r = ring.slice();
  for (let i = 0; i < r.length && r.length > 4; ) {
    const a = r[(i - 1 + r.length) % r.length], b = r[i], c = r[(i + 1) % r.length];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const cross = Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]));
    if (l1 < 0.1 || l2 < 0.1 || cross < 0.06 * l1 * l2) r.splice(i, 1);
    else i++;
  }
  return r;
}

function signMat(text, { bg = '#17181b', fg = '#f1b82d', lit = false, w = 768, h = 96 } = {}) {
  return mat(`kitSign:${text}:${bg}:${lit}`, () => {
    const map = canvasTex(w, h, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = fg;
      g.font = `800 ${h * 0.72}px "Saira Condensed", "Arial Narrow", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, w / 2, h * 0.54, w * 0.94);
    }, { repeat: false });
    return new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: lit ? 0.9 : 0.12, roughness: 0.6 });
  });
}

/* ------------------------------------------------------------------ which kit for which building */

const RED = /Pickard|Swallow|Switzler|Lafferre|Gannett|McAlester|Neff|Walter Williams|Hill Hall|Residence on Francis|Geological|Tate|Lee Hills|Reynolds|Psychology|Journalism/;
const WHITE = /Memorial Union|A\.P\. Green|Gwynn|Stanley|Lowry Hall|Mumford|Waters|Agriculture|Hulston|Anheuser|Natural Resources|Arts and Science/;

/** Data-driven overrides for named buildings: facade, height and roof used by addBuilding(). */
export function massingFor(name, cx, cy, trackZone) {
  if (/Student Recreation Center/.test(name)) {
    return { kit: 'rec', facade: 'ashlar', height: 10.5, noRidge: true, roof: { type: 'flat', eave: 10.5, h: 0, facade: 'ashlar', color: 'green' } };
  }
  if (/Brewer Field House/.test(name)) {
    return { kit: 'rec', facade: 'ashlar', height: 11.4, roof: { type: 'flat', eave: 11.4, h: 0, facade: 'ashlar', color: 'green' } };
  }
  if (/Rothwell Gym/.test(name) || (!name && cx > 350 && cx < 385 && cy > 100 && cy < 145)) {
    return { kit: 'rothwell', facade: 'ashlar', height: 9.6, roof: { type: 'flat', eave: 9.6, h: 0, facade: 'ashlar', color: 'lead' } };
  }
  if (/Johnston Hall|Wolpers Hall/.test(name)) return { kit: 'johnston', facade: 'brick_tan', height: 15.6, roof: { type: 'hip', eave: 14.0, h: 4.6, facade: 'brick_tan', color: 'green' } };
  if (/Agriculture Science/.test(name)) {
    return { kit: 'agriculture', facade: 'smooth_stone', height: 12.8, roof: { type: 'flat', eave: 12.8, h: 0, facade: 'smooth_stone', color: 'tar' } };
  }
  if (/Agriculture Laboratory/.test(name)) {
    return { kit: 'agriculture', facade: 'smooth_stone', height: 10.2, roof: { type: 'flat', eave: 10.2, h: 0, facade: 'smooth_stone', color: 'tar' } };
  }
  if (/Anheuser-Busch Natural Resources/.test(name)) {
    return { kit: 'agriculture', facade: 'smooth_stone', height: 13.8, roof: { type: 'flat', eave: 13.8, h: 0, facade: 'smooth_stone', color: 'tar' } };
  }
  if (/Journalism Tower/.test(name)) {
    return { kit: 'redCampus', facade: 'brick_arched', height: 18.6, roof: { type: 'hip', eave: 16.4, h: 3.6, facade: 'brick_arched', color: 'slate' } };
  }
  if (/Walter Williams Hall/.test(name)) {
    return { kit: 'redCampus', facade: 'brick_arched', height: 13.2, roof: { type: 'hip', eave: 11.4, h: 3.4, facade: 'brick_arched', color: 'slate' } };
  }
  if (/Black Culture Center/.test(name) || (!name && cx > 410 && cx < 452 && cy > 98 && cy < 148)) {
    return { kit: 'tigerPavilion', facade: 'ashlar', height: 5.8, roof: { type: 'hip', eave: 4.8, h: 2.5, facade: 'ashlar', color: 'tar' } };
  }
  if (/Hawthorn Hall|Defoe-Graham|Galena|Dogwood|Pershing Hall/.test(name) || (!name && cx > 190 && cx < 405 && cy > -80 && cy < 76)) {
    return { kit: 'hittWhite', facade: 'ashlar', height: 14.4, roof: { type: 'flat', eave: 14.4, h: 0, facade: 'ashlar', color: 'lead' } };
  }
  if (/Swallow Hall/.test(name)) {
    return { kit: 'swallow', facade: 'brick_arched', height: 13.6, roof: { type: 'hip', eave: 10.6, h: 4.2, facade: 'brick_arched', color: 'slate' } };
  }
  if (/Lafferre Hall/.test(name)) {
    // Rear engineering annex & south wing behind the custom historic Engineering East facade
    return { kit: 'auto', facade: 'red_brick', height: 11.2, roof: { type: 'flat', eave: 11.2, h: 0, facade: 'red_brick', color: 'tar' } };
  }
  if (/Residence on Francis Quad/.test(name)) {
    return { kit: 'redCampus', facade: 'brick_arched', height: 14.2, roof: { type: 'hip', eave: 12.2, h: 3.8, facade: 'brick_arched', color: 'slate' } };
  }
  if (/Jesse Hall/.test(name)) {
    return { kit: 'jesse', facade: 'brick_arched', height: 16.5 };
  }
  if (/Lowry Hall/.test(name)) {
    return { kit: 'lowryAuditorium', facade: 'smooth_stone', height: 12.6, roof: { type: 'flat', eave: 12.6, h: 0, facade: 'smooth_stone', color: 'tar' } };
  }
  if (/Student Success Center|Fine Arts Building - Music and Drama/.test(name)) {
    return { kit: 'lowryColonnade', facade: 'smooth_stone', height: 9.2, roof: { type: 'flat', eave: 9.2, h: 0, facade: 'smooth_stone', color: 'lead' } };
  }
  if (/MU Student Center/.test(name)) return { kit: 'studentCenter', roof: { type: 'flat', eave: 10.5, h: 0, facade: 'sandstone', color: 'tar' } };
  if (/Ellis Library/.test(name)) return { kit: 'ellis', roof: { type: 'flat', eave: 15.5, h: 0, facade: 'smooth_stone', color: 'lead' } };
  if (/Cornell Hall/.test(name)) return { kit: 'cornell' };
  if (/Hearnes Center/.test(name)) return { kit: 'arena', sign: 'HEARNES CENTER', height: 17, roof: { type: 'flat', eave: 17, h: 0, facade: 'concrete', color: 'lead' } };
  if (/Mizzou Arena/.test(name)) return { kit: 'arena', sign: 'MIZZOU ARENA', vault: 9, height: 18, roof: { type: 'flat', eave: 18, h: 0, facade: 'sandstone', color: 'lead' } };
  if (/Stephens Indoor/.test(name)) return { kit: 'vault', vault: 13, height: 9, roof: { type: 'flat', eave: 9, h: 0, facade: 'concrete', color: 'lead' } };
  if (/Tiger Performance/.test(name)) return { kit: 'arena', sign: 'MIZZOU FOOTBALL', height: 12, roof: { type: 'flat', eave: 12, h: 0, facade: 'concrete', color: 'tar' } };
  if (/Harry S Truman|Veterans|Hospital|Medical|Clinical|Patient|Health|Nursing|Eye Institute|Diabetes/i.test(name)) {
    return { kit: 'modern', facade: 'modern', roof: { type: 'flat', eave: 14, h: 0, facade: 'modern', color: 'lead' } };
  }
  if (/Parking|Garage/.test(name)) return { kit: 'garage', facade: 'garage' };
  if (trackZone === 'downtown') return { kit: 'storefront' };
  if (RED.test(name)) return { kit: 'redCampus', facade: hash01(cx, cy, 2) < 0.5 ? 'brick_arched' : 'red_brick' };
  if (/Memorial Union|A\.P\. Green/.test(name)) return { kit: 'gothic', facade: 'stone_gothic', roof: null };
  if (WHITE.test(name)) return { kit: 'gothic', facade: hash01(cx, cy, 2) < 0.6 ? 'stone_gothic' : 'limestone' };
  // unnamed neighbours follow the district: brick around Francis Quad, stone on the White Campus
  if (cy > 600 && cx < 260 && cx > -150) return { kit: 'auto', facade: hash01(cx, cy, 2) < 0.45 ? 'brick_arched' : hash01(cx, cy, 2) < 0.8 ? 'red_brick' : 'brick_dark' };
  return { kit: 'auto' };
}

/* ------------------------------------------------------------------ the kits */

const KITS = {
  rec(k, faces, o) {
    const green = k.solid(PALETTE.greenMetalRoof, { roughness: 0.5, metalness: 0.25 });
    const cap = k.solid(0xe2d8bf), dark = k.solid(0x23282d, { roughness: 0.5 }), glass = k.glass(0x2a3a46);
    // Skip Student Recreation Center inner notch walls that are enclosed by Brewer Field House [253..342, 158..214]
    const visibleFaces = o.noRidge
      ? faces.filter((f) => {
          const [mx, mz] = f.point(f.len / 2, 1.5);
          const my = -mz;
          return !(mx > 253 && mx < 342 && my > 158 && my < 215);
        })
      : faces;
    const hero = nearest(visibleFaces.filter((f) => f.len > 20));
    for (const f of visibleFaces) {
      const n = Math.max(1, Math.round(f.len / 23)), step = f.len / n;
      const heroAt = f === hero ? Math.floor(n / 2) : -1;
      for (let i = 0; i < n; i++) {
        const uc = step * (i + 0.5), big = i === heroAt;
        const w = Math.min(big ? 17 : 10.5, f.len * 0.8), d = big ? 2.6 : 1.5, H = big ? o.eave + 2.2 : o.eave;
        if (w < 6 || !f.clear(uc - w / 2, uc + w / 2, d + 0.4)) continue;
        f.wall('ashlar', uc - w / 2, uc + w / 2, 0, H, d);
        f.gable('ashlar', green, cap, uc, w, H, w * 0.5, d, 18);
        f.box(cap, uc - w / 2 - 0.12, uc + w / 2 + 0.12, 0, 1.3, d - 0.2, d + 0.16);
        // the stepped corner caps of the real gables
        for (const s of [-1, 1]) { f.box(cap, uc + s * (w / 2 - 0.55) - 0.6, uc + s * (w / 2 - 0.55) + 0.6, H - 0.4, H + 1.3, d - 1.1, d + 0.15); f.spire(cap, uc + s * (w / 2 - 0.55), H + 1.3, d - 0.5, 0.85, 1.5); }
        if (big) {
          f.window(uc, 0.4, 8, 8.4, { shape: 'arch', frame: dark, glass, bars: 5, rows: 4, d, t: 0.45 });
          f.window(uc, H + 1.6, 3, 3, { shape: 'round', frame: dark, glass, d });
          f.sign(signMat('MIZZOUREC', { lit: k.lit }), uc, 9.2, 9.5, 1.2, d + 0.1);
          for (const s of [-1, 1]) f.box(dark, uc + s * 5.6 - 0.25, uc + s * 5.6 + 0.25, 4.6, 6.2, d, d + 0.5);
        } else {
          f.window(uc, 1.5, 4.4, H - 2.2, { frame: dark, glass, bars: 3, rows: 5, d, t: 0.2 });
          f.window(uc, H + 1.1, 1.7, 1.7, { shape: 'round', frame: cap, glass, d });
        }
      }
      // two rows of dark windows on the wings between the gables
      for (let i = 0; i <= n; i++) for (const du of [-4.2, -1.4, 1.4, 4.2]) {
        const u = step * i + du;
        if (u < 1.4 || u > f.len - 1.4 || Math.abs(((u / step) % 1) - 0.5) * step < 7) continue;
        f.window(u, 6.4, 1.7, 2.3, { frame: dark, glass, bars: 1, rows: 1, t: 0.12 });
        f.window(u, 1.7, 1.7, 2.6, { frame: dark, glass, bars: 1, rows: 1, t: 0.12 });
      }
    }
    // Only add hipped green ridge over solid rectangular footprints (Brewer Field House), never floating over a U-notch!
    if (!o.noRidge) k.ridge(o.box, o.eave + 0.35, 7.6, 0.72, green);
  },

  studentCenter(k, faces, o) {
    const cap = k.solid(0xcdbb95), zinc = k.solid(0x474c52, { roughness: 0.45, metalness: 0.35 }), glass = k.glass(0x22303b);
    const hero = nearest(faces.filter((f) => f.len > 24));
    for (const f of faces) {
      let u = 0.4, i = 0;
      while (u < f.len - 5) {
        const kind = i++ % 3;
        const w = Math.min(kind === 0 ? 13 : kind === 1 ? 5.2 : 10.2, f.len - 0.4 - u);
        const u1 = u + w, uc = u + w / 2;
        const d = kind === 0 ? 2.4 : 1.4;
        if (f.clear(u, u1, d + 0.4)) {
          if (kind === 0 && w > 8) {
            // stone cube, taller than the building behind it
            const H = o.eave + 2.2 + 1.8 * hash01(i, f.len);
            f.wall('sandstone', u, u1, 0, H, d, cap);
            f.box(cap, u - 0.06, u1 + 0.06, 5.2, 5.6, d - 0.1, d + 0.1);
            for (const s of [-1, 1]) f.window(uc + s * w * 0.25, 0.3, 1.9, 4.3, { frame: zinc, glass, bars: 1, rows: 2, d, t: 0.1 });
            for (const s of [-1, 1]) f.window(uc + s * w * 0.23, 7.0, 3, 3, { frame: zinc, glass, bars: 1, rows: 1, d, t: 0.14 });
          } else if (kind === 1) {
            // zinc box hanging off the first floor
            f.box(zinc, u, u1, 4.4, o.eave + 3.6, -0.5, d);
            f.window(uc, 5.3, w - 1.6, o.eave - 3, { frame: zinc, glass, bars: 1, rows: 2, d: d - 0.02, t: 0.15 });
          } else {
            // pier arcade with shop glass behind (Mizzou Store side)
            for (let p = u + 0.8; p <= u1 - 0.6; p += (w - 1.6) / 2) f.wall('sandstone', p - 0.8, p + 0.8, 0, 5.4, d);
            f.box(cap, u, u1, 5.4, 6.0, 0, d + 0.12);
            f.box(glass, u, u1, 0.4, 5.2, 0, 0.1);
            f.window(uc, 7.0, 4.6, 2.4, { frame: zinc, glass, bars: 3, rows: 0, t: 0.14 });
          }
          if (f === hero && i === 3) f.sign(signMat('MU STUDENT CENTER', { lit: k.lit }), uc, 5.95, w * 0.9, 1.0, d + 0.18);
        }
        u = u1 + 0.6;
      }
    }
  },

  ellis(k, faces, o) {
    const stone = k.solid(0xeadfc6), shade = k.solid(0xcbbd9d), glass = k.glass(0x35444c), dark = k.solid(0x2a2622), door = k.solid(0x6b2f22);
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 5) continue;
      // Distinguish West facade (facing Speakers Circle: rectangular reading-room windows),
      // North main Lowry Mall entrance facade, and East/South facades (classic arches, NO protruding doors).
      const isWest = f.nx < -0.55;
      const isNorth = f.nz < -0.55 && f.len > 24;
      const n = Math.max(1, Math.floor(f.len / 6.4)), step = f.len / n;

      if (isWest) {
        // Rectangular limestone reading-room facade (Speakers Circle side)
        f.box(shade, 0, f.len, 3.8, 4.15, 0, 0.26);
        f.box(shade, 0, f.len, 6.9, 7.3, 0, 0.34);
        f.box(stone, -0.3, f.len + 0.3, H - 1.9, H - 1.1, 0, 0.52);
        f.box(stone, -0.55, f.len + 0.55, H - 1.1, H - 0.5, 0, 0.92);
        const doorBay = Math.floor(n * 0.55);
        for (let i = 0; i < n; i++) {
          const uc = step * (i + 0.5);
          const ww = Math.min(3.5, step * 0.58);
          // Upper double-height rectangular multi-pane reading room window
          f.window(uc, 7.65, ww, 5.4, { shape: 'rect', frame: stone, glass, bars: 2, rows: 3, t: 0.28 });
          // Middle-tier rectangular window
          f.window(uc, 4.45, Math.min(2.2, ww * 0.68), 2.1, { shape: 'rect', frame: stone, glass, bars: 1, rows: 1, t: 0.2 });
          if (i === doorBay) {
            // Modest flat-lintel stone side doorway (flush, no temple pediment)
            f.box(stone, uc - 1.5, uc + 1.5, 0, 3.5, 0, 0.38);
            f.box(stone, uc - 1.85, uc + 1.85, 3.35, 3.72, 0, 0.55);
            f.box(glass, uc - 1.0, uc + 1.0, 0.2, 3.1, 0.36, 0.44);
            f.box(stone, uc - 0.08, uc + 0.08, 0.2, 3.1, 0.38, 0.48);
          } else {
            f.window(uc, 1.35, Math.min(2.2, ww * 0.68), 2.1, { shape: 'rect', frame: stone, glass, bars: 1, rows: 1, t: 0.2 });
          }
        }
        // Flat limestone pilasters between bays
        for (let i = 0; i <= n; i++) {
          const u = Math.min(f.len - 0.45, Math.max(0.45, step * i));
          f.box(stone, u - 0.42, u + 0.42, 7.3, H - 1.9, 0, 0.28);
        }
        continue;
      }

      const mid = isNorth ? Math.floor(n / 2) : -1;
      f.box(shade, 0, f.len, 5.2, 5.7, 0, 0.32);
      f.box(stone, -0.3, f.len + 0.3, H - 2.0, H - 1.1, 0, 0.55);
      f.box(stone, -0.6, f.len + 0.6, H - 1.1, H - 0.5, 0, 1.0);
      for (let i = 0; i < n; i++) {
        const uc = step * (i + 0.5);
        f.window(uc, 6.1, Math.min(3.7, step * 0.6), 7.0, { shape: 'arch', frame: stone, glass, bars: 3, rows: 3, t: 0.34 });
        if (i === mid && f.clear(uc - 5, uc + 5, 5)) {
          // North main Lowry Mall entrance only
          f.box(stone, uc - 2.3, uc + 2.3, 0, 5.0, 0, 0.7);
          f.box(door, uc - 1.25, uc + 1.25, 0.9, 4.1, 0.6, 0.78);
          f.gable('smooth_stone', stone, stone, uc, 5.6, 5.0, 1.5, 1.0, 0.1);
          for (let s = 0; s < 4; s++) f.box(shade, uc - 5.2 + s * 0.3, uc + 5.2 - s * 0.3, 0, 0.24 * (s + 1), 0, 4.4 - s * 0.85);
          for (const s of [-1, 1]) { f.box(shade, uc + s * 5.8 - 0.55, uc + s * 5.8 + 0.55, 0, 1.5, 0, 4.6); f.box(dark, uc + s * 5.8 - 0.09, uc + s * 5.8 + 0.09, 1.5, 4.2, 4, 4.18); f.put(k.globe, new THREE.SphereGeometry(0.42, 8, 6), uc + s * 5.8, 4.5, 4.1); }
        } else f.window(uc, 1.7, 1.9, 2.4, { frame: stone, glass, bars: 1, rows: 1, t: 0.2 });
      }
      // Engaged Ionic columns between the arches
      for (let i = 0; i <= n; i++) f.column(stone, Math.min(f.len - 0.5, Math.max(0.5, step * i)), 5.7, H - 2.0, 0.22, 0.46);
      if (isNorth) f.sign(signMat('ELMER ELLIS LIBRARY', { bg: '#e6dac0', fg: '#6d6148' }), f.len / 2, H - 1.98, Math.min(18, f.len * 0.5), 0.84, 0.6);
    }
  },

  rothwell(k, faces, o) {
    // 1098 Rollins St (Rothwell Gymnasium): rough-cut limestone castle battlements,
    // taller central square crenellated tower with 5-bay tall Tudor window grid & arched portal,
    // flanked by 2-story crenellated limestone wings with dark-framed paired/tripled windows.
    const cap = k.solid(0xe2d8c0), shade = k.solid(0xc2b699), dark = k.solid(0x232629, { roughness: 0.55 }), glass = k.glass(0x25303a), door = k.solid(0x3a241b);
    const H = o.eave;
    const crenel = (f, u0, u1, yBase, dOut) => {
      f.box(cap, u0 - 0.12, u1 + 0.12, yBase - 0.25, yBase + 0.15, -0.35, dOut + 0.14);
      for (let u = u0 + 0.3; u + 1.1 <= u1 - 0.2; u += 2.15) {
        f.box(cap, u, u + 1.18, yBase + 0.15, yBase + 1.05, -0.32, dOut + 0.08);
      }
    };
    const northHero = nearest(faces.filter((f) => f.nz < -0.45 && f.len >= 10));
    const eastHero = nearest(faces.filter((f) => f.nx > 0.45 && f.len >= 14));
    for (const f of faces) {
      if (f.len < 5) continue;
      f.box(shade, 0, f.len, 4.55, 4.85, 0, 0.22);
      const hasTower = (f === northHero || f === eastHero) && f.clear(f.len / 2 - 5, f.len / 2 + 5, 2.4);
      if (hasTower) {
        const uc = f.len / 2, tw = Math.min(12.8, f.len * 0.82), td = 1.6, tH = H + 4.6;
        f.wall('ashlar', uc - tw / 2, uc + tw / 2, 0, tH, td);
        crenel(f, uc - tw / 2, uc + tw / 2, tH, td);
        crenel(f, 0, uc - tw / 2 - 0.2, H + 0.7, 0.12);
        crenel(f, uc + tw / 2 + 0.2, f.len, H + 0.7, 0.12);

        // 5-bay tall Tudor mullioned window group in upper tower
        const gridW = Math.min(7.8, tw - 3.2);
        f.box(cap, uc - gridW / 2 - 0.3, uc + gridW / 2 + 0.3, 5.4, 10.9, td - 0.05, td + 0.22);
        for (let b = 0; b < 5; b++) {
          const bu = uc - gridW / 2 + (gridW * (b + 0.5)) / 5;
          f.window(bu, 5.65, gridW / 5 - 0.24, 4.95, { shape: 'arch', frame: dark, glass, bars: 0, rows: 2, d: td + 0.12, t: 0.12 });
        }
        // Carved limestone plaque panel + recessed stone archway entrance & steps
        f.box(cap, uc - 2.3, uc + 2.3, 4.45, 5.05, td, td + 0.18);
        f.window(uc, 0.35, 3.4, 3.85, { shape: 'arch', frame: cap, glass: door, bars: 1, rows: 1, d: td, t: 0.42 });
        if (f.clear(uc - 3.6, uc + 3.6, td + 2.4)) {
          for (let s = 0; s < 3; s++) f.box(shade, uc - 3.2 + s * 0.25, uc + 3.2 - s * 0.25, 0, 0.24 * (s + 1), td, td + 1.9 - s * 0.45);
        }
        // Small paired windows flanking the archway
        for (const s of [-1, 1]) {
          if (tw >= 11) f.window(uc + s * (tw * 0.34), 1.65, 1.55, 2.05, { frame: dark, glass, bars: 1, rows: 1, d: td, t: 0.14 });
        }
        // Flanking 2-story crenellated wing bays
        for (const [w0, w1] of [[0.8, uc - tw / 2 - 0.8], [uc + tw / 2 + 0.8, f.len - 0.8]]) {
          const span = w1 - w0;
          if (span < 4.5) continue;
          const nb = Math.max(1, Math.round(span / 6.2));
          for (let i = 0; i < nb; i++) {
            const wu = w0 + (span * (i + 0.5)) / nb;
            f.window(wu, 5.5, 2.9, 2.6, { frame: dark, glass, bars: 2, rows: 1, t: 0.16 });
            f.window(wu, 1.55, 2.9, 2.5, { frame: dark, glass, bars: 2, rows: 1, t: 0.16 });
          }
        }
      } else {
        crenel(f, 0, f.len, H + 0.7, 0.12);
        const nb = Math.max(1, Math.floor(f.len / 6.2));
        for (let i = 0; i < nb; i++) {
          const wu = (f.len * (i + 0.5)) / nb;
          f.window(wu, 5.5, 2.7, 2.5, { frame: dark, glass, bars: 2, rows: 1, t: 0.16 });
          f.window(wu, 1.55, 2.7, 2.4, { frame: dark, glass, bars: 2, rows: 1, t: 0.16 });
        }
      }
    }
  },

  johnston(k, faces, o) {
    // Johnston / Wolpers Hall: 4-story warm buff/tan-orange brick collegiate residence hall,
    // steep greenish-slate hipped/gabled roofs, tall tan-brick chimneys, small dormers,
    // projecting gable end wings, and 2nd-story white limestone oriel bay window over stone arched entry.
    const stone = k.solid(0xe8dec6), slate = k.solid(PALETTE.greenMetalRoof, { roughness: 0.68 }), glass = k.glass(0x283640), chim = k.solid(0xc28e5c, { roughness: 0.88 });
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 6) continue;
      f.box(stone, 0, f.len, 3.65, 3.92, 0, 0.16);
      f.box(stone, 0, f.len, H - 0.55, H - 0.15, 0, 0.24);
      // End projecting gable wings on long faces
      const endWings = f.len >= 28 ? [5.4, f.len - 5.4] : f.len >= 14 ? [f.len / 2] : [];
      for (const uc of endWings) {
        const w = Math.min(9.6, f.len * 0.34), d = 1.6;
        if (!f.clear(uc - w / 2, uc + w / 2, d + 0.5)) continue;
        f.wall('brick_tan', uc - w / 2, uc + w / 2, 0, H + 0.4, d);
        f.box(stone, uc - w / 2 - 0.12, uc + w / 2 + 0.12, 0, 1.1, 0, d + 0.16);
        f.gable('brick_tan', slate, stone, uc, w + 0.3, H + 0.4, w * 0.48, d + 0.06, o.box ? Math.min(11, o.box.hv) : 6);
        for (const y of [1.7, 5.4, 9.1]) {
          f.window(uc, y, 2.7, 2.2, { frame: stone, glass, bars: 2, rows: 1, d, t: 0.16 });
        }
        f.window(uc, H + 0.9, 1.4, 1.7, { frame: stone, glass, bars: 1, rows: 1, d: d + 0.06, t: 0.14 });
      }
      // Central 2nd-story limestone oriel bay window above modest arched stone entry (no temple portico)
      if (f.len >= 24 && f.clear(f.len / 2 - 3.5, f.len / 2 + 3.5, 2.2)) {
        const uc = f.len / 2;
        f.box(stone, uc - 2.1, uc + 2.1, 0, 4.3, 0, 0.55);
        f.window(uc, 0.25, 2.2, 3.4, { shape: 'arch', frame: stone, glass, bars: 1, rows: 1, d: 0.45, t: 0.28 });
        // 2nd-story projecting limestone bay/oriel window
        f.box(stone, uc - 2.2, uc + 2.2, 4.5, 8.3, 0, 1.25);
        f.window(uc, 5.05, 3.1, 2.45, { frame: stone, glass, bars: 2, rows: 1, d: 1.22, t: 0.18 });
      }
      // Small greenish-slate dormers + tan-brick chimneys along roof slope
      if (o.box && f.len > 18) {
        const back = o.box.hv, slope = Math.max(0.3, o.roofH / Math.max(1, back));
        for (let u = 11; u < f.len - 10; u += 7.4) {
          const dd = -back * 0.26, y = H + slope * back * 0.26 - 0.35;
          f.box(stone, u - 0.85, u + 0.85, y, y + 1.85, dd - 2.6, dd);
          f.box(glass, u - 0.55, u + 0.55, y + 0.38, y + 1.52, dd, dd + 0.05);
          f.gable('white_panel', slate, stone, u, 2.0, y + 1.85, 0.9, dd + 0.1, -dd + 2.4);
        }
        for (const cu of [f.len * 0.28, f.len * 0.72]) {
          f.box(chim, cu - 0.75, cu + 0.75, H, H + 5.2, -3.2, -1.9);
          f.box(stone, cu - 0.88, cu + 0.88, H + 5.2, H + 5.5, -3.32, -1.78);
        }
      }
    }
  },

  agriculture(k, faces, o) {
    // Brutalist smooth buff-tan precast limestone block (Agriculture Building):
    // nearly windowless monumental stone panels, recessed vertical concrete waffle-grid entrance bay
    // with cantilevered canopy, sparse isolated dark square windows, round bronze seal, rooftop penthouse & twin white stacks.
    const panel = k.solid(0xd6c7a7), joint = k.solid(0xb5a585), dark = k.solid(0x1f252b), glass = k.glass(0x202c36);
    const bronze = k.solid(0x3a3228, { roughness: 0.45, metalness: 0.45 }), white = k.solid(PALETTE.waterTowerWhite, { roughness: 0.65 });
    const H = o.eave;
    const hero = nearest(faces.filter((f) => f.len > 18)) || faces[0];
    for (const f of faces) {
      if (f.len < 6) continue;
      // Precast horizontal panel reveal bands & crisp flat parapet cap
      for (const y of [4.1, 8.3]) f.box(joint, 0, f.len, y, y + 0.14, 0, 0.08);
      f.box(panel, -0.18, f.len + 0.18, H - 0.35, H + 0.85, -0.3, 0.24);
      for (let u = 5.5; u < f.len - 2; u += 6.2) f.box(joint, u - 0.07, u + 0.07, 1.1, H - 0.35, 0, 0.07);

      // Recessed vertical concrete waffle-grid entrance bay on long faces
      if (f.len >= 24) {
        const bays = f.len > 62 ? [f.len * 0.34, f.len * 0.74] : [f.len * 0.42];
        for (const uc of bays) {
          const w = 6.8, d = 1.15;
          if (!f.clear(uc - w / 2 - 0.5, uc + w / 2 + 0.5, d + 1.8)) continue;
          // Flanking vertical concrete fins framing the waffle bay
          for (const s of [-1, 1]) f.box(panel, uc + s * (w / 2) - 0.48, uc + s * (w / 2) + 0.48, 0, H + 1.1, 0, d);
          // Ground-level dark storefront entrance + cantilevered flat concrete canopy
          f.box(glass, uc - w / 2 + 0.5, uc + w / 2 - 0.5, 0.2, 3.5, 0, 0.35);
          f.box(panel, uc - w / 2 - 0.2, uc + w / 2 + 0.2, 3.5, 3.95, 0, d + 1.1);
          // 4x4 deep concrete waffle coffer grid above the canopy
          f.box(glass, uc - w / 2 + 0.5, uc + w / 2 - 0.5, 4.0, H + 0.4, 0.18, 0.28);
          for (let c = 0; c <= 4; c++) {
            const cu = uc - w / 2 + 0.5 + ((w - 1.0) * c) / 4;
            f.box(panel, cu - 0.2, cu + 0.2, 3.95, H + 0.65, 0.15, d * 0.88);
          }
          for (let r = 0; r <= 4; r++) {
            const ry = 4.0 + ((H + 0.4 - 4.0) * r) / 4;
            f.box(panel, uc - w / 2 + 0.4, uc + w / 2 - 0.4, ry - 0.18, ry + 0.18, 0.15, d * 0.88);
          }
        }
      }

      // Sparse isolated small dark square windows + round dark-bronze seal medallion (as on real Agriculture Building)
      const sealU = f.len > 28 ? f.len * 0.78 : f.len * 0.5;
      if (f === hero || f.len > 22) {
        const cyl = new THREE.CylinderGeometry(1.05, 1.05, 0.22, 16).rotateX(Math.PI / 2);
        f.put(bronze, cyl, sealU, H * 0.62, 0.14);
        const inner = new THREE.CylinderGeometry(0.72, 0.72, 0.26, 14).rotateX(Math.PI / 2);
        f.put(panel, inner, sealU, H * 0.62, 0.15);
        const core = new THREE.CylinderGeometry(0.48, 0.48, 0.3, 12).rotateX(Math.PI / 2);
        f.put(bronze, core, sealU, H * 0.62, 0.16);
      }
      if (f.len > 18) {
        const winU = f.len > 28 ? f.len * 0.18 : f.len * 0.25;
        f.window(winU, H * 0.58, 1.85, 1.85, { frame: dark, glass, bars: 0, rows: 0, t: 0.16 });
      }
    }
    // Boxy precast mechanical penthouse + twin white exhaust stacks on the flat roof
    if (hero && hero.len > 16) {
      const pu = hero.len * 0.48;
      hero.box(panel, pu - 6.5, pu + 6.5, H + 0.6, H + 4.0, -13.5, -5.5);
      for (const s of [-1.4, 1.4]) {
        const stack = new THREE.CylinderGeometry(0.58, 0.62, 3.6, 10);
        hero.put(white, stack, pu + 9.0 + s, H + 2.4, -7.2);
        const hood = new THREE.ConeGeometry(0.82, 0.65, 10);
        hero.put(white, hood, pu + 9.0 + s, H + 4.45, -7.2);
      }
    }
  },

  tigerPavilion(k, faces, o) {
    // Low modern brick/stone dark-roofed pavilion behind the Mizzou Tiger Bus (Rec Turn 1)
    const cedar = k.solid(0xa86134, { roughness: 0.78 }), dark = k.solid(0x23262b, { roughness: 0.6 }), glass = k.glass(0x24323d), stone = k.solid(0xd8ccb2);
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 5) continue;
      // Deep dark roof overhang + warm wood soffit fascia band
      f.box(cedar, -0.5, f.len + 0.5, H - 0.85, H - 0.1, 0, 1.15);
      f.box(dark, -0.65, f.len + 0.65, H - 0.1, H + 0.32, 0, 1.32);
      const nb = Math.max(1, Math.floor(f.len / 5.4)), step = f.len / nb;
      for (let i = 0; i < nb; i++) {
        const uc = step * (i + 0.5);
        f.window(uc, 0.9, Math.min(3.2, step * 0.64), 2.5, { frame: dark, glass, bars: 2, rows: 1, t: 0.16 });
      }
      for (let i = 0; i <= nb; i++) {
        const u = Math.min(f.len - 0.5, Math.max(0.5, step * i));
        f.box(stone, u - 0.45, u + 0.45, 0, H - 0.85, 0, 0.42);
      }
    }
  },

  hittWhite(k, faces, o) {
    // 849 Hitt St cluster (Rec Turn 2): clean 4-story pale-white ashlar limestone flat-roofed residence halls
    const pale = k.solid(0xeee8da), trim = k.solid(0xf6f2e8), dark = k.solid(0x262b30, { roughness: 0.55 }), glass = k.glass(0x2a3945);
    const H = o.eave;
    const hero = nearest(faces.filter((f) => f.len > 14));
    for (const f of faces) {
      if (f.len < 5) continue;
      // Crisp white stone cornice & flat parapet cap + subtle ground-floor belt course
      f.box(trim, -0.25, f.len + 0.25, H - 0.4, H + 0.95, -0.32, 0.34);
      f.box(pale, 0, f.len, 3.55, 3.82, 0, 0.18);
      const nb = Math.max(1, Math.floor(f.len / 5.0)), step = f.len / nb;
      const doorIdx = f === hero ? Math.floor(nb / 2) : -1;
      for (let i = 0; i < nb; i++) {
        const uc = step * (i + 0.5);
        for (const y of [4.35, 7.65, 10.95]) {
          f.window(uc, y, 2.25, 2.15, { frame: dark, glass, bars: 1, rows: 1, t: 0.15 });
        }
        if (i === doorIdx && f.clear(uc - 2.6, uc + 2.6, 1.8)) {
          f.box(trim, uc - 2.1, uc + 2.1, 0, 3.65, 0, 0.85);
          f.box(glass, uc - 1.3, uc + 1.3, 0.2, 3.0, 0.82, 0.9);
          f.box(trim, uc - 2.4, uc + 2.4, 3.5, 3.9, 0, 1.25);
        } else {
          f.window(uc, 1.15, 2.25, 2.05, { frame: dark, glass, bars: 1, rows: 1, t: 0.15 });
        }
      }
      // Subtle vertical pale limestone pilasters framing window columns
      for (let i = 0; i <= nb; i++) {
        const u = Math.min(f.len - 0.4, Math.max(0.4, step * i));
        f.box(pale, u - 0.34, u + 0.34, 0, H - 0.4, 0, 0.22);
      }
    }
  },

  swallow(k, faces, o) {
    // Swallow Hall (East of The Columns): 2.5-story Victorian red-brick body with white horizontal stone
    // belt courses, hipped dark-slate roof with white gable dormers, and central 4.5-story square red-brick
    // Bell/Entrance Tower facing West toward Francis Quad & The Columns with steep pyramidal slate spire.
    const white = k.solid(PALETTE.whiteTrim), stone = k.solid(0xe5dbc2), slate = k.solid(PALETTE.slateRoof, { roughness: 0.72 }), glass = k.glass(0x25323c), door = k.solid(0x2b211d);
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 5) continue;
      // Crisp white horizontal limestone belt courses across all faces
      for (const y of [1.15, 4.45, 7.95, H - 0.38]) f.box(white, 0, f.len, y, y + 0.28, 0, 0.2);

      const isWest = f.nx < -0.5 && f.len >= 14;
      const uc = f.len / 2;
      if (isWest) {
        // Prominent 4.5-story central square red-brick Bell Tower + steep pyramidal dark-slate spire
        // Flush projection (td = 0.45 m) so it remains 100% outside the adjacent East Quad brick road!
        const tw = 8.2, td = 0.45, tH = 20.2, spireH = 9.0;
        f.wall('brick_arched', uc - tw / 2, uc + tw / 2, 0, tH, td);
        for (const y of [1.2, 4.5, 8.0, 11.4, 15.0, tH - 0.45]) {
          f.box(white, uc - tw / 2 - 0.16, uc + tw / 2 + 0.16, y, y + 0.32, -tw + td, td + 0.16);
        }
        // White-stone arched ground-floor entrance portal
        f.box(stone, uc - 2.4, uc + 2.4, 0, 4.3, td - 0.1, td + 0.22);
        f.window(uc, 0.35, 2.7, 3.55, { shape: 'arch', frame: white, glass: door, bars: 1, rows: 1, d: td + 0.2, t: 0.36 });
        // Paired arched windows on floors 2, 3, and belfry floor 4
        for (const [wy, wh] of [[5.0, 2.6], [8.5, 2.5], [15.6, 3.4]]) {
          for (const s of [-1.5, 1.5]) {
            f.window(uc + s, wy, 1.55, wh, { shape: 'arch', frame: white, glass, bars: 0, rows: 1, d: td, t: 0.2 });
          }
        }
        for (const s of [-1.5, 1.5]) f.window(uc + s, 12.0, 1.45, 2.3, { frame: white, glass, bars: 0, rows: 1, d: td, t: 0.18 });

        // Full 3D 4-story brick tower shaft rising through the hipped roof + steep pyramidal slate spire
        f.box(k.wallTone, uc - tw / 2, uc + tw / 2, H - 0.5, tH, -tw + td, td);
        f.box(white, uc - tw / 2 - 0.32, uc + tw / 2 + 0.32, tH - 0.15, tH + 0.45, -tw + td - 0.32, td + 0.32);
        const towerCenterD = td - tw * 0.5;
        f.spire(slate, uc, tH + 0.45, towerCenterD, tw * 0.84, spireH);
        // Small white gable lucarne on the front slope of the spire
        f.box(white, uc - 0.9, uc + 0.9, tH + 1.8, tH + 3.6, td - 2.1, td - 0.8);
        f.gable('white_panel', slate, white, uc, 2.1, tH + 3.6, 1.1, td - 0.75, 1.6);
      }

      // White gabled dormers along the hipped dark-slate roof
      if (o.box && f.len > 14) {
        const back = o.box.hv, slope = Math.max(0.32, o.roofH / Math.max(1, back));
        for (let u = 4.6; u < f.len - 4.0; u += 6.2) {
          if (isWest && Math.abs(u - uc) < 5.6) continue;
          const dd = -back * 0.26, y = H + slope * back * 0.26 - 0.35;
          f.box(white, u - 0.95, u + 0.95, y, y + 2.05, dd - 2.8, dd);
          f.box(glass, u - 0.6, u + 0.6, y + 0.4, y + 1.7, dd, dd + 0.05);
          f.gable('white_panel', slate, white, u, 2.25, y + 2.05, 1.05, dd + 0.12, -dd + 2.6);
        }
      }
    }
  },

  twinSpireHall(k, faces, o) {
    // Victorian Romanesque Twin-Spired Red-Brick Hall (Quad Turn 1 right building):
    // Two symmetrical octagonal red-brick corner towers with steep dark-slate conical spires,
    // flanking a tall central 3-window red-brick gable and twin Romanesque stone entrance arches!
    const white = k.solid(PALETTE.whiteTrim), stone = k.solid(0xdcceB4), slate = k.solid(PALETTE.slateRoof, { roughness: 0.72 });
    const brick = k.solid(0x984d3b, { roughness: 0.88 }), glass = k.glass(0x232e38), darkArch = k.solid(0x1e1917);
    const H = o.eave;
    const hero = faces.find((f) => f.nx < -0.45 && f.len >= 18) || nearest(faces.filter((f) => f.len >= 18)) || faces[0];
    for (const f of faces) {
      if (f.len < 5) continue;
      for (const y of [1.15, 4.65, 8.35, H - 0.35]) f.box(white, 0, f.len, y, y + 0.26, 0, 0.18);
      if (f !== hero) continue;

      const uc = f.len / 2;
      // 1. Two symmetrical octagonal red-brick corner towers with steep dark-slate conical spires
      const r = 2.75, tH = H + 2.6, spireH = 6.8;
      for (const tu of [3.4, f.len - 3.4]) {
        if (!f.clear(tu - r, tu + r, 2.4)) continue;
        f.put(brick, OCT.clone().scale(r, tH, r), tu, tH / 2, 0.95);
        for (const ry of [1.2, 4.7, 8.4, 12.0, tH - 0.35]) {
          f.put(white, OCT.clone().scale(r + 0.15, 0.28, r + 0.15), tu, ry, 0.95);
        }
        // Narrow arched tower windows facing outward
        for (const wy of [5.2, 8.9]) {
          f.window(tu, wy, 1.15, 2.25, { shape: 'arch', frame: white, glass, bars: 0, rows: 1, d: 0.95 + r * 0.92, t: 0.15 });
        }
        // Steep 8-sided conical dark-slate spire
        f.put(slate, CONE8.clone().scale(r + 0.38, spireH, r + 0.38), tu, tH + spireH / 2, 0.95);
        f.put(white, CONE8.clone().scale(0.24, 1.0, 0.24), tu, tH + spireH + 0.4, 0.95);
      }

      // 2. Central tall projecting red-brick gable with triple arched windows
      const gw = Math.min(11.4, f.len * 0.36), gd = 1.65;
      if (f.clear(uc - gw / 2, uc + gw / 2, gd + 0.5)) {
        f.wall('brick_arched', uc - gw / 2, uc + gw / 2, 0, H + 1.0, gd);
        for (const y of [4.65, 8.35, H + 0.7]) f.box(white, uc - gw / 2 - 0.15, uc + gw / 2 + 0.15, y, y + 0.28, 0, gd + 0.16);
        f.gable('brick_arched', slate, white, uc, gw + 0.4, H + 1.0, gw * 0.46, gd + 0.08, o.box ? Math.min(10, o.box.hv) : 6);
        // Triple tall rectangular/arched windows in central bay + triple arches in gable peak
        for (const s of [-2.6, 0, 2.6]) {
          f.window(uc + s, 4.95, 1.85, 6.2, { frame: white, glass, bars: 1, rows: 2, d: gd, t: 0.18 });
        }
        for (const s of [-1.7, 0, 1.7]) {
          f.window(uc + s, H + 1.35, 1.15, 2.1, { shape: 'arch', frame: white, glass, bars: 0, rows: 1, d: gd + 0.08, t: 0.15 });
        }
      }

      // 3. Twin Richardsonian Romanesque round-arched stone entrance portals flanking the center gable
      for (const s of [-1, 1]) {
        const au = uc + s * Math.min(8.6, f.len * 0.25);
        if (au - 2.6 < 5.0 || au + 2.6 > f.len - 5.0 || !f.clear(au - 2.6, au + 2.6, 1.5)) continue;
        f.box(stone, au - 2.4, au + 2.4, 0, 4.55, 0, 0.75);
        f.window(au, 0.15, 3.3, 3.85, { shape: 'arch', frame: white, glass: darkArch, bars: 0, rows: 0, d: 0.72, t: 0.48 });
        for (const ws of [-1.05, 0, 1.05]) {
          f.window(au + ws, 5.4, 0.9, 2.3, { shape: 'arch', frame: white, glass, bars: 0, rows: 1, t: 0.14 });
        }
      }
    }
  },

  jesse(k, faces, o) {
    // Jesse Hall 5-part symmetrical Beaux-Arts / Second-Empire massing:
    // Raised 4-story central red-brick pavilion behind the portico, 3.5-story wings with white belt courses
    // & dormers, and projecting East & West end pavilions with white-stone ground bases & brick pediments!
    const white = k.solid(PALETTE.whiteTrim), stone = k.solid(0xe6dcc4), slate = k.solid(PALETTE.slateRoof, { roughness: 0.72 }), glass = k.glass(0x24313b);
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 8) continue;
      for (const y of [4.2, 8.0, 11.6, H - 0.35]) f.box(white, 0, f.len, y, y + 0.3, 0, 0.22);

      const isLong = f.len >= 70;
      if (isLong) {
        const uc = f.len / 2;
        // 1. Raised 4-story central red-brick attic pavilion rising to y = 18.2 m behind the portico
        const cw = 27.5, cd = 1.9, cH = 18.2;
        if (f.clear(uc - cw / 2, uc + cw / 2, cd + 0.6)) {
          f.wall('brick_arched', uc - cw / 2, uc + cw / 2, 0, cH, cd);
          f.box(stone, uc - cw / 2 - 0.2, uc + cw / 2 + 0.2, 0, 4.35, 0, cd + 0.3);
          f.box(white, uc - cw / 2 - 0.4, uc + cw / 2 + 0.4, cH - 0.55, cH + 0.35, -0.5, cd + 0.45);
          // 4th-story attic arched windows & corner quoins on the raised central block
          for (let x = -10.5; x <= 10.51; x += 3.5) {
            f.window(uc + x, 14.3, 1.9, 2.75, { shape: 'arch', frame: white, glass, bars: 1, rows: 1, d: cd, t: 0.2 });
          }
          for (const s of [-1, 1]) {
            for (let y = 4.6; y < cH - 0.8; y += 1.1) {
              f.box(white, uc + s * (cw / 2 - 0.45) - 0.45, uc + s * (cw / 2 - 0.45) + 0.45, y, y + 0.72, cd - 0.05, cd + 0.14);
            }
          }
        }

        // 2. Projecting East & West end pavilions with rusticated white-stone ground bases & brick pediments
        const ew = 21.5, ed = 2.1;
        for (const eu of [13.5, f.len - 13.5]) {
          if (!f.clear(eu - ew / 2, eu + ew / 2, ed + 0.6)) continue;
          f.wall('brick_arched', eu - ew / 2, eu + ew / 2, 0, H + 0.8, ed);
          // Rusticated white-stone ground-floor base
          f.box(stone, eu - ew / 2 - 0.18, eu + ew / 2 + 0.18, 0, 4.35, 0, ed + 0.28);
          for (const s of [-5.6, 0, 5.6]) {
            f.window(eu + s, 0.85, 2.2, 2.7, { frame: white, glass, bars: 1, rows: 1, d: ed + 0.26, t: 0.2 });
            f.window(eu + s, 4.9, 2.2, 2.8, { shape: 'arch', frame: white, glass, bars: 1, rows: 1, d: ed, t: 0.22 });
            f.window(eu + s, 8.6, 2.2, 2.7, { shape: 'arch', frame: white, glass, bars: 1, rows: 1, d: ed, t: 0.22 });
          }
          f.box(white, eu - ew / 2 - 0.35, eu + ew / 2 + 0.35, H + 0.35, H + 0.95, 0, ed + 0.42);
          f.gable('brick_arched', slate, white, eu, ew + 0.4, H + 0.95, 4.6, ed + 0.12, o.box ? Math.min(13, o.box.hv) : 8);
          f.window(eu, H + 1.65, 2.1, 2.1, { shape: 'arch', frame: white, glass, bars: 1, rows: 1, d: ed + 0.12, t: 0.22 });
        }

        // 3. White gabled roof dormers on the flanking wings between center & end pavilions
        if (o.box) {
          const back = o.box.hv, slope = Math.max(0.28, o.roofH / Math.max(1, back));
          for (const u of [uc - 28, uc - 21, uc + 21, uc + 28]) {
            if (u < 24 || u > f.len - 24) continue;
            const dd = -back * 0.25, y = H + slope * back * 0.25 - 0.35;
            f.box(white, u - 1.05, u + 1.05, y, y + 2.2, dd - 3.0, dd);
            f.box(glass, u - 0.65, u + 0.65, y + 0.45, y + 1.8, dd, dd + 0.05);
            f.gable('white_panel', slate, white, u, 2.4, y + 2.2, 1.1, dd + 0.12, -dd + 2.8);
          }
        }
      }
    }
  },

  lowryAuditorium(k, faces, o) {
    // Lowry Hall (Lowry Mall west-central limestone hall): classical buff-stone facade with
    // vertical limestone pilasters, horizontal cornice bands, recessed multi-pane upper windows,
    // and a lower 1-story projecting stone canopy & dark glazed lobby entrance.
    const cream = k.solid(0xe3d7be), shade = k.solid(0xc2b497), dark = k.solid(0x22262b, { roughness: 0.5 }), glass = k.glass(0x202b34);
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 6) continue;
      f.box(cream, -0.2, f.len + 0.2, H - 0.35, H + 0.85, -0.3, 0.28);
      f.box(shade, 0, f.len, 4.75, 5.1, 0, 0.2);
      f.box(shade, 0, f.len, H - 1.35, H - 1.05, 0, 0.22);
      // Classical pilasters & upper recessed multi-pane windows so the upper facade reads richly (never a blank cube)
      const nb = Math.max(1, Math.floor(f.len / 5.6));
      const step = f.len / nb;
      for (let i = 0; i < nb; i++) {
        const uc = step * (i + 0.5);
        const ww = Math.min(2.8, step * 0.54);
        f.window(uc, 6.0, ww, Math.min(4.6, H - 7.8), { shape: 'rect', frame: cream, glass, bars: 2, rows: 2, t: 0.22 });
      }
      for (let i = 0; i <= nb; i++) {
        const pu = Math.min(f.len - 0.45, Math.max(0.45, step * i));
        f.box(cream, pu - 0.36, pu + 0.36, 4.9, H - 1.05, 0, 0.24);
      }
      const d = f.clear(0.5, f.len - 0.5, 3.0) ? 2.2 : f.clear(0.5, f.len - 0.5, 1.6) ? 1.05 : 0;
      if (d > 0) {
        // Projecting 1-story horizontal buff-stone canopy fascia + dark recessed glass entrance
        f.box(cream, -0.2, f.len + 0.2, 3.55, 4.55, 0, d);
        f.box(shade, -0.25, f.len + 0.25, 4.55, 4.82, 0, d + 0.16);
        f.box(shade, -0.15, f.len + 0.15, 3.35, 3.55, 0, d - 0.15);
        // Dark glazed storefront below the overhang
        const g0 = Math.min(2.2, f.len * 0.12), g1 = f.len - g0;
        f.box(glass, g0, g1, 0.15, 3.35, 0.25, 0.4);
        for (let u = g0; u <= g1 + 0.05; u += Math.max(1.8, (g1 - g0) / 6)) {
          f.box(dark, u - 0.09, u + 0.09, 0.15, 3.35, 0.35, 0.52);
        }
        // Slender stone support columns under canopy corners
        for (const cu of [0.7, f.len - 0.7]) {
          f.box(cream, cu - 0.38, cu + 0.38, 0, 3.55, d - 0.75, d - 0.1);
        }
      }
    }
  },

  lowryColonnade(k, faces, o) {
    // 1020 Lowry St 2-story Mid-Century Modernist pavilion (Student Success / Fine Arts):
    // Flat overhanging cream-stone roof slab, slender full-height vertical limestone fins every ~2.6 m,
    // deep recessed 2-story dark curtain-wall glazing, horizontal spandrel band, and white-framed glass doors.
    const cream = k.solid(0xe4d8bf), spandrel = k.solid(0xcec0a3), white = k.solid(PALETTE.whiteTrim);
    const dark = k.solid(0x232930, { roughness: 0.45 }), glass = k.glass(0x253542);
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 6) continue;
      const d = f.clear(0.4, f.len - 0.4, 2.0) ? 1.35 : 0.45;
      // Overhanging flat cream-stone roof cornice slab
      f.box(cream, -0.35, f.len + 0.35, H - 0.55, H + 0.65, -0.3, d + 0.32);
      // Recessed 2-story dark glass curtain wall + mid-level stone spandrel beam
      f.box(glass, 0.55, f.len - 0.55, 0.15, H - 0.55, 0.12, 0.24);
      f.box(spandrel, 0.45, f.len - 0.45, 3.95, 4.65, 0.12, 0.55);
      // Internal dark window mullions
      for (let u = 1.4; u < f.len - 1.0; u += 1.35) {
        f.box(dark, u - 0.05, u + 0.05, 0.15, H - 0.55, 0.22, 0.32);
      }
      // Slender full-height vertical cream-limestone colonnade fins/piers
      const nFins = Math.max(3, Math.round(f.len / 2.65));
      for (let i = 0; i <= nFins; i++) {
        const u = 0.35 + ((f.len - 0.7) * i) / nFins;
        f.box(cream, u - 0.22, u + 0.22, 0, H - 0.55, 0, d);
      }
      // Crisp white-framed double glass entrance door sets on long faces
      if (f.len >= 18) {
        for (const du of [f.len * 0.26, f.len * 0.74]) {
          f.box(white, du - 1.45, du + 1.45, 0.1, 3.25, 0.22, 0.38);
          f.box(glass, du - 1.25, du - 0.08, 0.2, 2.95, 0.36, 0.44);
          f.box(glass, du + 0.08, du + 1.25, 0.2, 2.95, 0.36, 0.44);
          f.box(white, du - 1.35, du + 1.35, 1.55, 1.7, 0.36, 0.46);
        }
      }
    }
  },

  gothic(k, faces, o) {
    const cap = k.solid(0xe0d4b6), slate = k.solid(0x5d6a66, { roughness: 0.8 }), glass = k.glass(0x26323b), lead = k.solid(0x4b4f55);
    for (const f of faces) {
      if (f.len < 7) continue;
      const n = Math.max(1, Math.round(f.len / 17)), step = f.len / n;
      const H = o.eave;
      f.box(cap, 0, f.len, 3.68, 3.95, 0, 0.2);
      for (let i = 0; i < n; i++) {
        const uc = step * (i + 0.5), w = Math.min(7.6, f.len * 0.7), d = 1.3;
        if (!f.clear(uc - w / 2, uc + w / 2, d + 0.5)) continue;
        f.wall('ashlar', uc - w / 2, uc + w / 2, 0, H + 1, d);
        f.gable('ashlar', slate, cap, uc, w, H + 1, w * 0.62, d, Math.min(9, o.box ? o.box.hv : 6));
        f.box(cap, uc - w / 2 - 0.1, uc + w / 2 + 0.1, 0, 1.1, 0, d + 0.18);
        // mullioned window group per floor, a lancet in the gable
        for (let y = 1.6; y + 3.4 < H + 1; y += 4.2) for (const s of [-1, 0, 1]) f.window(uc + s * 1.75, y, 1.35, 3.1, { shape: 'pointed', frame: cap, glass, bars: 0, rows: 1, d, t: 0.18 });
        f.window(uc, H + 1.4, 1.0, 2.3, { shape: 'pointed', frame: cap, glass, bars: 0, rows: 0, d, t: 0.16 });
        for (const s of [-1, 1]) {
          const e = uc + s * (w / 2);
          f.box(cap, e - 0.45, e + 0.45, 0, H + 2.6, d - 0.7, d + 0.3);
          f.spire(cap, e, H + 2.6, d - 0.2, 0.7, 2.6);
        }
      }
      // buttresses with sloped tops between the gables
      for (let i = 0; i <= n; i++) for (const du of [-3.4, 0, 3.4]) {
        const u = step * i + du;
        if (u < 0.5 || u > f.len - 0.5 || !f.clear(u - 0.5, u + 0.5, 1.2)) continue;
        f.box(cap, u - 0.42, u + 0.42, 0, H * 0.45, 0, 1.0);
        f.box(cap, u - 0.36, u + 0.36, 0, H * 0.82, 0, 0.55);
        if (o.roofType === 'flat') f.spire(cap, u, H + 0.9, 0, 0.45, 1.6);
      }
      if (o.roofType === 'flat') for (let u = 1; u < f.len - 1; u += 2.6) f.box(cap, u, u + 1.3, H + 0.9, H + 1.7, -0.35, 0.18);
      if (f.len > 26) { const u = f.len * 0.28; f.box(k.wallTone, u - 1, u + 1, H, H + 6.5, -4, -2.6); for (const s of [-0.5, 0.5]) f.box(lead, u + s - 0.25, u + s + 0.25, H + 6.5, H + 7.6, -3.55, -3.05); }
    }
  },

  redCampus(k, faces, o) {
    const white = k.solid(PALETTE.whiteTrim), stone = k.solid(0xd8ccb0), slate = k.solid(PALETTE.slateRoof, { roughness: 0.75 }), glass = k.glass(0x26323b), door = k.solid(0x2b2320);
    const H = o.eave, style = Math.floor(hash01(o.cx, o.cy, 9) * 3);
    const hero = nearest(faces.filter((f) => f.len > 14));
    for (const f of faces) {
      if (f.len < 4) continue;
      f.box(white, 0, f.len, 3.68, 3.95, 0, 0.18);
      if (f.len > 9) for (const s of [0, 1]) for (let y = 1.2, i = 0; y < H - 0.7; y += 0.8, i++) { const w = i % 2 ? 0.45 : 0.8; f.box(stone, s ? f.len - w : 0, s ? f.len : w, y, y + 0.68, 0, 0.09); }
      const bays = f.len < 16 ? [] : f.len < 46 || style === 1 ? [f.len / 2] : [6.5, f.len / 2, f.len - 6.5];
      for (const uc of bays) {
        const w = Math.min(10.2, f.len * 0.42), d = 1.5, central = Math.abs(uc - f.len / 2) < 1;
        if (!f.clear(uc - w / 2, uc + w / 2, d + 0.5)) continue;
        f.wall(o.facade, uc - w / 2, uc + w / 2, 0, H + 0.6, d);
        f.box(white, uc - w / 2 - 0.25, uc + w / 2 + 0.25, H + 0.1, H + 0.7, 0, d + 0.35);
        f.box(stone, uc - w / 2 - 0.1, uc + w / 2 + 0.1, 0, 1.1, 0, d + 0.15);
        f.box(white, uc - w / 2, uc + w / 2, 3.68, 3.95, d, d + 0.16);
        f.gable(style === 2 ? o.facade : 'white_panel', slate, white, uc, w + 0.4, H + 0.7, w * (style === 2 ? 0.52 : 0.32), d + 0.1, o.box ? Math.min(12, o.box.hv) : 6);
        f.window(uc, H + 1.1, 1.3, 1.3, { shape: 'round', frame: white, glass, d: d + 0.1 });
        if (central && f === hero && f.clear(uc - 3.5, uc + 3.5, 5)) {
          // white portico over the door
          for (const s of [-2.6, 2.6]) f.column(white, uc + s, 0.6, 4.6, d + 2.0, 0.3);
          f.box(white, uc - 3.2, uc + 3.2, 4.6, 5.2, d - 0.1, d + 2.5);
          f.gable('white_panel', slate, white, uc, 6.6, 5.2, 1.5, d + 2.5, -d);
          f.box(door, uc - 1.1, uc + 1.1, 0.6, 3.7, d, d + 0.1);
          for (let s = 0; s < 3; s++) f.box(stone, uc - 3.6, uc + 3.6, 0, 0.2 * (s + 1), d, d + 3.4 - s * 0.4);
        }
      }
      // dormers on pitched roofs
      if (o.roofType !== 'flat' && o.box && f.len > 14) {
        const back = o.box.hv, slope = o.roofH / Math.max(1, back);
        for (let u = 4; u < f.len - 3; u += 6.8) {
          if (bays.some((b) => Math.abs(b - u) < 6.6)) continue;
          const dd = -back * 0.28, y = H + slope * back * 0.28 - 0.4;
          f.box(white, u - 0.95, u + 0.95, y, y + 2.1, dd - 3, dd);
          f.box(glass, u - 0.6, u + 0.6, y + 0.45, y + 1.75, dd, dd + 0.05);
          f.gable('white_panel', slate, white, u, 2.3, y + 2.1, 1.0, dd + 0.12, -dd + 3);
        }
      }
    }
  },

  cornell(k, faces, o) {
    KITS.redCampus(k, faces, o);
    const f = nearest(faces.filter((q) => q.len > 12)) || faces[0];
    if (!f) return;
    const brick = k.solid(0xa9512f), stone = k.solid(0xe4d9c0), glass = k.glass(0x3f5a6c), slate = k.solid(0x5a605e), u = f.len / 2, H = o.eave + 6;
    f.put(brick, OCT.clone().scale(4.6, H, 4.6), u, H / 2, 1);
    for (const y of [5, H - 3.5]) f.put(stone, OCT.clone().scale(4.8, 0.9, 4.8), u, y, 1);
    f.put(glass, OCT.clone().scale(3.9, 4.4, 3.9), u, H + 2.2, 1);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; f.put(stone, BOX.clone().scale(0.6, 4.4, 0.6), u + Math.sin(a) * 3.9, H + 2.2, 1 + Math.cos(a) * 3.9); }
    f.put(stone, OCT.clone().scale(4.7, 0.8, 4.7), u, H + 4.7, 1);
    f.put(slate, CONE8.clone().scale(4.9, 9.5, 4.9), u, H + 9.8, 1);
  },

  arena(k, faces, o) {
    const pale = k.solid(0xd9d3c6), gold = k.solid(PALETTE.gold, { roughness: 0.5 }), black = k.solid(0x1a1b1e), glass = k.glass(0x31465a);
    const long = faces.filter((f) => f.len > 30), hero = nearest(long);
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 6) continue;
      f.box(black, 0, f.len, H - 2.6, H - 0.4, 0, 0.6);
      f.box(gold, 0, f.len, H - 3.1, H - 2.6, 0, 0.75);
      f.box(glass, 0.5, f.len - 0.5, 0.5, 4.6, 0, 0.12);
      for (let u = 2; u < f.len - 1; u += 5.4) if (f.clear(u, u + 1, 1.7)) f.box(pale, u - 0.5, u + 0.5, 0, H - 3.1, 0, 1.3);
      if (!long.includes(f)) continue;
      const uc = f.len / 2, w = Math.min(30, f.len * 0.5), d = 4.5;
      if (!f.clear(uc - w / 2, uc + w / 2, d + 0.5)) continue;
      // glazed lobby with a black portal and the name in gold
      f.box(glass, uc - w / 2 + 1, uc + w / 2 - 1, 0, H - 4, 0, d - 0.6);
      for (let u = -w / 2 + 1; u <= w / 2 - 0.9; u += (w - 2) / 8) f.box(black, uc + u - 0.15, uc + u + 0.15, 0, H - 4, d - 0.7, d - 0.35);
      for (const y of [4.2, 8.4]) f.box(black, uc - w / 2 + 1, uc + w / 2 - 1, y, y + 0.3, d - 0.7, d - 0.4);
      f.box(black, uc - w / 2, uc + w / 2, H - 4.4, H + 1.2, 0, d);
      f.box(gold, uc - w / 2 - 0.2, uc + w / 2 + 0.2, H + 1.2, H + 1.8, 0, d + 0.2);
      for (const s of [-1, 1]) f.box(pale, uc + s * (w / 2 - 0.8) - 0.9, uc + s * (w / 2 - 0.8) + 0.9, 0, H - 4.4, 0, d);
      if (o.sign) f.sign(signMat(o.sign, { lit: k.lit }), uc, H - 3.6, w * 0.92, w * 0.115, d + 0.08);
    }
    if (o.vault) k.vault(o.box, H - 0.5, o.vault, k.solid(0xd5d8d8, { roughness: 0.5, metalness: 0.2 }));
    if (hero && o.sign === 'HEARNES CENTER') k.ridge(o.box, H + 0.5, 5, 0.7, k.solid(0xbcb8ae));
  },

  vault(k, faces, o) {
    const pale = k.solid(0xe4e4e0), gold = k.solid(PALETTE.gold);
    for (const f of faces) {
      f.box(gold, 0, f.len, o.eave - 1.2, o.eave - 0.6, 0, 0.3);
      for (let u = 2; u < f.len; u += 7) f.box(pale, u - 0.35, u + 0.35, 0, o.eave, 0, 0.7);
    }
    k.vault(o.box, o.eave - 0.3, o.vault, k.solid(0xdfe3e4, { roughness: 0.45, metalness: 0.25 }));
  },

  storefront(k, faces, o) {
    const trim = k.solid(0xd9cfba), black = k.solid(0x1c1d20);
    const colors = [0xf1b82d, 0x7d2a22, 0x1f4d3a, 0x26395c, 0x17181b, 0xb5532f];
    const H = o.eave;
    for (const f of faces) {
      if (f.len < 6) continue;
      const n = Math.max(1, Math.round(f.len / 7)), step = f.len / n;
      f.box(trim, 0, f.len, 4.35, 4.75, 0, 0.4);
      f.box(trim, 0, f.len, H - 0.2, H + 0.4, 0, 0.7);
      for (let u = 0.5; u < f.len; u += 1.7) f.box(trim, u - 0.18, u + 0.18, H - 0.75, H - 0.2, 0, 0.5);
      for (let i = 0; i < n; i++) {
        const uc = step * (i + 0.5), w = step - 0.7, r = hash01(o.cx + i, f.ox, 4);
        f.box(black, uc - w / 2, uc + w / 2, 0.15, 4.3, 0, 0.18);
        for (const s of [-1, 1]) f.box(k.shopGlass, uc + s * w * 0.27 - w * 0.17, uc + s * w * 0.27 + w * 0.17, 0.7, 3.0, 0.18, 0.24);
        f.box(k.shopGlass, uc - 0.5, uc + 0.5, 0.25, 2.8, 0.18, 0.22);
        f.sign(k.shopSigns, uc, 3.3, w * 0.86, 0.9, 0.22);
        remapV(k, Math.floor(r * SHOPS.length));
        if (r > 0.25 && f.clear(uc - w / 2, uc + w / 2, 2.3)) {
          const c = k.solid(colors[Math.floor(r * 97) % colors.length], { roughness: 0.9 });
          const hw = w / 2;
          f.put(c, tris([-hw, 3.25, 0.2, -hw, 2.7, 1.45, hw, 2.7, 1.45, -hw, 3.25, 0.2, hw, 2.7, 1.45, hw, 3.25, 0.2, -hw, 2.7, 1.45, -hw, 2.4, 1.45, hw, 2.4, 1.45, -hw, 2.7, 1.45, hw, 2.4, 1.45, hw, 2.7, 1.45]), uc, 0, 0);
        }
      }
      // stepped centre parapet with a date-stone, and piers between the units
      if (f.len > 12) { f.box(k.wallTone, f.len / 2 - 3, f.len / 2 + 3, H, H + 2.1, -0.4, 0.3); f.box(trim, f.len / 2 - 3.3, f.len / 2 + 3.3, H + 2.1, H + 2.5, -0.5, 0.5); }
      for (let i = 0; i <= n; i++) f.box(trim, Math.max(0, step * i - 0.3), Math.min(f.len, step * i + 0.3), 0, H - 0.2, 0, 0.28);
    }
  },

  garage(k, faces, o) {
    const pale = k.solid(0xc9c3b6);
    for (const f of faces) for (let u = 0.4; u < f.len; u += 8.5) f.box(pale, u - 0.4, u + 0.4, 0, o.eave + 1.2, 0, 0.45);
  },

  modern(k, faces, o) {
    const fin = k.solid(0xe9e5da), zinc = k.solid(0x50565c, { roughness: 0.45, metalness: 0.3 });
    // Restrained architectural blue-grey atrium glazing (avoids blinding glowing monoliths at Dusk)
    const atriumGlass = mat(`kitModernAtrium:${k.lit}`, () =>
      new THREE.MeshStandardMaterial({
        color: 0x2e485c,
        roughness: 0.22,
        metalness: 0.25,
        emissive: k.lit ? PALETTE.windowLit : 0x000000,
        emissiveIntensity: k.lit ? 0.14 : 0
      })
    );
    const hero = nearest(faces.filter((f) => f.len >= 34));
    for (const f of faces) {
      if (f.len < 10) continue;
      if (f.clear(0.4, f.len - 0.4, 0.9)) {
        for (let y = 3.4; y < o.eave - 1; y += 3.8) f.box(fin, 0.2, f.len - 0.2, y, y + 0.18, 0, 0.58);
      }
      if (f !== hero) continue;
      const uc = f.len * 0.5, w = 5.4;
      if (uc > w && uc < f.len - w && f.clear(uc - w / 2, uc + w / 2, 2.2)) {
        const bayH = o.eave + 0.85;
        f.box(atriumGlass, uc - w / 2, uc + w / 2, 0, bayH, 0, 0.92);
        for (const s of [-1, 0, 1]) f.box(zinc, uc + (s * w) / 2 - 0.16, uc + (s * w) / 2 + 0.16, 0, bayH, 0.84, 1.04);
        for (let y = 3.8; y < bayH; y += 3.8) f.box(zinc, uc - w / 2, uc + w / 2, y - 0.12, y + 0.12, 0.84, 1.02);
        f.box(zinc, uc - w / 2 - 0.26, uc + w / 2 + 0.26, bayH, bayH + 0.36, -0.3, 1.15);
      }
    }
  }
};

const SHOPS = ['COFFEE', 'BOOKS', 'PIZZA', 'RECORDS', 'DINER', 'ICE CREAM', 'BICYCLES', 'BAKERY', 'THEATRE', 'BARBER', 'TACOS', 'TIGER GEAR'];
function remapV(k, row) {
  // the sign just added shows one row of the shop-sign atlas
  const list = k.buckets.map.get(`kituvsign${k.shopSigns.uuid}`).geos;
  const uv = list[list.length - 1].attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (SHOPS.length - 1 - row + uv.getY(i)) / SHOPS.length);
}
const shopAtlas = () => canvasTex(512, 64 * SHOPS.length, (g) => {
  const bgs = ['#17181b', '#7d2a22', '#1f4d3a', '#26395c', '#f1b82d'];
  SHOPS.forEach((s, i) => {
    g.fillStyle = s === 'TIGER GEAR' ? '#17181b' : bgs[i % bgs.length];
    g.fillRect(0, i * 64, 512, 64);
    g.fillStyle = i % bgs.length === 4 && s !== 'TIGER GEAR' ? '#17181b' : '#ffe2a6';
    g.font = '800 48px "Saira Condensed", "Arial Narrow", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, 256, i * 64 + 35, 480);
  });
}, { repeat: false });

const nearest = (faces) => faces.slice().sort((a, b) => a.dist - b.dist || b.len - a.len)[0];

/**
 * @param buckets  the building buckets (merged once per material)
 * @param track    for road clearance and facing tests
 */
export function createArchitecture(buckets, track, { isNight = false, preset = 'afternoon' } = {}) {
  const lit = isNight || preset === 'dusk';
  const lead = track.leadFrames || [];
  const kit = {
    buckets, lit,
    wallMat: (kind) => wallMaterial(kind, isNight),
    solid: (c, o = {}) => solid(c, { roughness: 0.8, ...o }),
    glass: (c) => mat(`kitGlass:${c}:${lit}`, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.22, metalness: 0.15, emissive: lit ? PALETTE.windowLit : 0x000000, emissiveIntensity: lit ? 0.42 : 0 })),
    globe: mat(`kitGlobe:${lit}`, () => new THREE.MeshStandardMaterial({ color: PALETTE.lampGlow, emissive: PALETTE.lampGlow, emissiveIntensity: lit ? 1.8 : 0.35 })),
    shopGlass: mat(`kitShop:${isNight}`, () => new THREE.MeshStandardMaterial({ color: isNight ? 0xffc873 : 0x3a4a55, emissive: 0xffb84d, emissiveIntensity: isNight ? 0.85 : 0, roughness: 0.3 })),
    shopSigns: mat(`kitShopSigns:${isNight}`, () => { const map = shopAtlas(); return new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: isNight ? 0.75 : 0.05, roughness: 0.6 }); }),
    /** Metres of free space between a point and the nearest road edge. */
    roadDist(x, z) {
      const n = track.getNearestTrackFrame(x, z);
      let d = n.dist - Math.max(-n.frame.leftOffset, n.frame.rightOffset);
      for (const f of lead) d = Math.min(d, Math.hypot(f.pos.x - x, f.pos.z - z) - 6);
      return d;
    },
    /** Raised hipped roof over the middle of a big flat roof. */
    ridge(box, y, h, scale, material) {
      if (!box) return;
      const L = box.hu * scale, W = box.hv * scale, r = Math.max(0, L - W);
      const P = (u, v, yy) => [box.cx + box.ux * u - box.uy * v, yy, -(box.cy + box.uy * u + box.ux * v)];
      const a = P(-L, -W, y), b = P(L, -W, y), c = P(L, W, y), d = P(-L, W, y), e = P(-r, 0, y + h), f = P(r, 0, y + h);
      buckets.add('kit' + material.uuid, material, stripUv(tris([...a, ...b, ...f, ...a, ...f, ...e, ...c, ...d, ...e, ...c, ...e, ...f, ...b, ...c, ...f, ...d, ...a, ...e])));
    },
    /** Barrel vault along the long axis. */
    vault(box, y, h, material) {
      if (!box) return;
      const N = 14, pos = [];
      const P = (u, i) => { const t = (i / N) * Math.PI, v = -Math.cos(t) * box.hv; return [box.cx + box.ux * u - box.uy * v, y + Math.sin(t) * h, -(box.cy + box.uy * u + box.ux * v)]; };
      for (let i = 0; i < N; i++) {
        const a = P(-box.hu, i), b = P(box.hu, i), c = P(box.hu, i + 1), d = P(-box.hu, i + 1);
        pos.push(...a, ...b, ...c, ...a, ...c, ...d);
        const e0 = [(P(-box.hu, 0)[0] + P(-box.hu, N)[0]) / 2, y, (P(-box.hu, 0)[2] + P(-box.hu, N)[2]) / 2];
        const e1 = [(P(box.hu, 0)[0] + P(box.hu, N)[0]) / 2, y, (P(box.hu, 0)[2] + P(box.hu, N)[2]) / 2];
        pos.push(...a, ...d, ...e0, ...c, ...b, ...e1);
      }
      buckets.add('kit' + material.uuid, material, stripUv(tris(pos)));
    }
  };

  /** Dress one built footprint. `built` is what addBuilding() returned. */
  function dress(rings, plan, built) {
    if (!built) return;
    let name = plan.kit;
    if (name === 'auto') {
      const f = built.facade;
      name = /brick/.test(f) ? 'redCampus' : f === 'modern' || f === 'filler_grey' ? 'modern' : f === 'filler_stone' || f === 'limestone' || f === 'stone_gothic' ? 'gothic' : null;
    }
    if (!KITS[name]) return;
    const nearLim = ['ellis', 'rec', 'rothwell', 'johnston', 'agriculture', 'hittWhite', 'swallow', 'twinSpireHall', 'jesse', 'lowryAuditorium', 'lowryColonnade', 'tigerPavilion', 'studentCenter', 'arena', 'vault'].includes(name) ? 260 : NEAR;
    const outer = openRing(rings[0]);
    const ring = simplify(ringArea(outer) > 0 ? outer : outer.slice().reverse());
    const faces = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 3) continue;
      const f = new Face(a, b, kit);
      const [mx, mz] = f.point(f.len / 2);
      const n = track.getNearestTrackFrame(mx, mz);
      f.dist = n.dist;
      if (n.dist > nearLim + f.len / 2) continue;
      // seen from anywhere on the road within reach?
      if (!track.frames.some((q, j) => j % 6 === 0 && Math.hypot(q.pos.x - mx, q.pos.z - mz) < nearLim + f.len / 2 && (q.pos.x - mx) * f.nx + (q.pos.z - mz) * f.nz > 3)) continue;
      faces.push(f);
    }
    if (!faces.length) return;
    kit.wallTone = kit.solid(/brick/.test(built.facade) ? 0x8f4530 : 0xcbbd9b, { roughness: 0.9 });
    const c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);
    KITS[name](kit, faces, { ...plan, eave: built.eave, roofH: built.ridge - built.eave, roofType: built.roofType, facade: built.facade, box: orientedBox(ring), cx: c[0], cy: c[1] });
  }

  return { dress };
}

function stripUv(g) {
  g.deleteAttribute('uv');
  return g;
}
