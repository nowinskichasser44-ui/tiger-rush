import '@fontsource/saira-condensed/500.css';
import '@fontsource/saira-condensed/700.css';
import '@fontsource/saira-condensed/800.css';
import './style.css';
import * as THREE from 'three';
import { buildTrack } from './track.js';
import { setupAtmosphere, getPresetForTrack, clearCachedResources } from './style.js';
import { buildCampusWorld } from './world.js';
import { createArcadeCar } from './car.js';
import { buildMizzouDressing } from './brand.js';
import { mergeStaticMeshes } from './merge.js';
import { createPerfGovernor } from './perf.js';
import { createHud, createTrackMenu, formatTime, loadBestRecords, saveBestRecord } from './hud.js';
import { t, applyDom, onLangChange, trackText, cpTitle } from './i18n/index.js';
import { settings, isTouchDevice, resolveQuality } from './settings.js';
import { createAudio } from './audio.js';
import { createTouchControls } from './touch.js';
import { createUI } from './ui.js';

const ATTRACT_TRACK = 'quad'; // live title-screen flyover: Francis Quad, the Columns and Jesse Hall

// Asset paths are relative to the page so the game works from any sub-folder.
// The single-file build (tools/build_single.mjs) inlines the JSON into window.__TR_DATA__.
async function fetchJson(path) {
  const inlined = window.__TR_DATA__?.[path];
  if (inlined) return inlined;
  const url = import.meta.env.BASE_URL + path;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

function disposeSceneObjects(scene) {
  const toRemove = [...scene.children];
  for (const obj of toRemove) {
    scene.remove(obj);
    obj.traverse?.((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m.map && m.map.isTexture) m.map.dispose();
          if (m.emissiveMap && m.emissiveMap.isTexture) m.emissiveMap.dispose();
          m.dispose?.();
        }
      }
      if (child.isInstancedMesh) child.dispose?.();
    });
  }
  clearCachedResources();
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function init() {
  if (isTouchDevice) document.documentElement.classList.add('touch');
  applyDom();

  const loadingOverlay = document.getElementById('loading-overlay');
  const statusEl = document.getElementById('loading-status');
  const loadingFact = document.getElementById('loading-fact');
  const canvas = document.getElementById('game-canvas');
  const hudTopRight = document.getElementById('hud-top-right');

  let quality = resolveQuality();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const perf = createPerfGovernor(renderer, {
    getBaseRatio: () => quality.pixelRatio,
    isAuto: () => settings.get('quality') === 'auto'
  });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.4, 1600);

  const audio = createAudio();

  statusEl.textContent = t('loading.data');
  const [tracksData, buildingsGeo, landuseGeo, roadsGeo] = await Promise.all([
    fetchJson('data/tracks.json'),
    fetchJson('data/buildings.geojson'),
    fetchJson('data/landuse.geojson'),
    fetchJson('data/roads_and_paths.geojson'),
    document.fonts?.load("italic 800 64px 'Saira Condensed'").catch(() => {})
  ]);

  /* ---------- input ---------- */
  const input = { forward: false, backward: false, left: false, right: false, drift: false, nitro: false };
  const NO_INPUT = Object.freeze({ forward: false, backward: false, left: false, right: false, drift: false, nitro: false });
  function clearInput() {
    for (const k of Object.keys(input)) input[k] = false;
    touch?.releaseAll();
  }
  const touch = createTouchControls(input, { onAny: () => audio.init() });

  /* ---------- app state ---------- */
  let screen = 'loading'; // loading | title | select | race
  let paused = false;
  let session = null; // race session
  let attract = null; // title flyover session

  function buildScene(trackId) {
    quality = resolveQuality();
    perf.reset();
    const trackData = tracksData.tracks.find((tr) => tr.id === trackId);
    const preset = getPresetForTrack(trackId);
    const atmos = setupAtmosphere(scene, renderer, preset, { shadows: quality.shadows, shadowSize: quality.shadowSize });
    const track = buildTrack(scene, trackData, { isNight: atmos.isNight });
    const world = buildCampusWorld(scene, trackData, buildingsGeo, landuseGeo, roadsGeo, track, preset);
    const dressing = buildMizzouDressing(scene, track, world, { preset, trackId });
    const car = createArcadeCar(scene, camera, { isNight: atmos.isNight });
    // Fewer draw calls matter most on phones: bake every static prop into one mesh per material + map cell.
    const mergeStats = [track.group, world.worldGroup, dressing.group].map((g) => mergeStaticMeshes(g));
    if (import.meta.env.DEV) console.debug('[merge]', mergeStats.map((m) => `${m.before}->${m.after}`).join(' '));
    return { trackData, preset, atmos, track, world, dressing, car };
  }

  function teardown() {
    if (session) {
      session.hud.hideAll();
      session.atmos.dispose();
      session = null;
    }
    if (attract) {
      attract.atmos.dispose();
      attract = null;
    }
    disposeSceneObjects(scene);
    hudTopRight.classList.add('hidden');
    touch.hide();
    if (import.meta.env.DEV) delete window.__tr;
  }

  /* ---------- title flyover ---------- */
  function ensureAttract() {
    if (attract) return;
    teardown();
    const s = buildScene(ATTRACT_TRACK);
    const F = s.track.frames;
    s.car.spawn(F[0].pos.clone(), Math.atan2(F[0].tangent.x, F[0].tangent.z), 0);
    attract = { ...s, dist: 0, shotT: 0, shot: 0 };
  }

  // Map coords (x east, y north) -> world
  const W = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
  const JESSE = W(112, 577, 18);
  const SHOT_LEN = 9;

  function updateAttract(dt, time) {
    const a = attract;
    const F = a.track.frames;
    const n = F.length;
    const total = a.track.totalLength;
    a.dist = (a.dist + dt * 21) % total;
    const fi = (a.dist / total) * n;
    const i0 = Math.floor(fi) % n;
    const i1 = (i0 + 1) % n;
    const u = fi - Math.floor(fi);
    const pos = F[i0].pos.clone().lerp(F[i1].pos, u);
    const tan = F[i0].tangent.clone().lerp(F[(i0 + 3) % n].tangent, 0.5).normalize();
    const yaw = Math.atan2(tan.x, tan.z);
    const v = a.car.visual;
    v.root.position.set(pos.x, 0.08, pos.z);
    v.root.rotation.y = yaw;
    v.flameL.visible = v.flameR.visible = false;

    a.shotT += dt;
    if (a.shotT > SHOT_LEN) {
      a.shotT = 0;
      a.shot = (a.shot + 1) % 3;
    }
    const k = a.shotT / SHOT_LEN;
    if (a.shot === 0) {
      // slow orbit over Francis Quad, framing Jesse Hall's dome
      const c = W(98, 628);
      const ang = time * 0.05 + 2.0;
      camera.position.set(c.x + Math.cos(ang) * 150, 64 + Math.sin(time * 0.1) * 5, c.z + Math.sin(ang) * 150);
      camera.lookAt(c.x + 6, 6, c.z + 6);
    } else if (a.shot === 1) {
      // tracking shot alongside the kart
      const right = new THREE.Vector3(-tan.z, 0, tan.x);
      camera.position.set(pos.x - tan.x * (7 - k * 4) + right.x * 5.5, 2.4, pos.z - tan.z * (7 - k * 4) + right.z * 5.5);
      camera.lookAt(pos.x + tan.x * 4, 1.1, pos.z + tan.z * 4);
    } else {
      // low push-in from the Columns toward Jesse Hall (the Tiger Walk view)
      const from = W(88, 712, 3.2);
      const to = W(96, 668, 5.5);
      camera.position.lerpVectors(from, to, k);
      camera.lookAt(JESSE.x, 16, JESSE.z);
    }
    if (camera.fov !== 55) {
      camera.fov = 55;
      camera.updateProjectionMatrix();
    }
    a.atmos.follow(camera.position);
    a.world.updateLights(pos);
    a.dressing.update(time, pos, false);
  }

  /* ---------- screens ---------- */
  async function showTitle() {
    screen = 'title';
    paused = false;
    ui.hidePause();
    menu.hide();
    clearUrlTrack();
    if (!attract) {
      showLoading(t('loading.data'));
      await nextFrame();
      ensureAttract();
    }
    hideLoading();
    ui.showTitle();
    audio.setMode('menu');
    audio.setAmbience('menu');
  }

  async function showSelect() {
    screen = 'select';
    paused = false;
    ui.hidePause();
    ui.hideTitle();
    clearUrlTrack();
    if (!attract) {
      showLoading(t('loading.data'));
      await nextFrame();
      ensureAttract();
      hideLoading();
    }
    ui.showTopbar(true);
    menu.show();
    audio.setMode('menu');
    audio.setAmbience('menu');
  }

  function clearUrlTrack() {
    const url = new URL(location.href);
    if (url.searchParams.has('track')) {
      url.searchParams.delete('track');
      history.replaceState(null, '', url);
    }
    document.title = 'Tiger Rush · Mizzou Campus Grand Prix';
  }

  function showLoading(msg) {
    statusEl.textContent = msg;
    loadingFact.textContent = ui.randomFact();
    loadingOverlay.classList.remove('hidden');
  }
  function hideLoading() {
    loadingOverlay.classList.add('hidden');
  }

  /* ---------- race ---------- */
  async function startTrack(trackId) {
    const trackData = tracksData.tracks.find((tr) => tr.id === trackId);
    if (!trackData) throw new Error(`Track "${trackId}" not found`);
    enterMobileFullscreen(); // must run inside the tap that picked the track
    audio.init();
    menu.hide();
    ui.hideTitle();
    ui.showTopbar(false);
    ui.hidePause();
    showLoading(t('loading.track', { track: trackText(trackId, 'name') }));
    await nextFrame();
    teardown();
    clearInput();
    paused = false;

    const url = new URL(location.href);
    url.searchParams.set('track', trackId);
    history.replaceState(null, '', url);
    document.title = `Tiger Rush · ${trackText(trackId, 'name')}`;

    const { preset, atmos, track, world, dressing, car } = buildScene(trackId);
    const savedRecords = loadBestRecords();
    const initialBest = typeof savedRecords[trackId] === 'number' ? savedRecords[trackId] : null;
    const totalLaps = track.isClosed ? trackData.laps || 3 : 1;
    const cpName = (cp) => cpTitle(trackId, cp.index);

    const race = {
      trackId,
      started: false,
      finished: false,
      lap: 1,
      totalLaps,
      totalTime: 0,
      currentLapTime: 0,
      bestLapTime: initialBest,
      lapTimes: [],
      tigerWalkActive: track.hasLeadIn,
      nextCpIdx: 1,
      countdown: 3.0,
      wrongWayTime: 0,
      lastFrameIdx: null,
      tipTimer: -1,
      wrongSoundT: 0
    };

    function startBanner() {
      const cp0 = track.checkpoints[0];
      const cp1 = track.checkpoints[1];
      const cpLast = track.checkpoints[track.checkpoints.length - 1];
      if (track.hasLeadIn && cp0 && cp1) {
        hud.showBanner(t('banner.getReady', { cp: cpName(cp0) }), t('banner.leadIn', { cp: cpName(cp1) }), 3.0);
      } else if (!track.isClosed && cp0 && cpLast) {
        hud.showBanner(trackText(trackId, 'name'), t('banner.p2p', { a: cpName(cp0), b: cpName(cpLast) }), 3.0);
      } else if (cp0) {
        hud.showBanner(trackText(trackId, 'name'), t('banner.circuit', { cp: cpName(cp0), n: totalLaps }), 3.0);
      }
    }

    function resetRace() {
      const latest = loadBestRecords();
      Object.assign(race, {
        started: false,
        finished: false,
        lap: 1,
        totalTime: 0,
        currentLapTime: 0,
        bestLapTime: typeof latest[trackId] === 'number' ? latest[trackId] : null,
        lapTimes: [],
        tigerWalkActive: track.hasLeadIn,
        nextCpIdx: 1,
        countdown: 3.0,
        wrongWayTime: 0,
        lastFrameIdx: null,
        tipTimer: settings.get('seenDriftTip') ? -1 : 2.0,
        newBestThisRace: false
      });
      car.spawn(track.leadStart, track.leadYaw, 40);
      audio.resetCarEdges();
      hud.hideFinish();
      if (isTouchDevice) touch.show();
      if (paused) resume();
      audio.setMode('race');
      startBanner();
    }

    function respawnOnTrack() {
      if (race.finished) {
        resetRace();
        return;
      }
      audio.sfx('reset');
      if (race.tigerWalkActive) {
        car.spawn(track.leadStart, track.leadYaw, car.state.nitro);
        hud.showBanner(t('banner.backTo', { cp: cpName(track.checkpoints[0]) }), '', 1.6);
        return;
      }
      const nearest = track.getNearestTrackFrame(car.state.position.x, car.state.position.z);
      const f = nearest.frame;
      car.spawn(f.pos.clone(), Math.atan2(f.tangent.x, f.tangent.z), car.state.nitro);
      race.wrongWayTime = 0;
      race.lastFrameIdx = nearest.index;
      hud.showBanner(t('banner.backOnTrack'), '', 1.4);
    }

    const hud = createHud(track, world, {
      onRestart: resetRace,
      onBackToMenu: () => showSelect(),
      renderer,
      onCountdown: (n) => audio.sfx(n === 'GO' ? 'go' : 'count')
    });

    function passCheckpoint(cp) {
      hud.showBanner(`✓ ${cpName(cp)}`, '', 1.3);
      audio.sfx('checkpoint');
    }

    function finishRace() {
      race.finished = true;
      const prevBest = loadBestRecords()[trackId];
      let isRecord;
      if (!track.isClosed) {
        race.lapTimes.push(race.totalTime);
        isRecord = typeof prevBest !== 'number' || race.totalTime < prevBest;
        const best = saveBestRecord(trackId, race.totalTime);
        if (best !== null) race.bestLapTime = best;
        hud.showFinish(race.totalTime, race.bestLapTime ?? race.totalTime, race.lapTimes, isRecord);
      } else {
        isRecord = race.newBestThisRace;
        hud.showFinish(race.totalTime, race.bestLapTime ?? Math.min(...race.lapTimes), race.lapTimes, isRecord);
      }
      audio.setMode('finish');
      audio.sfx('finish');
      if (isRecord) setTimeout(() => audio.sfx('record'), 1700);
      dressing.burst(car.state.position);
      touch.hide();
    }

    function checkCheckpoints() {
      if (race.finished) return;
      const cp = track.checkpoints[race.nextCpIdx];
      if (!cp) return;
      const dx = car.state.position.x - cp.pos.x;
      const dz = car.state.position.z - cp.pos.z;
      if (dx * dx + dz * dz > cp.triggerRadius * cp.triggerRadius) return;

      // Point-to-point (Grand Tour)
      if (!track.isClosed) {
        if (race.nextCpIdx >= track.checkpoints.length - 1) finishRace();
        else {
          race.nextCpIdx += 1;
          passCheckpoint(cp);
        }
        return;
      }
      // Circuit with lead-in (Quad, Downtown)
      if (track.hasLeadIn) {
        if (race.nextCpIdx === 1 && race.tigerWalkActive) {
          race.tigerWalkActive = false;
          race.nextCpIdx = 2;
          const next = track.checkpoints[2];
          hud.showBanner(t('banner.mainLoop', { cp: cpName(cp) }), next ? t('banner.next', { cp: cpName(next) }) : '', 2.0);
          audio.sfx('checkpoint');
          audio.sfx('cheer', { dur: 1.4, gain: 0.14 });
        } else if (race.nextCpIdx === 1 && !race.tigerWalkActive) {
          completeCircuitLap(2);
        } else {
          race.nextCpIdx = race.nextCpIdx === track.checkpoints.length - 1 ? 1 : race.nextCpIdx + 1;
          passCheckpoint(cp);
        }
        return;
      }
      // Plain circuit (Rec, Lowry, Stadium)
      if (race.nextCpIdx === 0) completeCircuitLap(1);
      else {
        race.nextCpIdx = race.nextCpIdx === track.checkpoints.length - 1 ? 0 : race.nextCpIdx + 1;
        passCheckpoint(cp);
      }
    }

    function completeCircuitLap(nextAfterFinishIdx) {
      const lapDuration = race.currentLapTime;
      race.lapTimes.push(lapDuration);
      const prev = race.bestLapTime;
      const savedBest = saveBestRecord(trackId, lapDuration);
      if (savedBest !== null) race.bestLapTime = savedBest;
      else if (race.bestLapTime === null || lapDuration < race.bestLapTime) race.bestLapTime = lapDuration;
      const improved = prev === null || lapDuration < prev;
      if (improved) race.newBestThisRace = true;

      if (race.lap >= race.totalLaps) {
        finishRace();
        return;
      }
      race.lap += 1;
      race.currentLapTime = 0;
      race.nextCpIdx = nextAfterFinishIdx;
      const isFinal = race.lap === race.totalLaps;
      const sub = improved ? `${t('banner.newBest')} ${formatTime(lapDuration)}` : t('banner.lastLap', { time: formatTime(lapDuration) });
      if (isFinal) {
        hud.showBanner(t('banner.finalLap'), sub, 2.6, 'big');
        audio.sfx('finalLap');
        setTimeout(() => {
          if (session?.race === race && !race.finished) hud.showBanner(t('banner.chant'), '', 1.8, 'chant');
        }, 2700);
      } else {
        hud.showBanner(t('banner.lap', { n: race.lap, t: race.totalLaps }), sub, 2.4);
        audio.sfx('lap');
      }
    }

    session = { trackId, trackData, preset, track, world, dressing, car, race, hud, atmos, resetRace, respawnOnTrack, checkCheckpoints };
    race.newBestThisRace = false;

    resetRace();
    hideLoading();
    hudTopRight.classList.remove('hidden');
    if (isTouchDevice) touch.show();
    screen = 'race';
    audio.setAmbience(preset, trackId);
    audio.setMode('race');
    if (import.meta.env.DEV) {
      window.__tr = { track, car, race, world, camera, scene, input, atmos, renderer, dressing, audio, finishRace, perf };
    }
  }

  /* ---------- pause ---------- */
  function pause() {
    if (screen !== 'race' || paused || !session) return;
    paused = true;
    clearInput();
    ui.showPause(trackText(session.trackId, 'name'));
    audio.setMode('paused');
  }
  function resume() {
    if (!paused) return;
    paused = false;
    ui.hidePause();
    if (session && !session.race.finished) audio.setMode('race');
  }

  /* ---------- UI wiring ---------- */
  const menu = createTrackMenu(tracksData.tracks, (id) => startTrack(id).catch(fail));
  const ui = createUI({
    audio,
    onPlay: () => {
      audio.init();
      showSelect();
    },
    onSelectBack: () => showTitle(),
    onResume: resume,
    onRestart: () => {
      resume();
      session?.resetRace();
    },
    onQuitToSelect: () => {
      paused = false;
      ui.hidePause();
      teardown();
      showSelect();
    },
    onQuitToTitle: () => {
      paused = false;
      ui.hidePause();
      teardown();
      showTitle();
    },
    onQualityChange: () => {
      quality = resolveQuality();
      perf.reset({ keepScale: false });
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
  });

  document.getElementById('btn-hud-pause').addEventListener('click', () => (paused ? resume() : pause()));
  document.getElementById('btn-hud-reset').addEventListener('click', () => session?.respawnOnTrack());

  onLangChange(() => {
    menu.render();
    session?.hud.relabel();
    if (paused && session) document.getElementById('pause-track').textContent = trackText(session.trackId, 'name');
    if (session) document.title = `Tiger Rush · ${trackText(session.trackId, 'name')}`;
  });

  // Unlock audio on the first gesture anywhere. Older iOS only honours touchend / click.
  const unlock = () => audio.init();
  for (const ev of ['pointerdown', 'keydown', 'touchstart', 'touchend', 'click']) {
    window.addEventListener(ev, unlock, { capture: true, passive: true });
  }

  /* ---------- phones: fullscreen, zoom, graphics resets ---------- */
  // Android Chrome: go fullscreen + lock landscape when a race starts. iPhone Safari has no
  // element fullscreen; there "Add to Home Screen" gives the same result (see README).
  function enterMobileFullscreen() {
    if (!isTouchDevice || document.fullscreenElement) return;
    const el = document.documentElement;
    if (!el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => window.screen.orientation?.lock?.('landscape'))
      .catch(() => {});
  }
  // iOS ignores user-scalable=no; block pinch-zoom explicitly.
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  // Phones can drop the WebGL context (memory pressure, long background). Rebuilding every
  // GPU resource in place is fragile, so pause, tell the player, and reload when the GPU is back.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (screen === 'race' && session && !session.race.finished) pause();
    ui.toast(t('ui.gfxReset'));
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  /* ---------- keyboard ---------- */
  function handleKey(e, isDown) {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code) && screen === 'race') e.preventDefault();

    if (isDown && !e.repeat) {
      if (code === 'Escape') {
        if (ui.closeTopModal()) return;
        if (screen === 'race') paused ? resume() : pause();
        else if (screen === 'select') showTitle();
        return;
      }
      if (code === 'KeyP' && screen === 'race') {
        paused ? resume() : pause();
        return;
      }
      if (code === 'Enter') {
        if (screen === 'title' && !ui.modalOpen && document.activeElement?.id !== 'btn-howto' && document.activeElement?.id !== 'btn-settings') {
          e.preventDefault();
          audio.init();
          showSelect();
          return;
        }
        if (screen === 'race' && session?.race.finished) {
          session.resetRace();
          return;
        }
      }
    }
    if (screen !== 'race' || paused) return;

    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        input.forward = isDown;
        break;
      case 'KeyS':
      case 'ArrowDown':
        input.backward = isDown;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        input.left = isDown;
        break;
      case 'KeyD':
      case 'ArrowRight':
        input.right = isDown;
        break;
      case 'Space':
        input.drift = isDown;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        input.nitro = isDown;
        break;
      case 'KeyR':
        if (isDown && !e.repeat && session) {
          if (e.shiftKey) session.resetRace();
          else session.respawnOnTrack();
        }
        break;
    }
  }
  window.addEventListener('keydown', (e) => handleKey(e, true));
  window.addEventListener('keyup', (e) => handleKey(e, false));
  window.addEventListener('blur', () => {
    clearInput();
    if (screen === 'race' && session && !session.race.finished && session.race.started) pause();
  });
  document.addEventListener('visibilitychange', () => {
    audio.setBackground(document.hidden);
    if (document.hidden && screen === 'race' && session && !session.race.finished) pause();
  });
  window.addEventListener('pagehide', () => audio.setBackground(true));
  window.addEventListener('pageshow', () => audio.setBackground(document.hidden));
  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 250));

  /* ---------- first screen ---------- */
  const urlTrack = new URLSearchParams(location.search).get('track');
  if (urlTrack && tracksData.tracks.some((tr) => tr.id === urlTrack)) {
    await startTrack(urlTrack);
  } else {
    await showTitle();
  }

  /* ---------- main loop ---------- */
  let lastTime = performance.now();
  let elapsed = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    const rawMs = now - lastTime;
    const dt = Math.min(0.05, Math.max(0.001, rawMs / 1000));
    lastTime = now;
    if ((attract && screen !== 'race') || (screen === 'race' && session && !paused)) perf.sample(rawMs);
    elapsed += dt;

    if (screen !== 'race' || !session) {
      if (attract) {
        updateAttract(dt, elapsed);
        renderer.render(scene, camera);
      }
      return;
    }

    const { track, world, car, race, hud, atmos, dressing } = session;
    if (paused) {
      renderer.render(scene, camera);
      return;
    }

    if (!race.started && !race.finished) {
      race.countdown -= dt;
      if (race.countdown <= 0) {
        race.started = true;
        race.countdown = 0;
      }
    }
    if (race.started && !race.finished) {
      race.totalTime += dt;
      race.currentLapTime += dt;
    }

    const locked = race.finished || !race.started;
    let activeInput = locked ? NO_INPUT : input;
    if (!locked && touch.autoAccel && !input.backward && !input.forward) activeInput = { ...input, forward: true };

    car.update(dt, activeInput, { track, world, tigerWalkActive: race.tigerWalkActive });
    session.checkCheckpoints();
    track.updateTrackVisuals(elapsed, race.nextCpIdx, race.tigerWalkActive);

    // Wrong-way detection
    if (race.started && !race.finished && !race.tigerWalkActive) {
      const idx = track.getNearestTrackFrame(car.state.position.x, car.state.position.z).index;
      if (race.lastFrameIdx !== null && Math.abs(car.state.speed) > 4) {
        const n = track.frames.length;
        let d = idx - race.lastFrameIdx;
        if (track.isClosed) {
          if (d > n / 2) d -= n;
          if (d < -n / 2) d += n;
        }
        const fwd = Math.sin(car.state.heading) * track.frames[idx].tangent.x + Math.cos(car.state.heading) * track.frames[idx].tangent.z;
        if (d < 0 || fwd < -0.3) race.wrongWayTime += dt;
        else if (d > 0) race.wrongWayTime = Math.max(0, race.wrongWayTime - dt * 2);
      }
      race.lastFrameIdx = idx;
      race.wrongSoundT -= dt;
      if (race.wrongWayTime > 0.8 && race.wrongSoundT <= 0) {
        audio.sfx('wrong');
        race.wrongSoundT = 2.0;
      }
    }

    // one-time drift tip on the very first race
    if (race.tipTimer > 0 && race.started) {
      race.tipTimer -= dt;
      if (race.tipTimer <= 0) {
        hud.showBanner(t('banner.tipDrift'), '', 4.5);
        settings.set('seenDriftTip', true);
      }
    }

    atmos.follow(car.state.position);
    world.updateLights(car.state.position);
    dressing.update(elapsed, car.state.position, race.tigerWalkActive);
    audio.updateCar(dt, car.state, activeInput, !race.finished);
    touch.setNitro(car.state.nitro);
    hud.update(dt, race, car.state);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);

  function fail(err) {
    console.error(err);
    showLoading(t('loading.fail', { err: err.message }));
  }
}

init().catch((err) => {
  console.error(err);
  const statusEl = document.getElementById('loading-status');
  if (statusEl) statusEl.textContent = t('loading.fail', { err: err.message });
});
