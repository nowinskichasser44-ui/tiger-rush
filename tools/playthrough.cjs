// Acceptance test: click through the whole game like a player, on desktop and on a phone.
// title -> how-to -> difficulty -> track -> race (drift, turbo, nitro) -> pause -> restart -> finish
// -> back to tracks. Fails on any page error, missing element or wrong state. Saves screenshots.
// Usage:  node tools/playthrough.cjs [baseUrl] [outDir] [desktop|phone|all]
const { devices } = require('playwright');
const { launch } = require('./lib.cjs');
const base = process.argv[2] || 'http://localhost:5173';
const out = process.argv[3] || '/tmp';
const which = process.argv[4] || 'all';

async function run(browser, name) {
  const phone = name === 'phone';
  const ctx = await browser.newContext(phone ? devices['iPhone 13 landscape'] : { viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const step = (ok, what) => { if (!ok) errors.push(`FAILED: ${what}`); };
  const shot = (n) => p.screenshot({ path: `${out}/play_${name}_${n}.png`, scale: 'css' });
  const hit = (sel) => (phone ? p.tap(sel) : p.click(sel));
  const S = (fn, a) => p.evaluate(fn, a);
  await p.addInitScript(() => { if (!localStorage.getItem('tiger_rush_settings_v1')) localStorage.setItem('tiger_rush_settings_v1', JSON.stringify({ seenDriftTip: true, quality: 'low' })); });

  await p.goto(`${base}/`);
  await p.waitForSelector('#btn-play', { state: 'visible', timeout: 90000 });
  await p.waitForTimeout(500);
  await shot('1title');
  await hit('#btn-play');
  await p.waitForSelector('.diff-btn', { state: 'visible' });
  await hit('.diff-hard');
  await hit('.diff-normal');
  await shot('2select');
  await hit('.track-card >> nth=0');
  await p.waitForFunction(() => window.__tr?.sim?.state.trackId === 'rec' && !document.querySelector('#screen-select:not(.hidden)'), null, { timeout: 90000 }).catch(() => step(false, 'track did not start'));
  step(await S(() => __tr.rivals.length === 2 && __tr.difficulty === 'normal'), 'two rivals on Normal');
  await p.waitForTimeout(600);
  await shot('3grid');
  await S(() => { __tr.sim.state.countdown = 0.01; });

  // drive with the real controls: the test only steers the input object on phones
  const key = async (k, down) => (phone ? S(([k, d]) => { __tr.input[k] = d; }, [{ KeyW: 'forward', KeyA: 'left', KeyD: 'right', Space: 'drift', ShiftLeft: 'nitro' }[k], down]) : p.keyboard[down ? 'down' : 'up'](k));
  await key('KeyW', true);
  await p.waitForFunction(() => __tr.car.state.speed > 16, null, { timeout: 40000 }).catch(() => step(false, 'kart does not accelerate'));
  await key('KeyA', true); await key('Space', true);
  await p.waitForFunction(() => __tr.car.state.driftTier >= 1, null, { timeout: 40000 }).catch(() => step(false, 'no drift tier reached'));
  await shot('4drift');
  await key('Space', false); await key('KeyA', false);
  await p.waitForTimeout(120);
  await shot('5turbo');
  await S(() => { __tr.car.state.nitro = 100; __tr.car.state.nitroCharge = 1; });
  await key('ShiftLeft', true);
  await p.waitForTimeout(700);
  await shot('6nitro');
  await key('ShiftLeft', false); await key('KeyW', false);

  await hit('#btn-hud-pause');
  await p.waitForSelector('#btn-resume', { state: 'visible' });
  const t0 = await S(() => __tr.sim.state.clock);
  await p.waitForTimeout(500);
  step((await S(() => __tr.sim.state.clock)) === t0, 'race clock runs while paused');
  await shot('7pause');
  await hit('#btn-pause-restart');
  await p.waitForFunction(() => !__tr.sim.state.started && __tr.sim.state.lap <= 1, null, { timeout: 10000 }).catch(() => step(false, 'restart'));

  // let an autopilot finish the race quickly, then hand back to the normal loop for the result screen
  await S(async () => {
    const { createAIDriver } = await import('/src/ai.js');
    const T = __tr, sim = T.sim, R = sim.state;
    T.freeze(true);
    const bot = createAIDriver(T.car, T.track, sim.line, { drift: 0.6, tierGoal: 2, nitro: 1, noise: 0.5, mistake: 0, rubber: { lead: 1e9, slow: 0, trail: 1e9, fast: 0 } }, { speedMul: 1, cornerK: 0.85 }, 7);
    for (let i = 0; i < 36000 && !R.finished; i++) {
      sim.step(1 / 60, bot.update(1 / 60, { leadActive: R.tigerWalkActive, time: R.clock, player: null, gap: null }));
      if (!R.finished) sim.events.length = 0;
    }
    T.freeze(false);
  });
  await p.waitForSelector('#finish-overlay:not(.hidden)', { state: 'visible', timeout: 20000 }).catch(() => step(false, 'finish screen'));
  await p.waitForTimeout(700);
  await shot('8finish');
  step((await S(() => document.querySelector('#finish-ranking')?.children.length)) === 3, 'ranking lists three racers');
  await hit('#btn-back-menu');
  await p.waitForSelector('.track-card', { state: 'visible', timeout: 30000 }).catch(() => step(false, 'back to track select'));
  await ctx.close();
  console.log(`${name.padEnd(8)} ${errors.length ? 'FAIL' : 'PASS'} ${errors.join(' | ')}`);
  return !errors.length;
}

(async () => {
  const browser = await launch();
  const ok = await Promise.all((which === 'all' ? ['desktop', 'phone'] : [which]).map((n) => run(browser, n).catch((e) => (console.log(`${n} FAIL ${e.message}`), false))));
  await browser.close();
  process.exit(ok.every(Boolean) ? 0 : 1);
})();
