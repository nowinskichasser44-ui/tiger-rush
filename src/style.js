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

  // Sky & light — winter snow (Francis Quad Loop)
  winterSkyTop: 0x6b94c4,
  winterSkyHorizon: 0xe6eff7,
  winterFog: 0xe2ecf5,
  winterSun: 0xf4f8ff,
  winterHemiSky: 0xdcecff,
  winterHemiGround: 0xb8c8d8,
  snowBase: 0xe6eef5,
  snowShadow: 0xc8d8e6,
  snowRoof: 0xe1eaf2,
  winterLeaves: [0x2f5a46, 0x3b6852, 0xc9d9e6, 0xdce7f1],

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
  redBrick: 0x9b5240,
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
  flameNitro: 0xff6e1a,
  flameYellow: 0xffd62e,
  flamePurple: 0xb34dff,
  sparkIdle: 0xd1d5db,
  sparkBlue: 0x38bdf8,
  sparkOrange: 0xffd62e,
  sparkPink: 0xb34dff
};

export const TRACK_PRESETS = {
  rec: 'afternoon',
  quad: 'winter',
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

export function canvasTex(w, h, draw, { repeat = true, flipY = true } = {}) {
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
  },
  // v0.6 campus variety (DESIGN §3.1): arched Victorian brick, tan brick, deep-red paired
  // windows, Collegiate Gothic stone, and modern ribbon-window blocks.
  brick_arched: {
    wall: 0x984d3b,
    frame: PALETTE.whiteTrim,
    glass: PALETTE.glass,
    band: 0xa95f49,
    brick: true,
    tall: true,
    win: 'arch'
  },
  brick_tan: {
    wall: 0xc79a6b,
    frame: 0xf1ead8,
    glass: PALETTE.glass,
    band: 0xd8b48a,
    brick: true,
    tall: false,
    win: 'rect'
  },
  brick_dark: {
    wall: 0x84402c,
    frame: 0xe9dfcc,
    glass: 0x26323d,
    band: 0x93503a,
    brick: true,
    tall: false,
    win: 'pair'
  },
  stone_gothic: {
    wall: 0xcbbd9b,
    frame: 0x9f9172,
    glass: 0x2b3640,
    band: 0xdacfb4,
    brick: false,
    tall: true,
    win: 'pointed'
  },
  modern: {
    wall: 0xd6d1c6,
    frame: 0x9a968e,
    glass: 0x3b4d5c,
    band: 0xe4e0d7,
    brick: false,
    tall: false,
    win: 'ribbon'
  },
  // Plain walls: windows are modelled as geometry on top (src/architecture.js)
  ashlar: { stones: [0xd9ccae, 0xcdbf9e, 0xe3d8bf, 0xc2b494, 0xd3c8b0], joint: 0xb3a686, course: 0.42, tile: 3 },
  sandstone: { stones: [0xc9ab7c, 0xb8955f, 0xd6bd92, 0xa98a5c, 0xcdb487, 0xbda27a], joint: 0x9b8159, course: 0.38, tile: 3 },
  smooth_stone: { stones: [0xdccfb2, 0xd8caac, 0xdfd3b8], joint: 0xc4b695, course: 0.76, tile: 3 },
  concrete: { stones: [0xb9b4a9, 0xb5b0a5], joint: 0x9d988e, course: 1.9, tile: 3 },
  white_panel: { stones: [PALETTE.whiteTrim], joint: 0xe6dfd2, course: 1.27, tile: 1 },
  garage: { wall: 0xc4beb2, frame: 0xa9a398, glass: 0x24282c, band: 0xd6d0c4, brick: false, tall: false, win: 'ribbon' }
};

/** Coursed stone without windows: random stone lengths and tones, `tile` x `tile` bays per repeat. */
function stoneTexture(kind) {
  const f = FACADES[kind];
  const px = 128 * f.tile, py = 144 * f.tile, mx = px / (BAY * f.tile), my = py / (FLOOR * f.tile);
  const t = canvasTex(px, py, (g, w, h) => {
    const r = rng(kind.length * 733 + 5);
    g.fillStyle = hex(f.joint);
    g.fillRect(0, 0, w, h);
    const rows = Math.round(h / (f.course * my)), rh = h / rows;
    for (let i = 0; i < rows; i++) {
      for (let x = 0; x < w; ) {
        let len = f.course * (1.3 + r() * 2.4) * mx;
        if (w - x - len < f.course * mx) len = w - x;
        g.fillStyle = hex(f.stones[Math.floor(r() * f.stones.length)]);
        g.fillRect(x + 1, i * rh + 1, len - 1.5, rh - 1.5);
        g.fillStyle = `rgba(0,0,0,${r() * 0.07})`;
        g.fillRect(x + 1, i * rh + rh * 0.6, len - 1.5, rh * 0.4 - 0.5);
        x += len;
      }
    }
  }, { flipY: false });
  t.repeat.set(1 / (BAY * f.tile), 1 / (FLOOR * f.tile));
  t.offset.set(0, -1 / (FLOOR * f.tile));
  return t;
}

/** One window in a facade tile. Shapes: rect, arch (round head + keystone), pointed (Gothic), pair, ribbon. */
function drawWindow(g, f, x, y, w, h, glassColor, cw) {
  const shape = f.win || 'rect';
  g.fillStyle = hex(f.frame);
  if (shape === 'ribbon') {
    // full-width glazing band with thin mullions
    g.fillRect(0 + cw.x0, y - 3, cw.w, h + 6);
    g.fillStyle = glassColor;
    g.fillRect(cw.x0, y, cw.w, h);
    g.fillStyle = hex(f.frame);
    for (let mx = cw.x0; mx < cw.x0 + cw.w; mx += cw.w / 3) g.fillRect(mx, y, 2, h);
    return;
  }
  if (shape === 'pair') {
    const gap = Math.max(3, w * 0.12);
    const hw = (w - gap) / 2;
    g.fillRect(x - 4, y - 6, w + 8, 5); // shared lintel
    for (const ox of [0, hw + gap]) {
      g.fillStyle = hex(f.frame);
      g.fillRect(x + ox - 2, y - 2, hw + 4, h + 5);
      g.fillStyle = glassColor;
      g.fillRect(x + ox, y, hw, h);
    }
    g.fillStyle = hex(f.frame);
    g.fillRect(x - 3, y + h + 2, w + 6, 4); // sill
    return;
  }
  const path = () => {
    g.beginPath();
    if (shape === 'arch') {
      const r = w / 2;
      g.moveTo(x, y + h);
      g.lineTo(x, y + r);
      g.arc(x + r, y + r, r, Math.PI, 0);
      g.lineTo(x + w, y + h);
    } else if (shape === 'pointed') {
      g.moveTo(x, y + h);
      g.lineTo(x, y + w * 0.7);
      g.quadraticCurveTo(x, y, x + w / 2, y - w * 0.15);
      g.quadraticCurveTo(x + w, y, x + w, y + w * 0.7);
      g.lineTo(x + w, y + h);
    } else {
      g.rect(x, y, w, h);
    }
    g.closePath();
  };
  // frame: draw the shape enlarged
  g.save();
  g.translate(x + w / 2, y + h / 2);
  g.scale((w + 10) / w, (h + 10) / h);
  g.translate(-(x + w / 2), -(y + h / 2));
  path();
  g.fill();
  g.restore();
  g.fillStyle = glassColor;
  path();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(x, y + h * 0.35, w, h * 0.12);
  g.fillStyle = hex(f.frame);
  g.fillRect(x + w / 2 - 2, y + (shape === 'rect' ? 0 : w * 0.45), 4, h - (shape === 'rect' ? 0 : w * 0.45));
  if (shape === 'arch') g.fillRect(x + w / 2 - 5, y - 9, 10, 9); // keystone
  g.fillRect(x - 4, y + h + 3, w + 8, 4); // sill
}
export const FACADE_KINDS = Object.keys(FACADES);

/**
 * Day facade: 1x1 bay tile (128x144).
 * Night facade: 4x4 bay tile (256x256) with ~40% of windows lit warm gold.
 */
export function facadeTexture(kind, night = false) {
  return cached(`facade:${kind}:${night ? 'night' : 'day'}`, () => {
    const f = FACADES[kind] || FACADES.filler_grey;
    if (f.stones) return stoneTexture(kind);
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
        if (f.win) {
          const ww = f.win === 'pair' ? 64 : f.tall ? 46 : 52;
          const wh = f.win === 'ribbon' ? 56 : f.tall ? 90 : 74;
          drawWindow(g, f, (w - ww) / 2, f.tall ? 30 : 38, ww, wh, hex(f.glass), { x0: 0, w });
        } else {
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
        }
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
          if (f.win) {
            drawWindow(g, f, wx, wy, ww, wh, lit ? hex(PALETTE.windowLit) : hex(f.glass), { x0: col * cw, w: cw });
            continue;
          }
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
          if (f.win) {
            const lf = { ...f, frame: 0x000000 };
            drawWindow(g, lf, wx, wy, ww, wh, hex(PALETTE.windowLit), { x0: col * cw, w: cw });
            continue;
          }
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
    if (night && !FACADES[kind]?.stones) {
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

/** Clean windowless red-brick masonry material for hero historic buildings with full 3D windows. */
export function plainRedBrickMaterial() {
  return mat('wall:plainRedBrick', () => {
    const map = cached('plainRedBrickTex', () => {
      const t = canvasTex(128, 128, (g, w, h) => {
        const r = rng(1893);
        g.fillStyle = hex(PALETTE.redBrick);
        g.fillRect(0, 0, w, h);
        const rows = 16;
        const rowH = h / rows;
        const cols = 4;
        const colW = w / cols;
        for (let row = 0; row < rows; row++) {
          const y = row * rowH;
          const off = (row % 2) * (colW * 0.5);
          for (let col = -1; col <= cols; col++) {
            const x = col * colW + off;
            const shade = r();
            g.fillStyle = shade < 0.25 ? hex(PALETTE.brickPaverAlt) : shade > 0.78 ? hex(PALETTE.brickPaverWarm) : hex(PALETTE.redBrick);
            g.globalAlpha = 0.24;
            g.fillRect(x + 1, y + 1, colW - 2, rowH - 1.5);
          }
          g.globalAlpha = 0.14;
          g.fillStyle = hex(PALETTE.mortar);
          g.fillRect(0, y, w, 1);
        }
        g.globalAlpha = 1;
      }, { repeat: true, flipY: false });
      t.repeat.set(1 / 3.4, 1 / 3.4);
      return t;
    });
    return new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0 });
  });
}

/** Pitched/flat roof & trim colours for the v0.6 building generator. */
export const ROOF_COLORS = {
  slate: PALETTE.slateRoof,
  green: PALETTE.greenMetalRoof,
  lead: PALETTE.leadRoof,
  flat: PALETTE.flatRoof,
  tar: 0x5d5a56,
  copper: 0x5f8f7f
};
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
/** Rich multi-scale organic meadow/campus turf for the 3.2 km base ground plane (512px, 20m world tile). */
export function groundGrassTexture() {
  return cached('groundGrass', () => {
    const t = canvasTex(512, 512, (g, w, h) => {
      const r = rng(19);
      g.fillStyle = '#7ea650';
      g.fillRect(0, 0, w, h);
      // Warm sunlit & cool shaded organic meadow dapples (seamless wraparound)
      for (let i = 0; i < 75; i++) {
        const x = r() * w;
        const y = r() * h;
        const rad = 28 + r() * 68;
        const lighter = r() < 0.52;
        for (const ox of [-w, 0, w]) {
          for (const oy of [-h, 0, h]) {
            if (x + ox + rad < 0 || x + ox - rad > w || y + oy + rad < 0 || y + oy - rad > h) continue;
            const grad = g.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, rad);
            grad.addColorStop(0, lighter ? 'rgba(158,196,96,0.22)' : 'rgba(86,126,52,0.20)');
            grad.addColorStop(1, 'rgba(126,166,80,0)');
            g.fillStyle = grad;
            g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
          }
        }
      }
      // Crisp directional grass-blade strokes + fine clover/wildflower micro-speckles
      for (let i = 0; i < 6500; i++) {
        const bx = r() * w;
        const by = r() * h;
        const light = r() < 0.5;
        g.fillStyle = light ? `rgba(196,224,132,${0.08 + r() * 0.09})` : `rgba(54,92,32,${0.08 + r() * 0.09})`;
        g.fillRect(bx, by, 1.6, 3.5 + r() * 3.0);
      }
      for (let i = 0; i < 260; i++) {
        g.fillStyle = r() < 0.7 ? 'rgba(232,242,190,0.18)' : 'rgba(241,196,75,0.16)';
        g.fillRect(r() * w, r() * h, 2.2, 2.2);
      }
    });
    t.repeat.set(160, 160);
    return t;
  });
}

/** Subtle paved concrete/stone slab grid for stadium concourses, downtown blocks, plazas & building aprons. */
export function pavementGridTexture(baseColor = PALETTE.pavement, tileMeters = 10) {
  return cached(`paveGrid:${baseColor}:${tileMeters}`, () => {
    const t = canvasTex(256, 256, (g, w, h) => {
      const r = rng(baseColor & 0xffff);
      g.fillStyle = hex(baseColor);
      g.fillRect(0, 0, w, h);
      // Subtle concrete aggregate noise
      for (let i = 0; i < 1600; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '255,252,244' : '40,38,34'},${0.03 + r() * 0.04})`;
        g.fillRect(r() * w, r() * h, 2, 2);
      }
      // Subtle expansion-joint slab lines
      g.strokeStyle = 'rgba(45,42,38,0.11)';
      g.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        const p = (k * w) / 4;
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(w, p); g.stroke();
      }
    });
    t.repeat.set(1 / tileMeters, 1 / tileMeters);
    return t;
  });
}

/** Terracotta running track surface with subtle white lane markings (e.g. Stankowski Field). */
export function runningTrackTexture() {
  return cached('runningTrack', () => {
    const t = canvasTex(128, 128, (g, w, h) => {
      const r = rng(43);
      g.fillStyle = hex(PALETTE.brickPaver);
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '220,140,110' : '60,20,10'},0.07)`;
        g.fillRect(r() * w, r() * h, 2, 2);
      }
      g.fillStyle = 'rgba(240,236,224,0.45)';
      for (let y = 16; y < h; y += 32) g.fillRect(0, y, w, 2);
    });
    t.repeat.set(1 / 8, 1 / 8);
    return t;
  });
}

export function lawnTexture(striped) {
  return cached('lawn:' + striped, () => {
    const t = canvasTex(512, 512, (g, w, h) => {
      const r = rng(striped ? 17 : 7);
      if (striped) {
        // Feathered collegiate mowing bands + subtle cross-cut plaid turf sheen (Francis Quad & Peace Park)
        const bandW = w / 4;
        for (let x = 0; x < w; x += 2) {
          const phase = Math.sin((x / bandW) * Math.PI);
          const mix = 0.5 + 0.5 * Math.tanh(phase * 2.6);
          const R = Math.round(114 + (145 - 114) * mix);
          const G = Math.round(159 + (192 - 159) * mix);
          const B = Math.round(72 + (94 - 72) * mix);
          g.fillStyle = `rgb(${R},${G},${B})`;
          g.fillRect(x, 0, 2, h);
        }
        // Subtle horizontal cross-cut mowing sheen
        for (let i = 0; i < 4; i++) {
          g.fillStyle = i % 2 ? 'rgba(255,250,210,0.045)' : 'rgba(25,55,15,0.045)';
          g.fillRect(0, (i * h) / 4, w, h / 4);
        }
      } else {
        g.fillStyle = hex(PALETTE.campusGreen);
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 36; i++) {
          const x = r() * w, y = r() * h, rad = 36 + r() * 64;
          const grad = g.createRadialGradient(x, y, 2, x, y, rad);
          grad.addColorStop(0, r() < 0.5 ? 'rgba(164,204,104,0.18)' : 'rgba(92,138,58,0.16)');
          grad.addColorStop(1, 'rgba(134,169,90,0)');
          g.fillStyle = grad;
          g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
      }
      // Fine directional turf blades
      for (let i = 0; i < 5200; i++) {
        const bx = r() * w, by = r() * h;
        g.fillStyle = r() < 0.52 ? `rgba(225,245,175,${0.06 + r() * 0.07})` : `rgba(30,68,18,${0.06 + r() * 0.07})`;
        g.fillRect(bx, by, 1.5, 3.2 + r() * 2.5);
      }
    });
    t.repeat.set(1 / 20, 1 / 20);
    return t;
  });
}

/** Crisp snow-covered ground texture for the 3.2 km base plane in winter snow presets. */
export function winterGroundTexture() {
  return cached('winterGround', () => {
    const t = canvasTex(512, 512, (g, w, h) => {
      const r = rng(2026);
      g.fillStyle = hex(PALETTE.snowBase);
      g.fillRect(0, 0, w, h);
      // Soft wind-blown snowdrift undulation & cool ice-blue shadows (seamless wraparound)
      for (let i = 0; i < 65; i++) {
        const x = r() * w;
        const y = r() * h;
        const rad = 32 + r() * 72;
        const lighter = r() < 0.45;
        for (const ox of [-w, 0, w]) {
          for (const oy of [-h, 0, h]) {
            if (x + ox + rad < 0 || x + ox - rad > w || y + oy + rad < 0 || y + oy - rad > h) continue;
            const grad = g.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, rad);
            grad.addColorStop(0, lighter ? 'rgba(246,250,255,0.34)' : 'rgba(176,198,220,0.22)');
            grad.addColorStop(1, 'rgba(230,238,245,0)');
            g.fillStyle = grad;
            g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
          }
        }
      }
      // Subtle diagonal wind-swept snow grain & frost sparkles
      for (let i = 0; i < 3600; i++) {
        const bx = r() * w;
        const by = r() * h;
        g.fillStyle = r() < 0.55 ? `rgba(255,255,255,${0.14 + r() * 0.14})` : `rgba(164,188,212,${0.08 + r() * 0.08})`;
        g.fillRect(bx, by, 3.0 + r() * 3.5, 1.5);
      }
    });
    t.repeat.set(160, 160);
    return t;
  });
}

/** Snow-blanketed campus lawn texture (with gentle wind-swept winter bands on Francis Quad). */
export function winterLawnTexture(striped) {
  return cached('winterLawn:' + striped, () => {
    const t = canvasTex(512, 512, (g, w, h) => {
      const r = rng(striped ? 109 : 73);
      if (striped) {
        const bandW = w / 4;
        for (let x = 0; x < w; x += 2) {
          const phase = Math.sin((x / bandW) * Math.PI);
          const mix = 0.5 + 0.5 * Math.tanh(phase * 2.2);
          const R = Math.round(216 + (238 - 216) * mix);
          const G = Math.round(228 + (244 - 228) * mix);
          const B = Math.round(238 + (250 - 238) * mix);
          g.fillStyle = `rgb(${R},${G},${B})`;
          g.fillRect(x, 0, 2, h);
        }
      } else {
        g.fillStyle = '#e3ecf4';
        g.fillRect(0, 0, w, h);
      }
      for (let i = 0; i < 34; i++) {
        const x = r() * w, y = r() * h, rad = 34 + r() * 64;
        const grad = g.createRadialGradient(x, y, 2, x, y, rad);
        grad.addColorStop(0, r() < 0.5 ? 'rgba(248,252,255,0.28)' : 'rgba(176,198,220,0.20)');
        grad.addColorStop(1, 'rgba(227,236,244,0)');
        g.fillStyle = grad;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      for (let i = 0; i < 2800; i++) {
        g.fillStyle = r() < 0.6 ? 'rgba(255,255,255,0.20)' : 'rgba(166,190,214,0.12)';
        g.fillRect(r() * w, r() * h, 2.5, 2.0);
      }
    });
    t.repeat.set(1 / 20, 1 / 20);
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

/** Mowed turf strip for grass/field sections (Faurot Field adds its own yard lines & 50-yard logo). */
export function turfTexture() {
  return cached('turf', () => {
    const t = canvasTex(512, 512, (g, w, h) => {
      const r = rng(23);
      g.fillStyle = hex(PALETTE.turfLight);
      g.fillRect(0, 0, w, h / 2);
      g.fillStyle = hex(PALETTE.turfDark);
      g.fillRect(0, h / 2, w, h / 2);
      // Soft mow transition seam
      g.fillStyle = 'rgba(84,145,56,0.45)';
      g.fillRect(0, h / 2 - 6, w, 12);
      for (let i = 0; i < 3600; i++) {
        g.fillStyle = r() < 0.5 ? 'rgba(235,255,205,0.07)' : 'rgba(18,52,12,0.07)';
        g.fillRect(r() * w, r() * h, 1.8, 3.2);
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

/** Faurot Field 50-yard-line center emblem: Black & Gold Oval Roaring Tiger Head profile emblem. */
export function midfieldLogoTexture() {
  return cached('midfieldLogoOvalTiger', () =>
    canvasTex(1024, 640, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const rx = 486, ry = 294;

      // 1. Outer black outline -> Mizzou Gold oval ring -> inner black keyline -> solid black oval core
      const oval = (drx, dry) => {
        g.beginPath();
        g.ellipse(cx, cy, rx + drx, ry + dry, 0, 0, Math.PI * 2);
      };
      oval(10, 10);
      g.fillStyle = '#0d0e10';
      g.fill();

      oval(0, 0);
      g.fillStyle = hex(PALETTE.gold);
      g.fill();

      oval(-26, -24);
      g.fillStyle = '#0d0e10';
      g.fill();

      // Clip everything inside the black oval core so neck spikes & fur sweep cleanly to the gold border
      g.save();
      oval(-24, -22);
      g.clip();

      const poly = (pts, color) => {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.closePath();
        g.fill();
      };

      const GOLD = '#f1a91e';
      const GOLD_HI = '#ffc436';
      const WHITE = '#f6f4ee';
      const BLACK = '#0d0e10';

      // 2. Swept left-side golden mane/neck rays radiating toward the roaring head (signature oval silhouette)
      poly([
        [248, 88], [326, 174], [386, 146], [430, 118], [520, 108], [625, 140], [724, 198],
        [758, 224], [748, 258], [696, 286], [560, 340], [452, 474], [350, 540], [218, 496],
        [104, 346], [236, 408], [136, 232], [292, 326], [248, 88]
      ], GOLD);

      // Brighter gold highlight crown along brow, ear & upper nose bridge
      poly([
        [334, 134], [472, 142], [588, 152], [712, 198], [750, 226], [716, 242],
        [584, 212], [442, 198], [344, 168]
      ], GOLD_HI);

      // Back top ear protrusion (black-outlined gold ear peak)
      poly([[406, 92], [468, 120], [428, 146], [392, 116]], BLACK);
      poly([[414, 102], [454, 122], [428, 138]], GOLD_HI);

      // Main swept left ear fold (gold outer rim, dark inner ear hollow)
      poly([[310, 124], [448, 142], [456, 206], [362, 194]], GOLD_HI);
      poly([[342, 144], [430, 162], [424, 190], [366, 178]], BLACK);

      // Bold black tiger stripes cutting across neck, cheek & brow
      // Lower-left neck wedges between gold rays
      poly([[94, 216], [286, 304], [268, 344], [86, 266]], BLACK);
      poly([[84, 336], [262, 406], [244, 446], [78, 390]], BLACK);
      poly([[228, 82], [356, 248], [312, 274], [198, 112]], BLACK);
      // Forehead & temple tiger stripes
      poly([[468, 126], [566, 144], [520, 166], [452, 146]], BLACK);
      poly([[538, 156], [644, 176], [598, 198], [516, 178]], BLACK);
      // Deep black cheek & jaw shadow sculpting the roaring face
      poly([
        [374, 212], [534, 202], [650, 232], [612, 286], [662, 316],
        [634, 386], [552, 456], [452, 448], [386, 368], [354, 278]
      ], BLACK);
      // Golden cheek stripe islands inside the face
      poly([[404, 224], [492, 240], [472, 272], [392, 250]], GOLD);
      poly([[388, 282], [468, 302], [448, 332], [378, 308]], GOLD);

      // 3. White lower-left neck ruff spikes + sculpted white muzzle, fangs & lower roaring jaw
      poly([
        [204, 434], [332, 428], [314, 388], [378, 412], [362, 364], [426, 408],
        [456, 466], [542, 474], [552, 538], [434, 578], [306, 560], [186, 504],
        [268, 496], [174, 458], [262, 464]
      ], WHITE);

      // Upper white muzzle & snarling lip bridge + whisker grooves
      poly([
        [608, 242], [724, 242], [776, 266], [780, 312], [748, 356],
        [692, 362], [634, 334], [558, 338], [584, 294], [534, 282]
      ], WHITE);
      // Dark nose tip (pinkish-amber highlight + black nostrils)
      poly([[734, 244], [780, 258], [768, 292], [726, 272]], BLACK);
      poly([[742, 250], [772, 258], [762, 274], [738, 264]], GOLD);
      // Black whisker-line slashes on white upper muzzle
      poly([[602, 272], [712, 280], [708, 294], [596, 286]], BLACK);
      poly([[590, 298], [704, 306], [700, 320], [584, 312]], BLACK);
      poly([[616, 322], [696, 328], [690, 340], [612, 334]], BLACK);

      // Roaring open mouth cavity + curved white upper & lower fangs + chin
      poly([[618, 340], [742, 350], [734, 468], [600, 476], [568, 412]], BLACK);
      // Upper main canine fang & secondary tooth
      poly([[712, 346], [744, 350], [726, 414], [704, 392]], WHITE);
      poly([[674, 342], [698, 346], [688, 382]], WHITE);
      // Lower white roaring jaw, upward curved lower fang & chin ruff
      poly([
        [528, 468], [618, 458], [666, 424], [684, 398], [698, 438],
        [726, 418], [730, 474], [694, 526], [604, 558], [504, 548]
      ], WHITE);
      // Black chin tuft cleft lines
      poly([[582, 514], [656, 496], [648, 512], [576, 528]], BLACK);
      poly([[556, 538], [634, 524], [626, 538], [552, 550]], BLACK);

      // 4. Fierce slanted white tiger eye with black pupil under heavy brow ridge
      poly([[516, 206], [590, 218], [566, 246], [506, 228]], WHITE);
      poly([[542, 212], [568, 218], [560, 238], [538, 232]], BLACK);
      poly([[548, 218], [556, 220], [554, 226], [546, 224]], WHITE);

      g.restore();
    }, { repeat: false })
  );
}

/** Stankowski Field center emblem: Mizzou Gold circle medallion with bold black "MU" monogram. */
export function stankowskiLogoTexture() {
  return cached('stankowskiLogoMU', () =>
    canvasTex(512, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      g.beginPath();
      g.arc(cx, cy, 236, 0, Math.PI * 2);
      g.fillStyle = hex(PALETTE.gold);
      g.fill();
      g.lineWidth = 10;
      g.strokeStyle = hex(PALETTE.black);
      g.stroke();

      // Stacked / interlocked collegiate "M" and "U" emblem inside the gold circle
      g.fillStyle = hex(PALETTE.black);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '900 220px "Saira Condensed", "Arial Narrow", sans-serif';
      g.fillText('M', cx, cy - 42);
      g.font = '900 186px "Saira Condensed", "Arial Narrow", sans-serif';
      g.strokeStyle = hex(PALETTE.gold);
      g.lineWidth = 14;
      g.strokeText('U', cx, cy + 72);
      g.fillText('U', cx, cy + 72);
    }, { repeat: false })
  );
}

/** Stadium South-West Champions Complex jumbo orange-gold LED banner ("MIZZOU / HOME"). */
export function championsJumboTexture() {
  return cached('championsJumbo', () =>
    canvasTex(1024, 320, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#c85a08');
      grad.addColorStop(0.5, '#f08c14');
      grad.addColorStop(1, '#b84c06');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);

      // Subtle diagonal tiger stripes in the glowing LED background
      g.fillStyle = 'rgba(20,12,4,0.22)';
      for (let x = -180; x < w + 180; x += 92) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 36, 0);
        g.lineTo(x - 64, h);
        g.lineTo(x - 100, h);
        g.closePath();
        g.fill();
      }

      g.strokeStyle = hex(PALETTE.black);
      g.lineWidth = 18;
      g.strokeRect(9, 9, w - 18, h - 18);
      g.strokeStyle = hex(PALETTE.goldBright);
      g.lineWidth = 6;
      g.strokeRect(22, 22, w - 44, h - 44);

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'italic 900 206px "Saira Condensed", "Arial Narrow", sans-serif';
      g.lineWidth = 16;
      g.strokeStyle = hex(PALETTE.goldBright);
      g.strokeText('HOME', w / 2, h / 2 + 12);
      g.fillStyle = '#141210';
      g.fillText('HOME', w / 2, h / 2 + 12);

      // Paw / M emblem inlaid inside the O of HOME
      g.beginPath();
      g.arc(w / 2 - 48, h / 2 + 10, 32, 0, Math.PI * 2);
      g.fillStyle = hex(PALETTE.goldBright);
      g.fill();
      g.fillStyle = '#141210';
      g.font = '900 44px "Saira Condensed", "Arial Narrow", sans-serif';
      g.fillText('M', w / 2 - 48, h / 2 + 12);
    }, { repeat: false })
  );
}

/** Painted collegiate endzone wordmark ("MIZZOU" / "TIGERS") for Faurot Field endzones. */
export function endzoneWordTexture(word = 'MIZZOU') {
  return cached(`endzoneWord:${word}`, () =>
    canvasTex(1024, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.font = 'italic 800 184px "Saira Condensed", "Arial Narrow", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if ('letterSpacing' in g) g.letterSpacing = '18px';
      g.lineJoin = 'round';
      g.lineWidth = 14;
      g.strokeStyle = hex(PALETTE.whiteTrim);
      g.strokeText(word, w / 2, h / 2 + 6);
      g.fillStyle = hex(PALETTE.gold);
      g.fillText(word, w / 2, h / 2 + 6);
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
    hemiIntensity: 1.25,
    exposure: 1.06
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
  },
  winter: {
    skyTop: PALETTE.winterSkyTop,
    skyHorizon: PALETTE.winterSkyHorizon,
    fogColor: PALETTE.winterFog,
    fogNear: 185,
    fogFar: 780,
    sunColor: PALETTE.winterSun,
    sunIntensity: 2.15,
    sunDir: [-0.52, 0.62, 0.48],
    hemiSky: PALETTE.winterHemiSky,
    hemiGround: PALETTE.winterHemiGround,
    hemiIntensity: 1.48,
    exposure: 1.02
  }
};

export function contactShadowTexture() {
  return cached('contactShadow', () =>
    canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const grad = g.createRadialGradient(w * 0.5, h * 0.5, w * 0.1, w * 0.5, h * 0.5, w * 0.49);
      grad.addColorStop(0.0, 'rgba(10, 12, 16, 0.58)');
      grad.addColorStop(0.55, 'rgba(10, 12, 16, 0.36)');
      grad.addColorStop(0.82, 'rgba(10, 12, 16, 0.12)');
      grad.addColorStop(1.0, 'rgba(10, 12, 16, 0.0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }, { repeat: false })
  );
}

/** Shared MIZZOU rear bumper nameplate reused across all 6 karts (avoids 6x texture allocation). */
export function kartRearTexture() {
  return cached('kartRearPlate', () =>
    canvasTex(256, 48, (g, w, h) => {
      g.fillStyle = '#121212';
      g.fillRect(0, 0, w, h);
      g.font = "italic 800 40px 'Saira Condensed', 'Arial Narrow', sans-serif";
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#f1b82d';
      g.fillText('MIZZOU', w / 2, h * 0.54);
    }, { repeat: false })
  );
}

/** Tileable soft stylized fountain pool water ripples for Tiger Plaza & Lowry Mall landmarks. */
export function waterRippleTexture() {
  return cached('waterRipple', () =>
    canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#1d9ae0';
      g.fillRect(0, 0, w, h);
      // Soft diagonal wave bands & foam highlights (seamless wrap)
      for (let i = 0; i < 18; i++) {
        const y = (i / 18) * h;
        g.strokeStyle = i % 2 === 0 ? 'rgba(215, 244, 255, 0.34)' : 'rgba(12, 92, 148, 0.24)';
        g.lineWidth = 4 + (i % 3) * 2;
        g.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const wy = y + Math.sin((x / w) * Math.PI * 2 + i * 0.9) * 6;
          if (x === 0) g.moveTo(x, wy);
          else g.lineTo(x, wy);
        }
        g.stroke();
      }
      // Subtle sparkle flecks
      g.fillStyle = 'rgba(240, 252, 255, 0.45)';
      for (let i = 0; i < 24; i++) {
        const x = ((i * 73) % 240) + 8;
        const y = ((i * 119) % 240) + 8;
        g.fillRect(x, y, 8, 2);
      }
    }, { repeat: true })
  );
}

/** Tileable vertical foaming cascade curtain for Tiger Plaza waterfall & Lowry Mall water wall. */
export function waterfallTexture() {
  return cached('waterfallCurtain', () =>
    canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = 'rgba(138, 218, 248, 0.62)';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 14; i++) {
        const x = (i / 14) * w;
        const bw = 3 + (i % 3) * 2;
        g.fillStyle = i % 2 === 0 ? 'rgba(242, 252, 255, 0.65)' : 'rgba(186, 236, 255, 0.35)';
        const y0 = (i * 47) % h;
        g.fillRect(x, y0, bw, 68);
        if (y0 + 68 > h) g.fillRect(x, 0, bw, y0 + 68 - h);
      }
      // Crest & splash mist streaks
      g.fillStyle = 'rgba(255, 255, 255, 0.42)';
      for (let i = 0; i < 16; i++) {
        g.fillRect((i * 29) % w, (i * 61) % h, 5, 16);
      }
    }, { repeat: true })
  );
}

/** Shared GPU uniforms for distance-culled wind sway (foliage, flags, banners — 0 extra draw calls). */
export const ambientWindUniforms = {
  uWindTime: { value: 0 },
  uWindAmp: { value: 1.0 },
  uWindCam: { value: new THREE.Vector3() }
};

export function updateAmbientWind(time, camPos, amp = 1.0) {
  ambientWindUniforms.uWindTime.value = time;
  ambientWindUniforms.uWindAmp.value = amp;
  if (camPos) ambientWindUniforms.uWindCam.value.copy(camPos);
}

/**
 * Injects lightweight GPU vertex wind sway into any MeshStandardMaterial / MeshBasicMaterial.
 * Distant instances beyond `maxDist` remain 100% static; setting `uWindAmp = 0` freezes all sway.
 */
export function applyWindSway(material, {
  sway = 0.22,
  freq = 1.9,
  maxDist = 92.0,
  minDist = 42.0,
  mode = 'crown' // 'crown' (trees) | 'banner' (vertical hanging) | 'flag' (horizontal flutter)
} = {}) {
  const key = `wind:${mode}:${sway}:${freq}:${maxDist}`;
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = ambientWindUniforms.uWindTime;
    shader.uniforms.uWindAmp = ambientWindUniforms.uWindAmp;
    shader.uniforms.uWindCam = ambientWindUniforms.uWindCam;
    shader.vertexShader =
      'uniform float uWindTime;\nuniform float uWindAmp;\nuniform vec3 uWindCam;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (uWindAmp > 0.001) {
          #ifdef USE_INSTANCING
            vec4 wOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #else
            vec4 wOrigin = modelMatrix * vec4(transformed, 1.0);
          #endif
          float wDist = distance(wOrigin.xz, uWindCam.xz);
          float wLod = 1.0 - smoothstep(${minDist.toFixed(1)}, ${maxDist.toFixed(1)}, wDist);
          float wPhase = wOrigin.x * 0.17 + wOrigin.z * 0.23;
          float wGust = sin(uWindTime * ${freq.toFixed(2)} + wPhase) + 0.45 * sin(uWindTime * ${(freq * 1.73).toFixed(2)} + wPhase * 1.6);
          ${
            mode === 'crown'
              ? `float wMask = clamp((transformed.y + 1.8) * 0.28, 0.0, 1.0);
                 transformed.x += wGust * ${sway.toFixed(3)} * wMask * wLod * uWindAmp;
                 transformed.z += cos(uWindTime * ${(freq * 0.85).toFixed(2)} + wPhase) * ${(sway * 0.55).toFixed(3)} * wMask * wLod * uWindAmp;`
              : mode === 'banner'
              ? `float wMask = clamp((0.85 - transformed.y) * 0.6, 0.0, 1.0);
                 transformed.z += wGust * ${sway.toFixed(3)} * wMask * wLod * uWindAmp;`
              : `float wMask = clamp(uv.x, 0.0, 1.0);
                 float wRipple = sin(uWindTime * ${(freq * 2.1).toFixed(2)} + wPhase + uv.x * 4.5) * ${sway.toFixed(3)} * wMask * wLod * uWindAmp;
                 transformed.x += wRipple * 0.7;
                 transformed.z += wRipple;`
          }
        }`
      );
  };
  return material;
}

export function setupAtmosphere(scene, renderer, preset = 'afternoon', { shadows = true, shadowSize = 2048 } = {}) {
  const cfg = ATMOSPHERE_PRESETS[preset] || ATMOSPHERE_PRESETS.afternoon;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.exposure;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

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
  sky.name = 'Sky';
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
  const ext = 105;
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
  let lastShadowX = Infinity;
  let lastShadowZ = Infinity;
  let shadowTick = 0;

  // nothing can be seen past the fog, so nothing past it is drawn
  const viewDistance = cfg.fogFar + 40;
  sky.scale.setScalar((viewDistance * 0.9) / 1500);

  return {
    preset,
    viewDistance,
    isNight: preset === 'night',
    isDusk: preset === 'dusk',
    sky,
    sun,
    hemi,
    follow(target, { throttle = 1 } = {}) {
      sun.position.set(target.x + sunDir.x * 200, sunDir.y * 200, target.z + sunDir.z * 200);
      sun.target.position.set(target.x, 0, target.z);
      if (shadows) {
        shadowTick++;
        const moved = Math.hypot(target.x - lastShadowX, target.z - lastShadowZ);
        if (throttle <= 1 || shadowTick % throttle === 0 || moved > 2.0) {
          lastShadowX = target.x;
          lastShadowZ = target.z;
          renderer.shadowMap.needsUpdate = true;
        }
      }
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
