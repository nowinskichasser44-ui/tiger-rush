import * as THREE from 'three';

/** Title-screen flyover: a kart laps Francis Quad while three camera shots rotate. */
export const ATTRACT_TRACK = 'quad'; // Francis Quad, the Columns and Jesse Hall
const SHOT_LEN = 9;
const SPEED = 21;
const W = (x, y, h = 0) => new THREE.Vector3(x, h, -y); // map coords (x east, y north) -> world
const QUAD = W(98, 628);
const JESSE = W(112, 577, 16);
const PUSH_FROM = W(88, 712, 3.2);
const PUSH_TO = W(96, 668, 5.5);

export function createAttract(stage, camera) {
  const { track, world, atmos, dressing, car } = stage;
  const F = track.frames;
  const n = F.length;
  car.spawn(F[0].pos.clone(), Math.atan2(F[0].tangent.x, F[0].tangent.z), 0);
  car.visual.flameL.visible = car.visual.flameR.visible = false;
  camera.fov = 52;
  camera.updateProjectionMatrix();
  let dist = 0;
  let clock = 0;
  const pos = new THREE.Vector3();
  const tan = new THREE.Vector3();

  return {
    atmos,
    world,
    dressing,
    update(dt, time) {
      dist = (dist + dt * SPEED) % track.totalLength;
      clock = (clock + dt) % (SHOT_LEN * 3);
      const fi = (dist / track.totalLength) * n;
      const i0 = Math.floor(fi) % n;
      pos.copy(F[i0].pos).lerp(F[(i0 + 1) % n].pos, fi - Math.floor(fi));
      tan.copy(F[i0].tangent).lerp(F[(i0 + 3) % n].tangent, 0.5).normalize();
      car.visual.root.position.set(pos.x, 0.08, pos.z);
      car.visual.root.rotation.y = Math.atan2(tan.x, tan.z);

      const shot = Math.floor(clock / SHOT_LEN);
      const k = (clock % SHOT_LEN) / SHOT_LEN;
      if (shot === 0) {
        // tighter orbit over Francis Quad, framing Jesse Hall's dome while frustum-culling outer blocks
        const ang = time * 0.05 + 2;
        camera.position.set(QUAD.x + Math.cos(ang) * 124, 48 + Math.sin(time * 0.1) * 4, QUAD.z + Math.sin(ang) * 124);
        camera.lookAt(QUAD.x + 6, 6, QUAD.z + 6);
      } else if (shot === 1) {
        // tracking shot alongside the kart
        const back = 7 - k * 4;
        camera.position.set(pos.x - tan.x * back - tan.z * 5.5, 2.4, pos.z - tan.z * back + tan.x * 5.5);
        camera.lookAt(pos.x + tan.x * 4, 1.1, pos.z + tan.z * 4);
      } else {
        // low push-in from the Columns toward Jesse Hall
        camera.position.lerpVectors(PUSH_FROM, PUSH_TO, k);
        camera.lookAt(JESSE);
      }
      // Throttle shadow-map regeneration to 30 Hz during slow title flyover to prevent cover-page frame drops
      atmos.follow(camera.position, { throttle: 2 });
      world.updateLights(pos);
      world.updateAmbient?.(dt, time, camera.position);
      dressing.update(time, pos, false);
    }
  };
}
