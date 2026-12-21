import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import polygonClipping from 'polygon-clipping';
import {
  computeBBox,
  bboxesIntersect,
  geometryIntersectsBBox,
  getPolygonRings,
  getLineStrings,
  pointInPolygonRings,
  closestPointOnSegment2D,
  toWorld
} from './geo.js';
import { PALETTE, mat, wallMaterial, roofMaterial, solid, lawnTexture } from './style.js';
import {
  buildTrees,
  buildLampposts,
  buildChainFence,
  buildTheColumns,
  buildJesseAccents,
  buildSmokestacks,
  buildWaterTower,
  buildMizzouRecAccents,
  buildEllisLibraryAccents,
  buildMemorialUnionArch,
  buildSpeakersCircle,
  buildMemorialStadium,
  buildSkybridge,
  buildCourthouseAccents,
  buildHotelNeonSign
} from './props.js';

const BBOX_PADDING_M = 170;
const DEFAULT_HEIGHT = 10;
const FLOOR_HEIGHT_M = 3.8;
const MIN_CLIPPED_AREA_M2 = 6.0;

// Only custom-built pass-through / elevated / open-bowl landmark structures skip raw OSM extrusion.
// All other buildings overlapping the track (e.g. MU North/South, Gwynn, A.P. Green Chapel)
// have the road corridor universally carved out via polygon-clipping, then keep normal collision!
const SKIP_RAW_EXTRUDE = new Set([
  'Memorial Union Tower',
  'Faurot Field at Memorial Stadium',
  'CH-HSMB Skybridge'
]);
const LAWN_CLASSES = new Set(['park', 'grass', 'garden', 'pitch', 'recreation_ground', 'playground']);
const STRIPED_LAWNS = new Set(['Francis Quadrangle', 'Peace Park']);

function ringArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(sum) * 0.5;
}

function ringsToShape(rings) {
  if (!rings?.length || rings[0].length < 3) return null;
  const toPath = (ring, p) => {
    p.moveTo(ring[0][0], ring[0][1]);
    for (let i = 1; i < ring.length; i++) p.lineTo(ring[i][0], ring[i][1]);
    p.closePath();
    return p;
  };
  const shape = toPath(rings[0], new THREE.Shape());
  for (let h = 1; h < rings.length; h++) {
    if (rings[h].length >= 3) shape.holes.push(toPath(rings[h], new THREE.Path()));
  }
  return shape;
}

function flatRibbons(lines, width, y) {
  const half = width / 2;
  const pos = [];
  const idx = [];
  let v = 0;
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) {
      const ax = line[i][0], az = -line[i][1], bx = line[i + 1][0], bz = -line[i + 1][1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const rx = (-(bz - az) / len) * half, rz = ((bx - ax) / len) * half;
      const ex = ((bx - ax) / len) * half, ez = ((bz - az) / len) * half;
      pos.push(
        ax - rx - ex, y, az - rz - ez,
        ax + rx - ex, y, az + rz - ez,
        bx + rx + ex, y, bz + rz + ez,
        bx - rx + ex, y, bz - rz + ez
      );
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function splitExtrudeByMaterial(extrudeGeo) {
  const nonIndexed = extrudeGeo.index ? extrudeGeo.toNonIndexed() : extrudeGeo;
  const posAttr = nonIndexed.getAttribute('position');
  const normAttr = nonIndexed.getAttribute('normal');
  const uvAttr = nonIndexed.getAttribute('uv');

  const out = [
    { pos: [], norm: [], uv: [] },
    { pos: [], norm: [], uv: [] }
  ];

  for (const grp of nonIndexed.groups) {
    const bucket = out[grp.materialIndex === 0 ? 0 : 1];
    const end = grp.start + grp.count;
    for (let i = grp.start; i < end; i++) {
      bucket.pos.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      bucket.norm.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      bucket.uv.push(uvAttr.getX(i), uvAttr.getY(i));
    }
  }

  return out.map((b) => {
    if (!b.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    return g;
  });
}

function fillerKind(name, cx, cy) {
  const h = Math.abs(Math.sin(cx * 12.9898 + cy * 78.233 + (name ? name.length : 0)) * 43758.5453) % 1;
  return h < 0.55 ? 'filler_brick' : h < 0.85 ? 'filler_stone' : 'filler_grey';
}

/**
 * Universally subtract intersecting track corridor quads from a building polygon
 * using polygon-clipping. Returns an array of clean polygon ring sets.
 */
function carveBuildingCorridor(rings, bBox, corridorQuads) {
  const hits = [];
  for (const q of corridorQuads) {
    if (bboxesIntersect(bBox, q.bbox)) hits.push(q.poly);
  }
  if (!hits.length) return [rings];

  try {
    const res = polygonClipping.difference(rings, ...hits);
    if (!res || !res.length) return [];
    const cleaned = [];
    for (const poly of res) {
      if (poly.length && poly[0].length >= 4 && ringArea(poly[0]) >= MIN_CLIPPED_AREA_M2) {
        cleaned.push(poly);
      }
    }
    return cleaned;
  } catch {
    return [rings];
  }
}

export function buildCampusWorld(scene, trackData, buildingsGeo, landuseGeo, roadsGeo, track, preset = 'afternoon') {
  const line = trackData.game_centerline || trackData.centerline;
  const bbox = computeBBox(
    [...line, ...(trackData.game_lead_in || trackData.first_lap_lead_in || [])],
    BBOX_PADDING_M
  );
  const group = new THREE.Group();
  group.name = 'CampusWorld';
  const isNight = preset === 'night';
  const isAutumn = preset === 'autumn_afternoon';

  // 1. Ground
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(3200, 3200),
    solid(PALETTE.groundGrass, { roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, -0.05, -cy);
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Land use (merged by material, cached materials so 0 texture leak)
  const grassPolygons = [];
  const pavedPolygons = [];
  const quadLawnRings = [];
  const stripedLawnGeos = [];
  const plainLawnGeos = [];
  const plazaGeos = [];

  for (const f of landuseGeo.features) {
    if (!geometryIntersectsBBox(f.geometry, bbox)) continue;
    const cls = f.properties?.class;
    const name = f.properties?.name || '';
    const isLawn = LAWN_CLASSES.has(cls);
    const isPlaza = cls === 'pedestrian';
    if (!isLawn && !isPlaza) continue;
    const isStriped = isLawn && STRIPED_LAWNS.has(name);
    const y = isPlaza ? 0.03 : isStriped ? 0.025 : 0.01;

    for (const rings of getPolygonRings(f.geometry)) {
      const shape = ringsToShape(rings);
      if (!shape) continue;
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, y, 0);
      const nonIdx = geo.index ? geo.toNonIndexed() : geo;
      if (isPlaza) plazaGeos.push(nonIdx);
      else if (isStriped) stripedLawnGeos.push(nonIdx);
      else plainLawnGeos.push(nonIdx);

      const entry = { bbox: computeBBox(rings[0]), rings, name };
      (isLawn ? grassPolygons : pavedPolygons).push(entry);
      if (name === 'Francis Quadrangle') quadLawnRings.push(rings[0]);
    }
  }

  const addMergedGround = (geos, material) => {
    if (!geos.length) return;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    const m = new THREE.Mesh(merged, material);
    m.receiveShadow = true;
    group.add(m);
  };
  addMergedGround(
    plainLawnGeos,
    mat('lawnMat:plain', () => new THREE.MeshStandardMaterial({ map: lawnTexture(false), roughness: 1 }))
  );
  addMergedGround(
    stripedLawnGeos,
    mat('lawnMat:striped', () => new THREE.MeshStandardMaterial({ map: lawnTexture(true), roughness: 1 }))
  );
  addMergedGround(plazaGeos, solid(PALETTE.plaza, { roughness: 1 }));

  // 3. Reference street & footpath network
  const streets = [];
  const paths = [];
  for (const f of roadsGeo.features) {
    if (!geometryIntersectsBBox(f.geometry, bbox)) continue;
    const cls = f.properties?.class || '';
    const ls = getLineStrings(f.geometry);
    if (['primary', 'secondary', 'tertiary', 'residential', 'unclassified'].includes(cls)) streets.push(...ls);
    else if (cls !== 'service') paths.push(...ls);
  }
  if (streets.length) {
    const streetMesh = new THREE.Mesh(flatRibbons(streets, 8, 0.04), solid(PALETTE.street, { roughness: 0.95 }));
    streetMesh.receiveShadow = true;
    group.add(streetMesh);
  }
  if (paths.length) {
    const pathMesh = new THREE.Mesh(flatRibbons(paths, 2.6, 0.045), solid(PALETTE.footpath, { roughness: 1 }));
    pathMesh.receiveShadow = true;
    group.add(pathMesh);
  }

  // 4. Buildings: universally carve track corridor out of overlapping footprints,
  //    then extrude & restore full collision on the remaining geometry!
  const colliders = [];
  const roofBuckets = new Map();
  const wallBuckets = new Map();
  let buildingCount = 0;

  const landmarks = {
    jesse: null,
    mizzouRec: null,
    ellis: null,
    muTower: null,
    stadiumBBox: null,
    skybridge: null,
    courthouse: null,
    hotel: null
  };

  const corridorQuads = track.corridorQuads || [];

  for (const f of buildingsGeo.features) {
    if (!geometryIntersectsBBox(f.geometry, bbox)) continue;
    const p = f.properties || {};
    const name = p.name || '';
    const floors = p.floors || p.num_floors || 0;
    const height = p.height_m > 0 ? p.height_m : floors > 0 ? floors * FLOOR_HEIGHT_M : DEFAULT_HEIGHT;

    for (const rings of getPolygonRings(f.geometry)) {
      const b = computeBBox(rings[0]);

      if (name === 'Jesse Hall') landmarks.jesse = { b, height };
      if (name === 'Student Recreation Center') landmarks.mizzouRec = { b, height };
      if (name === 'Ellis Library') landmarks.ellis = { b, height };
      if (name === 'Memorial Union Tower') landmarks.muTower = { b, height };
      if (name === 'Faurot Field at Memorial Stadium') landmarks.stadiumBBox = b;
      if (name === 'CH-HSMB Skybridge') landmarks.skybridge = { b, height };
      if (name === 'Boone County Courthouse') landmarks.courthouse = { b, height };
      if (name === 'The Tiger Hotel') landmarks.hotel = { b, height };

      if (SKIP_RAW_EXTRUDE.has(name)) continue;

      const kind = p.style || fillerKind(name, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
      const clippedPolys = carveBuildingCorridor(rings, b, corridorQuads);

      for (const polyRings of clippedPolys) {
        const shape = ringsToShape(polyRings);
        if (!shape) continue;
        const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const [roofGeo, wallGeo] = splitExtrudeByMaterial(geo);
        geo.dispose();
        if (roofGeo) {
          if (!roofBuckets.has(kind)) roofBuckets.set(kind, []);
          roofBuckets.get(kind).push(roofGeo);
        }
        if (wallGeo) {
          if (!wallBuckets.has(kind)) wallBuckets.set(kind, []);
          wallBuckets.get(kind).push(wallGeo);
        }
        buildingCount++;

        // Restore normal collision on the remaining carved building footprint
        const cb = computeBBox(polyRings[0]);
        const edges = [];
        for (const ring of polyRings) {
          for (let i = 0; i < ring.length - 1; i++) {
            const a = ring[i], next = ring[i + 1];
            if (Math.hypot(next[0] - a[0], next[1] - a[1]) < 0.05) continue;
            edges.push([a[0], -a[1], next[0], -next[1]]);
          }
        }
        if (edges.length) {
          colliders.push({
            name,
            minX: cb.minX,
            maxX: cb.maxX,
            minZ: -cb.maxY,
            maxZ: -cb.minY,
            edges,
            mapRings: polyRings
          });
        }
      }
    }
  }

  for (const [kind, geos] of roofBuckets.entries()) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, roofMaterial(kind));
    mesh.name = `BuildingsRoof:${kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const [kind, geos] of wallBuckets.entries()) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, wallMaterial(kind, isNight));
    mesh.name = `BuildingsWall:${kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // 5. Data-driven track barriers (outer sharp asphalt corners + inner tight brick bends)
  if (track.barrierEdges?.length) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [ax, az, bx, bz] of track.barrierEdges) {
      minX = Math.min(minX, ax, bx);
      maxX = Math.max(maxX, ax, bx);
      minZ = Math.min(minZ, az, bz);
      maxZ = Math.max(maxZ, az, bz);
    }
    colliders.push({
      name: 'TrackBarriers',
      minX,
      maxX,
      minZ,
      maxZ,
      edges: track.barrierEdges,
      mapRings: []
    });
  }

  // 6. Landmarks (corridor-safe, bbox-driven)
  if (landmarks.jesse) {
    const { b, height } = landmarks.jesse;
    group.add(buildJesseAccents((b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2, height, -b.maxY));
  }

  if (bbox.minX <= 120 && bbox.maxX >= 92 && bbox.minY <= 720 && bbox.maxY >= 695) {
    const c = toWorld(106, 708);
    if (track.isBoxClearOfCorridor(c.x, c.z, 25, 4.5, 0.4)) {
      group.add(buildTheColumns(c.x, c.z));
      colliders.push({
        name: 'The Columns',
        minX: 93,
        maxX: 119,
        minZ: -710.5,
        maxZ: -705.5,
        edges: [
          [93, -710.5, 119, -710.5],
          [119, -710.5, 119, -705.5],
          [119, -705.5, 93, -705.5],
          [93, -705.5, 93, -710.5]
        ],
        mapRings: [[[93, 710.5], [119, 710.5], [119, 705.5], [93, 705.5]]]
      });
    }
  }

  if (landmarks.mizzouRec) {
    group.add(buildMizzouRecAccents(landmarks.mizzouRec.b, landmarks.mizzouRec.height));
  }

  if (landmarks.ellis) {
    group.add(buildEllisLibraryAccents(landmarks.ellis.b, landmarks.ellis.height, preset));
  }

  if (landmarks.muTower) {
    group.add(buildMemorialUnionArch(landmarks.muTower.b, track, preset));
  }

  if (bbox.minX <= 225 && bbox.maxX >= 190 && bbox.minY <= 478 && bbox.maxY >= 442) {
    const sc = toWorld(207, 459);
    group.add(buildSpeakersCircle(sc.x, sc.z));
  }

  if (landmarks.stadiumBBox) {
    group.add(buildMemorialStadium(landmarks.stadiumBBox, track, preset, !track.isClosed));
  }

  if (landmarks.skybridge) {
    group.add(buildSkybridge(landmarks.skybridge.b, track));
  }

  if (landmarks.courthouse) {
    group.add(buildCourthouseAccents(landmarks.courthouse.b, landmarks.courthouse.height));
  }

  if (landmarks.hotel) {
    group.add(buildHotelNeonSign(landmarks.hotel.b, landmarks.hotel.height, preset));
  }

  // Distant skyline anchors
  group.add(buildSmokestacks([[-300, -780], [-283, -762]]));
  group.add(buildWaterTower(470, -640));

  // Chain fence around Francis Quad lawn
  for (const ring of quadLawnRings) {
    const pts = ring.map(([x, y]) => [x, -y]);
    const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
    const inset = pts.map(([x, z]) => {
      const dx = c[0] - x, dz = c[1] - z, L = Math.hypot(dx, dz) || 1;
      return [x + (dx / L) * 1.0, z + (dz / L) * 1.0];
    });
    const kept = inset.filter(([x, z]) => track.getNearestTrackFrame(x, z).dist > 7.5);
    if (kept.length > 3) group.add(buildChainFence(kept));
  }

  // 7. Trees on lawns, strictly clear of track, buildings, and stadium bowl
  let seed = 4242;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const treePts = [];
  const insideAny = (list, mx, my, pad = 0) =>
    list.some(
      (g) =>
        mx >= g.bbox.minX - pad &&
        mx <= g.bbox.maxX + pad &&
        my >= g.bbox.minY - pad &&
        my <= g.bbox.maxY + pad &&
        pointInPolygonRings(mx, my, g.rings)
    );
  for (let i = 0; i < 3200 && treePts.length < 300; i++) {
    const mx = bbox.minX + rand() * (bbox.maxX - bbox.minX);
    const my = bbox.minY + rand() * (bbox.maxY - bbox.minY);
    if (mx > 72 && mx < 140 && my > 625 && my < 790) continue;
    if (mx > -400 && mx < -150 && my > -620 && my < -305) continue;
    if (!insideAny(grassPolygons, mx, my)) continue;
    if (insideAny(pavedPolygons, mx, my)) continue;
    if (track.getNearestTrackFrame(mx, -my).dist < 10.5) continue;
    if (colliders.some((c) => mx > c.minX - 4 && mx < c.maxX + 4 && -my > c.minZ - 4 && -my < c.maxZ + 4)) continue;
    if (treePts.some((t) => Math.hypot(t.x - mx, t.z + my) < 7.5)) continue;
    treePts.push({ x: mx, z: -my });
  }
  const redbudShare = trackData.season === 'spring' && !isAutumn ? 0.2 : 0;
  group.add(buildTrees(treePts, 99, redbudShare, isAutumn));

  // 8. Lampposts along both sides of the track (strictly clear of corridor & buildings)
  const lamps = [];
  const step = Math.max(1, Math.round(26 / (track.totalLength / track.frames.length)));
  track.frames.forEach((f, i) => {
    if (i % step) return;
    if (f.surface === 'turf') return;
    const side = (i / step) % 2 ? 1 : -1;
    const edgeOff = side < 0 ? Math.abs(f.leftOffset) : f.rightOffset;
    const off = edgeOff + 1.8;
    const x = f.pos.x + f.right.x * off * side;
    const z = f.pos.z + f.right.z * off * side;
    if (!track.isBoxClearOfCorridor(x, z, 0.8, 0.8, 0.5)) return;
    if (colliders.some((c) => x > c.minX - 1 && x < c.maxX + 1 && z > c.minZ - 1 && z < c.maxZ + 1)) return;
    lamps.push({ x, z });
  });
  const lampGroup = buildLampposts(lamps, preset);
  group.add(lampGroup);

  scene.add(group);

  function isPointOnGrass(wx, wz) {
    const mx = wx, my = -wz;
    if (insideAny(pavedPolygons, mx, my)) return false;
    return insideAny(grassPolygons, mx, my);
  }

  function resolveBuildingCollision(pos, radius, velocity) {
    let hit = false;
    for (const b of colliders) {
      if (pos.x + radius < b.minX || pos.x - radius > b.maxX || pos.z + radius < b.minZ || pos.z - radius > b.maxZ) {
        continue;
      }
      for (const [ax, az, bx, bz] of b.edges) {
        const r = closestPointOnSegment2D(pos.x, pos.z, ax, az, bx, bz);
        if (r.distSq >= radius * radius) continue;
        const d = Math.sqrt(r.distSq);
        let nx, nz;
        if (d > 1e-5) {
          nx = (pos.x - r.cx) / d;
          nz = (pos.z - r.cy) / d;
        } else {
          const L = Math.hypot(bx - ax, bz - az) || 1;
          nx = -(bz - az) / L;
          nz = (bx - ax) / L;
        }
        pos.x += nx * (radius - d + 0.04);
        pos.z += nz * (radius - d + 0.04);
        const vn = velocity.x * nx + velocity.z * nz;
        if (vn < 0) {
          const bounce = Math.max(-vn * 1.25, 1.8);
          velocity.x += nx * bounce;
          velocity.z += nz * bounce;
          velocity.multiplyScalar(0.88);
        }
        hit = true;
      }
    }
    return hit;
  }

  /** True when an axis-aligned box (world x/z) keeps `pad` metres from every building collider. */
  function isClearOfBuildings(x, z, hx, hz, pad = 1) {
    return !colliders.some(
      (c) => c.name !== 'TrackBarriers' && x + hx > c.minX - pad && x - hx < c.maxX + pad && z + hz > c.minZ - pad && z - hz < c.maxZ + pad
    );
  }

  /** Register an extra solid obstacle (oriented rectangle) for kart collisions, e.g. grandstands. */
  function addBoxCollider(name, cx, cz, halfLen, halfDepth, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // local +z along yaw (length), local +x across (depth)
    const corner = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const p = [corner(-halfDepth, -halfLen), corner(halfDepth, -halfLen), corner(halfDepth, halfLen), corner(-halfDepth, halfLen)];
    const edges = p.map((a, i) => [a[0], a[1], p[(i + 1) % 4][0], p[(i + 1) % 4][1]]);
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    colliders.push({ name, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), edges, mapRings: [] });
  }

  return {
    worldGroup: group,
    paddedBBox: bbox,
    lampPoints: lamps,
    colliders,
    isClearOfBuildings,
    addBoxCollider,
    buildingCount,
    quadLawnRings,
    isPointOnGrass,
    resolveBuildingCollision,
    updateLights: lampGroup.userData.updateLights || (() => {})
  };
}
