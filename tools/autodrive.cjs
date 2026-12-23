// Acceptance test: an autopilot drives whole races through the real rules and physics (headless,
// fixed 60 Hz, no rendering) and checks lap count, top speed, time off the road and wrong-way time.
// Usage:  npm run dev   (in another terminal)
//         node tools/autodrive.cjs [tracks|all] [baseUrl]
const { launch, openTrack, pool, trackList } = require('./lib.cjs');
const base = process.argv[3] || 'http://localhost:5173';

(async () => {
  const browser = await launch();
  const rows = await pool(trackList(process.argv[2]), async (track) => {
    const page = await openTrack(browser, base, track);
    const r = await page.evaluate(async () => {
      const { createAIDriver } = await import('/src/ai.js');
      const T = window.__tr, sim = T.sim, R = sim.state;
      T.freeze(true);
      sim.reset();
      const cfg = { drift: 0.6, tierGoal: 2, nitro: 1, noise: 0.5, mistake: 0, rubber: { lead: 1e9, slow: 0, trail: 1e9, fast: 0 } };
      const bot = createAIDriver(T.car, T.track, sim.line, cfg, { speedMul: 1, cornerK: 0.85 }, 7);
      let maxKmh = 0, off = 0, n = 0, wrong = 0;
      const seen = [];
      for (let i = 0; i < 60 * 600 && !R.finished; i++) {
        sim.step(1 / 60, bot.update(1 / 60, { leadActive: R.tigerWalkActive, time: R.clock, player: null, gap: null }));
        for (const e of sim.events) seen.push(e.type);
        sim.events.length = 0;
        const s = T.car.state;
        maxKmh = Math.max(maxKmh, s.speed * 3.6);
        wrong = Math.max(wrong, R.wrongWayTime);
        n++;
        if (s.surface === 'grass' || s.surface === 'offtrack') off++;
      }
      return {
        finished: R.finished, laps: R.lapTimes.map((x) => +x.toFixed(2)), wantLaps: R.totalLaps, total: +R.totalTime.toFixed(2),
        maxKmh: Math.round(maxKmh), offRoadPct: +((100 * off) / n).toFixed(1), wrongWay: +wrong.toFixed(2), checkpoints: seen.filter((x) => x !== 'finish').length
      };
    });
    const ok = r.finished && r.laps.length === r.wantLaps && r.maxKmh <= 145 && r.offRoadPct < 2 && r.wrongWay < 0.8 && !page.errors.length;
    console.log(`${track.padEnd(9)} ${ok ? 'PASS' : 'FAIL'}  ${JSON.stringify(r)}${page.errors.length ? ` errors: ${page.errors.join(' | ')}` : ''}`);
    await page.context().close();
    return ok;
  });
  await browser.close();
  process.exit(rows.every(Boolean) ? 0 : 1);
})();
