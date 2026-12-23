import { localNearest } from './game/progress.js';
import { STEER_RATE, CAR_RADIUS, BASE_MAX_SPEED } from './car.js';

/*
 * Rival AI (v0.6). Rivals drive the same kart physics as the player through the same input
 * object (analog steer, throttle, brake, drift, nitro); nothing is scripted onto the track.
 *
 *   racing line  — centreline pulled toward the inside of corners, smoothed, kept inside the walls
 *   speed plan   — corner speed from the kart's real yaw-rate limit, braking pass backwards
 *   driver       — pure-pursuit steering, drift through long corners for mini-turbos, nitro on
 *                  straights, plus the difficulty's manners toward the player (avoid / bump / block / ram)
 */

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (t) => Math.atan2(t.x, t.z);
const MAX_YAW = STEER_RATE * 0.84; // turn rate at top speed (car.js highSpeedDamp)

/* ------------------------------------------------------------------ racing line */

export function buildRacingLine(track) {
  const F = track.frames;
  const n = F.length;
  const closed = track.isClosed;
  const idx = (i) => (closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i)));
  const spacing = track.totalLength / n;
  // signed curvature (left turn > 0)
  const kap = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = wrap(yawOf(F[idx(i + 3)].tangent) - yawOf(F[idx(i - 3)].tangent));
    kap[i] = d / (6 * spacing);
  }
  // inside pull: left turn → inside is the left (negative lateral offset)
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = -Math.sign(kap[i]) * Math.min(1, Math.abs(kap[i]) * 150);
  const smooth = (src, w) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = -w; k <= w; k++) {
        const j = closed ? idx(i + k) : i + k;
        if (j < 0 || j >= n) continue;
        const wt = 1 - Math.abs(k) / (w + 1);
        s += src[j] * wt;
        c += wt;
      }
      out[i] = s / c;
    }
    return out;
  };
  const pull = smooth(raw, 9);
  const offset = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const f = F[i];
    const lo = f.leftOffset + CAR_RADIUS + 1.0, hi = f.rightOffset - CAR_RADIUS - 1.0;
    const maxOff = Math.min(-lo, hi);
    offset[i] = Math.max(lo, Math.min(hi, pull[i] * maxOff));
  }
  const off2 = smooth(offset, 4);
  // line points + curvature of the line itself
  const px = new Float32Array(n), pz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = F[i].pos.x + F[i].right.x * off2[i];
    pz[i] = F[i].pos.z + F[i].right.z * off2[i];
  }
  const lk = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = idx(i - 3), b = idx(i + 3), c = i;
    const y1 = Math.atan2(px[c] - px[a], pz[c] - pz[a]);
    const y2 = Math.atan2(px[b] - px[c], pz[b] - pz[c]);
    const len = Math.hypot(px[b] - px[a], pz[b] - pz[a]) || 1;
    lk[i] = wrap(y2 - y1) / (len / 2);
  }
  const lkS = smooth(lk, 2);
  return { n, closed, spacing, offset: off2, px, pz, kap: lkS, idx };
}

/** Speed plan for one rival: corner limit from the kart's yaw-rate budget, then a braking pass. */
export function speedPlan(line, cornerK, topSpeed) {
  const { n, kap, spacing, closed } = line;
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.abs(kap[i]);
    v[i] = Math.min(topSpeed, k > 1e-4 ? (MAX_YAW * cornerK) / k : topSpeed);
    v[i] = Math.max(9, v[i]);
  }
  const decel = 24 * cornerK;
  const passes = closed ? 2 : 1;
  for (let p = 0; p < passes; p++) {
    for (let i = n - 1; i >= 0; i--) {
      const j = closed ? (i + 1) % n : i + 1;
      if (j >= n) continue;
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * decel * spacing));
    }
  }
  return v;
}

/* ------------------------------------------------------------------ driver */

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * @param car   kart from createArcadeCar (no camera)
 * @param cfg   DIFFICULTY[x]; rc = cfg.rivals[k]
 */
export function createAIDriver(car, track, line, cfg, rc, seed = 1) {
  const r = rng(seed * 7919 + 13);
  const top = BASE_MAX_SPEED * rc.speedMul;
  const plan = speedPlan(line, rc.cornerK, top + 6);
  const F = track.frames;
  const n = F.length;
  const leadPts = (track.leadIn2D || []).map(([x, y]) => ({ x, z: -y }));
  const input = { forward: false, backward: false, left: false, right: false, steer: 0, drift: false, nitro: false };
  const s = {
    hint: null,
    wobblePhase: r() * 10,
    mood: null, // { kind: 'bump'|'ram', t, side }
    cooldown: 4 + r() * 4,
    mistakeT: 0,
    nitroStraight: -1,
    driftPlanned: false,
    lastCornerStart: -1,
    stuckT: 0,
    reverseT: 0
  };

  function cornerAhead(i0, frames) {
    // total heading change over the next `frames` frames on the line
    let sum = 0;
    let sgn = 0;
    for (let k = 0; k < frames; k++) {
      const kk = line.kap[line.idx(i0 + k)];
      sum += kk * line.spacing;
      sgn += kk;
    }
    return { turn: Math.abs(sum), dir: Math.sign(sgn) };
  }

  function update(dt, ctx) {
    const st = car.state;
    const pos = st.position;
    const speed = st.speed;
    for (const k in input) input[k] = k === 'steer' ? 0 : false;
    s.cooldown -= dt;
    if (ctx.parked) {
      input.backward = speed > 1; // finished a point-to-point run: stop past the line
      return input;
    }

    // stuck recovery (pinned against a wall or another kart)
    if (s.reverseT > 0) {
      s.reverseT -= dt;
      input.backward = true;
      input.steer = s.reverseSteer;
      return input;
    }
    if (Math.abs(speed) < 2) s.stuckT += dt;
    else s.stuckT = 0;
    if (s.stuckT > 1.6) {
      s.stuckT = 0;
      s.reverseT = 0.9;
      s.reverseSteer = r() < 0.5 ? 1 : -1;
    }

    let tx, tz, vTarget, lineIdx = null;
    if (ctx.leadActive && leadPts.length) {
      // Tiger Walk: follow the lead-in centre, then merge
      let bi = 0, bd = Infinity;
      for (let i = 0; i < leadPts.length; i++) {
        const d = (leadPts[i].x - pos.x) ** 2 + (leadPts[i].z - pos.z) ** 2;
        if (d < bd) { bd = d; bi = i; }
      }
      const tgt = leadPts[Math.min(leadPts.length - 1, bi + 1)];
      tx = tgt.x; tz = tgt.z;
      if (bi >= leadPts.length - 2) {
        const m = localNearest(track, pos.x, pos.z, null);
        const j = line.idx(m.index + 6);
        tx = line.px[j]; tz = line.pz[j];
      }
      vTarget = top * 0.92;
      s.hint = null;
    } else {
      const m = localNearest(track, pos.x, pos.z, s.hint);
      s.hint = m.index;
      lineIdx = m.index;
      const look = Math.round((6 + Math.max(0, speed) * 0.42) / line.spacing);
      const j = line.idx(m.index + look);
      // lateral target: racing line + wobble + manners
      let lat = line.offset[j] + Math.sin(ctx.time * 0.7 + s.wobblePhase) * cfg.noise;
      const f = F[j];
      // manners toward the player
      const P = ctx.player;
      if (P) {
        const dx = P.position.x - pos.x, dz = P.position.z - pos.z;
        const fwdX = F[m.index].tangent.x, fwdZ = F[m.index].tangent.z;
        const along = dx * fwdX + dz * fwdZ;
        const side = dx * F[m.index].right.x + dz * F[m.index].right.z; // >0 player on my right
        const myLat = (pos.x - F[m.index].pos.x) * F[m.index].right.x + (pos.z - F[m.index].pos.z) * F[m.index].right.z;
        const pLat = myLat + side;
        if ((cfg.avoid || ctx.coolDown) && along > -8 && along < 18 && Math.abs(side) < 7) {
          lat = pLat > 0 ? Math.min(lat, pLat - 5.5) : Math.max(lat, pLat + 5.5);
          vTarget = Math.min(speed, top) * 0.97;
        }
        if (cfg.block && !ctx.coolDown && along < -4 && along > -22 && P.speed > 12) {
          lat = lat * 0.3 + pLat * 0.7; // sit on the player's line
        }
        if (!s.mood && !ctx.coolDown && s.cooldown <= 0 && Math.abs(along) < 3.5 && Math.abs(side) < 5.5) {
          const pRam = Math.max(cfg.ram, cfg.bump);
          if (r() < pRam) s.mood = { kind: cfg.ram ? 'ram' : 'bump', t: cfg.ram ? 0.7 : 0.45 };
          s.cooldown = cfg.ram ? 5 : 9;
        }
        if (s.mood) {
          s.mood.t -= dt;
          lat = pLat; // lean into the player
          if (s.mood.t <= 0) s.mood = null;
        }
      }
      const lo = f.leftOffset + CAR_RADIUS + 0.4, hi = f.rightOffset - CAR_RADIUS - 0.4;
      // overtaking: a slower kart close ahead on my line → pick the side with more room
      if (!s.mood && ctx.others) {
        const fr = F[m.index];
        const myLat = (pos.x - fr.pos.x) * fr.right.x + (pos.z - fr.pos.z) * fr.right.z;
        for (const o of ctx.others) {
          const dx = o.position.x - pos.x, dz = o.position.z - pos.z;
          const along = dx * fr.tangent.x + dz * fr.tangent.z;
          if (along < 1 || along > 13 + Math.max(0, speed - o.speed) * 0.6) continue;
          const oLat = myLat + dx * fr.right.x + dz * fr.right.z;
          if (Math.abs(oLat - lat) > 3.4 || o.speed > speed + 1.5) continue;
          const roomL = oLat - lo, roomR = hi - oLat;
          if (s.passSide == null || s.passT <= 0) s.passSide = roomR >= roomL ? 1 : -1;
          s.passT = 0.6;
          lat = oLat + s.passSide * 3.6;
          if ((s.passSide > 0 && roomR < 3.0) || (s.passSide < 0 && roomL < 3.0)) {
            // no room either side: tuck in behind and wait
            lat = oLat;
            vTarget = Math.min(vTarget ?? Infinity, o.speed + 0.5);
          }
          break;
        }
        s.passT = (s.passT || 0) - dt;
      }
      lat = Math.max(lo, Math.min(hi, lat));
      tx = f.pos.x + f.right.x * lat;
      tz = f.pos.z + f.right.z * lat;
      vTarget = Math.min(vTarget ?? Infinity, plan[line.idx(m.index + 2)]);
      // a mistake: overcooked corner entry
      if (s.mistakeT > 0) {
        s.mistakeT -= dt;
        vTarget += 7;
      } else if (plan[line.idx(m.index + 10)] < speed - 6 && r() < cfg.mistake * dt * 2) {
        s.mistakeT = 0.8;
      }
    }

    // rubber band relative to the player (race distance)
    let mul = 1;
    if (ctx.gap != null) {
      const rb = cfg.rubber;
      if (ctx.gap > rb.lead) mul -= Math.min(rb.slow, (ctx.gap - rb.lead) / 600);
      if (ctx.gap < -rb.trail) mul += Math.min(rb.fast, (-rb.trail - ctx.gap) / 800);
    }
    st.speedMul = rc.speedMul * mul;
    vTarget *= mul;
    if (ctx.coolDown) vTarget = Math.min(vTarget, 17); // finished: roll round, stay out of the way

    // steering: pure pursuit
    const desired = Math.atan2(tx - pos.x, tz - pos.z);
    const err = wrap(desired - st.heading);

    // drift through long corners (needs speed); release on exit for the mini-turbo
    if (lineIdx != null && !ctx.leadActive) {
      const c = cornerAhead(lineIdx, 14);
      if (!st.isDrifting && !s.driftPlanned && c.turn > 0.75 && speed > 17) {
        s.driftPlanned = r() < cfg.drift;
        s.driftDir = c.dir;
      }
      if (s.driftPlanned) {
        const rest = cornerAhead(lineIdx, 6);
        const wantOut = rest.turn < 0.12 || (st.isDrifting && st.driftTier >= cfg.tierGoal && rest.turn < 0.3);
        if (!wantOut && speed > 9) {
          input.drift = true;
          if (!st.isDrifting) {
            input.steer = s.driftDir; // initiate
          } else {
            const desiredRate = err * 3.2 + line.kap[lineIdx] * speed;
            const base = st.driftDir * STEER_RATE * 1.12;
            const mod = desiredRate / base;
            input.steer = Math.max(-1, Math.min(1, ((mod - 0.72) / 0.55) * st.driftDir));
            if (desiredRate * st.driftDir < -0.4) input.drift = false; // wrong way: bail out
          }
        } else {
          s.driftPlanned = false;
        }
      }
    }
    if (!input.drift) input.steer = Math.max(-1, Math.min(1, err * 2.6));
    input.left = input.steer > 0.15;
    input.right = input.steer < -0.15;

    // throttle / brake
    if (speed > vTarget + 4) input.backward = true;
    else if (speed > vTarget + 1) {
      /* coast */
    } else input.forward = true;
    if (Math.abs(err) > 1.4 && speed > 8) { input.forward = false; input.backward = true; }

    // nitro on straights
    if (lineIdx != null && st.nitro > 30 && !input.drift) {
      const c = cornerAhead(lineIdx, 30);
      if (c.turn < 0.22) {
        if (s.nitroStraight !== Math.floor(lineIdx / 40)) {
          s.nitroStraight = Math.floor(lineIdx / 40);
          s.nitroOn = r() < cfg.nitro;
        }
        if (s.nitroOn && input.forward) input.nitro = true;
      }
    }
    return input;
  }

  return { car, input, update, state: s };
}

/* ------------------------------------------------------------------ kart vs kart */

/**
 * Circle collisions between karts. Rams from a rival in 'ram'/'bump' mood push the victim
 * sideways and yaw it a little, so a Hard rival can knock you wide — but never off the track.
 */
export function resolveCarCollisions(entries, dt = 1 / 60) {
  const hits = [];
  for (const e of entries) if (e.car.state.bumpCool > 0) e.car.state.bumpCool -= dt;
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const A = entries[i], B = entries[j];
      const a = A.car.state, b = B.car.state;
      const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
      const d = Math.hypot(dx, dz);
      const minD = CAR_RADIUS * 2 * 0.92;
      if (d >= minD || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d;
      const push = (minD - d) / 2 + 0.01;
      a.position.x -= nx * push; a.position.z -= nz * push;
      b.position.x += nx * push; b.position.z += nz * push;
      const van = a.velocity.x * nx + a.velocity.z * nz;
      const vbn = b.velocity.x * nx + b.velocity.z * nz;
      const rel = van - vbn;
      if (rel > 0) {
        const imp = rel * 0.65;
        a.velocity.x -= nx * imp; a.velocity.z -= nz * imp;
        b.velocity.x += nx * imp; b.velocity.z += nz * imp;
      }
      const strength = Math.max(0, rel);
      for (const [att, vic, sgn] of [[A, B, 1], [B, A, -1]]) {
        const mood = att.ai?.state.mood;
        if (!mood) continue;
        const vs = vic.car.state;
        const k = mood.kind === 'ram' ? 1 : 0.5;
        vs.velocity.x += nx * sgn * 5.5 * k;
        vs.velocity.z += nz * sgn * 5.5 * k;
        const fx = Math.sin(vs.heading), fz = Math.cos(vs.heading);
        const sideSign = Math.sign(fx * nz * sgn - fz * nx * sgn) || 1;
        vs.heading -= sideSign * 0.13 * k;
        vs.speed *= 1 - 0.1 * k;
        att.ai.state.mood = null;
      }
      const bk = Math.min(1, strength / 8 + 0.3);
      for (const { car } of [A, B]) {
        const s = car.state;
        if (strength > 1.5 && !(s.bumpCool > 0)) {
          car.emit('bump', { power: bk });
          s.shake = Math.max(s.shake || 0, 0.25 + bk * 0.35);
          s.bumpCool = 0.25;
        }
      }
      // keep each kart's scalar speed consistent with its new velocity
      for (const s of [a, b]) {
        const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
        s.speed = s.velocity.x * fx + s.velocity.z * fz;
      }
      hits.push({ a: A, b: B, strength });
    }
  }
  return hits;
}
