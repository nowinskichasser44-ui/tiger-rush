import { localNearest } from './game/progress.js';
import { STEER_RATE, CAR_RADIUS, BASE_MAX_SPEED, DRIFT_T1, DRIFT_T2, DRIFT_T3 } from './car.js';

/*
 * Rival AI (v0.6.8). Rivals drive the exact same kart physics, drift thresholds, and nitro rules
 * as the player through the same input object (analog steer, throttle, brake, drift, nitro).
 *
 *   racing line  — centreline pulled toward the inside of corners, smoothed, kept inside the walls
 *   speed plan   — corner speed from the kart's real yaw-rate limit, braking pass backwards
 *   driver       — pure-pursuit steering, multi-kart pack avoidance & lane selection, corner-arc
 *                  tiered drift planning (Blue T1 / Yellow-Gold T2 / Purple-Violet T3), and
 *                  post-corner straightaway / traffic-aware nitro strategy.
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
  const leadPts = (track.leadIn2D || []).map(([x, y]) => ({ x, z: -y }));
  const input = { forward: false, backward: false, left: false, right: false, steer: 0, drift: false, nitro: false };
  const laneBias = rc.laneBias ?? 0;
  const driftBias = rc.driftBias ?? 1;
  const nitroBias = rc.nitroBias ?? 1;
  const tierGoal = cfg.tierGoal ?? 1;
  const nitroMin = cfg.nitroMin ?? 32;

  const s = {
    hint: null,
    wobblePhase: r() * 10,
    mood: null, // { kind: 'bump'|'ram', t }
    cooldown: 4 + r() * 4,
    mistakeT: 0,
    nitroGate: -1,
    nitroOn: false,
    postTurboWindow: 0,
    wasDrifting: false,
    driftPlanned: false,
    driftDir: 0,
    cornerTargetTier: 1,
    cornerDecided: false,
    exitHoldT: 0,
    driftCooldown: 0,
    passSide: null,
    passT: 0,
    stuckT: 0,
    reverseT: 0,
    reverseSteer: 1
  };

  /** Measure corner arc ahead in metres (spacing-independent, safe on open point-to-point tracks). */
  function scanAhead(i0, distM) {
    const steps = Math.max(1, Math.round(distM / line.spacing));
    let sum = 0;
    let absSum = 0;
    let peakK = 0;
    let domSign = 0;
    let sameArcM = 0;
    let reversed = false;
    for (let k = 0; k < steps; k++) {
      if (!line.closed && i0 + k >= line.n) break;
      const kk = line.kap[line.idx(i0 + k)];
      const ak = Math.abs(kk);
      sum += kk * line.spacing;
      absSum += ak * line.spacing;
      if (ak > peakK) peakK = ak;
      if (domSign === 0 && ak > 0.011) domSign = Math.sign(kk);
      if (domSign !== 0 && !reversed) {
        if (kk * domSign < -0.014) reversed = true;
        else sameArcM += line.spacing;
      }
    }
    const dir = Math.abs(sum) > 0.04 ? Math.sign(sum) : domSign;
    return { turn: Math.abs(sum), absTurn: absSum, dir, peakK, sameArcM };
  }

  /** Pick the clearest lateral lane across [lo, hi] avoiding all slower karts ahead in a 6-kart pack. */
  function choosePackLane(desiredLat, myLat, lo, hi, fr, speed, others) {
    const blocks = [];
    let sidePush = 0;
    let closestAheadSpeed = Infinity;
    let aheadInLane = false;

    for (const o of others) {
      const dx = o.position.x - car.state.position.x;
      const dz = o.position.z - car.state.position.z;
      const along = dx * fr.tangent.x + dz * fr.tangent.z;
      const oLat = myLat + dx * fr.right.x + dz * fr.right.z;

      // Side-by-side separation so 5 AI don't clump or sandwich each other into walls
      if (Math.abs(along) <= 3.6) {
        const gap = myLat - oLat;
        if (Math.abs(gap) < 3.4) {
          const dir = gap === 0 ? (laneBias >= 0 ? 1 : -1) : Math.sign(gap);
          sidePush += dir * (3.4 - Math.abs(gap)) * 0.65;
        }
        continue;
      }
      if (along < 1.2 || along > 16 + Math.max(0, speed - o.speed) * 0.65) continue;
      if (o.speed > speed + 2.2) continue;

      const margin = along < 7 ? 2.8 : 2.55;
      blocks.push([oLat - margin, oLat + margin, o.speed, along]);
      if (Math.abs(oLat - desiredLat) < margin) {
        aheadInLane = true;
        if (o.speed < closestAheadSpeed) closestAheadSpeed = o.speed;
      }
    }

    let lat = desiredLat + sidePush;
    let capSpeed = Infinity;
    let trafficOpportunity = false;

    if (aheadInLane && blocks.length) {
      // Sample candidate lanes across [lo, hi] and pick the closest completely free lane
      let bestLat = null;
      let bestScore = Infinity;
      const samples = 9;
      for (let idx = 0; idx < samples; idx++) {
        const cand = lo + ((hi - lo) * idx) / (samples - 1);
        let blocked = false;
        let minClear = 99;
        for (const [bLo, bHi] of blocks) {
          if (cand > bLo && cand < bHi) { blocked = true; break; }
          minClear = Math.min(minClear, cand <= bLo ? bLo - cand : cand - bHi);
        }
        if (blocked) continue;
        // Prefer keeping previous passing side smoothly to avoid zig-zagging
        const sideBonus = s.passT > 0 && s.passSide && Math.sign(cand - myLat) === s.passSide ? -0.9 : 0;
        const score = Math.abs(cand - desiredLat) - Math.min(1.4, minClear * 0.35) + sideBonus;
        if (score < bestScore) {
          bestScore = score;
          bestLat = cand;
        }
      }
      if (bestLat !== null) {
        lat = bestLat;
        s.passSide = Math.sign(bestLat - myLat) || s.passSide || 1;
        s.passT = 0.65;
        trafficOpportunity = closestAheadSpeed < speed - 1.5;
      } else {
        // Completely boxed in across road width: match pack pace briefly until gap opens
        capSpeed = Math.max(10, closestAheadSpeed + 0.5);
      }
    }
    return { lat, capSpeed, trafficOpportunity };
  }

  function update(dt, ctx) {
    const st = car.state;
    const pos = st.position;
    const speed = st.speed;
    for (const k in input) input[k] = k === 'steer' ? 0 : false;
    s.cooldown -= dt;
    s.passT = Math.max(0, s.passT - dt);
    s.driftCooldown = Math.max(0, s.driftCooldown - dt);
    s.postTurboWindow = Math.max(0, s.postTurboWindow - dt);

    if (ctx.parked) {
      input.backward = speed > 1; // finished a point-to-point run: stop past the line
      return input;
    }

    // Track real mini-turbo release so AI knows when to chain straightaway nitro right after
    if (s.wasDrifting && !st.isDrifting && st.miniTurboTier >= 2) {
      s.postTurboWindow = 3.2;
    }
    s.wasDrifting = st.isDrifting;

    // Stuck / congestion recovery (pinned against a wall or multi-kart pileup)
    if (s.reverseT > 0) {
      s.reverseT -= dt;
      input.backward = true;
      input.steer = s.reverseSteer;
      s.driftPlanned = false;
      return input;
    }
    if (Math.abs(speed) < 2.2) s.stuckT += dt;
    else s.stuckT = 0;
    if (s.stuckT > 1.35) {
      s.stuckT = 0;
      s.reverseT = 0.85;
      s.reverseSteer = laneBias >= 0 ? -1 : 1;
      s.driftPlanned = false;
    }

    let tx, tz, vTarget, lineIdx = null;
    let trafficOpportunity = false;
    let curWallClear = 9;

    if (ctx.leadActive && leadPts.length) {
      // Lead-in (Tiger Walk / 8th St): hold staggered lane early, then merge cleanly into main line
      let bi = 0, bd = Infinity;
      for (let i = 0; i < leadPts.length; i++) {
        const d = (leadPts[i].x - pos.x) ** 2 + (leadPts[i].z - pos.z) ** 2;
        if (d < bd) { bd = d; bi = i; }
      }
      const nextIdx = Math.min(leadPts.length - 1, bi + 2);
      const prevIdx = Math.max(0, nextIdx - 1);
      const segDx = leadPts[nextIdx].x - leadPts[prevIdx].x;
      const segDz = leadPts[nextIdx].z - leadPts[prevIdx].z;
      const segLen = Math.hypot(segDx, segDz) || 1;
      const rx = -segDz / segLen, rz = segDx / segLen;
      const leadOff = Math.max(-2.6, Math.min(2.6, laneBias * 0.8));
      tx = leadPts[nextIdx].x + rx * leadOff;
      tz = leadPts[nextIdx].z + rz * leadOff;
      if (bi >= leadPts.length - 3) {
        const m = localNearest(track, pos.x, pos.z, null);
        const j = line.idx(m.index + 6);
        tx = line.px[j]; tz = line.pz[j];
      }
      vTarget = top * 0.94;
      s.hint = null;
    } else {
      const m = localNearest(track, pos.x, pos.z, s.hint);
      s.hint = m.index;
      lineIdx = m.index;
      const look = Math.round((6 + Math.max(0, speed) * 0.42) / line.spacing);
      const j = line.idx(m.index + look);
      const fr = F[m.index];
      const f = F[j];

      // Straightaway lane preference fades out in corners so rivals fan out on straights and hit clean apexes
      const straightWeight = Math.max(0, 1 - Math.abs(line.kap[j]) * 45);
      let lat = line.offset[j] + laneBias * straightWeight + Math.sin(ctx.time * 0.7 + s.wobblePhase) * cfg.noise;

      const myLat = (pos.x - fr.pos.x) * fr.right.x + (pos.z - fr.pos.z) * fr.right.z;
      const lo = f.leftOffset + CAR_RADIUS + 0.45;
      const hi = f.rightOffset - CAR_RADIUS - 0.45;
      curWallClear = Math.min(myLat - fr.leftOffset, fr.rightOffset - myLat) - CAR_RADIUS;

      // Manners toward the player (Easy avoids, Normal occasionally leans, Hard blocks/rams judiciously)
      const P = ctx.player;
      if (P) {
        const dx = P.position.x - pos.x, dz = P.position.z - pos.z;
        const along = dx * fr.tangent.x + dz * fr.tangent.z;
        const side = dx * fr.right.x + dz * fr.right.z;
        const pLat = myLat + side;
        if ((cfg.avoid || ctx.coolDown) && along > -8 && along < 18 && Math.abs(side) < 7) {
          lat = pLat > 0 ? Math.min(lat, pLat - 5.2) : Math.max(lat, pLat + 5.2);
          vTarget = Math.min(speed, top) * 0.96;
        }
        if (cfg.block && !ctx.coolDown && !st.isDrifting && along < -4 && along > -22 && P.speed > 12) {
          lat = lat * 0.35 + pLat * 0.65;
        }
        if (!s.mood && !ctx.coolDown && !st.isDrifting && s.cooldown <= 0 && Math.abs(along) < 3.5 && Math.abs(side) < 5.2) {
          const pRam = Math.max(cfg.ram, cfg.bump);
          if (r() < pRam) s.mood = { kind: cfg.ram ? 'ram' : 'bump', t: cfg.ram ? 0.65 : 0.42 };
          s.cooldown = cfg.ram ? 5.5 : 9.5;
        }
        if (s.mood) {
          s.mood.t -= dt;
          lat = pLat;
          if (s.mood.t <= 0) s.mood = null;
        }
      }

      // Multi-kart pack avoidance & overtaking across all 5 other racers
      if (!s.mood && ctx.others && ctx.others.length) {
        const pack = choosePackLane(lat, myLat, lo, hi, fr, speed, ctx.others);
        lat = pack.lat;
        if (pack.capSpeed < Infinity) vTarget = Math.min(vTarget ?? Infinity, pack.capSpeed);
        trafficOpportunity = pack.trafficOpportunity;
      }

      lat = Math.max(lo, Math.min(hi, lat));
      tx = f.pos.x + f.right.x * lat;
      tz = f.pos.z + f.right.z * lat;
      vTarget = Math.min(vTarget ?? Infinity, plan[line.idx(m.index + 2)]);

      // Human-like occasional mistake (late braking into a corner)
      if (s.mistakeT > 0) {
        s.mistakeT -= dt;
        vTarget += 6.5;
      } else if (plan[line.idx(m.index + 10)] < speed - 6 && r() < cfg.mistake * dt * 2) {
        s.mistakeT = 0.75;
      }
    }

    // Gentle rubber band relative to the player (race distance)
    let mul = 1;
    if (ctx.gap != null && cfg.rubber) {
      const rb = cfg.rubber;
      if (ctx.gap > rb.lead) mul -= Math.min(rb.slow, (ctx.gap - rb.lead) / 620);
      if (ctx.gap < -rb.trail) mul += Math.min(rb.fast, (-rb.trail - ctx.gap) / 820);
    }
    st.speedMul = rc.speedMul * mul;
    vTarget *= mul;
    if (ctx.coolDown) vTarget = Math.min(vTarget, 17);

    // Pure-pursuit heading error
    const desired = Math.atan2(tx - pos.x, tz - pos.z);
    const err = wrap(desired - st.heading);

    // =========================================================================
    // REAL TIERED DRIFT STRATEGY (Easy -> Blue T1, Normal -> Yellow T2, Hard -> Purple T3)
    // Driven strictly by actual upcoming corner geometry, entry speed & real DRIFT_T1/T2/T3.
    // Never forces drift on straights or unsuitable short bends.
    // =========================================================================
    if (lineIdx != null && !ctx.leadActive && !ctx.coolDown && !st.isAirborne && st.surface !== 'grass') {
      const lookM = tierGoal >= 3 ? 42 : tierGoal === 2 ? 34 : 24;
      const nearC = scanAhead(lineIdx, 14);
      const midC = scanAhead(lineIdx, lookM);

      if (!st.isDrifting && !s.driftPlanned) {
        // Reset per-corner decision once the kart itself is back on a straight section
        if (Math.abs(line.kap[lineIdx]) < 0.014 && nearC.turn < 0.22) s.cornerDecided = false;

        const minEntryTurn = tierGoal >= 3 ? 0.14 : tierGoal === 2 ? 0.18 : 0.26;
        const minTotalTurn = tierGoal >= 3 ? 0.56 : tierGoal === 2 ? 0.64 : 0.78;
        const minArcM = tierGoal >= 3 ? 16 : tierGoal === 2 ? 19 : 21;
        const minEntrySpeed = tierGoal >= 3 ? 14.5 : tierGoal === 2 ? 15.5 : 17.0;

        const cornerApproaching =
          !s.cornerDecided &&
          s.driftCooldown <= 0 &&
          speed > minEntrySpeed &&
          curWallClear > 0.85 &&
          (nearC.turn >= minEntryTurn || nearC.peakK >= 0.015 || (tierGoal >= 3 && midC.turn >= 0.95 && scanAhead(lineIdx, 22).turn >= 0.28)) &&
          midC.turn >= minTotalTurn &&
          midC.sameArcM >= minArcM &&
          midC.dir !== 0;

        if (cornerApproaching) {
          s.cornerDecided = true;
          const prob = Math.min(0.98, cfg.drift * driftBias);
          if (r() < prob) {
            s.driftPlanned = true;
            s.driftDir = midC.dir;
            s.exitHoldT = 0;
            // Match target tier honestly to corner length so short turns never over-hold
            if (tierGoal >= 3 && (midC.turn >= 0.88 || midC.sameArcM >= 25)) {
              s.cornerTargetTier = 3;
            } else if (tierGoal >= 2 && (midC.turn >= 0.64 || midC.sameArcM >= 20)) {
              s.cornerTargetTier = 2;
            } else {
              s.cornerTargetTier = 1;
            }
          }
        }
      }

      if (s.driftPlanned) {
        const restNear = scanAhead(lineIdx, 14);
        const restMid = scanAhead(lineIdx, 28);
        const oppositeSoon = restNear.dir === -s.driftDir && restNear.turn > 0.26;
        const needCharge = s.cornerTargetTier === 3 ? DRIFT_T3 : s.cornerTargetTier === 2 ? DRIFT_T2 : DRIFT_T1;
        const stillCurving = restNear.dir === s.driftDir && restNear.turn >= 0.12;

        // Skilled AI (Normal T2 / Hard T3) can smoothly carry an already well-charged corner drift
        // across a clear corner exit to complete the tier, with strict duration & safety caps.
        const maxExitHold = s.cornerTargetTier === 3 ? 1.15 : s.cornerTargetTier === 2 ? 0.55 : 0.0;
        const closeToTier = st.isDrifting && (needCharge - st.driftTime) <= (s.cornerTargetTier === 3 ? 1.05 : 0.50);
        const safeExitCarry =
          !stillCurving &&
          !oppositeSoon &&
          closeToTier &&
          st.driftTier < s.cornerTargetTier &&
          s.exitHoldT < maxExitHold &&
          restMid.turn < 0.36 &&
          curWallClear > 1.0 &&
          Math.abs(err) < 0.62;

        if (!stillCurving && st.isDrifting) s.exitHoldT += dt;

        // Tier-discipline release:
        // - Easy releases promptly after reaching Blue T1 (plus occasional early slip)
        // - Normal releases cleanly once Yellow/Gold T2 is secured on corner exit (never over-holds to Purple)
        // - Hard holds long sweepers cleanly to Purple/Violet T3 then fires immediately!
        const easySlip = tierGoal === 1 && st.isDrifting && st.driftTime > 0.38 && r() < cfg.mistake * dt * 1.4;
        const easyDone = tierGoal === 1 && st.isDrifting && st.driftTime >= DRIFT_T1 + 0.18;
        const normalCap = tierGoal === 2 && st.isDrifting && st.driftTime >= DRIFT_T2 + 0.35;
        const hitGoalAndReady =
          st.isDrifting &&
          st.driftTier >= s.cornerTargetTier &&
          (!stillCurving || s.cornerTargetTier === 3);
        const badSituation = speed < 9 || st.wallContact > 0.42 || oppositeSoon || Math.abs(err) > 1.02 || easySlip;
        const doneCorner = !stillCurving && !safeExitCarry;

        if (!badSituation && !easyDone && !normalCap && !hitGoalAndReady && (!doneCorner || !st.isDrifting)) {
          input.drift = true;
          if (!st.isDrifting) {
            input.steer = s.driftDir; // clean drift initiation
          } else {
            // Track corner apex smoothly while keeping in-steer bias (chargeMult = 1.25) when safe
            const desiredRate = err * 3.0 + line.kap[lineIdx] * speed;
            const base = st.driftDir * STEER_RATE * 1.12;
            const mod = desiredRate / base;
            let rawSteer = ((mod - 0.72) / 0.55) * st.driftDir;
            // While charging T2/T3 inside the corner, nudge into the positive charge zone when road allows
            if (st.driftTier < s.cornerTargetTier && stillCurving && curWallClear > 1.5 && Math.abs(err) < 0.38) {
              rawSteer += st.driftDir * (tierGoal >= 3 ? 0.38 : 0.24);
            } else if (safeExitCarry) {
              // Counter-steer smoothly on corner exit to stay straight down the track while finishing charge
              rawSteer = Math.max(-0.92, Math.min(0.92, err * 2.2 - st.driftDir * 0.52));
            }
            input.steer = Math.max(-1, Math.min(1, rawSteer));
            if (desiredRate * st.driftDir < -0.65 && !safeExitCarry) {
              input.drift = false;
              s.driftPlanned = false;
              s.driftCooldown = 0.40;
            }
          }
          // Carry slightly higher speed through sweeping drifts on Normal/Hard so exit turbo hits hard
          if (tierGoal >= 2) vTarget = Math.max(vTarget, Math.min(top, vTarget * 1.07));
        } else {
          s.driftPlanned = false;
          s.driftCooldown = oppositeSoon ? 0.14 : 0.52;
        }
      }
    } else if (s.driftPlanned) {
      s.driftPlanned = false;
    }

    if (!input.drift) input.steer = Math.max(-1, Math.min(1, err * 2.65));
    input.left = input.steer > 0.15;
    input.right = input.steer < -0.15;

    // Throttle / brake
    if (speed > vTarget + 4) input.backward = true;
    else if (speed > vTarget + 1) {
      /* coast */
    } else input.forward = true;
    if (Math.abs(err) > 1.4 && speed > 8) { input.forward = false; input.backward = true; }

    // =========================================================================
    // STRATEGIC MANUAL NITRO (post-corner straights & traffic-aware overtakes)
    // Waits for free drift mini-turbo to finish (<=0.10s) so fuel is never wasted overlapping speed caps.
    // =========================================================================
    if (lineIdx != null && !ctx.coolDown && !input.drift && st.miniTurboTimer <= 0.10 && st.nitro >= nitroMin && input.forward) {
      const cNear = scanAhead(lineIdx, 24);
      const cStraight = scanAhead(lineIdx, tierGoal >= 3 ? 44 : 52);
      const safeForNitro = cNear.turn < 0.24 && cNear.peakK < 0.024 && Math.abs(err) < 0.32;
      const straightClear = safeForNitro && cStraight.turn < (tierGoal >= 3 ? 0.30 : 0.24);
      const trafficBurst = safeForNitro && tierGoal >= 2 && trafficOpportunity && st.nitro >= 45 && cNear.turn < 0.20;

      if (straightClear || trafficBurst) {
        const gate = Math.floor(lineIdx / 26);
        if (s.nitroGate !== gate) {
          s.nitroGate = gate;
          // Higher enthusiasm right after landing a drift mini-turbo onto a straight!
          const postBoostBonus = s.postTurboWindow > 0 && tierGoal >= 2 ? 0.22 : 0;
          const pFire = Math.min(1, (cfg.nitro * nitroBias + postBoostBonus) * (trafficBurst && !straightClear ? 0.55 : 1));
          s.nitroOn = r() < pFire;
        }
        if (s.nitroOn) input.nitro = true;
      } else {
        s.nitroOn = false;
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
