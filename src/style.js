import * as THREE from 'three';

/**
 * Tiger Rush art style: "Campus diorama, golden afternoon" + time/season presets.
 * Everything visual (colors, textures, lights, sky) comes from this file,
 * so every track looks like the same game. See docs/STYLE.md.
 */

export const PALETTE = {
  // Brand / Race elements
  gold: 0xf1b82d,
  goldBright: 0xffd45c,
  black: 0x111111,

  // Sky & light — afternoon (default)
  skyTop: 0x4f8fd6,
  skyHorizon: 0xf3e7cf,
  sun: 0xfff0d2,
  hemiSky: 0xd6e6ff,
  hemiGround: 0x8a7b62,

  // Sky & light — dusk (Grand Tour)
  duskSkyTop: 0x2e3f73,
  duskSkyHorizon: 0xf2a35e,
  duskSun: 0xffb070,
  duskHemiSky: 0xd9a88c,
  duskHemiGround: 0x4f433a,

  // Sky & light — night (Downtown Nights)
  nightSkyTop: 0x0b1430,
  nightSkyHorizon: 0x2b2f4a,
  nightFog: 0x1a1f33,
  nightMoon: 0x9db4ff,
  nightHemiSky: 0x5c6d99,
  nightHemiGround: 0x1e202c,
  windowLit: 0xffd58a,

  // Ground
  pavement: 0xc8bfae,
  groundGrass: 0x8fa862, // unmapped ground between features: muted, unstriped grass
  lawn: 0x7fae52,
  lawnLight: 0x8dbb5c,
  lawnDark: 0x729f48,
  campusGreen: 0x86a95a,
  plaza: 0xcdb8a0,
  street: 0x5b5a5a,
  footpath: 0xd9cfbf,

  // Track
  brickPaver: 0xa14d36,
  brickPaverAlt: 0x8f412d,
  brickPaverWarm: 0xb0583e,
  mortar: 0xcbb8a4,
  asphalt: 0x4a4a4d,
  edgeBand: 0xe6dccb,
  curb: 0xe9b322,
  turfLight: 0x5c9a3e,
  turfDark: 0x4d8a34,
  turfLine: 0xf0ece0,
  barrierRed: 0xc84b31,
  barrierWhite: 0xeee8dc,

  // Architecture
  redBrick: 0xa5492f,
  limestone: 0xd8caa8,
  whiteTrim: 0xf4efe6,
  columnsStone: 0xece3cf,
  stepsStone: 0xd9d2c4,
  waterTowerWhite: 0xeae6dc,
  smokestackBand: 0xb64b3a,
  domeDark: 0x3c4048,
  glass: 0x2b3a48,
  skybridgeGlass: 0x5c7c94,
  slateRoof: 0x484b53,
  greenMetalRoof: 0x4e7a6a, // MizzouRec, Memorial Union landmarks
  leadRoof: 0x8e979b,
  flatRoof: 0x77726b,
  stadium: 0x8a877d,
  stadiumDark: 0x5e5c56,

  // Facade accents
  facadeStoneFrame: 0xb8a985,
  facadeStoneBand: 0xe6dbc0,
  facadeStadiumFrame: 0x6f6c64,
  facadeStadiumGlass: 0x3a3f46,
  facadeStadiumBand: 0x9c998f,
  fillerBrickWall: 0x9a6a58,
  fillerBrickFrame: 0xe8e1d4,
  fillerBrickBand: 0xb08573,
  fillerStoneWall: 0xcfc4ab,
  fillerStoneFrame: 0xa89c80,
  fillerStoneBand: 0xddd3bd,
  fillerGreyWall: 0xb4b0a8,
  fillerGreyFrame: 0x8d8a84,
  fillerGreyBand: 0xc4c0b8,
  fillerGlass: 0x34404b,

  // Night signage (fictional hotel marquee)
  neonWarm: 0xff8c42,
  neonCyan: 0x5cc8f0,

  // Nature & Street furniture
  trunk: 0x6b4c35,
  leaves: [0x4f8a3c, 0x5e9a45, 0x6faa4e, 0x3f7a35],
  autumnLeaves: [0xc8742c, 0xd9a441, 0xa8432b, 0x6f8a3a],
  redbud: 0xd77aa9,
  ironBlack: 0x1b1b1d,
  lampGlow: 0xffe2a6,

  // Kart & VFX
  kartBody: 0x17181b,
  kartMetal: 0x6a6d73,
  kartTire: 0x111214,
  kartDriver: 0x22252b,
  kartVisor: 0x1d2a36,
  brakeRed: 0xcc1f1f,
  brakeGlow: 0xff1e1e,
  brakeIdle: 0x450505,
  flameOrange: 0xffb703,
  sparkIdle: 0xd1d5db,
  sparkBlue: 0x38bdf8,
  sparkOrange: 0xfb923c,
  sparkPink: 0xff6bd5
};

export const TRACK_PRESETS = {
  rec: 'afternoon',
  quad: 'afternoon',
  lowry: 'autumn_afternoon',
  stadium: 'afternoon',
  downtown: 'night',
  grand: 'dusk'
};

export function getPresetForTrack(trackId) {
  return TRACK_PRESETS[trackId] || 'afternoon';
}

const texCache = new Map();
function cached(key, make) {
  if (!texCache.has(key)) texCache.set(key, make());
  return texCache.get(key);
}
export const hex = (c) => '#' + c.toString(16).padStart(6, '0');

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTex(w, h, draw, { repeat = true, flipY = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.flipY = flipY;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* ---------- Facades: one texture tile = one bay (BAY m) x one floor (FLOOR m) ---------- */
export const BAY = 3.4;
export const FLOOR = 3.8;

const FACADES = {
  red_brick: {
    wall: PALETTE.redBrick,
    frame: PALETTE.whiteTrim,
    glass: PALETTE.glass,
    band: PALETTE.whiteTrim,
    brick: true,
    tall: false
  },
  limestone: {
    wall: PALETTE.limestone,
    frame: PALETTE.facadeStoneFrame,
    glass: PALETTE.glass,
    band: PALETTE.facadeStoneBand,
    brick: false,
    tall: true
  },
  stadium: {
    wall: PALETTE.stadium,
    frame: PALETTE.facadeStadiumFrame,
    glass: PALETTE.facadeStadiumGlass,
    band: PALETTE.facadeStadiumBand,
    brick: false,
    tall: false
  },
  filler_brick: {
    wall: PALETTE.fillerBrickWall,
    frame: PALETTE.fillerBrickFrame,
    glass: PALETTE.fillerGlass,
    band: PALETTE.fillerBrickBand,
    brick: true,
    tall: false
  },
  filler_stone: {
    wall: PALETTE.fillerStoneWall,
    frame: PALETTE.fillerStoneFrame,
    glass: PALETTE.fillerGlass,
    band: PALETTE.fillerStoneBand,
    brick: false,
    tall: false
  },
  filler_grey: {
    wall: PALETTE.fillerGreyWall,
    frame: PALETTE.fillerGreyFrame,
    glass: PALETTE.fillerGlass,
    band: PALETTE.fillerGreyBand,
    brick: false,
    tall: false
  }
};
export const FACADE_KINDS = Object.keys(FACADES);

/**
 * Day facade: 1x1 bay tile (128x144).
 * Night facade: 4x4 bay tile (256x256) with ~40% of windows lit warm gold.
 */
export function facadeTexture(kind, night = false) {
  return cached(`facade:${kind}:${night ? 'night' : 'day'}`, () => {
    const f = FACADES[kind] || FACADES.filler_grey;
    if (!night) {
      const t = canvasTex(128, 144, (g, w, h) => {
        const r = rng(kind.length * 977);
        g.fillStyle = hex(f.wall);
        g.fillRect(0, 0, w, h);
        if (f.brick) {
          for (let y = 0; y < h; y += 6) {
            g.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.03})`;
            g.fillRect(0, y, w, 1);
          }
        } else {
          for (let y = 0; y < h; y += 24) {
            g.fillStyle = 'rgba(0,0,0,0.05)';
            g.fillRect(0, y, w, 1);
          }
        }
        g.fillStyle = hex(f.band);
        g.fillRect(0, 0, w, 8);
        const ww = f.tall ? 44 : 52;
        const wh = f.tall ? 92 : 76;
        const wx = (w - ww) / 2;
        const wy = f.tall ? 26 : 36;
        g.fillStyle = hex(f.frame);
        g.fillRect(wx - 5, wy - 5, ww + 10, wh + 12);
        g.fillStyle = hex(f.glass);
        g.fillRect(wx, wy, ww, wh);
        g.fillStyle = 'rgba(255,255,255,0.14)';
        g.fillRect(wx, wy, ww, wh * 0.35);
        g.fillStyle = hex(f.frame);
        g.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        g.fillRect(wx, wy + wh * 0.42, ww, 3);
      }, { flipY: false });
      t.repeat.set(1 / BAY, 1 / FLOOR);
      t.offset.set(0, -1 / FLOOR);
      return t;
    }

    // Night 4x4 bay atlas so ~40% of windows light up organically
    const cols = 4;
    const rows = 4;
    const t = canvasTex(256, 256, (g, w, h) => {
      const r = rng(kind.length * 1337 + 17);
      const cw = w / cols;
      const ch = h / rows;
      g.fillStyle = hex(f.wall);
      g.fillRect(0, 0, w, h);
      for (let row = 0; row < rows; row++) {
        g.fillStyle = hex(f.band);
        g.fillRect(0, row * ch, w, 3);
        for (let col = 0; col < cols; col++) {
          const lit = r() < 0.4;
          const ww = f.tall ? 24 : 28;
          const wh = f.tall ? 42 : 34;
          const wx = col * cw + (cw - ww) / 2;
          const wy = row * ch + (f.tall ? 11 : 15);
          g.fillStyle = hex(f.frame);
          g.fillRect(wx - 2, wy - 2, ww + 4, wh + 5);
          g.fillStyle = lit ? hex(PALETTE.windowLit) : hex(f.glass);
          g.fillRect(wx, wy, ww, wh);
          g.fillStyle = hex(f.frame);
          g.fillRect(wx + ww / 2 - 1, wy, 2, wh);
          g.fillRect(wx, wy + wh * 0.44, ww, 2);
        }
      }
    }, { flipY: false });
    t.repeat.set(1 / (BAY * cols), 1 / (FLOOR * rows));
    t.offset.set(0, -1 / (FLOOR * rows));
    return t;
  });
}

export function facadeEmissiveTexture(kind) {
  return cached(`facadeEmissive:${kind}`, () => {
    const f = FACADES[kind] || FACADES.filler_grey;
    const cols = 4;
    const rows = 4;
    const t = canvasTex(256, 256, (g, w, h) => {
      const r = rng(kind.length * 1337 + 17);
      const cw = w / cols;
      const ch = h / rows;
      g.fillStyle = '#000000';
      g.fillRect(0, 0, w, h);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const lit = r() < 0.4;
          if (!lit) continue;
          const ww = f.tall ? 24 : 28;
          const wh = f.tall ? 42 : 34;
          const wx = col * cw + (cw - ww) / 2;
          const wy = row * ch + (f.tall ? 11 : 15);
          g.fillStyle = hex(PALETTE.windowLit);
          g.fillRect(wx, wy, ww, wh);
        }
      }
    }, { flipY: false });
    t.repeat.set(1 / (BAY * cols), 1 / (FLOOR * rows));
    t.offset.set(0, -1 / (FLOOR * rows));
    return t;
  });
}

const matCache = new Map();
export function mat(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}

/** Dispose & clear cached procedural textures/materials on track unload so texture count returns to baseline. */
export function clearCachedResources() {
  for (const m of matCache.values()) {
    m.dispose?.();
  }
  matCache.clear();
  for (const t of texCache.values()) {
    t.dispose?.();
  }
  texCache.clear();
}

export function wallMaterial(kind, night = false) {
  const key = `wall:${kind}:${night ? 'night' : 'day'}`;
  return mat(key, () => {
    if (night) {
      return new THREE.MeshStandardMaterial({
        map: facadeTexture(kind, true),
        emissive: PALETTE.windowLit,
        emissiveMap: facadeEmissiveTexture(kind),
        emissiveIntensity: 0.9,
        roughness: 0.92,
        metalness: 0
      });
    }
    return new THREE.MeshStandardMaterial({
      map: facadeTexture(kind, false),
      roughness: 0.92,
      metalness: 0
    });
  });
}

export function roofMaterial(kind) {
  const c =
    kind === 'red_brick' || kind === 'filler_brick'
      ? PALETTE.slateRoof
      : kind === 'limestone'
      ? PALETTE.leadRoof
      : PALETTE.flatRoof;
  return mat('roof:' + c, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
}

export function solid(color, opts = {}) {
  return mat('solid:' + color + JSON.stringify(opts), () =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts })
  );
}

/* ---------- Ground & track textures (world-meter UVs) ---------- */
export function lawnTexture(striped) {
  return cached('lawn:' + striped, () => {
    const t = canvasTex(256, 256, (g, w, h) => {
      const r = rng(7);
      if (striped) {
        for (let i = 0; i < 4; i++) {
          g.fillStyle = hex(i % 2 ? PALETTE.lawnLight : PALETTE.lawnDark);
          g.fillRect((i * w) / 4, 0, w / 4, h);
        }
      } else {
        g.fillStyle = hex(PALETTE.campusGreen);
        g.fillRect(0, 0, w, h);
      }
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '255,255,220' : '20,50,10'},${0.05 + r() * 0.05})`;
        g.fillRect(r() * w, r() * h, 2, 3);
      }
    });
    t.repeat.set(1 / 24, 1 / 24);
    return t;
  });
}

/** Brick paver road. Tile = 4 m along the road x full width (u 0..1). */
export function brickPaverTexture() {
  return cached('paver', () => {
    const t = canvasTex(256, 256, (g, w, h) => {
      const r = rng(31);
      g.fillStyle = hex(PALETTE.mortar);
      g.fillRect(0, 0, w, h);
      const bw = 24;
      const bh = 12;
      for (let row = 0; row * bh < h; row++) {
        const off = row % 2 ? bw / 2 : 0;
        for (let x = -bw; x < w + bw; x += bw) {
          const k = r();
          g.fillStyle = hex(
            k < 0.5 ? PALETTE.brickPaver : k < 0.85 ? PALETTE.brickPaverAlt : PALETTE.brickPaverWarm
          );
          g.fillRect(x + off + 1, row * bh + 1, bw - 2, bh - 2);
        }
      }
    });
    t.repeat.set(3, 1);
    return t;
  });
}

export function asphaltTexture() {
  return cached('asphalt', () => {
    const t = canvasTex(256, 256, (g, w, h) => {
      const r = rng(5);
      g.fillStyle = hex(PALETTE.asphalt);
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) {
        const v = 60 + Math.floor(r() * 30);
        g.fillStyle = `rgb(${v},${v},${v + 3})`;
        g.fillRect(r() * w, r() * h, 2, 2);
      }
      g.fillStyle = hex(PALETTE.whiteTrim);
      g.fillRect(10, 0, 5, h);
      g.fillRect(w - 15, 0, 5, h);
    });
    t.repeat.set(1, 1);
    return t;
  });
}

/** Mowed turf strip for grass/field sections (Faurot Field adds its own yard lines). */
export function turfTexture() {
  return cached('turf', () => {
    const t = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = hex(PALETTE.turfLight);
      g.fillRect(0, 0, w, h / 2);
      g.fillStyle = hex(PALETTE.turfDark);
      g.fillRect(0, h / 2, w, h / 2);
      g.fillStyle = 'rgba(255,255,240,0.06)';
      for (let i = 0; i < 600; i++) {
        g.fillRect((i * 73) % w, (i * 137) % h, 2, 3);
      }
    });
    t.repeat.set(1, 0.5);
    return t;
  });
}

/** Yellow racing curb with black diagonal hazard stripes (P1 §7). */
export function curbTexture() {
  return cached('curbStripe', () => {
    return canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = hex(PALETTE.curb);
      g.fillRect(0, 0, w, h);
      g.fillStyle = hex(PALETTE.black);
      const stripe = 32;
      for (let y = -w; y < h + w; y += stripe * 2) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y + w * 0.5);
        g.lineTo(w, y + w * 0.5 + stripe * 0.65);
        g.lineTo(0, y + stripe * 0.65);
        g.closePath();
        g.fill();
      }
    });
  });
}

export function checkerTexture() {
  return cached('checker', () =>
    canvasTex(256, 32, (g, w, h) => {
      const c = 16;
      for (let y = 0; y < 2; y++)
        for (let x = 0; x < c; x++) {
          g.fillStyle = (x + y) % 2 ? hex(PALETTE.black) : hex(PALETTE.gold);
          g.fillRect((x * w) / c, (y * h) / 2, w / c, h / 2);
        }
    })
  );
}

/** Procedural stadium scoreboard graphic (fictional Tiger Rush branding only). */
export function scoreboardTexture() {
  return cached('scoreboard', () =>
    canvasTex(512, 256, (g, w, h) => {
      const font = (wt, px) => `italic ${wt} ${px}px "Saira Condensed", "Arial Narrow", sans-serif`;
      g.fillStyle = hex(PALETTE.black);
      g.fillRect(0, 0, w, h);
      g.strokeStyle = hex(PALETTE.gold);
      g.lineWidth = 12;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = hex(PALETTE.gold);
      g.fillRect(22, 22, w - 44, 52);
      g.fillStyle = hex(PALETTE.black);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = font(800, 44);
      g.fillText('MIZZOU  TIGERS', w / 2, 49);
      // Lap-time style display
      g.fillStyle = hex(PALETTE.goldBright);
      g.font = 'bold 72px monospace';
      g.fillText('01:28.4', w / 2, 140);
      g.fillStyle = hex(PALETTE.whiteTrim);
      g.font = font(700, 28);
      g.fillText('FAUROT FIELD · TIGER RUSH', w / 2, 212);
    }, { repeat: false })
  );
}

/** Black fascia band with gold lettering for the stadium's south seating. */
export function stadiumFasciaTexture() {
  return cached('stadiumFascia', () =>
    canvasTex(1024, 64, (g, w, h) => {
      g.fillStyle = hex(PALETTE.black);
      g.fillRect(0, 0, w, h);
      g.fillStyle = hex(PALETTE.gold);
      g.fillRect(0, 0, w, 5);
      g.fillRect(0, h - 5, w, 5);
      g.font = 'italic 800 40px "Saira Condensed", "Arial Narrow", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('MIZZOU  ·  FAUROT FIELD  ·  M-I-Z  Z-O-U', w / 2, h / 2 + 2);
    }, { repeat: false })
  );
}

/** Fictional retro hotel marquee sign for Downtown Nights (zero real trademarks). */
export function hotelSignTexture() {
  return cached('hotelSign', () =>
    canvasTex(256, 96, (g, w, h) => {
      g.fillStyle = hex(PALETTE.black);
      g.fillRect(0, 0, w, h);
      g.strokeStyle = hex(PALETTE.neonWarm);
      g.lineWidth = 6;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.strokeStyle = hex(PALETTE.neonCyan);
      g.lineWidth = 2;
      g.strokeRect(13, 13, w - 26, h - 26);
      g.fillStyle = hex(PALETTE.goldBright);
      g.font = 'bold 30px sans-serif';
      g.textAlign = 'center';
      g.fillText('GRAND HOTEL', w / 2, 54);
      g.fillStyle = hex(PALETTE.neonCyan);
      g.font = 'bold 14px sans-serif';
      g.fillText('8TH ST · DOWNTOWN', w / 2, 76);
    }, { repeat: false })
  );
}

/** Cached animated-style chevron texture for Lap 1 lead-in (Tiger Walk / 8th St). */
export function leadInTexture() {
  return cached('leadIn', () => {
    const t = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = 'rgba(241,184,45,0.18)';
      g.fillRect(8, 0, 112, h);
      g.fillStyle = 'rgba(241,184,45,0.9)';
      g.fillRect(6, 0, 5, h);
      g.fillRect(117, 0, 5, h);
      g.strokeStyle = 'rgba(255,236,170,0.95)';
      g.lineWidth = 9;
      g.lineCap = g.lineJoin = 'round';
      for (let y = 40; y < h; y += 64) {
        g.beginPath();
        g.moveTo(28, y + 24);
        g.lineTo(64, y);
        g.lineTo(100, y + 24);
        g.stroke();
      }
    }, { repeat: false });
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/** Cached radial ground light pool for dusk/night lampposts (zero texture leak across switches). */
export function lampPoolTexture(isNight) {
  return cached(`lampPool:${isNight ? 'night' : 'dusk'}`, () =>
    canvasTex(64, 64, (g, w, h) => {
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, isNight ? 'rgba(255,226,166,0.42)' : 'rgba(255,213,138,0.22)');
      grad.addColorStop(1, 'rgba(255,226,166,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }, { repeat: false })
  );
}

/* ---------- Sky, fog & light presets (STYLE.md §10) ---------- */
const ATMOSPHERE_PRESETS = {
  afternoon: {
    skyTop: PALETTE.skyTop,
    skyHorizon: PALETTE.skyHorizon,
    fogColor: PALETTE.skyHorizon,
    fogNear: 220,
    fogFar: 900,
    sunColor: PALETTE.sun,
    sunIntensity: 2.3,
    sunDir: [-0.55, 0.75, 0.37], // ~48 deg from SW
    hemiSky: PALETTE.hemiSky,
    hemiGround: PALETTE.hemiGround,
    hemiIntensity: 1.35,
    exposure: 1.0
  },
  autumn_afternoon: {
    skyTop: PALETTE.skyTop,
    skyHorizon: PALETTE.skyHorizon,
    fogColor: PALETTE.skyHorizon,
    fogNear: 220,
    fogFar: 900,
    sunColor: PALETTE.sun,
    sunIntensity: 2.3,
    sunDir: [-0.55, 0.75, 0.37],
    hemiSky: PALETTE.hemiSky,
    hemiGround: PALETTE.hemiGround,
    hemiIntensity: 1.35,
    exposure: 1.0
  },
  dusk: {
    skyTop: PALETTE.duskSkyTop,
    skyHorizon: PALETTE.duskSkyHorizon,
    fogColor: PALETTE.duskSkyHorizon,
    fogNear: 160,
    fogFar: 700,
    sunColor: PALETTE.duskSun,
    sunIntensity: 1.8,
    sunDir: [-0.95, 0.21, 0.22], // ~12 deg low from west
    hemiSky: PALETTE.duskHemiSky,
    hemiGround: PALETTE.duskHemiGround,
    hemiIntensity: 0.9,
    exposure: 0.96
  },
  night: {
    skyTop: PALETTE.nightSkyTop,
    skyHorizon: PALETTE.nightSkyHorizon,
    fogColor: PALETTE.nightFog,
    fogNear: 120,
    fogFar: 520,
    sunColor: PALETTE.nightMoon,
    sunIntensity: 0.5,
    sunDir: [-0.45, 0.72, 0.52],
    hemiSky: PALETTE.nightHemiSky,
    hemiGround: PALETTE.nightHemiGround,
    hemiIntensity: 0.35,
    exposure: 1.08
  }
};

export function setupAtmosphere(scene, renderer, preset = 'afternoon', { shadows = true, shadowSize = 2048 } = {}) {
  const cfg = ATMOSPHERE_PRESETS[preset] || ATMOSPHERE_PRESETS.afternoon;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.exposure;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const skyGeo = new THREE.SphereGeometry(1500, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(cfg.skyTop) },
      horizon: { value: new THREE.Color(cfg.skyHorizon) }
    },
    vertexShader:
      'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader:
      'uniform vec3 top; uniform vec3 horizon; varying vec3 vP; void main(){ float k = smoothstep(-0.05, 0.55, vP.y); gl_FragColor = vec4(mix(horizon, top, k), 1.0); }'
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  sky.onBeforeRender = (_r, _s, cam) => {
    sky.position.set(cam.position.x, 0, cam.position.z);
    sky.updateMatrixWorld();
  };
  scene.add(sky);

  scene.fog = new THREE.Fog(cfg.fogColor, cfg.fogNear, cfg.fogFar);

  const hemi = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const ext = 120;
  Object.assign(sun.shadow.camera, {
    near: 10,
    far: 420,
    left: -ext,
    right: ext,
    top: ext,
    bottom: -ext
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  const sunDir = new THREE.Vector3(...cfg.sunDir).normalize();

  return {
    preset,
    isNight: preset === 'night',
    isDusk: preset === 'dusk',
    sky,
    sun,
    hemi,
    follow(target) {
      sun.position.set(target.x + sunDir.x * 200, sunDir.y * 200, target.z + sunDir.z * 200);
      sun.target.position.set(target.x, 0, target.z);
    },
    dispose() {
      scene.remove(sky, hemi, sun, sun.target);
      skyGeo.dispose();
      skyMat.dispose();
      if (sun.shadow?.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
      if (sun.shadow?.mapPass) {
        sun.shadow.mapPass.dispose();
        sun.shadow.mapPass = null;
      }
      sun.dispose();
      hemi.dispose();
    }
  };
}
