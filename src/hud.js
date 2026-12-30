import { computeBBox } from './geo.js';
import { getPresetForTrack } from './style.js';
import { t, trackText, cpTitle } from './i18n/index.js';
import { isTouchDevice, settings } from './settings.js';
import { DIFFICULTY_KEYS } from './difficulty.js';

const STORAGE_KEY = 'tiger_rush_best_v2';

export function loadBestRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveBestRecord(trackId, timeSec) {
  if (!Number.isFinite(timeSec) || timeSec <= 0) return null;
  // Truncate downward (P0 #4) so stored & displayed centiseconds always match exactly
  const truncated = Math.floor(timeSec * 1000) / 1000;
  const records = loadBestRecords();
  const prev = records[trackId];
  if (typeof prev !== 'number' || truncated < prev) {
    records[trackId] = truncated;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      // ignore quota / privacy errors
    }
    return records[trackId];
  }
  return prev;
}

export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--.--';
  const totalCs = Math.floor(sec * 100 + 1e-7);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function clearBestRecords() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Draw a clean thumbnail minimap on a Track Select card canvas. */
function drawTrackThumb(canvas, trackData) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const pad = 10;
  const line = trackData.game_centerline || trackData.centerline;
  const lead = trackData.game_lead_in || trackData.first_lap_lead_in || [];
  const closed = trackData.type !== 'point_to_point';
  const bbox = computeBBox([...line, ...lead], 10);
  const sx = Math.max(1, bbox.maxX - bbox.minX);
  const sy = Math.max(1, bbox.maxY - bbox.minY);
  const scale = Math.min((w - pad * 2) / sx, (h - pad * 2) / sy);
  const ox = (w - sx * scale) * 0.5;
  const oy = (h - sy * scale) * 0.5;
  const pt = (x, y) => [ox + (x - bbox.minX) * scale, h - (oy + (y - bbox.minY) * scale)];

  ctx.clearRect(0, 0, w, h);

  // Main track path
  ctx.beginPath();
  line.forEach(([x, y], i) => {
    const [cx, cy] = pt(x, y);
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  });
  if (closed) ctx.closePath();
  ctx.strokeStyle = 'rgba(247, 243, 234, 0.2)';
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#f1b82d';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Lead-in dashed line
  if (lead.length >= 2) {
    ctx.save();
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = '#f7f3ea';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    lead.forEach(([x, y], i) => {
      const [cx, cy] = pt(x, y);
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Start dot
  const sp = lead.length ? lead[0] : line[0];
  const [sx0, sy0] = pt(sp[0], sp[1]);
  ctx.beginPath();
  ctx.arc(sx0, sy0, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#f7f3ea';
  ctx.fill();
}

/** Build and manage the 6-card Track Select overlay. */
export function createTrackMenu(tracks, onSelectTrack) {
  const elMenu = document.getElementById('screen-select');
  const elGrid = document.getElementById('track-grid');
  const elDiff = document.getElementById('difficulty-picker');
  const elDiffHint = document.getElementById('difficulty-hint');

  function renderDifficulty() {
    const cur = settings.get('difficulty') || 'normal';
    elDiff.innerHTML = '';
    for (const k of DIFFICULTY_KEYS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `diff-btn diff-${k}${k === cur ? ' on' : ''}`;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(k === cur));
      b.textContent = t(`diff.${k}`);
      b.addEventListener('click', () => {
        settings.set('difficulty', k);
        renderDifficulty();
      });
      elDiff.appendChild(b);
    }
    elDiffHint.textContent = t(`diff.${cur}Hint`);
  }

  function render() {
    const records = loadBestRecords();
    renderDifficulty();
    elGrid.innerHTML = '';

    for (const tr of tracks) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'track-card';
      card.dataset.trackId = tr.id;
      card.style.setProperty('--accent', tr.color && tr.color !== '#ffffff' ? tr.color : '#f1b82d');

      const km = ((tr.game_length_m || tr.length_m || 0) / 1000).toFixed(2);
      const isP2P = tr.type === 'point_to_point';
      const lapsText = isP2P ? t('card.p2p') : t('card.laps', { n: tr.laps || 3 });
      const preset = getPresetForTrack(tr.id);
      const best = records[tr.id];

      let dotsHtml = '';
      for (let d = 1; d <= 4; d++) {
        dotsHtml += `<span class="diff-dot${d <= (tr.difficulty_1to4 || 1) ? ' on' : ''}"></span>`;
      }

      card.innerHTML = `
        <div class="card-top">
          <span class="card-tag"></span>
          <span class="card-zone"></span>
          <span class="card-time-tag ${preset}"></span>
        </div>
        <div class="card-name"></div>
        <div class="card-body">
          <div class="card-summary"></div>
          <canvas class="card-thumb" width="94" height="94"></canvas>
        </div>
        <div class="card-stats">
          <span class="card-stat-val">${km} km · <span class="lapword"></span></span>
          <span class="diff-dots">${dotsHtml}</span>
        </div>
        <div class="card-best">
          <span class="label"></span>
          <span class="mono">${typeof best === 'number' ? formatTime(best) : '--:--.--'}</span>
        </div>
      `;
      // text via textContent (translations never injected as HTML)
      card.querySelector('.card-tag').textContent = trackText(tr.id, 'tag');
      card.querySelector('.card-zone').textContent = trackText(tr.id, 'zone');
      card.querySelector('.card-time-tag').textContent = t(`preset.${preset}`);
      card.querySelector('.card-name').textContent = trackText(tr.id, 'name');
      card.querySelector('.card-summary').textContent = trackText(tr.id, 'summary');
      card.querySelector('.lapword').textContent = lapsText;
      card.querySelector('.diff-dots').setAttribute('aria-label', t('card.difficulty'));
      card.querySelector('.card-best .label').textContent = isP2P ? t('card.bestRun') : t('card.bestLap');

      drawTrackThumb(card.querySelector('.card-thumb'), tr);
      card.addEventListener('click', () => onSelectTrack(tr.id));
      elGrid.appendChild(card);
    }
  }

  function show() {
    render();
    elMenu.classList.remove('hidden');
    elMenu.scrollTop = 0;
  }

  function hide() {
    elMenu.classList.add('hidden');
  }

  return {
    show,
    hide,
    render,
    get visible() {
      return !elMenu.classList.contains('hidden');
    }
  };
}

export function createHud(track, world, { onRestart, onBackToMenu, renderer, onCountdown }) {
  const elTopLeft = document.getElementById('hud-top-left');
  const elBottomLeft = document.getElementById('hud-bottom-left');
  const elMinimap = document.getElementById('hud-minimap');
  const elLapLabel = document.getElementById('hud-lap-label');
  const elLap = document.getElementById('hud-lap');
  const elCurLabel = document.getElementById('hud-cur-label');
  const elBestLabel = document.getElementById('hud-best-label');
  const elLapTime = document.getElementById('hud-lap-time');
  const elBestLap = document.getElementById('hud-best-lap');
  const elTotalTime = document.getElementById('hud-total-time');
  const elNextCp = document.getElementById('hud-next-cp');
  const elFps = document.getElementById('hud-fps');
  const elCountdown = document.getElementById('hud-countdown');
  const elWrongWay = document.getElementById('hud-wrongway');
  const elTrackName = document.getElementById('hud-track-name');
  const elFinishTitle = document.getElementById('finish-title');
  const elFinishBestLabel = document.getElementById('finish-best-label');
  const elSpeed = document.getElementById('hud-speed');
  const elSurfacePill = document.getElementById('hud-surface-pill');
  const elNitroFill = document.getElementById('hud-nitro-fill');
  const elDriftState = document.getElementById('hud-drift-state');
  const elBanner = document.getElementById('hud-banner');
  const elBannerTitle = document.getElementById('banner-title');
  const elBannerSub = document.getElementById('banner-sub');
  const elFinish = document.getElementById('finish-overlay');
  const elFinishTotal = document.getElementById('finish-total');
  const elFinishBest = document.getElementById('finish-best');
  const elFinishLaps = document.getElementById('finish-laps-list');
  const btnRestart = document.getElementById('btn-restart');
  const btnBackMenu = document.getElementById('btn-back-menu');
  const elWrongSub = document.getElementById('wrongway-sub');
  const elRecord = document.getElementById('finish-record');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const elPos = document.getElementById('hud-pos');
  const elFinishPlace = document.getElementById('finish-place');
  const elFinishRanking = document.getElementById('finish-ranking');
  const elIntroBar = document.getElementById('hud-intro-bar');
  const elIntroZone = document.getElementById('intro-zone');
  const elIntroTrack = document.getElementById('intro-track-name');
  const btnIntroSkip = document.getElementById('btn-intro-skip');
  let rivals = []; // [{ state, color }]
  let lastPosKey = '';
  let introMode = false;
  const mmCtx = minimapCanvas.getContext('2d');

  // Show HUD panels
  elTopLeft.classList.remove('hidden');
  elBottomLeft.classList.remove('hidden');
  elMinimap.classList.remove('hidden');
  // Frame-rate readout: always in dev; in a deployed build add ?debug=1 to the URL (for real-device checks).
  const showFps = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
  elFps.classList.toggle('hidden', !showFps);
  let lastFpsT = performance.now();

  const isP2P = !track.isClosed;
  const cpName = (cp) => cpTitle(track.id, cp.index);

  /** (Re)apply every language-dependent label; called again on language change. */
  function relabel() {
    elTrackName.textContent = trackText(track.id, 'name');
    elFinishTitle.textContent = trackText(track.id, 'name');
    if (elIntroZone) elIntroZone.textContent = `${trackText(track.id, 'tag')} · ${trackText(track.id, 'zone')}`;
    if (elIntroTrack) elIntroTrack.textContent = trackText(track.id, 'name');
    if (btnIntroSkip) btnIntroSkip.textContent = isTouchDevice ? t('intro.skipTouch') : t('intro.skip');
    elLapLabel.textContent = isP2P ? t('hud.stage') : t('hud.lap');
    elCurLabel.textContent = isP2P ? t('hud.time') : t('hud.current');
    elBestLabel.textContent = isP2P ? t('hud.bestRun') : t('hud.bestLap');
    elFinishBestLabel.textContent = isP2P ? t('finish.bestRun') : t('finish.bestLap');
    elWrongSub.textContent = isTouchDevice ? t('hud.wrongWayTouch') : t('hud.wrongWayKeys');
    lastSurfaceKey = '';
    lastDriftKey = '';
    lastCpIdx = -1;
    if (lastFinish) showFinish(...lastFinish);
  }

  function setIntroMode(active) {
    introMode = !!active;
    elTopLeft.classList.toggle('hidden', introMode);
    elBottomLeft.classList.toggle('hidden', introMode);
    elMinimap.classList.toggle('hidden', introMode);
    if (elIntroBar) elIntroBar.classList.toggle('hidden', !introMode);
    if (introMode) {
      elCountdown.classList.add('hidden');
      elBanner.classList.add('hidden');
      elWrongWay.classList.add('hidden');
    }
  }

  function resetCountdown() {
    lastCountShown = null;
    goTimer = 0;
    elCountdown.classList.add('hidden');
  }

  btnRestart.onclick = onRestart;
  btnBackMenu.onclick = onBackToMenu;

  // Minimap projection from game centerline + lead-in
  const mmW = minimapCanvas.width;
  const mmH = minimapCanvas.height;
  const mmPad = 18;
  const trackBBox = computeBBox([...track.line2D, ...(track.leadIn2D || [])], 12);
  const spanX = Math.max(1, trackBBox.maxX - trackBBox.minX);
  const spanY = Math.max(1, trackBBox.maxY - trackBBox.minY);
  const scale = Math.min((mmW - mmPad * 2) / spanX, (mmH - mmPad * 2) / spanY);
  const offsetX = (mmW - spanX * scale) * 0.5;
  const offsetY = (mmH - spanY * scale) * 0.5;

  function mapToMini(mx, my) {
    return [
      offsetX + (mx - trackBBox.minX) * scale,
      mmH - (offsetY + (my - trackBBox.minY) * scale)
    ];
  }

  let lastCountShown = null;
  let goTimer = 0;
  let bannerTimer = 0;
  let fpsSmooth = 60;
  let lastSurfaceKey = '';
  let lastDriftKey = '';
  let lastCpIdx = -1;
  let lastFinish = null;

  /** style: '' | 'big' | 'chant' */
  function showBanner(title, sub = '', duration = 2.4, style = '') {
    elBannerTitle.textContent = title;
    elBannerSub.textContent = sub;
    elBanner.className = `banner${style ? ' ' + style : ''}`;
    void elBanner.offsetWidth;
    bannerTimer = duration;
  }

  /** ranking: [{ name, you, time, estimated }] in finishing order (rival races only) */
  function renderRanking(ranking) {
    elFinishPlace.classList.toggle('hidden', !ranking);
    elFinishRanking.classList.toggle('hidden', !ranking);
    if (!ranking) return;
    const place = ranking.findIndex((r) => r.you) + 1;
    elFinishPlace.textContent = place === 1 ? t('finish.win') : t('finish.place', { n: place, t: ranking.length });
    elFinishPlace.className = `finish-place${place === 1 ? ' win' : ''}`;
    elFinishRanking.innerHTML = '';
    ranking.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = `rank-line${r.you ? ' you' : ''}`;
      row.innerHTML = '<span class="rank-n"></span><span class="rank-dot"></span><span class="rank-name"></span><span class="mono rank-time"></span>';
      row.querySelector('.rank-n').textContent = String(i + 1);
      row.querySelector('.rank-dot').style.background = r.color || '#f1b82d';
      row.querySelector('.rank-name').textContent = r.you ? t('finish.you') : t(r.nameKey);
      row.querySelector('.rank-time').textContent = r.time == null ? '—' : (r.estimated ? '≈ ' : '') + formatTime(r.time);
      elFinishRanking.appendChild(row);
    });
  }

  function showFinish(totalTime, bestTime, lapTimes, isRecord = false, ranking = null) {
    lastFinish = [totalTime, bestTime, lapTimes, isRecord, ranking];
    renderRanking(ranking);
    elRecord.classList.toggle('hidden', !isRecord);
    elFinishTotal.textContent = formatTime(totalTime);
    elFinishBest.textContent = formatTime(bestTime);
    elFinishLaps.innerHTML = '';

    if (isP2P) {
      const row = document.createElement('div');
      row.className = 'lap-line best';
      row.innerHTML = `<span></span><span class="mono">${formatTime(totalTime)}</span>`;
      row.firstChild.textContent = t('finish.runTotal');
      elFinishLaps.appendChild(row);
    } else {
      lapTimes.forEach((lt, idx) => {
        const row = document.createElement('div');
        const isBest = Math.abs(lt - Math.min(...lapTimes)) < 1e-4;
        row.className = `lap-line${isBest ? ' best' : ''}`;
        row.innerHTML = `<span></span><span class="mono">${formatTime(lt)}</span>`;
        row.firstChild.textContent = t('finish.lapN', { n: idx + 1 }) + (isBest ? ` · ${t('finish.fastest')}` : '');
        elFinishLaps.appendChild(row);
      });
    }

    elFinish.classList.remove('hidden');
  }

  function hideFinish() {
    lastFinish = null;
    elFinish.classList.add('hidden');
  }

  function hideAll() {
    elTopLeft.classList.add('hidden');
    elBottomLeft.classList.add('hidden');
    elMinimap.classList.add('hidden');
    elBanner.classList.add('hidden');
    elCountdown.classList.add('hidden');
    elWrongWay.classList.add('hidden');
    elFinish.classList.add('hidden');
    elPos.classList.add('hidden');
    if (elIntroBar) elIntroBar.classList.add('hidden');
    lastPosKey = '';
    lastCountShown = null;
  }

  function drawMinimap(carState, activeCpIdx, leadInActive) {
    mmCtx.clearRect(0, 0, mmW, mmH);

    // Francis Quad lawn silhouette if visible in track bounds
    if (world.quadLawnRings && world.quadLawnRings.length > 0) {
      mmCtx.fillStyle = world.isWinter ? 'rgba(214, 232, 246, 0.34)' : 'rgba(127, 191, 90, 0.28)';
      mmCtx.strokeStyle = world.isWinter ? 'rgba(214, 232, 246, 0.6)' : 'rgba(127, 191, 90, 0.5)';
      mmCtx.lineWidth = 1;
      for (const ring of world.quadLawnRings) {
        mmCtx.beginPath();
        ring.forEach(([x, y], i) => {
          const [cx, cy] = mapToMini(x, y);
          if (i === 0) mmCtx.moveTo(cx, cy);
          else mmCtx.lineTo(cx, cy);
        });
        mmCtx.closePath();
        mmCtx.fill();
        mmCtx.stroke();
      }
    }

    // Track line (closed for circuits, open for Grand Tour)
    const pts = track.line2D;
    mmCtx.beginPath();
    pts.forEach(([x, y], i) => {
      const [cx, cy] = mapToMini(x, y);
      if (i === 0) mmCtx.moveTo(cx, cy);
      else mmCtx.lineTo(cx, cy);
    });
    if (track.isClosed) mmCtx.closePath();
    mmCtx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    mmCtx.lineWidth = 6;
    mmCtx.lineJoin = 'round';
    mmCtx.lineCap = 'round';
    mmCtx.stroke();

    mmCtx.strokeStyle = '#f1b82d';
    mmCtx.lineWidth = 2.4;
    mmCtx.stroke();

    // Optional Lap 1 lead-in dashed line
    if (leadInActive && track.leadIn2D && track.leadIn2D.length >= 2) {
      mmCtx.save();
      mmCtx.setLineDash([4, 3]);
      mmCtx.strokeStyle = '#ffffff';
      mmCtx.lineWidth = 2.2;
      mmCtx.beginPath();
      track.leadIn2D.forEach(([x, y], i) => {
        const [cx, cy] = mapToMini(x, y);
        if (i === 0) mmCtx.moveTo(cx, cy);
        else mmCtx.lineTo(cx, cy);
      });
      mmCtx.stroke();
      mmCtx.restore();
    }

    // Checkpoint markers
    for (const cp of track.checkpoints) {
      if (track.hasLeadIn && cp.index === 0 && !leadInActive) continue;
      const [cx, cy] = mapToMini(cp.pos.x, -cp.pos.z);
      const isActive = cp.index === activeCpIdx;
      mmCtx.beginPath();
      mmCtx.arc(cx, cy, isActive ? 5.2 : 2.6, 0, Math.PI * 2);
      mmCtx.fillStyle = isActive ? '#ffffff' : 'rgba(241, 184, 45, 0.55)';
      mmCtx.fill();
      if (isActive) {
        mmCtx.strokeStyle = '#f1b82d';
        mmCtx.lineWidth = 2;
        mmCtx.stroke();
      }
    }

    // Rival dots
    for (const r of rivals) {
      const [rx, ry] = mapToMini(r.state.position.x, -r.state.position.z);
      mmCtx.beginPath();
      mmCtx.arc(rx, ry, 4.2, 0, Math.PI * 2);
      mmCtx.fillStyle = r.color;
      mmCtx.fill();
      mmCtx.strokeStyle = '#111215';
      mmCtx.lineWidth = 1.4;
      mmCtx.stroke();
    }

    // Player car directional arrow
    const [px, py] = mapToMini(carState.position.x, -carState.position.z);
    const dirX = Math.sin(carState.heading);
    const dirY = Math.cos(carState.heading);
    const angle = Math.atan2(dirY, dirX);

    mmCtx.save();
    mmCtx.translate(px, py);
    mmCtx.rotate(angle);
    mmCtx.beginPath();
    mmCtx.moveTo(7.5, 0);
    mmCtx.lineTo(-5.0, -4.5);
    mmCtx.lineTo(-2.5, 0);
    mmCtx.lineTo(-5.0, 4.5);
    mmCtx.closePath();
    mmCtx.fillStyle = '#f1b82d';
    mmCtx.fill();
    mmCtx.strokeStyle = '#111215';
    mmCtx.lineWidth = 1.6;
    mmCtx.stroke();
    mmCtx.restore();

    mmCtx.fillStyle = 'rgba(241, 184, 45, 0.85)';
    mmCtx.font = 'bold 10px sans-serif';
    mmCtx.fillText('N ↑', 8, 14);
  }

  function update(dt, raceState, carState) {
    if (showFps) {
      // real wall-clock frame time (the physics dt is clamped and would hide drops below 20 FPS)
      const now = performance.now();
      const frameMs = Math.max(1, now - lastFpsT);
      lastFpsT = now;
      fpsSmooth = fpsSmooth * 0.92 + (1000 / frameMs) * 0.08;
      const calls = renderer?.info?.render?.calls ?? 0;
      const px = renderer ? renderer.getPixelRatio().toFixed(2) : '?';
      elFps.textContent = `${Math.round(fpsSmooth)} FPS · ${calls} DC · px ${px}`;
    }

    // 3-2-1-GO
    if (!raceState.started && !raceState.finished && raceState.countdown > 0) {
      const n = Math.ceil(raceState.countdown);
      if (n !== lastCountShown) {
        elCountdown.textContent = String(n);
        elCountdown.className = 'countdown';
        void elCountdown.offsetWidth;
        lastCountShown = n;
        if (n <= 3) onCountdown?.(n);
      }
    } else if (raceState.started && lastCountShown !== null && lastCountShown !== 'GO') {
      elCountdown.textContent = t('hud.go');
      elCountdown.className = 'countdown go';
      lastCountShown = 'GO';
      goTimer = 0.8;
      onCountdown?.('GO');
    } else if (lastCountShown === 'GO') {
      goTimer -= dt;
      if (goTimer <= 0) {
        elCountdown.classList.add('hidden');
        lastCountShown = null;
      }
    }

    elWrongWay.classList.toggle('hidden', !(raceState.wrongWayTime > 0.8));

    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) {
        elBanner.classList.add('hidden');
      }
    }

    if (isP2P) {
      elLap.innerHTML = `${Math.min(raceState.nextCpIdx, track.checkpoints.length)} <small>/ ${track.checkpoints.length}</small>`;
    } else {
      elLap.innerHTML = `${Math.min(raceState.lap, raceState.totalLaps)} <small>/ ${raceState.totalLaps}</small>`;
    }

    elLapTime.textContent = formatTime(raceState.currentLapTime);
    elBestLap.textContent =
      raceState.bestLapTime !== null ? formatTime(raceState.bestLapTime) : '--:--.--';
    elTotalTime.textContent = formatTime(raceState.totalTime);

    const nextCp = track.checkpoints[raceState.nextCpIdx];
    if (nextCp && raceState.nextCpIdx !== lastCpIdx) {
      lastCpIdx = raceState.nextCpIdx;
      elNextCp.textContent = cpName(nextCp);
    }

    const kmh = Math.round(Math.abs(carState.speed) * 3.6);
    elSpeed.textContent = String(kmh);
    elNitroFill.style.width = `${Math.round(carState.nitro)}%`;
    elNitroFill.classList.toggle('full', carState.nitro >= 99.5 && !carState.isBoosting);
    elNitroFill.classList.toggle('boost', carState.isBoosting);

    let sk;
    if (carState.isBoosting) sk = 'boost';
    else if (carState.surface === 'tiger_walk') sk = 'tiger';
    else if (carState.surface === 'grass') sk = 'grass';
    else if (carState.surface === 'offtrack') sk = 'offtrack';
    else sk = 'road';
    if (sk !== lastSurfaceKey) {
      lastSurfaceKey = sk;
      const label = { boost: 'hud.boost', tiger: 'hud.leadIn', grass: 'hud.grass', offtrack: 'hud.offroad', road: 'hud.road' }[sk];
      elSurfacePill.textContent = t(label);
      elSurfacePill.className = `surface-pill ${sk}`;
    }

    const dk = carState.isDrifting ? `d${carState.driftTier}` : '';
    if (dk !== lastDriftKey) {
      lastDriftKey = dk;
      elDriftState.textContent = dk ? t(`hud.drift${carState.driftTier}`) : '';
      elDriftState.className = `drift-tag${carState.isDrifting && carState.driftTier ? ' tier' + carState.driftTier : ''}`;
    }

    const pk = raceState.position ? `${raceState.position.place}/${raceState.position.total}` : '';
    if (pk !== lastPosKey) {
      lastPosKey = pk;
      elPos.classList.toggle('hidden', !pk);
      if (pk) {
        elPos.querySelector('b').textContent = String(raceState.position.place);
        elPos.querySelector('small').textContent = `/${raceState.position.total}`;
        elPos.classList.toggle('first', raceState.position.place === 1);
        elPos.classList.remove('flash');
        void elPos.offsetWidth;
        elPos.classList.add('flash');
      }
    }

    drawMinimap(carState, raceState.nextCpIdx, raceState.tigerWalkActive);
  }

  relabel();

  return {
    setRivals(list) {
      rivals = list || [];
    },
    setIntroMode,
    resetCountdown,
    renderRanking,
    showBanner,
    showFinish,
    hideFinish,
    hideAll,
    relabel,
    cpName,
    update
  };
}
