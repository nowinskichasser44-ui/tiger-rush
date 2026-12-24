import * as THREE from 'three';
import { PALETTE } from './style.js';

/*
 * Player kart feedback (v0.6): drift sparks by tier, tyre smoke, skid marks, turbo / wall / bump
 * bursts, screen speed lines and flash, and phone vibration. All particles of one kind share one
 * draw call (custom point shader with per-particle size and alpha), so the whole system costs
 * three draw calls.
 */

const TIER_COLORS = [PALETTE.sparkIdle, PALETTE.sparkBlue, PALETTE.sparkOrange, PALETTE.sparkPink].map((h) => new THREE.Color(h));
const TIER_CSS = ['', '#38bdf8', '#fb923c', '#ff6bd5'];
const WALL_SPARK = new THREE.Color(0xffd36b);
const GOLD = new THREE.Color(0xf1b82d);

function pointMaterial(additive, soft) {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      uniform float uScale;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uScale / max(0.5, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float a = ${soft ? 'smoothstep(1.0, 0.0, d) * 0.9' : 'smoothstep(1.0, 0.35, d)'};
        gl_FragColor = vec4(vColor * ${additive ? '(1.0 + (1.0 - d))' : '1.0'}, a * vAlpha);
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
  });
}

function createPool(scene, max, additive, soft) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const alpha = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = pointMaterial(additive, soft);
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  pts.userData.noMerge = true;
  scene.add(pts);
  const p = { vx: new Float32Array(max), vy: new Float32Array(max), vz: new Float32Array(max), life: new Float32Array(max), max0: new Float32Array(max), s0: new Float32Array(max), s1: new Float32Array(max), drag: new Float32Array(max), grav: new Float32Array(max) };
  let next = 0;
  let live = 0;
  return {
    mat,
    pts,
    emit(x, y, z, vx, vy, vz, life, color, s0, s1 = s0, drag = 0, grav = 0) {
      const i = next;
      next = (next + 1) % max;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      p.vx[i] = vx; p.vy[i] = vy; p.vz[i] = vz;
      p.life[i] = life; p.max0[i] = life;
      p.s0[i] = s0; p.s1[i] = s1; p.drag[i] = drag; p.grav[i] = grav;
      col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b;
      live = max;
    },
    update(dt) {
      if (!live) return;
      let any = 0;
      for (let i = 0; i < max; i++) {
        if (p.life[i] <= 0) {
          alpha[i] = 0;
          continue;
        }
        any++;
        p.life[i] -= dt;
        const k = Math.max(0, p.life[i] / p.max0[i]); // 1 → 0
        const dr = Math.exp(-p.drag[i] * dt);
        p.vx[i] *= dr; p.vz[i] *= dr; p.vy[i] = p.vy[i] * dr - p.grav[i] * dt;
        pos[i * 3] += p.vx[i] * dt;
        pos[i * 3 + 1] = Math.max(0.12, pos[i * 3 + 1] + p.vy[i] * dt);
        pos[i * 3 + 2] += p.vz[i] * dt;
        size[i] = p.s1[i] + (p.s0[i] - p.s1[i]) * k;
        alpha[i] = Math.min(1, k * 1.6);
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
      if (!any) live = 0;
    },
    clear() {
      p.life.fill(0);
      alpha.fill(0);
      geo.attributes.aAlpha.needsUpdate = true;
    }
  };
}

/** Two rubber trails laid while drifting / braking hard: one dynamic mesh, ring buffer of quads. */
function createSkids(scene, maxSegs = 700) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(maxSegs * 4 * 3);
  const idx = new Uint32Array(maxSegs * 6);
  for (let s = 0; s < maxSegs; s++) {
    const v = s * 4;
    idx.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], s * 6);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.MeshBasicMaterial({ color: 0x121212, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.noMerge = true;
  mesh.renderOrder = 2;
  scene.add(mesh);
  let seg = 0;
  const last = [null, null];
  const Y = 0.125;
  return {
    mesh,
    /** w = wheel index 0/1; pass null to lift the wheel (break the trail). */
    add(w, x, z, nx, nz, width = 0.34) {
      const L = last[w];
      last[w] = { x, z };
      if (!L) return;
      const dx = x - L.x, dz = z - L.z;
      if (dx * dx + dz * dz < 0.09) {
        last[w] = L;
        return;
      }
      const hx = nx * width * 0.5, hz = nz * width * 0.5;
      const b = seg * 12;
      pos.set([L.x - hx, Y, L.z - hz, L.x + hx, Y, L.z + hz, x - hx, Y, z - hz, x + hx, Y, z + hz], b);
      seg = (seg + 1) % maxSegs;
      geo.attributes.position.needsUpdate = true;
    },
    lift(w) {
      last[w] = null;
    },
    clear() {
      pos.fill(0);
      last[0] = last[1] = null;
      geo.attributes.position.needsUpdate = true;
    }
  };
}

const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
let lastBuzz = 0;
function buzz(ms) {
  if (!canVibrate) return;
  const now = performance.now();
  if (now - lastBuzz < 120) return;
  lastBuzz = now;
  try {
    navigator.vibrate(ms);
  } catch {
    /* ignore */
  }
}

export function createKartFx(scene, { lowEnd = false, overlay = null } = {}) {
  const sparks = createPool(scene, lowEnd ? 160 : 320, true, false);
  const smoke = createPool(scene, lowEnd ? 50 : 110, false, true);
  const skids = createSkids(scene, lowEnd ? 400 : 700);
  const smokeCol = new THREE.Color(0xd9d6cf);
  const elLines = overlay?.querySelector('.fx-speedlines');
  const elFlash = overlay?.querySelector('.fx-flash');
  let sparkAcc = 0, smokeAcc = 0, flash = 0, flashCol = '', linesA = 0;

  function wheelPos(s, side, back = 1.25) {
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    const sx = fz, sz = -fx; // sideways, + = kart's left (same sign as driftDir)
    return { x: s.position.x - fx * back + sx * side * 0.95, z: s.position.z - fz * back + sz * side * 0.95, fx, fz, sx, sz };
  }

  function burst(x, y, z, n, color, speed = 7, up = 3, life = 0.45, size = 0.5) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      sparks.emit(x, y, z, Math.cos(a) * v, up * (0.4 + Math.random()), Math.sin(a) * v, life * (0.6 + Math.random() * 0.6), color, size, size * 0.3, 2.2, 14);
    }
  }

  function setFlash(strength, css) {
    flash = Math.max(flash, strength);
    flashCol = css;
  }

  /** Per frame, after the kart physics. `active`: race running and not paused. */
  function update(dt, s, renderer) {
    const h = renderer?.domElement?.clientHeight || 720;
    sparks.mat.uniforms.uScale.value = h * 0.9;
    smoke.mat.uniforms.uScale.value = h * 0.9;
    const speed = Math.abs(s.speed);
    const onGround = !s.isAirborne;

    // --- drift: sparks from both rear wheels, smoke, skid marks
    if (s.isDrifting && onGround) {
      const col = TIER_COLORS[s.driftTier];
      const rate = s.driftTier ? 70 + s.driftTier * 45 : 26;
      sparkAcc += dt * rate;
      while (sparkAcc >= 1) {
        sparkAcc -= 1;
        // sparks fly from the outer wheel mostly
        const side = Math.random() < 0.7 ? -s.driftDir : s.driftDir;
        const w = wheelPos(s, side);
        const out = side * (2 + Math.random() * 3);
        sparks.emit(w.x, 0.3, w.z, -w.fx * (3 + Math.random() * 4) + w.sx * out, 1.5 + Math.random() * 3.5, -w.fz * (3 + Math.random() * 4) + w.sz * out, 0.22 + Math.random() * 0.25 + s.driftTier * 0.05, col, 0.34 + s.driftTier * 0.1, 0.08, 1.5, 16);
      }
      smokeAcc += dt * (lowEnd ? 10 : 20);
      while (smokeAcc >= 1) {
        smokeAcc -= 1;
        const w = wheelPos(s, Math.random() < 0.5 ? -1 : 1, 1.4);
        smoke.emit(w.x, 0.4, w.z, -w.fx * 2 + (Math.random() - 0.5) * 2, 0.8 + Math.random(), -w.fz * 2 + (Math.random() - 0.5) * 2, 0.9 + Math.random() * 0.5, smokeCol, 1.1, 3.6 + Math.random() * 1.5, 1.2, -0.4);
      }
    }
    // --- skid marks: drifting, hard braking, or sliding
    const sliding = onGround && speed > 6 && (s.isDrifting || (s.braking && speed > 14) || s.wallContact > 0.2);
    for (const side of [-1, 1]) {
      if (sliding) {
        const w = wheelPos(s, side, 1.15);
        skids.add(side < 0 ? 0 : 1, w.x, w.z, w.sx, w.sz);
      } else skids.lift(side < 0 ? 0 : 1);
    }

    // --- nitro / boost flames trail
    if (s.isBoosting && onGround) {
      const w = wheelPos(s, 0, 2.2);
      const col = s.manualNitro ? GOLD : TIER_COLORS[1];
      for (let k = 0; k < (lowEnd ? 1 : 2); k++) sparks.emit(w.x + (Math.random() - 0.5) * 0.5, 0.7, w.z + (Math.random() - 0.5) * 0.5, -w.fx * 6 + (Math.random() - 0.5) * 2, Math.random(), -w.fz * 6 + (Math.random() - 0.5) * 2, 0.18 + Math.random() * 0.12, col, 0.8, 0.2, 1, 0);
    }
    // --- wall: continuous scrape sparks
    if (s.wallContact > 0 && speed > 5 && s.wallN) {
      const n = s.wallN;
      const x = s.position.x - n.nx * 1.35, z = s.position.z - n.nz * 1.35;
      const k = Math.min(1, speed / 25);
      for (let i = 0; i < Math.ceil(4 * k); i++) sparks.emit(x, 0.5, z, n.nx * (2 + Math.random() * 3) - s.velocity.x * 0.3, 1 + Math.random() * 3, n.nz * (2 + Math.random() * 3) - s.velocity.z * 0.3, 0.2 + Math.random() * 0.2, WALL_SPARK, 0.35, 0.08, 2, 14);
    }

    sparks.update(dt);
    smoke.update(dt);

    // --- screen overlay: speed lines when boosting or flat out, a flash on turbo / tier
    const fast = Math.max(0, (speed - 27) / 10);
    const targetLines = s.isBoosting ? 0.55 + Math.min(0.35, fast * 0.4) : Math.min(0.2, fast * 0.5);
    linesA += (targetLines - linesA) * (1 - Math.exp(-8 * dt));
    if (elLines) {
      const showL = linesA >= 0.01;
      elLines.classList.toggle('on', showL);
      if (showL) elLines.style.opacity = linesA.toFixed(3);
    }
    if (elFlash) {
      const showF = flash > 0.005;
      elFlash.classList.toggle('on', showF);
      if (showF) {
        elFlash.style.opacity = flash.toFixed(3);
        elFlash.style.setProperty('--flash', flashCol);
      }
    }
    flash *= Math.exp(-7 * dt);
  }

  /** One-shot kart events (car.js `state.events`). */
  function event(ev, s) {
    const w = wheelPos(s, 0, 1.9);
    switch (ev.type) {
      case 'tier':
        burst(w.x, 0.5, w.z, 16 + ev.tier * 8, TIER_COLORS[ev.tier], 6, 3, 0.4, 0.55);
        setFlash(0.12 + ev.tier * 0.05, TIER_CSS[ev.tier]);
        buzz(12 + ev.tier * 6);
        break;
      case 'turbo':
        for (let i = 0; i < 26 + ev.tier * 14; i++) {
          const sp = 9 + Math.random() * 9;
          const spread = (Math.random() - 0.5) * 6;
          sparks.emit(w.x, 0.6, w.z, -w.fx * sp + w.sx * spread, 1 + Math.random() * 3, -w.fz * sp + w.sz * spread, 0.35 + Math.random() * 0.3, TIER_COLORS[ev.tier], 0.6, 0.1, 2.5, 8);
        }
        setFlash(0.22 + ev.tier * 0.08, TIER_CSS[ev.tier]);
        buzz(18 + ev.tier * 12);
        break;
      case 'boost':
        if (ev.manual) setFlash(0.18, '#f1b82d');
        break;
      case 'hit':
        if (ev.loss > 3) {
          burst(s.position.x - ev.nx * 1.4, 0.6, s.position.z - ev.nz * 1.4, Math.min(40, 8 + ev.loss * 2), WALL_SPARK, 6, 4, 0.35, 0.45);
          buzz(Math.min(70, 20 + ev.loss * 3));
        }
        break;
      case 'bump':
        burst(s.position.x, 0.7, s.position.z, 14, GOLD, 5, 3, 0.3, 0.4);
        buzz(35);
        break;
    }
  }

  function reset() {
    sparks.clear();
    smoke.clear();
    skids.clear();
    flash = 0;
    linesA = 0;
    if (elLines) { elLines.classList.remove('on'); elLines.style.opacity = '0'; }
    if (elFlash) { elFlash.classList.remove('on'); elFlash.style.opacity = '0'; }
  }

  return { update, event, reset };
}
