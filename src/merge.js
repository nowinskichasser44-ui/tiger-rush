import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Bake static meshes under `root` into one mesh per (material, shadow flags, map cell).
 *
 * Why: the campus is built from hundreds of small boxes (columns, window frames, signs,
 * stand tiers…). Each is a draw call, and with shadows on each is drawn twice. On phones
 * the draw-call count, not the triangle count, is what costs frame time.
 *
 * Skipped (left untouched):
 *  - InstancedMesh / SkinnedMesh / Points / Lines
 *  - meshes with a material array, morph targets or children
 *  - anything under an object with `userData.noMerge` (animated or toggled at runtime)
 *  - hidden objects
 * Meshes are bucketed into `cell`-metre squares so frustum culling still works.
 * Must run before the first render: removed source geometries are never uploaded.
 *
 * @returns {{before:number, after:number}}
 */
export function mergeStaticMeshes(root, { cell = 140, name = root.name || 'Merged' } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const box = new THREE.Box3();
  const c = new THREE.Vector3();

  const visit = (o) => {
    if (o.userData.noMerge || !o.visible) return;
    if (
      o.isMesh &&
      !o.isInstancedMesh &&
      !o.isSkinnedMesh &&
      !Array.isArray(o.material) &&
      o.children.length === 0 &&
      o.geometry?.attributes?.position &&
      o.geometry.attributes.normal &&
      !Object.keys(o.geometry.morphAttributes || {}).length
    ) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).getCenter(c);
      const key = [
        o.material.uuid,
        o.castShadow ? 1 : 0,
        o.receiveShadow ? 1 : 0,
        o.renderOrder,
        Math.floor(c.x / cell),
        Math.floor(c.z / cell)
      ].join('|');
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(o);
      return;
    }
    for (const ch of o.children.slice()) visit(ch);
  };
  for (const ch of root.children.slice()) visit(ch);

  let before = 0;
  let after = 0;
  const m = new THREE.Matrix4();
  for (const list of buckets.values()) {
    before += list.length;
    if (list.length < 2) {
      after += 1;
      continue;
    }
    const mat = list[0].material;
    const wantUv = list.some((o) => o.geometry.attributes.uv);
    const wantColor = !!mat.vertexColors;
    const anyNonIndexed = list.some((o) => !o.geometry.index);
    const geos = list.map((o) => {
      let g = o.geometry.clone();
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal' && !(k === 'uv' && wantUv) && !(k === 'color' && wantColor)) g.deleteAttribute(k);
      }
      if (anyNonIndexed && g.index) g = g.toNonIndexed();
      const n = g.attributes.position.count;
      if (wantUv && !g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
      if (wantColor && !g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      g.clearGroups();
      g.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) {
      after += list.length;
      continue;
    }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = `${name}:merged`;
    mesh.castShadow = list[0].castShadow;
    mesh.receiveShadow = list[0].receiveShadow;
    mesh.renderOrder = list[0].renderOrder;
    for (const o of list) o.parent.remove(o);
    root.add(mesh);
    after += 1;
  }
  return { before, after };
}
