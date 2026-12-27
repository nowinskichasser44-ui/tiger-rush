import '@fontsource/saira-condensed/500.css';
import '@fontsource/saira-condensed/700.css';
import '@fontsource/saira-condensed/800.css';
import './style.css';
import * as THREE from 'three';
import { createPerfGovernor } from './perf.js';
import { createHud, createTrackMenu } from './hud.js';
import { t, applyDom, onLangChange, trackText } from './i18n/index.js';
import { settings, isTouchDevice, resolveQuality } from './settings.js';
import { createAudio } from './audio.js';
import { createTouchControls } from './touch.js';
import { createUI } from './ui.js';
import { createKartFx } from './fx.js';
import { DIFFICULTY, RIVALS } from './difficulty.js';
import { createStage } from './game/stage.js';
import { createAttract, ATTRACT_TRACK } from './game/attract.js';
import { createRace, NO_INPUT } from './game/race.js';
import { createPresenter } from './game/presenter.js';
import { createIntro } from './game/intro.js';
import { createStepper } from './game/loop.js';
import { bindKeyboard } from './game/keyboard.js';

/*
 * App shell: boot, screens (title → select → race), pause and the frame loop.
 *   game/stage      builds a track's scene         game/race       rules + simulation (no screen, no sound)
 *   game/loop       fixed 60 Hz steps              game/presenter  race → HUD, sound, effects, records
 *   game/attract    title flyover                  game/keyboard   keys → input
 */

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

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

function setUrlTrack(trackId) {
  const url = new URL(location.href);
  if (trackId) url.searchParams.set('track', trackId);
  else url.searchParams.delete('track');
  history.replaceState(null, '', url);
  document.title = trackId ? `Tiger Rush · ${trackText(trackId, 'name')}` : 'Tiger Rush · Mizzou Campus Grand Prix';
}

async function init() {
  if (isTouchDevice) document.documentElement.classList.add('touch');
  applyDom();

  const canvas = $('game-canvas');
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

  $('loading-status').textContent = t('loading.data');
  const [tracksData, buildings, landuse, roads] = await Promise.all([
    fetchJson('data/tracks.json'),
    fetchJson('data/buildings.geojson'),
    fetchJson('data/landuse.geojson'),
    fetchJson('data/roads_and_paths.geojson'),
    document.fonts?.load("italic 800 64px 'Saira Condensed'").catch(() => {})
  ]);
  const { tracks } = tracksData;
  const stage = createStage({ scene, camera, renderer, data: { tracks, buildings, landuse, roads } });

  const input = { ...NO_INPUT };
  const touch = createTouchControls(input, { onAny: () => audio.init() });
  function clearInput() {
    Object.assign(input, NO_INPUT);
    touch.releaseAll();
  }

  /* ---------- app state ---------- */
  let screen = 'loading'; // loading | title | select | race
  let paused = false;
  let devFreeze = false; // DEV tools: hold the simulation and render a custom camera
  let session = null; // the running race
  let attract = null; // title flyover
  const stepper = createStepper();
  const racing = () => screen === 'race' && !!session;
  const live = () => racing() && !session.race.state.finished;

  function teardown() {
    session?.presenter.dispose();
    session?.atmos.dispose();
    attract?.atmos.dispose();
    session = attract = null;
    stage.clear();
    $('hud-top-right').classList.add('hidden');
    touch.hide();
    if (import.meta.env.DEV) delete window.__tr;
  }
  function buildStage(trackId, liveries) {
    quality = resolveQuality();
    perf.reset();
    return stage.build(trackId, { quality, liveries });
  }
  function showLoading(msg) {
    $('loading-status').textContent = msg;
    $('loading-fact').textContent = ui.randomFact();
    $('loading-overlay').classList.remove('hidden');
  }
  const hideLoading = () => $('loading-overlay').classList.add('hidden');
  function fail(err) {
    console.error(err);
    showLoading(t('loading.fail', { err: err.message }));
  }

  /* ---------- menus ---------- */
  async function openMenu(name) {
    screen = name;
    paused = false;
    ui.hidePause();
    setUrlTrack(null);
    if (name === 'title') menu.hide();
    else ui.hideTitle();
    if (!attract) {
      showLoading(t('loading.data'));
      await nextFrame();
      teardown();
      attract = createAttract(buildStage(ATTRACT_TRACK), camera);
    }
    hideLoading();
    if (name === 'title') ui.showTitle();
    else {
      ui.showTopbar(true);
      menu.show();
    }
    audio.setMode('menu');
    audio.setAmbience('menu');
  }
  const showTitle = () => openMenu('title');
  const showSelect = () => openMenu('select');

  /* ---------- race ---------- */
  async function startTrack(trackId) {
    if (!tracks.some((tr) => tr.id === trackId)) throw new Error(`Track "${trackId}" not found`);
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
    setUrlTrack(trackId);

    const difficulty = settings.get('difficulty');
    const cfg = DIFFICULTY[difficulty] || null; // null = Time Trial
    const st = buildStage(trackId, cfg ? RIVALS.map((r) => r.id) : []);
    const { track, world, atmos, dressing, car, preset } = st;
    const race = createRace({
      trackId,
      laps: st.trackData.laps,
      track,
      world,
      player: car,
      cfg,
      rivals: st.rivalCars.map((c, k) => ({ ...RIVALS[k], car: c }))
    });
    const fx = createKartFx(scene, {
      lowEnd: quality.name === 'low' || isTouchDevice,
      particleScale: quality.particleScale,
      overlay: $('fx-overlay')
    });
    const hud = createHud(track, world, {
      onRestart: () => session.restart(),
      onBackToMenu: showSelect,
      renderer,
      onCountdown: (n) => audio.sfx(n === 'GO' ? 'go' : 'count')
    });
    hud.setRivals(race.rivals.map((r) => ({ state: r.car.state, color: r.color })));
    const presenter = createPresenter({ race, track, world, dressing, atmos, car, hud, audio, fx, touch, renderer });
    const intro = createIntro({ trackId, car, camera, atmos, world, dressing });
    world.setQuality?.(quality);
    dressing.setQuality?.(quality);

    let runCount = 0;
    session = {
      trackId,
      race,
      hud,
      atmos,
      world,
      dressing,
      fx,
      intro,
      presenter,
      restart() {
        const isRestart = runCount > 0;
        runCount++;
        clearInput();
        race.reset(presenter.bestTime());
        presenter.begin({ deferBanner: true });
        stepper.reset();
        if (paused) resume();
        hud.setIntroMode(true);
        touch.hide();
        audio.setMode('race');
        intro.start({
          isRestart,
          reducedMotion: !!settings.get('reducedMotion'),
          onDone: () => {
            presenter.beginCountdown();
            if (isTouchDevice) touch.show();
          }
        });
      },
      backOnTrack() {
        if (intro.active) return;
        if (race.state.finished) return session.restart();
        race.respawnPlayer();
        presenter.backOnTrack();
      }
    };
    session.restart();
    hideLoading();
    $('hud-top-right').classList.remove('hidden');
    screen = 'race';
    audio.setAmbience(preset, trackId);
    if (import.meta.env.DEV) {
      // hook for tools/*.cjs: `race` is the live state, `sim` the race object
      window.__tr = {
        sim: race, race: race.state, rivals: race.rivals, difficulty, track, car, world, camera, scene, input, atmos, renderer, dressing, audio, perf, hud, intro,
        freeze: (v) => { devFreeze = !!v; }
      };
    }
  }

  /* ---------- pause ---------- */
  function pause() {
    if (!racing() || paused) return;
    paused = true;
    clearInput();
    ui.showPause(trackText(session.trackId, 'name'));
    audio.setMode('paused');
  }
  function resume() {
    if (!paused) return;
    paused = false;
    ui.hidePause();
    if (live()) audio.setMode('race');
  }
  const togglePause = () => (paused ? resume() : pause());

  /* ---------- UI wiring ---------- */
  const menu = createTrackMenu(tracks, (id) => startTrack(id).catch(fail));
  const ui = createUI({
    audio,
    onPlay: () => {
      audio.init();
      showSelect();
    },
    onSelectBack: showTitle,
    onResume: resume,
    onRestart: () => session?.restart(),
    onQuitToSelect: showSelect,
    onQuitToTitle: showTitle,
    onQualityChange: () => {
      quality = resolveQuality();
      perf.reset({ keepScale: false });
      renderer.setSize(window.innerWidth, window.innerHeight);
      session?.world?.setQuality?.(quality);
      session?.dressing?.setQuality?.(quality);
      session?.fx?.setQuality?.(quality);
      attract?.world?.setQuality?.(quality);
      attract?.dressing?.setQuality?.(quality);
    }
  });
  $('btn-hud-pause').addEventListener('click', togglePause);
  $('btn-hud-reset').addEventListener('click', () => session?.backOnTrack());
  $('btn-intro-skip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    session?.intro?.skip();
  });
  canvas.addEventListener('pointerdown', () => {
    if (racing() && !paused && session.intro?.active) session.intro.skip();
  });

  onLangChange(() => {
    menu.render();
    if (!session) return;
    session.hud.relabel();
    if (paused) $('pause-track').textContent = trackText(session.trackId, 'name');
    setUrlTrack(session.trackId);
  });

  bindKeyboard(input, {
    isRacing: () => screen === 'race',
    isIntro: () => !!(racing() && !paused && session.intro?.active),
    onIntroSkip: () => session?.intro?.skip(),
    isDriving: () => !!(racing() && !paused),
    onEscape() {
      if (ui.closeTopModal()) return;
      if (screen === 'race') togglePause();
      else if (screen === 'select') showTitle();
    },
    onPause() {
      if (ui.closeTopModal()) return;
      togglePause();
    },
    onEnter(e) {
      if (screen === 'title' && !ui.modalOpen && !['btn-howto', 'btn-settings'].includes(document.activeElement?.id)) {
        e.preventDefault();
        audio.init();
        showSelect();
        return true;
      }
      if (racing() && session.race.state.finished) {
        session.restart();
        return true;
      }
      return false;
    },
    onReset: (full) => (full ? session.restart() : session.backOnTrack())
  });

  /* ---------- browser events ---------- */
  // Unlock audio on the first gesture anywhere. Older iOS only honours touchend / click.
  for (const ev of ['pointerdown', 'keydown', 'touchstart', 'touchend', 'click']) {
    window.addEventListener(ev, () => audio.init(), { capture: true, passive: true });
  }
  // Android Chrome: go fullscreen + lock landscape when a race starts. iPhone Safari has no
  // element fullscreen; there "Add to Home Screen" gives the same result (see README).
  function enterMobileFullscreen() {
    const el = document.documentElement;
    if (!isTouchDevice || document.fullscreenElement || !el.requestFullscreen) return;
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
    if (live()) pause();
    ui.toast(t('ui.gfxReset'));
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  window.addEventListener('blur', () => {
    clearInput();
    if (live() && session.race.state.started) pause();
  });
  document.addEventListener('visibilitychange', () => {
    audio.setBackground(document.hidden);
    if (document.hidden && live()) pause();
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
  if (tracks.some((tr) => tr.id === urlTrack)) await startTrack(urlTrack);
  else await showTitle();

  /* ---------- frame loop ---------- */
  let lastTime = performance.now();
  let elapsed = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const rawMs = now - lastTime;
    lastTime = now;
    const dt = Math.min(0.1, Math.max(0.001, rawMs / 1000));
    elapsed += dt;

    if (racing()) {
      if (!paused && !devFreeze) {
        perf.sample(rawMs);
        if (session.intro?.active) {
          // Compatibility guard: if an external test jumps countdown straight down, end intro immediately
          if (session.race.state.countdown < 2.95) {
            session.intro.skip(true);
          } else {
            session.intro.update(dt, elapsed);
            session.presenter.introFrame(dt, elapsed);
          }
        }
        if (!session.intro?.active) {
          // auto-accelerate (touch): gas is on unless the player brakes
          const drive = touch.autoAccel && !input.backward ? { ...input, forward: true } : input;
          const alpha = stepper.advance(dt, (step) => session.race.step(step, drive));
          session.presenter.frame(dt, alpha, elapsed, drive);
        }
      }
    } else if (attract && screen !== 'race') {
      perf.sample(rawMs);
      attract.update(dt, elapsed);
    } else return;
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

init().catch((err) => {
  console.error(err);
  const statusEl = $('loading-status');
  if (statusEl) statusEl.textContent = t('loading.fail', { err: err.message });
});
