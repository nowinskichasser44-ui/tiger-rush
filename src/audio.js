// Tiger Rush audio — everything is synthesized with WebAudio (no sample files needed).
// Optional licensed recordings can be dropped in later (see LICENSED_TRACKS): if a file
// exists it replaces the synthesized music for that mode.
//
// Buses: music / sfx / ambience -> master -> compressor -> speakers.
// The AudioContext is created on the first user gesture (browser autoplay rules).
import { settings } from './settings.js';

const LICENSED_TRACKS = {
  menu: 'audio/menu-theme.mp3',
  race: 'audio/race-theme.mp3'
};

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI -> Hz

export function createAudio() {
  let ctx = null;
  let master, comp, musicBus, sfxBus, ambBus, noiseBuf;
  let engine = null;
  let mode = 'off';
  let musicTimer = null;
  let ambTimer = null;
  let ambNodes = [];
  let ambKey = '';
  const fileTracks = {};
  let activeFile = null;
  let hidden = false;

  /* ---------------- setup ---------------- */
  function init() {
    if (ctx) {
      // 'suspended' (autoplay policy) or 'interrupted' (iOS: phone call, Siri, lock screen)
      if (ctx.state !== 'running' && !hidden) ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    master = ctx.createGain();
    master.connect(comp).connect(ctx.destination);
    musicBus = ctx.createGain();
    sfxBus = ctx.createGain();
    ambBus = ctx.createGain();
    musicBus.connect(master);
    sfxBus.connect(master);
    ambBus.connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    applySettings();
    buildEngine();
    probeLicensedTracks();
    if (mode !== 'off') setMode(mode, true);
    if (ambKey) {
      const [p, id] = ambKey.split('|');
      ambKey = '';
      setAmbience(p, id);
    }
  }

  const musicLevel = () => (mode === 'race' ? 0.3 : mode === 'paused' ? 0.18 : 0.55);
  const vol = (v) => Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.6);

  function applySettings() {
    if (!ctx) return;
    const s = settings.all();
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(s.muted ? 0 : vol(s.master), t, 0.05);
    musicBus.gain.setTargetAtTime(vol(s.music) * musicLevel(), t, 0.05);
    sfxBus.gain.setTargetAtTime(vol(s.sfx), t, 0.05);
    ambBus.gain.setTargetAtTime(vol(s.ambience) * 0.9, t, 0.05);
    if (activeFile) activeFile.el.volume = s.muted ? 0 : Math.min(1, vol(s.master) * vol(s.music));
  }
  settings.onChange(applySettings);

  function noiseSrc(loop = true) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = loop;
    s.loopStart = Math.random();
    return s;
  }

  function env(gainNode, t, a, peak, hold, rel) {
    const g = gainNode.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.setValueAtTime(Math.max(0.0002, peak), t + a + hold);
    g.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
  }

  /* ---------------- continuous car layers ---------------- */
  function buildEngine() {
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const sub = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';
    sub.type = 'sine';
    o2.detune.value = -1200 + 7;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3;
    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const gs = ctx.createGain();
    g1.gain.value = 0.35;
    g2.gain.value = 0.22;
    gs.gain.value = 0.5;
    const out = ctx.createGain();
    out.gain.value = 0;
    // idle "chug" LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 9;
    lfoGain.gain.value = 0.25;
    const am = ctx.createGain();
    am.gain.value = 0.75;
    lfo.connect(lfoGain).connect(am.gain);

    o1.connect(g1).connect(shaper);
    o2.connect(g2).connect(shaper);
    sub.connect(gs).connect(lp);
    shaper.connect(lp).connect(am).connect(out).connect(sfxBus);

    // tyre squeal (drift)
    const sq = noiseSrc();
    const sqBp = ctx.createBiquadFilter();
    sqBp.type = 'bandpass';
    sqBp.frequency.value = 1500;
    sqBp.Q.value = 7;
    const sqG = ctx.createGain();
    sqG.gain.value = 0;
    sq.connect(sqBp).connect(sqG).connect(sfxBus);
    const sqTone = ctx.createOscillator();
    sqTone.type = 'triangle';
    sqTone.frequency.value = 1150;
    const sqToneG = ctx.createGain();
    sqToneG.gain.value = 0;
    sqTone.connect(sqToneG).connect(sfxBus);

    // nitro roar
    const nr = noiseSrc();
    const nrBp = ctx.createBiquadFilter();
    nrBp.type = 'bandpass';
    nrBp.frequency.value = 420;
    nrBp.Q.value = 0.9;
    const nrG = ctx.createGain();
    nrG.gain.value = 0;
    nr.connect(nrBp).connect(nrG).connect(sfxBus);

    // grass / off-road rumble
    const gr = noiseSrc();
    const grLp = ctx.createBiquadFilter();
    grLp.type = 'lowpass';
    grLp.frequency.value = 180;
    const grG = ctx.createGain();
    grG.gain.value = 0;
    gr.connect(grLp).connect(grG).connect(sfxBus);

    // wind rush with speed
    const wn = noiseSrc();
    const wnBp = ctx.createBiquadFilter();
    wnBp.type = 'bandpass';
    wnBp.frequency.value = 900;
    wnBp.Q.value = 0.5;
    const wnG = ctx.createGain();
    wnG.gain.value = 0;
    wn.connect(wnBp).connect(wnG).connect(sfxBus);

    // turbo whine while boosting
    const wh = ctx.createOscillator();
    wh.type = 'sine';
    wh.frequency.value = 1800;
    const whG = ctx.createGain();
    whG.gain.value = 0;
    wh.connect(whG).connect(sfxBus);

    // wall scrape: gritty metallic noise
    const sc = noiseSrc();
    const scBp = ctx.createBiquadFilter();
    scBp.type = 'bandpass';
    scBp.frequency.value = 2600;
    scBp.Q.value = 3;
    const scG = ctx.createGain();
    scG.gain.value = 0;
    sc.connect(scBp).connect(scG).connect(sfxBus);

    // rival engine (nearest rival, distance-attenuated, panned by nothing: keeps it cheap)
    const ro = ctx.createOscillator();
    ro.type = 'sawtooth';
    const rlp = ctx.createBiquadFilter();
    rlp.type = 'lowpass';
    rlp.frequency.value = 700;
    const rG = ctx.createGain();
    rG.gain.value = 0;
    ro.connect(rlp).connect(rG).connect(sfxBus);

    for (const n of [o1, o2, sub, lfo, sq, sqTone, nr, gr, wn, wh, sc, ro]) n.start();
    engine = { o1, o2, sub, lp, out, lfo, sqBp, sqG, sqTone, sqToneG, nrBp, nrG, grG, wnG, wnBp, wh, whG, scBp, scG, ro, rlp, rG };
  }

  function silenceCar() {
    if (!engine) return;
    const t = ctx.currentTime;
    for (const g of [engine.out, engine.sqG, engine.sqToneG, engine.nrG, engine.grG, engine.wnG, engine.whG, engine.scG, engine.rG]) g.gain.setTargetAtTime(0, t, 0.08);
  }

  /** Called every frame while a race is on screen. */
  function updateCar(dt, s, input, active) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime;
    if (!active) {
      silenceCar();
      return;
    }
    const sp = Math.min(1.25, Math.abs(s.speed) / 30.5);
    const thr = input.forward ? 1 : input.backward ? 0.6 : 0;
    const boost = s.isBoosting ? 1 : 0;
    const f = 46 + 128 * Math.pow(Math.min(1, sp), 0.85) + 26 * boost + thr * 8 + (s.isAirborne ? 22 : 0);
    engine.o1.frequency.setTargetAtTime(f, t, 0.06);
    engine.o2.frequency.setTargetAtTime(f, t, 0.06);
    engine.sub.frequency.setTargetAtTime(f * 0.5, t, 0.06);
    engine.lfo.frequency.setTargetAtTime(7 + sp * 26, t, 0.1);
    engine.lp.frequency.setTargetAtTime(380 + 1900 * sp * (0.55 + 0.45 * thr) + 900 * boost, t, 0.08);
    engine.out.gain.setTargetAtTime(0.085 + 0.07 * thr + 0.05 * sp + 0.04 * boost, t, 0.07);

    const drifting = s.isDrifting && !s.isAirborne;
    engine.sqG.gain.setTargetAtTime(drifting ? 0.13 + 0.04 * s.driftTier : 0, t, drifting ? 0.03 : 0.06);
    engine.sqBp.frequency.setTargetAtTime(1300 + 260 * s.driftTier + Math.random() * 180, t, 0.05);
    engine.sqToneG.gain.setTargetAtTime(drifting ? 0.012 + 0.006 * s.driftTier : 0, t, 0.05);
    engine.sqTone.frequency.setTargetAtTime(1050 + 140 * s.driftTier + Math.sin(t * 31) * 40, t, 0.03);

    engine.nrG.gain.setTargetAtTime(boost ? (s.manualNitro ? 0.22 : 0.17) : 0, t, boost ? 0.04 : 0.15);
    engine.whG.gain.setTargetAtTime(boost ? 0.028 : 0, t, boost ? 0.05 : 0.2);
    engine.wh.frequency.setTargetAtTime(boost ? 1900 + 900 * Math.min(1, sp) : 1500, t, 0.25);
    const scrape = s.wallContact > 0 && Math.abs(s.speed) > 4 ? Math.min(1, Math.abs(s.speed) / 26) * (0.5 + 0.5 * s.wallContact) : 0;
    engine.scG.gain.setTargetAtTime(scrape * 0.22, t, scrape ? 0.02 : 0.08);
    engine.scBp.frequency.setTargetAtTime(1800 + 1600 * Math.random(), t, 0.03);
    engine.nrBp.frequency.setTargetAtTime(380 + Math.random() * 240, t, 0.05);
    const rough = (s.surface === 'grass' || s.surface === 'offtrack') && !s.isAirborne ? 1 : 0;
    engine.grG.gain.setTargetAtTime(rough * Math.min(1, sp * 1.4) * 0.5, t, 0.06);
    engine.wnG.gain.setTargetAtTime(0.012 + 0.06 * sp * sp, t, 0.2);
    engine.wnBp.frequency.setTargetAtTime(600 + 900 * sp, t, 0.2);
  }

  /** One-shot kart events (car.js `state.events`). */
  function carEvent(ev) {
    switch (ev.type) {
      case 'drift':
        return sfx('driftStart');
      case 'hit':
        return ev.loss > 2.5 ? sfx('hit', { power: Math.min(1, ev.loss / 18) }) : undefined;
      case 'tier':
      case 'turbo':
      case 'nitro':
      case 'jump':
      case 'land':
      case 'bump':
        return sfx(ev.type, ev);
    }
  }

  /** Shared voice for the nearest rival kart: louder when close, pitch follows its speed. */
  function updateRival(rs, dist) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime;
    if (!rs) {
      engine.rG.gain.setTargetAtTime(0, t, 0.1);
      return;
    }
    const sp = Math.min(1.25, Math.abs(rs.speed) / 30.5);
    const near = Math.max(0, 1 - dist / 45);
    engine.ro.frequency.setTargetAtTime(52 + 120 * sp + (rs.isBoosting ? 24 : 0), t, 0.08);
    engine.rlp.frequency.setTargetAtTime(400 + 1400 * sp * near, t, 0.1);
    engine.rG.gain.setTargetAtTime(0.06 * near * near, t, 0.1);
  }

  /* ---------------- one-shots ---------------- */
  function tone(freq, t, dur, { type = 'sine', gain = 0.2, bus = sfxBus, attack = 0.005, slideTo = null, detune = 0 } = {}) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    env(g, t, attack, gain, dur * 0.3, dur * 0.7);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  function noiseHit(t, dur, { freq = 1000, q = 1, type = 'bandpass', gain = 0.3, bus = sfxBus, attack = 0.002, sweepTo = null } = {}) {
    const n = noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, attack, gain, 0, dur);
    n.connect(f).connect(g).connect(bus);
    n.start(t);
    n.stop(t + attack + dur + 0.05);
  }

  function brass(notes, t0, { step = 0.16, len = 0.14, gain = 0.12, bus = sfxBus, octave = 0 } = {}) {
    notes.forEach((n, i) => {
      if (n == null) return;
      const chord = Array.isArray(n) ? n : [n];
      const t = t0 + i * step;
      for (const m of chord) {
        const f = NOTE(m + octave);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = 2;
        lp.frequency.setValueAtTime(500, t);
        lp.frequency.exponentialRampToValueAtTime(2600, t + 0.05);
        lp.frequency.exponentialRampToValueAtTime(1200, t + len);
        const g = ctx.createGain();
        env(g, t, 0.02, gain / chord.length, len * 0.6, len * 0.5);
        lp.connect(g).connect(bus);
        for (const det of [-9, 8]) {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = f;
          o.detune.value = det;
          o.connect(lp);
          o.start(t);
          o.stop(t + len * 1.3 + 0.1);
        }
      }
    });
  }

  function crowd(t, dur, gain = 0.25, bus = ambBus) {
    // Many voices = band-limited noise with a slow swell plus fast random amplitude flutter.
    for (const [f, q, k] of [[650, 0.8, 1], [1300, 1.1, 0.7], [2600, 1.4, 0.35]]) {
      const n = noiseSrc(false);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * (0.95 + Math.random() * 0.1);
      bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain * k, t + dur * 0.25);
      g.gain.setTargetAtTime(gain * k * 0.7, t + dur * 0.35, dur * 0.2);
      g.gain.setTargetAtTime(0.0001, t + dur * 0.7, dur * 0.12);
      n.connect(bp).connect(g).connect(bus);
      n.start(t);
      n.stop(t + dur + 0.6);
    }
  }

  function clap(t, gain = 0.22, bus = ambBus) {
    for (let i = 0; i < 6; i++) {
      noiseHit(t + Math.random() * 0.03, 0.08, { freq: 1100 + Math.random() * 900, q: 1.2, gain: gain / 3, bus });
    }
  }

  function chant(t0) {
    // "M-I-Z" (call) ... "Z-O-U" (response): crowd claps + vocal-ish formant stabs.
    const beat = 0.24;
    const call = [0, 1, 2];
    const resp = [4, 5, 6];
    const vowel = (t, f1, f2, pitch) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(pitch, t);
      o.frequency.linearRampToValueAtTime(pitch * 0.94, t + 0.2);
      const mix = ctx.createGain();
      mix.gain.value = 1;
      for (const [ff, qq] of [[f1, 6], [f2, 8]]) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = ff;
        bp.Q.value = qq;
        o.connect(bp).connect(mix);
      }
      const g = ctx.createGain();
      env(g, t, 0.02, 0.16, 0.08, 0.14);
      mix.connect(g).connect(ambBus);
      o.start(t);
      o.stop(t + 0.3);
    };
    // M, I, Z  — "em", "eye", "zee";  Z, O, U — "zee", "oh", "you"
    const callV = [[400, 1300], [700, 1800], [300, 2300]];
    const respV = [[300, 2300], [450, 800], [320, 900]];
    call.forEach((b, i) => {
      const t = t0 + b * beat;
      clap(t, 0.2);
      for (const p of [150, 190, 230]) vowel(t, callV[i][0], callV[i][1], p * (0.97 + Math.random() * 0.06));
    });
    resp.forEach((b, i) => {
      const t = t0 + b * beat;
      clap(t, 0.26);
      for (const p of [140, 175, 210, 260]) vowel(t, respV[i][0], respV[i][1], p * (0.97 + Math.random() * 0.06));
    });
    crowd(t0 + 7 * beat, 1.6, 0.18);
  }

  function sfx(name, o = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    switch (name) {
      case 'ui':
        tone(1320, t, 0.05, { type: 'triangle', gain: 0.07 });
        break;
      case 'uiBack':
        tone(880, t, 0.05, { type: 'triangle', gain: 0.06, slideTo: 620 });
        break;
      case 'select':
        tone(988, t, 0.07, { type: 'square', gain: 0.05 });
        tone(1480, t + 0.06, 0.12, { type: 'square', gain: 0.05 });
        break;
      case 'count':
        tone(660, t, 0.16, { type: 'square', gain: 0.09 });
        tone(660, t, 0.16, { type: 'sine', gain: 0.12 });
        break;
      case 'go':
        tone(1320, t, 0.5, { type: 'square', gain: 0.08 });
        tone(1320, t, 0.5, { type: 'sine', gain: 0.14 });
        crowd(t, 1.8, 0.22);
        break;
      case 'checkpoint':
        tone(NOTE(88), t, 0.12, { type: 'triangle', gain: 0.13 });
        tone(NOTE(95), t + 0.08, 0.22, { type: 'triangle', gain: 0.13 });
        break;
      case 'lap':
        brass([[70, 74, 77], null, [72, 76, 79]], t, { step: 0.14, len: 0.22, gain: 0.16 });
        crowd(t, 1.4, 0.16);
        break;
      case 'finalLap':
        brass([67, 67, 67, [72, 76, 79], null, [72, 76, 79]], t, { step: 0.11, len: 0.12, gain: 0.17 });
        chant(t + 0.9);
        break;
      case 'finish':
        // original fanfare (not a quotation of any existing tune)
        brass([60, 64, 67, 72, null, 69, 72, [65, 69, 76], null, null, [67, 71, 74], null, [60, 64, 67, 72]], t, {
          step: 0.13,
          len: 0.2,
          gain: 0.2
        });
        for (let i = 0; i < 8; i++) noiseHit(t + i * 0.065, 0.05, { freq: 2200, q: 0.8, gain: 0.06 });
        noiseHit(t + 1.56, 1.6, { freq: 6000, type: 'highpass', q: 0.5, gain: 0.1 });
        crowd(t + 0.2, 3.5, 0.3);
        break;
      case 'record':
        [84, 88, 91, 96].forEach((n, i) => tone(NOTE(n), t + i * 0.07, 0.2, { type: 'triangle', gain: 0.08 }));
        break;
      case 'driftStart':
        noiseHit(t, 0.16, { freq: 2200, q: 4, gain: 0.08, sweepTo: 1500 });
        tone(95, t, 0.08, { type: 'sine', gain: 0.12, slideTo: 60 }); // the hop landing
        break;
      case 'tier': {
        const k = o.tier || 1;
        const base = [0, 76, 81, 88][k];
        tone(NOTE(base), t, 0.09, { type: 'square', gain: 0.06 });
        tone(NOTE(base + 7), t + 0.05, 0.16, { type: 'triangle', gain: 0.1 });
        if (k >= 2) tone(NOTE(base + 12), t + 0.1, 0.2, { type: 'triangle', gain: 0.07 });
        noiseHit(t, 0.18, { freq: 3000 + k * 800, q: 2, gain: 0.05 + k * 0.015 }); // spark crackle
        break;
      }
      case 'turbo': {
        const k = o.tier || 1;
        // thump + rising whoosh + exhaust pops
        tone(120, t, 0.16, { type: 'sine', gain: 0.22 + k * 0.05, slideTo: 45 });
        noiseHit(t, 0.4 + k * 0.14, { freq: 400, sweepTo: 3400 + k * 700, q: 1.4, gain: 0.2 + k * 0.04 });
        tone(140, t, 0.32 + k * 0.1, { type: 'sawtooth', gain: 0.06, slideTo: 440 + k * 80 });
        for (let i = 0; i < 1 + k; i++) noiseHit(t + 0.06 + i * 0.07 + Math.random() * 0.02, 0.05, { freq: 600 + Math.random() * 400, q: 1, type: 'lowpass', gain: 0.18 });
        break;
      }
      case 'bump': {
        const p = o.power ?? 0.5;
        tone(90, t, 0.14, { type: 'sine', gain: 0.18 + p * 0.18, slideTo: 50 });
        noiseHit(t, 0.08, { freq: 1400, q: 1.2, gain: 0.1 + p * 0.12 });
        tone(260, t, 0.06, { type: 'square', gain: 0.03 + p * 0.03, slideTo: 180 });
        break;
      }
      case 'nitro':
        tone(70, t, 0.2, { type: 'sine', gain: 0.24, slideTo: 40 }); // ignition thump
        noiseHit(t, 0.55, { freq: 300, sweepTo: 2600, q: 1, gain: 0.24 });
        tone(90, t, 0.45, { type: 'sawtooth', gain: 0.07, slideTo: 280 });
        break;
      case 'jump':
        noiseHit(t, 0.5, { freq: 500, sweepTo: 1800, q: 0.8, gain: 0.1 });
        break;
      case 'land':
        tone(110, t, 0.18, { type: 'sine', gain: 0.25, slideTo: 45 });
        noiseHit(t, 0.12, { freq: 300, type: 'lowpass', gain: 0.18 });
        break;
      case 'hit': {
        const p = o.power ?? 0.5;
        tone(130, t, 0.22, { type: 'sine', gain: 0.18 + p * 0.25, slideTo: 40 });
        noiseHit(t, 0.12 + p * 0.1, { freq: 900, q: 0.7, gain: 0.12 + p * 0.2 });
        noiseHit(t + 0.01, 0.06, { freq: 3500, q: 2, gain: 0.05 + p * 0.06 });
        break;
      }
      case 'reset':
        tone(520, t, 0.08, { type: 'triangle', gain: 0.08, slideTo: 780 });
        tone(780, t + 0.08, 0.1, { type: 'triangle', gain: 0.08, slideTo: 1040 });
        break;
      case 'wrong':
        tone(196, t, 0.18, { type: 'square', gain: 0.06 });
        tone(185, t + 0.22, 0.18, { type: 'square', gain: 0.06 });
        break;
      case 'chant':
        chant(t);
        break;
      case 'cheer':
        crowd(t, o.dur || 1.6, o.gain || 0.2);
        break;
    }
  }

  /* ---------------- music ---------------- */
  // Original drumline march in Bb: menu = drums + bass + brass melody; race = drums + bass + stabs.
  const BPM = 132;
  const STEP = 60 / BPM / 4; // 16th note
  const CHORDS = [
    [58, 62, 65], // Bb
    [55, 58, 62], // Gm
    [51, 55, 58], // Eb
    [53, 57, 60] // F
  ];
  const BASS = [34, 31, 39, 29];
  // melody: 4 bars x 16 steps, null = rest (original)
  const MELODY = [
    [70, null, null, 72, 74, null, 77, null, 74, null, 72, null, 70, null, null, null],
    [74, null, 72, null, 70, null, 67, null, 70, null, null, 67, 65, null, null, null],
    [67, null, 70, null, 75, null, 74, null, 72, null, 70, null, 67, null, 70, null],
    [72, null, 72, 74, 77, null, null, null, 76, null, 77, null, 72, null, null, null]
  ];
  const SNARE = [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1];
  const KICK = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0];
  const HAT = [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1];
  let step = 0;
  let nextTime = 0;
  let musicStyle = 'menu';

  function kick(t, g = 0.5) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const gn = ctx.createGain();
    env(gn, t, 0.003, g, 0.02, 0.16);
    o.connect(gn).connect(musicBus);
    o.start(t);
    o.stop(t + 0.25);
  }
  function snare(t, g = 0.22, roll = false) {
    noiseHit(t, roll ? 0.05 : 0.12, { freq: 2600, q: 0.7, gain: g, bus: musicBus });
    if (!roll) tone(210, t, 0.06, { type: 'triangle', gain: g * 0.5, bus: musicBus });
  }
  function hat(t, g = 0.05) {
    noiseHit(t, 0.03, { freq: 8000, type: 'highpass', q: 0.6, gain: g, bus: musicBus });
  }
  function bass(m, t, len) {
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = NOTE(m);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const g = ctx.createGain();
    env(g, t, 0.01, 0.16, len * 0.5, len * 0.4);
    o.connect(lp).connect(g).connect(musicBus);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  function scheduleStep(s, t) {
    const bar = Math.floor(s / 16) % 4;
    const i = s % 16;
    const phrase = Math.floor(s / 64) % 4;
    const race = musicStyle === 'race';
    if (KICK[i]) kick(t, race ? 0.42 : 0.38);
    if (SNARE[i]) snare(t, race ? 0.16 : 0.15);
    if (phrase === 3 && bar === 3 && i >= 8) snare(t + STEP / 2, 0.1, true); // fill
    if (HAT[i]) hat(t, race ? 0.04 : 0.03);
    if (i % 4 === 0) bass(BASS[bar] + (i === 8 ? 12 : 0), t, STEP * 3.2);
    if (i === 10 || i === 14) bass(BASS[bar] + 7, t, STEP * 1.6);
    if (race) {
      if (i === 0 || (i === 6 && bar % 2 === 1)) brass([CHORDS[bar]], t, { len: 0.18, gain: 0.07, bus: musicBus });
    } else {
      const m = MELODY[bar][i];
      if (m != null && phrase !== 0) brass([m], t, { len: STEP * 1.8, gain: 0.085, bus: musicBus });
      if (i === 0) brass([CHORDS[bar]], t, { len: STEP * 6, gain: 0.045, bus: musicBus, octave: -12 });
    }
  }

  function startMusic(style) {
    stopMusic();
    musicStyle = style;
    const file = fileTracks[style];
    if (file?.ok) {
      activeFile = file;
      file.el.currentTime = 0;
      applySettings();
      file.el.play().catch(() => {});
      return;
    }
    step = 0;
    nextTime = ctx.currentTime + 0.08;
    musicTimer = setInterval(() => {
      while (nextTime < ctx.currentTime + 0.18) {
        scheduleStep(step, nextTime);
        nextTime += STEP;
        step++;
      }
    }, 40);
  }

  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
    if (activeFile) {
      activeFile.el.pause();
      activeFile = null;
    }
  }

  function probeLicensedTracks() {
    for (const [k, url] of Object.entries(LICENSED_TRACKS)) {
      fetch(url, { method: 'HEAD' })
        .then((r) => {
          const type = r.headers.get('content-type') || '';
          if (!r.ok || !type.startsWith('audio')) return;
          const el = new Audio(url);
          el.loop = true;
          el.preload = 'auto';
          fileTracks[k] = { el, ok: true };
          if (mode === 'menu' && k === 'menu') startMusic('menu');
        })
        .catch(() => {});
    }
  }

  /* ---------------- ambience ---------------- */
  function clearAmbience() {
    if (ambTimer) clearInterval(ambTimer);
    ambTimer = null;
    for (const n of ambNodes) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
    ambNodes = [];
  }

  function bed(freq, type, q, gain, lfoRate = 0, lfoDepth = 0) {
    const n = noiseSrc();
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(gain, ctx.currentTime, 0.8);
    n.connect(f).connect(g).connect(ambBus);
    n.start();
    ambNodes.push(n);
    if (lfoRate) {
      const l = ctx.createOscillator();
      const lg = ctx.createGain();
      l.frequency.value = lfoRate;
      lg.gain.value = lfoDepth;
      l.connect(lg).connect(g.gain);
      l.start();
      ambNodes.push(l);
    }
  }

  function bird(t) {
    const base = 2400 + Math.random() * 1800;
    const n = 2 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const tt = t + i * (0.09 + Math.random() * 0.05);
      tone(base * (0.9 + Math.random() * 0.25), tt, 0.06, { gain: 0.035, bus: ambBus, slideTo: base * (1.2 + Math.random() * 0.4) });
    }
  }

  function cricket(t) {
    for (let i = 0; i < 3; i++) tone(4300 + Math.random() * 200, t + i * 0.05, 0.025, { gain: 0.018, bus: ambBus });
  }

  /** preset: afternoon | autumn_afternoon | dusk | night | menu */
  function setAmbience(preset, trackId = '') {
    const key = `${preset}|${trackId}`;
    if (!ctx) {
      ambKey = key;
      return;
    }
    if (key === ambKey) return;
    ambKey = key;
    clearAmbience();
    const stadium = trackId === 'stadium' || trackId === 'grand';
    if (preset === 'night') {
      bed(160, 'lowpass', 0.5, 0.18, 0.07, 0.05); // city hum
      bed(900, 'bandpass', 0.4, 0.025);
    } else {
      bed(380, 'lowpass', 0.3, preset === 'autumn_afternoon' ? 0.14 : 0.09, 0.12, 0.05); // wind
    }
    if (stadium) bed(700, 'bandpass', 0.7, 0.07, 0.2, 0.03); // distant crowd
    ambTimer = setInterval(() => {
      const t = ctx.currentTime + 0.05;
      const r = Math.random();
      if (preset === 'afternoon' || preset === 'menu') {
        if (r < 0.32) bird(t);
      } else if (preset === 'autumn_afternoon') {
        if (r < 0.18) bird(t);
        else if (r < 0.3) noiseHit(t, 0.4, { freq: 3200, q: 0.6, gain: 0.03, bus: ambBus });
      } else if (preset === 'dusk') {
        if (r < 0.55) cricket(t);
        if (r > 0.92) bird(t);
      } else if (preset === 'night') {
        if (r < 0.35) cricket(t);
        else if (r > 0.95) noiseHit(t, 2.2, { freq: 300, sweepTo: 700, q: 0.6, gain: 0.05, bus: ambBus }); // passing car
      }
      if (stadium && r > 0.9) crowd(t, 2.4, 0.07);
    }, 700);
  }

  /* ---------------- modes ---------------- */
  function setMode(next, force = false) {
    if (next === mode && !force) return;
    mode = next;
    if (!ctx) return;
    if (next === 'menu') {
      silenceCar();
      startMusic('menu');
    } else if (next === 'race') {
      if (musicStyle !== 'race' || (!musicTimer && !activeFile)) startMusic('race');
    } else if (next === 'paused') {
      silenceCar();
    } else if (next === 'finish') {
      silenceCar();
      stopMusic();
    } else if (next === 'off') {
      silenceCar();
      stopMusic();
    }
    applySettings();
  }

  /** Silence everything while the page is in the background (Android keeps tabs' audio running). */
  function setBackground(isHidden) {
    hidden = isHidden;
    if (!ctx) return;
    if (isHidden) {
      ctx.suspend().catch(() => {});
      activeFile?.el.pause();
    } else {
      ctx.resume().catch(() => {});
      activeFile?.el.play().catch(() => {});
    }
  }

  return {
    init,
    setBackground,
    get ready() {
      return !!ctx;
    },
    setMode,
    get mode() {
      return mode;
    },
    setAmbience,
    updateCar,
    sfx,
    updateRival,
    carEvent,
    applySettings
  };
}
