import { t, trackText, cpTitle } from '../i18n/index.js';
import { settings } from '../settings.js';
import { formatTime, loadBestRecords, saveBestRecord } from '../hud.js';

/*
 * Turns the race into something you see and hear: banners, sound, effects, records. It only reads
 * the race (state + events) and never changes it.
 */
export function createPresenter({ race, track, world, dressing, atmos, car, hud, audio, fx, touch, renderer }) {
  const { state } = race;
  const cpName = (cp) => cpTitle(state.trackId, cp.index);
  let alive = true;
  let run = 0; // restarts cancel delayed sounds from the previous run
  let tipTimer = -1;
  let wrongSoundT = 0;
  let rankT = 0;
  const presentOpts = { skipCamera: false, reducedMotion: false };
  const fxOpts = { reducedMotion: false };
  const later = (ms, fn) => {
    const r = run;
    setTimeout(() => alive && r === run && fn(), ms);
  };

  function startBanner() {
    const cps = track.checkpoints;
    if (track.hasLeadIn) hud.showBanner(t('banner.getReady', { cp: cpName(cps[0]) }), t('banner.leadIn', { cp: cpName(cps[1]) }), 3);
    else {
      const sub = track.isClosed
        ? t('banner.circuit', { cp: cpName(cps[0]), n: state.totalLaps })
        : t('banner.p2p', { a: cpName(cps[0]), b: cpName(cps[cps.length - 1]) });
      hud.showBanner(trackText(state.trackId, 'name'), sub, 3);
    }
  }

  const on = {
    checkpoint({ cp }) {
      hud.showBanner(`✓ ${cpName(cp)}`, '', 1.3);
      audio.sfx('checkpoint');
    },
    merge({ cp }) {
      const next = track.checkpoints[2];
      hud.showBanner(t('banner.mainLoop', { cp: cpName(cp) }), next ? t('banner.next', { cp: cpName(next) }) : '', 2);
      audio.sfx('checkpoint');
      audio.sfx('cheer', { dur: 1.4, gain: 0.14 });
    },
    lap({ time, improved }) {
      saveBestRecord(state.trackId, time);
      const sub = improved ? `${t('banner.newBest')} ${formatTime(time)}` : t('banner.lastLap', { time: formatTime(time) });
      if (state.lap === state.totalLaps) {
        hud.showBanner(t('banner.finalLap'), sub, 2.6, 'big');
        audio.sfx('finalLap');
        later(2700, () => !state.finished && hud.showBanner(t('banner.chant'), '', 1.8, 'chant'));
      } else {
        hud.showBanner(t('banner.lap', { n: state.lap, t: state.totalLaps }), sub, 2.4);
        audio.sfx('lap');
      }
    },
    finish({ time }) {
      saveBestRecord(state.trackId, time);
      hud.showFinish(state.totalTime, state.bestLapTime, state.lapTimes, state.newBest, race.ranking());
      audio.setMode('finish');
      audio.sfx('finish');
      if (state.place === 1) later(600, () => audio.sfx('cheer', { dur: 2.2, gain: 0.2 }));
      if (state.newBest) later(1700, () => audio.sfx('record'));
      dressing.burst(car.state.position);
      touch.hide();
    },
    rivalFinish() {
      if (state.finished) hud.renderRanking(race.ranking());
    }
  };

  return {
    /** After race.reset(). */
    begin({ deferBanner = false } = {}) {
      run++;
      tipTimer = settings.get('seenDriftTip') ? -1 : 2;
      wrongSoundT = rankT = 0;
      fx.reset();
      hud.hideFinish();
      hud.resetCountdown();
      if (!deferBanner) startBanner();
    },
    beginCountdown() {
      hud.setIntroMode(false);
      hud.resetCountdown();
      startBanner();
    },
    backOnTrack() {
      audio.sfx('reset');
      hud.showBanner(state.tigerWalkActive ? t('banner.backTo', { cp: cpName(track.checkpoints[0]) }) : t('banner.backOnTrack'), '', 1.5);
    },
    bestTime: () => loadBestRecords()[state.trackId] ?? null,

    /** Visual tick while pre-race intro camera owns the viewport. Simulation is held at clock=0. */
    introFrame(dt, time) {
      presentOpts.skipCamera = true;
      presentOpts.reducedMotion = !!settings.get('reducedMotion');
      for (const r of race.racers) r.car.present(dt, 1, presentOpts);
      track.updateTrackVisuals(time, state.nextCpIdx, state.tigerWalkActive);
      world.updateAmbient?.(dt, time, car.state.position);
      touch.setNitro(car.state.nitro);
    },

    /** Once per rendered frame, after the simulation steps. */
    frame(dt, alpha, time, input) {
      const reducedMotion = !!settings.get('reducedMotion');
      presentOpts.skipCamera = false;
      presentOpts.reducedMotion = reducedMotion;
      fxOpts.reducedMotion = reducedMotion;
      for (const ev of race.events) on[ev.type]?.(ev);
      race.events.length = 0;
      for (const r of race.racers) r.car.present(dt, alpha, presentOpts);

      const s = car.state;
      for (const ev of s.events) {
        audio.carEvent(ev);
        fx.event(ev, s);
      }
      for (const r of race.racers) r.car.state.events.length = 0;

      wrongSoundT -= dt;
      if (state.wrongWayTime > 0.8 && !state.finished && wrongSoundT <= 0) {
        audio.sfx('wrong');
        wrongSoundT = 2;
      }
      if (tipTimer > 0 && state.started) {
        tipTimer -= dt;
        if (tipTimer <= 0) {
          hud.showBanner(t('banner.tipDrift'), '', 4.5);
          settings.set('seenDriftTip', true);
        }
      }
      if (state.finished && race.rivals.some((r) => r.progress.finishTime == null)) {
        rankT += dt;
        if (rankT > 0.5) {
          rankT = 0;
          hud.renderRanking(race.ranking()); // estimates firm up while rivals come home
        }
      }

      track.updateTrackVisuals(time, state.nextCpIdx, state.tigerWalkActive);
      atmos.follow(s.position);
      world.updateLights(s.position);
      world.updateAmbient?.(dt, time, s.position);
      dressing.update(time, s.position, state.tigerWalkActive);
      fx.update(dt, s, renderer, fxOpts);
      audio.updateCar(dt, s, input, !state.finished);
      let near = null, nd = Infinity;
      for (const r of race.rivals) {
        const d = r.car.state.position.distanceTo(s.position);
        if (d < nd) {
          nd = d;
          near = r.car.state;
        }
      }
      audio.updateRival(near, nd);
      touch.setNitro(s.nitro);
      hud.update(dt, state, s);
    },
    dispose() {
      alive = false;
      hud.hideAll();
      fx.reset();
    }
  };
}
