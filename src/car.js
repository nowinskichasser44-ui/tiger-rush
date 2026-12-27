import * as THREE from 'three';
import { mergeStaticMeshes } from './merge.js';
import { PALETTE, contactShadowTexture, kartRearTexture } from './style.js';

export const BASE_MAX_SPEED = 30.5;        // ~110 km/h top speed on track (STYLE.md §8 — DO NOT CHANGE)
export const BOOST_EXTRA_SPEED = 8.5;      // ~140 km/h with nitro
const REVERSE_MAX_SPEED = 11.0;
const ACCEL = 22.0;
const BOOST_ACCEL = 38.0;
const BRAKE_DECEL = 34.0;
const COAST_DECEL = 9.5;
export const STEER_RATE = 2.15;            // rad/s base turn rate
export const CAR_RADIUS = 1.45;

// Drift thresholds (seconds) — shared identically between player and all AI rivals
export const DRIFT_T1 = 0.55;
export const DRIFT_T2 = 1.25;
export const DRIFT_T3 = 2.10;

/** Six distinct Mizzou-themed tiger liveries (1 player + 5 AI rivals). */
export const LIVERIES = {
  player: { stripeBg: '#f1b82d', stripeFg: '#121212', body: 0x17181b, accent: 0xf1b82d, helmetEars: 0xf1b82d, fur: '#f1b82d', jacket: '#17181b', num: '01' },
  white: { stripeBg: '#f3efe6', stripeFg: '#f1b82d', body: 0x2a2b2f, accent: 0xf1b82d, helmetEars: 0xf3efe6, fur: '#f3efe6', jacket: '#23252a', num: '02' },
  shadow: { stripeBg: '#4a4d54', stripeFg: '#121212', body: 0x111214, accent: 0xc9ccd2, helmetEars: 0xf1b82d, fur: '#d8a62a', jacket: '#141518', num: '03' },
  amber: { stripeBg: '#e07a24', stripeFg: '#121212', body: 0x1e1713, accent: 0xf59e0b, helmetEars: 0xe07a24, fur: '#e07a24', jacket: '#241a14', num: '04' },
  steel: { stripeBg: '#37586c', stripeFg: '#f1b82d', body: 0x162129, accent: 0x6ec1e4, helmetEars: 0x6ec1e4, fur: '#8ecae6', jacket: '#192630', num: '05' },
  brick: { stripeBg: '#a63d33', stripeFg: '#f1b82d', body: 0x221516, accent: 0xf4efe6, helmetEars: 0xd96b52, fur: '#d9785f', jacket: '#2a1819', num: '06' }
};

function kartTexture(kind, lv = LIVERIES.player) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = kind === 'rear' ? 48 : 256;
  const g = c.getContext('2d');
  if (kind === 'stripes') {
    g.fillStyle = lv.stripeBg;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = lv.stripeFg;
    for (let i = 0; i < 7; i++) {
      const y = 12 + i * 36;
      g.beginPath();
      g.moveTo(0, y);
      g.quadraticCurveTo(70, y + 8, 120, y + 16);
      g.lineTo(0, y + 22);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(256, y + 18);
      g.quadraticCurveTo(190, y + 24, 140, y + 30);
      g.lineTo(256, y + 40);
      g.closePath();
      g.fill();
    }
  } else if (kind === 'jacketBack') {
    g.fillStyle = lv.jacket || '#17181b';
    g.fillRect(0, 0, 256, 256);
    // Bold Mizzou gold shoulder yoke + V-chevron stripe across the back
    g.fillStyle = '#f1b82d';
    g.fillRect(0, 0, 256, 56);
    g.fillStyle = '#121212';
    for (let x = 16; x < 240; x += 38) {
      g.beginPath();
      g.moveTo(x, 0); g.lineTo(x + 18, 0); g.lineTo(x + 8, 56); g.lineTo(x - 6, 56);
      g.closePath();
      g.fill();
    }
    // White trim piping
    g.fillStyle = '#f4efe6';
    g.fillRect(0, 56, 256, 7);
    g.fillRect(0, 224, 256, 6);
    // Crisp racing number & MIZ back badge
    g.strokeStyle = '#f1b82d';
    g.lineWidth = 8;
    g.strokeRect(44, 78, 168, 132);
    g.font = "italic 800 104px 'Saira Condensed', 'Arial Narrow', sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f1b82d';
    g.fillText(lv.num || '01', 128, 138);
    g.font = "italic 800 30px 'Saira Condensed', 'Arial Narrow', sans-serif";
    g.fillStyle = '#f4efe6';
    g.fillText('TIGER', 128, 194);
  } else if (kind === 'tigerHead') {
    g.fillStyle = lv.fur || '#f1b82d';
    g.fillRect(0, 0, 256, 256);
    // Symmetric tiger forehead/crown stripes + clean black racing stripe down helmet back
    g.fillStyle = '#121212';
    // Horizontal forehead tiger bars
    for (const [y, w] of [[52, 86], [78, 114], [104, 92]]) {
      g.beginPath();
      g.moveTo(128 - w / 2, y);
      g.quadraticCurveTo(128, y + 12, 128 + w / 2, y);
      g.lineTo(128 + w / 2 - 8, y + 13);
      g.quadraticCurveTo(128, y + 22, 128 - w / 2 + 8, y + 13);
      g.closePath();
      g.fill();
    }
    // Side temple tiger stripes
    for (const sx of [20, 236]) {
      const dir = sx < 128 ? 1 : -1;
      for (const y of [96, 128, 160]) {
        g.beginPath();
        g.moveTo(sx, y);
        g.lineTo(sx + dir * 48, y + 8);
        g.lineTo(sx, y + 18);
        g.closePath();
        g.fill();
      }
    }
    // Cheek white chin fade at bottom
    g.fillStyle = '#f4efe6';
    g.fillRect(0, 196, 256, 60);
  } else {
    g.fillStyle = '#121212';
    g.fillRect(0, 0, 256, 48);
    g.font = "italic 800 40px 'Saira Condensed', 'Arial Narrow', sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f1b82d';
    g.fillText('MIZZOU', 128, 26);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Low-poly kart in Mizzou black & gold with a tiger-stripe livery (faces +Z).
 * The driver is a detailed original Tiger Racer character with articulated arms gripping
 * the wheel, racing jacket with back number, fluttering scarf, striped tail, goggles,
 * sculpted muzzle/cheek ruffs, and layered tiger ears with rear white ear-spots.
 */
function createCarMesh(isNight = false, lv = LIVERIES.player, withLight = true) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const M = (color, o = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, flatShading: true, ...o });
  const gold = M(lv.accent, { roughness: 0.4 });
  const black = M(lv.body);
  const cream = M(PALETTE.whiteTrim, { roughness: 0.72 });
  const furMat = M(lv.helmetEars, { roughness: 0.52 });
  const jacketMat = M(PALETTE.kartDriver, { roughness: 0.65 });
  const grey = M(PALETTE.kartMetal, { metalness: 0.5, roughness: 0.4 });
  const tire = M(PALETTE.kartTire, { roughness: 0.9 });
  const visorMat = M(PALETTE.kartVisor, { roughness: 0.12, metalness: 0.45 });
  const stripeTex = kartTexture('stripes', lv);
  const tiger = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.45, metalness: 0.1, flatShading: true });
  const add = (geo, mat, x, y, z, parent = bodyGroup) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // --- Kart Chassis & Aero ---
  add(new THREE.BoxGeometry(1.5, 0.22, 3.2), black, 0, 0.32, 0);
  const nose = new THREE.Shape();
  nose.moveTo(-0.75, 0); nose.lineTo(0.75, 0); nose.lineTo(0.45, 1.3); nose.lineTo(-0.45, 1.3); nose.closePath();
  const noseGeo = new THREE.ExtrudeGeometry(nose, { depth: 0.32, bevelEnabled: false });
  noseGeo.rotateX(Math.PI / 2);
  add(noseGeo, tiger, 0, 0.62, 0.55);
  add(new THREE.BoxGeometry(1.9, 0.28, 0.35), black, 0, 0.42, 2.0);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.34, 0.36, 1.5), tiger, s * 0.95, 0.5, -0.1);
    add(new THREE.BoxGeometry(0.38, 0.08, 1.54), black, s * 0.95, 0.32, -0.1);
  }
  add(new THREE.BoxGeometry(1.7, 0.3, 0.4), black, 0, 0.5, -1.75);
  // Rear wing with MIZZOU wordmark + twin chrome exhaust pipes
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.08, 0.52, 0.26), black, s * 0.7, 0.85, -1.85);
    const pipe = add(new THREE.CylinderGeometry(0.08, 0.095, 0.58, 8), grey, s * 0.21, 0.72, -1.62);
    pipe.rotation.x = Math.PI / 2;
  }
  add(new THREE.BoxGeometry(1.72, 0.08, 0.42), gold, 0, 1.12, -1.88);
  const rear = add(new THREE.PlaneGeometry(1.5, 0.28), new THREE.MeshBasicMaterial({ map: kartRearTexture() }), 0, 0.5, -1.96);
  rear.rotation.y = Math.PI;
  rear.castShadow = false;

  // Contoured racing bucket seat with gold side bolsters (low backrest keeps racing jacket #01 clearly visible)
  add(new THREE.BoxGeometry(0.76, 0.14, 0.72), black, 0, 0.5, -0.25);
  add(new THREE.BoxGeometry(0.76, 0.36, 0.16), black, 0, 0.68, -0.58);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.11, 0.38, 0.46), gold, s * 0.41, 0.68, -0.36);
  }
  add(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8), grey, 0, 0.75, -1.25).rotation.z = Math.PI / 2;

  // Steering column + dynamic 3-spoke steering wheel
  const col = add(new THREE.CylinderGeometry(0.045, 0.045, 0.72, 6), grey, 0, 0.85, 0.55);
  col.rotation.x = -0.88;
  // Compact dashboard cowl & tachometer
  add(new THREE.BoxGeometry(0.54, 0.16, 0.22), black, 0, 0.86, 0.62);
  add(new THREE.BoxGeometry(0.24, 0.08, 0.04), gold, 0, 0.92, 0.50);

  const steerWheel = new THREE.Group();
  steerWheel.position.set(0, 1.07, 0.34);
  steerWheel.rotation.x = -0.55;
  steerWheel.userData.noMerge = true;
  bodyGroup.add(steerWheel);
  add(new THREE.TorusGeometry(0.21, 0.036, 7, 16), black, 0, 0, 0, steerWheel);
  add(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 8).rotateX(Math.PI / 2), gold, 0, 0, 0, steerWheel);
  add(new THREE.BoxGeometry(0.38, 0.04, 0.03), grey, 0, 0, 0, steerWheel);
  add(new THREE.BoxGeometry(0.045, 0.20, 0.03), grey, 0, -0.09, 0, steerWheel);
  // Gloved racing paws gripping left & right of the steering wheel (turn with the wheel!)
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.088, 8, 6), black, s * 0.20, 0.02, -0.02, steerWheel);
    add(new THREE.BoxGeometry(0.075, 0.055, 0.095), gold, s * 0.22, 0.03, -0.03, steerWheel);
  }

  // --- Detailed Stylized Tiger Racer Character (articulated driverRig for dynamic body & arm motion) ---
  // Pivoted cleanly at the driver's hips so leaning into corners, braking & nitro tuck never detach from the seat.
  const driverRig = new THREE.Group();
  driverRig.position.set(0, 0.62, -0.26);
  driverRig.userData.noMerge = true;
  bodyGroup.add(driverRig);

  // Athletic torso in Mizzou racing jacket (local coords relative to hips at 0, 0.62, -0.26)
  add(new THREE.CylinderGeometry(0.30, 0.24, 0.56, 8), jacketMat, 0, 0.36, 0, driverRig);
  // Chest armor / gold racing harness V-straps
  add(new THREE.BoxGeometry(0.46, 0.36, 0.12), black, 0, 0.42, 0.22, driverRig);
  for (const s of [-1, 1]) {
    const strap = add(new THREE.BoxGeometry(0.08, 0.44, 0.06), gold, s * 0.13, 0.42, 0.27, driverRig);
    strap.rotation.z = s * 0.14;
    // Broad sculpted shoulder pads in gold tiger stripe trim
    add(new THREE.SphereGeometry(0.165, 8, 6), gold, s * 0.32, 0.57, 0.02, driverRig);
    add(new THREE.BoxGeometry(0.14, 0.07, 0.22), black, s * 0.34, 0.67, 0.02, driverRig);
  }
  // Crisp back jacket panel (visible all race from the third-person chase camera!)
  const jacketBackTex = kartTexture('jacketBack', lv);
  const backPanel = add(
    new THREE.PlaneGeometry(0.46, 0.40),
    new THREE.MeshStandardMaterial({ map: jacketBackTex, roughness: 0.65 }),
    0, 0.45, -0.27, driverRig
  );
  backPanel.rotation.y = Math.PI;
  backPanel.castShadow = false;
  // Padded racing collar / HANS neck brace
  const collar = add(new THREE.TorusGeometry(0.175, 0.055, 6, 12), gold, 0, 0.67, 0.02, driverRig);
  collar.rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 8), furMat, 0, 0.74, 0.02, driverRig);

  // Articulated left & right arm rigs pivoted at each shoulder, tracking steering wheel turns smoothly
  const armRigs = {};
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.32, 0.55, 0.02);
    arm.userData.noMerge = true;
    driverRig.add(arm);
    const upperArm = add(new THREE.CylinderGeometry(0.09, 0.082, 0.36, 7), jacketMat, s * 0.02, -0.09, 0.16, arm);
    upperArm.rotation.x = 1.05;
    upperArm.rotation.z = -s * 0.15;
    const band = add(new THREE.CylinderGeometry(0.095, 0.09, 0.09, 7), gold, s * 0.02, -0.05, 0.10, arm);
    band.rotation.x = 1.05;
    band.rotation.z = -s * 0.15;
    add(new THREE.SphereGeometry(0.085, 7, 5), black, s * 0.01, -0.18, 0.31, arm);
    const forearm = add(new THREE.CylinderGeometry(0.075, 0.082, 0.30, 7), jacketMat, -s * 0.05, -0.14, 0.43, arm);
    forearm.rotation.x = 1.42;
    forearm.rotation.z = s * 0.42;
    const cuff = add(new THREE.CylinderGeometry(0.082, 0.082, 0.06, 7), gold, -s * 0.09, -0.12, 0.52, arm);
    cuff.rotation.x = 1.42;
    cuff.rotation.z = s * 0.42;
    mergeStaticMeshes(arm, { name: s < 0 ? 'TigerArmR' : 'TigerArmL' });
    armRigs[s > 0 ? 'left' : 'right'] = arm;
  }

  // Dynamic fluttering racing scarf swept over right shoulder so back number stays unobstructed
  const scarfRig = new THREE.Group();
  scarfRig.position.set(0.14, 0.66, -0.09);
  scarfRig.userData.noMerge = true;
  driverRig.add(scarfRig);
  const scarfMain = add(new THREE.BoxGeometry(0.15, 0.036, 0.42), gold, 0.05, -0.02, -0.20, scarfRig);
  scarfMain.rotation.x = 0.16;
  scarfMain.rotation.y = 0.24;
  const scarfSub = add(new THREE.BoxGeometry(0.11, 0.032, 0.34), black, -0.02, -0.05, -0.17, scarfRig);
  scarfSub.rotation.x = 0.24;
  scarfSub.rotation.y = 0.08;

  // Dynamic curved striped Tiger Tail arching behind the bucket seat
  const tailRig = new THREE.Group();
  tailRig.position.set(0, 0.72, -0.64);
  tailRig.userData.noMerge = true;
  bodyGroup.add(tailRig);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0.0),
    new THREE.Vector3(0, -0.06, -0.28),
    new THREE.Vector3(0, 0.08, -0.52),
    new THREE.Vector3(0, 0.30, -0.64)
  ]);
  add(new THREE.TubeGeometry(tailCurve, 12, 0.072, 7, false), tiger, 0, 0, 0, tailRig);
  add(new THREE.SphereGeometry(0.078, 7, 6), black, 0, 0.32, -0.65, tailRig);

  // Dynamic Tiger Racer Head & Open-Face Racing Helmet (child of driverRig, looks into corners!)
  const driverHead = new THREE.Group();
  driverHead.position.set(0, 0.94, 0.03);
  driverHead.userData.noMerge = true;
  driverRig.add(driverHead);

  const headTex = kartTexture('tigerHead', lv);
  const headMat = new THREE.MeshStandardMaterial({ map: headTex, roughness: 0.5, flatShading: true });
  const headMesh = add(new THREE.SphereGeometry(0.30, 14, 10), headMat, 0, 0, 0, driverHead);
  headMesh.rotation.y = -Math.PI / 2; // align forehead stripes to +Z

  // Sleek open-face black & gold helmet cap / crown shell + rear aero fin
  const helmetCap = add(
    new THREE.SphereGeometry(0.318, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    black, 0, 0.02, -0.02, driverHead
  );
  helmetCap.rotation.x = -0.24;
  // Bold gold center racing stripe & rear helmet spoiler fin
  add(new THREE.BoxGeometry(0.10, 0.14, 0.52), gold, 0, 0.27, -0.06, driverHead);
  const helmetFin = add(new THREE.BoxGeometry(0.28, 0.06, 0.18), gold, 0, 0.16, -0.32, driverHead);
  helmetFin.rotation.x = 0.25;

  // Sculpted cream tiger muzzle / snout + dark tiger nose + chin
  const muzzle = add(new THREE.BoxGeometry(0.25, 0.16, 0.19), cream, 0, -0.09, 0.24, driverHead);
  muzzle.rotation.x = 0.08;
  add(new THREE.BoxGeometry(0.11, 0.065, 0.06), black, 0, -0.03, 0.34, driverHead); // nose
  add(new THREE.BoxGeometry(0.17, 0.06, 0.14), cream, 0, -0.18, 0.21, driverHead); // chin

  // Sculpted white tiger cheek ruffs + dark whisker stripes on both sides
  for (const s of [-1, 1]) {
    const cheek = add(new THREE.ConeGeometry(0.13, 0.22, 5), cream, s * 0.26, -0.07, 0.08, driverHead);
    cheek.rotation.z = -s * 1.35;
    cheek.rotation.y = s * 0.25;
    add(new THREE.BoxGeometry(0.03, 0.028, 0.14), black, s * 0.29, -0.04, 0.13, driverHead);
    add(new THREE.BoxGeometry(0.03, 0.028, 0.12), black, s * 0.28, -0.10, 0.12, driverHead);
  }

  // Wrap-around glossy dark racing goggles with gold frame & rear elastic strap + gold buckle
  add(new THREE.BoxGeometry(0.46, 0.16, 0.10), gold, 0, 0.05, 0.24, driverHead);
  add(new THREE.BoxGeometry(0.42, 0.12, 0.115), visorMat, 0, 0.05, 0.255, driverHead);
  // Goggles strap wrapping neatly around the helmet back (visible from chase camera!)
  const strapRing = add(new THREE.TorusGeometry(0.312, 0.034, 6, 18), black, 0, 0.05, -0.01, driverHead);
  strapRing.rotation.x = Math.PI / 2;
  add(new THREE.BoxGeometry(0.13, 0.09, 0.05), gold, 0, 0.05, -0.32, driverHead); // rear strap clip

  // Layered 3D Tiger Ears: golden shell, cream inner ear, and black ear-back with signature white tiger ear-spots!
  for (const s of [-1, 1]) {
    const earGroup = new THREE.Group();
    earGroup.position.set(s * 0.21, 0.27, -0.04);
    earGroup.rotation.z = -s * 0.34;
    earGroup.rotation.y = s * 0.14;
    driverHead.add(earGroup);
    add(new THREE.ConeGeometry(0.125, 0.24, 5), furMat, 0, 0.06, 0, earGroup);
    add(new THREE.ConeGeometry(0.072, 0.15, 4), cream, 0, 0.04, 0.045, earGroup);
    // Black ear back + sleek flat white tiger ear-spot (reads unmistakably from chase camera!)
    add(new THREE.BoxGeometry(0.13, 0.15, 0.04), black, 0, 0.04, -0.058, earGroup);
    const spot = add(new THREE.SphereGeometry(0.042, 7, 5), cream, 0, 0.055, -0.08, earGroup);
    spot.scale.set(1.0, 0.95, 0.32);
  }

  // Merge static sub-meshes inside driverRig & driverHead to keep per-kart draw calls tiny
  mergeStaticMeshes(driverHead, { name: 'TigerHead' });
  mergeStaticMeshes(driverRig, { name: 'TigerTorso' });

  const headMatLamp = new THREE.MeshStandardMaterial({
    color: PALETTE.lampGlow,
    emissive: PALETTE.lampGlow,
    emissiveIntensity: isNight ? 2.2 : 0.4,
    roughness: 0.2
  });
  for (const s of [-1, 1]) {
    const hl = add(new THREE.BoxGeometry(0.24, 0.14, 0.08), headMatLamp, s * 0.58, 0.48, 2.18);
    hl.castShadow = false;
  }
  if (isNight && withLight) {
    const headlight = new THREE.PointLight(PALETTE.lampGlow, 28, 34, 1.6);
    headlight.position.set(0, 1.1, 4.5);
    bodyGroup.add(headlight);
  }

  // Wheels: outer steering pivot (Y) + inner rolling hub (X) with spoke bars so rolling speed reads clearly
  const frontWheels = [];
  const wheelRolls = [];
  const wheelGeoF = new THREE.CylinderGeometry(0.3, 0.3, 0.32, 12);
  wheelGeoF.rotateZ(Math.PI / 2);
  const wheelGeoR = new THREE.CylinderGeometry(0.36, 0.36, 0.42, 12);
  wheelGeoR.rotateZ(Math.PI / 2);
  for (const [x, z, front] of [[-0.98, 1.25, true], [0.98, 1.25, true], [-1.02, -1.2, false], [1.02, -1.2, false]]) {
    const radius = front ? 0.3 : 0.36;
    const width = front ? 0.32 : 0.42;
    const pivot = new THREE.Group();
    pivot.position.set(x, radius, z);
    pivot.userData.noMerge = true;
    bodyGroup.add(pivot);

    const rollHub = new THREE.Group();
    rollHub.userData.noMerge = true;
    pivot.add(rollHub);

    add(front ? wheelGeoF : wheelGeoR, tire, 0, 0, 0, rollHub);
    add(new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, width + 0.02, 8).rotateZ(Math.PI / 2), gold, 0, 0, 0, rollHub);
    // Crisp cross-spokes across rim face (uses tire material to keep each wheel at 2 merged draw calls)
    const spokeA = add(new THREE.BoxGeometry(width + 0.036, radius * 0.82, 0.045), tire, 0, 0, 0, rollHub);
    spokeA.castShadow = false;
    const spokeB = add(new THREE.BoxGeometry(width + 0.036, 0.045, radius * 0.82), tire, 0, 0, 0, rollHub);
    spokeB.castShadow = false;
    mergeStaticMeshes(rollHub, { name: 'WheelHub' });

    if (front) frontWheels.push(pivot);
    wheelRolls.push({ hub: rollHub, radius, isRear: !front });
  }

  const brakeMat = new THREE.MeshStandardMaterial({
    color: PALETTE.brakeRed,
    emissive: PALETTE.brakeIdle,
    roughness: 0.3
  });
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.3, 0.12, 0.06), brakeMat, s * 0.55, 0.55, -1.96);

  // Dual-layer nitro flames (outer colored cone + crisp white-hot inner core) — strictly hidden when not boosting
  const flameMat = new THREE.MeshBasicMaterial({ color: PALETTE.flameOrange, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameGeom = new THREE.ConeGeometry(0.17, 1.35, 8);
  flameGeom.rotateX(-Math.PI / 2);
  flameGeom.translate(0, 0, -0.58);
  const coreGeom = new THREE.ConeGeometry(0.085, 0.88, 6);
  coreGeom.rotateX(-Math.PI / 2);
  coreGeom.translate(0, 0, -0.38);

  const buildFlame = (x) => {
    const g = new THREE.Group();
    g.position.set(x, 0.72, -1.92);
    g.userData.noMerge = true;
    const outer = new THREE.Mesh(flameGeom, flameMat);
    const inner = new THREE.Mesh(coreGeom, flameCoreMat);
    outer.castShadow = inner.castShadow = false;
    g.add(outer, inner);
    g.visible = false;
    bodyGroup.add(g);
    return g;
  };
  const flameL = buildFlame(-0.21);
  const flameR = buildFlame(0.21);

  const sparkMat = new THREE.MeshBasicMaterial({ color: PALETTE.sparkBlue, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparkGeom = new THREE.OctahedronGeometry(0.24, 0);
  const sparkL = add(sparkGeom, sparkMat, -1.04, 0.18, -1.52);
  const sparkR = add(sparkGeom, sparkMat, 1.04, 0.18, -1.52);
  sparkL.visible = sparkR.visible = false;
  sparkL.castShadow = sparkR.castShadow = false;

  // Grounded contact shadow blob (stays flat on road even during jumps & works on Low quality without shadow maps)
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTexture(),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2
  });
  const shadowGeo = new THREE.PlaneGeometry(2.65, 4.55);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.set(0, 0.015, 0.05);
  shadow.renderOrder = 2;
  shadow.userData.noMerge = true;
  root.add(shadow);

  // Bake static chassis into one mesh per material (wheels, driverRig, steering wheel, tail, flames & sparks stay dynamic).
  mergeStaticMeshes(bodyGroup, { name: 'Kart' });

  return {
    root,
    bodyGroup,
    frontWheels,
    wheelRolls,
    steerWheel,
    driverRig,
    armRigs,
    driverHead,
    scarfRig,
    tailRig,
    shadow,
    shadowMat,
    brakeMat,
    flameL,
    flameR,
    flameMat,
    sparkL,
    sparkR,
    sparkMat
  };
}

/**
 * Create the arcade car controller + smooth third-person chase camera.
 * Supports visual parabolic jumps from track.jumps (2D physics unchanged; steering locked while airborne).
 */
export function createArcadeCar(scene, camera, { isNight = false, livery = 'player' } = {}) {
  const visual = createCarMesh(isNight, LIVERIES[livery] || LIVERIES.player, !!camera);
  scene.add(visual.root);

  const state = {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    steerVisual: 0,
    driftVisualYaw: 0,

    isDrifting: false,
    driftDir: 0,
    driftTime: 0,
    driftTier: 0,
    miniTurboTimer: 0,
    miniTurboTier: 0,
    nitro: 40,
    isBoosting: false,
    activeFlameHex: null,
    surface: 'road',
    // Real gameplay telemetry (observational only; reset on spawn)
    stats: { drifts: 0, tier1: 0, tier2: 0, tier3: 0, maxDriftTime: 0, nitroUsed: 0, lastTurboTier: 0, lastTurboCharge: 0 },

    // Visual parabolic jump state (Rock M etc.)
    isAirborne: false,
    jumpY: 0,
    jumpPitch: 0,
    landingSquashTimer: 0,

    // v0.6: per-car top-speed multiplier (AI difficulty) and feedback hooks
    speedMul: 1,
    shake: 0,
    fovPunch: 0,
    hopT: 0,
    manualNitro: false,
    braking: false,
    wallContact: 0,
    wallN: null, // normal of the wall being touched this step
    /** One-shot things that happened, for sound / effects. Drained once per rendered frame. */
    events: []
  };

  /** drift | tier | turbo | nitro | boost | jump | land | hit | bump */
  function emit(type, data) {
    if (type === 'hit' || type === 'bump') {
      const strength = type === 'hit' ? Math.min(1, (data?.loss ?? 6) / 14) : 0.45;
      if (strength >= impactAmp * 0.5) {
        impactAmp = Math.max(impactAmp, strength);
        impactTimer = 0.28;
        const hx = Math.sin(state.heading);
        const hz = Math.cos(state.heading);
        const sideDot = (data?.nx ?? 0) * hz - (data?.nz ?? 0) * hx;
        impactSide = sideDot >= 0 ? 1 : -1;
      }
    }
    if (state.events.length < 24) state.events.push({ type, ...data });
  }
  let hitCool = 0;
  let lastHitLoss = 0;
  function emitHit(loss, n) {
    if (loss < 1 || (hitCool > 0 && loss < lastHitLoss * 1.5)) return;
    hitCool = 0.18;
    lastHitLoss = loss;
    emit('hit', { loss, nx: n?.nx ?? 0, nz: n?.nz ?? 0 });
  }

  // Pose at the previous / current physics step; present() draws in between (see game/loop.js).
  const pose0 = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
  const pose1 = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
  let steer = 0;
  let throttle = 0;

  const prevPos = { x: 0, z: 0 };
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredCamTarget = new THREE.Vector3();
  let camInitialized = false;

  // Purely visual animation state (frame-rate independent, decoupled from physics)
  let wheelAngleF = 0;
  let wheelAngleR = 0;
  let prevVisualSpeed = 0;
  let smoothAccel = 0;
  let smoothRoll = 0;
  let smoothPitch = 0;
  let impactTimer = 0;
  let impactAmp = 0;
  let impactSide = 1;
  let boostBlend = 0;
  let animClock = 0;

  function syncCamera() {
    if (!camera) return;
    const fx = Math.sin(state.heading);
    const fz = Math.cos(state.heading);
    camPos.set(state.position.x - fx * 11.2, 4.8, state.position.z - fz * 11.2);
    camTarget.set(state.position.x + fx * 6.0, 1.4, state.position.z + fz * 6.0);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    camera.fov = 60;
    camera.updateProjectionMatrix();
    camInitialized = true;
  }

  function spawn(pos, headingRad, initialNitro = 40) {
    state.position.copy(pos);
    state.position.y = 0;
    state.velocity.set(0, 0, 0);
    state.heading = headingRad;
    state.speed = 0;
    state.steerVisual = 0;
    state.driftVisualYaw = 0;
    state.isDrifting = false;
    state.driftDir = 0;
    state.driftTime = 0;
    state.driftTier = 0;
    state.miniTurboTimer = 0;
    state.miniTurboTier = 0;
    state.nitro = initialNitro;
    state.isBoosting = false;
    state.activeFlameHex = null;
    state.stats = { drifts: 0, tier1: 0, tier2: 0, tier3: 0, maxDriftTime: 0, nitroUsed: 0, lastTurboTier: 0, lastTurboCharge: 0 };
    state.isAirborne = false;
    state.jumpY = 0;
    state.jumpPitch = 0;
    state.landingSquashTimer = 0;

    visual.root.position.copy(state.position);
    visual.root.rotation.y = state.heading;
    visual.bodyGroup.position.set(0, 0, 0);
    visual.bodyGroup.rotation.set(0, 0, 0);
    visual.bodyGroup.scale.set(1, 1, 1);
    visual.driverRig.rotation.set(0, 0, 0);
    visual.driverHead.rotation.set(0, 0, 0);
    visual.armRigs.left.rotation.set(0, 0, 0);
    visual.armRigs.right.rotation.set(0, 0, 0);
    visual.shadow.position.set(0, 0.015, 0.05);
    visual.shadow.scale.set(1, 1, 1);
    visual.shadowMat.opacity = 0.62;
    prevVisualSpeed = 0;
    smoothAccel = 0;
    smoothRoll = 0;
    smoothPitch = 0;
    impactTimer = 0;
    impactAmp = 0;
    boostBlend = 0;
    state.wallContact = 0;
    state.wallN = null;
    state.events.length = 0;
    hitCool = 0;
    steer = throttle = 0;
    pose0.x = pose1.x = state.position.x;
    pose0.z = pose1.z = state.position.z;
    pose0.y = pose1.y = 0;
    pose0.h = pose1.h = state.heading;
    pose0.pitch = pose1.pitch = 0;
    state.shake = 0;
    state.fovPunch = 0;
    state.hopT = 0;
    state.manualNitro = false;
    syncCamera();
  }

  /**
   * One fixed physics step. env = { track, world, lead } where `lead` says whether this kart is
   * still in the lead-in. Never touches the scene graph.
   */
  function step(dt, input, env) {
    Object.assign(pose0, pose1);
    if (hitCool > 0) hitCool -= dt;
    throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const steerInput = typeof input.steer === 'number' ? Math.max(-1, Math.min(1, input.steer)) : (input.left ? 1 : 0) - (input.right ? 1 : 0);

    const trackSample = env.track.sampleTrackSurface(
      state.position.x,
      state.position.z,
      env.lead
    );
    if (trackSample.surface === 'road') {
      state.surface = 'road';
    } else if (trackSample.surface === 'tiger_walk') {
      state.surface = 'tiger_walk';
    } else if (env.world.isPointOnGrass(state.position.x, state.position.z)) {
      state.surface = 'grass';
    } else {
      state.surface = 'offtrack';
    }

    // Visual parabolic jump evaluation from track.jumps (uses continuous nearest.arcLen to eliminate 2m frame staircase!)
    const wasAirborne = state.isAirborne;
    let activeJump = null;
    let jumpU = 0;
    const jumps = env.track.jumps;
    if (jumps && jumps.length && trackSample.surface === 'road' && state.speed > 9.0) {
      const f = trackSample.nearest.frame;
      const fwdDot = Math.sin(state.heading) * f.tangent.x + Math.cos(state.heading) * f.tangent.z;
      if (fwdDot > 0.35) {
        const s = trackSample.nearest.arcLen ?? f.arcLen;
        for (const j of jumps) {
          if (s >= j.at_m && s <= j.at_m + j.length_m) {
            activeJump = j;
            jumpU = Math.max(0, Math.min(1, (s - j.at_m) / j.length_m));
            break;
          }
        }
      }
    }

    steer = steerInput;

    if (activeJump) {
      if (!wasAirborne) emit('jump');
      state.isAirborne = true;
      const speedScale = Math.min(1, Math.max(0.35, state.speed / BASE_MAX_SPEED));
      // Smooth C1-eased parabola near touch-down so landing transitions butter-smoothly
      const arch = Math.sin(Math.PI * jumpU);
      state.jumpY = activeJump.height_m * speedScale * Math.pow(arch, 1.08);
      state.jumpPitch = (jumpU - 0.44) * 0.38 * Math.sin(Math.PI * Math.min(1, jumpU * 1.12 + 0.08));
      // End drift cleanly if entering jump
      if (state.isDrifting) {
        state.isDrifting = false;
        state.driftDir = 0;
        state.driftTime = 0;
        state.driftTier = 0;
      }
    } else {
      state.isAirborne = false;
      state.jumpY = 0;
      state.jumpPitch = 0;
      if (wasAirborne) {
        state.landingSquashTimer = 0.28; // gentle suspension squash upon landing
        emit('land');
      }
    }

    if (state.landingSquashTimer > 0) {
      state.landingSquashTimer = Math.max(0, state.landingSquashTimer - dt);
    }

    // Drift state machine (Space key — disabled on grass or while airborne)
    const canDrift = state.speed > 7.5 && state.surface !== 'grass' && !state.isAirborne;
    if (input.drift && canDrift) {
      if (!state.isDrifting) {
        if (Math.abs(steerInput) > 0.3) {
          state.isDrifting = true;
          state.driftDir = steerInput > 0 ? 1 : -1;
          state.driftTime = 0;
          state.driftTier = 0;
          state.hopT = 0.2; // little kart hop as the drift starts
          emit('drift');
        }
      } else {
        const chargeMult = steerInput * state.driftDir > 0 ? 1.25 : 0.85;
        state.driftTime += dt * chargeMult;
        state.nitro = Math.min(100, state.nitro + dt * 10.5);

        const tier = state.driftTime >= DRIFT_T3 ? 3 : state.driftTime >= DRIFT_T2 ? 2 : state.driftTime >= DRIFT_T1 ? 1 : 0;
        if (tier > state.driftTier) emit('tier', { tier });
        state.driftTier = tier;
      }
    } else if (state.isDrifting) {
      if (state.driftTier > 0 && !state.isAirborne) {
        const boostDurations = [0, 0.75, 1.35, 2.05];
        const nitroBonus = [0, 14, 28, 45];
        const kick = [0, 2.5, 4, 5.5]; // instant shove you can feel, on top of the boost
        const dur = boostDurations[state.driftTier];
        if (dur >= state.miniTurboTimer || state.driftTier >= state.miniTurboTier) {
          state.miniTurboTier = state.driftTier;
        }
        state.miniTurboTimer = Math.max(state.miniTurboTimer, dur);
        state.nitro = Math.min(100, state.nitro + nitroBonus[state.driftTier]);
        state.speed = Math.min(BASE_MAX_SPEED * state.speedMul + BOOST_EXTRA_SPEED, state.speed + kick[state.driftTier]);
        state.stats.drifts++;
        if (state.driftTier === 1) state.stats.tier1++;
        else if (state.driftTier === 2) state.stats.tier2++;
        else if (state.driftTier === 3) state.stats.tier3++;
        state.stats.maxDriftTime = Math.max(state.stats.maxDriftTime, state.driftTime);
        state.stats.lastTurboTier = state.driftTier;
        state.stats.lastTurboCharge = state.driftTime;
        emit('turbo', { tier: state.driftTier });
        state.fovPunch = Math.max(state.fovPunch, 3 + state.driftTier * 2);
        state.shake = Math.max(state.shake, 0.12 + state.driftTier * 0.06);
      }
      state.isDrifting = false;
      state.driftDir = 0;
      state.driftTime = 0;
      state.driftTier = 0;
    }

    if (state.miniTurboTimer > 0) {
      state.miniTurboTimer = Math.max(0, state.miniTurboTimer - dt);
      if (state.miniTurboTimer <= 0) state.miniTurboTier = 0;
    }

    const manualNitroActive = input.nitro && state.nitro > 0.5 && throttle >= 0;
    if (manualNitroActive) {
      const burned = Math.min(state.nitro, dt * 34.0);
      state.nitro = Math.max(0, state.nitro - burned);
      state.stats.nitroUsed += burned;
    }
    if (manualNitroActive && !state.manualNitro) {
      state.fovPunch = Math.max(state.fovPunch, 5);
      state.shake = Math.max(state.shake, 0.15);
      emit('nitro');
    }
    state.manualNitro = manualNitroActive;
    const boosting = manualNitroActive || state.miniTurboTimer > 0;
    if (boosting && !state.isBoosting) emit('boost', { manual: manualNitroActive });
    state.isBoosting = boosting;

    // Surface speed cap: Grass strictly limits speed to 50% (STYLE.md §8)
    let surfaceMult = 1.0;
    if (state.surface === 'grass') {
      surfaceMult = 0.5;
    } else if (state.surface === 'offtrack') {
      surfaceMult = 0.78;
    }

    const maxForward =
      (BASE_MAX_SPEED * state.speedMul + (state.isBoosting ? BOOST_EXTRA_SPEED : 0)) * surfaceMult;

    if (state.isBoosting && throttle >= 0) {
      if (state.speed < maxForward) state.speed = Math.min(maxForward, state.speed + BOOST_ACCEL * dt);
    } else if (throttle > 0) {
      const accelRate = state.surface === 'grass' ? ACCEL * 0.65 : ACCEL;
      const headroom = Math.max(0, 1 - state.speed / maxForward);
      if (state.speed < maxForward) {
        state.speed = Math.min(maxForward, state.speed + accelRate * (0.35 + 0.65 * headroom) * dt);
      }
    } else if (throttle < 0) {
      if (state.speed > 0.5) {
        state.speed = Math.max(0, state.speed - BRAKE_DECEL * dt);
      } else {
        state.speed = Math.max(-REVERSE_MAX_SPEED * surfaceMult, state.speed - ACCEL * 0.75 * dt);
      }
    } else {
      const decel = COAST_DECEL * (state.surface === 'grass' ? 1.8 : 1.0) * dt;
      if (Math.abs(state.speed) <= decel) {
        state.speed = 0;
      } else {
        state.speed -= Math.sign(state.speed) * decel;
      }
    }

    if (state.speed > maxForward) {
      const overPull = state.surface === 'grass' ? 28.0 : 14.0;
      state.speed = Math.max(maxForward, state.speed - overPull * dt);
    }

    const speedNorm = Math.min(1, Math.abs(state.speed) / 8.0);
    const reverseSign = state.speed >= -0.1 ? 1 : -1;

    // Steering locked while airborne (P1 #5)
    let turnRate = 0;
    if (!state.isAirborne) {
      if (state.isDrifting) {
        const mod = 0.72 + 0.55 * (steerInput * state.driftDir);
        turnRate = state.driftDir * STEER_RATE * 1.12 * mod;
      } else {
        const highSpeedDamp = 1.0 - 0.16 * Math.min(1, Math.abs(state.speed) / BASE_MAX_SPEED);
        turnRate = steerInput * STEER_RATE * speedNorm * highSpeedDamp * reverseSign;
      }
    }
    state.heading += turnRate * dt;

    const fx = Math.sin(state.heading);
    const fz = Math.cos(state.heading);
    const desiredVx = fx * state.speed;
    const desiredVz = fz * state.speed;

    const grip = state.isDrifting ? 5.2 : 12.5;
    const blend = 1 - Math.exp(-grip * dt);
    state.velocity.x += (desiredVx - state.velocity.x) * blend;
    state.velocity.z += (desiredVz - state.velocity.z) * blend;

    prevPos.x = state.position.x;
    prevPos.z = state.position.z;
    state.position.x += state.velocity.x * dt;
    state.position.z += state.velocity.z * dt;

    const bb = env.world.paddedBBox;
    const minX = bb.minX + 12;
    const maxX = bb.maxX - 12;
    const minZ = -(bb.maxY - 12);
    const maxZ = -(bb.minY + 12);
    if (state.position.x < minX) { state.position.x = minX; state.velocity.x = Math.max(0, state.velocity.x); }
    if (state.position.x > maxX) { state.position.x = maxX; state.velocity.x = Math.min(0, state.velocity.x); }
    if (state.position.z < minZ) { state.position.z = minZ; state.velocity.z = Math.max(0, state.velocity.z); }
    if (state.position.z > maxZ) { state.position.z = maxZ; state.velocity.z = Math.min(0, state.velocity.z); }

    const hitBuilding = env.world.resolveBuildingCollision(
      state.position,
      CAR_RADIUS,
      state.velocity
    );
    if (hitBuilding) {
      const before = Math.abs(state.speed);
      state.speed = state.velocity.x * fx + state.velocity.z * fz;
      emitHit(before - Math.abs(state.speed), null);
    }

    // Trackside walls (v0.6): slide along on a glancing hit and keep the drift; a head-on hit
    // costs about half the speed. The kart can never leave the track.
    state.wallContact = 0;
    state.wallN = null;
    const wallHit = env.track.walls ? env.track.walls.resolve(state.position, state.velocity, CAR_RADIUS, prevPos, env.lead) : null;
    if (wallHit) {
      const before = Math.abs(state.speed);
      const into = -(fx * wallHit.nx + fz * wallHit.nz); // >0: nose points into the wall
      if (into > 0 && into < 0.75 && state.speed > 0) {
        // turn the nose along the wall so the kart scrapes off instead of grinding into it
        const dir = state.velocity.x * wallHit.tx + state.velocity.z * wallHit.tz >= 0 ? 1 : -1;
        const target = Math.atan2(wallHit.tx * dir, wallHit.tz * dir);
        let diff = target - state.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        state.heading += diff * Math.min(1, 9 * dt) * (state.isDrifting ? 0.45 : 1);
      }
      const hx = Math.sin(state.heading), hz = Math.cos(state.heading);
      const along = state.velocity.x * hx + state.velocity.z * hz;
      // glancing: keep the slid speed; head-on: whatever is left along the nose
      state.speed = wallHit.ratio < 0.6 ? Math.sign(state.speed || 1) * Math.min(before, Math.hypot(state.velocity.x, state.velocity.z)) : along;
      if (wallHit.ratio >= 0.55 && state.isDrifting) {
        state.isDrifting = false; // a real crash ends the drift (no mini-turbo)
        state.driftDir = 0;
        state.driftTime = 0;
        state.driftTier = 0;
      }
      state.wallContact = Math.max(0.15, wallHit.ratio);
      state.wallN = wallHit;
      if (wallHit.speedLoss > 0.3) {
        emitHit(wallHit.speedLoss, wallHit);
        state.shake = Math.max(state.shake, Math.min(0.9, wallHit.speedLoss / 14));
      }
    }

    state.braking = throttle < 0 && state.speed > 1;
    if (state.hopT > 0) state.hopT = Math.max(0, state.hopT - dt);
    const hop = state.hopT > 0 ? Math.sin((1 - state.hopT / 0.2) * Math.PI) * 0.28 : 0;
    pose1.x = state.position.x;
    pose1.z = state.position.z;
    pose1.y = state.jumpY + hop;
    pose1.h = state.heading;
    pose1.pitch = state.jumpPitch;
  }

  /**
   * Draw the kart (and chase camera) between the last two physics steps. dt = rendered frame time,
   * alpha = 0..1 position between the steps, so motion is smooth at any refresh rate.
   */
  function present(dt, alpha = 1, opts = {}) {
    const skipCamera = !!opts.skipCamera;
    const reducedMotion = !!opts.reducedMotion;
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    animClock += safeDt;

    // collisions between karts move `position` after step(): always end on the true position
    pose1.x = state.position.x;
    pose1.z = state.position.z;
    pose1.h = state.heading;
    const px = pose0.x + (pose1.x - pose0.x) * alpha;
    const py = pose0.y + (pose1.y - pose0.y) * alpha;
    const pz = pose0.z + (pose1.z - pose0.z) * alpha;
    const dh = Math.atan2(Math.sin(pose1.h - pose0.h), Math.cos(pose1.h - pose0.h));
    const ph = pose0.h + dh * alpha;
    const ppitch = pose0.pitch + (pose1.pitch - pose0.pitch) * alpha;

    const steerInput = steer;
    const speedRatio = Math.min(1, Math.abs(state.speed) / BASE_MAX_SPEED);
    const speedNorm = Math.min(1, Math.abs(state.speed) / 8.0);
    const rawAccel = (state.speed - prevVisualSpeed) / safeDt;
    prevVisualSpeed = state.speed;
    smoothAccel += (Math.max(-35, Math.min(40, rawAccel)) - smoothAccel) * (1 - Math.exp(-8 * safeDt));

    visual.root.position.set(px, 0.08 + py, pz);
    visual.root.rotation.y = ph;

    // Grounded contact shadow stays planted on road while kart jumps over Rock M or hops into drift
    if (visual.shadow) {
      visual.shadow.position.y = 0.015 - py;
      const airSpread = 1 + Math.min(0.45, py * 0.06);
      visual.shadow.scale.set(airSpread, 1, airSpread);
      visual.shadowMat.opacity = Math.max(0.16, 0.62 / (1 + py * 0.24));
    }

    // Impact chassis shudder (fast, damped, zero dizziness)
    let impactRoll = 0;
    let impactPitch = 0;
    let impactYaw = 0;
    if (impactTimer > 0) {
      impactTimer = Math.max(0, impactTimer - safeDt);
      const t = 0.28 - impactTimer;
      const decay = Math.exp(-12 * t) * impactAmp * (reducedMotion ? 0.35 : 1.0);
      const osc = Math.sin(t * 46);
      impactRoll = osc * decay * 0.085 * impactSide;
      impactPitch = Math.cos(t * 38) * decay * 0.045;
      impactYaw = osc * decay * 0.055 * impactSide;
      if (impactTimer <= 0) impactAmp = 0;
    }

    // Expressive chassis dynamics: drift yaw escalation, outward corner roll, accel squat & brake nose-dive
    const tierTension = state.isDrifting ? state.driftTier * 0.025 : 0;
    const targetDriftYaw = state.isDrifting
      ? state.driftDir * (0.35 + tierTension + 0.13 * Math.max(0, steerInput * state.driftDir))
      : 0;
    const cornerRoll = steerInput * (0.042 + 0.042 * speedRatio) * speedNorm;
    const targetRoll = state.isAirborne
      ? 0
      : state.isDrifting
      ? Math.max(-0.105, Math.min(0.105, state.driftDir * (0.075 + state.driftTier * 0.008) + steerInput * 0.02))
      : Math.max(-0.095, Math.min(0.095, cornerRoll));

    let targetPitch = 0;
    if (state.isAirborne) {
      targetPitch = ppitch;
    } else if (state.isBoosting) {
      targetPitch = -0.052 - Math.max(0, smoothAccel) * 0.0007;
    } else if (throttle < 0 && state.speed > 1.5) {
      targetPitch = Math.min(0.062, 0.036 + Math.max(0, -smoothAccel) * 0.0011);
    } else if (throttle > 0 && smoothAccel > 1.5) {
      targetPitch = -Math.min(0.048, smoothAccel * 0.0021);
    }

    const animBlend = 1 - Math.exp(-11 * safeDt);
    const pitchBlend = 1 - Math.exp(-9 * safeDt);
    state.driftVisualYaw += (targetDriftYaw - state.driftVisualYaw) * animBlend;
    smoothRoll += (targetRoll - smoothRoll) * animBlend;
    smoothPitch += (targetPitch - smoothPitch) * pitchBlend;
    const rollOut = smoothRoll + impactRoll;
    const pitchOut = smoothPitch + impactPitch;
    visual.bodyGroup.rotation.y = state.driftVisualYaw + impactYaw;
    visual.bodyGroup.rotation.z = rollOut;
    visual.bodyGroup.rotation.x = pitchOut;

    // Suspension squash on landing + subtle roll clearance so tires never clip into the road
    let bodyY = Math.abs(rollOut) * 0.13 + Math.abs(pitchOut) * 0.08;
    if (state.landingSquashTimer > 0) {
      const k = Math.sin((state.landingSquashTimer / 0.28) * Math.PI);
      visual.bodyGroup.scale.set(1 + k * 0.055, 1 - k * 0.13, 1 + k * 0.04);
      bodyY -= k * 0.05;
    } else {
      visual.bodyGroup.scale.set(1, 1, 1);
    }
    visual.bodyGroup.position.y = Math.max(0, bodyY);

    // Front wheel steering & speed-synced 4-wheel rolling rotation
    const targetSteer = state.isAirborne ? 0 : steerInput * 0.44;
    state.steerVisual += (targetSteer - state.steerVisual) * (1 - Math.exp(-14 * safeDt));
    for (const w of visual.frontWheels) {
      w.rotation.y = state.steerVisual;
    }
    const ds = state.speed * safeDt;
    const rearSpinMul = state.isDrifting || state.isBoosting ? 1.18 : 1.0;
    wheelAngleF = (wheelAngleF + ds / 0.3) % (Math.PI * 2);
    wheelAngleR = (wheelAngleR + (ds * rearSpinMul) / 0.36) % (Math.PI * 2);
    for (const w of visual.wheelRolls) {
      w.hub.rotation.x = w.isRear ? wheelAngleR : wheelAngleF;
    }

    // Articulated Tiger Racer animations: torso lean, arms tracking wheel, head looking into corners, scarf & tail
    if (visual.steerWheel) {
      visual.steerWheel.rotation.z = state.steerVisual * 1.38;
    }
    if (visual.driverRig) {
      // Lean upper body subtly into corners / counter-brace on drift + tuck forward during nitro / pitch on braking
      const targetBodyRoll = state.isDrifting
        ? -state.driftDir * (0.11 + state.driftTier * 0.015) - state.steerVisual * 0.08
        : -state.steerVisual * (0.16 * speedNorm);
      const targetBodyPitch = state.isBoosting
        ? 0.12
        : throttle < 0 && state.speed > 2
        ? 0.09
        : smoothAccel > 8
        ? -0.06
        : 0.02 * speedRatio;
      const targetBodyYaw = state.steerVisual * 0.16 + state.driftVisualYaw * 0.14;
      const driverBlend = 1 - Math.exp(-9.5 * safeDt);
      visual.driverRig.rotation.z += (targetBodyRoll - impactRoll * 0.9 - visual.driverRig.rotation.z) * driverBlend;
      visual.driverRig.rotation.x += (targetBodyPitch + impactPitch * 1.4 - visual.driverRig.rotation.x) * driverBlend;
      visual.driverRig.rotation.y += (targetBodyYaw - visual.driverRig.rotation.y) * driverBlend;
    }
    if (visual.armRigs) {
      // Arms follow steering wheel rotation cleanly so gloved paws stay visually anchored on the rim
      const armTwist = state.steerVisual * 0.24;
      visual.armRigs.left.rotation.x = -armTwist;
      visual.armRigs.left.rotation.z = armTwist * 0.35;
      visual.armRigs.right.rotation.x = armTwist;
      visual.armRigs.right.rotation.z = armTwist * 0.35;
    }
    if (visual.driverHead) {
      const targetHeadYaw = state.steerVisual * 0.56 + state.driftVisualYaw * 0.38;
      const targetHeadRoll = -state.steerVisual * 0.14 - state.driftVisualYaw * 0.14;
      const targetHeadPitch = state.isBoosting ? -0.06 : throttle < 0 && state.speed > 2 ? 0.07 : 0;
      visual.driverHead.rotation.y += (targetHeadYaw - visual.driverHead.rotation.y) * animBlend;
      visual.driverHead.rotation.z += (targetHeadRoll - visual.driverHead.rotation.z) * animBlend;
      visual.driverHead.rotation.x += (targetHeadPitch - visual.driverHead.rotation.x) * animBlend;
    }
    if (visual.scarfRig) {
      const flutter = Math.sin(animClock * (8 + speedRatio * 18)) * (0.05 + speedRatio * 0.16 + (state.isBoosting ? 0.12 : 0));
      visual.scarfRig.rotation.x = -speedRatio * 0.28 - (state.isBoosting ? 0.20 : 0) + flutter * 0.55;
      visual.scarfRig.rotation.y = -state.steerVisual * 0.48 - state.driftVisualYaw * 0.52 + flutter;
    }
    if (visual.tailRig) {
      const wag = Math.sin(animClock * (4.5 + speedRatio * 6.5)) * (0.12 + (state.isDrifting ? 0.20 : 0));
      visual.tailRig.rotation.y = -state.steerVisual * 0.58 - state.driftVisualYaw * 0.78 + wag;
      visual.tailRig.rotation.x = -speedRatio * 0.14 - (state.isBoosting ? 0.12 : 0);
    }

    const braking = throttle < 0 && state.speed > 1.0;
    visual.brakeMat.emissive.setHex(braking ? PALETTE.brakeGlow : PALETTE.brakeIdle);

    // Smoothly ramped dual-layer exhaust flames bound strictly to real gameplay boost state:
    // Drift mini-turbo: Tier 1 Blue, Tier 2 Yellow/Gold, Tier 3 Purple/Violet.
    // Manual nitro (when no drift mini-turbo active): distinct blazing orange flame.
    boostBlend += ((state.isBoosting ? 1 : 0) - boostBlend) * (1 - Math.exp(-(state.isBoosting ? 18 : 26) * safeDt));
    const showFlames = state.isBoosting || boostBlend > 0.06;
    visual.flameL.visible = showFlames;
    visual.flameR.visible = showFlames;
    if (showFlames) {
      const activeTier = state.miniTurboTimer > 0 ? state.miniTurboTier : 0;
      const pulse = 0.86 + 0.28 * Math.sin(animClock * 42) + 0.14 * Math.sin(animClock * 71);
      const tierLen = activeTier === 3 ? 1.44 : activeTier === 2 ? 1.22 : activeTier === 1 ? 0.98 : 1.28;
      const tierRad = activeTier === 3 ? 1.24 : activeTier === 2 ? 1.10 : 1.0;
      const lenScale = boostBlend * tierLen * pulse;
      const radScale = (0.72 + boostBlend * 0.42) * tierRad;
      visual.flameL.scale.set(radScale, radScale, lenScale);
      visual.flameR.scale.set(radScale, radScale, lenScale);
      const flameHex =
        activeTier === 3 ? PALETTE.flamePurple :
        activeTier === 2 ? PALETTE.flameYellow :
        activeTier === 1 ? PALETTE.sparkBlue :
        PALETTE.flameNitro;
      visual.flameMat.color.setHex(flameHex);
      visual.flameMat.opacity = Math.min(0.94, boostBlend * 0.94);
      state.activeFlameHex = flameHex;
    } else {
      state.activeFlameHex = null;
    }

    const showSparks = state.isDrifting;
    visual.sparkL.visible = showSparks;
    visual.sparkR.visible = showSparks;
    if (showSparks) {
      const tierColors = [PALETTE.sparkIdle, PALETTE.sparkBlue, PALETTE.flameYellow, PALETTE.flamePurple];
      visual.sparkMat.color.setHex(tierColors[state.driftTier]);
      const baseSc = 0.55 + state.driftTier * 0.34;
      const pulse = 0.85 + 0.3 * Math.abs(Math.sin(animClock * 32));
      // Emphasize outer tire sparks in the drift direction for unmistakable drift energy
      const leftBoost = state.driftDir < 0 ? 1.2 : 0.78;
      const rightBoost = state.driftDir > 0 ? 1.2 : 0.78;
      visual.sparkL.scale.setScalar(baseSc * pulse * leftBoost);
      visual.sparkR.scale.setScalar(baseSc * pulse * rightBoost);
      visual.sparkL.rotation.y += safeDt * (12 + state.driftTier * 4);
      visual.sparkR.rotation.y -= safeDt * (12 + state.driftTier * 4);
    }

    if (camera && !skipCamera) updateChaseCamera(safeDt, px, py, pz, ph, reducedMotion);
  }

  function updateChaseCamera(dt, px, py, pz, heading, reducedMotion = false) {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = fz;
    const rz = -fx;

    const speedRatio = Math.min(1, Math.abs(state.speed) / BASE_MAX_SPEED);
    const boostPull = state.isBoosting ? (reducedMotion ? 0.35 : 1.25) : 0;
    const followDist = 10.6 + speedRatio * 1.35 + boostPull;
    const followHeight = 4.6 + speedRatio * 0.42 + py * 0.82;
    const driftSideOffset = state.driftVisualYaw * (reducedMotion ? 1.0 : 2.3);

    desiredCamPos.set(
      px - fx * followDist + rx * driftSideOffset,
      followHeight,
      pz - fz * followDist + rz * driftSideOffset
    );
    desiredCamTarget.set(
      px + fx * (6.2 + speedRatio * 2.0),
      1.35 + py * 0.72,
      pz + fz * (6.2 + speedRatio * 2.0)
    );

    if (!camInitialized) {
      camPos.copy(desiredCamPos);
      camTarget.copy(desiredCamTarget);
      camInitialized = true;
    } else {
      const posAlpha = 1 - Math.exp(-8.5 * dt);
      const yAlpha = 1 - Math.exp(-12.5 * dt);
      const tgtAlpha = 1 - Math.exp(-12.5 * dt);
      camPos.x += (desiredCamPos.x - camPos.x) * posAlpha;
      camPos.y += (desiredCamPos.y - camPos.y) * yAlpha;
      camPos.z += (desiredCamPos.z - camPos.z) * posAlpha;
      camTarget.lerp(desiredCamTarget, tgtAlpha);
    }

    camera.position.copy(camPos);
    // Brief damped shake on wall hits, bumps, turbo kicks (clamped under Reduced Motion)
    if (state.shake > 0.002) {
      const shakeScale = reducedMotion ? 0.15 : 1.0;
      const a = state.shake * state.shake * 0.52 * shakeScale;
      camera.position.x += (Math.random() - 0.5) * a;
      camera.position.y += (Math.random() - 0.5) * a * 0.65;
      camera.position.z += (Math.random() - 0.5) * a;
    }
    state.shake *= Math.exp(-7.5 * dt);
    camera.lookAt(camTarget);

    state.fovPunch *= Math.exp(-3.8 * dt);
    const fovDelta = reducedMotion
      ? Math.min(2.0, speedRatio * 1.2 + (state.isBoosting ? 1.2 : 0))
      : speedRatio * 4.5 + (state.isBoosting ? (state.manualNitro ? 9.5 : 6.5) : 0) + (state.isAirborne ? 3.5 : 0) + state.fovPunch;
    const targetFov = 60 + fovDelta;
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6.5 * dt));
      camera.updateProjectionMatrix();
    }
  }

  return {
    state,
    visual,
    spawn,
    syncCamera,
    emit,
    step,
    present
  };
}
