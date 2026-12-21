import * as THREE from 'three';

/**
 * Convert local campus meter coordinates (x=east, y=north)
 * to Three.js world coordinates (x, height, -y).
 */
export function toWorld(x, y, height = 0) {
  return new THREE.Vector3(x, height, -y);
}

/**
 * Compute 2D bounding box { minX, maxX, minY, maxY } in map coordinates
 * with optional padding in meters.
 */
export function computeBBox(points, pad = 0) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minY: minY - pad,
    maxY: maxY + pad
  };
}

export function bboxesIntersect(a, b) {
  return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

/**
 * Extract all outer rings (array of [x, y] rings) from Polygon or MultiPolygon GeoJSON geometry.
 */
export function getPolygonRings(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') {
    return [geometry.coordinates];
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates;
  }
  return [];
}

/**
 * Extract all linestrings from LineString or MultiLineString GeoJSON geometry.
 */
export function getLineStrings(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'LineString') {
    return [geometry.coordinates];
  }
  if (geometry.type === 'MultiLineString') {
    return geometry.coordinates;
  }
  return [];
}

export function geometryIntersectsBBox(geometry, bbox) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const visitPt = (pt) => {
    if (pt[0] < minX) minX = pt[0];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[1] > maxY) maxY = pt[1];
  };

  if (geometry.type === 'Polygon') {
    for (const pt of geometry.coordinates[0]) visitPt(pt);
  } else if (geometry.type === 'MultiPolygon') {
    for (const poly of geometry.coordinates) {
      for (const pt of poly[0]) visitPt(pt);
    }
  } else if (geometry.type === 'LineString') {
    for (const pt of geometry.coordinates) visitPt(pt);
  } else if (geometry.type === 'MultiLineString') {
    for (const line of geometry.coordinates) {
      for (const pt of line) visitPt(pt);
    }
  } else {
    return false;
  }

  return bboxesIntersect({ minX, maxX, minY, maxY }, bbox);
}

/**
 * Ray-casting point-in-ring test in 2D map coordinates (x, y).
 */
export function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Point-in-polygon with hole support (GeoJSON polygon = [outerRing, ...holeRings]).
 */
export function pointInPolygonRings(x, y, rings) {
  if (!rings || rings.length === 0) return false;
  if (!pointInRing(x, y, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(x, y, rings[i])) return false;
  }
  return true;
}

/**
 * Squared distance from point (px, py) to segment (ax, ay)-(bx, by),
 * plus closest point and parametric t in [0, 1].
 */
export function closestPointOnSegment2D(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-9) {
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  }
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return { cx, cy, t, distSq: ex * ex + ey * ey };
}

/**
 * Sanitize the Quad Loop raw centerline from tracks.json:
 * - Removes closing duplicate point (CatmullRomCurve3 handles closed=true)
 * - Removes zero-width OSM routing backtrack spurs (like the tiny roundabout spur)
 * - Replaces the 180-degree Peace Park dead-end spur around McAlester Annex with a
 *   clean, non-self-intersecting sweeping bend that clears McAlester Annex and
 *   passes cleanly right next to Highlight #6 ([-21.7, 869.7]).
 */
export function sanitizeQuadCenterline(rawPoints) {
  const pts = rawPoints.map((p) => [p[0], p[1]]);
  // Strip duplicate closing vertex
  if (
    pts.length > 2 &&
    Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.1
  ) {
    pts.pop();
  }

  // First pass: detect the Peace Park dead-end backtrack around [-21.7, 869.7]
  // Pattern in tracks.json: [-7.6, 872.5] -> [-7.8, 852.1] -> [-22.6, 852.7] -> [-21.7, 869.7] -> [-22.6, 852.7] -> [-7.8, 852.1] -> [12.3, 851.6]
  const resolved = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    // Detect start of Peace Park backtrack block
    if (
      i + 5 < pts.length &&
      Math.hypot(p[0] - -7.6, p[1] - 872.5) < 2.0 &&
      Math.hypot(pts[i + 3][0] - -21.7, pts[i + 3][1] - 869.7) < 2.0
    ) {
      // Smooth sweeping bend routing cleanly around the north/west side of McAlester Annex
      // (McAlester Annex occupies x=[-19.6,-12.2], y=[863.0,874.2]; McAlester occupies y=[830.8,849.8])
      resolved.push(
        [-9.5, 879.5],
        [-22.5, 878.0],
        [-26.5, 869.5],
        [-24.5, 856.0],
        [-7.8, 855.5]
      );
      i += 5; // skip the dead-end backtrack indices up to [-7.8, 852.1]
      continue;
    }
    resolved.push(p);
  }

  // Second pass: remove any remaining 180-degree spike spurs (p[i-1] ~= p[i+1])
  const cleaned = [];
  for (let i = 0; i < resolved.length; i++) {
    const prev = resolved[(i - 1 + resolved.length) % resolved.length];
    const curr = resolved[i];
    const next = resolved[(i + 1) % resolved.length];

    // If previous and next are virtually identical, curr and next form a zero-width spur
    if (Math.hypot(prev[0] - next[0], prev[1] - next[1]) < 0.5) {
      i += 1; // skip spur tip and return duplicate
      continue;
    }

    // Remove micro-kink dent in roundabout ([98.2, 808.8] -> [101.0, 806.8] -> [103.1, 808.8])
    if (
      Math.hypot(curr[0] - 101.0, curr[1] - 806.8) < 0.5 &&
      Math.hypot(prev[0] - 98.2, prev[1] - 808.8) < 1.0
    ) {
      continue;
    }

    // Skip near-duplicate consecutive vertices (< 1.5 m)
    if (cleaned.length > 0) {
      const last = cleaned[cleaned.length - 1];
      if (Math.hypot(curr[0] - last[0], curr[1] - last[1]) < 1.5) {
        continue;
      }
    }

    cleaned.push(curr);
  }

  return cleaned;
}
