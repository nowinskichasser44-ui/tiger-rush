// Shared by the test tools: launch Chromium, open a track, run jobs a few pages at a time.
const { chromium } = require('playwright');
const ALL_TRACKS = ['rec', 'quad', 'lowry', 'stadium', 'downtown', 'grand'];
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const launch = () => chromium.launch({ args }).catch(() => chromium.launch({ args, executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium' }));

async function openTrack(browser, base, track, { difficulty = 'tt', viewport = { width: 320, height: 180 }, settings = {} } = {}) {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.addInitScript((s) => localStorage.setItem('tiger_rush_settings_v1', JSON.stringify(s)), { difficulty, seenDriftTip: true, muted: true, quality: 'low', ...settings });
  await page.goto(`${base.replace(/\/$/, '')}/?track=${track}`);
  for (let t = 0; !(await page.evaluate(() => !!window.__tr?.sim).catch(() => false)); t += 200) {
    if (page.errors.length || t > 90000) throw new Error(`${track} did not load: ${page.errors.join(' | ') || 'timeout'}`);
    await page.waitForTimeout(200);
  }
  return page;
}

async function pool(jobs, run, size = 3) {
  const queue = [...jobs];
  const out = [];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) out.push(await run(queue.shift()));
  }));
  return out;
}

const trackList = (arg) => (!arg || arg === 'all' ? ALL_TRACKS : arg.split(','));
module.exports = { ALL_TRACKS, launch, openTrack, pool, trackList };
