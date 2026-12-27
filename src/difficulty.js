/*
 * All AI difficulty numbers live here (v0.6.8). Calibrated with tools/ai_sim (headless race
 * simulator that drives the real kart physics): see docs/CHANGELOG.md for the measured win rates.
 *
 * Difficulty progression is driven by real cornering line, tiered drift control (Blue T1 ->
 * Yellow/Gold T2 -> Purple/Violet T3), and post-corner nitro discipline rather than inflating
 * AI top speed above the player (all AI speedMul <= 1.0).
 *
 *  speedMul   multiplier on the kart's base top speed (the player is always 1.0)
 *  trackPace  subtle per-track balance multiplier so each difficulty feels consistent everywhere
 *  cornerK    share of the kart's maximum yaw rate the AI dares to use in corners (higher = faster)
 *  laneBias   subtle straightaway lane preference (m) so 5 rivals spread naturally across the track
 *  driftBias  per-rival variation in drift initiation enthusiasm
 *  nitroBias  per-rival variation in straightaway / overtaking nitro timing
 *  drift      base chance to drift a corner worth drifting; tierGoal = target mini-turbo tier (1/2/3)
 *  nitro      base chance to fire manual nitro on clear post-corner straights
 *  noise      metres of lateral wobble on the racing line (sloppier = bigger)
 *  mistake    chance per corner of braking late / turning in early
 *  avoid      steer away from the player (Easy)
 *  bump       chance to lean into the player when side by side (Normal: occasional)
 *  block      move across to block a player close behind (Hard)
 *  ram        chance to ram when side by side (Hard)
 *  rubber     subtle catch-up / slow-down when far from the player: { lead, slow, trail, fast }
 */
export const DIFFICULTY = {
  easy: {
    rivals: [
      { speedMul: 0.87, cornerK: 0.67, laneBias: -1.2, driftBias: 1.05, nitroBias: 1.0 },
      { speedMul: 0.855, cornerK: 0.65, laneBias: 1.3, driftBias: 0.9, nitroBias: 0.8 },
      { speedMul: 0.845, cornerK: 0.64, laneBias: -0.5, driftBias: 1.15, nitroBias: 1.1 },
      { speedMul: 0.835, cornerK: 0.62, laneBias: 0.8, driftBias: 0.85, nitroBias: 0.7 },
      { speedMul: 0.825, cornerK: 0.60, laneBias: 0.0, driftBias: 0.95, nitroBias: 0.9 }
    ],
    drift: 0.24,
    tierGoal: 1,
    nitro: 0.12,
    nitroMin: 58,
    noise: 1.35,
    mistake: 0.24,
    avoid: true,
    bump: 0,
    block: false,
    ram: 0,
    rubber: { lead: 25, slow: 0.14, trail: 140, fast: 0.02 }
  },
  normal: {
    rivals: [
      { speedMul: 0.903, cornerK: 0.83, laneBias: -1.1, driftBias: 1.08, nitroBias: 1.1 },
      { speedMul: 0.896, cornerK: 0.815, laneBias: 1.2, driftBias: 1.0, nitroBias: 0.95 },
      { speedMul: 0.889, cornerK: 0.80, laneBias: -0.4, driftBias: 1.12, nitroBias: 1.05 },
      { speedMul: 0.882, cornerK: 0.785, laneBias: 0.9, driftBias: 0.92, nitroBias: 0.9 },
      { speedMul: 0.875, cornerK: 0.77, laneBias: 0.1, driftBias: 0.96, nitroBias: 1.0 }
    ],
    trackPace: { stadium: 1.002, downtown: 0.985, grand: 0.995 },
    drift: 0.76,
    tierGoal: 2,
    nitro: 0.72,
    nitroMin: 32,
    noise: 0.72,
    mistake: 0.10,
    avoid: false,
    bump: 0.25,
    block: false,
    ram: 0,
    rubber: { lead: 65, slow: 0.055, trail: 75, fast: 0.035 }
  },
  hard: {
    rivals: [
      { speedMul: 0.949, cornerK: 0.948, laneBias: -0.9, driftBias: 1.12, nitroBias: 1.1 },
      { speedMul: 0.942, cornerK: 0.938, laneBias: 1.0, driftBias: 1.05, nitroBias: 1.05 },
      { speedMul: 0.935, cornerK: 0.928, laneBias: -0.3, driftBias: 1.08, nitroBias: 1.0 },
      { speedMul: 0.928, cornerK: 0.918, laneBias: 0.8, driftBias: 0.96, nitroBias: 0.95 },
      { speedMul: 0.921, cornerK: 0.908, laneBias: 0.1, driftBias: 1.0, nitroBias: 0.92 }
    ],
    trackPace: { rec: 0.992, downtown: 0.996, grand: 0.985 },
    drift: 0.94,
    tierGoal: 3,
    nitro: 0.96,
    nitroMin: 24,
    noise: 0.26,
    mistake: 0.042,
    avoid: false,
    bump: 0.25,
    block: true,
    ram: 0.55,
    rubber: { lead: 95, slow: 0.035, trail: 55, fast: 0.045 }
  }
};

export const DIFFICULTY_KEYS = ['easy', 'normal', 'hard', 'tt'];
/** Five distinct Mizzou-themed tiger rivals. `id` maps to car.js LIVERIES. */
export const RIVALS = [
  { id: 'white', nameKey: 'rival.white', color: '#f3efe6' },
  { id: 'shadow', nameKey: 'rival.shadow', color: '#8a8f99' },
  { id: 'amber', nameKey: 'rival.amber', color: '#ea7a32' },
  { id: 'steel', nameKey: 'rival.steel', color: '#5ba8cc' },
  { id: 'brick', nameKey: 'rival.brick', color: '#d9534f' }
];
