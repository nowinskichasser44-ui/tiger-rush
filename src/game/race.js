import { CAR_RADIUS } from '../car.js';
import { buildRacingLine, createAIDriver, resolveCarCollisions } from '../ai.js';
import { measureCourse, createProgress, localNearest } from './progress.js';

/*
 * The race itself: rules, rivals, collisions, standings. No DOM, no sound, no storage — it takes
 * input and fixed time steps, updates `state`, and appends to `events`. The presenter turns those
 * into banners and sound; tools/ai_sim.cjs runs whole races through the same code with no screen.
 */

export const NO_INPUT = Object.freeze({ forward: false, backward: false, left: false, right: false, drift: false, nitro: false });
const yawOf = (t) => Math.atan2(t.x, t.z);
// Staggered 2-column x 3-row starting grid (5 AI ahead + player in Row 3 right; centered in Time Trial).
// Lateral +/-2.4m & 3.5-4.0m staggered spacing fits cleanly inside 12m lead-in and 14m main roads with zero overlap.
const RIVAL_GRID = [
  { ahead: 17.5, lat: -2.4 },
  { ahead: 14.5, lat: 2.4 },
  { ahead: 10.5, lat: -2.4 },
  { ahead: 7.5, lat: 2.4 },
  { ahead: 3.5, lat: -2.4 }
];
const PLAYER_GRID_LAT = 2.4;

/**
 * @param player  kart from createArcadeCar
 * @param rivals  [{ id, nameKey, color, car }] (empty = Time Trial)
 * @param cfg     DIFFICULTY entry, or null for Time Trial
 */
export function createRace({ trackId, laps, track, world, player, rivals = [], cfg = null, seed = Date.now() % 9973 }) {
  const totalLaps = track.isClosed ? laps || 3 : 1;
  const course = measureCourse(track, totalLaps);
  const line = buildRacingLine(track);
  const events = [];
  const pace = cfg?.trackPace?.[trackId] ?? 1;
  let runs = 0;

  const state = {
    trackId,
    totalLaps,
    started: false,
    finished: false,
    countdown: 3,
    clock: 0, // since GO; keeps running after the player finishes (rival finish times)
    totalTime: 0,
    currentLapTime: 0,
    lapTimes: [],
    bestLapTime: null, // best lap (or run, on the Grand Tour)
    newBest: false,
    lap: 1,
    nextCpIdx: 1,
    tigerWalkActive: track.hasLeadIn, // player still in the lead-in
    wrongWayTime: 0,
    position: null, // { place, total } in rival races
    place: null
  };

  const me = { you: true, color: '#f1b82d', car: player, ai: null, progress: null };
  const foes = rivals.map((r) => ({ you: false, stall: 0, stallDist: 0, ...r }));
  const racers = [me, ...foes];
  const others = racers.map((r) => racers.filter((o) => o !== r).map((o) => o.car.state));

  /** Pose `metres` past the start along the lead-in (or the main line), `lat` metres to the right. */
  function gridPose(metres, lat) {
    const fr = track.leadFrames || track.frames;
    const spacing = (track.leadFrames ? fr[fr.length - 1].arcLen / Math.max(1, fr.length - 1) : course.spacing) || 2;
    const f = fr[Math.min(fr.length - 1, Math.round(metres / spacing))];
    const lo = track.leadFrames ? -3.8 : f.leftOffset + CAR_RADIUS + 0.6;
    const hi = track.leadFrames ? 3.8 : f.rightOffset - CAR_RADIUS - 0.6;
    const safeLat = Math.max(lo, Math.min(hi, lat));
    return { pos: f.pos.clone().addScaledVector(f.right, safeLat), yaw: yawOf(f.tangent) };
  }

  function reset(bestLapTime = null) {
    runs++;
    Object.assign(state, {
      started: false, finished: false, countdown: 3, clock: 0, totalTime: 0, currentLapTime: 0, lapTimes: [], bestLapTime, newBest: false,
      lap: 1, nextCpIdx: 1, tigerWalkActive: track.hasLeadIn, wrongWayTime: 0, place: null,
      position: foes.length ? { place: racers.length, total: racers.length } : null
    });
    events.length = 0;
    const pPose = foes.length ? gridPose(0, PLAYER_GRID_LAT) : { pos: track.leadStart, yaw: track.leadYaw };
    player.spawn(pPose.pos, pPose.yaw, 40);
    me.progress = createProgress(track, course);
    foes.forEach((r, k) => {
      const slot = RIVAL_GRID[k] || { ahead: 4 + k * 3.5, lat: k % 2 ? 2.4 : -2.4 };
      const g = gridPose(slot.ahead, slot.lat);
      r.car.spawn(g.pos, g.yaw, 40);
      r.progress = createProgress(track, course);
      const rc = cfg.rivals[k % cfg.rivals.length];
      r.ai = createAIDriver(r.car, track, line, cfg, { ...rc, speedMul: rc.speedMul * pace }, seed + runs * 17 + k * 101);
      r.stall = r.stallDist = 0;
    });
    for (const r of racers) {
      r.progress.update(r.car.state.position, 0); // so the grid order is right during the countdown
      r.car.present(0, 1);
    }
  }

  /** Put a kart back on the road where it is (R key, or a stuck rival). */
  function putBack(r, onLine = false) {
    const s = r.car.state;
    if (r.progress.onLead) {
      const g = r.you ? { pos: track.leadStart, yaw: track.leadYaw } : gridPose(10, 0);
      r.car.spawn(g.pos, g.yaw, s.nitro);
      return;
    }
    const ok = Number.isFinite(s.position.x + s.position.z);
    const i = ok ? localNearest(track, s.position.x, s.position.z, r.progress.index).index : r.progress.index;
    const f = track.frames[i];
    let lat = onLine ? line.offset[i] : 0;
    // Avoid respawning directly on top of another kart in a 6-kart pack
    const lo = f.leftOffset + CAR_RADIUS + 0.5, hi = f.rightOffset - CAR_RADIUS - 0.5;
    for (const o of racers) {
      if (o === r) continue;
      const ox = o.car.state.position.x, oz = o.car.state.position.z;
      const sx = f.pos.x + f.right.x * lat, sz = f.pos.z + f.right.z * lat;
      if (Math.hypot(ox - sx, oz - sz) < CAR_RADIUS * 2.4) {
        lat = lat >= 0 ? Math.max(lo, lat - 3.2) : Math.min(hi, lat + 3.2);
      }
    }
    r.car.spawn(f.pos.clone().addScaledVector(f.right, Math.max(lo, Math.min(hi, lat))), yawOf(f.tangent), s.nitro);
  }

  /** Finished karts by time, then by distance covered. */
  function standings() {
    return racers
      .map((r) => ({ you: r.you, nameKey: r.nameKey, color: r.color, dist: r.progress.dist, time: r.progress.finishTime }))
      .sort((a, b) => {
        if (a.time != null && b.time != null) return a.time - b.time;
        if (a.time != null) return -1;
        if (b.time != null) return 1;
        return b.dist - a.dist;
      });
  }

  /** Result table: karts still driving get an estimated time from their pace so far. */
  function ranking() {
    if (!foes.length) return null;
    return standings()
      .map((e) => {
        if (e.time != null) return { ...e, estimated: false };
        const avg = Math.max(14, (e.dist / Math.max(1, state.clock)) * 0.98);
        return { ...e, time: state.clock + Math.max(0, course.raceLength - e.dist) / avg, estimated: true };
      })
      .sort((a, b) => a.time - b.time);
  }

  function closeLap(ev) {
    const time = track.isClosed ? state.currentLapTime : state.totalTime;
    state.lapTimes.push(time);
    const improved = state.bestLapTime === null || time < state.bestLapTime;
    if (improved) {
      state.bestLapTime = time;
      state.newBest = true;
    }
    state.currentLapTime = 0;
    events.push({ ...ev, time, improved });
  }

  function onPlayerEvent(ev) {
    if (ev.type === 'finish') {
      state.finished = true;
      closeLap(ev);
      state.place = foes.length ? standings().findIndex((e) => e.you) + 1 : null;
    } else if (ev.type === 'lap') closeLap(ev);
    else events.push(ev);
  }

  function watchWrongWay(dt) {
    const s = player.state, p = me.progress;
    if (p.onLead || Math.abs(s.speed) <= 4) return;
    const t = track.frames[p.index].tangent;
    const facing = Math.sin(s.heading) * t.x + Math.cos(s.heading) * t.z;
    if (p.delta < 0 || facing < -0.3) state.wrongWayTime += dt;
    else if (p.delta > 0) state.wrongWayTime = Math.max(0, state.wrongWayTime - dt * 2);
  }

  function step(dt, input) {
    if (!state.started && !state.finished) {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.started = true;
        state.countdown = 0;
      }
    }
    if (state.started) {
      state.clock += dt;
      if (!state.finished) {
        state.totalTime += dt;
        state.currentLapTime += dt;
      }
    }

    racers.forEach((r, i) => {
      const p = r.progress, s = r.car.state;
      let inp = NO_INPUT;
      if (r.you) {
        if (state.started && !state.finished) inp = input;
      } else if (state.started) {
        inp = r.ai.update(dt, {
          leadActive: p.onLead,
          time: state.clock,
          player: state.finished ? null : player.state,
          gap: state.finished ? null : p.dist - me.progress.dist,
          others: others[i],
          coolDown: p.finishTime != null,
          parked: p.finishTime != null && !track.isClosed
        });
      }
      r.car.step(dt, inp, { track, world, lead: p.onLead });
      if (!Number.isFinite(s.position.x + s.position.z + s.speed)) putBack(r); // never let a bad step escape
      if (!state.started) return;
      const ev = p.update(s.position, state.clock);
      if (r.you) {
        if (ev) onPlayerEvent(ev);
      } else if (ev?.type === 'finish') events.push({ type: 'rivalFinish' });
      else if (p.finishTime == null) {
        // stuck or lost: back onto the racing line
        r.stall += dt;
        if (p.dist > r.stallDist + 6) {
          r.stall = 0;
          r.stallDist = p.dist;
        } else if (r.stall > 6) {
          putBack(r, true);
          r.stall = 0;
          r.stallDist = p.dist;
        }
      }
    });

    if (foes.length) {
      for (const h of resolveCarCollisions(racers, dt)) {
        // a shove must never push a kart through a wall
        for (const r of [h.a, h.b]) track.walls.resolve(r.car.state.position, r.car.state.velocity, CAR_RADIUS, null, r.progress.onLead);
      }
      if (!state.finished) state.position.place = standings().findIndex((e) => e.you) + 1;
    }
    if (state.started && !state.finished) watchWrongWay(dt);
    state.lap = me.progress.lap;
    state.nextCpIdx = me.progress.nextCp;
    state.tigerWalkActive = me.progress.onLead;
  }

  return {
    state,
    events,
    racers,
    me,
    rivals: foes,
    course,
    line,
    step,
    reset,
    ranking,
    respawnPlayer() {
      putBack(me);
      state.wrongWayTime = 0;
    }
  };
}
