import { closestPointOnSegment2D } from '../geo.js';

/** Nearest main-track frame, searching only near a hint so parallel legs are never confused. */
export function localNearest(track, x, z, hint, win = 24) {
  const F = track.frames;
  const n = F.length;
  if (hint == null || hint < 0) {
    const r = track.getNearestTrackFrame(x, z);
    return { index: r.index, dist: r.dist, t: 0 };
  }
  let best = Infinity, bi = hint, bt = 0;
  for (let k = -win; k <= win; k++) {
    let i = hint + k;
    if (track.isClosed) i = ((i % n) + n) % n;
    else if (i < 0 || i >= n - 1) continue;
    const a = F[i].pos, b = F[(i + 1) % n].pos;
    const r = closestPointOnSegment2D(x, z, a.x, a.z, b.x, b.z);
    if (r.distSq < best) {
      best = r.distSq;
      bi = i;
      const L2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1;
      bt = ((r.cx - a.x) * (b.x - a.x) + (r.cy - a.z) * (b.z - a.z)) / L2;
    }
  }
  return { index: bi, dist: Math.sqrt(best), t: bt };
}

/** Shared, read-only course measurements for every kart's progress tracker. */
export function measureCourse(track, totalLaps) {
  const leadPts = (track.leadIn2D || []).map(([x, y]) => ({ x, z: -y }));
  const leadCum = [0];
  for (let i = 1; i < leadPts.length; i++) leadCum.push(leadCum[i - 1] + Math.hypot(leadPts[i].x - leadPts[i - 1].x, leadPts[i].z - leadPts[i - 1].z));
  const leadLen = leadCum[leadCum.length - 1];
  const end = leadPts[leadPts.length - 1];
  return {
    leadPts,
    leadCum,
    leadLen,
    mergeIdx: end ? track.getNearestTrackFrame(end.x, end.z).index : 0,
    spacing: track.totalLength / track.frames.length,
    totalLaps,
    raceLength: leadLen + track.totalLength * totalLaps
  };
}

/**
 * One kart's place in the race: distance covered, current lap and next checkpoint. The player and
 * the rivals use the same tracker, so everyone races to exactly the same rules.
 */
export function createProgress(track, course) {
  const n = track.frames.length;
  const cps = track.checkpoints;
  const p = {
    onLead: track.hasLeadIn,
    index: track.hasLeadIn ? course.mergeIdx : track.getNearestTrackFrame(track.leadStart.x, track.leadStart.z).index,
    delta: 0, // frames moved in the last update (< 0 = going backwards)
    dist: 0,
    nextCp: 1,
    lap: 1,
    finishTime: null
  };
  let acc = 0;

  function leadDistance(x, z) {
    const { leadPts: L, leadCum } = course;
    let best = Infinity, d = 0;
    for (let i = 0; i < L.length - 1; i++) {
      const r = closestPointOnSegment2D(x, z, L[i].x, L[i].z, L[i + 1].x, L[i + 1].z);
      if (r.distSq < best) {
        best = r.distSq;
        d = leadCum[i] + Math.hypot(r.cx - L[i].x, r.cy - L[i].z);
      }
    }
    return d;
  }

  function measure(pos) {
    p.delta = 0;
    if (p.onLead) {
      p.dist = leadDistance(pos.x, pos.z);
      return;
    }
    let r = localNearest(track, pos.x, pos.z, p.index);
    if (r.dist > 40) r = localNearest(track, pos.x, pos.z, null); // teleported: find it again
    let d = r.index - p.index;
    if (track.isClosed) {
      if (d > n / 2) d -= n;
      if (d < -n / 2) d += n;
    }
    acc += d;
    p.delta = d;
    p.index = r.index;
    p.dist = course.leadLen + (acc + r.t) * course.spacing;
  }

  /** Returns null or { type: 'checkpoint' | 'merge' | 'lap' | 'finish', cp }. */
  function checkpoint(pos, clock) {
    const cp = cps[p.nextCp];
    if (p.finishTime != null || !cp) return null;
    const dx = pos.x - cp.pos.x, dz = pos.z - cp.pos.z;
    if (dx * dx + dz * dz > cp.triggerRadius * cp.triggerRadius) return null;
    const finish = () => {
      p.finishTime = clock;
      return { type: 'finish', cp };
    };
    if (!track.isClosed) {
      // point to point (Grand Tour)
      if (p.nextCp >= cps.length - 1) return finish();
      p.nextCp++;
      return { type: 'checkpoint', cp };
    }
    const line = track.hasLeadIn ? 1 : 0; // checkpoint that closes a lap
    if (p.onLead && p.nextCp === 1) {
      // lead-in done: this kart joins the main loop
      p.onLead = false;
      p.index = course.mergeIdx;
      acc = 0;
      p.nextCp = 2;
      return { type: 'merge', cp };
    }
    if (p.nextCp === line) {
      if (p.lap >= course.totalLaps) return finish();
      p.lap++;
      p.nextCp = line + 1;
      return { type: 'lap', cp };
    }
    p.nextCp = p.nextCp === cps.length - 1 ? line : p.nextCp + 1;
    return { type: 'checkpoint', cp };
  }

  /** Call once per physics step, after the kart moved. */
  p.update = (pos, clock) => {
    const ev = checkpoint(pos, clock);
    measure(pos);
    return ev;
  };
  return p;
}
