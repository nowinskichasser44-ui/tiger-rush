import * as THREE from 'three';

/**
 * Pre-race signature campus intro cameras for all 6 Mizzou tracks (v0.6.6).
 *
 * Purely visual presentation layer: never touches kart physics, AI, checkpoints,
 * or race timing. While `active` is true, main.js holds the fixed-step race
 * simulation so countdown stays at 3, clock stays 0, and neither player nor AI
 * can launch early. Ends at the exact chase-camera start pose for a zero-pop
 * handoff into 3-2-1-GO.
 */

const W = (x, y, z) => new THREE.Vector3(x, y, z);

/** Quintic C2 smootherstep: zero velocity and zero acceleration at both ends. */
function smootherstep(t) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/** Smooth cubic ease-out for fast skip blends. */
function easeOutCubic(t) {
  const u = Math.max(0, Math.min(1, t));
  const inv = 1 - u;
  return 1 - inv * inv * inv;
}

/**
 * Per-track cinematic spline definitions (world coords: x East, y Up, z = -mapY).
 * Every final control point is appended dynamically from the kart's exact chase start pose.
 */
function buildTrackSpec(trackId, endPos, endLook, fwd) {
  // Approach point smoothly aligned behind the kart for zero-snap handoff
  const approachPos = endPos.clone().addScaledVector(fwd, -3.5);
  approachPos.y += 1.4;

  switch (trackId) {
    case 'rec':
      // Smooth glide from MizzouRec's limestone gables & green standing-seam roof along red-brick Rollins St to grid
      return {
        duration: 2.5,
        fovStart: 54,
        posPts: [
          W(246, 17.5, -242),
          W(266, 12.2, -238),
          W(284, 7.0, -235.2),
          endPos.clone()
        ],
        lookPts: [
          W(314, 6.2, -214),
          W(318, 4.2, -225),
          W(314, 2.2, -234),
          endLook.clone()
        ]
      };

    case 'quad':
      // FLAGSHIP SIGNATURE SHOT: Jesse Hall dome & north portico -> low sweep past all 6 Ionic Columns -> Tiger Walk grid
      return {
        duration: 3.0,
        fovStart: 52,
        posPts: [
          W(88, 17.0, -646),
          W(87, 10.2, -708),
          W(95, 6.2, -748),
          endPos.clone()
        ],
        lookPts: [
          W(113, 14.5, -584),
          W(110, 9.2, -646),
          W(109, 4.0, -706),
          endLook.clone()
        ]
      };

    case 'lowry':
      // Memorial Union Gothic bell tower & Lowry Mall pedestrian walkway -> Ellis Library facade -> Speakers Circle start
      return {
        duration: 2.7,
        fovStart: 54,
        posPts: [
          W(266, 25.0, -562),
          W(224, 15.0, -536),
          W(196, 8.2, -492),
          endPos.clone()
        ],
        lookPts: [
          W(368, 14.5, -536),
          W(298, 9.5, -512),
          W(228, 4.2, -504),
          endLook.clone()
        ]
      };

    case 'stadium':
      // High-to-low athletic sweep: Rock M hillside -> Faurot Field & grandstands -> golden scoreboard -> South Endzone grid
      return {
        duration: 2.8,
        fovStart: 55,
        posPts: [
          W(-292, 34.0, 265),
          W(-236, 31.0, 425),
          W(-235, 19.5, 558),
          W(-258, 9.4, 581),
          endPos.clone()
        ],
        lookPts: [
          W(-275, 4.2, 392),
          W(-275, 7.2, 495),
          W(-275, 11.0, 562),
          W(-277, 3.0, 594),
          endLook.clone()
        ]
      };

    case 'downtown':
      // Nocturnal street canyon pullback along lit windows, golden racing line, Tiger Hotel neon & kart headlights
      return {
        duration: 2.7,
        fovStart: 54,
        posPts: [
          W(115.2, 18.5, -906),
          W(109.6, 11.4, -866),
          W(112.4, 6.8, -834),
          endPos.clone()
        ],
        lookPts: [
          W(112.4, 7.5, -1042),
          W(112.4, 4.6, -956),
          W(112.4, 2.3, -866),
          endLook.clone()
        ]
      };

    case 'grand':
      // Sweeping dusk campus panorama -> descending into The Columns Grand Prix start line
      return {
        duration: 3.0,
        fovStart: 52,
        posPts: [
          W(176, 80.0, -884),
          W(142, 44.0, -838),
          W(116, 16.5, -798),
          endPos.clone()
        ],
        lookPts: [
          W(114, 9.0, -470),
          W(112, 10.5, -595),
          W(108, 4.8, -712),
          endLook.clone()
        ]
      };

    default:
      return {
        duration: 2.2,
        fovStart: 56,
        posPts: [
          endPos.clone().addScaledVector(fwd, -18).add(W(8, 9, 0)),
          approachPos,
          endPos.clone()
        ],
        lookPts: [
          endLook.clone().add(W(0, 2, 0)),
          endLook.clone(),
          endLook.clone()
        ]
      };
  }
}

export function createIntro({ trackId, car, camera, atmos, world, dressing }) {
  const endPos = new THREE.Vector3();
  const endLook = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const curPos = new THREE.Vector3();
  const curLook = new THREE.Vector3();
  const skipFromPos = new THREE.Vector3();
  const skipFromLook = new THREE.Vector3();

  let posCurve = null;
  let lookCurve = null;
  let duration = 2.6;
  let fovStart = 54;
  let elapsed = 0;
  let active = false;
  let skipping = false;
  let skipT = 0;
  let skipFromFov = 56;
  const SKIP_BLEND = 0.22;
  let reducedMode = false;
  let doneCb = null;

  function computeEndPose() {
    const s = car.state;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    fwd.set(fx, 0, fz);
    // Must match src/car.js syncCamera() exactly for a zero-pop handoff
    endPos.set(s.position.x - fx * 11.2, 4.8, s.position.z - fz * 11.2);
    endLook.set(s.position.x + fx * 6.0, 1.4, s.position.z + fz * 6.0);
  }

  function applyCamera(pos, look, fov) {
    camera.position.copy(pos);
    camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  function finish() {
    if (!active) return;
    active = false;
    skipping = false;
    applyCamera(endPos, endLook, 60);
    car.syncCamera?.();
    const cb = doneCb;
    doneCb = null;
    cb?.();
  }

  function sample(u) {
    const s = smootherstep(u);
    posCurve.getPoint(s, curPos);
    lookCurve.getPoint(s, curLook);
    const fov = fovStart + (60 - fovStart) * s;
    applyCamera(curPos, curLook, fov);
  }

  function start({ isRestart = false, reducedMotion = false, onDone = null } = {}) {
    doneCb = onDone;
    reducedMode = !!reducedMotion;
    computeEndPose();

    if (reducedMode) {
      // Gentle minimal-travel settle for Reduced Motion accessibility
      if (isRestart) {
        active = true;
        finish();
        return;
      }
      duration = 0.85;
      fovStart = 60;
      const nearStart = endPos.clone().addScaledVector(fwd, -4.5);
      nearStart.y += 1.6;
      posCurve = new THREE.CatmullRomCurve3([nearStart, endPos.clone()], false, 'centripetal');
      lookCurve = new THREE.CatmullRomCurve3([endLook.clone().add(W(0, 0.8, 0)), endLook.clone()], false, 'centripetal');
    } else if (isRestart) {
      // Snappy shortened swoop on repeat races so restarts stay crisp
      duration = 0.65;
      fovStart = 58;
      const sideX = -fwd.z;
      const sideZ = fwd.x;
      const p0 = endPos.clone().addScaledVector(fwd, -6.5);
      p0.x += sideX * 5.2;
      p0.z += sideZ * 5.2;
      p0.y += 3.2;
      const p1 = endPos.clone().addScaledVector(fwd, -2.0);
      p1.x += sideX * 1.4;
      p1.z += sideZ * 1.4;
      p1.y += 1.0;
      posCurve = new THREE.CatmullRomCurve3([p0, p1, endPos.clone()], false, 'centripetal');
      lookCurve = new THREE.CatmullRomCurve3([endLook.clone().add(W(0, 1.0, 0)), endLook.clone(), endLook.clone()], false, 'centripetal');
    } else {
      const spec = buildTrackSpec(trackId, endPos, endLook, fwd);
      duration = spec.duration;
      fovStart = spec.fovStart;
      posCurve = new THREE.CatmullRomCurve3(spec.posPts, false, 'centripetal');
      lookCurve = new THREE.CatmullRomCurve3(spec.lookPts, false, 'centripetal');
    }

    elapsed = 0;
    skipping = false;
    skipT = 0;
    active = true;
    sample(0);
    // Keep shadow frustum & lights centered cleanly on the camera/start region from frame 0
    atmos?.follow(curPos, { throttle: 1 });
    world?.updateLights(curPos);
  }

  function skip(instant = false) {
    if (!active) return false;
    if (instant || reducedMode || elapsed >= duration - 0.18) {
      finish();
      return true;
    }
    if (skipping) return true;
    skipping = true;
    skipT = 0;
    skipFromPos.copy(curPos);
    skipFromLook.copy(curLook);
    skipFromFov = camera.fov;
    return true;
  }

  function seek(u) {
    if (!posCurve || !lookCurve) return;
    const clamped = Math.max(0, Math.min(1, u));
    elapsed = clamped * duration;
    sample(clamped);
    atmos?.follow(curPos, { throttle: 1 });
    world?.updateLights(curPos);
  }

  function update(dt, time) {
    if (!active) return false;
    if (skipping) {
      skipT += dt;
      const u = Math.min(1, skipT / SKIP_BLEND);
      const k = easeOutCubic(u);
      curPos.lerpVectors(skipFromPos, endPos, k);
      curLook.lerpVectors(skipFromLook, endLook, k);
      applyCamera(curPos, curLook, skipFromFov + (60 - skipFromFov) * k);
      atmos?.follow(curPos, { throttle: 2 });
      world?.updateLights(curPos);
      dressing?.update(time, car.state.position, false);
      if (u >= 1) finish();
      return active;
    }

    elapsed += dt;
    const u = Math.min(1, elapsed / duration);
    sample(u);
    atmos?.follow(curPos, { throttle: 2 });
    world?.updateLights(curPos);
    dressing?.update(time, car.state.position, false);
    if (u >= 1) finish();
    return active;
  }

  return {
    get active() { return active; },
    get duration() { return duration; },
    get progress() { return duration > 0 ? Math.min(1, elapsed / duration) : 1; },
    get trackId() { return trackId; },
    start,
    skip,
    seek,
    update
  };
}
