/*
 * All AI difficulty numbers live here (v0.6). Calibrated with tools/ai_sim (headless race
 * simulator that drives the real kart physics): see docs/CHANGELOG.md for the measured win rates.
 *
 *  speedMul   multiplier on the kart's base top speed (the player is always 1.0)
 *  trackPace  extra multiplier on some tracks, so a difficulty feels the same everywhere
 *  cornerK    share of the kart's maximum yaw rate the AI dares to use in corners (higher = faster)
 *  drift      chance to drift a corner that is worth drifting; tierGoal = mini-turbo tier it waits for
 *  nitro      chance to fire nitro on a straight when the tank is above 30
 *  noise      metres of lateral wobble on the racing line (sloppier = bigger)
 *  mistake    chance per corner of braking late / turning in early
 *  avoid      steer away from the player (Easy)
 *  bump       chance to lean into the player when side by side (Normal: occasional)
 *  block      move across to block a player close behind (Hard)
 *  ram        chance to ram when side by side (Hard)
 *  rubber     catch-up / slow-down when far from the player: { lead: m, slow: max share, trail: m, fast: max share }
 */
export const DIFFICULTY = {
  easy: {
    rivals: [
      { speedMul: 0.82, cornerK: 0.64 },
      { speedMul: 0.8, cornerK: 0.6 }
    ],
    drift: 0.15,
    tierGoal: 1,
    nitro: 0,
    noise: 1.4,
    mistake: 0.22,
    avoid: true,
    bump: 0,
    block: false,
    ram: 0,
    rubber: { lead: 25, slow: 0.14, trail: 140, fast: 0.02 }
  },
  normal: {
    rivals: [
      { speedMul: 0.94, cornerK: 0.83 },
      { speedMul: 0.92, cornerK: 0.79 }
    ],
    trackPace: { stadium: 1.019, downtown: 1.002, grand: 1.003 },
    drift: 0.6,
    tierGoal: 2,
    nitro: 0.5,
    noise: 0.8,
    mistake: 0.1,
    avoid: false,
    bump: 0.3,
    block: false,
    ram: 0,
    rubber: { lead: 60, slow: 0.06, trail: 70, fast: 0.04 }
  },
  hard: {
    rivals: [
      { speedMul: 0.997, cornerK: 0.95 },
      { speedMul: 0.982, cornerK: 0.93 }
    ],
    trackPace: { rec: 0.988, downtown: 1.002, grand: 0.973 },
    drift: 0.95,
    tierGoal: 2,
    nitro: 1,
    noise: 0.25,
    mistake: 0.03,
    avoid: false,
    bump: 0.3,
    block: true,
    ram: 0.7,
    rubber: { lead: 90, slow: 0.04, trail: 45, fast: 0.06 }
  }
};

export const DIFFICULTY_KEYS = ['easy', 'normal', 'hard', 'tt'];
/** The two rivals. `id` is also the kart livery (car.js LIVERIES). */
export const RIVALS = [
  { id: 'white', nameKey: 'rival.white', color: '#f3efe6' },
  { id: 'shadow', nameKey: 'rival.shadow', color: '#8a8f99' }
];
