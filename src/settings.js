// Persistent player settings (audio, graphics, touch). Stored in localStorage.
const KEY = 'tiger_rush_settings_v1';

export const isTouchDevice =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 1);

const prefersReducedMotion =
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const DEFAULTS = {
  master: 80,
  music: 55,
  sfx: 85,
  ambience: 60,
  muted: false,
  quality: 'auto', // auto | high | medium | low
  reducedMotion: prefersReducedMotion,
  autoAccel: true,
  touchSize: 'm',
  seenDriftTip: false,
  difficulty: 'normal' // easy | normal | hard | tt (time trial, no rivals)
};

let data = { ...DEFAULTS };
try {
  const raw = localStorage.getItem(KEY);
  if (raw) data = { ...DEFAULTS, ...JSON.parse(raw) };
} catch {
  /* ignore */
}

function syncDomFlags() {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('reduce-motion', !!data.reducedMotion);
  }
}
syncDomFlags();

const listeners = new Set();

export const settings = {
  get(k) {
    return data[k];
  },
  set(k, v) {
    if (data[k] === v) return;
    data[k] = v;
    if (k === 'reducedMotion') syncDomFlags();
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* ignore */
    }
    for (const fn of listeners) fn(k, v);
  },
  all() {
    return { ...data };
  },
  onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
};

/**
 * Resolve the quality preset into renderer numbers and animation LOD budgets.
 * auto = high on desktop, medium on phones/tablets.
 */
export function resolveQuality() {
  const isAuto = data.quality === 'auto';
  let q = data.quality;
  if (isAuto) {
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    q = isTouchDevice || small ? 'medium' : 'high';
  }
  const dpr = window.devicePixelRatio || 1;
  if (q === 'high') {
    // On Auto, cap DPR at 1.5 + 1536 shadow map so HiDPI / Retina integrated-GPU laptops sustain smooth 60 FPS
    return {
      name: q,
      pixelRatio: Math.min(dpr, isAuto ? 1.5 : 1.75),
      shadows: true,
      shadowSize: isAuto ? 1536 : 2048,
      antialias: true,
      ambientAnim: true,
      windAmp: 1.0,
      fountainAnim: true,
      crowdRate: 1,
      particleScale: 1.0
    };
  }
  if (q === 'medium') {
    return {
      name: q,
      pixelRatio: Math.min(dpr, 1.35),
      shadows: true,
      shadowSize: 1024,
      antialias: true,
      ambientAnim: true,
      windAmp: 0.72,
      fountainAnim: true,
      crowdRate: 2,
      particleScale: 0.72
    };
  }
  return {
    name: q,
    pixelRatio: Math.min(dpr, 1),
    shadows: false,
    shadowSize: 512,
    antialias: false,
    ambientAnim: false,
    windAmp: 0,
    fountainAnim: false,
    crowdRate: 0,
    particleScale: 0.45
  };
}
