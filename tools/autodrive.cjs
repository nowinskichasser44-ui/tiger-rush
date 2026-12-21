// Acceptance test: autopilot drives a full race (circuit or point-to-point) and reports
// lap times, top speed, off-track samples, wrong-way time and console errors.
// Usage:  npm run dev   (in another terminal)
//         npx playwright install chromium   (once)
//         node tools/autodrive.cjs [trackId] [baseUrl] [maxSeconds]
// Needs the DEV hook window.__tr = { track, car, race, input, ... } (see src/main.js).
const { chromium } = require('playwright');
const trackId = process.argv[2] || 'quad';
const base = process.argv[3] || 'http://localhost:5173/';
const maxSec = +(process.argv[4] || 600);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${base}?track=${trackId}`);
  await page.waitForFunction(() => window.__tr, null, { timeout: 60000 });
  await page.evaluate(() => {
    const T = window.__tr;
    const lead = (T.track.leadIn2D || []).map(([x, y]) => ({ x, z: -y }));
    const closed = T.track.isClosed !== false;
    const idxOf = (i, n) => (closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i)));
    const S = (window.__stat = { maxKmh: 0, offTrack: 0, samples: 0, wrongWay: 0 });
    setInterval(() => {
      const c = T.car.state, p = c.position, inp = T.input, F = T.track.frames, n = F.length;
      let tgt;
      const near = T.track.getNearestTrackFrame(p.x, p.z);
      if (T.race.tigerWalkActive && lead.length) {
        let bi = 0, bd = 1e9;
        lead.forEach((q, i) => { const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd) { bd = d; bi = i; } });
        tgt = bi >= lead.length - 2 ? F[idxOf(near.index + 6, n)].pos : lead[bi + 1];
      } else {
        const look = Math.round(4 + Math.abs(c.speed) * 0.22);
        tgt = F[idxOf(near.index + look, n)].pos;
        S.samples++;
        const f = near.frame;
        const maxHalf = f ? Math.max(-f.leftOffset, f.rightOffset) : T.track.halfWidth;
        if (near.dist > maxHalf) S.offTrack++;
      }
      const hx = Math.sin(c.heading), hz = Math.cos(c.heading), dx = tgt.x - p.x, dz = tgt.z - p.z;
      const ang = Math.atan2(hx * dz - hz * dx, hx * dx + hz * dz);
      inp.left = ang < -0.04; inp.right = ang > 0.04; inp.forward = true; inp.backward = false;

      // Look ahead for tight bends (e.g., Memorial Union arch, Downtown 90° turns, Rock M entry)
      const t0 = F[near.index].tangent;
      const t6 = F[idxOf(near.index + 6, n)].tangent;
      const t12 = F[idxOf(near.index + 12, n)].tangent;
      const t18 = F[idxOf(near.index + 18, n)].tangent;
      const turn6 = Math.acos(Math.max(-1, Math.min(1, t0.x * t6.x + t0.z * t6.z)));
      const turn12 = Math.acos(Math.max(-1, Math.min(1, t0.x * t12.x + t0.z * t12.z)));
      const turn18 = Math.acos(Math.max(-1, Math.min(1, t6.x * t18.x + t6.z * t18.z)));
      const spd = Math.abs(c.speed);
      if (!T.race.tigerWalkActive) {
        if ((turn6 > 0.65 || turn12 > 1.2) && spd > 10) {
          inp.forward = false; inp.backward = true;
        } else if ((turn12 > 0.85 || turn18 > 1.0) && spd > 15) {
          inp.forward = false; inp.backward = true;
        } else if (Math.abs(ang) > 0.45 && spd > 12) {
          inp.forward = false; inp.backward = true;
        }
      }
      S.maxKmh = Math.max(S.maxKmh, spd * 3.6);
      S.wrongWay = Math.max(S.wrongWay, T.race.wrongWayTime || 0);
      Object.assign(S, { lap: T.race.lap, finished: T.race.finished, total: T.race.totalTime, laps: T.race.lapTimes });
    }, 16);
  });
  const t0 = Date.now();
  let s;
  while ((Date.now() - t0) / 1000 < maxSec) {
    await page.waitForTimeout(3000);
    s = await page.evaluate(() => window.__stat);
    if (s.finished) break;
  }
  await page.screenshot({ path: `autodrive_${trackId}.png` });
  const result = {
    track: trackId,
    finished: !!s.finished,
    lapTimes: (s.laps || []).map((t) => +t.toFixed(2)),
    total: +(s.total || 0).toFixed(2),
    maxKmh: Math.round(s.maxKmh),
    offTrackPct: +((100 * s.offTrack) / Math.max(1, s.samples)).toFixed(1),
    maxWrongWaySec: +s.wrongWay.toFixed(2),
    errors,
  };
  console.log(JSON.stringify(result, null, 2));
  const pass = result.finished && errors.length === 0 && result.maxKmh <= 145 && result.offTrackPct < 8 && result.maxWrongWaySec < 0.8;
  console.log(pass ? 'PASS' : 'FAIL');
  await browser.close();
  process.exit(pass ? 0 : 1);
})();
