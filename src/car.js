import * as THREE from 'three';
import { mergeStaticMeshes } from './merge.js';
import { PALETTE } from './style.js';

export const BASE_MAX_SPEED = 30.5;        // ~110 km/h top speed on track (STYLE.md §8 — DO NOT CHANGE)
export const BOOST_EXTRA_SPEED = 8.5;      // ~140 km/h with nitro
const REVERSE_MAX_SPEED = 11.0;
const ACCEL = 22.0;
const BOOST_ACCEL = 38.0;
const BRAKE_DECEL = 34.0;
const COAST_DECEL = 9.5;
export const STEER_RATE = 2.15;            // rad/s base turn rate
export const CAR_RADIUS = 1.45;

// Drift thresholds (seconds)
const DRIFT_T1 = 0.55;
const DRIFT_T2 = 1.25;
const DRIFT_T3 = 2.10;

/** Liveries: player gold tiger stripes; rivals stay inside the black & gold Mizzou palette. */
export const LIVERIES = {
  player: { stripeBg: '#f1b82d', stripeFg: '#121212', body: 0x17181b, accent: 0xf1b82d, helmetEars: 0xf1b82d },
  white: { stripeBg: '#f3efe6', stripeFg: '#f1b82d', body: 0x2a2b2f, accent: 0xf1b82d, helmetEars: 0xf3efe6 },
  shadow: { stripeBg: '#4a4d54', stripeFg: '#121212', body: 0x111214, accent: 0xc9ccd2, helmetEars: 0xf1b82d }
};

function kartTexture(kind, lv = LIVERIES.player) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = kind === 'rear' ? 48 : 256;
  const g = c.getContext('2d');
  if (kind === 'stripes') {
    g.fillStyle = lv.stripeBg;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = lv.stripeFg;
    for (let i = 0; i < 7; i++) {
      const y = 12 + i * 36;
      g.beginPath();
      g.moveTo(0, y);
      g.quadraticCurveTo(70, y + 8, 120, y + 16);
      g.lineTo(0, y + 22);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(256, y + 18);
      g.quadraticCurveTo(190, y + 24, 140, y + 30);
      g.lineTo(256, y + 40);
      g.closePath();
      g.fill();
    }
  } else {
    g.fillStyle = '#121212';
    g.fillRect(0, 0, 256, 48);
    g.font = "italic 800 40px 'Saira Condensed', 'Arial Narrow', sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f1b82d';
    g.fillText('MIZZOU', 128, 26);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Low-poly kart in Mizzou black & gold with a tiger-stripe livery (faces +Z).
 * The driver is an original character in a tiger-ear helmet.
 */
function createCarMesh(isNight = false, lv = LIVERIES.player, withLight = true) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const M = (color, o = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, flatShading: true, ...o });
  const gold = M(lv.accent, { roughness: 0.4 });
  const black = M(lv.body);
  const grey = M(PALETTE.kartMetal, { metalness: 0.5, roughness: 0.4 });
  const tire = M(PALETTE.kartTire, { roughness: 0.9 });
  const stripeTex = kartTexture('stripes', lv);
  const tiger = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.45, metalness: 0.1, flatShading: true });
  const add = (geo, mat, x, y, z, parent = bodyGroup) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  add(new THREE.BoxGeometry(1.5, 0.22, 3.2), black, 0, 0.32, 0);
  const nose = new THREE.Shape();
  nose.moveTo(-0.75, 0); nose.lineTo(0.75, 0); nose.lineTo(0.45, 1.3); nose.lineTo(-0.45, 1.3); nose.closePath();
  const noseGeo = new THREE.ExtrudeGeometry(nose, { depth: 0.32, bevelEnabled: false });
  noseGeo.rotateX(Math.PI / 2);
  add(noseGeo, tiger, 0, 0.62, 0.55);
  add(new THREE.BoxGeometry(1.9, 0.28, 0.35), black, 0, 0.42, 2.0);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.34, 0.36, 1.5), tiger, s * 0.95, 0.5, -0.1);
  add(new THREE.BoxGeometry(1.7, 0.3, 0.4), black, 0, 0.5, -1.75);
  // rear wing with MIZZOU wordmark (what the chase camera sees all race)
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.5, 0.25), black, s * 0.7, 0.85, -1.85);
  add(new THREE.BoxGeometry(1.7, 0.08, 0.42), gold, 0, 1.12, -1.88);
  const rearTex = kartTexture('rear');
  const rear = add(new THREE.PlaneGeometry(1.5, 0.28), new THREE.MeshBasicMaterial({ map: rearTex }), 0, 0.5, -1.96);
  rear.rotation.y = Math.PI;
  rear.castShadow = false;
  add(new THREE.BoxGeometry(0.8, 0.7, 0.25), black, 0, 0.9, -0.55);
  add(new THREE.BoxGeometry(0.7, 0.12, 0.7), black, 0, 0.5, -0.25);
  add(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8), grey, 0, 0.75, -1.25).rotation.z = Math.PI / 2;

  const col = add(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 6), grey, 0, 0.85, 0.55);
  col.rotation.x = -0.9;
  add(new THREE.TorusGeometry(0.2, 0.04, 6, 12), black, 0, 1.05, 0.35).rotation.x = -0.6;

  add(new THREE.CylinderGeometry(0.28, 0.34, 0.75, 8), M(PALETTE.kartDriver), 0, 1.0, -0.3);
  add(new THREE.SphereGeometry(0.3, 10, 8), tiger, 0, 1.55, -0.25);
  add(new THREE.BoxGeometry(0.08, 0.36, 0.62), black, 0, 1.6, -0.25);
  // tiger ears on the helmet
  for (const s of [-1, 1]) {
    const ear = add(new THREE.ConeGeometry(0.11, 0.2, 4), M(lv.helmetEars, { roughness: 0.4 }), s * 0.18, 1.84, -0.3);
    ear.rotation.z = -s * 0.35;
    const inner = add(new THREE.ConeGeometry(0.06, 0.12, 4), black, s * 0.18, 1.82, -0.25);
    inner.rotation.z = -s * 0.35;
  }
  add(new THREE.BoxGeometry(0.42, 0.14, 0.1), M(PALETTE.kartVisor, { roughness: 0.2 }), 0, 1.55, 0.02);

  const headMat = new THREE.MeshStandardMaterial({
    color: PALETTE.lampGlow,
    emissive: PALETTE.lampGlow,
    emissiveIntensity: isNight ? 2.2 : 0.4,
    roughness: 0.2
  });
  for (const s of [-1, 1]) {
    const hl = add(new THREE.BoxGeometry(0.24, 0.14, 0.08), headMat, s * 0.58, 0.48, 2.18);
    hl.castShadow = false;
  }
  if (isNight && withLight) {
    const headlight = new THREE.PointLight(PALETTE.lampGlow, 28, 34, 1.6);
    headlight.position.set(0, 1.1, 4.5);
    bodyGroup.add(headlight);
  }

  const frontWheels = [];
  const wheelGeoF = new THREE.CylinderGeometry(0.3, 0.3, 0.32, 12);
  wheelGeoF.rotateZ(Math.PI / 2);
  const wheelGeoR = new THREE.CylinderGeometry(0.36, 0.36, 0.42, 12);
  wheelGeoR.rotateZ(Math.PI / 2);
  for (const [x, z, front] of [[-0.98, 1.25, true], [0.98, 1.25, true], [-1.02, -1.2, false], [1.02, -1.2, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, front ? 0.3 : 0.36, z);
    pivot.userData.noMerge = true;
    bodyGroup.add(pivot);
    add(front ? wheelGeoF : wheelGeoR, tire, 0, 0, 0, pivot);
    add(new THREE.CylinderGeometry(0.14, 0.14, front ? 0.34 : 0.44, 8).rotateZ(Math.PI / 2), gold, 0, 0, 0, pivot);
    if (front) frontWheels.push(pivot);
  }

  const brakeMat = new THREE.MeshStandardMaterial({
    color: PALETTE.brakeRed,
    emissive: PALETTE.brakeIdle,
    roughness: 0.3
  });
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.3, 0.12, 0.06), brakeMat, s * 0.55, 0.55, -1.96);

  const flameMat = new THREE.MeshBasicMaterial({ color: PALETTE.flameOrange, transparent: true, opacity: 0.9 });
  const flameGeom = new THREE.ConeGeometry(0.16, 1.2, 8);
  flameGeom.rotateX(-Math.PI / 2);
  const flameL = add(flameGeom, flameMat, -0.2, 0.75, -2.3);
  const flameR = add(flameGeom, flameMat, 0.2, 0.75, -2.3);
  flameL.visible = flameR.visible = false;
  flameL.castShadow = flameR.castShadow = false;

  const sparkMat = new THREE.MeshBasicMaterial({ color: PALETTE.sparkBlue, transparent: true, opacity: 0.85 });
  const sparkGeom = new THREE.OctahedronGeometry(0.28, 0);
  const sparkL = add(sparkGeom, sparkMat, -1.05, 0.2, -1.6);
  const sparkR = add(sparkGeom, sparkMat, 1.05, 0.2, -1.6);
  sparkL.visible = sparkR.visible = false;
  sparkL.castShadow = sparkR.castShadow = false;

  // Bake the static chassis into one mesh per material (wheels, flames and sparks stay separate).
  mergeStaticMeshes(bodyGroup, { name: 'Kart' });

  return { root, bodyGroup, frontWheels, brakeMat, flameL, flameR, flameMat, sparkL, sparkR, sparkMat };
}

/**
 * Create the arcade car controller + smooth third-person chase camera.
 * Supports visual parabolic jumps from track.jumps (2D physics unchanged; steering locked while airborne).
 */
export function createArcadeCar(scene, camera, { isNight = false, livery = 'player' } = {}) {
  const visual = createCarMesh(isNight, LIVERIES[livery] || LIVERIES.player, !!camera);
  scene.add(visual.root);

  const state = {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    steerVisual: 0,
    driftVisualYaw: 0,

    isDrifting: false,
    driftDir: 0,
    driftTime: 0,
    driftTier: 0,
    miniTurboTimer: 0,
    nitro: 40,
    isBoosting: false,
    surface: 'road',

    // Visual parabolic jump state (Rock M etc.)
    isAirborne: false,
    jumpY: 0,
    jumpPitch: 0,
    landingSquashTimer: 0,

    // v0.6: per-car top-speed multiplier (AI difficulty) and feedback hooks
    speedMul: 1,
    shake: 0,
    fovPunch: 0,
    hopT: 0,
    manualNitro: false,
    braking: false,
    wallContact: 0,
    wallN: null, // normal of the wall being touched this step
    /** One-shot things that happened, for sound / effects. Drained once per rendered frame. */
    events: []
  };

  /** drift | tier | turbo | nitro | boost | jump | land | hit | bump */
  function emit(type, data) {
    if (state.events.length < 24) state.events.push({ type, ...data });
  }
  let hitCool = 0;
  let lastHitLoss = 0;
  function emitHit(loss, n) {
    if (loss < 1 || (hitCool > 0 && loss < lastHitLoss * 1.5)) return;
    hitCool = 0.18;
    lastHitLoss = loss;
    emit('hit', { loss, nx: n?.nx ?? 0, nz: n?.nz ?? 0 });
  }

  // Pose at the previous / current physics step; present() draws in between (see game/loop.js).
  const pose0 = { x: 0, y: 0, z: 0, h: 0 };
  const pose1 = { x: 0, y: 0, z: 0, h: 0 };
  let steer = 0;
  let throttle = 0;

  const prevPos = { x: 0, z: 0 };
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredCamTarget = new THREE.Vector3();
  let camInitialized = false;

  function spawn(pos, headingRad, initialNitro = 40) {
    state.position.copy(pos);
    state.position.y = 0;
    state.velocity.set(0, 0, 0);
    state.heading = headingRad;
    state.speed = 0;
    state.steerVisual = 0;
    state.driftVisualYaw = 0;
    state.isDrifting = false;
    state.driftDir = 0;
    state.driftTime = 0;
    state.driftTier = 0;
    state.miniTurboTimer = 0;
    state.nitro = initialNitro;
    state.isBoosting = false;
    state.isAirborne = false;
    state.jumpY = 0;
    state.jumpPitch = 0;
    state.landingSquashTimer = 0;

    visual.root.position.copy(state.position);
    visual.root.rotation.y = state.heading;
    visual.bodyGroup.rotation.set(0, 0, 0);
    visual.bodyGroup.scale.set(1, 1, 1);
    state.wallContact = 0;
    state.wallN = null;
    state.events.length = 0;
    hitCool = 0;
    steer = throttle = 0;
    pose0.x = pose1.x = state.position.x;
    pose0.z = pose1.z = state.position.z;
    pose0.y = pose1.y = 0;
    pose0.h = pose1.h = state.heading;
    state.shake = 0;
    state.fovPunch = 0;
    state.hopT = 0;
    state.manualNitro = false;
    if (!camera) return;

    const fx = Math.sin(state.heading);
    const fz = Math.cos(state.heading);
    camPos.set(state.position.x - fx * 11.2, 4.8, state.position.z - fz * 11.2);
    camTarget.set(state.position.x + fx * 6.0, 1.4, state.position.z + fz * 6.0);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    camera.fov = 60;
    camera.updateProjectionMatrix();
    camInitialized = true;
  }

  /**
   * One fixed physics step. env = { track, world, lead } where `lead` says whether this kart is
   * still in the lead-in. Never touches the scene graph.
   */
  function step(dt, input, env) {
    Object.assign(pose0, pose1);
    if (hitCool > 0) hitCool -= dt;
    throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const steerInput = typeof input.steer === 'number' ? Math.max(-1, Math.min(1, input.steer)) : (input.left ? 1 : 0) - (input.right ? 1 : 0);

    const trackSample = env.track.sampleTrackSurface(
      state.position.x,
      state.position.z,
      env.lead
    );
    if (trackSample.surface === 'road') {
      state.surface = 'road';
    } else if (trackSample.surface === 'tiger_walk') {
      state.surface = 'tiger_walk';
    } else if (env.world.isPointOnGrass(state.position.x, state.position.z)) {
      state.surface = 'grass';
    } else {
      state.surface = 'offtrack';
    }

    // Visual parabolic jump evaluation from track.jumps (e.g. Rock M plunge)
    const wasAirborne = state.isAirborne;
    let activeJump = null;
    let jumpU = 0;
    const jumps = env.track.jumps;
    if (jumps && jumps.length && trackSample.surface === 'road' && state.speed > 9.0) {
      const f = trackSample.nearest.frame;
      const fwdDot = Math.sin(state.heading) * f.tangent.x + Math.cos(state.heading) * f.tangent.z;
      if (fwdDot > 0.35) {
        const s = f.arcLen;
        for (const j of jumps) {
          if (s >= j.at_m && s <= j.at_m + j.length_m) {
            activeJump = j;
            jumpU = (s - j.at_m) / j.length_m;
            break;
          }
        }
      }
    }

    steer = steerInput;

    if (activeJump) {
      if (!wasAirborne) emit('jump');
      state.isAirborne = true;
      const speedScale = Math.min(1, Math.max(0.35, state.speed / BASE_MAX_SPEED));
      state.jumpY = 4 * activeJump.height_m * speedScale * jumpU * (1 - jumpU);
      // Slight nose-up at launch, nose-down toward landing
      state.jumpPitch = (jumpU - 0.42) * 0.42;
      // End drift cleanly if entering jump
      if (state.isDrifting) {
        state.isDrifting = false;
        state.driftDir = 0;
        state.driftTime = 0;
        state.driftTier = 0;
      }
    } else {
      state.isAirborne = false;
      state.jumpY = 0;
      state.jumpPitch = 0;
      if (wasAirborne) {
        state.landingSquashTimer = 0.28; // gentle suspension squash upon landing
        emit('land');
      }
    }

    if (state.landingSquashTimer > 0) {
      state.landingSquashTimer = Math.max(0, state.landingSquashTimer - dt);
    }

    // Drift state machine (Space key — disabled on grass or while airborne)
    const canDrift = state.speed > 7.5 && state.surface !== 'grass' && !state.isAirborne;
    if (input.drift && canDrift) {
      if (!state.isDrifting) {
        if (Math.abs(steerInput) > 0.3) {
          state.isDrifting = true;
          state.driftDir = steerInput > 0 ? 1 : -1;
          state.driftTime = 0;
          state.driftTier = 0;
          state.hopT = 0.2; // little kart hop as the drift starts
          emit('drift');
        }
      } else {
        const chargeMult = steerInput * state.driftDir > 0 ? 1.25 : 0.85;
        state.driftTime += dt * chargeMult;
        state.nitro = Math.min(100, state.nitro + dt * 10.5);

        const tier = state.driftTime >= DRIFT_T3 ? 3 : state.driftTime >= DRIFT_T2 ? 2 : state.driftTime >= DRIFT_T1 ? 1 : 0;
        if (tier > state.driftTier) emit('tier', { tier });
        state.driftTier = tier;
      }
    } else if (state.isDrifting) {
      if (state.driftTier > 0 && !state.isAirborne) {
        const boostDurations = [0, 0.75, 1.35, 2.05];
        const nitroBonus = [0, 14, 28, 45];
        const kick = [0, 2.5, 4, 5.5]; // instant shove you can feel, on top of the boost
        state.miniTurboTimer = Math.max(state.miniTurboTimer, boostDurations[state.driftTier]);
        state.nitro = Math.min(100, state.nitro + nitroBonus[state.driftTier]);
        state.speed = Math.min(BASE_MAX_SPEED * state.speedMul + BOOST_EXTRA_SPEED, state.speed + kick[state.driftTier]);
        emit('turbo', { tier: state.driftTier });
        state.fovPunch = Math.max(state.fovPunch, 3 + state.driftTier * 2);
        state.shake = Math.max(state.shake, 0.12 + state.driftTier * 0.06);
      }
      state.isDrifting = false;
      state.driftDir = 0;
      state.driftTime = 0;
      state.driftTier = 0;
    }

    if (state.miniTurboTimer > 0) {
      state.miniTurboTimer = Math.max(0, state.miniTurboTimer - dt);
    }

    const manualNitroActive = input.nitro && state.nitro > 0.5 && throttle >= 0;
    if (manualNitroActive) {
      state.nitro = Math.max(0, state.nitro - dt * 34.0);
    }
    if (manualNitroActive && !state.manualNitro) {
      state.fovPunch = Math.max(state.fovPunch, 5);
      state.shake = Math.max(state.shake, 0.15);
      emit('nitro');
    }
    state.manualNitro = manualNitroActive;
    const boosting = manualNitroActive || state.miniTurboTimer > 0;
    if (boosting && !state.isBoosting) emit('boost', { manual: manualNitroActive });
    state.isBoosting = boosting;

    // Surface speed cap: Grass strictly limits speed to 50% (STYLE.md §8)
    let surfaceMult = 1.0;
    if (state.surface === 'grass') {
      surfaceMult = 0.5;
    } else if (state.surface === 'offtrack') {
      surfaceMult = 0.78;
    }

    const maxForward =
      (BASE_MAX_SPEED * state.speedMul + (state.isBoosting ? BOOST_EXTRA_SPEED : 0)) * surfaceMult;

    if (state.isBoosting && throttle >= 0) {
      if (state.speed < maxForward) state.speed = Math.min(maxForward, state.speed + BOOST_ACCEL * dt);
    } else if (throttle > 0) {
      const accelRate = state.surface === 'grass' ? ACCEL * 0.65 : ACCEL;
      const headroom = Math.max(0, 1 - state.speed / maxForward);
      if (state.speed < maxForward) {
        state.speed = Math.min(maxForward, state.speed + accelRate * (0.35 + 0.65 * headroom) * dt);
      }
    } else if (throttle < 0) {
      if (state.speed > 0.5) {
        state.speed = Math.max(0, state.speed - BRAKE_DECEL * dt);
      } else {
        state.speed = Math.max(-REVERSE_MAX_SPEED * surfaceMult, state.speed - ACCEL * 0.75 * dt);
      }
    } else {
      const decel = COAST_DECEL * (state.surface === 'grass' ? 1.8 : 1.0) * dt;
      if (Math.abs(state.speed) <= decel) {
        state.speed = 0;
      } else {
        state.speed -= Math.sign(state.speed) * decel;
      }
    }

    if (state.speed > maxForward) {
      const overPull = state.surface === 'grass' ? 28.0 : 14.0;
      state.speed = Math.max(maxForward, state.speed - overPull * dt);
    }

    const speedNorm = Math.min(1, Math.abs(state.speed) / 8.0);
    const reverseSign = state.speed >= -0.1 ? 1 : -1;

    // Steering locked while airborne (P1 #5)
    let turnRate = 0;
    if (!state.isAirborne) {
      if (state.isDrifting) {
        const mod = 0.72 + 0.55 * (steerInput * state.driftDir);
        turnRate = state.driftDir * STEER_RATE * 1.12 * mod;
      } else {
        const highSpeedDamp = 1.0 - 0.16 * Math.min(1, Math.abs(state.speed) / BASE_MAX_SPEED);
        turnRate = steerInput * STEER_RATE * speedNorm * highSpeedDamp * reverseSign;
      }
    }
    state.heading += turnRate * dt;

    const fx = Math.sin(state.heading);
    const fz = Math.cos(state.heading);
    const desiredVx = fx * state.speed;
    const desiredVz = fz * state.speed;

    const grip = state.isDrifting ? 5.2 : 12.5;
    const blend = 1 - Math.exp(-grip * dt);
    state.velocity.x += (desiredVx - state.velocity.x) * blend;
    state.velocity.z += (desiredVz - state.velocity.z) * blend;

    prevPos.x = state.position.x;
    prevPos.z = state.position.z;
    state.position.x += state.velocity.x * dt;
    state.position.z += state.velocity.z * dt;

    const bb = env.world.paddedBBox;
    const minX = bb.minX + 12;
    const maxX = bb.maxX - 12;
    const minZ = -(bb.maxY - 12);
    const maxZ = -(bb.minY + 12);
    if (state.position.x < minX) { state.position.x = minX; state.velocity.x = Math.max(0, state.velocity.x); }
    if (state.position.x > maxX) { state.position.x = maxX; state.velocity.x = Math.min(0, state.velocity.x); }
    if (state.position.z < minZ) { state.position.z = minZ; state.velocity.z = Math.max(0, state.velocity.z); }
    if (state.position.z > maxZ) { state.position.z = maxZ; state.velocity.z = Math.min(0, state.velocity.z); }

    const hitBuilding = env.world.resolveBuildingCollision(
      state.position,
      CAR_RADIUS,
      state.velocity
    );
    if (hitBuilding) {
      const before = Math.abs(state.speed);
      state.speed = state.velocity.x * fx + state.velocity.z * fz;
      emitHit(before - Math.abs(state.speed), null);
    }

    // Trackside walls (v0.6): slide along on a glancing hit and keep the drift; a head-on hit
    // costs about half the speed. The kart can never leave the track.
    state.wallContact = 0;
    state.wallN = null;
    const wallHit = env.track.walls ? env.track.walls.resolve(state.position, state.velocity, CAR_RADIUS, prevPos, env.lead) : null;
    if (wallHit) {
      const before = Math.abs(state.speed);
      const into = -(fx * wallHit.nx + fz * wallHit.nz); // >0: nose points into the wall
      if (into > 0 && into < 0.75 && state.speed > 0) {
        // turn the nose along the wall so the kart scrapes off instead of grinding into it
        const dir = state.velocity.x * wallHit.tx + state.velocity.z * wallHit.tz >= 0 ? 1 : -1;
        const target = Math.atan2(wallHit.tx * dir, wallHit.tz * dir);
        let diff = target - state.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        state.heading += diff * Math.min(1, 9 * dt) * (state.isDrifting ? 0.45 : 1);
      }
      const hx = Math.sin(state.heading), hz = Math.cos(state.heading);
      const along = state.velocity.x * hx + state.velocity.z * hz;
      // glancing: keep the slid speed; head-on: whatever is left along the nose
      state.speed = wallHit.ratio < 0.6 ? Math.sign(state.speed || 1) * Math.min(before, Math.hypot(state.velocity.x, state.velocity.z)) : along;
      if (wallHit.ratio >= 0.55 && state.isDrifting) {
        state.isDrifting = false; // a real crash ends the drift (no mini-turbo)
        state.driftDir = 0;
        state.driftTime = 0;
        state.driftTier = 0;
      }
      state.wallContact = Math.max(0.15, wallHit.ratio);
      state.wallN = wallHit;
      if (wallHit.speedLoss > 0.3) {
        emitHit(wallHit.speedLoss, wallHit);
        state.shake = Math.max(state.shake, Math.min(0.9, wallHit.speedLoss / 14));
      }
    }

    state.braking = throttle < 0 && state.speed > 1;
    if (state.hopT > 0) state.hopT = Math.max(0, state.hopT - dt);
    const hop = state.hopT > 0 ? Math.sin((1 - state.hopT / 0.2) * Math.PI) * 0.28 : 0;
    pose1.x = state.position.x;
    pose1.z = state.position.z;
    pose1.y = state.jumpY + hop;
    pose1.h = state.heading;
  }

  /**
   * Draw the kart (and chase camera) between the last two physics steps. dt = rendered frame time,
   * alpha = 0..1 position between the steps, so motion is smooth at any refresh rate.
   */
  function present(dt, alpha = 1) {
    // collisions between karts move `position` after step(): always end on the true position
    pose1.x = state.position.x;
    pose1.z = state.position.z;
    pose1.h = state.heading;
    const px = pose0.x + (pose1.x - pose0.x) * alpha;
    const py = pose0.y + (pose1.y - pose0.y) * alpha;
    const pz = pose0.z + (pose1.z - pose0.z) * alpha;
    const ph = pose0.h + (pose1.h - pose0.h) * alpha;
    const steerInput = steer;
    const speedNorm = Math.min(1, Math.abs(state.speed) / 8.0);
    visual.root.position.set(px, 0.08 + py, pz);
    visual.root.rotation.y = ph;

    // deeper slide angle when you steer into the drift
    const targetDriftYaw = state.isDrifting ? state.driftDir * (0.36 + 0.12 * Math.max(0, steerInput * state.driftDir)) : 0;
    const targetRoll = state.isAirborne
      ? 0
      : state.isDrifting
      ? state.driftDir * 0.08
      : steerInput * 0.045 * speedNorm;
    const targetPitch = state.isAirborne
      ? state.jumpPitch
      : state.isBoosting
      ? -0.035
      : throttle < 0 && state.speed > 2
      ? 0.04
      : 0;

    const animBlend = 1 - Math.exp(-10 * dt);
    state.driftVisualYaw += (targetDriftYaw - state.driftVisualYaw) * animBlend;
    visual.bodyGroup.rotation.y = state.driftVisualYaw;
    visual.bodyGroup.rotation.z += (targetRoll - visual.bodyGroup.rotation.z) * animBlend;
    visual.bodyGroup.rotation.x += (targetPitch - visual.bodyGroup.rotation.x) * animBlend;

    // Subtle suspension squash on landing
    if (state.landingSquashTimer > 0) {
      const k = Math.sin((state.landingSquashTimer / 0.28) * Math.PI);
      visual.bodyGroup.scale.set(1 + k * 0.06, 1 - k * 0.14, 1 + k * 0.04);
    } else {
      visual.bodyGroup.scale.set(1, 1, 1);
    }

    state.steerVisual += ((state.isAirborne ? 0 : steerInput) * 0.42 - state.steerVisual) * animBlend;
    for (const w of visual.frontWheels) {
      w.rotation.y = state.steerVisual;
    }

    const braking = throttle < 0 && state.speed > 1.0;
    visual.brakeMat.emissive.setHex(braking ? PALETTE.brakeGlow : PALETTE.brakeIdle);

    visual.flameL.visible = state.isBoosting;
    visual.flameR.visible = state.isBoosting;
    if (state.isBoosting) {
      const flicker = 0.85 + Math.random() * 0.45;
      visual.flameL.scale.set(1, 1, flicker);
      visual.flameR.scale.set(1, 1, flicker);
      visual.flameMat.color.setHex(state.manualNitro ? PALETTE.flameOrange : PALETTE.sparkBlue);
    }

    const showSparks = state.isDrifting;
    visual.sparkL.visible = showSparks;
    visual.sparkR.visible = showSparks;
    if (showSparks) {
      const tierColors = [PALETTE.sparkIdle, PALETTE.sparkBlue, PALETTE.sparkOrange, PALETTE.sparkPink];
      visual.sparkMat.color.setHex(tierColors[state.driftTier]);
      const sc = 0.65 + state.driftTier * 0.35 + Math.random() * 0.25;
      visual.sparkL.scale.setScalar(sc);
      visual.sparkR.scale.setScalar(sc);
      visual.sparkL.rotation.y += dt * 14;
      visual.sparkR.rotation.y -= dt * 14;
    }

    if (camera) updateChaseCamera(dt, px, pz, ph);
  }

  function updateChaseCamera(dt, px, pz, heading) {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = fz;
    const rz = -fx;

    const speedRatio = Math.min(1, Math.abs(state.speed) / BASE_MAX_SPEED);
    const followDist = 10.6 + speedRatio * 1.4 + (state.isBoosting ? 1.1 : 0);
    const followHeight = 4.6 + speedRatio * 0.45 + state.jumpY * 0.85;
    const driftSideOffset = state.driftVisualYaw * 2.4;

    desiredCamPos.set(
      px - fx * followDist + rx * driftSideOffset,
      followHeight,
      pz - fz * followDist + rz * driftSideOffset
    );
    desiredCamTarget.set(
      px + fx * (6.2 + speedRatio * 2.0),
      1.35 + state.jumpY * 0.75,
      pz + fz * (6.2 + speedRatio * 2.0)
    );

    if (!camInitialized) {
      camPos.copy(desiredCamPos);
      camTarget.copy(desiredCamTarget);
      camInitialized = true;
    } else {
      const posAlpha = 1 - Math.exp(-7.5 * dt);
      const tgtAlpha = 1 - Math.exp(-11.0 * dt);
      camPos.lerp(desiredCamPos, posAlpha);
      camTarget.lerp(desiredCamTarget, tgtAlpha);
    }

    camera.position.copy(camPos);
    // shake: wall hits, bumps, turbo kicks (decays fast)
    if (state.shake > 0.002) {
      const a = state.shake * state.shake * 0.55;
      camera.position.x += (Math.random() - 0.5) * a;
      camera.position.y += (Math.random() - 0.5) * a * 0.7;
      camera.position.z += (Math.random() - 0.5) * a;
    }
    state.shake *= Math.exp(-6 * dt);
    camera.lookAt(camTarget);

    state.fovPunch *= Math.exp(-3.2 * dt);
    const targetFov = 60 + speedRatio * 5 + (state.isBoosting ? 10 : 0) + (state.isAirborne ? 4 : 0) + state.fovPunch;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6.5 * dt));
      camera.updateProjectionMatrix();
    }
  }

  return {
    state,
    visual,
    spawn,
    emit,
    step,
    present
  };
}
