/*
 * Headless race simulator for AI calibration (v0.6).
 *
 *   npm run dev        (in another terminal)
 *   node tools/ai_sim.cjs [base=http://localhost:5173] [races-per-cell=12] [tracks=all] [diffs=easy,normal,hard]
 *
 * For each track × difficulty × player profile it runs whole races at a fixed 60 Hz step with
 * rendering frozen, through the game's real kart physics, checkpoints and collisions. The
 * "player" is driven by the same AI driver with a human-like profile (no manners, no rubber band):
 *   casual  — brakes early, rarely drifts, wobbles, makes mistakes
 *   average — drifts some corners for a blue mini-turbo, uses nitro, occasional mistakes
 *   skilled — drifts nearly every corner to an orange turbo, tight lines, few mistakes
 * `pace` stands in for the time a human loses to wall scrapes, late braking and untidy drifts
 * (a bot is otherwise far more consistent than a person): an assumption, tune against play tests.
 *   crowd   — ordinary players of mixed ability (see below); the number to tune Normal against
 * Output: win rate (1st place) and average place per cell, as JSON on stdout + a table.
 */
const { launch, openTrack, pool, trackList } = require('./lib.cjs');

const PROFILES = {
  casual: { pace: 0.86, cornerK: 0.72, drift: 0.2, tierGoal: 1, nitro: 0.4, noise: 1.6, mistake: 0.25 },
  average: { pace: 0.94, cornerK: 0.82, drift: 0.55, tierGoal: 1, nitro: 0.8, noise: 1.0, mistake: 0.12 },
  skilled: { pace: 1.0, cornerK: 0.93, drift: 0.9, tierGoal: 2, nitro: 1, noise: 0.45, mistake: 0.04 }
};
// 'crowd' = ordinary players of mixed ability: one race each at evenly spread skill percentiles,
// so its win rate reads directly as "share of normal people who win".
const crowd = (n) =>
  Array.from({ length: n }, (_, i) => {
    const p = (i + 0.5) / n;
    const q = Math.max(-2, Math.min(2, 1.7 * Math.log(p / (1 - p)) * 0.345)); // ~ normal deviate
    const at = (mid, spread, lo, hi) => Math.max(lo, Math.min(hi, mid + spread * q));
    return { pace: at(0.94, 0.03, 0.8, 1), cornerK: at(0.82, 0.05, 0.6, 0.95), drift: at(0.5, 0.2, 0, 1), tierGoal: q > 1 ? 2 : 1, nitro: at(0.7, 0.2, 0.1, 1), noise: at(1, -0.3, 0.3, 2), mistake: at(0.13, -0.05, 0.03, 0.3) };
  });

(async () => {
  const [base = 'http://localhost:5173', perCell = '12', tracksArg = 'all', diffsArg = 'easy,normal,hard', profArg = 'crowd,skilled'] = process.argv.slice(2);
  const diffs = diffsArg.split(',');
  const browser = await launch();
  const results = [];
  const jobs = trackList(tracksArg).flatMap((track) => diffs.map((diff) => ({ track, diff })));
  await pool(jobs, async ({ track, diff }) => {
      const page = await openTrack(browser, base, track, { difficulty: diff });
      for (const prof of profArg.split(',')) {
        const cell = await page.evaluate(async (profs) => {
          const { createAIDriver } = await import('/src/ai.js');
          const T = window.__tr, sim = T.sim, R = sim.state, dt = 1 / 60;
          T.freeze(true);
          const out = [];
          for (let k = 0; k < profs.length; k++) {
            const prof = profs[k];
            const cfg = { ...prof, avoid: false, bump: 0, block: false, ram: 0, rubber: { lead: 1e9, slow: 0, trail: 1e9, fast: 0 } };
            sim.reset();
            const bot = createAIDriver(T.car, T.track, sim.line, cfg, { speedMul: prof.pace, cornerK: prof.cornerK }, 1000 + k * 31);
            const rivalStates = sim.rivals.map((r) => r.car.state);
            let stall = 0, lastD = 0, respawns = 0, bumps = 0, lead = 0, moving = 0;
            for (let step = 0; step < 60 * 600; step++) {
              const inp = bot.update(dt, { leadActive: R.tigerWalkActive, time: R.clock, player: null, gap: null, others: rivalStates });
              sim.step(dt, inp);
              bumps += T.car.state.events.filter((e) => e.type === 'bump').length;
              for (const r of sim.racers) r.car.state.events.length = 0;
              sim.events.length = 0;
              if (!R.started) continue;
              if (!R.finished) {
                moving++;
                if (R.position?.place === 1) lead++;
                const d = sim.me.progress.dist;
                stall += dt;
                if (d > lastD + 6) { stall = 0; lastD = d; }
                if (stall > 7) { sim.respawnPlayer(); stall = 0; respawns++; }
              } else if (sim.rivals.every((r) => r.progress.finishTime != null) || R.clock > R.totalTime + 90) break;
            }
            const times = sim.rivals.map((r) => r.progress.finishTime ?? 1e9);
            const me = R.finished ? R.totalTime : 1e9;
            out.push({ me, best: Math.min(...times), place: 1 + times.filter((x) => x < me).length, respawns, bumps, lead: lead / moving });
          }
          return out;
        }, prof === 'crowd' ? crowd(+perCell) : Array(+perCell).fill(PROFILES[prof]));
        const avg = (f) => cell.reduce((a, c) => a + f(c), 0) / cell.length;
        const row = {
          track, diff, prof, n: cell.length,
          winRate: avg((c) => (c.place === 1 ? 1 : 0)),
          margin: +avg((c) => c.best - c.me).toFixed(2), // seconds ahead (+) or behind (-) the best rival
          you: +avg((c) => c.me).toFixed(1),
          bumps: +avg((c) => c.bumps).toFixed(1),
          leadShare: +avg((c) => c.lead).toFixed(2),
          respawns: cell.reduce((a, c) => a + c.respawns, 0),
          dnf: cell.filter((c) => c.me > 1e8).length
        };
        results.push(row);
        console.error(`${track.padEnd(9)} ${diff.padEnd(7)} ${prof.padEnd(8)} win ${(row.winRate * 100).toFixed(0).padStart(3)}%  margin ${String(row.margin).padStart(6)}s  you ${row.you}s  bumps ${row.bumps}  led ${(row.leadShare * 100).toFixed(0)}%  dnf ${row.dnf}  resp ${row.respawns}`);
      }
      if (page.errors.length) console.error('errors', track, diff, page.errors);
      await page.context().close();
  });
  console.log(JSON.stringify(results));
  console.error('\nWin rate, all tracks:');
  for (const diff of diffs)
    for (const prof of profArg.split(',')) {
      const rs = results.filter((r) => r.diff === diff && r.prof === prof);
      const n = rs.reduce((a, r) => a + r.n, 0);
      console.error(`  ${`${diff}/${prof}`.padEnd(16)} ${((rs.reduce((a, r) => a + r.winRate * r.n, 0) / n) * 100).toFixed(0)}%  (${n} races)`);
    }
  await browser.close();
})();
