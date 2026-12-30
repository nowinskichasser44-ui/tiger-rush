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
import {
  PALETTE,
  mat,
  solid,
  lawnTexture,
  winterLawnTexture,
  groundGrassTexture,
  winterGroundTexture,
  pavementGridTexture,
  runningTrackTexture,
  turfTexture,
  updateAmbientWind,
  waterRippleTexture,
  waterfallTexture
} from './style.js';
import { settings } from './settings.js';
import {
  buildTrees,
  buildGrassTufts,
  buildTreeline,
  buildLampposts,
  buildChainFence,
  buildTheColumns,
  buildJesseAccents,
  buildSmokestacks,
  buildWaterTower,
  buildMemorialUnionArch,
  buildSpeakersCircle,
  buildMemorialStadium,
  buildSkybridge,
  buildCourthouseAccents,
  buildHotelNeonSign,
  buildTigerBusPavilion,
  buildStankowskiField,
  buildQuadNorthPlanter,
  buildLowryMallSculptures,
  buildTigerPlazaFountain,
  buildStadiumChampionsComplex,
  buildSwallowTower,
  buildTwinSpireFacade,
  buildLafferreHall,
  buildSnowfall
} from './props.js';
import { createBuildingBuckets, addBuilding, hash01 } from './buildings.js';
import { createArchitecture, massingFor } from './architecture.js';
import { buildSite } from './site.js';

const BBOX_PADDING_M = 170;
const FLOOR_HEIGHT_M = 3.8;
const MIN_CLIPPED_AREA_M2 = 6.0;

// Only custom-built pass-through / elevated / open-bowl landmark structures skip raw OSM extrusion.
// All other buildings overlapping the track (e.g. MU North/South, Gwynn, A.P. Green Chapel)
// have the road corridor universally carved out via polygon-clipping, then keep normal collision!
const SKIP_RAW_EXTRUDE = new Set([
  'Memorial Union Tower',
  'Faurot Field at Memorial Stadium',
  'CH-HSMB Skybridge',
  'Stankowski Fieldhouse',
  'Mathematical Sciences Building',
  'Strickland Hall',
  'Hulston Hall'
]);
const LAWN_CLASSES = new Set(['park', 'grass', 'garden', 'recreation_ground', 'playground']);
const STRIPED_LAWNS = new Set(['Francis Quadrangle', 'Peace Park']);

function bboxOverlapArea(a, b) {
  const ox = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
  const oy = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
  return ox * oy;
}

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
  const isWinter = preset === 'winter';

  // 1. Ground (organic meadow/turf or crisp winter snowfield on winter presets)
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const ground = new THREE.Mesh(
    // finely divided + pushed back in depth: two 3 km triangles lose enough depth precision to
    // swallow the road surface 13 cm above them
    new THREE.PlaneGeometry(3200, 3200, 40, 40),
    mat(`baseGroundMat:${isWinter ? 'winter' : 'default'}`, () =>
      new THREE.MeshStandardMaterial({
        map: isWinter ? winterGroundTexture() : groundGrassTexture(),
        roughness: isWinter ? 0.94 : 1,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 8
      })
    )
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, -0.05, -cy);
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Land use (use ALL real Mizzou zones: lawns, plazas, stadium concourses, downtown urban blocks,
  //    hospital/industrial grounds, running tracks, and athletic pitches!)
  const grassPolygons = [];
  const pavedPolygons = [];
  const hospitalPolygons = [];
  const quadLawnRings = [];
  const stripedLawnGeos = [];
  const plainLawnGeos = [];
  const pitchGeos = [];
  const trackOvalGeos = [];
  const plazaGeos = [];
  const stadiumConcourseGeos = [];
  const urbanBlockGeos = [];
  const campusPadGeos = [];

  for (const f of landuseGeo.features) {
    if (!geometryIntersectsBBox(f.geometry, bbox)) continue;
    const cls = f.properties?.class;
    const name = f.properties?.name || '';
    const isLawn = LAWN_CLASSES.has(cls);
    const isPitch = cls === 'pitch';
    const isTrackOval = cls === 'track';
    const isPlaza = cls === 'pedestrian';
    const isStadium = cls === 'stadium';
    const isCommercial = cls === 'commercial';
    const isInstitutional = cls === 'hospital' || cls === 'industrial';
    if (!isLawn && !isPitch && !isTrackOval && !isPlaza && !isStadium && !isCommercial && !isInstitutional) continue;

    const isStriped = isLawn && STRIPED_LAWNS.has(name);
    const y = isPlaza
      ? 0.031
      : isPitch
      ? 0.028
      : isStriped
      ? 0.025
      : isTrackOval
      ? 0.022
      : isStadium
      ? 0.015
      : isCommercial
      ? 0.012
      : isInstitutional
      ? 0.010
      : 0.008;

    for (const rings of getPolygonRings(f.geometry)) {
      const shape = ringsToShape(rings);
      if (!shape) continue;
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, y, 0);
      const nonIdx = geo.index ? geo.toNonIndexed() : geo;

      if (isPlaza) plazaGeos.push(nonIdx);
      else if (isPitch) pitchGeos.push(nonIdx);
      else if (isTrackOval) trackOvalGeos.push(nonIdx);
      else if (isStadium) stadiumConcourseGeos.push(nonIdx);
      else if (isCommercial) urbanBlockGeos.push(nonIdx);
      else if (isInstitutional) campusPadGeos.push(nonIdx);
      else if (isStriped) stripedLawnGeos.push(nonIdx);
      else plainLawnGeos.push(nonIdx);

      const entry = { bbox: computeBBox(rings[0]), rings, name };
      if (isLawn || isPitch) grassPolygons.push(entry);
      if (isPlaza || isCommercial || isStadium) pavedPolygons.push(entry);
      if (cls === 'hospital') hospitalPolygons.push(entry);
      if (name === 'Francis Quadrangle') quadLawnRings.push(rings[0]);
    }
  }

  // Lush manicured lawn covering the opened Mel Carnahan Quad / Tiger Plaza vista (west of 9th St)
  // Placed at y = 0.050 (above background road ribbons) + twin oval tan pedestrian walkways (matching aerial A5!)
  if (bbox.minX <= 196 && bbox.maxX >= 68 && bbox.minY <= 442 && bbox.maxY >= 248) {
    const carnahanRing = [[[68, 248], [198, 248], [198, 442], [68, 442], [68, 248]]];
    const shape = ringsToShape(carnahanRing);
    if (shape) {
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0.05, 0);
      stripedLawnGeos.push(geo.index ? geo.toNonIndexed() : geo);
      grassPolygons.push({ bbox: computeBBox(carnahanRing[0]), rings: carnahanRing, name: 'Mel Carnahan Quadrangle' });
    }
    // Signature twin oval campus walkways framing the tree-free central grass mall (A5 aerial reference!)
    const walkMat = solid(PALETTE.footpath, { roughness: 0.96 });
    for (const [ox, oz, rx, rz] of [
      [142, -310, 23, 30],
      [131, -378, 23, 32]
    ]) {
      const ovalRing = new THREE.RingGeometry(1 - 0.11, 1, 36);
      ovalRing.rotateX(-Math.PI / 2);
      ovalRing.scale(rx, 1, rz);
      const ovalMesh = new THREE.Mesh(ovalRing, walkMat);
      ovalMesh.position.set(ox, 0.062, oz);
      ovalMesh.receiveShadow = true;
      group.add(ovalMesh);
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
    mat(`lawnMat:plain:${isWinter ? 'winter' : 'default'}`, () =>
      new THREE.MeshStandardMaterial({ map: isWinter ? winterLawnTexture(false) : lawnTexture(false), roughness: isWinter ? 0.94 : 1 })
    )
  );
  addMergedGround(
    stripedLawnGeos,
    mat(`lawnMat:striped:${isWinter ? 'winter' : 'default'}`, () =>
      new THREE.MeshStandardMaterial({ map: isWinter ? winterLawnTexture(true) : lawnTexture(true), roughness: isWinter ? 0.94 : 1 })
    )
  );
  addMergedGround(
    pitchGeos,
    mat('pitchMat', () => {
      const t = turfTexture().clone();
      t.needsUpdate = true;
      t.repeat.set(1 / 14, 1 / 14);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.98 });
    })
  );
  addMergedGround(
    trackOvalGeos,
    mat('trackOvalMat', () => new THREE.MeshStandardMaterial({ map: runningTrackTexture(), roughness: 0.94 }))
  );
  addMergedGround(
    plazaGeos,
    mat('plazaMat', () => new THREE.MeshStandardMaterial({ map: pavementGridTexture(PALETTE.plaza, 8), roughness: 0.96 }))
  );
  addMergedGround(
    stadiumConcourseGeos,
    mat('stadiumConcourseMat', () => new THREE.MeshStandardMaterial({ map: pavementGridTexture(PALETTE.stepsStone, 12), roughness: 0.95 }))
  );
  addMergedGround(
    urbanBlockGeos,
    mat('urbanBlockMat', () => new THREE.MeshStandardMaterial({ map: pavementGridTexture(PALETTE.pavement, 10), roughness: 0.95 }))
  );
  addMergedGround(
    campusPadGeos,
    mat('campusPadMat', () => new THREE.MeshStandardMaterial({ map: pavementGridTexture(PALETTE.pavement, 14), roughness: 0.96 }))
  );

  // 3. Reference street, service-lane, sidewalk & footpath network
  const streets = [];
  const serviceRoads = [];
  const paths = [];
  for (const f of roadsGeo.features) {
    if (!geometryIntersectsBBox(f.geometry, bbox)) continue;
    const cls = f.properties?.class || '';
    const ls = getLineStrings(f.geometry);
    if (['primary', 'secondary', 'tertiary', 'residential', 'unclassified'].includes(cls)) streets.push(...ls);
    else if (cls === 'service') serviceRoads.push(...ls);
    else paths.push(...ls);
  }
  if (streets.length) {
    // Concrete sidewalk border framing both sides of campus & city streets
    const sidewalkMesh = new THREE.Mesh(flatRibbons(streets, 11.4, 0.034), solid(PALETTE.footpath, { roughness: 0.98 }));
    sidewalkMesh.receiveShadow = true;
    group.add(sidewalkMesh);

    const streetMesh = new THREE.Mesh(flatRibbons(streets, 8.0, 0.042), solid(PALETTE.street, { roughness: 0.95 }));
    streetMesh.receiveShadow = true;
    group.add(streetMesh);
  }
  if (serviceRoads.length) {
    const svcMesh = new THREE.Mesh(flatRibbons(serviceRoads, 5.0, 0.037), solid(0x646468, { roughness: 0.96 }));
    svcMesh.receiveShadow = true;
    group.add(svcMesh);
  }
  if (paths.length) {
    const pathMesh = new THREE.Mesh(flatRibbons(paths, 2.6, 0.046), solid(PALETTE.footpath, { roughness: 1 }));
    pathMesh.receiveShadow = true;
    group.add(pathMesh);
  }

  // 4. Buildings: pre-scan to eliminate Overture duplicate sub-parts (e.g. the unnamed red-brick
  //    polygon sitting inside Faurot Field's East Stand!) and classify medical/athletics precincts,
  //    then universally carve track corridors & ground every building on a concrete terrace apron!
  const colliders = [];
  const buckets = createBuildingBuckets();
  const architecture = createArchitecture(buckets, track, { isNight, preset });
  const zone = trackData.id === 'downtown' ? 'downtown' : 'campus';
  let buildingCount = 0;

  const landmarks = {
    jesse: null,
    swallow: null,
    quadTwinSpire: null,
    lafferre: null,
    mizzouRec: null,
    ellis: null,
    muTower: null,
    stadiumBBox: null,
    skybridge: null,
    courthouse: null,
    hotel: null
  };

  const corridorQuads = track.corridorQuads || [];
  const namedBBoxes = [];
  let rawStadiumBBox = null;

  for (const f of buildingsGeo.features) {
    if (!geometryIntersectsBBox(f.geometry, bbox)) continue;
    const name = f.properties?.name || '';
    if (!name) continue;
    for (const rings of getPolygonRings(f.geometry)) {
      const b = computeBBox(rings[0]);
      const area = (b.maxX - b.minX) * (b.maxY - b.minY);
      if (name === 'Faurot Field at Memorial Stadium') rawStadiumBBox = b;
      if (area > 40) namedBBoxes.push({ name, b, area });
    }
  }

  const inHospitalZone = (mx, my) =>
    hospitalPolygons.some(
      (g) =>
        mx >= g.bbox.minX &&
        mx <= g.bbox.maxX &&
        my >= g.bbox.minY &&
        my <= g.bbox.maxY &&
        pointInPolygonRings(mx, my, g.rings)
    );

  const apronLines = [];

  for (const f of buildingsGeo.features) {
    if (!geometryIntersectsBBox(f.geometry, bbox)) continue;
    const p = f.properties || {};
    const name = p.name || '';
    const floors = p.floors || p.num_floors || 0;
    let height = p.height_m > 0 ? p.height_m : floors > 0 ? floors * FLOOR_HEIGHT_M : 0;

    for (const rings of getPolygonRings(f.geometry)) {
      const b = computeBBox(rings[0]);
      const bcx = (b.minX + b.maxX) / 2;
      const bcy = (b.minY + b.maxY) / 2;
      const bArea = Math.max(1, (b.maxX - b.minX) * (b.maxY - b.minY));

      if (name === 'Jesse Hall') landmarks.jesse = { b, height };
      if (name === 'Swallow Hall') landmarks.swallow = { b, height };
      if (name === 'Residence on Francis Quad') landmarks.quadTwinSpire = { b, height };
      if (name === 'Lafferre Hall') landmarks.lafferre = { b, height };
      if (name === 'Student Recreation Center') landmarks.mizzouRec = { b, height };
      if (name === 'Ellis Library') landmarks.ellis = { b, height };
      if (name === 'Memorial Union Tower') landmarks.muTower = { b, height };
      if (name === 'Faurot Field at Memorial Stadium') landmarks.stadiumBBox = b;
      if (name === 'CH-HSMB Skybridge') landmarks.skybridge = { b, height };
      if (name === 'Boone County Courthouse') landmarks.courthouse = { b, height };
      if (name === 'The Tiger Hotel') landmarks.hotel = { b, height };

      if (SKIP_RAW_EXTRUDE.has(name)) continue;
      // Clear obstructing foreground buildings on Stankowski Field (Rec Turn 3) & Mel Carnahan Quad lawn (Lowry final turn)
      if (bcx > 46 && bcx < 188 && bcy > 42 && bcy < 220) continue;
      if (bcx > 66 && bcx < 194 && bcy > 250 && bcy < 432) continue;

      if (!name) {
        // Delete ALL unnamed Overture building parts overlapping Memorial Stadium (removes East Stand red house!)
        if (rawStadiumBBox && bboxOverlapArea(b, rawStadiumBBox) > 20) continue;
        // Delete unnamed duplicate Overture sub-parts nested inside larger named buildings (VA Hospital, Hearnes, Tiger Perf, Ellis, etc.)
        if (namedBBoxes.some((nb) => nb.area > bArea * 1.15 && bboxOverlapArea(b, nb.b) / bArea > 0.42)) continue;
        // Remove stray tiny unnamed sheds/cottages in the Memorial Stadium athletics precinct
        if (bcx < -40 && bcy < -250 && bArea < 700) continue;
      }

      // unknown heights: 2–5 floors by a stable hash so neighbouring blocks differ
      const bh = height || FLOOR_HEIGHT_M * (2 + Math.floor(hash01(bcx, bcy, 3) * 3.99));
      const plan = massingFor(name, bcx, bcy, zone);
      const isMedicalOrAthletics =
        /hospital|medical|clinical|patient|health|veterans|truman/i.test(name) ||
        inHospitalZone(bcx, bcy) ||
        (!name && bcx < 60 && bcy < -230);
      // Historic Lafferre Hall (Engineering East) front wing [37.2..58.5, 671..718] is built procedurally
      // in props.js (buildLafferreHall); carve out only that front wing so the rear engineering annex
      // and South wing keep their real OSM footprints and collisions.
      let basePolys = [rings];
      if (name === 'Lafferre Hall') {
        try {
          const cutBox = [[[37.2, 671.0], [58.5, 671.0], [58.5, 718.0], [37.2, 718.0], [37.2, 671.0]]];
          const diff = polygonClipping.difference(rings, cutBox);
          basePolys = (diff || []).filter((poly) => poly.length && poly[0].length >= 4 && ringArea(poly[0]) >= MIN_CLIPPED_AREA_M2);
        } catch {
          basePolys = [rings];
        }
      }
      const clippedPolys = basePolys.flatMap((poly) => carveBuildingCorridor(poly, computeBBox(poly[0]), corridorQuads));

      for (const polyRings of clippedPolys) {
        if (!polyRings?.length || polyRings[0].length < 4) continue;
        const built = addBuilding(buckets, polyRings, {
          height: plan.height || bh,
          facade: plan.facade,
          name,
          style: p.style,
          zone: isMedicalOrAthletics ? 'medical' : zone,
          isNight,
          isWinter,
          roof: name === 'Jesse Hall' ? { type: 'hip', eave: 14.6, h: 4.2, facade: 'brick_arched', color: 'slate' } : plan.roof || null
        });
        architecture.dress(polyRings, plan, built);
        if (name === 'Jesse Hall' && built) landmarks.jesse.ridge = built.ridge;
        buildingCount++;

        // Collect 2.2 m perimeter terrace apron so campus buildings sit grounded on paved stone instead of raw grass
        if (polyRings[0].length >= 4) apronLines.push(polyRings[0]);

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

  if (apronLines.length) {
    const apronMesh = new THREE.Mesh(
      flatRibbons(apronLines, 4.4, 0.018),
      solid(PALETTE.stepsStone, { roughness: 0.96 })
    );
    apronMesh.receiveShadow = true;
    group.add(apronMesh);
  }

  buckets.build(group, 'Buildings');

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
    group.add(buildJesseAccents((b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2, (landmarks.jesse.ridge || height) - 0.6, -b.maxY, track));
  }
  if (landmarks.swallow) {
    const sw = buildSwallowTower(landmarks.swallow.b, track, isNight);
    if (sw) group.add(sw);
  }
  if (landmarks.quadTwinSpire) {
    const ts = buildTwinSpireFacade(landmarks.quadTwinSpire.b, track, isNight);
    if (ts) group.add(ts);
  }
  if (landmarks.lafferre) {
    const lf = buildLafferreHall(track, isNight, isWinter);
    if (lf) {
      group.add(lf);
      addBoxCollider('Lafferre Hall', 45.7, -694.2, 21.8, 9.2, -0.034);
    }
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

  // Rec Turn 1: Mizzou Tiger-Striped Vintage School Bus on wooden display deck
  let hasTigerBus = false;
  if (bbox.minX <= 415 && bbox.maxX >= 398 && bbox.minY <= 142 && bbox.maxY >= 120) {
    const bus = buildTigerBusPavilion(track);
    if (bus) {
      group.add(bus);
      hasTigerBus = true;
      // Reserve footprint so cheering grandstands never spawn in front of the Tiger Bus!
      colliders.push({
        name: 'TigerBusPavilion',
        minX: 398.5,
        maxX: 412.5,
        minZ: -141.5,
        maxZ: -126.5,
        edges: [
          [398.5, -141.5, 412.5, -141.5],
          [412.5, -141.5, 412.5, -126.5],
          [412.5, -126.5, 398.5, -126.5],
          [398.5, -126.5, 398.5, -141.5]
        ],
        mapRings: []
      });
    }
  }

  // Rec Turn 3: Stankowski Athletic Field (terracotta track, 3 cross soccer pitches, gold sideline boxes & MU circle)
  let hasStankowski = false;
  if (bbox.minX <= 185 && bbox.maxX >= 60 && bbox.minY <= 215 && bbox.maxY >= 55) {
    const field = buildStankowskiField(track);
    if (field) {
      group.add(field);
      hasStankowski = true;
    }
  }

  // Quad North Turnaround: Semicircular raised coursed-limestone garden planter
  if (bbox.minX <= 110 && bbox.maxX >= 92 && bbox.minY <= 815 && bbox.maxY >= 795) {
    const planter = buildQuadNorthPlanter(track, isWinter);
    if (planter) group.add(planter);
  }

  // Lowry Mall West Entry Plaza: Two small sculpture Easter eggs (LOWRY MALL monolith fountain + tilted Sundial needle)
  let hasLowryFountain = false;
  if (bbox.minX <= 222 && bbox.maxX >= 204 && bbox.minY <= 566 && bbox.maxY >= 546) {
    group.add(buildLowryMallSculptures(track));
    hasLowryFountain = true;
  }

  // Lowry Final Turn: Tiger Plaza "OLD MISSOURI" blue waterfall pool + bronze Tiger statue + wide open green lawn
  let hasTigerPlaza = false;
  if (bbox.minX <= 190 && bbox.maxX >= 135 && bbox.minY <= 310 && bbox.maxY >= 252) {
    const tp = buildTigerPlazaFountain(track);
    if (tp) {
      group.add(tp);
      hasTigerPlaza = true;
    }
  }

  // Stadium Champions Dr Left Horizon: Multi-tier South Endzone Champions Club & glowing "HOME" Jumbotron
  if (bbox.minX <= -200 && bbox.maxX >= -275 && bbox.minY <= -660 && bbox.maxY >= -695) {
    const champ = buildStadiumChampionsComplex(track, preset);
    if (champ) group.add(champ);
  }

  // Distant skyline anchors (water tower belongs only on the distant skyline outside Downtown)
  group.add(buildSmokestacks([[-300, -780], [-283, -762]]));
  if (trackData.id === 'downtown') group.add(buildWaterTower(410, -1610));

  // Chain fence around Francis Quad lawn — sample per-edge and drop posts near main road, Tiger Walk lead-in, or Columns
  const leadPtsChain = track.leadFrames || [];
  const keepChainPost = (x, z) => {
    const nr = track.getNearestTrackFrame(x, z);
    const halfW = Math.max(Math.abs(nr.frame.leftOffset), nr.frame.rightOffset);
    if (nr.dist < halfW + 1.8) return false;
    for (const lf of leadPtsChain) {
      if (Math.hypot(lf.pos.x - x, lf.pos.z - z) < 7.6) return false;
    }
    if (x > 91 && x < 121 && z > -713 && z < -703) return false;
    return true;
  };
  for (const ring of quadLawnRings) {
    const pts = ring.map(([x, y]) => [x, -y]);
    const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
    const inset = pts.map(([x, z]) => {
      const dx = c[0] - x, dz = c[1] - z, L = Math.hypot(dx, dz) || 1;
      return [x + (dx / L) * 1.0, z + (dz / L) * 1.0];
    });
    if (inset.length > 3) group.add(buildChainFence(inset, 3.2, keepChainPost));
  }

  let seed = 4242;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  // Landmark anchor points (world x/z) — used for see-through railings and sightline checks
  const landmarkPoints = [];
  // r: radius of the landmark itself (sightlines end there); railR: walls within this radius
  // that face the landmark become see-through railings
  const addLm = (name, b, r, railR = 0) =>
    b && landmarkPoints.push({ name, x: (b.minX + b.maxX) / 2, z: -(b.minY + b.maxY) / 2, r, railR });
  addLm('jesse', landmarks.jesse?.b, 60, 75);
  addLm('ellis', landmarks.ellis?.b, 65, 45);
  addLm('muTower', landmarks.muTower?.b, 15, 40);
  addLm('rec', landmarks.mizzouRec?.b, 90);
  addLm('stadium', landmarks.stadiumBBox, 110);
  addLm('courthouse', landmarks.courthouse?.b, 25);
  addLm('hotel', landmarks.hotel?.b, 15);
  if (hasStankowski) landmarkPoints.push({ name: 'stankowski', x: 119, z: -136, r: 64, railR: 102 });
  if (hasTigerPlaza) landmarkPoints.push({ name: 'tigerPlaza', x: 150, z: -266, r: 28, railR: 108 });
  if (hasTigerBus) landmarkPoints.push({ name: 'tigerBus', x: 404.8, z: -134.0, r: 10, railR: 34 });
  if (bbox.minX <= 120 && bbox.maxX >= 92 && bbox.minY <= 720 && bbox.maxY >= 695) {
    const c = toWorld(106, 708);
    landmarkPoints.push({ name: 'columns', x: c.x, z: c.z, r: 16, railR: 120 });
  }

  // Sightlines: no tree may stand between the track and a landmark it should show
  const sightSegs = [];
  for (const lm of landmarkPoints) {
    track.frames.forEach((f, i) => {
      if (i % 4) return;
      const d = Math.hypot(f.pos.x - lm.x, f.pos.z - lm.z);
      if (d < 420) sightSegs.push([f.pos.x, f.pos.z, lm.x, lm.z, lm.r]);
    });
  }
  const inSightline = (x, z) => {
    for (const [ax, az, bx, bz, rr] of sightSegs) {
      const r = closestPointOnSegment2D(x, z, ax, az, bx, bz);
      const dd = Math.hypot(bx - r.cx, bz - r.cy);
      if (dd < rr) continue; // at the landmark itself
      if (r.distSq < 36) return true;
    }
    return false;
  };
  const insideAny = (list, mx, my, pad = 0) =>
    list.some(
      (g) =>
        mx >= g.bbox.minX - pad &&
        mx <= g.bbox.maxX + pad &&
        my >= g.bbox.minY - pad &&
        my <= g.bbox.maxY + pad &&
        pointInPolygonRings(mx, my, g.rings)
    );
  // 7. Lampposts along both sides of the track (strictly clear of corridor & buildings)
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

  /** Plants and furnishes the free ground. Called after the race dressing, so nothing overlaps it. */
  function furnish() {
  // 8. Everything people bring to campus: tailgates, gardens, terraces, flower beds
  const site = buildSite({
    track,
    clearOfBuildings: (x, z, hx, hz, pad) => isClearOfBuildings(x, z, hx, hz, pad),
    isPaved: (x, z) => insideAny(pavedPolygons, x, -z),
    inSightline,
    trees: lamps,
    zone: trackData.id,
    isWinter
  });
  group.add(site);

  // 9. Trees take what is left
  const treePts = [];
  const nearStreet = (x, my) => streets.some((ls) => {
    for (let i = 0; i < ls.length - 1; i++) {
      const a = ls[i], b = ls[i + 1];
      if (Math.min(a[0], b[0]) - 7 > x || Math.max(a[0], b[0]) + 7 < x || Math.min(a[1], b[1]) - 7 > my || Math.max(a[1], b[1]) + 7 < my) continue;
      if (closestPointOnSegment2D(x, my, a[0], a[1], b[0], b[1]).distSq < 49) return true;
    }
    return false;
  });
  const inSite = (x, z) => site.userData.used.some((u) => Math.hypot(u.x - x, u.z - z) < u.r);
  const inBowl = (x, my) => x > -365 && x < -185 && my > -690 && my < -305; // Faurot Field and its south stand
  const inStankowski = (x, my) => x > 44 && x < 194 && my > 42 && my < 224;
  // Reserve ALL of Mel Carnahan Quad (x: 66..200, y: 246..445) from random scattered trees so ONLY our
  // symmetrical Left & Right double-row tree avenues grow on both flanks and the entire center lawn stays empty!
  const inCarnahanQuad = (x, my) => x > 66 && x < 200 && my > 246 && my < 445;
  const plantable = (x, my) =>
    !inSite(x, -my) &&
    !inBowl(x, my) &&
    !inStankowski(x, my) &&
    !inCarnahanQuad(x, my) &&
    (insideAny(grassPolygons, x, my) || (zone !== 'downtown' && !nearStreet(x, my)));
  for (let i = 0; i < 3200 && treePts.length < 340; i++) {
    const mx = bbox.minX + rand() * (bbox.maxX - bbox.minX);
    const my = bbox.minY + rand() * (bbox.maxY - bbox.minY);
    if (mx > 72 && mx < 140 && my > 625 && my < 790) continue;
    if (mx > -400 && mx < -150 && my > -620 && my < -305) continue;
    if (!plantable(mx, my)) continue;
    if (insideAny(pavedPolygons, mx, my)) continue;
    if (track.getNearestTrackFrame(mx, -my).dist < 11.2) continue;
    if (colliders.some((c) => mx > c.minX - 4 && mx < c.maxX + 4 && -my > c.minZ - 4 && -my < c.maxZ + 4)) continue;
    if (treePts.some((t) => Math.hypot(t.x - mx, t.z + my) < 7.5)) continue;
    if (inSightline(mx, -my)) continue;
    treePts.push({ x: mx, z: -my });
  }
  // Avenue trees: a loose row on the outside of the walls, like the old elms around the Quad
  const nF = track.frames.length;
  for (let i = 0; i < nF; i += 7) {
    const f = track.frames[i];
    if (f.surface === 'turf') continue; // never on Faurot Field or the Quad lawn
    for (const side of [-1, 1]) {
      if (hash01(i, side, 5) < 0.35) continue;
      const edge = side < 0 ? -f.leftOffset : f.rightOffset;
      const off = edge + 6.5 + hash01(side, i) * 3;
      const x = f.pos.x + f.right.x * off * side, z = f.pos.z + f.right.z * off * side;
      const my = -z;
      if (x > 72 && x < 140 && my > 625 && my < 790) continue;
      if (track.getNearestTrackFrame(x, z).dist < edge + 4.8) continue;
      if (!plantable(x, my) || insideAny(pavedPolygons, x, my)) continue;
      if (colliders.some((c) => x > c.minX - 4 && x < c.maxX + 4 && z > c.minZ - 4 && z < c.maxZ + 4)) continue;
      if (treePts.some((t) => Math.hypot(t.x - x, t.z - z) < 7)) continue;
      if (inSightline(x, z)) continue;
      treePts.push({ x, z });
    }
  }

  // Francis Quad: Lush double-layered rows of tall mature shade trees tucked strictly along BOTH outer flanks
  // (keeping the inner grass around The Columns & Swallow Hall's West front completely open!)
  if (bbox.minX <= 165 && bbox.maxX >= 50 && bbox.minY <= 780 && bbox.maxY >= 628) {
    // Inner-perimeter lawn edge rows (hugged close to the outer chain-fence at x = 76 & x = 135.5,
    // leaving a clean open window in front of Swallow Hall y = 615..648 next to The Columns!)
    for (const sideX of [76.2, 135.5]) {
      for (let my = 634, idx = 0; my <= 774; my += 11.5, idx++) {
        if (sideX > 100 && my < 652) continue; // keep Swallow Hall front next to The Columns crystal clear (A2/A3)
        if (Math.abs(my - 708) < 10) continue; // keep immediate East/West flanks of The Columns open (A1/A3)
        const mx = sideX + (hash01(sideX, idx, 3) - 0.5) * 1.6;
        const wz = -my;
        if (track.getNearestTrackFrame(mx, wz).dist < 10.6) continue;
        if (track.leadFrames?.some((lf) => Math.hypot(lf.pos.x - mx, lf.pos.z - wz) < 8.6)) continue;
        if (colliders.some((c) => mx > c.minX - 3.2 && mx < c.maxX + 3.2 && wz > c.minZ - 3.2 && wz < c.maxZ + 3.2)) continue;
        if (treePts.some((t) => Math.hypot(t.x - mx, t.z - wz) < 6.5)) continue;
        treePts.push({ x: mx, z: wz, s: 1.55 + hash01(idx, sideX, 9) * 0.38, noRedbud: true });
      }
    }
    // Outer-roadside flanking rows (outside the East/West brick roads at x = 53.5 & x = 156.5 where clear of buildings)
    for (const outerX of [53.5, 156.5]) {
      for (let my = 632, idx = 0; my <= 776; my += 12.0, idx++) {
        const mx = outerX + (hash01(outerX, idx, 11) - 0.5) * 2.0;
        const wz = -my;
        if (track.getNearestTrackFrame(mx, wz).dist < 10.8) continue;
        if (colliders.some((c) => mx > c.minX - 3.6 && mx < c.maxX + 3.6 && wz > c.minZ - 3.6 && wz < c.maxZ + 3.6)) continue;
        if (treePts.some((t) => Math.hypot(t.x - mx, t.z - wz) < 6.8)) continue;
        treePts.push({ x: mx, z: wz, s: 1.52 + hash01(idx, outerX, 15) * 0.4, noRedbud: true });
      }
    }
  }

  // Mel Carnahan Quad (Lowry final turn — A4, A5, B1, B2):
  // Dense double-row avenues of tall mature trees strictly along the LEFT (West) and RIGHT (East) sides,
  // leaving the entire 48m-wide central grass mall behind the Tiger Fountain completely empty all the way to Jesse Hall!
  if (hasTigerPlaza) {
    // Axis runs from South head (148, 266) North-Northwest toward Jesse Hall (122, 436)
    for (let stepIdx = 0; stepIdx <= 15; stepIdx++) {
      const t = stepIdx / 15;
      const my = 262 + t * 172; // y = 262 .. 434
      const axisX = 148 - t * 24; // x = 148 -> 124 (aimed straight at Jesse Hall dome!)
      // Left (West) double-row flank (27m and 38m left of center axis)
      for (const [rowIdx, lat] of [[0, -27], [1, -38]]) {
        const mx = axisX + lat + (hash01(stepIdx, rowIdx, 31) - 0.5) * 2.4;
        const wy = my + (rowIdx ? 5.5 : 0);
        const wz = -wy;
        if (track.getNearestTrackFrame(mx, wz).dist < 10.2) continue;
        if (colliders.some((c) => mx > c.minX - 3.2 && mx < c.maxX + 3.2 && wz > c.minZ - 3.2 && wz < c.maxZ + 3.2)) continue;
        if (treePts.some((p) => Math.hypot(p.x - mx, p.z - wz) < 6.2)) continue;
        treePts.push({ x: mx, z: wz, s: 1.55 + hash01(mx, wy, 17) * 0.42, noRedbud: true });
      }
      // Right (East) double-row flank (26m and 36m right of center axis; starts at y >= 286 so the SE corner
      // rounding Rollins -> 9th St looks straight into the open central lawn & Tiger Fountain!)
      if (my >= 286) {
        for (const [rowIdx, lat] of [[2, 26], [3, 36]]) {
          const mx = axisX + lat + (hash01(stepIdx, rowIdx, 47) - 0.5) * 2.2;
          const wy = my + (rowIdx === 3 ? 5.5 : 0);
          const wz = -wy;
          if (mx > 193.5) continue; // keep clear of 9th St railing at x = 198
          if (track.getNearestTrackFrame(mx, wz).dist < 10.2) continue;
          if (colliders.some((c) => mx > c.minX - 3.2 && mx < c.maxX + 3.2 && wz > c.minZ - 3.2 && wz < c.maxZ + 3.2)) continue;
          if (treePts.some((p) => Math.hypot(p.x - mx, p.z - wz) < 6.2)) continue;
          treePts.push({ x: mx, z: wz, s: 1.5 + hash01(mx, wy, 29) * 0.4, noRedbud: true });
        }
      }
    }
  }

  // Autumn shade trees surrounding the Hitt St / Kuhlman Court parking lot & lawn (Lowry & Grand)
  if (bbox.minX <= 372 && bbox.maxX >= 295 && bbox.minY <= 425 && bbox.maxY >= 338) {
    const lotTrees = [
      [368, 346], [368, 366], [368, 394], [368, 414],
      [348, 340], [348, 420],
      [324, 348], [322, 370], [322, 392], [324, 414],
      [304, 358], [302, 384], [306, 408]
    ];
    for (const [mx, my] of lotTrees) {
      const wz = -my;
      if (track.getNearestTrackFrame(mx, wz).dist < 11.0) continue;
      if (!isClearOfBuildings(mx, wz, 2.5, 2.5, 2.0)) continue;
      if (treePts.some((t) => Math.hypot(t.x - mx, t.z - wz) < 7.5)) continue;
      treePts.push({ x: mx, z: wz, s: 1.28 + hash01(mx, my, 23) * 0.34 });
    }
  }
  const redbudShare = trackData.season === 'spring' && !isAutumn && !isWinter ? 0.2 : 0;
  group.add(buildTrees(treePts, 99, redbudShare, isAutumn, isWinter));

  // 10. Low-poly 3D grass tufts (or frosted winter snow mounds on snow tracks; 1 non-shadowed draw call)
  if (zone !== 'downtown') {
    const tuftPts = [];
    for (let i = 0; i < nF; i += 2) {
      const f = track.frames[i];
      if (f.surface === 'turf') continue;
      for (const side of [-1, 1]) {
        const edge = side < 0 ? -f.leftOffset : f.rightOffset;
        for (let k = 0; k < 2; k++) {
          const h1 = hash01(i * 3 + k, side, 41);
          if (h1 < 0.32) continue;
          const off = edge + 2.4 + hash01(side, i * 5 + k, 13) * 14.0;
          const jitter = (hash01(k, i, side) - 0.5) * 2.4;
          const x = f.pos.x + f.right.x * off * side + f.tangent.x * jitter;
          const z = f.pos.z + f.right.z * off * side + f.tangent.z * jitter;
          const my = -z;
          if (inBowl(x, my) || inStankowski(x, my) || insideAny(pavedPolygons, x, my) || nearStreet(x, my)) continue;
          if (track.getNearestTrackFrame(x, z).dist < edge + 2.0) continue;
          if (track.leadFrames?.some((lf) => Math.hypot(lf.pos.x - x, lf.pos.z - z) < 6.2)) continue;
          if (!isClearOfBuildings(x, z, 0.8, 0.8, 0.8)) continue;
          tuftPts.push({
            x,
            z,
            rot: h1 * 6.28,
            s: 0.72 + hash01(i, k, 71) * 0.65,
            sy: 0.68 + hash01(k, i, 89) * 0.6
          });
        }
      }
    }
    const tufts = buildGrassTufts(tuftPts, isWinter);
    if (tufts) group.add(tufts);
  }

  group.add(buildTreeline(bbox, isAutumn, (x, z, w) =>
    !isClearOfBuildings(x, z, w, w, 0) ||
    track.getNearestTrackFrame(x, z).dist < w + 60 ||
    sightSegs.some(([ax, az, bx, bz]) => closestPointOnSegment2D(x, z, ax, az, bx, bz).distSq < w * w), isWinter));

  }

  const snowfall = isWinter ? buildSnowfall(850) : null;
  if (snowfall) group.add(snowfall);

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

  let ambientWindAmp = 1.0;
  let ambientFountain = true;
  let snowScale = 1.0;

  function setQuality(q) {
    if (!q) return;
    ambientWindAmp = typeof q.windAmp === 'number' ? q.windAmp : 1.0;
    ambientFountain = q.fountainAnim !== false;
    snowScale = typeof q.particleScale === 'number' ? q.particleScale : 1.0;
    if (ambientWindAmp <= 0) updateAmbientWind(0, null, 0);
  }

  function updateAmbient(dt, time, camPos) {
    const reduced = !!settings.get('reducedMotion');
    const effWind = reduced ? ambientWindAmp * 0.2 : ambientWindAmp;
    updateAmbientWind(time, camPos, effWind);
    if (snowfall) {
      snowfall.userData.update(dt, time, camPos, { reducedMotion: reduced, scale: snowScale });
    }
    if (ambientFountain && !reduced) {
      if (hasTigerPlaza) {
        const rip = waterRippleTexture();
        rip.offset.x = (rip.offset.x + dt * 0.055) % 1;
        rip.offset.y = (rip.offset.y + dt * 0.032) % 1;
      }
      if (hasTigerPlaza || hasLowryFountain) {
        const wf = waterfallTexture();
        wf.offset.y = (wf.offset.y + dt * 0.65) % 1;
      }
    }
  }

  return {
    furnish,
    worldGroup: group,
    isWinter,
    landmarkPoints,
    paddedBBox: bbox,
    lampPoints: lamps,
    colliders,
    isClearOfBuildings,
    addBoxCollider,
    buildingCount,
    quadLawnRings,
    isPointOnGrass,
    resolveBuildingCollision,
    setQuality,
    updateAmbient,
    updateLights: lampGroup.userData.updateLights || (() => {})
  };
}
