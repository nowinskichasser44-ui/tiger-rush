// Acceptance test: nothing solid may stand inside the drivable road at kart height.
// For every 4 m of track it casts rays across the road at 1.2 m height, from both
// sides (so a wall that starts inside the road is still hit), and reports any mesh hit.
// Overhead structures (arches, skybridges) pass as long as nothing reaches down to 1.2 m.
// Usage:  npm run dev
//         node tools/corridor_scan.cjs [trackId|all] [baseUrl]
// Needs the DEV hook window.__tr (see src/main.js). Exit code 0 = PASS.
const { launch, openTrack, pool, trackList } = require('./lib.cjs');
const base = process.argv[3] || 'http://localhost:5173';

(async () => {
  const browser = await launch();
  let failed = 0;
  await pool(trackList(process.argv[2]), async (t) => {
    const page = await openTrack(browser, base, t);
    const hits = await page.evaluate(async () => {
      const THREE = await import('/node_modules/.vite/deps/three.js');
      const T = window.__tr;
      const F = T.track.frames, n = F.length, rc = new THREE.Raycaster(), out = [];
      const carParts = new Set();
      T.car.visual?.root?.traverse?.((o) => carParts.add(o));
      const targets = [];
      T.scene.traverse((o) => { if (o.isMesh && o.name !== 'Sky' && !o.material.transparent && !carParts.has(o)) targets.push(o); });
      for (let i = 0; i < n; i += 2) {
        const f = F[i];
        const L = -(f.leftOffset ?? -T.track.halfWidth), R = f.rightOffset ?? T.track.halfWidth;
        const hw = Math.min(L, R, T.track.halfWidth) - 0.3;
        for (const dir of [1, -1]) {
          rc.set(new THREE.Vector3(f.pos.x - f.right.x * hw * dir, 1.2, f.pos.z - f.right.z * hw * dir),
                 new THREE.Vector3(f.right.x * dir, 0, f.right.z * dir));
          rc.far = 2 * hw;
          const h = rc.intersectObjects(targets, false)[0];
          if (h) {
            let nm = h.object.name, q = h.object;
            while (!nm && q.parent) { q = q.parent; nm = q.name; }
            out.push({ i, x: Math.round(f.pos.x), y: Math.round(-f.pos.z), obj: `${nm || '?'}/${h.object.geometry.type}` });
            break;
          }
        }
      }
      return out;
    });
    const clusters = [];
    for (const h of hits) {
      const c = clusters[clusters.length - 1];
      if (c && h.i - c.end <= 4) { c.end = h.i; c.objs.add(h.obj); }
      else clusters.push({ start: h.i, end: h.i, at: [h.x, h.y], objs: new Set([h.obj]) });
    }
    console.log(`${t.padEnd(9)} ${clusters.length ? 'FAIL' : 'PASS'}  blocked samples: ${hits.length}`);
    for (const c of clusters) console.log(`   map (${c.at}) over ~${(c.end - c.start) * 2 + 2} m: ${[...c.objs].join(', ')}`);
    if (clusters.length) failed++;
    await page.context().close();
  });
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
