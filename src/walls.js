import * as THREE from 'three';
import { closestPointOnSegment2D } from './geo.js';
import { PALETTE, mat, solid } from './style.js';

/*
 * Trackside walls: a continuous line of Mizzou boards on both sides of the road so the kart
 * can never leave the track (v0.6). Where a wall would hide a landmark it becomes a
 * see-through iron railing instead.
 *
 * Geometry rules
 *  - The wall's inner face runs CURB_W + WALL_GAP outside the road edge (outside the curbs).
 *  - A wall point is dropped if it would sit on another part of the road (track legs running
 *    side by side, self-crossings). Where points are dropped on the inside of a tight bend, the
 *    gap is closed with a straight chord if that chord stays clear of the road.
 *  - At the lead-in merge (Quad, Downtown) the wall has a "gate": open while the lap-1 lead-in
 *    is active, solid afterwards so the infield cannot be used as a shortcut.
 *  - Point-to-point tracks get end caps behind the start and past the finish.
 */
export const WALL_GAP = 0.35;
export const WALL_H = 1.1;
const PANEL_LEN_SEGS = 3; // one board ≈ 6 m (3 frames of 2 m)

/**
 * @param {object} p
 * @param {Array} p.frames track frames
 * @param {boolean} p.closed
 * @param {number} p.curbW
 * @param {(x:number,z:number)=>{dist:number, frame:object}} p.nearest  nearest main-road frame
 * @param {(f:object,x:number,z:number)=>boolean} p.gateLeft  LEFT wall points that belong to the lead-in gate
 * @param {(f:object,x:number,z:number)=>boolean} p.gateRight
 */
export function buildWallLines({ frames, closed, curbW, nearest, gateLeft, gateRight }) {
  const n = frames.length;
  const lines = []; // { pts:[{x,z,i}], side, gate, inward:[nx,nz] per segment }

  // Side-aware: a point just outside a normal-width edge must not be rejected because the
  // opposite edge (or a neighbouring frame) carries corner widening.
  // When the nearest frame is a close neighbour of the wall point's own frame, compare against the
  // point's own edge: corner run-off widening ramps up/down by up to 0.6 m per frame.
  const clearOfRoad = (x, z, margin, ownIdx = -1, ownEdge = Infinity) => {
    const r = nearest(x, z);
    const f = r.frame;
    const lat = (x - r.point.x) * f.right.x + (z - r.point.z) * f.right.z;
    let edge = lat < 0 ? -f.leftOffset : f.rightOffset;
    if (ownIdx >= 0) {
      let di = Math.abs(f.index - ownIdx);
      if (closed) di = Math.min(di, n - di);
      if (di <= 8) edge = Math.min(edge, ownEdge);
    }
    return r.dist >= edge + curbW + margin;
  };

  for (const side of [-1, 1]) {
    const isGate = side < 0 ? gateLeft : gateRight;
    // 1. raw offset points with validity
    const raw = frames.map((f, i) => {
      const ownEdge = side < 0 ? -f.leftOffset : f.rightOffset;
      const o = side * (ownEdge + curbW + WALL_GAP);
      const x = f.pos.x + f.right.x * o;
      const z = f.pos.z + f.right.z * o;
      return { x, z, i, ok: clearOfRoad(x, z, 0.05, i, ownEdge), gate: isGate(f, x, z) };
    });
    // 2. forward-progress check (drops inner-bend foldback points)
    let lastOk = null;
    for (const p of raw) {
      if (!p.ok) continue;
      if (lastOk && p.i - lastOk.i <= 10) {
        const f = frames[p.i];
        const fwd = (p.x - lastOk.x) * f.tangent.x + (p.z - lastOk.z) * f.tangent.z;
        if (fwd <= 0.05) {
          p.ok = false;
          continue;
        }
      }
      lastOk = p;
    }
    const allOk = raw.every((p) => p.ok);

    // 3. split into runs of consecutive ok points sharing the same gate flag; bridge gaps with chords
    const order = closed ? rotateToFirstBreak(raw) : raw;
    let run = null;
    const runs = [];
    const flush = () => {
      if (run && run.pts.length >= 2) runs.push(run);
      run = null;
    };
    for (const p of order) {
      if (!p.ok) {
        if (run) run.pendingGap = true;
        continue;
      }
      if (run && run.gate !== p.gate) {
        // gate boundary: end this run at p, start a new one from p so they join
        run.pts.push(p);
        flush();
      }
      if (run && run.pendingGap) {
        const a = run.pts[run.pts.length - 1];
        const gap = Math.hypot(p.x - a.x, p.z - a.z);
        // short holes are always closed (a chord that clips a curb beats a hole a kart fits through)
        if (gap < 8 || (chordClear(a, p, clearOfRoad) && gap < 60)) {
          run.pendingGap = false; // bridge: just continue the polyline straight across
        } else {
          flush();
        }
      }
      if (!run) run = { pts: [], side, gate: p.gate, pendingGap: false };
      run.pts.push(p);
    }
    flush();
    // closed loop: join last run back to the first if contiguous
    if (closed && runs.length >= 2) {
      const first = runs[0];
      const last = runs[runs.length - 1];
      const a = last.pts[last.pts.length - 1];
      const b = first.pts[0];
      const gap = Math.hypot(b.x - a.x, b.z - a.z);
      if (gap < 8 || (chordClear(a, b, clearOfRoad) && gap < 60)) {
        if (first.gate === last.gate) {
          last.pts.push(...first.pts);
          runs.shift();
        } else {
          last.pts.push(b); // gate boundary across the ring seam: just connect
        }
      }
    } else if (closed && runs.length === 1 && allOk) {
      const r = runs[0];
      r.pts.push(r.pts[0]); // full ring
    } else if (closed && runs.length === 1) {
      const r = runs[0];
      const a = r.pts[r.pts.length - 1], b = r.pts[0];
      if (chordClear(a, b, clearOfRoad) && Math.hypot(b.x - a.x, b.z - a.z) < 60) r.pts.push(b);
    }
    lines.push(...runs);
  }

  // 4. point-to-point end caps (behind the start, past the finish)
  if (!closed) {
    const width = (f) => Math.max(-f.leftOffset, f.rightOffset) + curbW + WALL_GAP;
    lines.push(...endBox(frames[0], -6, width(frames[0])), ...endBox(frames[n - 1], 24, width(frames[n - 1])));
  }
  return lines;
}

/**
 * Closes the open end of a road: two side walls and an end wall, `depth` metres beyond frame `f`
 * (negative = behind it), at half width `w`. Separate lines, so each keeps its own inward normal.
 */
export function endBox(f, depth, w, opts = {}) {
  const at = (d, o) => ({ x: f.pos.x + f.tangent.x * d + f.right.x * o, z: f.pos.z + f.tangent.z * d + f.right.z * o });
  const run = (a, b, towardRoad) => {
    const k = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 2));
    const pts = Array.from({ length: k + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / k, z: a.z + ((b.z - a.z) * i) / k }));
    return { side: 0, gate: false, ...opts, pts, towardRoad };
  };
  const s = -Math.sign(depth);
  return [
    run(at(0, -w), at(depth, -w), [f.right.x, f.right.z]),
    run(at(depth, -w), at(depth, w), [f.tangent.x * s, f.tangent.z * s]),
    run(at(depth, w), at(0, w), [-f.right.x, -f.right.z])
  ];
}

function rotateToFirstBreak(raw) {
  const k = raw.findIndex((p) => !p.ok);
  if (k <= 0) return raw;
  return raw.slice(k).concat(raw.slice(0, k));
}

function chordClear(a, b, clearOfRoad) {
  for (let t = 0.2; t < 0.85; t += 0.2) {
    if (!clearOfRoad(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, -0.15)) return false;
  }
  return true;
}

/**
 * Collision segments + uniform-grid index. Each segment knows its inward normal (toward the
 * road), which also stops a kart that ever crossed the line from being pushed out the far side.
 */
export function createWallCollider(lines, nearest, nearestLead = null) {
  const segs = [];
  for (const L of lines) {
    for (let k = 0; k < L.pts.length - 1; k++) {
      const a = L.pts[k], b = L.pts[k + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.05) continue;
      let nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      // orient toward the road: sample the road side from the segment midpoint
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      let toward;
      if (L.towardRoad) toward = L.towardRoad;
      else {
        const r = L.lead && nearestLead ? nearestLead(mx, mz) : nearest(mx, mz);
        const p = r.frame.pos;
        toward = [p.x - mx, p.z - mz];
      }
      if (nx * toward[0] + nz * toward[1] < 0) { nx = -nx; nz = -nz; }
      segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, nx, nz, gate: !!L.gate, lead: !!L.lead, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len });
    }
  }
  const CELL = 12;
  const grid = new Map();
  const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
  segs.forEach((s, idx) => {
    const x0 = Math.floor((Math.min(s.ax, s.bx) - 2) / CELL), x1 = Math.floor((Math.max(s.ax, s.bx) + 2) / CELL);
    const z0 = Math.floor((Math.min(s.az, s.bz) - 2) / CELL), z1 = Math.floor((Math.max(s.az, s.bz) + 2) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = key(cx, cz);
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(idx);
    }
  });

  /**
   * Push a disc out of every wall it touches and slide its velocity along the wall.
   * Returns null, or { ratio: 0..1 (0 = glancing, 1 = head-on), speedLoss (m/s), tx, tz, nx, nz }.
   */
  // Set per call: is this kart still in the lead-in? Lead-in rails are solid only while it is;
  // the gate in the main wall is solid only once it has merged. Karts never share this state.
  let inLead = false;
  const active = (s) => !(s.gate && inLead) && !(s.lead && !inLead);
  const candidates = (x0, z0, x1, z1) => {
    const out = new Set();
    for (let cx = Math.floor(Math.min(x0, x1) / CELL); cx <= Math.floor(Math.max(x0, x1) / CELL); cx++)
      for (let cz = Math.floor(Math.min(z0, z1) / CELL); cz <= Math.floor(Math.max(z0, z1) / CELL); cz++) {
        const l = grid.get(key(cx, cz));
        if (l) for (const i of l) out.add(i);
      }
    return out;
  };
  /**
   * Swept test: if the move prev → pos crossed an active wall from its road side, pull the
   * disc back to the road side of the crossing point (prevents tunnelling at low frame rates).
   */
  function sweep(prev, pos, radius) {
    let bestT = Infinity, best = null;
    for (const idx of candidates(prev.x, prev.z, pos.x, pos.z)) {
      const s = segs[idx];
      if (!active(s)) continue;
      const sPrev = (prev.x - s.ax) * s.nx + (prev.z - s.az) * s.nz;
      const sNow = (pos.x - s.ax) * s.nx + (pos.z - s.az) * s.nz;
      if (sPrev < -0.05 || sNow >= 0 || sPrev - sNow < 1e-6) continue; // must go from road side to behind the line
      const t = Math.max(0, Math.min(1, sPrev / (sPrev - sNow)));
      const ix = prev.x + (pos.x - prev.x) * t, iz = prev.z + (pos.z - prev.z) * t;
      const along = (ix - s.ax) * s.tx + (iz - s.az) * s.tz;
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
      if (along < -radius * 0.5 || along > len + radius * 0.5) continue;
      if (t < bestT) { bestT = t; best = { s, ix, iz }; }
    }
    if (best) {
      pos.x = best.ix + best.s.nx * (radius * 0.6);
      pos.z = best.iz + best.s.nz * (radius * 0.6);
    }
  }

  function resolve(pos, vel, radius, prev = null, lead = false) {
    inLead = !!lead;
    if (prev) sweep(prev, pos, radius);
    const list = candidates(pos.x - radius, pos.z - radius, pos.x + radius, pos.z + radius);
    if (!list.size) return null;
    let hit = null;
    for (const idx of list) {
      const s = segs[idx];
      if (!active(s)) continue;
      const r = closestPointOnSegment2D(pos.x, pos.z, s.ax, s.az, s.bx, s.bz);
      if (r.distSq >= radius * radius) continue;
      const side = (pos.x - r.cx) * s.nx + (pos.z - r.cy) * s.nz; // >0 = road side
      const d = Math.sqrt(r.distSq);
      // Only react from the road side, or when the kart is barely across (tunnel guard)
      if (side < -radius) continue;
      const push = side >= 0 ? radius - d + 0.02 : radius + d + 0.02;
      pos.x += s.nx * push;
      pos.z += s.nz * push;
      const speed = Math.hypot(vel.x, vel.z);
      const vn = vel.x * s.nx + vel.z * s.nz;
      if (vn < 0 && speed > 0.01) {
        const ratio = Math.min(1, -vn / speed);
        // remove the into-wall part, keep (most of) the along-wall part
        vel.x -= s.nx * vn;
        vel.z -= s.nz * vn;
        const loss = 0.55 * Math.pow(ratio, 1.6);
        vel.x *= 1 - loss;
        vel.z *= 1 - loss;
        // a little rebound on hard hits so the kart doesn't stick to the board
        const rebound = -vn * 0.28 * ratio;
        vel.x += s.nx * rebound;
        vel.z += s.nz * rebound;
        const after = Math.hypot(vel.x, vel.z);
        if (!hit || ratio > hit.ratio) hit = { ratio, speedLoss: speed - after, tx: s.tx, tz: s.tz, nx: s.nx, nz: s.nz };
      } else if (!hit) {
        hit = { ratio: 0, speedLoss: 0, tx: s.tx, tz: s.tz, nx: s.nx, nz: s.nz };
      }
    }
    return hit;
  }

  return {
    segs,
    resolve
  };
}

/* ---------------------------------------------------------------- visuals */

const BOARD_ROWS = [
  { bg: '#111215', fg: '#F1B82D', text: 'MIZZOU', size: 120, paw: true },
  { bg: '#F1B82D', fg: '#111215', text: 'M-I-Z !   Z-O-U !', size: 96 },
  { bg: '#111215', fg: '#F5F1E8', text: 'UNIVERSITY OF MISSOURI · EST. 1839', size: 64, rule: '#F1B82D' },
  { bg: '#111215', fg: '#F1B82D', text: 'TIGER RUSH', size: 110, stripes: true },
  { bg: '#F5F1E8', fg: '#111215', text: "JOURNALISM SCHOOL · WORLD'S FIRST · 1908", size: 56, rule: '#F1B82D' },
  { bg: '#111215', fg: '#F1B82D', text: 'HOMECOMING · SINCE 1911', size: 76 },
  { bg: '#F1B82D', fg: '#111215', text: 'GO TIGERS', size: 110, stripes: true },
  { bg: '#111215', fg: '#F5F1E8', text: 'BLACK & GOLD · COLUMBIA, MO', size: 70, rule: '#F1B82D' }
];

let boardAtlas = null;
function boardAtlasTexture() {
  if (boardAtlas) return boardAtlas;
  const W = 1024, RH = 192;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = RH * BOARD_ROWS.length;
  const g = c.getContext('2d');
  const font = (px) => `italic 800 ${px}px "Saira Condensed", "Arial Narrow", sans-serif`;
  BOARD_ROWS.forEach((r, i) => {
    const y0 = i * RH;
    g.fillStyle = r.bg;
    g.fillRect(0, y0, W, RH);
    if (r.stripes) {
      g.save();
      g.beginPath();
      g.rect(0, y0, W, RH);
      g.clip();
      g.fillStyle = r.bg === '#111215' ? 'rgba(241,184,45,0.22)' : 'rgba(17,18,21,0.18)';
      for (let x = -RH; x < W; x += 70) {
        g.beginPath();
        g.moveTo(x, y0 + RH);
        g.lineTo(x + 30, y0 + RH);
        g.lineTo(x + 30 + RH * 0.6, y0);
        g.lineTo(x + RH * 0.6, y0);
        g.fill();
      }
      g.restore();
    }
    if (r.rule) {
      g.fillStyle = r.rule;
      g.fillRect(0, y0 + 10, W, 8);
      g.fillRect(0, y0 + RH - 18, W, 8);
    }
    // panel edge so neighbouring boards read as separate signs
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(0, y0, 6, RH);
    g.fillRect(W - 6, y0, 6, RH);
    g.fillStyle = r.fg;
    g.font = font(r.size);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tx = r.paw ? W / 2 + 60 : W / 2;
    g.fillText(r.text, tx, y0 + RH / 2 + 4);
    if (r.paw) drawPaw(g, W / 2 - 250, y0 + RH / 2, 46, r.fg);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  boardAtlas = t;
  return t;
}

function drawPaw(g, cx, cy, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(cx, cy + r * 0.35, r * 0.62, r * 0.5, 0, 0, Math.PI * 2);
  g.fill();
  for (const [dx, dy] of [[-0.62, -0.25], [-0.22, -0.62], [0.22, -0.62], [0.62, -0.25]]) {
    g.beginPath();
    g.ellipse(cx + dx * r, cy + dy * r, r * 0.2, r * 0.26, 0, 0, Math.PI * 2);
    g.fill();
  }
}

let railTex = null;
function railingTexture() {
  if (railTex) return railTex;
  const W = 512, H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  // Crisp wrought-iron vertical pickets + subtle decorative upper crossbar.
  // Top & bottom solid horizontal bars and structural posts are real 3D geometry
  // so trackside boundary lines never alpha-discard or break into dashes at distance.
  const step = 32; // 16 pickets per 1.6 m repeat (~10 cm spacing)
  for (let x = 12; x < W; x += step) {
    g.fillStyle = '#141518';
    g.fillRect(x, 0, 9, H);
    // Subtle metallic highlight edge so pickets stay readable at night & against dark trees
    g.fillStyle = '#2d3038';
    g.fillRect(x + 2, 0, 2, H);
    // Small gold collar finial right under the top rail
    g.fillStyle = '#F1B82D';
    g.fillRect(x - 1, 4, 11, 10);
  }
  // Thin secondary upper rail bar tying pickets together
  g.fillStyle = '#141518';
  g.fillRect(0, 14, W, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  railTex = t;
  return t;
}

export function disposeWallTextures() {
  boardAtlas?.dispose();
  railTex?.dispose();
  boardAtlas = railTex = null;
}

/**
 * Build wall meshes. `isRailing(x, z, outX, outZ)` decides per segment whether the wall should be
 * a see-through railing (landmark behind it) or a solid board.
 * Returns { group, gateGroup, leadGroup } — gateGroup is shown once the lead-in gate closes,
 * leadGroup only while the lead-in is active.
 */
export function buildWallMeshes(lines, { isNight = false, isRailing = () => false } = {}) {
  const group = new THREE.Group();
  group.name = 'TrackWalls';
  const gateGroup = new THREE.Group();
  gateGroup.name = 'TrackWallsGate';
  gateGroup.userData.noMerge = true;
  gateGroup.visible = false;
  group.add(gateGroup);
  const leadGroup = new THREE.Group();
  leadGroup.name = 'TrackWallsLeadIn';
  leadGroup.userData.noMerge = true;
  group.add(leadGroup);

  const rows = BOARD_ROWS.length;
  const boardMat = mat(`wallBoard:${isNight}`, () =>
    new THREE.MeshStandardMaterial({
      map: boardAtlasTexture(),
      roughness: 0.55,
      emissive: isNight ? 0xffffff : 0x000000,
      emissiveMap: isNight ? boardAtlasTexture() : null,
      emissiveIntensity: isNight ? 0.55 : 0
    })
  );
  const backMat = solid(PALETTE.black, { roughness: 0.8 });
  const capMat = solid(PALETTE.gold, {
    roughness: 0.45,
    emissive: isNight ? PALETTE.gold : 0x000000,
    emissiveIntensity: isNight ? 0.3 : 0
  });
  // Smooth alpha-blended pickets (depthWrite: false) framed by opaque 3D iron rails & posts:
  // pickets never abruptly vanish into air via mipmap alpha-test cutoff at medium/far distance.
  const railMat = mat('wallRailing', () =>
    new THREE.MeshStandardMaterial({
      map: railingTexture(),
      transparent: true,
      alphaTest: 0.03,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.5
    })
  );

  const RAIL_DEPTH = 0.1;
  const BOT_RAIL_H = 0.13;
  const TOP_RAIL_Y0 = WALL_H - 0.11;

  let panelCounter = 0;
  for (const L of lines) {
    const target = L.lead ? leadGroup : L.gate ? gateGroup : group;
    const railOnly = !!L.lead; // the Tiger Walk / 8th St lead-in is fenced with see-through railings
    const B = { pos: [], uv: [], back: [], cap: [], rail: [], railUv: [] };
    const pts = L.pts;
    let segInPanel = 0;
    let row = hashRow(panelCounter++, rows);
    let railU = 0;
    let inRailRun = false;
    let distSincePost = 0;
    let lastRailEnd = null;
    let lastRailNormal = null;
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.05) continue;
      // inward normal (toward the road)
      const s = segNormal(a, b, L);
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      // order the endpoints so a quad's own normal (-dz, dx) faces the road
      const faces = -(b.z - a.z) * s[0] + (b.x - a.x) * s[1] >= 0;
      const fa = faces ? a : b, fb = faces ? b : a;
      if (railOnly || isRailing(mx, mz, -s[0], -s[1])) {
        // 1. Opaque 3D bottom plinth rail (never disappears at any distance or grazing angle)
        quad(B.back, fa, fb, 0, BOT_RAIL_H);
        quad(B.back, fb, fa, 0, BOT_RAIL_H, s, RAIL_DEPTH);
        capQuad(B.back, fa, fb, BOT_RAIL_H, s, RAIL_DEPTH, 0);
        // 2. Opaque 3D top iron rail + gold trim cap (continuous solid line to the horizon)
        quad(B.back, fa, fb, TOP_RAIL_Y0, WALL_H);
        quad(B.back, fb, fa, TOP_RAIL_Y0, WALL_H, s, RAIL_DEPTH);
        capQuadDown(B.back, fa, fb, TOP_RAIL_Y0, s, RAIL_DEPTH);
        capQuad(B.cap, fa, fb, WALL_H, s, RAIL_DEPTH + 0.02, 0.02);
        // 3. Solid 3D vertical iron posts at run start and every ~4 m (hides curve joints too)
        if (!inRailRun || distSincePost >= 3.8) {
          railPost(B.back, B.cap, a.x - s[0] * (RAIL_DEPTH * 0.5), a.z - s[1] * (RAIL_DEPTH * 0.5), WALL_H);
          distSincePost = 0;
        }
        inRailRun = true;
        distSincePost += len;
        lastRailEnd = b;
        lastRailNormal = s;
        // 4. Anti-aliased wrought-iron picket panel centered inside the 3D iron frame
        quad(B.rail, fa, fb, BOT_RAIL_H - 0.01, TOP_RAIL_Y0 + 0.01, s, RAIL_DEPTH * 0.5);
        B.railUv.push(railU, 0, railU + len / 1.6, 0, railU + len / 1.6, 1, railU, 1);
        railU += len / 1.6;
        segInPanel = 0;
        continue;
      }
      if (inRailRun && lastRailEnd && lastRailNormal) {
        railPost(B.back, B.cap, lastRailEnd.x - lastRailNormal[0] * (RAIL_DEPTH * 0.5), lastRailEnd.z - lastRailNormal[1] * (RAIL_DEPTH * 0.5), WALL_H);
        inRailRun = false;
        distSincePost = 0;
      }
      const u0 = segInPanel / PANEL_LEN_SEGS;
      const u1 = (segInPanel + 1) / PANEL_LEN_SEGS;
      const v0 = 1 - (row + 1) / rows, v1 = 1 - row / rows;
      // front face (road side) — vertices ordered so the face normal points at the road
      quad(B.pos, fa, fb, 0, WALL_H);
      // reversed quads (road on the line's right) mirror the panel's u range so text reads correctly
      if (faces) B.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      else B.uv.push(1 - u1, v0, 1 - u0, v0, 1 - u0, v1, 1 - u1, v1);
      // black back panel 12 cm behind the board, facing away from the road
      quad(B.back, fb, fa, 0, WALL_H, s, 0.12);
      // gold cap strip on top
      capQuad(B.cap, fa, fb, WALL_H, s, 0.16);
      if (++segInPanel >= PANEL_LEN_SEGS) {
        segInPanel = 0;
        row = hashRow(panelCounter++, rows);
      }
    }
    if (inRailRun && lastRailEnd && lastRailNormal && distSincePost > 0.6) {
      railPost(B.back, B.cap, lastRailEnd.x - lastRailNormal[0] * (RAIL_DEPTH * 0.5), lastRailEnd.z - lastRailNormal[1] * (RAIL_DEPTH * 0.5), WALL_H);
    }
    addMesh(target, B.pos, B.uv, boardMat, true);
    addMesh(target, B.back, null, backMat, true);
    addMesh(target, B.cap, null, capMat, false);
    addMesh(target, B.rail, B.railUv, railMat, false);
  }
  return { group, gateGroup, leadGroup };
}

function hashRow(i, rows) {
  // deterministic, avoids the same board twice in a row
  return ((i * 7 + (i >> 2) * 3) % rows + rows) % rows;
}

function segNormal(a, b, L) {
  // normal pointing toward the road; L.inward is not stored per point, so infer from side
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  let nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
  if (L.towardRoad) {
    if (nx * L.towardRoad[0] + nz * L.towardRoad[1] < 0) { nx = -nx; nz = -nz; }
    return [nx, nz];
  }
  // Frames run forward and right = (-t.z, t.x), which equals this segment normal. The left wall
  // (side -1) has the road on its +right side, so its normal already faces the road; the right
  // wall's must be flipped.
  if (L.side > 0) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

function quad(arr, a, b, y0, y1, n, off = 0) {
  const ox = n ? -n[0] * off : 0, oz = n ? -n[1] * off : 0;
  arr.push(
    a.x + ox, y0, a.z + oz,
    b.x + ox, y0, b.z + oz,
    b.x + ox, y1, b.z + oz,
    a.x + ox, y1, a.z + oz
  );
}

function capQuad(arr, a, b, y, n, depth, inset = 0.03) {
  const ix = n[0] * inset, iz = n[1] * inset;
  const ox = -n[0] * depth, oz = -n[1] * depth;
  const p = [a.x + ix, a.z + iz, a.x + ox, a.z + oz, b.x + ox, b.z + oz, b.x + ix, b.z + iz];
  // normal.y of (p1-p0) x (p2-p0) = dz1*dx2 - dx1*dz2 ; must be > 0 (facing up)
  const ny = (p[3] - p[1]) * (p[4] - p[0]) - (p[2] - p[0]) * (p[5] - p[1]);
  if (ny >= 0) arr.push(p[0], y, p[1], p[2], y, p[3], p[4], y, p[5], p[6], y, p[7]);
  else arr.push(p[6], y, p[7], p[4], y, p[5], p[2], y, p[3], p[0], y, p[1]);
}

function capQuadDown(arr, a, b, y, n, depth) {
  const ox = -n[0] * depth, oz = -n[1] * depth;
  const p = [a.x, a.z, a.x + ox, a.z + oz, b.x + ox, b.z + oz, b.x, b.z];
  const ny = (p[3] - p[1]) * (p[4] - p[0]) - (p[2] - p[0]) * (p[5] - p[1]);
  // facing down (-Y): opposite winding from capQuad
  if (ny <= 0) arr.push(p[0], y, p[1], p[2], y, p[3], p[4], y, p[5], p[6], y, p[7]);
  else arr.push(p[6], y, p[7], p[4], y, p[5], p[2], y, p[3], p[0], y, p[1]);
}

function pushBox(arr, cx, cz, hw, y0, y1) {
  const x0 = cx - hw, x1 = cx + hw, z0 = cz - hw, z1 = cz + hw;
  // +Z, -Z, +X, -X, +Y (all CCW outward)
  arr.push(
    x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1,
    x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0,
    x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1,
    x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0,
    x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0
  );
}

function railPost(backArr, capArr, cx, cz, h) {
  pushBox(backArr, cx, cz, 0.06, 0, h);
  pushBox(capArr, cx, cz, 0.075, h, h + 0.045);
}

function addMesh(parent, pos, uv, material, castShadow) {
  if (!pos.length) return;
  const quads = pos.length / 12;
  const idx = [];
  for (let q = 0; q < quads; q++) {
    const v = q * 4;
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
}
