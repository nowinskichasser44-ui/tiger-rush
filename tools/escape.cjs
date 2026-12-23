// Acceptance test: can a kart ever leave the track? Drives wildly (random hard steering, drifting,
// nitro, reversing into walls) at both 60 Hz and coarse 20 Hz steps and counts wall crossings.
// Usage:  node tools/escape.cjs [tracks|all] [baseUrl] [simulated minutes per track = 30]
const { launch, openTrack, pool, trackList } = require('./lib.cjs');
const base = process.argv[3] || 'http://localhost:5173';
const minutes = +(process.argv[4] || 30);

(async () => {
  const browser = await launch();
  const rows = await pool(trackList(process.argv[2]), async (track) => {
    const page = await openTrack(browser, base, track);
    const r = await page.evaluate(async (minutes) => {
      const T = window.__tr, sim = T.sim, R = sim.state, segs = T.track.walls.segs, s = T.car.state;
      T.freeze(true);
      const inp = { forward: true, backward: false, left: false, right: false, drift: false, nitro: false };
      const out = { crossings: 0, lost: 0, hits: 0, stuck: 0, where: [] };
      const CELL = 20, grid = new Map(); // walls near a point
      segs.forEach((w) => {
        const seen = new Set();
        for (let k = 0; k <= 4; k++) {
          const x = Math.floor((w.ax + ((w.bx - w.ax) * k) / 4) / CELL), z = Math.floor((w.az + ((w.bz - w.az) * k) / 4) / CELL);
          for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) seen.add(`${x + i},${z + j}`);
        }
        for (const c of seen) (grid.get(c) || grid.set(c, []).get(c)).push(w);
      });
      for (const dt of [1 / 60, 1 / 20]) {
        sim.reset();
        let until = 0, slow = 0;
        const steps = (minutes * 30) / dt;
        for (let i = 0; i < steps; i++) {
          if (R.finished || i % Math.round(45 / dt) === 0) { sim.reset(); R.countdown = 0; until = i * dt + 4; inp.forward = Math.random() < 0.4; inp.backward = !inp.forward; inp.left = Math.random() < 0.5; inp.right = !inp.left; }
          const t = i * dt, px = s.position.x, pz = s.position.z, lead = R.tigerWalkActive;
          if (t > until) {
            until = t + 0.3 + Math.random() * 1.6;
            const m = Math.random();
            inp.left = m < 0.4; inp.right = m > 0.6;
            inp.drift = Math.random() < 0.5; inp.nitro = Math.random() < 0.6;
            inp.backward = Math.random() < 0.08; inp.forward = !inp.backward;
          }
          if (slow > 1.5) { inp.forward = !inp.forward; inp.backward = !inp.forward; until = t + 0.8; slow = 0; }
          sim.step(dt, inp);
          out.hits += s.events.filter((e) => e.type === 'hit').length;
          s.events.length = sim.events.length = 0;
          slow = Math.abs(s.speed) < 1.5 && R.started ? slow + dt : 0;
          if (R.tigerWalkActive !== lead) continue;
          for (const w of grid.get(`${Math.floor(px / CELL)},${Math.floor(pz / CELL)}`) || []) {
            if ((w.gate && lead) || (w.lead && !lead)) continue;
            const a = (px - w.ax) * w.nx + (pz - w.az) * w.nz, b = (s.position.x - w.ax) * w.nx + (s.position.z - w.az) * w.nz;
            if (a < 0 || b >= -0.02) continue;
            const u = a / (a - b), ix = px + (s.position.x - px) * u, iz = pz + (s.position.z - pz) * u;
            const al = (ix - w.ax) * w.tx + (iz - w.az) * w.tz;
            if (al >= 0 && al <= Math.hypot(w.bx - w.ax, w.bz - w.az)) {
              out.crossings++;
              if (out.where.length < 5) out.where.push([Math.round(ix), Math.round(-iz), +(1 / dt).toFixed()]);
            }
          }
          if (lead) {
            // on the lead-in: must stay by its centre line until it reaches the main road
            const near = Math.min(...T.track.leadFrames.map((f) => Math.hypot(f.pos.x - s.position.x, f.pos.z - s.position.z)));
            const main = T.track.getNearestTrackFrame(s.position.x, s.position.z).dist;
            if (near > 11 && main > 14) { out.lost++; if (out.where.length < 5) out.where.push(['lost', Math.round(s.position.x), Math.round(-s.position.z)]); sim.respawnPlayer(); }
          } else {
            const n = T.track.getNearestTrackFrame(s.position.x, s.position.z), f = n.frame;
            if (n.dist > Math.max(-f.leftOffset, f.rightOffset) + 3) { out.lost++; if (out.where.length < 5) out.where.push(['lost', Math.round(s.position.x), Math.round(-s.position.z)]); sim.respawnPlayer(); }
          }
        }
      }
      return out;
    }, minutes);
    const ok = !r.crossings && !r.lost && !page.errors.length;
    console.log(`${track.padEnd(9)} ${ok ? 'PASS' : 'FAIL'}  ${minutes} min  ${JSON.stringify(r)}${page.errors.join(' | ')}`);
    await page.context().close();
    return ok;
  });
  await browser.close();
  process.exit(rows.every(Boolean) ? 0 : 1);
})();
