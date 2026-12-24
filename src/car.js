import * as THREE from 'three';
import { mergeStaticMeshes } from './merge.js';
import { PALETTE } from './style.js';

export const BASE_MAX_SPEED = 30.5;        // ~110 km/h top speed on track (STYLE.md §8 — DO NOT CHANGE)
export const BOOST_EXTRA_SPEED = 8.5;      // ~140 km/h with nitro
const REVERSE_MAX_SPEED = 11.0;
const ACCEL = 22.0;
const BOOST_ACCEL = 38.0;
const BRAKE_DECEL = 34.0;
const COAST_DECEL = 9.5;
export const STEER_RATE = 2.15;            // rad/s base turn rate
export const CAR_RADIUS = 1.45;

// Drift thresholds (seconds)
const DRIFT_T1 = 0.55;
const DRIFT_T2 = 1.25;
const DRIFT_T3 = 2.10;

/** Liveries: player gold tiger stripes; rivals stay inside the black & gold Mizzou palette. */
export const LIVERIES = {
  player: { stripeBg: '#f1b82d', stripeFg: '#121212', body: 0x17181b, accent: 0xf1b82d, helmetEars: 0xf1b82d, fur: '#f1b82d', jacket: '#17181b', num: '01' },
  white: { stripeBg: '#f3efe6', stripeFg: '#f1b82d', body: 0x2a2b2f, accent: 0xf1b82d, helmetEars: 0xf3efe6, fur: '#f3efe6', jacket: '#23252a', num: '02' },
  shadow: { stripeBg: '#4a4d54', stripeFg: '#121212', body: 0x111214, accent: 0xc9ccd2, helmetEars: 0xf1b82d, fur: '#d8a62a', jacket: '#141518', num: '03' }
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
  const rearTex = kartTexture('rear');
  const rear = add(new THREE.PlaneGeometry(1.5, 0.28), new THREE.MeshBasicMaterial({ map: rearTex }), 0, 0.5, -1.96);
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

  // --- Detailed Stylized Tiger Racer Character ---
  // Athletic torso in Mizzou racing jacket
  add(new THREE.CylinderGeometry(0.30, 0.24, 0.56, 8), jacketMat, 0, 0.98, -0.26);
  // Chest armor / gold racing harness V-straps
  add(new THREE.BoxGeometry(0.46, 0.36, 0.12), black, 0, 1.04, -0.04);
  for (const s of [-1, 1]) {
    const strap = add(new THREE.BoxGeometry(0.08, 0.44, 0.06), gold, s * 0.13, 1.04, 0.01);
    strap.rotation.z = s * 0.14;
    // Broad sculpted shoulder pads in gold tiger stripe trim
    add(new THREE.SphereGeometry(0.165, 8, 6), gold, s * 0.32, 1.19, -0.24);
    add(new THREE.BoxGeometry(0.14, 0.07, 0.22), black, s * 0.34, 1.29, -0.24);
  }
  // Crisp back jacket panel (visible all race from the third-person chase camera!)
  const jacketBackTex = kartTexture('jacketBack', lv);
  const backPanel = add(
    new THREE.PlaneGeometry(0.46, 0.40),
    new THREE.MeshStandardMaterial({ map: jacketBackTex, roughness: 0.65 }),
    0, 1.07, -0.53
  );
  backPanel.rotation.y = Math.PI;
  backPanel.castShadow = false;
  // Padded racing collar / HANS neck brace
  const collar = add(new THREE.TorusGeometry(0.175, 0.055, 6, 12), gold, 0, 1.29, -0.24);
  collar.rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 8), furMat, 0, 1.36, -0.24);

  // Articulated upper arms & forearms reaching cleanly from shoulders to the steering wheel
  for (const s of [-1, 1]) {
    const upperArm = add(new THREE.CylinderGeometry(0.09, 0.082, 0.36, 7), jacketMat, s * 0.34, 1.08, -0.08);
    upperArm.rotation.x = 1.05;
    upperArm.rotation.z = -s * 0.15;
    // Gold sleeve stripe band
    const band = add(new THREE.CylinderGeometry(0.095, 0.09, 0.09, 7), gold, s * 0.34, 1.12, -0.14);
    band.rotation.x = 1.05;
    band.rotation.z = -s * 0.15;
    // Elbow pad
    add(new THREE.SphereGeometry(0.085, 7, 5), black, s * 0.33, 0.99, 0.07);
    // Forearm angling neatly into the gloved paws on the wheel
    const forearm = add(new THREE.CylinderGeometry(0.075, 0.082, 0.30, 7), jacketMat, s * 0.27, 1.03, 0.19);
    forearm.rotation.x = 1.42;
    forearm.rotation.z = s * 0.42;
    // Gold wrist cuff
    const cuff = add(new THREE.CylinderGeometry(0.082, 0.082, 0.06, 7), gold, s * 0.23, 1.05, 0.28);
    cuff.rotation.x = 1.42;
    cuff.rotation.z = s * 0.42;
  }

  // Dynamic fluttering racing scarf swept over right shoulder so back number stays unobstructed
  const scarfRig = new THREE.Group();
  scarfRig.position.set(0.14, 1.28, -0.35);
  scarfRig.userData.noMerge = true;
  bodyGroup.add(scarfRig);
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

  // Dynamic Tiger Racer Head & Open-Face Racing Helmet (looks into corners!)
  const driverHead = new THREE.Group();
  driverHead.position.set(0, 1.56, -0.23);
  driverHead.userData.noMerge = true;
  bodyGroup.add(driverHead);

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

  const frontWheels = [];
  const wheelGeoF = new THREE.CylinderGeometry(0.3, 0.3, 0.32, 12);
  wheelGeoF.rotateZ(Math.PI / 2);
  const wheelGeoR = new THREE.CylinderGeometry(0.36, 0.36, 0.42, 12);
  wheelGeoR.rotateZ(Math.PI / 2);
  for (const [x, z, front] of [[-0.98, 1.25, true], [0.98, 1.25, true], [-1.02, -1.2, false], [1.02, -1.2, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, front ? 0.3 : 0.36, z);
    pivot.userData.noMerge = true;
    bodyGroup.add(pivot);
    add(front ? wheelGeoF : wheelGeoR, tire, 0, 0, 0, pivot);
    add(new THREE.CylinderGeometry(0.14, 0.14, front ? 0.34 : 0.44, 8).rotateZ(Math.PI / 2), gold, 0, 0, 0, pivot);
    if (front) frontWheels.push(pivot);
  }

  const brakeMat = new THREE.MeshStandardMaterial({
    color: PALETTE.brakeRed,
    emissive: PALETTE.brakeIdle,
    roughness: 0.3
  });
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.3, 0.12, 0.06), brakeMat, s * 0.55, 0.55, -1.96);

  const flameMat = new THREE.MeshBasicMaterial({ color: PALETTE.flameOrange, transparent: true, opacity: 0.9 });
  const flameGeom = new THREE.ConeGeometry(0.16, 1.2, 8);
  flameGeom.rotateX(-Math.PI / 2);
  const flameL = add(flameGeom, flameMat, -0.21, 0.72, -2.3);
  const flameR = add(flameGeom, flameMat, 0.21, 0.72, -2.3);
  flameL.visible = flameR.visible = false;
  flameL.castShadow = flameR.castShadow = false;

  const sparkMat = new THREE.MeshBasicMaterial({ color: PALETTE.sparkBlue, transparent: true, opacity: 0.85 });
  const sparkGeom = new THREE.OctahedronGeometry(0.28, 0);
  const sparkL = add(sparkGeom, sparkMat, -1.05, 0.2, -1.6);
  const sparkR = add(sparkGeom, sparkMat, 1.05, 0.2, -1.6);
  sparkL.visible = sparkR.visible = false;
  sparkL.castShadow = sparkR.castShadow = false;

  // Bake the static chassis & torso into one mesh per material (wheels, head, wheel, scarf, tail, flames & sparks stay dynamic).
  mergeStaticMeshes(bodyGroup, { name: 'Kart' });

  return { root, bodyGroup, frontWheels, steerWheel, driverHead, scarfRig, tailRig, brakeMat, flameL, flameR, flameMat, sparkL, sparkR, sparkMat };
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
    nitro: 40,
    isBoosting: false,
    surface: 'road',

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
    state.nitro = initialNitro;
    state.isBoosting = false;
    state.isAirborne = false;
    state.jumpY = 0;
    state.jumpPitch = 0;
    state.landingSquashTimer = 0;

    visual.root.position.copy(state.position);
    visual.root.rotation.y = state.heading;
    visual.bodyGroup.rotation.set(0, 0, 0);
    visual.bodyGroup.scale.set(1, 1, 1);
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
        state.miniTurboTimer = Math.max(state.miniTurboTimer, boostDurations[state.driftTier]);
        state.nitro = Math.min(100, state.nitro + nitroBonus[state.driftTier]);
        state.speed = Math.min(BASE_MAX_SPEED * state.speedMul + BOOST_EXTRA_SPEED, state.speed + kick[state.driftTier]);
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
    }

    const manualNitroActive = input.nitro && state.nitro > 0.5 && throttle >= 0;
    if (manualNitroActive) {
      state.nitro = Math.max(0, state.nitro - dt * 34.0);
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
  function present(dt, alpha = 1) {
    // collisions between karts move `position` after step(): always end on the true position
    pose1.x = state.position.x;
    pose1.z = state.position.z;
    pose1.h = state.heading;
    const px = pose0.x + (pose1.x - pose0.x) * alpha;
    const py = pose0.y + (pose1.y - pose0.y) * alpha;
    const pz = pose0.z + (pose1.z - pose0.z) * alpha;
    const ph = pose0.h + (pose1.h - pose0.h) * alpha;
    const ppitch = pose0.pitch + (pose1.pitch - pose0.pitch) * alpha;
    const steerInput = steer;
    const speedNorm = Math.min(1, Math.abs(state.speed) / 8.0);
    visual.root.position.set(px, 0.08 + py, pz);
    visual.root.rotation.y = ph;

    // deeper slide angle when you steer into the drift
    const targetDriftYaw = state.isDrifting ? state.driftDir * (0.36 + 0.12 * Math.max(0, steerInput * state.driftDir)) : 0;
    const targetRoll = state.isAirborne
      ? 0
      : state.isDrifting
      ? state.driftDir * 0.08
      : steerInput * 0.045 * speedNorm;
    const targetPitch = state.isAirborne
      ? ppitch
      : state.isBoosting
      ? -0.035
      : throttle < 0 && state.speed > 2
      ? 0.04
      : 0;

    const animBlend = 1 - Math.exp(-10 * dt);
    state.driftVisualYaw += (targetDriftYaw - state.driftVisualYaw) * animBlend;
    visual.bodyGroup.rotation.y = state.driftVisualYaw;
    visual.bodyGroup.rotation.z += (targetRoll - visual.bodyGroup.rotation.z) * animBlend;
    visual.bodyGroup.rotation.x += (targetPitch - visual.bodyGroup.rotation.x) * animBlend;

    // Subtle suspension squash on landing
    if (state.landingSquashTimer > 0) {
      const k = Math.sin((state.landingSquashTimer / 0.28) * Math.PI);
      visual.bodyGroup.scale.set(1 + k * 0.06, 1 - k * 0.14, 1 + k * 0.04);
    } else {
      visual.bodyGroup.scale.set(1, 1, 1);
    }

    state.steerVisual += ((state.isAirborne ? 0 : steerInput) * 0.42 - state.steerVisual) * animBlend;
    for (const w of visual.frontWheels) {
      w.rotation.y = state.steerVisual;
    }

    // Dynamic Tiger Racer animations: steering wheel turns, head looks into corners, scarf flutters, tail sways
    const animNow = performance.now() * 0.001;
    const speedRatioAnim = Math.min(1, Math.abs(state.speed) / BASE_MAX_SPEED);
    if (visual.steerWheel) {
      visual.steerWheel.rotation.z = state.steerVisual * 1.35;
    }
    if (visual.driverHead) {
      const targetHeadYaw = state.steerVisual * 0.55 + state.driftVisualYaw * 0.35;
      const targetHeadRoll = -state.steerVisual * 0.16 - state.driftVisualYaw * 0.14;
      visual.driverHead.rotation.y += (targetHeadYaw - visual.driverHead.rotation.y) * animBlend;
      visual.driverHead.rotation.z += (targetHeadRoll - visual.driverHead.rotation.z) * animBlend;
    }
    if (visual.scarfRig) {
      const flutter = Math.sin(animNow * (8 + speedRatioAnim * 18)) * (0.05 + speedRatioAnim * 0.16 + (state.isBoosting ? 0.12 : 0));
      visual.scarfRig.rotation.x = -speedRatioAnim * 0.25 - (state.isBoosting ? 0.18 : 0) + flutter * 0.6;
      visual.scarfRig.rotation.y = -state.steerVisual * 0.45 - state.driftVisualYaw * 0.5 + flutter;
    }
    if (visual.tailRig) {
      const wag = Math.sin(animNow * (4.5 + speedRatioAnim * 6)) * (0.12 + (state.isDrifting ? 0.18 : 0));
      visual.tailRig.rotation.y = -state.steerVisual * 0.55 - state.driftVisualYaw * 0.75 + wag;
      visual.tailRig.rotation.x = -speedRatioAnim * 0.12;
    }

    const braking = throttle < 0 && state.speed > 1.0;
    visual.brakeMat.emissive.setHex(braking ? PALETTE.brakeGlow : PALETTE.brakeIdle);

    visual.flameL.visible = state.isBoosting;
    visual.flameR.visible = state.isBoosting;
    if (state.isBoosting) {
      const flicker = 0.85 + Math.random() * 0.45;
      visual.flameL.scale.set(1, 1, flicker);
      visual.flameR.scale.set(1, 1, flicker);
      visual.flameMat.color.setHex(state.manualNitro ? PALETTE.flameOrange : PALETTE.sparkBlue);
    }

    const showSparks = state.isDrifting;
    visual.sparkL.visible = showSparks;
    visual.sparkR.visible = showSparks;
    if (showSparks) {
      const tierColors = [PALETTE.sparkIdle, PALETTE.sparkBlue, PALETTE.sparkOrange, PALETTE.sparkPink];
      visual.sparkMat.color.setHex(tierColors[state.driftTier]);
      const sc = 0.65 + state.driftTier * 0.35 + Math.random() * 0.25;
      visual.sparkL.scale.setScalar(sc);
      visual.sparkR.scale.setScalar(sc);
      visual.sparkL.rotation.y += dt * 14;
      visual.sparkR.rotation.y -= dt * 14;
    }

    if (camera) updateChaseCamera(dt, px, py, pz, ph);
  }

  function updateChaseCamera(dt, px, py, pz, heading) {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = fz;
    const rz = -fx;

    const speedRatio = Math.min(1, Math.abs(state.speed) / BASE_MAX_SPEED);
    const followDist = 10.6 + speedRatio * 1.4 + (state.isBoosting ? 1.1 : 0);
    const followHeight = 4.6 + speedRatio * 0.45 + py * 0.82;
    const driftSideOffset = state.driftVisualYaw * 2.4;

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
    // shake: wall hits, bumps, turbo kicks (decays fast)
    if (state.shake > 0.002) {
      const a = state.shake * state.shake * 0.55;
      camera.position.x += (Math.random() - 0.5) * a;
      camera.position.y += (Math.random() - 0.5) * a * 0.7;
      camera.position.z += (Math.random() - 0.5) * a;
    }
    state.shake *= Math.exp(-6 * dt);
    camera.lookAt(camTarget);

    state.fovPunch *= Math.exp(-3.2 * dt);
    const targetFov = 60 + speedRatio * 5 + (state.isBoosting ? 10 : 0) + (state.isAirborne ? 4 : 0) + state.fovPunch;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6.5 * dt));
      camera.updateProjectionMatrix();
    }
  }

  return {
    state,
    visual,
    spawn,
    emit,
    step,
    present
  };
}
