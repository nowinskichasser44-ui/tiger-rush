import * as THREE from 'three';
import { toWorld, closestPointOnSegment2D } from './geo.js';
import {
  PALETTE,
  mat,
  brickPaverTexture,
  asphaltTexture,
  turfTexture,
  curbTexture,
  checkerTexture,
  leadInTexture,
  solid,
  applyWindSway
} from './style.js';
import { WALL_GAP, endBox, buildWallLines, createWallCollider, buildWallMeshes } from './walls.js';

export const ROAD_WIDTH = 14.0; // v0.6: was 11 m
export const HALF_ROAD_WIDTH = ROAD_WIDTH / 2;
export const CURB_W = 0.45;
const CURB_H = 0.18;
const FRAME_SPACING = 2.0;
const CORNER_BUFFER_EXTRA = 3.0; // +3 m outer runoff on sharp asphalt city corners
const CORRIDOR_MARGIN = CURB_W + WALL_GAP + 1.45; // curb + wall line + wall thickness + clean building setback
export const LEAD_HALF = 6.0; // lap-1 lead-in (Tiger Walk) half width

function makeFrames(points2D, closed) {
  const curve = new THREE.CatmullRomCurve3(
    points2D.map(([x, y]) => toWorld(x, y)),
    closed,
    'centripetal',
    0.5
  );
  const totalLength = curve.getLength();
  const n = Math.max(16, Math.round(totalLength / FRAME_SPACING));
  const pts = curve.getSpacedPoints(n);
  if (closed) pts.pop();
  const count = pts.length;
  const frames = pts.map((pos, i) => {
    const a = pts[closed ? (i - 1 + count) % count : Math.max(0, i - 1)];
    const b = pts[closed ? (i + 1) % count : Math.min(count - 1, i + 1)];
    const tangent = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
    return {
      pos,
      tangent,
      right: new THREE.Vector3(-tangent.z, 0, tangent.x),
      arcLen: (i / n) * totalLength,
      index: i,
      leftOffset: -HALF_ROAD_WIDTH,
      rightOffset: HALF_ROAD_WIDTH,
      outerBarrierSide: 0, // -1 left, +1 right (sharp asphalt corners)
      innerBarrierSide: 0  // -1 left, +1 right (tight campus brick corners like MU)
    };
  });
  return { frames, totalLength };
}

/**
 * Geometry-driven corner treatments (zero hardcoded track coordinates):
 * - Tight asphalt city corners (radius < ~10.5 m): +3 m outer widening + red/white outer barrier.
 * - Tight campus brick corners (radius < ~8.5 m, e.g. Memorial Union bend): inner curve barrier wall.
 */
function applyCornerTreatments(frames, closed) {
  const n = frames.length;
  const leftExtra = new Float32Array(n);
  const rightExtra = new Float32Array(n);
  const span = 3; // ~12 m chord

  for (let i = 0; i < n; i++) {
    if (!closed && (i < span || i >= n - span)) continue;
    const prev = frames[closed ? (i - span + n) % n : i - span];
    const next = frames[closed ? (i + span) % n : i + span];
    const dot = Math.max(-1, Math.min(1, prev.tangent.x * next.tangent.x + prev.tangent.z * next.tangent.z));
    const angle = Math.acos(dot);
    const cross = prev.tangent.x * next.tangent.z - prev.tangent.z * next.tangent.x;
    const outSide = cross > 0 ? -1 : 1;

    if (frames[i].surface === 'asphalt' && angle >= 0.58) {
      const radiusFrames = 7;
      for (let k = -radiusFrames; k <= radiusFrames; k++) {
        const idx = closed ? (i + k + n) % n : i + k;
        if (idx < 0 || idx >= n) continue;
        const w = 0.5 * (1 + Math.cos((Math.PI * k) / (radiusFrames + 1)));
        const extra = CORNER_BUFFER_EXTRA * w;
        if (outSide < 0) leftExtra[idx] = Math.max(leftExtra[idx], extra);
        else rightExtra[idx] = Math.max(rightExtra[idx], extra);
      }
    } else if (frames[i].surface === 'brick' && angle >= 0.72) {
      // Mark tight campus brick bend (e.g. MU bend) for data-driven inner protective wall
      const inSide = -outSide;
      for (let k = -4; k <= 4; k++) {
        const idx = closed ? (i + k + n) % n : i + k;
        if (idx < 0 || idx >= n) continue;
        if (frames[idx].surface === 'brick') frames[idx].innerBarrierSide = inSide;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    if (leftExtra[i] > 0.05) {
      frames[i].leftOffset = -(HALF_ROAD_WIDTH + leftExtra[i]);
      if (leftExtra[i] > 0.6) frames[i].outerBarrierSide = -1;
    }
    if (rightExtra[i] > 0.05) {
      frames[i].rightOffset = HALF_ROAD_WIDTH + rightExtra[i];
      if (rightExtra[i] > 0.6) frames[i].outerBarrierSide = 1;
    }
  }
}

/** Flat strip using per-frame or constant lateral offsets for frames[i0..i1]. */
function strip(frames, i0, i1, getO0, getO1, y, closed, totalLength, vScale = 4) {
  const pos = [];
  const uv = [];
  const idx = [];
  const n = frames.length;
  let k = 0;
  let prevLx = null, prevLz = null, prevRx = null, prevRz = null;

  for (let i = i0; i <= i1; i++) {
    const f = frames[closed ? i % n : Math.min(i, n - 1)];
    const s = i >= n && closed ? totalLength + (i - n) * FRAME_SPACING : f.arcLen;
    const o0 = typeof getO0 === 'function' ? getO0(f) : getO0;
    const o1 = typeof getO1 === 'function' ? getO1(f) : getO1;

    let lx = f.pos.x + f.right.x * o0;
    let lz = f.pos.z + f.right.z * o0;
    let rx = f.pos.x + f.right.x * o1;
    let rz = f.pos.z + f.right.z * o1;

    // Prevent inner-edge swallowtail foldback on turns tighter than halfWidth
    if (prevLx !== null) {
      if ((lx - prevLx) * f.tangent.x + (lz - prevLz) * f.tangent.z < 0) {
        lx = prevLx;
        lz = prevLz;
      }
      if ((rx - prevRx) * f.tangent.x + (rz - prevRz) * f.tangent.z < 0) {
        rx = prevRx;
        rz = prevRz;
      }
    }
    prevLx = lx; prevLz = lz; prevRx = rx; prevRz = rz;

    pos.push(lx, y, lz, rx, y, rz);
    uv.push(0, s / vScale, 1, s / vScale);
    if (i < i1) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); // CCW seen from +Y
    k += 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Raised diagonal-striped curb ribbon built as continuous mitered polylines.
 * Uses non-adjacent leg checks (so tight curves never falsely drop their own curbs)
 * and matches `strip()`'s foldback suppression so inner bends stay gap-free without
 * bowtie or X-shaped self-intersections.
 */
function curb(frames, sideSign, closed, skip) {
  const pos = [];
  const uv = [];
  const idx = [];
  const n = frames.length;
  // Side-aware road clearance: rejects any curb vertex encroaching into ANY road segment
  // other than the two segments immediately touching frame `ownIdx` itself.
  // - Never falsely rejects outer curves (vertex is >= edge away from all segments).
  // - Immediately rejects inner-apex vertices on ultra-tight bends (R < halfWidth) that
  //   would protrude across the exit lane and form an X-spike on the road.
  const segCountAll = closed ? n : n - 1;
  const isClearOfRoad = (wx, wz, ownIdx, ownEdge, margin = -0.12) => {
    for (let j = 0; j < segCountAll; j++) {
      if (j === ownIdx || (j + 1) % n === ownIdx) continue;
      const fa = frames[j];
      const fb = frames[(j + 1) % n];
      const r = closestPointOnSegment2D(wx, wz, fa.pos.x, fa.pos.z, fb.pos.x, fb.pos.z);
      const lat = (wx - r.cx) * fa.right.x + (wz - r.cy) * fa.right.z;
      let edge = lat < 0 ? -fa.leftOffset : fa.rightOffset;
      let di = Math.abs(j - ownIdx);
      if (closed) di = Math.min(di, n - di);
      if (di <= 8) edge = Math.min(edge, ownEdge);
      const lim = edge + margin;
      if (r.distSq < lim * lim) return false;
    }
    return true;
  };

  // 1. Collect contiguous non-skipped frame runs (rotating closed tracks to a skip break if one exists)
  let order;
  let fullLoop = false;
  if (closed) {
    const firstSkip = frames.findIndex((f) => skip(f));
    if (firstSkip < 0) {
      order = frames;
      fullLoop = true;
    } else {
      order = frames.slice(firstSkip).concat(frames.slice(0, firstSkip));
    }
  } else {
    order = frames;
  }

  const runs = [];
  let curRun = [];
  for (const f of order) {
    if (skip(f)) {
      if (curRun.length >= 2) runs.push({ frames: curRun, loop: false });
      curRun = [];
    } else {
      curRun.push(f);
    }
  }
  if (curRun.length >= 2) runs.push({ frames: curRun, loop: fullLoop });

  let v = 0;
  for (const run of runs) {
    // 2. Build forward-progress, road-clear inner edge vertices (matches wall geometry on tight bends)
    const verts = [];
    let cumArc = 0;
    for (let k = 0; k < run.frames.length; k++) {
      const f = run.frames[k];
      const innerOff = sideSign < 0 ? f.leftOffset : f.rightOffset;
      const ownEdge = Math.abs(innerOff);
      const ix = f.pos.x + f.right.x * innerOff;
      const iz = f.pos.z + f.right.z * innerOff;

      if (!isClearOfRoad(ix, iz, f.index, ownEdge)) continue;

      if (verts.length > 0) {
        const prev = verts[verts.length - 1];
        const dx = ix - prev.ix;
        const dz = iz - prev.iz;
        const step = Math.hypot(dx, dz);
        if (step < 0.15) continue;
        // Drop inner-apex foldback points that step backwards against track tangent
        if (dx * f.tangent.x + dz * f.tangent.z <= 0.15) continue;
        cumArc += step;
      }
      verts.push({ ix, iz, ox: ix, oz: iz, arc: cumArc, rx: f.right.x, rz: f.right.z });
    }
    const m = verts.length;
    if (m < 2) continue;

    // 3. Compute smooth mitered outward normals for outer edge of curb
    const segCount = run.loop ? m : m - 1;
    const segN = new Array(segCount);
    for (let k = 0; k < segCount; k++) {
      const a = verts[k];
      const b = verts[(k + 1) % m];
      const dx = b.ix - a.ix;
      const dz = b.iz - a.iz;
      const len = Math.hypot(dx, dz) || 1;
      // Outward unit normal: +right for sideSign=+1, -right for sideSign=-1
      segN[k] = [(-sideSign * dz) / len, (sideSign * dx) / len];
    }

    for (let k = 0; k < m; k++) {
      let nx, nz;
      if (run.loop) {
        const nPrev = segN[(k - 1 + segCount) % segCount];
        const nNext = segN[k];
        nx = nPrev[0] + nNext[0];
        nz = nPrev[1] + nNext[1];
        const ml = Math.hypot(nx, nz);
        if (ml > 1e-4) {
          nx /= ml;
          nz /= ml;
          const miter = Math.min(1.45, 1 / Math.max(0.65, nx * nNext[0] + nz * nNext[1]));
          nx *= CURB_W * miter;
          nz *= CURB_W * miter;
        } else {
          nx = nNext[0] * CURB_W;
          nz = nNext[1] * CURB_W;
        }
      } else if (k === 0) {
        nx = segN[0][0] * CURB_W;
        nz = segN[0][1] * CURB_W;
      } else if (k === m - 1) {
        nx = segN[segCount - 1][0] * CURB_W;
        nz = segN[segCount - 1][1] * CURB_W;
      } else {
        const nPrev = segN[k - 1];
        const nNext = segN[k];
        nx = nPrev[0] + nNext[0];
        nz = nPrev[1] + nNext[1];
        const ml = Math.hypot(nx, nz);
        if (ml > 1e-4) {
          nx /= ml;
          nz /= ml;
          const miter = Math.min(1.45, 1 / Math.max(0.65, nx * nNext[0] + nz * nNext[1]));
          nx *= CURB_W * miter;
          nz *= CURB_W * miter;
        } else {
          nx = nNext[0] * CURB_W;
          nz = nNext[1] * CURB_W;
        }
      }
      verts[k].ox = verts[k].ix + nx;
      verts[k].oz = verts[k].iz + nz;
    }

    // 4. Prevent outer-edge twist/bowtie on ultra-tight inner corners
    for (let k = 0; k < segCount; k++) {
      const a = verts[k];
      const b = verts[(k + 1) % m];
      const idX = b.ix - a.ix, idZ = b.iz - a.iz;
      const odX = b.ox - a.ox, odZ = b.oz - a.oz;
      if (odX * idX + odZ * idZ < 0) {
        const mx = (a.ox + b.ox) * 0.5;
        const mz = (a.oz + b.oz) * 0.5;
        a.ox = b.ox = mx;
        a.oz = b.oz = mz;
      }
    }

    // 5. Emit closed 3D curb box segments with verified CCW outward normals (+Y top, -right left, +right right)
    const loopCloseLen = run.loop ? Math.hypot(verts[0].ix - verts[m - 1].ix, verts[0].iz - verts[m - 1].iz) : 0;
    for (let k = 0; k < segCount; k++) {
      const a = verts[k];
      const b = verts[(k + 1) % m];
      if (Math.hypot(b.ix - a.ix, b.iz - a.iz) < 0.05) continue;

      // Order left-to-right across the curb: left side (sideSign < 0) has outer on left (0) and inner on right (1)
      const a0x = sideSign < 0 ? a.ox : a.ix, a0z = sideSign < 0 ? a.oz : a.iz;
      const a1x = sideSign < 0 ? a.ix : a.ox, a1z = sideSign < 0 ? a.iz : a.oz;
      const b0x = sideSign < 0 ? b.ox : b.ix, b0z = sideSign < 0 ? b.oz : b.iz;
      const b1x = sideSign < 0 ? b.ix : b.ox, b1z = sideSign < 0 ? b.iz : b.oz;

      pos.push(
        a0x, 0, a0z,      a1x, 0, a1z,      b1x, 0, b1z,      b0x, 0, b0z,
        a0x, CURB_H, a0z, a1x, CURB_H, a1z, b1x, CURB_H, b1z, b0x, CURB_H, b0z
      );

      const v0 = a.arc / 2.2;
      const v1 = (k === m - 1 && run.loop ? a.arc + loopCloseLen : b.arc) / 2.2;
      uv.push(0, v0, 1, v0, 1, v1, 0, v1, 0, v0, 1, v0, 1, v1, 0, v1);

      idx.push(
        v + 4, v + 5, v + 7, v + 5, v + 6, v + 7, // top (+Y)
        v + 0, v + 4, v + 3, v + 4, v + 7, v + 3, // left face (-right)
        v + 1, v + 2, v + 5, v + 2, v + 6, v + 5  // right face (+right)
      );
      v += 8;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Build 2D map-space (x, y) corridor quads for polygon-clipping subtraction from buildings.
 * Covers [leftOffset - CORRIDOR_MARGIN, rightOffset + CORRIDOR_MARGIN] along every segment.
 */
function buildCorridorQuads(frames, closed, leadFrames) {
  const quads = [];
  const addQuad = (a, b, loA, roA, loB, roB) => {
    // Extend segment endpoints slightly by 0.4 m so adjacent quads overlap seamlessly
    const tx = b.pos.x - a.pos.x;
    const tz = b.pos.z - a.pos.z;
    const len = Math.hypot(tx, tz) || 1;
    const ex = (tx / len) * 0.45;
    const ez = (tz / len) * 0.45;

    const p0x = a.pos.x - ex + a.right.x * loA, p0y = -(a.pos.z - ez + a.right.z * loA);
    const p1x = a.pos.x - ex + a.right.x * roA, p1y = -(a.pos.z - ez + a.right.z * roA);
    const p2x = b.pos.x + ex + b.right.x * roB, p2y = -(b.pos.z + ez + b.right.z * roB);
    const p3x = b.pos.x + ex + b.right.x * loB, p3y = -(b.pos.z + ez + b.right.z * loB);

    const minX = Math.min(p0x, p1x, p2x, p3x);
    const maxX = Math.max(p0x, p1x, p2x, p3x);
    const minY = Math.min(p0y, p1y, p2y, p3y);
    const maxY = Math.max(p0y, p1y, p2y, p3y);

    quads.push({
      bbox: { minX, maxX, minY, maxY },
      poly: [[[p0x, p0y], [p1x, p1y], [p2x, p2y], [p3x, p3y], [p0x, p0y]]]
    });
  };

  const n = frames.length;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = frames[i];
    const b = frames[(i + 1) % n];
    addQuad(
      a, b,
      a.leftOffset - CORRIDOR_MARGIN, a.rightOffset + CORRIDOR_MARGIN,
      b.leftOffset - CORRIDOR_MARGIN, b.rightOffset + CORRIDOR_MARGIN
    );
  }

  if (leadFrames && leadFrames.length >= 2) {
    for (let i = 0; i < leadFrames.length - 1; i++) {
      addQuad(leadFrames[i], leadFrames[i + 1], -(LEAD_HALF + 2.2), LEAD_HALF + 2.2, -(LEAD_HALF + 2.2), LEAD_HALF + 2.2);
    }
  }

  return quads;
}

function flagPair(frame, halfSpan, isNight) {
  const g = new THREE.Group();
  const pole = new THREE.CylinderGeometry(0.08, 0.1, 4.8, 6);
  pole.translate(0, 2.4, 0);
  // Subdivided pennant geometry so GPU wind-wave ripples smoothly from hoist to tip
  const flag = new THREE.PlaneGeometry(1.7, 1.0, 4, 1);
  const pos = flag.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + 0.85; // 0 at pole .. 1.7 at tip
    const taper = 1 - x / 1.7;
    pos.setXYZ(i, x + 0.08, 4.2 + pos.getY(i) * taper, 0);
  }
  flag.computeVertexNormals();
  const black = solid(PALETTE.ironBlack, { roughness: 0.6 });
  const gold = mat(`cpFlagWind:${isNight}`, () =>
    applyWindSway(
      new THREE.MeshStandardMaterial({
        color: PALETTE.gold,
        side: THREE.DoubleSide,
        roughness: 0.55,
        emissive: isNight ? PALETTE.gold : 0x000000,
        emissiveIntensity: isNight ? 0.35 : 0
      }),
      { sway: 0.16, freq: 2.8, maxDist: 86, minDist: 38, mode: 'flag' }
    )
  );
  for (const s of [-1, 1]) {
    const o = halfSpan * s;
    const p = new THREE.Mesh(pole, black);
    const f = new THREE.Mesh(flag, gold);
    for (const m of [p, f]) {
      m.position.set(frame.pos.x + frame.right.x * o, 0, frame.pos.z + frame.right.z * o);
      m.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z) + Math.PI / 2;
      m.castShadow = true;
    }
    g.add(p, f);
  }
  return g;
}

function startGantry(frame, isNight) {
  const g = new THREE.Group();
  g.position.copy(frame.pos);
  g.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);
  const black = solid(PALETTE.black, { roughness: 0.5 });
  const span = HALF_ROAD_WIDTH + CURB_W + WALL_GAP + 0.75; // legs stand just behind the walls
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.2, 0.7), black);
    leg.position.set(s * span, 3.6, 0);
    g.add(leg);
  }
  const checkerMat = mat(`checkerBeam:${isNight}`, () =>
    new THREE.MeshStandardMaterial({
      map: checkerTexture(),
      emissive: isNight ? PALETTE.gold : 0x000000,
      emissiveIntensity: isNight ? 0.3 : 0
    })
  );
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(span * 2 + 0.7, 1.6, 0.6),
    [black, black, black, black, checkerMat, checkerMat]
  );
  beam.position.y = 7.0;
  g.add(beam);
  const lineMat = mat(`checkerLine:${isNight}`, () =>
    new THREE.MeshStandardMaterial({
      map: checkerTexture(),
      roughness: 0.8,
      emissive: isNight ? PALETTE.gold : 0x000000,
      emissiveIntensity: isNight ? 0.25 : 0
    })
  );
  const line = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 1.6), lineMat);
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.12;
  g.add(line);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function startGridBoxes(frame) {
  const grid = new THREE.Group();
  const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);
  const boxMat = mat('startGridMat', () =>
    new THREE.MeshBasicMaterial({ color: PALETTE.whiteTrim, side: THREE.DoubleSide })
  );
  for (const s of [-1, 1]) {
    const box = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.72, 4, 1), boxMat);
    box.rotation.set(-Math.PI / 2, 0, Math.PI / 4 - yaw);
    const back = s > 0 ? 3.0 : 0.0;
    box.position.set(
      frame.pos.x + frame.right.x * 2.2 * s - frame.tangent.x * back,
      0.11,
      frame.pos.z + frame.right.z * 2.2 * s - frame.tangent.z * back
    );
    grid.add(box);
  }
  return grid;
}

export function buildTrack(scene, data, { isNight = false } = {}) {
  const isClosed = data.type !== 'point_to_point';
  const line = data.game_centerline || data.centerline;
  const surfaces = Array.isArray(data.surface_labels) ? data.surface_labels : line.map(() => 'brick');
  const { frames, totalLength } = makeFrames(line, isClosed);
  const n = frames.length;

  frames.forEach((f, i) => {
    const si = isClosed
      ? Math.round((i / n) * surfaces.length) % surfaces.length
      : Math.min(surfaces.length - 1, Math.round((i / Math.max(1, n - 1)) * (surfaces.length - 1)));
    f.surface = surfaces[si];
  });

  // Apply geometry-driven corner buffers (asphalt) & tight inner walls (brick)
  applyCornerTreatments(frames, isClosed);

  const group = new THREE.Group();
  group.name = 'Track';

  // 1. Road ribbon: shared cached materials so switching tracks leaks 0 textures
  const mats = {
    brick: mat('road:brick', () => new THREE.MeshStandardMaterial({ map: brickPaverTexture(), roughness: 0.95 })),
    asphalt: mat('road:asphalt', () => new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.9 })),
    turf: mat('road:turf', () => new THREE.MeshStandardMaterial({ map: turfTexture(), roughness: 0.96 }))
  };

  if (isClosed) {
    let start = 0;
    while (start < n && frames[start].surface === frames[(start - 1 + n) % n].surface) start++;
    if (start === n) start = 0;
    for (let k = 0; k < n; ) {
      const i0 = start + k;
      const s = frames[i0 % n].surface;
      let i1 = i0;
      while (i1 + 1 < start + n && frames[(i1 + 1) % n].surface === s) i1++;
      const m = new THREE.Mesh(
        strip(frames, i0, i1 + 1, (f) => f.leftOffset, (f) => f.rightOffset, 0.08, true, totalLength),
        mats[s] || mats.brick
      );
      m.receiveShadow = true;
      group.add(m);
      k += i1 - i0 + 1;
    }
  } else {
    for (let i0 = 0; i0 < n - 1; ) {
      const s = frames[i0].surface;
      let i1 = i0;
      while (i1 + 1 < n - 1 && frames[i1 + 1].surface === s) i1++;
      const m = new THREE.Mesh(
        strip(frames, i0, i1 + 1, (f) => f.leftOffset, (f) => f.rightOffset, 0.08, false, totalLength),
        mats[s] || mats.brick
      );
      m.receiveShadow = true;
      group.add(m);
      i0 = i1 + 1;
    }
  }

  // 2. Optional Lap 1 lead-in (Quad, Downtown) — uses cached leadInTexture (0 texture leak)
  const leadPts = data.game_lead_in || data.first_lap_lead_in;
  let lead = null;
  if (leadPts?.length >= 2) {
    lead = makeFrames(leadPts, false);
    const tex = leadInTexture();
    tex.offset.y = 0;
    const leadMat = mat('leadInMat', () =>
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    const leadMesh = new THREE.Mesh(
      strip(lead.frames, 0, lead.frames.length - 1, -LEAD_HALF, LEAD_HALF, 0.09, false, lead.totalLength, 9),
      leadMat
    );
    lead.mesh = leadMesh;
    leadMesh.userData.noMerge = true;
    lead.tex = tex;
    group.add(leadMesh);
    group.add(startGridBoxes(lead.frames[Math.min(2, lead.frames.length - 1)]));
  } else {
    group.add(startGridBoxes(frames[Math.min(2, frames.length - 1)]));
  }

  // 3. Nearest frame query (computes continuous sub-frame arcLen so jumps & progress never stair-step)
  function getNearestTrackFrame(wx, wz) {
    let best = Infinity;
    let bi = 0;
    let bx = 0;
    let bz = 0;
    const segCount = isClosed ? n : n - 1;
    for (let i = 0; i < segCount; i++) {
      const a = frames[i].pos;
      const b = frames[(i + 1) % n].pos;
      const r = closestPointOnSegment2D(wx, wz, a.x, a.z, b.x, b.z);
      if (r.distSq < best) {
        best = r.distSq;
        bi = i;
        bx = r.cx;
        bz = r.cy;
      }
    }
    const fa = frames[bi];
    const fb = frames[(bi + 1) % n];
    const sdx = fb.pos.x - fa.pos.x;
    const sdz = fb.pos.z - fa.pos.z;
    const segLenSq = sdx * sdx + sdz * sdz;
    const segT = segLenSq > 1e-6 ? Math.max(0, Math.min(1, ((bx - fa.pos.x) * sdx + (bz - fa.pos.z) * sdz) / segLenSq)) : 0;
    const contArcLen = fa.arcLen + segT * Math.sqrt(segLenSq);
    return {
      index: bi,
      point: new THREE.Vector3(bx, 0, bz),
      tangent: fa.tangent,
      frame: fa,
      arcLen: contArcLen,
      dist: Math.sqrt(best)
    };
  }

  // 4. Yellow + black diagonal striped curbs (non-crossing, cached material)
  const mergeAt = lead ? lead.frames[lead.frames.length - 1].pos : null;
  const mergeGap = data.lead_merge_gap_m || 16;

  let openLeftMerge = false;
  let openRightMerge = false;
  if (mergeAt && lead) {
    const mf = getNearestTrackFrame(mergeAt.x, mergeAt.z).frame;
    const tailCount = Math.min(6, lead.frames.length);
    for (let k = lead.frames.length - tailCount; k < lead.frames.length; k++) {
      const lp = lead.frames[k].pos;
      const sideDot = (lp.x - mf.pos.x) * mf.right.x + (lp.z - mf.pos.z) * mf.right.z;
      if (sideDot < -1.0) openLeftMerge = true;
      if (sideDot > 1.0) openRightMerge = true;
    }
    if (!openLeftMerge && !openRightMerge) openLeftMerge = true;
  }

  const curbMat = mat(`curbMat:${isNight}`, () =>
    new THREE.MeshStandardMaterial({
      map: curbTexture(),
      roughness: 0.6,
      emissive: isNight ? PALETTE.gold : 0x000000,
      emissiveIntensity: isNight ? 0.3 : 0
    })
  );

  const isLeftMerge = (f) => openLeftMerge && mergeAt && f.pos.distanceTo(mergeAt) < mergeGap;
  const isRightMerge = (f) => openRightMerge && mergeAt && f.pos.distanceTo(mergeAt) < mergeGap;
  const leftSkip = (f) => f.surface === 'turf' || isLeftMerge(f);
  const rightSkip = (f) => f.surface === 'turf' || isRightMerge(f);

  group.add(new THREE.Mesh(curb(frames, -1, isClosed, leftSkip), curbMat));
  group.add(new THREE.Mesh(curb(frames, 1, isClosed, rightSkip), curbMat));

  // Gate curbs across the Lap-1 lead-in merge: hidden while lead-in is open, shown on Laps 2+
  // alongside TrackWallsGate so the solid curb closes seamlessly with zero 32 m gap.
  const gateCurbGroup = new THREE.Group();
  gateCurbGroup.name = 'TrackCurbGate';
  gateCurbGroup.userData.noMerge = true;
  gateCurbGroup.visible = false;
  if (lead) {
    const keepMergeSpan = (isMerge) => (f) => {
      if (f.surface === 'turf') return true;
      const i = f.index;
      const prev = frames[isClosed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const next = frames[isClosed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      return !(isMerge(f) || isMerge(prev) || isMerge(next));
    };
    if (openLeftMerge) gateCurbGroup.add(new THREE.Mesh(curb(frames, -1, isClosed, keepMergeSpan(isLeftMerge)), curbMat));
    if (openRightMerge) gateCurbGroup.add(new THREE.Mesh(curb(frames, 1, isClosed, keepMergeSpan(isRightMerge)), curbMat));
    group.add(gateCurbGroup);
  }

  // Continuous trackside walls (v0.6). Where the lap-1 lead-in crosses the wall line the wall
  // is a gate: open during the lead-in, closed afterwards so the infield is never a shortcut.
  // lead-in segments that already run on the main road don't open any wall
  const offRoadLead = lead
    ? lead.frames.map((f) => {
        const r = getNearestTrackFrame(f.pos.x, f.pos.z);
        return r.dist > Math.max(-r.frame.leftOffset, r.frame.rightOffset) - 1.0;
      })
    : [];
  const leadDist = (x, z) => {
    if (!lead) return Infinity;
    let best = Infinity;
    const lf = lead.frames;
    for (let i = 0; i < lf.length - 1; i++) {
      if (!offRoadLead[i] && !offRoadLead[i + 1]) continue;
      const r = closestPointOnSegment2D(x, z, lf[i].pos.x, lf[i].pos.z, lf[i + 1].pos.x, lf[i + 1].pos.z);
      if (r.distSq < best) best = r.distSq;
    }
    return Math.sqrt(best);
  };
  const nearestMain = (x, z) => getNearestTrackFrame(x, z);
  const gateTest = () => (f, x, z) => !!lead && leadDist(x, z) < LEAD_HALF + 1.2;
  const wallLines = buildWallLines({
    frames,
    closed: isClosed,
    curbW: CURB_W,
    nearest: nearestMain,
    gateLeft: gateTest(),
    gateRight: gateTest()
  });
  // Lead-in walls: only solid while the lead-in is active; never on the main road.
  if (lead) {
    const lf = lead.frames;
    for (const side of [-1, 1]) {
      const pts = [];
      const flushLead = () => {
        if (pts.length >= 2) wallLines.push({ side, gate: false, lead: true, pts: pts.splice(0) });
        else pts.length = 0;
      };
      for (const f of lf) {
        const o = side * (LEAD_HALF + WALL_GAP);
        const x = f.pos.x + f.right.x * o, z = f.pos.z + f.right.z * o;
        const r = nearestMain(x, z);
        const clear = r.dist >= Math.max(-r.frame.leftOffset, r.frame.rightOffset) + CURB_W + 2.0;
        if (clear) pts.push({ x, z });
        else flushLead();
      }
      flushLead();
    }
    // join the end of each lead-in rail to the main wall, so there is no gap beside the gate
    const solid = wallLines.filter((L) => !L.gate && !L.lead).flatMap((L) => L.pts);
    for (const L of wallLines.filter((l) => l.lead)) {
      const end = L.pts[L.pts.length - 1];
      let near = null, best = 6.5;
      for (const q of solid) {
        const d = Math.hypot(q.x - end.x, q.z - end.z);
        if (d < best && lf.every((f) => Math.hypot(f.pos.x - q.x, f.pos.z - q.z) > LEAD_HALF - 0.6)) { best = d; near = q; }
      }
      if (near && best > 0.05) L.pts.push({ ...near });
    }
    wallLines.push(...endBox(lf[0], -7, LEAD_HALF + WALL_GAP, { lead: true }));
  }
  // inward normals: lead walls face the lead centreline, all others the main road
  const walls = createWallCollider(wallLines, nearestMain, lead ? (x, z) => {
    const lf = lead.frames;
    let best = Infinity, bp = lf[0].pos;
    for (let i = 0; i < lf.length - 1; i++) {
      const r = closestPointOnSegment2D(x, z, lf[i].pos.x, lf[i].pos.z, lf[i + 1].pos.x, lf[i + 1].pos.z);
      if (r.distSq < best) { best = r.distSq; bp = { x: r.cx, z: r.cy }; }
    }
    return { frame: { pos: bp } };
  } : null);
  let wallMeshes = null;
  let leadActiveNow = false;
  function buildWalls(opts) {
    if (wallMeshes) return wallMeshes;
    wallMeshes = buildWallMeshes(wallLines, { isNight, ...opts });
    group.add(wallMeshes.group);
    setLeadInActive(leadActiveNow);
    return wallMeshes;
  }
  function setLeadInActive(active) {
    active = !!active && !!lead;
    leadActiveNow = active;
    gateCurbGroup.visible = !active;
    if (wallMeshes) {
      wallMeshes.gateGroup.visible = !active;
      wallMeshes.leadGroup.visible = active;
    }
  }
  setLeadInActive(!!lead);

  // 5. Jump launch markers on tracks with `jumps` data (e.g. Rock M)
  const jumps = Array.isArray(data.jumps) ? data.jumps : [];
  if (jumps.length) {
    const jumpTex = leadInTexture();
    const jumpMat = mat('jumpStripMat', () =>
      new THREE.MeshBasicMaterial({ map: jumpTex, transparent: true, opacity: 0.85, depthWrite: false })
    );
    for (const j of jumps) {
      const startIdx = frames.findIndex((f) => f.arcLen >= j.at_m - 12);
      const endIdx = frames.findIndex((f) => f.arcLen >= j.at_m + 6);
      if (startIdx >= 0 && endIdx > startIdx) {
        const m = new THREE.Mesh(
          strip(frames, startIdx, endIdx, -(HALF_ROAD_WIDTH - 1.4), HALF_ROAD_WIDTH - 1.4, 0.11, false, totalLength, 7),
          jumpMat
        );
        group.add(m);
      }
    }
  }

  // 6. Universal checkpoints
  const hasLeadIn = !!lead;
  const startFinishIdx = !isClosed ? data.highlights.length - 1 : hasLeadIn ? 1 : 0;

  const checkpoints = data.highlights.map((h, idx) => {
    const raw = toWorld(...(h.game_pos || h.pos));
    let frame;
    if (idx === 0 && hasLeadIn) frame = lead.frames[0];
    else if (idx === 0 && !isClosed) frame = frames[0];
    else if (idx === data.highlights.length - 1 && !isClosed) frame = frames[frames.length - 1];
    else frame = getNearestTrackFrame(raw.x, raw.z).frame;

    let visual = null;
    if (idx === startFinishIdx) {
      visual = startGantry(frame, isNight);
      group.add(visual);
    } else if (!(idx === 0 && (hasLeadIn || !isClosed))) {
      visual = flagPair(frame, HALF_ROAD_WIDTH + CURB_W + WALL_GAP + 0.6, isNight);
      group.add(visual);
    }

    return {
      n: h.n,
      index: idx,
      title: h.title,
      note: h.note,
      pos: frame.pos.clone(),
      tangent: frame.tangent.clone(),
      frameIndex: frame.index,
      triggerRadius: HALF_ROAD_WIDTH + 3.5,
      visual
    };
  });

  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.15, 0),
    mat('beaconMat', () => new THREE.MeshBasicMaterial({ color: PALETTE.goldBright }))
  );
  beacon.userData.noMerge = true;
  group.add(beacon);

  scene.add(group);

  // Corridor quads for building boolean subtraction & landmark clearance verification
  const corridorQuads = buildCorridorQuads(frames, isClosed, lead ? lead.frames : null);

  function isBoxClearOfCorridor(cx, cz, width, depth, extraMargin = 0.6) {
    const hx = width * 0.5;
    const hz = depth * 0.5;
    const samplePts = [
      [cx, cz],
      [cx - hx, cz - hz], [cx + hx, cz - hz], [cx - hx, cz + hz], [cx + hx, cz + hz],
      [cx - hx, cz], [cx + hx, cz], [cx, cz - hz], [cx, cz + hz]
    ];
    for (const [px, pz] of samplePts) {
      const near = getNearestTrackFrame(px, pz);
      const maxHalf = Math.max(Math.abs(near.frame.leftOffset), near.frame.rightOffset);
      if (near.dist < maxHalf + CURB_W + extraMargin) return false;
    }
    return true;
  }

  function sampleTrackSurface(wx, wz, leadInActive) {
    const nearest = getNearestTrackFrame(wx, wz);
    const f = nearest.frame;
    const lat = (wx - nearest.point.x) * f.right.x + (wz - nearest.point.z) * f.right.z;
    const onWidenedRoad =
      lat >= f.leftOffset - 0.3 &&
      lat <= f.rightOffset + 0.3 &&
      nearest.dist <= Math.max(-f.leftOffset, f.rightOffset) + 0.35;
    if (onWidenedRoad) return { surface: 'road', nearest };

    if (leadInActive && lead) {
      const lf = lead.frames;
      for (let i = 0; i < lf.length - 1; i++) {
        const r = closestPointOnSegment2D(wx, wz, lf[i].pos.x, lf[i].pos.z, lf[i + 1].pos.x, lf[i + 1].pos.z);
        if (r.distSq < (LEAD_HALF + 0.9) ** 2) return { surface: 'tiger_walk', nearest };
      }
    }
    return { surface: 'offtrack', nearest };
  }

  function updateTrackVisuals(t, activeIdx, leadInActive) {
    if ((!!leadInActive && !!lead) !== leadActiveNow) setLeadInActive(leadInActive);
    if (lead) {
      lead.mesh.visible = leadInActive;
      lead.tex.offset.y = -((t * 1.2) % 1);
    }
    const cp = checkpoints[activeIdx];
    beacon.visible = !!cp;
    if (cp) {
      beacon.position.set(cp.pos.x, 9.5 + Math.sin(t * 4) * 0.5, cp.pos.z);
      beacon.rotation.y = t * 2;
    }
  }

  return {
    id: data.id,
    group,
    frames,
    checkpoints,
    totalLength,
    isClosed,
    hasLeadIn,
    startFinishIdx,
    halfWidth: HALF_ROAD_WIDTH,
    leadStart: lead ? lead.frames[0].pos.clone() : frames[0].pos.clone(),
    leadYaw: lead
      ? Math.atan2(lead.frames[0].tangent.x, lead.frames[0].tangent.z)
      : Math.atan2(frames[0].tangent.x, frames[0].tangent.z),
    name: data.name_en || data.id,
    nameCn: data.name || data.id,
    line2D: line,
    leadIn2D: leadPts,
    leadFrames: lead ? lead.frames : null,
    jumps,
    barrierEdges: [],
    walls,
    wallLines,
    buildWalls,
    setLeadInActive,
    corridorQuads,
    isBoxClearOfCorridor,
    getNearestTrackFrame,
    sampleTrackSurface,
    updateTrackVisuals
  };
}

export const buildQuadTrack = buildTrack;
