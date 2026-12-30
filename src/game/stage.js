import { buildTrack } from '../track.js';
import { disposeWallTextures } from '../walls.js';
import { setupAtmosphere, getPresetForTrack, clearCachedResources } from '../style.js';
import { buildCampusWorld } from '../world.js';
import { createArcadeCar } from '../car.js';
import { buildMizzouDressing } from '../brand.js';
import { mergeStaticMeshes } from '../merge.js';

/** Builds and tears down everything visible for one track: campus, road, walls, dressing, karts. */
export function createStage({ scene, camera, renderer, data }) {
  function build(trackId, { quality, liveries = [] }) {
    const trackData = data.tracks.find((tr) => tr.id === trackId);
    const preset = getPresetForTrack(trackId);
    const atmos = setupAtmosphere(scene, renderer, preset, { shadows: quality.shadows, shadowSize: quality.shadowSize });
    camera.far = atmos.viewDistance;
    camera.updateProjectionMatrix();
    const track = buildTrack(scene, trackData, { isNight: atmos.isNight });
    const world = buildCampusWorld(scene, trackData, data.buildings, data.landuse, data.roads, track, preset);
    // Trackside walls: see-through iron railings on the Quad lawn and in front of landmarks
    track.buildWalls({
      isRailing(x, z, outX, outZ) {
        if (world.isPointOnGrass(x + outX * 5, z + outZ * 5) && world.quadLawnRings?.length) {
          for (const lm of world.landmarkPoints) if (lm.name === 'columns' && Math.hypot(lm.x - x, lm.z - z) < 170) return true;
        }
        for (const lm of world.landmarkPoints) {
          const dx = lm.x - x, dz = lm.z - z;
          const d = Math.hypot(dx, dz);
          if (d < lm.railR && (dx * outX + dz * outZ) / (d || 1) > 0.3) return true;
        }
        return false;
      }
    });
    const dressing = buildMizzouDressing(scene, track, world, { preset, trackId });
    world.setQuality?.(quality);
    dressing.setQuality?.(quality);
    world.furnish();
    const car = createArcadeCar(scene, camera, { isNight: atmos.isNight });
    const rivalCars = liveries.map((livery) => createArcadeCar(scene, null, { isNight: atmos.isNight, livery }));
    // Fewer draw calls matter most on phones: bake every static prop into one mesh per material + map cell.
    const merged = [track.group, world.worldGroup, dressing.group].map((g) => mergeStaticMeshes(g));
    if (import.meta.env.DEV) console.debug('[merge]', merged.map((m) => `${m.before}->${m.after}`).join(' '));
    return { trackId, trackData, preset, atmos, track, world, dressing, car, rivalCars };
  }

  function clear() {
    for (const obj of [...scene.children]) {
      scene.remove(obj);
      obj.traverse?.((child) => {
        child.geometry?.dispose();
        for (const m of [child.material].flat()) {
          if (!m) continue;
          if (m.map?.isTexture) m.map.dispose();
          if (m.emissiveMap?.isTexture) m.emissiveMap.dispose();
          m.dispose?.();
        }
        if (child.isInstancedMesh) child.dispose?.();
      });
    }
    clearCachedResources();
    disposeWallTextures();
  }

  return { build, clear };
}
