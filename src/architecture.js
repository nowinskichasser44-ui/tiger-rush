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
      if (this.kit.roadDist(x, z) < 1.9) return false;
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
    const far = this.dist > 55, seg = far ? 4 : 7;
    if (far) { bars = Math.min(bars, 1); rows = Math.min(rows, 1); }
    const inner = outline(shape, w, h), outer = outline(shape, w + 2 * t, h + (shape === 'rect' ? 2 * t : t), -(shape === 'rect' || shape === 'round' ? t : 0));
    this.put(glass, new THREE.ShapeGeometry(inner, seg), uc, y, d + 0.05);
    outer.holes.push(inner);
    this.put(frame, new THREE.ExtrudeGeometry(outer, { depth: 0.24, bevelEnabled: false, curveSegments: seg }), uc, y, d);
    if (shape === 'round') return;
    const top = shape === 'arch' ? h - w * 0.12 : shape === 'pointed' ? h - w * 0.25 : h;
    for (let i = 1; i <= bars; i++) {
      const x = -w / 2 + (w * i) / (bars + 1);
      const drop = shape === 'rect' ? 0 : (Math.abs(x) / (w / 2)) ** 2 * w * 0.42;
      this.box(frame, uc + x - 0.06, uc + x + 0.06, y, y + top - drop, d + 0.04, d + 0.16);
    }
    const flat = shape === 'rect' ? h : h - w / 2;
    for (let i = 1; i <= rows; i++) this.box(frame, uc - w / 2, uc + w / 2, y + (flat * i) / (rows + (shape === 'rect' ? 1 : 0)) - 0.06, y + (flat * i) / (rows + (shape === 'rect' ? 1 : 0)) + 0.06, d + 0.04, d + 0.15);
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
  if (/Student Recreation Center/.test(name)) return { kit: 'rec', facade: 'ashlar', height: 10.5, roof: { type: 'flat', eave: 10.5, h: 0, facade: 'ashlar', color: 'green' } };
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
  if (/Jesse Hall/.test(name)) return { kit: null };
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
    const hero = nearest(faces.filter((f) => f.len > 20));
    for (const f of faces) {
      const n = Math.max(1, Math.round(f.len / 23)), step = f.len / n;
      const heroAt = f === hero ? Math.floor(n / 2) : -1;
      for (let i = 0; i < n; i++) {
        const uc = step * (i + 0.5), big = i === heroAt;
        const w = Math.min(big ? 17 : 10.5, f.len * 0.8), d = big ? 2.6 : 1.5, H = big ? o.eave + 2.2 : o.eave;
        if (w < 6 || !f.clear(uc - w / 2, uc + w / 2, d + 0.4)) continue;
        f.wall('ashlar', uc - w / 2, uc + w / 2, 0, H, d);
        f.gable('ashlar', green, cap, uc, w, H, w * 0.5, d, 20);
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
    k.ridge(o.box, o.eave + 0.5, 9, 0.55, green);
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
    const long = faces.filter((f) => f.len > 24);
    for (const f of faces) {
      if (f.len < 5) continue;
      const hero = long.includes(f);
      const n = Math.max(1, Math.floor(f.len / 6.4)), step = f.len / n;
      const mid = hero ? Math.floor(n / 2) : -1;
      f.box(shade, 0, f.len, 5.2, 5.7, 0, 0.32);
      f.box(stone, -0.3, f.len + 0.3, H - 2.0, H - 1.1, 0, 0.55);
      f.box(stone, -0.6, f.len + 0.6, H - 1.1, H - 0.5, 0, 1.0);
      for (let i = 0; i < n; i++) {
        const uc = step * (i + 0.5);
        f.window(uc, 6.1, Math.min(3.7, step * 0.6), 7.0, { shape: 'arch', frame: stone, glass, bars: 3, rows: 3, t: 0.34 });
        if (i === mid && f.clear(uc - 5, uc + 5, 5)) {
          // small pedimented bronze door above broad steps (photo 20)
          f.box(stone, uc - 2.3, uc + 2.3, 0, 5.0, 0, 0.7);
          f.box(door, uc - 1.25, uc + 1.25, 0.9, 4.1, 0.6, 0.78);
          f.gable('smooth_stone', stone, stone, uc, 5.6, 5.0, 1.5, 1.0, 0.1);
          for (let s = 0; s < 4; s++) f.box(shade, uc - 5.2 + s * 0.3, uc + 5.2 - s * 0.3, 0, 0.24 * (s + 1), 0, 4.4 - s * 0.85);
          for (const s of [-1, 1]) { f.box(shade, uc + s * 5.8 - 0.55, uc + s * 5.8 + 0.55, 0, 1.5, 0, 4.6); f.box(dark, uc + s * 5.8 - 0.09, uc + s * 5.8 + 0.09, 1.5, 4.2, 4, 4.18); f.put(k.globe, new THREE.SphereGeometry(0.42, 8, 6), uc + s * 5.8, 4.5, 4.1); }
        } else f.window(uc, 1.7, 1.9, 2.4, { frame: stone, glass, bars: 1, rows: 1, t: 0.2 });
      }
      // engaged Ionic columns between the arches
      for (let i = 0; i <= n; i++) f.column(stone, Math.min(f.len - 0.5, Math.max(0.5, step * i)), 5.7, H - 2.0, 0.22, 0.46);
      if (hero) f.sign(signMat('ELMER ELLIS LIBRARY', { bg: '#e6dac0', fg: '#6d6148' }), f.len / 2, H - 1.98, Math.min(18, f.len * 0.5), 0.84, 0.6);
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
        if (r > 0.25 && f.clear(uc - w / 2, uc + w / 2, 1.9)) {
          const c = k.solid(colors[Math.floor(r * 97) % colors.length], { roughness: 0.9 });
          const hw = w / 2;
          f.put(c, tris([-hw, 3.25, 0.2, -hw, 2.7, 1.6, hw, 2.7, 1.6, -hw, 3.25, 0.2, hw, 2.7, 1.6, hw, 3.25, 0.2, -hw, 2.7, 1.6, -hw, 2.4, 1.6, hw, 2.4, 1.6, -hw, 2.7, 1.6, hw, 2.4, 1.6, hw, 2.7, 1.6]), uc, 0, 0);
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
    const fin = k.solid(0xe9e5da), zinc = k.solid(0x50565c, { roughness: 0.45, metalness: 0.3 }), glass = k.glass(0x3a5a70);
    for (const f of faces) {
      if (f.len < 10) continue;
      for (let y = 3.4; y < o.eave - 1; y += 3.8) f.box(fin, 0, f.len, y, y + 0.18, 0, 0.7);
      const uc = f.len * (0.25 + 0.5 * hash01(o.cx, f.ox)), w = 5.5;
      if (uc > w && uc < f.len - w && f.clear(uc - w / 2, uc + w / 2, 2.6)) {
        f.box(glass, uc - w / 2, uc + w / 2, 0, o.eave + 2.4, 0, 2);
        for (const s of [-1, 0, 1]) f.box(zinc, uc + (s * w) / 2 - 0.15, uc + (s * w) / 2 + 0.15, 0, o.eave + 2.4, 1.9, 2.15);
        for (let y = 3.8; y < o.eave + 2.4; y += 3.8) f.box(zinc, uc - w / 2, uc + w / 2, y - 0.12, y + 0.12, 1.9, 2.12);
        f.box(zinc, uc - w / 2 - 0.3, uc + w / 2 + 0.3, o.eave + 2.4, o.eave + 2.8, -0.5, 2.4);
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
    const nearLim = ['ellis', 'rec', 'studentCenter', 'arena', 'vault'].includes(name) ? 240 : NEAR;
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
