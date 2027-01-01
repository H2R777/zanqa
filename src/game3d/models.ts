import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterId, PlayerAnimState, getCharacterById } from '../shared/types';
import { HazardZone, LevelPalette, PatrolHazard, Platform } from '../game/levels';
import {
  Arena3D,
  GETUP_DURATION_3D,
  HazardZone3D,
  PatrolHazard3D,
  Platform3D,
  PUSH_ANIM_DURATION_3D,
  shortestAngleDelta,
} from '../game/physics3d';
import { GameTextureSet, PbrTextureGroup } from './textures';

export const WORLD_SCALE = 1 / 40; // 40px physics = 1 world unit in 3D

export function pxToWorldX(px: number): number {
  return px * WORLD_SCALE;
}

export function pxToWorldY(py: number, worldHeight: number): number {
  return (worldHeight - py) * WORLD_SCALE;
}

/** Safely assigns PBR texture maps without ever setting undefined (prevents Three.js warnings). */
export function applyPbr(mat: THREE.MeshStandardMaterial, grp: PbrTextureGroup): void {
  mat.map = grp.map;
  if (grp.normalMap) mat.normalMap = grp.normalMap;
  if (grp.roughnessMap) mat.roughnessMap = grp.roughnessMap;
}

/** Creates a sagging catenary cable between two 3D points using TubeGeometry. */
export function createCatenaryCable(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  sag: number,
  mat: THREE.Material,
  radius = 0.025,
  segments = 14
): { mesh: THREE.Mesh; geometry: THREE.TubeGeometry } {
  const mid1 = new THREE.Vector3().lerpVectors(p1, p2, 0.3);
  const mid2 = new THREE.Vector3().lerpVectors(p1, p2, 0.5);
  const mid3 = new THREE.Vector3().lerpVectors(p1, p2, 0.7);
  mid1.y -= sag * 0.76;
  mid2.y -= sag;
  mid3.y -= sag * 0.76;
  const curve = new THREE.CatmullRomCurve3([p1, mid1, mid2, mid3, p2]);
  const geometry = new THREE.TubeGeometry(curve, segments, radius, 5, false);
  const mesh = new THREE.Mesh(geometry, mat);
  return { mesh, geometry };
}

/** Creates a Moroccan horseshoe arch shape cutout mesh for building facades. */
function createHorseshoeArchGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hw = width / 2;
  const springY = height * 0.52;
  const archR = hw * 1.12;
  shape.moveTo(-hw, 0);
  shape.lineTo(-hw, springY);
  // Horseshoe curve inward at base then arc across top
  shape.bezierCurveTo(-hw * 1.08, springY + archR * 0.68, -hw * 0.45, height, 0, height);
  shape.bezierCurveTo(hw * 0.45, height, hw * 1.08, springY + archR * 0.68, hw, springY);
  shape.lineTo(hw, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.center();
  return geo;
}

/** Builds a curved scalloped awning canopy arc matching a given width and depth. */
function createCurvedAwningGeometry(width: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const thick = 0.09;
  shape.moveTo(-depth * 0.5, 0.14);
  shape.quadraticCurveTo(0, 0.24, depth * 0.5, -0.22);
  shape.lineTo(depth * 0.5, -0.22 - thick);
  shape.quadraticCurveTo(0, 0.24 - thick, -depth * 0.5, 0.14 - thick);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
    curveSegments: 10,
  });
  // Rotate so width spans X and curve runs front-to-back along Z
  geo.rotateY(Math.PI / 2);
  geo.center();
  return geo;
}

/** Creates a parabolic satellite dish using LatheGeometry. */
function createDishGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const r = t * 0.36;
    const y = t * t * 0.16;
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 14);
}

/** Creates a Moroccan dome silhouette using LatheGeometry. */
function createDomeGeometry(radius: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const angle = t * Math.PI * 0.52;
    const r = Math.max(0.01, Math.cos(angle) * radius * (1 - t * 0.08));
    const y = Math.sin(angle) * radius * 1.18;
    pts.push(new THREE.Vector2(r, y));
  }
  pts.push(new THREE.Vector2(0.01, radius * 1.28));
  return new THREE.LatheGeometry(pts, 16);
}

// ---------- Proportioned Articulated 3D Runner Rig ----------

export interface RunnerRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  rollPivot: THREE.Group;
  pelvisPivot: THREE.Group;
  spinePivot: THREE.Group;
  headPivot: THREE.Group;
  hoodFlapPivot: THREE.Group;
  hairTailPivot: THREE.Group | null;
  hipL: THREE.Group;
  hipR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  weaponPivot: THREE.Group;
  micTipMat: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
  auraRing: THREE.Mesh;
  targetLockRing: THREE.Mesh;
  characterId: CharacterId;
  gender: 'male' | 'female';
  hasWeapon: boolean;
  // External FBX/GLB character (optional): mixer-driven when present
  extMixer?: THREE.AnimationMixer;
  extClips?: Map<string, THREE.AnimationClip>;
  extCurrent?: string;
  // Internal animation smoothing state
  animPhase: number;
  rollProgress: number;
  prevFacing: number;
  dispose: () => void;
}

export interface RunnerAnimInput {
  vx: number;
  vy: number;
  vz?: number;
  onGround: boolean;
  facing: 1 | -1;
  /** Full 360° world yaw in radians (0 = +Z, Math.PI/2 = +X). Overrides facing when provided. */
  yaw?: number;
  animState?: PlayerAnimState;
  /** True while prone — body flat on the ground (external rig plays the Prone clip). */
  prone?: boolean;
  /** Seconds remaining in the shoot animation window (drives weapon recoil punch). */
  shootTimer?: number;
  /** True while aiming down sights — weapon raises to the aim pose. */
  ads?: boolean;
  pushTimer?: number;
  knockdownTimer?: number;
  getupTimer?: number;
  runCycle: number;
  wallSlideSide: number;
  vaultTimer: number;
  dashTimer: number;
  rollTimer: number; // > 0 plays a smooth 360° landing roll
  scaleX: number;
  scaleY: number;
  speakingLevel: number;
  heroPose?: boolean; // cool athletic idle pose on title screen
  time: number;
}

/**
 * Builds a stylized-realistic, proportioned 3D human parkour runner (~1.85m tall)
 * with athletic streetwear (tapered tech-hoodie, hood cloth flap, crossbody sling,
 * cargo joggers, molded knee pads, sculpted sneakers, tactical visor, headset & mic).
 */
export function buildRunnerRig(
  characterId: CharacterId,
  isLocal: boolean,
  textures: GameTextureSet,
  genderOverride?: 'male' | 'female'
): RunnerRig {
  const ch = getCharacterById(characterId);
  const gender: 'male' | 'female' = genderOverride ?? (characterId === 'salma' ? 'female' : 'male');
  const isFemale = gender === 'female';
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  const rollPivot = new THREE.Group();
  rollPivot.position.set(0, 0.92, 0);
  bodyPivot.add(rollPivot);
  group.add(bodyPivot);

  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.set(0, 0.02, 0); // relative to rollPivot (world y = 0.94)
  rollPivot.add(pelvisPivot);

  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // PBR Materials with subtle woven fabric micro-texture
  const hoodieMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: ch.hoodieColor,
      roughness: 0.72,
      metalness: 0.04,
    })
  );
  applyPbr(hoodieMat, textures.fabric);

  const secondaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: ch.hoodieSecondary,
      roughness: 0.56,
      metalness: 0.08,
    })
  );
  applyPbr(secondaryMat, textures.fabric);

  const pantsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2534,
      roughness: 0.84,
      metalness: 0.04,
    })
  );
  applyPbr(pantsMat, textures.fabric);

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: ch.skinColor,
      roughness: 0.54,
      metalness: 0.02,
    })
  );

  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x13131b,
      roughness: 0.4,
      metalness: 0.25,
    })
  );

  const padMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a3242,
      roughness: 0.48,
      metalness: 0.35,
    })
  );

  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x151110,
      roughness: 0.75,
      metalness: 0.05,
    })
  );

  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      emissive: new THREE.Color(ch.accentColor),
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.88,
    })
  );

  const shoeUpperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: ch.shoeColor,
      roughness: 0.44,
      metalness: 0.1,
    })
  );

  const soleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.62,
    })
  );

  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: ch.accentColor,
      emissive: new THREE.Color(ch.accentColor),
      emissiveIntensity: 0.65,
      roughness: 0.28,
      metalness: 0.4,
    })
  );

  const micTipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
  );

  // Pelvis / athletic belt block (slightly fuller hip silhouette for female avatar)
  const pelvisGeo = trackGeo(new THREE.CylinderGeometry(isFemale ? 0.14 : 0.145, isFemale ? 0.15 : 0.135, 0.18, 12));
  pelvisGeo.scale(0.84, 1, isFemale ? 1.24 : 1.18);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvisMesh.castShadow = true;
  pelvisPivot.add(pelvisMesh);

  // Tactical belt + buckle
  const beltGeo = trackGeo(new THREE.CylinderGeometry(isFemale ? 0.138 : 0.152, isFemale ? 0.145 : 0.152, 0.045, 12));
  beltGeo.scale(0.85, 1, isFemale ? 1.16 : 1.2);
  const belt = new THREE.Mesh(beltGeo, leatherMat);
  belt.position.y = 0.06;
  pelvisPivot.add(belt);
  const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 0.052, 0.075)), accentMat);
  buckle.position.set(0.125, 0.06, 0);
  pelvisPivot.add(buckle);

  // Spine & Tapered Athletic Hoodie Torso
  const spinePivot = new THREE.Group();
  spinePivot.position.set(0, 0.08, 0);
  pelvisPivot.add(spinePivot);

  const torsoGeo = trackGeo(new THREE.CylinderGeometry(isFemale ? 0.168 : 0.195, isFemale ? 0.125 : 0.142, 0.46, 14));
  torsoGeo.scale(isFemale ? 0.78 : 0.8, 1, isFemale ? 1.08 : 1.18);
  const torso = new THREE.Mesh(torsoGeo, hoodieMat);
  torso.position.set(0, 0.25, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  spinePivot.add(torso);

  // Sculpted shoulder yoke (broader athletic silhouette for male, sleeker for female)
  const yokeGeo = trackGeo(new THREE.CylinderGeometry(isFemale ? 0.152 : 0.17, isFemale ? 0.165 : 0.19, 0.13, 14));
  yokeGeo.scale(isFemale ? 0.78 : 0.82, 1, isFemale ? 1.12 : 1.26);
  const yoke = new THREE.Mesh(yokeGeo, secondaryMat);
  yoke.position.set(0, 0.42, 0);
  yoke.castShadow = true;
  spinePivot.add(yoke);

  // Stand-up tech hoodie collar
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.132, 0.085, 12));
  collarGeo.scale(0.95, 1, 1.08);
  const collar = new THREE.Mesh(collarGeo, secondaryMat);
  collar.position.set(0, 0.49, 0);
  spinePivot.add(collar);

  // Front zipper seam & athletic chest accent stripe
  const zip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.42, 0.032)), leatherMat);
  zip.position.set(0.148, 0.26, 0);
  spinePivot.add(zip);

  const chestBadge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.06, 0.095)), accentMat);
  chestBadge.position.set(0.15, 0.36, 0.09);
  spinePivot.add(chestBadge);

  // Diagonal crossbody utility sling & compact chest pouch
  const slingGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.055, 0.46));
  const sling = new THREE.Mesh(slingGeo, leatherMat);
  sling.position.set(0.01, 0.27, 0);
  sling.rotation.x = 0.72;
  spinePivot.add(sling);

  const pouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.12, 0.15)), padMat);
  pouch.position.set(-0.14, 0.21, -0.04);
  pouch.rotation.z = 0.14;
  spinePivot.add(pouch);

  // Sleek secondary-motion draped hood fold resting neatly along upper back
  const hoodFlapPivot = new THREE.Group();
  hoodFlapPivot.position.set(-0.085, 0.455, 0);
  const hoodFlapGeo = trackGeo(new THREE.SphereGeometry(0.115, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58));
  hoodFlapGeo.scale(1.05, 0.42, 1.15);
  const hoodFlap = new THREE.Mesh(hoodFlapGeo, hoodieMat);
  hoodFlap.position.set(-0.055, -0.025, 0);
  hoodFlap.rotation.z = 0.62;
  hoodFlap.castShadow = true;
  hoodFlapPivot.add(hoodFlap);
  spinePivot.add(hoodFlapPivot);

  // Neck + Sculpted Head
  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.062, 0.074, 0.11, 10)), skinMat);
  neck.position.set(0, 0.54, 0);
  spinePivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0.01, 0.58, 0);
  spinePivot.add(headPivot);

  // Sculpted oval cranium + tapered jaw
  const craniumGeo = trackGeo(new THREE.SphereGeometry(0.135, 16, 14));
  craniumGeo.scale(1.06, 1.18, 0.96);
  const cranium = new THREE.Mesh(craniumGeo, skinMat);
  cranium.position.set(0, 0.14, 0);
  cranium.castShadow = true;
  headPivot.add(cranium);

  // Sleek tactical sport sunglasses / visor
  const visorGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.052, 0.215));
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0.115, 0.155, 0);
  headPivot.add(visor);

  // Gender-linked Hair / Cap (+ animated ponytail for female avatars)
  let hairTailPivot: THREE.Group | null = null;
  if (!isFemale && ch.hairStyle === 'cap') {
    const capGeo = trackGeo(new THREE.SphereGeometry(0.148, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54));
    capGeo.scale(1.08, 1.05, 1.0);
    const cap = new THREE.Mesh(capGeo, leatherMat);
    cap.position.set(-0.005, 0.165, 0);
    headPivot.add(cap);
    // Curved backward cap brim (streetwear vibe)
    const brim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.13, 0.145, 0.022, 12, 1, false, Math.PI * 0.5, Math.PI)), leatherMat);
    brim.position.set(-0.1, 0.18, 0);
    brim.rotation.z = -0.15;
    headPivot.add(brim);
  } else if (isFemale || ch.hairStyle === 'long') {
    const crownGeo = trackGeo(new THREE.SphereGeometry(0.148, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62));
    crownGeo.scale(1.08, 1.12, 1.02);
    const crown = new THREE.Mesh(crownGeo, hairMat);
    crown.position.set(-0.015, 0.16, 0);
    headPivot.add(crown);

    hairTailPivot = new THREE.Group();
    hairTailPivot.position.set(-0.135, 0.18, 0);
    const tailGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.026, 0.28, 10));
    const tail = new THREE.Mesh(tailGeo, hairMat);
    tail.position.set(-0.05, -0.12, 0);
    tail.rotation.z = -0.32;
    tail.castShadow = true;
    const hairTie = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.048, 0.012, 6, 12)), accentMat);
    hairTie.position.set(-0.01, -0.01, 0);
    hairTie.rotation.y = Math.PI / 2;
    hairTailPivot.add(tail, hairTie);
    headPivot.add(hairTailPivot);
  } else if (ch.hairStyle === 'curly') {
    const baseHairGeo = trackGeo(new THREE.SphereGeometry(0.146, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const baseHair = new THREE.Mesh(baseHairGeo, hairMat);
    baseHair.position.set(-0.01, 0.17, 0);
    headPivot.add(baseHair);
    const puffGeo = trackGeo(new THREE.SphereGeometry(0.055, 8, 8));
    const offsets: Array<[number, number, number]> = [
      [0.05, 0.27, 0],
      [-0.04, 0.28, 0.05],
      [-0.04, 0.28, -0.05],
      [0.01, 0.25, 0.09],
      [0.01, 0.25, -0.09],
    ];
    for (const [ox, oy, oz] of offsets) {
      const puff = new THREE.Mesh(puffGeo, hairMat);
      puff.position.set(ox, oy, oz);
      headPivot.add(puff);
    }
  } else {
    const fadeGeo = trackGeo(new THREE.SphereGeometry(0.144, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));
    fadeGeo.scale(1.06, 1.08, 0.99);
    const fade = new THREE.Mesh(fadeGeo, hairMat);
    fade.position.set(-0.01, 0.175, 0);
    headPivot.add(fade);
  }

  // Gaming Headset + glowing earcups + curved boom mic
  const band = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.155, 0.018, 8, 18, Math.PI)), leatherMat);
  band.rotation.y = Math.PI / 2;
  band.position.set(-0.01, 0.155, 0);
  headPivot.add(band);

  const cupGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.036, 12));
  cupGeo.rotateX(Math.PI / 2);
  const cupL = new THREE.Mesh(cupGeo, leatherMat);
  cupL.position.set(0, 0.145, 0.142);
  const cupR = new THREE.Mesh(cupGeo, leatherMat);
  cupR.position.set(0, 0.145, -0.142);
  const ledGeo = trackGeo(new THREE.TorusGeometry(0.034, 0.008, 6, 14));
  const ledL = new THREE.Mesh(ledGeo, accentMat);
  ledL.position.set(0, 0.145, 0.162);
  const ledR = new THREE.Mesh(ledGeo, accentMat);
  ledR.position.set(0, 0.145, -0.162);
  headPivot.add(cupL, cupR, ledL, ledR);

  const boom = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.19, 6)), leatherMat);
  boom.rotation.z = Math.PI / 2 - 0.18;
  boom.position.set(0.08, 0.085, 0.135);
  headPivot.add(boom);

  const micTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.024, 10, 10)), micTipMat);
  micTip.position.set(0.175, 0.068, 0.125);
  headPivot.add(micTip);

  // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
  const upperArmGeo = trackGeo(new THREE.CylinderGeometry(0.058, 0.048, 0.25, 10));
  const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.036, 0.24, 10));
  const shoulderCapGeo = trackGeo(new THREE.SphereGeometry(0.066, 10, 8));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.042, 8, 8));
  handGeo.scale(1.15, 0.85, 0.82);

  const makeArm = (side: 1 | -1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.42, side * 0.255);
    const cap = new THREE.Mesh(shoulderCapGeo, secondaryMat);
    cap.castShadow = true;
    const upper = new THREE.Mesh(upperArmGeo, hoodieMat);
    upper.position.set(0, -0.125, 0);
    upper.castShadow = true;
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.245, 0);
    const forearm = new THREE.Mesh(forearmGeo, hoodieMat);
    forearm.position.set(0, -0.115, 0);
    forearm.castShadow = true;
    const cuff = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.038, 0.04, 8)), secondaryMat);
    cuff.position.set(0, -0.215, 0);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0.008, -0.255, 0);
    elbow.add(forearm, cuff, hand);
    shoulder.add(cap, upper, elbow);
    spinePivot.add(shoulder);
    return { shoulder, elbow };
  };

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Weapon mount attached to right chest/shoulder (+Z) pointing along local +X (forward)
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.3, 0.36, 0.29);
  spinePivot.add(weaponPivot);

  // Articulated Legs (Hip -> Cargo Thigh -> Knee + Pad -> Shin -> Athletic Sneaker)
  const thighGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.068, 0.4, 12));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.046, 0.39, 12));
  const kneePadGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.11, 0.1));
  const shoeUpperGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.085, 0.135));
  const soleGeo = trackGeo(new THREE.BoxGeometry(0.265, 0.042, 0.148));
  const heelTabGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.075, 0.085));

  const makeLeg = (side: 1 | -1) => {
    const hip = new THREE.Group();
    hip.position.set(0, -0.04, side * 0.105);
    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.set(0, -0.19, 0);
    thigh.castShadow = true;
    const pocket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.11, 0.03)), padMat);
    pocket.position.set(0, -0.17, side * 0.075);
    const knee = new THREE.Group();
    knee.position.set(0, -0.39, 0);
    const pad = new THREE.Mesh(kneePadGeo, padMat);
    pad.position.set(0.055, 0.01, 0);
    const shin = new THREE.Mesh(shinGeo, pantsMat);
    shin.position.set(0, -0.19, 0);
    shin.castShadow = true;
    // Athletic sneaker
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0.045, -0.39, 0);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(0, -0.032, 0);
    const upper = new THREE.Mesh(shoeUpperGeo, shoeUpperMat);
    upper.position.set(-0.005, 0.025, 0);
    upper.castShadow = true;
    const heel = new THREE.Mesh(heelTabGeo, accentMat);
    heel.position.set(-0.115, 0.055, 0);
    shoeGroup.add(sole, upper, heel);
    knee.add(pad, shin, shoeGroup);
    hip.add(thigh, pocket, knee);
    pelvisPivot.add(hip);
    return { hip, knee };
  };

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // Soft radial contact shadow decal grounded directly beneath runner feet
  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.15, 0.85)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.018;
  group.add(contactShadow);

  // Subtle floor ring for quick co-op squad readability
  const auraRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.32, 0.37, 24)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: isLocal ? 0x38bdf8 : ch.accentColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isLocal ? 0.38 : 0.32,
        depthWrite: false,
      })
    )
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.024;
  group.add(auraRing);

  // Bright coral-orange lock ring visible beneath a friend within Push range
  const targetLockRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.56, 0.72, 28)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff5a3c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    )
  );
  targetLockRing.rotation.x = -Math.PI / 2;
  targetLockRing.position.y = 0.036;
  targetLockRing.visible = false;
  group.add(targetLockRing);

  return {
    group,
    bodyPivot,
    rollPivot,
    pelvisPivot,
    spinePivot,
    headPivot,
    hoodFlapPivot,
    hairTailPivot,
    hipL: legL.hip,
    hipR: legR.hip,
    kneeL: legL.knee,
    kneeR: legR.knee,
    shoulderL: armL.shoulder,
    shoulderR: armR.shoulder,
    elbowL: armL.elbow,
    elbowR: armR.elbow,
    weaponPivot,
    micTipMat,
    contactShadow,
    auraRing,
    targetLockRing,
    characterId,
    gender,
    hasWeapon: false, // set by caller when a weapon mesh is attached
    animPhase: 0,
    rollProgress: 0,
    prevFacing: 1,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Toggles & pulses the coral target-lock ring under a pushable friend. */
export function setRunnerTargetLock(rig: RunnerRig, locked: boolean, time: number): void {
  rig.targetLockRing.visible = locked;
  if (locked) {
    const pulse = 1 + Math.sin(time * 9) * 0.08;
    rig.targetLockRing.scale.setScalar(pulse);
    (rig.targetLockRing.material as THREE.MeshBasicMaterial).opacity =
      0.78 + Math.sin(time * 9) * 0.16;
  }
}

/** Builds a crisp floating player name sprite positioned above a remote runner's head. */
export function buildRunnerNameLabel(
  name: string,
  accentHex: string
): { sprite: THREE.Sprite; dispose: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64);
    const label = (name || 'RUNNER').slice(0, 14).toUpperCase();
    ctx.font = '700 26px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
    const textW = Math.min(220, Math.max(76, ctx.measureText(label).width + 30));
    const x = (256 - textW) / 2;
    ctx.fillStyle = 'rgba(15, 11, 28, 0.84)';
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x, 12, textW, 40, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff9f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.0, 0.5, 1);
  sprite.position.set(0, 2.28, 0);
  sprite.renderOrder = 10;
  return {
    sprite,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

/**
 * Drives smooth skeletal parkour animations: idle breathing, athletic sprint,
 * air tuck/reach, wall-slide brace, vault hurdle, dash burst, landing roll,
 * plus secondary motion for hoodie flap and ponytail.
 */
const _recoilQ = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);

export function animateRunnerRig(rig: RunnerRig, a: RunnerAnimInput, dt: number): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const is3D = a.yaw !== undefined;
  const horizSpeed = is3D ? Math.hypot(a.vx, a.vz ?? 0) : Math.abs(a.vx);
  const speedRatio = Math.min(1, is3D ? horizSpeed / 7.4 : horizSpeed / 360);

  // External FBX/GLB character: AnimationMixer clips instead of procedural joints
  if (rig.extMixer && rig.extClips) {
    const extTargetYaw = is3D ? (a.yaw as number) : a.facing === 1 ? Math.PI / 2 : -Math.PI / 2;
    const extDelta = shortestAngleDelta(rig.group.rotation.y, extTargetYaw);
    rig.group.rotation.y += extDelta * (1 - Math.exp(-20 * safeDt));

    let clipKey = 'idle';
    let timeScale = 1;
    const st = a.animState;
    if (st === 'knockdown' || (a.knockdownTimer ?? 0) > 0) clipKey = 'death';
    else if (st === 'prone') clipKey = 'prone';
    else if (st === 'shoot' || (a.shootTimer ?? 0) > 0) clipKey = a.prone ? 'prone' : 'shoot';
    else if (a.ads && !a.prone && st !== 'crouch' && speedRatio < 0.45) { clipKey = 'shoot'; timeScale = 0.3; }
    else if (a.heroPose && rig.hasWeapon) { clipKey = 'shoot'; timeScale = 0; }
    else if (st === 'crouch') clipKey = 'crouch';
    else if (st === 'jump' || st === 'fall') clipKey = 'jump';
    else if (speedRatio > 0.06) {
      clipKey = 'run';
      timeScale = 0.65 + speedRatio * 0.55;
    }
    const fallbacks: Record<string, string[]> = {
      death: ['idle'],
      shoot: ['run', 'idle'],
      crouch: ['idle'],
      prone: ['crouch', 'idle'],
      jump: ['fall', 'idle'],
      run: ['idle'],
    };
    if (!rig.extClips.has(clipKey)) {
      for (const fb of fallbacks[clipKey] ?? []) {
        if (rig.extClips.has(fb)) {
          clipKey = fb;
          break;
        }
      }
    }
    if (a.heroPose && clipKey === 'run') clipKey = 'idle';
    const clip = rig.extClips.get(clipKey);
    if (clip) {
      const action = rig.extMixer.clipAction(clip);
      if (clipKey === 'death' || clipKey === 'prone') {
        // Prone clip = drop-to-ground transition + hold: play once, freeze lying aimed
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      if (rig.extCurrent !== clipKey) {
        const prev = rig.extCurrent ? rig.extClips.get(rig.extCurrent) : undefined;
        action.reset();
        action.setEffectiveWeight(1);
        action.setEffectiveTimeScale(timeScale);
        action.play();
        if (prev) rig.extMixer.clipAction(prev).crossFadeTo(action, 0.18, false);
        // Lobby hero: freeze mid-aim pose so the character stands still holding the weapon two-handed
        if (a.heroPose && clipKey === 'shoot') action.time = clip.duration * 0.4;
        rig.extCurrent = clipKey;
      } else {
        action.setEffectiveTimeScale(timeScale);
      }
    }
    rig.extMixer.update(safeDt);
    // Weapon recoil punch on the hand pivot while shooting (around the
    // stored grip orientation — never overwrite it with raw euler angles)
    const baseQuat = rig.weaponPivot.userData.baseQuat as THREE.Quaternion | undefined;
    if (baseQuat) {
      const stLeft = a.shootTimer ?? 0;
      if (stLeft > 0) {
        const phase = Math.max(0, Math.min(1, 1 - stLeft / 0.14));
        _recoilQ.setFromAxisAngle(_zAxis, Math.sin(phase * Math.PI) * 0.16);
        rig.weaponPivot.quaternion.copy(baseQuat).multiply(_recoilQ);
      } else {
        rig.weaponPivot.quaternion.copy(baseQuat);
      }
    }
    return;
  }

  // Face direction smoothly with shortest-angle wrapping so 360° turning never spins
  // Local runner forward axis is +X; forwardFromYaw(yaw) = (sin yaw, 0, cos yaw) -> rotY = yaw - PI/2
  const targetYaw = is3D ? (a.yaw as number) - Math.PI / 2 : a.facing === 1 ? 0 : Math.PI;
  const yawDelta = shortestAngleDelta(rig.bodyPivot.rotation.y, targetYaw);
  rig.bodyPivot.rotation.y += yawDelta * (1 - Math.exp(-20 * safeDt));
  rig.bodyPivot.scale.set(a.scaleX, a.scaleY, 1);

  // Voice mic tip glow reactivity
  const speaking = a.speakingLevel > 0.14;
  rig.micTipMat.color.setHex(speaking ? 0x38bdf8 : 0xfbbf24);
  rig.micTipMat.emissive.setHex(speaking ? 0x38bdf8 : 0xf59e0b);
  rig.micTipMat.emissiveIntensity = speaking ? 2.1 : 0.7;

  // Target joint angles
  let rollZ = 0;
  let spineYaw = 0;
  let wPosX = 0.32;
  let wPosY = 0.37;
  let wPosZ = 0.29;
  let wRotZ = 0;
  let wRotY = 0;
  let rollPosY = 0.92;
  let pelvisY = 0.02;
  let spineLean = 0;
  let hipL = 0;
  let hipR = 0;
  let kneeL = 0;
  let kneeR = 0;
  let shL = 0;
  let shR = 0;
  let elL = 0.25;
  let elR = 0.25;
  let headPitch = 0;
  let hoodFlap = 0.12;
  let tailSwing = -0.15;

  const isKnocked = a.animState === 'knockdown' || (a.knockdownTimer ?? 0) > 0;
  const isGetup = a.animState === 'getup' || (a.getupTimer ?? 0) > 0;
  const isPushing = a.animState === 'push' || (a.pushTimer ?? 0) > 0;
  const rising = is3D ? a.vy >= 0 : a.vy < 0;

  const isCrouching = a.animState === 'crouch';
  const isProne = a.animState === 'prone' || a.prone === true;
  const isShooting = a.animState === 'shoot';

  if (a.heroPose) {
    // Confident athletic overlook stance on the start screen
    const breathe = Math.sin(a.time * 2.1);
    pelvisY = 0.02 + breathe * 0.014;
    spineLean = -0.06 + breathe * 0.02;
    hipL = 0.16;
    hipR = -0.18;
    kneeL = -0.16;
    kneeR = -0.08;
    shL = -0.18 + breathe * 0.04;
    shR = 0.24 - breathe * 0.04;
    elL = 0.55;
    elR = 0.42;
    headPitch = -0.06 + breathe * 0.02;
    hoodFlap = 0.16 + Math.sin(a.time * 3.1) * 0.08;
    tailSwing = -0.25 + Math.sin(a.time * 2.8) * 0.16;
  } else if (isKnocked) {
    // Dramatic fall flat onto back on the rooftop with splayed arms/legs
    const twitch = Math.sin(a.time * 16) * 0.06;
    rollZ = Math.PI * 0.52;
    rollPosY = 0.24;
    pelvisY = -0.02;
    spineLean = 0.12 + twitch;
    hipL = 0.26 + twitch;
    hipR = -0.14 - twitch;
    kneeL = -0.35;
    kneeR = -0.18;
    shL = 1.9 + twitch;
    shR = 1.45 - twitch;
    elL = 0.35;
    elR = 0.6;
    headPitch = 0.22;
    hoodFlap = 0.65;
    tailSwing = 0.5;
  } else if (isGetup) {
    // Smooth recovery from lying flat back to standing athletic stance
    const p = 1 - Math.max(0, Math.min(1, (a.getupTimer ?? 0) / GETUP_DURATION_3D));
    const ease = 1 - Math.pow(1 - p, 2);
    rollZ = Math.PI * 0.52 * (1 - ease);
    rollPosY = 0.24 + (0.92 - 0.24) * ease;
    pelvisY = -0.1 * Math.sin(p * Math.PI);
    spineLean = -0.45 * (1 - ease);
    hipL = 0.6 * (1 - ease);
    hipR = -0.2 * (1 - ease);
    kneeL = -0.8 * (1 - ease);
    kneeR = -0.35 * (1 - ease);
    shL = 1.15 * (1 - ease);
    shR = 0.85 * (1 - ease);
    elL = 0.6;
    elR = 0.55;
    headPitch = 0.18 * (1 - ease);
    hoodFlap = 0.32 * (1 - ease) + 0.12;
    tailSwing = -0.15;
  } else if (isPushing) {
    // Two-handed athletic shove lunge (aggressive forward lean + extended palms)
    const p = 1 - Math.max(0, Math.min(1, (a.pushTimer ?? 0) / PUSH_ANIM_DURATION_3D));
    const thrust = Math.sin(Math.min(1, p * 1.4) * Math.PI);
    spineLean = -0.34 - thrust * 0.2;
    pelvisY = -0.05;
    hipL = 0.58;
    hipR = -0.68;
    kneeL = -0.42;
    kneeR = -0.22;
    shL = 1.35 + thrust * 0.42;
    shR = 1.28 + thrust * 0.42;
    elL = 0.18 * (1 - thrust) + 0.08;
    elR = 0.18 * (1 - thrust) + 0.08;
    headPitch = 0.28;
    hoodFlap = 0.48 + thrust * 0.25;
    tailSwing = -0.45;
  } else if (a.rollTimer > 0) {
    // Smooth 360° forward shoulder landing roll
    const p = 1 - Math.max(0, Math.min(1, a.rollTimer / 0.34));
    rollZ = -p * Math.PI * 2;
    pelvisY = -0.24 * Math.sin(p * Math.PI);
    spineLean = -0.65;
    hipL = 1.25;
    hipR = 1.15;
    kneeL = -1.65;
    kneeR = -1.55;
    shL = 0.9;
    shR = 0.9;
    elL = 1.15;
    elR = 1.15;
    headPitch = -0.5;
    hoodFlap = 0.85;
    tailSwing = -0.9;
  } else if (a.dashTimer > 0) {
    // Aggressive horizontal parkour dash burst
    spineLean = -0.58;
    pelvisY = -0.04;
    hipL = -0.75;
    hipR = 0.95;
    kneeL = -0.55;
    kneeR = -1.1;
    shL = 1.1;
    shR = -1.15;
    elL = 0.9;
    elR = 0.65;
    headPitch = 0.42;
    hoodFlap = 0.72 + Math.sin(a.time * 28) * 0.12;
    tailSwing = -0.88 + Math.sin(a.time * 30) * 0.1;
  } else if (a.vaultTimer > 0) {
    // Dynamic hurdle vault tuck
    spineLean = -0.46;
    pelvisY = 0.16;
    hipL = 1.05;
    hipR = 0.75;
    kneeL = -1.35;
    kneeR = -1.05;
    shL = 1.25;
    shR = 1.05;
    elL = 0.35;
    elR = 0.45;
    headPitch = 0.25;
    hoodFlap = 0.55;
    tailSwing = -0.6;
  } else if (a.wallSlideSide !== 0) {
    // Braced wall-slide with reach hand
    spineLean = 0.14;
    pelvisY = -0.06;
    hipL = 0.42;
    hipR = -0.25;
    kneeL = -0.85;
    kneeR = -0.55;
    shL = 1.35;
    shR = -0.4;
    elL = 0.25;
    elR = 0.75;
    headPitch = -0.18;
    hoodFlap = 0.48;
    tailSwing = 0.42;
  } else if (!a.onGround) {
    // Crisp airborne parkour pose (launch reach vs fall brace)
    spineLean = rising ? -0.28 : 0.14;
    pelvisY = rising ? 0.05 : -0.02;
    hipL = rising ? 0.95 : 0.5;
    hipR = rising ? -0.6 : -0.58;
    kneeL = rising ? -1.25 : -0.8;
    kneeR = rising ? -0.5 : -0.4;
    shL = rising ? 1.15 : -0.55;
    shR = rising ? -0.7 : 0.85;
    elL = rising ? 0.8 : 0.35;
    elR = rising ? 0.55 : 0.4;
    headPitch = rising ? -0.1 : 0.12;
    hoodFlap = rising ? 0.35 : 0.78;
    tailSwing = rising ? -0.15 : 0.48;
  } else if (isProne) {
    // Flat on stomach, gun forward (FF prone) — body pitched down, head raised
    const crawl = speedRatio > 0.03 ? Math.sin(a.runCycle * 1.7) : Math.sin(a.time * 2.0) * 0.03;
    rollZ = -1.34;
    rollPosY = 0.3;
    pelvisY = 0;
    spineLean = -0.16;
    hipL = 0.06 + crawl * 0.16;
    hipR = -0.04 - crawl * 0.16;
    kneeL = -0.14 - Math.abs(crawl) * 0.12;
    kneeR = -0.14 - Math.abs(crawl) * 0.12;
    shL = 1.42;
    shR = 1.3;
    elL = 0.38;
    elR = 0.3;
    headPitch = 1.06;
    hoodFlap = 0.14;
    tailSwing = 0.12;
  } else if (isCrouching) {
    // Low tactical crouch behind crates/cars
    const c = a.runCycle;
    const step = speedRatio > 0.08 ? Math.sin(c * 1.1) * 0.28 : 0;
    rollPosY = 0.62;
    pelvisY = -0.08;
    spineLean = -0.28;
    hipL = 0.92 + step;
    hipR = 0.74 - step;
    kneeL = -1.25 - Math.abs(step) * 0.12;
    kneeR = -1.15 - Math.abs(step) * 0.12;
    shL = 1.05;
    shR = 1.25;
    elL = 0.65;
    elR = 0.38;
    headPitch = 0.26;
    hoodFlap = 0.22;
    tailSwing = -0.28;
  } else if (speedRatio > 0.06) {
    // Athletic full-stride sprint cycle
    const c = a.runCycle;
    const stride = Math.sin(c);
    const bounce = Math.abs(Math.cos(c));
    pelvisY = -0.04 + bounce * 0.11 * speedRatio;
    rollZ = stride * 0.045 * speedRatio;
    spineLean = -0.18 - speedRatio * 0.36;
    spineYaw = stride * 0.16 * speedRatio;
    hipL = stride * 0.92 * speedRatio;
    hipR = -stride * 0.92 * speedRatio;
    kneeL = -Math.max(0.08, -stride * 1.15) * speedRatio - 0.12;
    kneeR = -Math.max(0.08, stride * 1.15) * speedRatio - 0.12;
    shL = -stride * 1.15 * speedRatio - 0.05;
    shR = stride * 1.15 * speedRatio - 0.05;
    elL = 0.95 + Math.max(0, -stride) * 0.5;
    elR = 0.95 + Math.max(0, stride) * 0.5;
    headPitch = 0.05 * speedRatio;
    hoodFlap = 0.24 + speedRatio * 0.4 + bounce * 0.14;
    tailSwing = -0.25 - speedRatio * 0.5 + stride * 0.2;
  } else {
    // Natural standing idle breathing
    const breathe = Math.sin(a.time * 2.4);
    pelvisY = 0.01 + breathe * 0.012;
    spineLean = -0.02 + breathe * 0.018;
    hipL = 0.05;
    hipR = -0.06;
    kneeL = -0.06;
    kneeR = -0.04;
    shL = -0.05 + breathe * 0.03;
    shR = 0.05 - breathe * 0.03;
    elL = 0.24;
    elR = 0.24;
    headPitch = breathe * 0.02;
    hoodFlap = 0.1;
    tailSwing = -0.12 + Math.sin(a.time * 2.2) * 0.06;
  }

  // Weapon handling like Free Fire: raised aim pose only when ADS/shooting,
  // diagonal gun carry across the body while sprinting, relaxed ready
  // carry otherwise. Pivot damps toward the pose so switches never pop.
  if (rig.hasWeapon && !isKnocked && !isGetup && !isPushing) {
    const aiming = !!a.ads || isShooting || (a.shootTimer ?? 0) > 0;
    const sprinting = speedRatio > 0.5 && a.onGround && !aiming;
    const movingOrAir = speedRatio > 0.06 || !a.onGround;
    // Recoil punch: sharp kick out-and-back on every shot
    const st = a.shootTimer ?? 0;
    const phase = st > 0 ? Math.max(0, Math.min(1, 1 - st / 0.14)) : 0;
    const recoil = phase > 0 ? Math.sin(phase * Math.PI) : isShooting ? 0.25 : 0;
    if (aiming) {
      const kick = recoil * 0.13;
      shR = 1.38 + kick;
      elR = 0.24 - recoil * 0.06;
      shL = 1.16 + kick * 0.5;
      elL = 0.72;
      wPosX = 0.32 - recoil * 0.085;
      wPosY = 0.37 + recoil * 0.035;
      wPosZ = 0.29;
      wRotZ = recoil * 0.16;
      wRotY = 0;
    } else if (a.heroPose) {
      // Lobby hero: confident two-handed ready carry, muzzle down-forward
      const breathe = Math.sin(a.time * 2.1);
      shR = 1.18 + breathe * 0.02;
      elR = 0.32;
      shL = 1.02 + breathe * 0.02;
      elL = 0.68;
      wPosX = 0.3;
      wPosY = 0.34 + breathe * 0.008;
      wPosZ = 0.3;
      wRotZ = 0.2;
      wRotY = -0.16;
    } else if (sprinting) {
      // Diagonal carry across the chest with a loose stride swing
      const swing = Math.sin(a.runCycle);
      shR = 0.62 + swing * 0.08;
      elR = 0.55;
      shL = 0.4 + swing * 0.1;
      elL = 0.95;
      wPosX = 0.2;
      wPosY = 0.2 + Math.abs(Math.cos(a.runCycle)) * 0.02;
      wPosZ = 0.3;
      wRotZ = 0.55;
      wRotY = -0.5;
    } else if (movingOrAir) {
      shR = 0.85;
      elR = 0.4;
      shL = 0.7;
      elL = 0.85;
      wPosX = 0.26;
      wPosY = 0.28;
      wPosZ = 0.29;
      wRotZ = 0.3;
      wRotY = -0.25;
    } else {
      // Idle ready carry: gun lowered, muzzle down-forward
      shR = 0.5;
      elR = 0.35;
      shL = 0.32;
      elL = 0.8;
      wPosX = 0.22;
      wPosY = 0.24;
      wPosZ = 0.29;
      wRotZ = 0.42;
      wRotY = -0.35;
    }
    if (isProne) wRotZ += 1.3; // body pitched flat: bring the gun back to horizontal
    rig.weaponPivot.position.x = THREE.MathUtils.damp(rig.weaponPivot.position.x, wPosX, 16, safeDt);
    rig.weaponPivot.position.y = THREE.MathUtils.damp(rig.weaponPivot.position.y, wPosY, 16, safeDt);
    rig.weaponPivot.position.z = THREE.MathUtils.damp(rig.weaponPivot.position.z, wPosZ, 16, safeDt);
    rig.weaponPivot.rotation.z = THREE.MathUtils.damp(rig.weaponPivot.rotation.z, wRotZ, 16, safeDt);
    rig.weaponPivot.rotation.y = THREE.MathUtils.damp(rig.weaponPivot.rotation.y, wRotY, 16, safeDt);
  } else {
    rig.weaponPivot.rotation.z = 0;
    rig.weaponPivot.rotation.y = 0;
  }

  // Apply directly for landing roll so 360° never rewinds awkwardly; damp everything else
  if (a.rollTimer > 0) {
    rig.rollPivot.rotation.z = rollZ;
  } else {
    rig.rollPivot.rotation.z = THREE.MathUtils.damp(rig.rollPivot.rotation.z, rollZ, isKnocked ? 18 : 14, safeDt);
  }
  rig.rollPivot.position.y = THREE.MathUtils.damp(rig.rollPivot.position.y, rollPosY, isKnocked ? 18 : 12, safeDt);

  const damp = isPushing ? 22 : isKnocked ? 18 : 14;
  rig.pelvisPivot.position.y = THREE.MathUtils.damp(rig.pelvisPivot.position.y, pelvisY, damp, safeDt);
  rig.spinePivot.rotation.z = THREE.MathUtils.damp(rig.spinePivot.rotation.z, spineLean, damp, safeDt);
  rig.spinePivot.rotation.y = THREE.MathUtils.damp(rig.spinePivot.rotation.y, spineYaw, damp, safeDt);
  rig.headPivot.rotation.z = THREE.MathUtils.damp(rig.headPivot.rotation.z, headPitch, damp, safeDt);
  const headYaw = a.heroPose ? 0.22 + Math.sin(a.time * 0.85) * 0.08 : -spineYaw * 0.72;
  rig.headPivot.rotation.y = THREE.MathUtils.damp(rig.headPivot.rotation.y, headYaw, 6, safeDt);
  rig.hipL.rotation.z = THREE.MathUtils.damp(rig.hipL.rotation.z, hipL, damp, safeDt);
  rig.hipR.rotation.z = THREE.MathUtils.damp(rig.hipR.rotation.z, hipR, damp, safeDt);
  rig.kneeL.rotation.z = THREE.MathUtils.damp(rig.kneeL.rotation.z, kneeL, damp, safeDt);
  rig.kneeR.rotation.z = THREE.MathUtils.damp(rig.kneeR.rotation.z, kneeR, damp, safeDt);
  rig.shoulderL.rotation.z = THREE.MathUtils.damp(rig.shoulderL.rotation.z, shL, damp, safeDt);
  rig.shoulderR.rotation.z = THREE.MathUtils.damp(rig.shoulderR.rotation.z, shR, damp, safeDt);
  rig.elbowL.rotation.z = THREE.MathUtils.damp(rig.elbowL.rotation.z, elL, damp, safeDt);
  rig.elbowR.rotation.z = THREE.MathUtils.damp(rig.elbowR.rotation.z, elR, damp, safeDt);
  rig.hoodFlapPivot.rotation.z = THREE.MathUtils.damp(rig.hoodFlapPivot.rotation.z, hoodFlap, 11, safeDt);
  if (rig.hairTailPivot) {
    rig.hairTailPivot.rotation.z = THREE.MathUtils.damp(rig.hairTailPivot.rotation.z, tailSwing, 10, safeDt);
  }

  // Contact shadow widens slightly when lying flat, shrinks while airborne
  const csScale = isKnocked ? 1.45 : a.onGround ? 1 : 0.65;
  rig.contactShadow.scale.setScalar(csScale);
  (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = isKnocked ? 0.55 : a.onGround ? 0.68 : 0.25;
}

// ---------- Stylized-Realistic Moroccan Architecture & Props ----------

export function buildPlatformMesh(
  p: Platform,
  worldHeight: number,
  textures: GameTextureSet,
  propDensity: 'low' | 'medium' | 'high' = 'high'
): { group: THREE.Group; coreMat: THREE.MeshStandardMaterial; disposables: Array<THREE.BufferGeometry | THREE.Material> } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const track = <T extends THREE.BufferGeometry | THREE.Material>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const w = p.w * WORLD_SCALE;
  const h = p.h * WORLD_SCALE;
  const depth = p.style === 'awning' ? 3.2 : p.style === 'bridge' ? 3.4 : p.solidWall ? 4.0 : 4.8;
  const isDetailMid = propDensity === 'medium' || propDensity === 'high';
  const isDetailHigh = propDensity === 'high';

  const baseColor = new THREE.Color(p.color || '#c98863');
  const coreMat = track(
    new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: p.style === 'neon' || p.style === 'bridge' ? 0.42 : 0.86,
      metalness: p.style === 'bridge' ? 0.58 : p.style === 'neon' ? 0.28 : 0.04,
      transparent: Boolean(p.vanish),
      opacity: 1,
    })
  );

  if (p.solidWall) {
    applyPbr(coreMat, textures.wallGrip);
    coreMat.emissive = new THREE.Color(0x0ea5e9);
    coreMat.emissiveIntensity = 0.12;
    coreMat.roughness = 0.7;
  } else if (p.style === 'awning') {
    coreMat.map = textures.awningStripe;
    coreMat.roughness = 0.74;
    if (textures.fabric.normalMap) coreMat.normalMap = textures.fabric.normalMap;
  } else if (p.style === 'bridge') {
    coreMat.map = textures.bridgeDeck;
    if (textures.metal.normalMap) coreMat.normalMap = textures.metal.normalMap;
    coreMat.emissive = new THREE.Color(p.vanish ? 0xf59e0b : 0x38bdf8);
    coreMat.emissiveIntensity = 0.2;
  } else {
    applyPbr(coreMat, textures.plaster);
  }

  // Main structural geometry — curved canopy for awnings, architectural body for buildings
  if (p.style === 'awning') {
    const awningGeo = track(createCurvedAwningGeometry(w, depth));
    const canopy = new THREE.Mesh(awningGeo, coreMat);
    canopy.position.y = Math.max(0, h * 0.1);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    group.add(canopy);

    // Steel support brackets underneath curved awning
    const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.35 }));
    applyPbr(steelMat, textures.metal);
    const strutGeo = track(new THREE.CylinderGeometry(0.03, 0.03, depth * 0.88, 6));
    strutGeo.rotateX(Math.PI / 2);
    const count = w > 5 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const fx = (i / (count - 1) - 0.5) * (w - 0.5);
      const strut = new THREE.Mesh(strutGeo, steelMat);
      strut.position.set(fx, -0.06, 0);
      group.add(strut);
    }
  } else {
    const bodyGeo = track(new THREE.BoxGeometry(w, h, depth));
    const body = new THREE.Mesh(bodyGeo, coreMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
  }

  // Top landing deck / cornice rim (tiled rooftop terrace for stah/balcony, sleek metal edge for moving/vanish)
  const isSpecial = Boolean(p.vanish || p.motion || p.bounceVel || p.solidWall);
  const capColor = p.vanish
    ? 0xfbbf24
    : p.motion
      ? 0x38bdf8
      : p.bounceVel
        ? 0xf43f5e
        : p.solidWall
          ? 0x38bdf8
          : 0xe6cbb2;
  const capMat = track(
    new THREE.MeshStandardMaterial({
      color: capColor,
      emissive: new THREE.Color(isSpecial ? capColor : 0x000000),
      emissiveIntensity: isSpecial ? 0.4 : 0,
      roughness: isSpecial ? 0.34 : 0.82,
      metalness: p.motion || p.solidWall ? 0.45 : 0.04,
    })
  );
  if (!isSpecial && p.style !== 'awning') {
    applyPbr(capMat, textures.rooftopTile);
  }

  const capH = Math.min(0.18, h * 0.42);
  if (p.style !== 'awning') {
    const capGeo = track(new THREE.BoxGeometry(w + 0.14, capH, depth + 0.18));
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = h / 2 - capH / 2 + 0.025;
    cap.receiveShadow = true;
    group.add(cap);
  }

  // Architectural details for regular buildings (parapets, horseshoe arches, window shutters, metal railings)
  if (!p.solidWall && p.style !== 'awning' && p.style !== 'bridge') {
    const darkTrimMat = track(
      new THREE.MeshStandardMaterial({ color: 0x3b2c2a, roughness: 0.78, metalness: 0.08 })
    );
    const steelMat = track(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.38, metalness: 0.72 })
    );
    applyPbr(steelMat, textures.metal);

    // Subtle back parapet wall so rooftop feels enclosed without obstructing the playable lane
    if (w >= 3.2 && !p.motion && !p.vanish) {
      const parapetGeo = track(new THREE.BoxGeometry(w + 0.04, 0.38, 0.24));
      const parapet = new THREE.Mesh(parapetGeo, coreMat);
      parapet.position.set(0, h / 2 + 0.19, -depth / 2 + 0.14);
      parapet.castShadow = true;
      parapet.receiveShadow = true;
      group.add(parapet);

      // Cylindrical steel safety railing mounted behind playable lane
      if (isDetailMid) {
        const railY = h / 2 + 0.62;
        const railZ = -depth / 2 + 0.14;
        const topBarGeo = track(new THREE.CylinderGeometry(0.028, 0.028, w - 0.3, 6));
        topBarGeo.rotateZ(Math.PI / 2);
        const topBar = new THREE.Mesh(topBarGeo, steelMat);
        topBar.position.set(0, railY, railZ);
        group.add(topBar);

        const midBar = new THREE.Mesh(topBarGeo, steelMat);
        midBar.position.set(0, railY - 0.22, railZ);
        group.add(midBar);

        const postGeo = track(new THREE.CylinderGeometry(0.025, 0.025, 0.44, 6));
        const postCount = Math.max(2, Math.min(6, Math.floor(w / 1.8) + 1));
        for (let i = 0; i < postCount; i++) {
          const fx = (i / (postCount - 1) - 0.5) * (w - 0.4);
          const post = new THREE.Mesh(postGeo, steelMat);
          post.position.set(fx, h / 2 + 0.42, railZ);
          group.add(post);
        }
      }
    }

    // Moroccan horseshoe arch windows with sandstone molding, warm lit glass & mashrabiya lattice
    if (isDetailMid && h >= 2.6 && w >= 2.8) {
      const archCount = Math.max(1, Math.min(4, Math.floor(w / 2.6)));
      const archW = Math.min(1.05, (w / archCount) * 0.48);
      const archH = Math.min(1.55, h * 0.42);
      const outerGeo = track(createHorseshoeArchGeometry(archW + 0.14, archH + 0.12, 0.08));
      const innerGeo = track(createHorseshoeArchGeometry(archW * 0.84, archH * 0.86, 0.06));
      const trimMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xe6cbb0,
          roughness: 0.78,
        })
      );
      const glassMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x261d36,
          emissive: new THREE.Color(0xf59e0b),
          emissiveIntensity: 0.36,
          roughness: 0.28,
          metalness: 0.25,
        })
      );
      const frameGeo = track(new THREE.BoxGeometry(archW + 0.28, 0.12, 0.22));
      const barVGeo = track(new THREE.BoxGeometry(0.045, archH * 0.82, 0.04));
      const barHGeo = track(new THREE.BoxGeometry(archW * 0.82, 0.045, 0.04));
      for (let i = 0; i < archCount; i++) {
        const ax = archCount === 1 ? 0 : (i / (archCount - 1) - 0.5) * (w - archW * 2.1);
        const ay = h / 2 - archH * 0.85 - (p.hasNeonSign ? 1.05 : 0.36);
        const outer = new THREE.Mesh(outerGeo, trimMat);
        outer.position.set(ax, ay, depth / 2 + 0.01);
        const inner = new THREE.Mesh(innerGeo, glassMat);
        inner.position.set(ax, ay - 0.02, depth / 2 + 0.045);
        const barV = new THREE.Mesh(barVGeo, darkTrimMat);
        barV.position.set(ax, ay - 0.03, depth / 2 + 0.082);
        const barH = new THREE.Mesh(barHGeo, darkTrimMat);
        barH.position.set(ax, ay - 0.06, depth / 2 + 0.082);
        const sill = new THREE.Mesh(frameGeo, darkTrimMat);
        sill.position.set(ax, ay - archH * 0.5 - 0.04, depth / 2 + 0.06);
        group.add(outer, inner, barV, barH, sill);
      }
    }

    // Angled metal corner brackets on bridges / industrial rooftops
    if (isDetailHigh && w >= 4.2 && !p.motion && !p.vanish) {
      // AC Condenser unit behind playable lane
      const acMat = track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55, metalness: 0.35 }));
      applyPbr(acMat, textures.metal);
      const acBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.54, 0.48)), acMat);
      acBox.position.set(w * 0.32, h / 2 + 0.27, -depth * 0.3);
      acBox.castShadow = true;
      const fanRing = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 12)),
        track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }))
      );
      fanRing.rotation.x = Math.PI / 2;
      fanRing.position.set(w * 0.32 - 0.12, h / 2 + 0.28, -depth * 0.3 + 0.24);
      group.add(acBox, fanRing);
    }
  }

  // High-contrast vertical cyan wall-jump grip rails on solid walls
  if (p.solidWall) {
    const railGeo = track(new THREE.CylinderGeometry(0.065, 0.065, h * 0.96, 8));
    const railMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.9,
        roughness: 0.2,
      })
    );
    const leftRail = new THREE.Mesh(railGeo, railMat);
    leftRail.position.set(-w / 2 - 0.03, 0, depth * 0.35);
    const rightRail = new THREE.Mesh(railGeo, railMat);
    rightRail.position.set(w / 2 + 0.03, 0, depth * 0.35);
    const leftRailB = new THREE.Mesh(railGeo, railMat);
    leftRailB.position.set(-w / 2 - 0.03, 0, -depth * 0.35);
    const rightRailB = new THREE.Mesh(railGeo, railMat);
    rightRailB.position.set(w / 2 + 0.03, 0, -depth * 0.35);
    group.add(leftRail, rightRail, leftRailB, rightRailB);
  }

  // Curved steel truss underneath industrial sky bridges
  if (p.style === 'bridge' && isDetailMid) {
    const trussMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.35 }));
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.96, 0.14, depth * 0.85)), trussMat);
    beam.position.y = -h / 2 - 0.07;
    group.add(beam);
  }

  // ---- Rich Rooftop Props (placed cleanly behind playable lane z <= -1.2) ----
  if (p.hasDish) {
    const dishMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.42 }));
    applyPbr(dishMat, textures.metal);
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.038, 0.048, 0.85, 8)), dishMat);
    pole.position.set(w * 0.24, h / 2 + 0.42, -depth * 0.33);
    const dish = new THREE.Mesh(track(createDishGeometry()), dishMat);
    dish.position.set(w * 0.24, h / 2 + 0.88, -depth * 0.33);
    dish.rotation.z = -0.68;
    dish.rotation.y = 0.35;
    dish.castShadow = true;
    const arm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6)), dishMat);
    arm.position.set(w * 0.24 + 0.16, h / 2 + 0.98, -depth * 0.33);
    arm.rotation.z = -1.1;
    group.add(pole, dish, arm);
  }

  if (p.hasPlant) {
    const potMat = track(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 }));
    const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.62, side: THREE.DoubleSide }));
    const px = -w * 0.28;
    const pz = -depth * 0.32;
    const pot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.13, 0.32, 10)), potMat);
    pot.position.set(px, h / 2 + 0.16, pz);
    pot.castShadow = true;
    group.add(pot);
    const frondGeo = track(new THREE.ConeGeometry(0.11, 0.56, 5));
    frondGeo.scale(1, 1, 0.22);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(frondGeo, leafMat);
      frond.position.set(px + Math.cos(ang) * 0.12, h / 2 + 0.48, pz + Math.sin(ang) * 0.12);
      frond.rotation.z = -Math.cos(ang) * 0.62;
      frond.rotation.x = Math.sin(ang) * 0.62;
      group.add(frond);
    }
  }

  // Tall rooftop antenna + water tank on wide detailed platforms
  if (isDetailHigh && !p.motion && !p.vanish && !p.solidWall && p.style !== 'awning' && w >= 5.5) {
    const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.36 }));
    const tankMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.45, roughness: 0.52 }));
    applyPbr(tankMat, textures.metal);
    const tx = -w * 0.36;
    const tz = -depth * 0.32;
    // Steel tripod legs
    const legGeo = track(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6));
    for (const [ox, oz] of [[-0.22, -0.22], [0.22, -0.22], [0.22, 0.22], [-0.22, 0.22]]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(tx + ox, h / 2 + 0.35, tz + oz);
      group.add(leg);
    }
    const tank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.36, 0.36, 0.72, 14)), tankMat);
    tank.position.set(tx, h / 2 + 1.0, tz);
    tank.castShadow = true;
    const capDome = new THREE.Mesh(track(new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)), tankMat);
    capDome.position.set(tx, h / 2 + 1.36, tz);
    group.add(tank, capDome);

    // Radio mast antenna with aviation beacon
    const mastX = w * 0.38;
    const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.045, 2.2, 6)), steelMat);
    mast.position.set(mastX, h / 2 + 1.1, -depth * 0.36);
    const tip = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.055, 8, 8)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0xf43f5e,
          emissive: new THREE.Color(0xf43f5e),
          emissiveIntensity: 1.8,
        })
      )
    );
    tip.position.set(mastX, h / 2 + 2.24, -depth * 0.36);
    group.add(mast, tip);
  }

  if (p.hasNeonSign) {
    const hex = p.hasNeonSign === 'cyan' ? 0x22d3ee : p.hasNeonSign === 'pink' ? 0xfb7185 : 0xfbbf24;
    const frameW = Math.min(1.9, w * 0.56);
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x12131c, metalness: 0.6, roughness: 0.4 }));
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(frameW + 0.18, 0.52, 0.12)), frameMat);
    frame.position.set(0, h / 2 - 0.65, depth / 2 + 0.08);
    const sign = new THREE.Mesh(
      track(new THREE.BoxGeometry(frameW, 0.32, 0.09)),
      track(
        new THREE.MeshBasicMaterial({
          color: hex,
          toneMapped: false,
        })
      )
    );
    sign.position.set(0, h / 2 - 0.65, depth / 2 + 0.16);
    const glowBar = new THREE.Mesh(
      track(new THREE.PlaneGeometry(frameW + 0.55, 0.85)),
      track(
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          toneMapped: false,
        })
      )
    );
    glowBar.position.set(0, h / 2 - 0.65, depth / 2 + 0.215);
    group.add(frame, sign, glowBar);
  }

  if (p.hasLaundry && w >= 4) {
    const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 }));
    const lineMat = track(new THREE.MeshBasicMaterial({ color: 0x181423 }));
    const span = w * 0.66;
    const pz = -depth * 0.34;
    const topY = h / 2 + 1.38;

    const pGeo = track(new THREE.CylinderGeometry(0.03, 0.036, 1.45, 6));
    const leftPole = new THREE.Mesh(pGeo, poleMat);
    leftPole.position.set(-span / 2, h / 2 + 0.72, pz);
    const rightPole = new THREE.Mesh(pGeo, poleMat);
    rightPole.position.set(span / 2, h / 2 + 0.72, pz);
    group.add(leftPole, rightPole);

    const cable = createCatenaryCable(
      new THREE.Vector3(-span / 2, topY, pz),
      new THREE.Vector3(span / 2, topY, pz),
      0.32,
      lineMat,
      0.018
    );
    disposables.push(cable.geometry);
    group.add(cable.mesh);

    const clothColors = [0xfef3c7, 0x38bdf8, 0xf43f5e, 0xf59e0b];
    const clothGeo = track(new THREE.BoxGeometry(0.42, 0.52, 0.03));
    const count = Math.min(4, Math.max(2, Math.floor(span / 1.1)));
    for (let idx = 0; idx < count; idx++) {
      const f = count === 1 ? 0.5 : (idx + 0.5) / count;
      const cx = (f - 0.5) * (span - 0.5);
      const sagAtX = Math.sin(f * Math.PI) * 0.28;
      const cm = track(new THREE.MeshStandardMaterial({ color: clothColors[idx % clothColors.length], roughness: 0.9 }));
      applyPbr(cm, textures.fabric);
      const cloth = new THREE.Mesh(clothGeo, cm);
      cloth.position.set(cx, topY - sagAtX - 0.27, pz);
      cloth.rotation.x = 0.08 + (idx % 2) * 0.06;
      group.add(cloth);
    }
  }

  group.position.set(
    pxToWorldX(p.x + p.w / 2),
    pxToWorldY(p.y + p.h / 2, worldHeight),
    0
  );

  return { group, coreMat, disposables };
}

export function buildHazardZoneMesh(
  hz: HazardZone,
  worldHeight: number,
  textures: GameTextureSet
): { group: THREE.Group; disposables: Array<THREE.BufferGeometry | THREE.Material> } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const w = hz.w * WORLD_SCALE;
  const h = hz.h * WORLD_SCALE;

  const baseGeo = new THREE.BoxGeometry(w, h, 3.0);
  const baseMat = new THREE.MeshStandardMaterial({
    color: hz.kind === 'spikes' ? 0x1e293b : 0xf43f5e,
    emissive: new THREE.Color(hz.kind === 'spikes' ? 0x9f1239 : 0xf43f5e),
    emissiveIntensity: hz.kind === 'spikes' ? 0.45 : 1.05,
    roughness: 0.32,
    metalness: 0.55,
  });
  if (hz.kind === 'static') {
    baseMat.map = textures.hazardStripe;
  } else {
    applyPbr(baseMat, textures.metal);
  }
  disposables.push(baseGeo, baseMat);
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.castShadow = true;
  group.add(base);

  if (hz.kind === 'spikes') {
    const spikeCount = Math.max(2, Math.floor(w / 0.42));
    const spGeo = new THREE.ConeGeometry(0.13, 0.38, 6);
    const spMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: new THREE.Color(0xf43f5e),
      emissiveIntensity: 0.42,
      metalness: 0.85,
      roughness: 0.2,
    });
    disposables.push(spGeo, spMat);
    for (let i = 0; i < spikeCount; i++) {
      const sp = new THREE.Mesh(spGeo, spMat);
      const frac = spikeCount === 1 ? 0.5 : i / (spikeCount - 1);
      sp.position.set((frac - 0.5) * (w - 0.3), h / 2 + 0.14, i % 2 === 0 ? 0.42 : -0.42);
      group.add(sp);
    }
  }

  group.position.set(
    pxToWorldX(hz.x + hz.w / 2),
    pxToWorldY(hz.y + hz.h / 2, worldHeight),
    0
  );
  return { group, disposables };
}

export function buildPatrolHazardMesh(
  h: PatrolHazard,
  worldHeight: number,
  textures: GameTextureSet
): { group: THREE.Group; mat: THREE.MeshStandardMaterial; disposables: Array<THREE.BufferGeometry | THREE.Material> } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const rWorld = h.r * WORLD_SCALE;

  const mat = new THREE.MeshStandardMaterial({
    color: h.kind === 'pulse' ? 0xfbbf24 : 0xf43f5e,
    emissive: new THREE.Color(h.kind === 'pulse' ? 0xf59e0b : 0xf43f5e),
    emissiveIntensity: 1.15,
    metalness: 0.55,
    roughness: 0.22,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.8,
    roughness: 0.3,
  });
  applyPbr(metalMat, textures.metal);
  disposables.push(mat, metalMat);

  if (h.kind === 'spinner') {
    const barLen = h.range * 2 * WORLD_SCALE;
    const hubGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.72, 16);
    hubGeo.rotateX(Math.PI / 2);
    const barGeo = new THREE.BoxGeometry(barLen, 0.2, 0.36);
    const tipGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.42, 12);
    tipGeo.rotateX(Math.PI / 2);
    disposables.push(hubGeo, barGeo, tipGeo);
    const hub = new THREE.Mesh(hubGeo, metalMat);
    const bar = new THREE.Mesh(barGeo, mat);
    const tipL = new THREE.Mesh(tipGeo, metalMat);
    tipL.position.x = -barLen / 2;
    const tipR = new THREE.Mesh(tipGeo, metalMat);
    tipR.position.x = barLen / 2;
    group.add(hub, bar, tipL, tipR);
  } else {
    // Sleek security lantern-drone silhouette
    const coreGeo = new THREE.OctahedronGeometry(rWorld * 0.96, 1);
    const ringGeo = new THREE.TorusGeometry(rWorld * 1.38, 0.055, 8, 22);
    const capGeo = new THREE.ConeGeometry(rWorld * 0.82, rWorld * 0.55, 8);
    disposables.push(coreGeo, ringGeo, capGeo);
    const core = new THREE.Mesh(coreGeo, mat);
    const ring = new THREE.Mesh(ringGeo, metalMat);
    const topCap = new THREE.Mesh(capGeo, metalMat);
    topCap.position.y = rWorld * 1.05;
    group.add(core, ring, topCap);
  }

  group.position.set(pxToWorldX(h.x), pxToWorldY(h.y, worldHeight), 0);
  return { group, mat, disposables };
}

/** Builds a sculpted golden brass Echo Beacon collectible. */
export function buildEchoBeacon(): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
  const ringGeo = new THREE.TorusGeometry(0.49, 0.03, 10, 24);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.35,
    metalness: 0.25,
    roughness: 0.22,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.68,
    metalness: 0.28,
    roughness: 0.28,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  const ringA = new THREE.Mesh(ringGeo, ringMat);
  const ringB = new THREE.Mesh(ringGeo, ringMat);
  ringB.rotation.y = Math.PI / 2;
  group.add(core, ringA, ringB);
  return {
    group,
    dispose: () => {
      coreGeo.dispose();
      ringGeo.dispose();
      coreMat.dispose();
      ringMat.dispose();
    },
  };
}

/**
 * Builds a rich Moroccan Medina skyline cluster featuring flat towers, domes,
 * square minaret spires, setback crowns, rooftop antennas, and sagging cables.
 */
export function buildSkylineCluster(
  worldW3: number,
  palette: LevelPalette,
  textures: GameTextureSet,
  propDensity: 'low' | 'medium' | 'high' = 'high'
): { group: THREE.Group; disposables: Array<THREE.BufferGeometry | THREE.Material> } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const track = <T extends THREE.BufferGeometry | THREE.Material>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const boxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const domeGeo = track(createDomeGeometry(1.0));
  const finialGeo = track(new THREE.CylinderGeometry(0.05, 0.1, 1.1, 6));
  const spireGeo = track(new THREE.ConeGeometry(0.62, 2.2, 4));
  const antennaGeo = track(new THREE.CylinderGeometry(0.03, 0.06, 3.8, 6));

  const farMat = track(
    new THREE.MeshStandardMaterial({
      color: palette.farBuilding,
      map: textures.windowGrid,
      emissive: new THREE.Color(palette.keyHex),
      emissiveMap: textures.windowGrid,
      emissiveIntensity: 0.42,
      roughness: 0.9,
      metalness: 0.06,
    })
  );
  const midMat = track(
    new THREE.MeshStandardMaterial({
      color: palette.midBuilding,
      map: textures.windowGrid,
      emissive: new THREE.Color(palette.keyHex),
      emissiveMap: textures.windowGrid,
      emissiveIntensity: 0.55,
      roughness: 0.85,
      metalness: 0.08,
    })
  );
  const domeMat = track(
    new THREE.MeshStandardMaterial({
      color: palette.midBuilding,
      roughness: 0.72,
      metalness: 0.15,
    })
  );
  applyPbr(domeMat, textures.plaster);
  const brassMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.55, roughness: 0.28 })
  );
  const cableMat = track(new THREE.MeshBasicMaterial({ color: 0x161124 }));

  const bgCount = propDensity === 'low' ? 36 : propDensity === 'medium' ? 54 : 74;
  const maxSpan = Math.max(52, worldW3 + 44);

  // Continuous dusk city floor valley plane so no sky void peeks between buildings
  const valleyGeo = track(new THREE.PlaneGeometry(maxSpan + 120, 120));
  const valleyMat = track(
    new THREE.MeshBasicMaterial({
      color: palette.farBuilding,
    })
  );
  const valley = new THREE.Mesh(valleyGeo, valleyMat);
  valley.rotation.x = -Math.PI / 2;
  valley.position.set(maxSpan / 2 - 20, -10.8, -28);
  group.add(valley);
  const prevMidTop: Array<THREE.Vector3> = [];

  for (let i = 0; i < bgCount; i++) {
    const far = i % 2 === 0;
    const mat = far ? farMat : midMat;
    const bw = 3.8 + (i % 5) * 1.35;
    const bh = far ? 15 + ((i * 7) % 15) : 9 + ((i * 5) % 10);
    const bx = (i / bgCount) * maxSpan - 20;
    const bz = far ? -36 - (i % 3) * 8 : -17 - (i % 3) * 5;
    const topY = bh - 12;

    const tower = new THREE.Mesh(boxGeo, mat);
    tower.scale.set(bw, bh, 4.6);
    tower.position.set(bx, bh / 2 - 12, bz);
    group.add(tower);

    // Architectural roofline variety: Moroccan dome, minaret spire, or setback + antenna
    const styleMod = i % 7;
    if (styleMod === 0) {
      // Classic Moroccan Mosque / Kasbah Dome with brass finial
      const r = Math.min(2.2, bw * 0.34);
      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.scale.setScalar(r);
      dome.position.set(bx, topY - 0.1, bz);
      const finial = new THREE.Mesh(finialGeo, brassMat);
      finial.position.set(bx, topY + r * 1.25 + 0.35, bz);
      group.add(dome, finial);
    } else if (styleMod === 3) {
      // Minaret tower + lantern + pointed cap
      const minW = Math.min(1.6, bw * 0.28);
      const minH = 4.6;
      const shaft = new THREE.Mesh(boxGeo, domeMat);
      shaft.scale.set(minW, minH, minW);
      shaft.position.set(bx, topY + minH / 2, bz);
      const lantern = new THREE.Mesh(boxGeo, brassMat);
      lantern.scale.set(minW * 0.65, 0.9, minW * 0.65);
      lantern.position.set(bx, topY + minH + 0.45, bz);
      const spire = new THREE.Mesh(spireGeo, domeMat);
      spire.scale.setScalar(minW * 0.55);
      spire.position.set(bx, topY + minH + 1.5, bz);
      group.add(shaft, lantern, spire);
    } else if (styleMod === 5 && propDensity !== 'low') {
      // Setback rooftop turret + radio antenna
      const cap = new THREE.Mesh(boxGeo, mat);
      cap.scale.set(bw * 0.56, 2.1, 2.8);
      cap.position.set(bx, topY + 1.0, bz);
      const ant = new THREE.Mesh(antennaGeo, brassMat);
      ant.position.set(bx + bw * 0.14, topY + 3.2, bz);
      group.add(cap, ant);
    }

    if (!far && propDensity === 'high') {
      const anchor = new THREE.Vector3(bx, topY - 0.6, bz + 1.5);
      const prev = prevMidTop[prevMidTop.length - 1];
      if (prev && anchor.distanceTo(prev) < 12) {
        const cable = createCatenaryCable(prev, anchor, 1.35, cableMat, 0.032, 10);
        disposables.push(cable.geometry);
        group.add(cable.mesh);
      }
      prevMidTop.push(anchor);
    }
  }

  return { group, disposables };
}

// ---------- True 3D TPS Arena Builders (Full Depth + 360° Medina Surroundings) ----------

export function buildPlatformMesh3D(
  p: Platform3D,
  textures: GameTextureSet,
  propDensity: 'low' | 'medium' | 'high' = 'high'
): { group: THREE.Group; coreMat: THREE.MeshStandardMaterial; disposables: Array<THREE.BufferGeometry | THREE.Material> } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const track = <T extends THREE.BufferGeometry | THREE.Material>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const { w, h, d: depth } = p;
  const isDetailMid = propDensity === 'medium' || propDensity === 'high';
  const isDetailHigh = propDensity === 'high';
  const isSpecial = Boolean(p.vanish || p.motion || p.bounceVel || p.solidWall);

  const coreMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(p.color || '#c98863'),
      roughness: p.style === 'neon' || p.style === 'bridge' ? 0.42 : 0.86,
      metalness: p.style === 'bridge' ? 0.56 : p.style === 'neon' ? 0.24 : 0.04,
      transparent: Boolean(p.vanish),
      opacity: 1,
    })
  );

  if (p.solidWall) {
    applyPbr(coreMat, textures.wallGrip);
    coreMat.emissive = new THREE.Color(0x0ea5e9);
    coreMat.emissiveIntensity = 0.14;
    coreMat.roughness = 0.68;
  } else if (p.style === 'awning') {
    coreMat.map = textures.awningStripe;
    coreMat.roughness = 0.72;
    if (textures.fabric.normalMap) coreMat.normalMap = textures.fabric.normalMap;
  } else if (p.style === 'bridge') {
    coreMat.map = textures.bridgeDeck;
    if (textures.metal.normalMap) coreMat.normalMap = textures.metal.normalMap;
    coreMat.emissive = new THREE.Color(p.vanish ? 0xf59e0b : 0x38bdf8);
    coreMat.emissiveIntensity = 0.18;
  } else {
    applyPbr(coreMat, textures.plaster);
  }

  // Deepen solid static building walls downward so the skyline feels grounded from behind/sides
  const isStaticBuilding = !p.motion && !p.vanish && p.style !== 'awning' && p.style !== 'bridge' && p.style !== 'balcony';
  const skirtH = isStaticBuilding ? 14 : 0;

  if (p.style === 'awning') {
    const awningGeo = track(createCurvedAwningGeometry(w, depth));
    const canopy = new THREE.Mesh(awningGeo, coreMat);
    canopy.position.y = Math.max(0, h * 0.08);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    group.add(canopy);
    // Subtle bounce stripe trim around perimeter
    const rimMat = track(
      new THREE.MeshBasicMaterial({
        color: p.bounceVel ? 0xfbbf24 : 0xf43f5e,
        transparent: true,
        opacity: 0.78,
      })
    );
    const rim = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.12, 0.12, depth + 0.12)), rimMat);
    rim.position.y = -0.14;
    group.add(rim);
  } else {
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, depth)), coreMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    if (skirtH > 0) {
      const skirt = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.12, skirtH, depth - 0.12)), coreMat);
      skirt.position.y = -h / 2 - skirtH / 2;
      skirt.receiveShadow = true;
      group.add(skirt);
    }
  }

  // Top playable terrace deck with crisp edge readability
  const capColor = p.vanish
    ? 0xfbbf24
    : p.motion
      ? 0x38bdf8
      : p.bounceVel
        ? 0xf43f5e
        : p.solidWall
          ? 0x38bdf8
          : 0xebd2b7;
  const capMat = track(
    new THREE.MeshStandardMaterial({
      color: capColor,
      emissive: new THREE.Color(isSpecial ? capColor : 0x000000),
      emissiveIntensity: isSpecial ? 0.35 : 0,
      roughness: isSpecial ? 0.34 : 0.84,
      metalness: p.motion || p.solidWall ? 0.42 : 0.04,
    })
  );
  if (!isSpecial && p.style !== 'awning') {
    applyPbr(capMat, textures.rooftopTile);
  }

  if (p.style !== 'awning') {
    const capH = Math.min(0.22, h * 0.45);
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.18, capH, depth + 0.18)), capMat);
    cap.position.y = h / 2 - capH / 2 + 0.02;
    cap.receiveShadow = true;
    group.add(cap);
  }

  // Outer-edge details kept strictly near ±Z edges so the central TPS running/fighting lane stays completely clear
  if (!p.solidWall && p.style !== 'awning' && p.style !== 'bridge') {
    const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.68 }));
    applyPbr(steelMat, textures.metal);
    const trimMat = track(new THREE.MeshStandardMaterial({ color: 0x3b2c2a, roughness: 0.78 }));

    if (w >= 4.2 && !p.motion && !p.vanish) {
      // Low Moroccan coping border along both outer Z edges (does not block TPS camera)
      const curbGeo = track(new THREE.BoxGeometry(w, 0.24, 0.24));
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, coreMat);
        curb.position.set(0, h / 2 + 0.12, side * (depth / 2 - 0.14));
        curb.castShadow = true;
        curb.receiveShadow = true;
        group.add(curb);
      }

      if (isDetailMid) {
        // Painted guide strip along the center rooftop lane leading player eye forward toward +X
        const laneMat = track(
          new THREE.MeshBasicMaterial({
            color: p.style === 'neon' ? 0x22d3ee : 0xfbbf24,
            transparent: true,
            opacity: p.style === 'neon' ? 0.34 : 0.16,
            depthWrite: false,
          })
        );
        const strip = new THREE.Mesh(track(new THREE.PlaneGeometry(Math.max(1, w - 2), 0.18)), laneMat);
        strip.rotation.x = -Math.PI / 2;
        strip.position.set(0, h / 2 + 0.035, 0);
        group.add(strip);
      }
    }

    // Moroccan horseshoe arch windows along both ±Z facades for 360° camera beauty
    if (isDetailMid && w >= 4.0) {
      const archCount = Math.max(1, Math.min(4, Math.floor(w / 3.2)));
      const archW = 1.05;
      const archH = 1.65;
      const outerGeo = track(createHorseshoeArchGeometry(archW + 0.16, archH + 0.12, 0.09));
      const innerGeo = track(createHorseshoeArchGeometry(archW * 0.84, archH * 0.86, 0.07));
      const sillGeo = track(new THREE.BoxGeometry(archW + 0.28, 0.12, 0.22));
      const archTrimMat = track(new THREE.MeshStandardMaterial({ color: 0xe6cbb0, roughness: 0.78 }));
      const glassMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x261d36,
          emissive: new THREE.Color(0xf59e0b),
          emissiveIntensity: 0.42,
          roughness: 0.26,
          metalness: 0.22,
        })
      );
      const wy = -h / 2 - 1.35;
      for (const side of [-1, 1]) {
        for (let i = 0; i < archCount; i++) {
          const ax = archCount === 1 ? 0 : (i / (archCount - 1) - 0.5) * (w - archW * 2.2);
          const outer = new THREE.Mesh(outerGeo, archTrimMat);
          outer.position.set(ax, wy, side * (depth / 2 - 0.02));
          const inner = new THREE.Mesh(innerGeo, glassMat);
          inner.position.set(ax, wy - 0.02, side * (depth / 2 + 0.03));
          const sill = new THREE.Mesh(sillGeo, trimMat);
          sill.position.set(ax, wy - archH * 0.5 - 0.04, side * (depth / 2 + 0.04));
          group.add(outer, inner, sill);
        }
      }
    }

    // Satellite dish & terracotta plants strictly on outer corners so lane is never blocked
    if (p.hasDish) {
      const dishMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.42 }));
      const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 8)), dishMat);
      pole.position.set(w * 0.34, h / 2 + 0.45, -depth * 0.4);
      const dish = new THREE.Mesh(track(createDishGeometry()), dishMat);
      dish.position.set(w * 0.34, h / 2 + 0.94, -depth * 0.4);
      dish.rotation.z = -0.65;
      dish.castShadow = true;
      group.add(pole, dish);
    }

    if (p.hasPlant) {
      const potMat = track(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 }));
      const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.62, side: THREE.DoubleSide }));
      const px = -w * 0.35;
      const pz = depth * 0.4;
      const pot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.16, 0.38, 10)), potMat);
      pot.position.set(px, h / 2 + 0.19, pz);
      pot.castShadow = true;
      group.add(pot);
      const frondGeo = track(new THREE.ConeGeometry(0.12, 0.62, 5));
      frondGeo.scale(1, 1, 0.22);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const frond = new THREE.Mesh(frondGeo, leafMat);
        frond.position.set(px + Math.cos(ang) * 0.14, h / 2 + 0.56, pz + Math.sin(ang) * 0.14);
        frond.rotation.z = -Math.cos(ang) * 0.62;
        frond.rotation.x = Math.sin(ang) * 0.62;
        group.add(frond);
      }
    }

    if (isDetailHigh && p.hasLaundry && w >= 5) {
      const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 }));
      const lineMat = track(new THREE.MeshBasicMaterial({ color: 0x181423 }));
      const span = Math.min(w * 0.62, 8);
      const pz = -depth * 0.42;
      const topY = h / 2 + 1.65;
      const pGeo = track(new THREE.CylinderGeometry(0.032, 0.04, 1.72, 6));
      const leftPole = new THREE.Mesh(pGeo, poleMat);
      leftPole.position.set(-span / 2, h / 2 + 0.86, pz);
      const rightPole = new THREE.Mesh(pGeo, poleMat);
      rightPole.position.set(span / 2, h / 2 + 0.86, pz);
      group.add(leftPole, rightPole);
      const cable = createCatenaryCable(
        new THREE.Vector3(-span / 2, topY, pz),
        new THREE.Vector3(span / 2, topY, pz),
        0.34,
        lineMat,
        0.02
      );
      disposables.push(cable.geometry);
      group.add(cable.mesh);
      const clothColors = [0xfef3c7, 0x38bdf8, 0xf43f5e, 0xf59e0b];
      const clothGeo = track(new THREE.BoxGeometry(0.46, 0.56, 0.03));
      const count = 4;
      for (let idx = 0; idx < count; idx++) {
        const f = (idx + 0.5) / count;
        const cx = (f - 0.5) * (span - 0.8);
        const sagAtX = Math.sin(f * Math.PI) * 0.3;
        const cm = track(new THREE.MeshStandardMaterial({ color: clothColors[idx % clothColors.length], roughness: 0.88 }));
        const cloth = new THREE.Mesh(clothGeo, cm);
        cloth.position.set(cx, topY - sagAtX - 0.28, pz);
        group.add(cloth);
      }
    }

    if (p.hasNeonSign) {
      const hex = p.hasNeonSign === 'cyan' ? 0x22d3ee : p.hasNeonSign === 'pink' ? 0xfb7185 : 0xfbbf24;
      const frameW = Math.min(2.6, w * 0.5);
      const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x12131c, metalness: 0.6, roughness: 0.4 }));
      const signMat = track(new THREE.MeshBasicMaterial({ color: hex, toneMapped: false }));
      for (const side of [-1, 1]) {
        const frame = new THREE.Mesh(track(new THREE.BoxGeometry(frameW + 0.2, 0.55, 0.14)), frameMat);
        frame.position.set(0, h / 2 - 0.55, side * (depth / 2 + 0.08));
        const sign = new THREE.Mesh(track(new THREE.BoxGeometry(frameW, 0.34, 0.1)), signMat);
        sign.position.set(0, h / 2 - 0.55, side * (depth / 2 + 0.15));
        group.add(frame, sign);
      }
    }
  }

  group.position.set(p.x, p.y, p.z);
  return { group, coreMat, disposables };
}

export function buildHazardZoneMesh3D(
  hz: HazardZone3D,
  textures: GameTextureSet
): { group: THREE.Group; disposables: Array<THREE.BufferGeometry | THREE.Material> } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const baseGeo = new THREE.BoxGeometry(hz.w, hz.h, hz.d);
  const baseMat = new THREE.MeshStandardMaterial({
    color: hz.kind === 'spikes' ? 0x1e293b : 0xf43f5e,
    emissive: new THREE.Color(hz.kind === 'spikes' ? 0x9f1239 : 0xf43f5e),
    emissiveIntensity: hz.kind === 'spikes' ? 0.5 : 1.05,
    roughness: 0.32,
    metalness: 0.55,
  });
  if (hz.kind === 'static') baseMat.map = textures.hazardStripe;
  else applyPbr(baseMat, textures.metal);
  disposables.push(baseGeo, baseMat);
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.castShadow = true;
  group.add(base);

  if (hz.kind === 'spikes') {
    const spikeCount = Math.max(2, Math.floor(hz.w / 0.65));
    const spGeo = new THREE.ConeGeometry(0.16, 0.48, 6);
    const spMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: new THREE.Color(0xf43f5e),
      emissiveIntensity: 0.48,
      metalness: 0.85,
      roughness: 0.2,
    });
    disposables.push(spGeo, spMat);
    for (let i = 0; i < spikeCount; i++) {
      for (const rz of [-hz.d * 0.28, 0, hz.d * 0.28]) {
        const sp = new THREE.Mesh(spGeo, spMat);
        const frac = spikeCount === 1 ? 0.5 : i / (spikeCount - 1);
        sp.position.set((frac - 0.5) * (hz.w - 0.4), hz.h / 2 + 0.22, rz);
        group.add(sp);
      }
    }
  }

  group.position.set(hz.x, hz.y, hz.z);
  return { group, disposables };
}

export function buildPatrolHazardMesh3D(
  h: PatrolHazard3D,
  textures: GameTextureSet
): { group: THREE.Group; mat: THREE.MeshStandardMaterial; disposables: Array<THREE.BufferGeometry | THREE.Material> } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const mat = new THREE.MeshStandardMaterial({
    color: h.kind === 'pulse' ? 0xfbbf24 : 0xf43f5e,
    emissive: new THREE.Color(h.kind === 'pulse' ? 0xf59e0b : 0xf43f5e),
    emissiveIntensity: 1.15,
    metalness: 0.55,
    roughness: 0.22,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.8,
    roughness: 0.3,
  });
  applyPbr(metalMat, textures.metal);
  disposables.push(mat, metalMat);

  if (h.kind === 'spinner') {
    const barLen = h.range * 2;
    const hubGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.72, 14);
    hubGeo.rotateX(Math.PI / 2);
    const barGeo = new THREE.BoxGeometry(barLen, 0.22, 0.38);
    disposables.push(hubGeo, barGeo);
    group.add(new THREE.Mesh(hubGeo, metalMat), new THREE.Mesh(barGeo, mat));
  } else {
    const coreGeo = new THREE.OctahedronGeometry(h.r * 0.96, 1);
    const ringGeo = new THREE.TorusGeometry(h.r * 1.38, 0.06, 8, 20);
    disposables.push(coreGeo, ringGeo);
    group.add(new THREE.Mesh(coreGeo, mat), new THREE.Mesh(ringGeo, metalMat));
  }

  group.position.set(h.x, h.y, h.z);
  return { group, mat, disposables };
}

/**
 * Builds a full 360° Moroccan Medina skyline surrounding both ±Z sides and both X ends
 * so orbiting the behind-player camera in any direction reveals layered architecture.
 */
export function buildArenaSkyline3D(
  arena: Arena3D,
  palette: LevelPalette,
  textures: GameTextureSet,
  propDensity: 'low' | 'medium' | 'high' = 'high'
): { group: THREE.Group; disposables: Array<THREE.BufferGeometry | THREE.Material> } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const track = <T extends THREE.BufferGeometry | THREE.Material>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const boxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const domeGeo = track(createDomeGeometry(1.0));
  const spireGeo = track(new THREE.ConeGeometry(0.65, 2.4, 4));
  const finialGeo = track(new THREE.CylinderGeometry(0.05, 0.1, 1.1, 6));

  const farMat = track(
    new THREE.MeshStandardMaterial({
      color: palette.farBuilding,
      map: textures.windowGrid,
      emissive: new THREE.Color(palette.keyHex),
      emissiveMap: textures.windowGrid,
      emissiveIntensity: 0.4,
      roughness: 0.9,
      metalness: 0.06,
    })
  );
  const midMat = track(
    new THREE.MeshStandardMaterial({
      color: palette.midBuilding,
      map: textures.windowGrid,
      emissive: new THREE.Color(palette.keyHex),
      emissiveMap: textures.windowGrid,
      emissiveIntensity: 0.52,
      roughness: 0.85,
      metalness: 0.08,
    })
  );
  const domeMat = track(
    new THREE.MeshStandardMaterial({
      color: palette.midBuilding,
      roughness: 0.72,
      metalness: 0.12,
    })
  );
  applyPbr(domeMat, textures.plaster);
  const brassMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.55, roughness: 0.28 })
  );

  const minX = arena.worldMinX - 38;
  const maxX = arena.worldMaxX + 38;
  const spanX = maxX - minX;
  const centerX = (minX + maxX) / 2;

  // Wide dusk valley floor underneath the entire 360° Medina
  const floorGeo = track(new THREE.PlaneGeometry(spanX + 140, 220));
  const floorMat = track(new THREE.MeshBasicMaterial({ color: palette.farBuilding }));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(centerX, arena.voidY - 4.5, 0);
  group.add(floor);

  const perSide = propDensity === 'low' ? 18 : propDensity === 'medium' ? 28 : 38;
  const baseFloorY = arena.voidY - 5.5;

  const addTower = (bx: number, bz: number, bw: number, bh: number, bd: number, far: boolean, styleIdx: number) => {
    const mat = far ? farMat : midMat;
    const topY = baseFloorY + bh;
    const tower = new THREE.Mesh(boxGeo, mat);
    tower.scale.set(bw, bh, bd);
    tower.position.set(bx, baseFloorY + bh / 2, bz);
    group.add(tower);

    if (styleIdx % 6 === 0) {
      const r = Math.min(2.3, bw * 0.34);
      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.scale.setScalar(r);
      dome.position.set(bx, topY - 0.1, bz);
      const finial = new THREE.Mesh(finialGeo, brassMat);
      finial.position.set(bx, topY + r * 1.25 + 0.35, bz);
      group.add(dome, finial);
    } else if (styleIdx % 6 === 3) {
      const mw = Math.min(1.8, bw * 0.28);
      const mh = 5.4;
      const shaft = new THREE.Mesh(boxGeo, domeMat);
      shaft.scale.set(mw, mh, mw);
      shaft.position.set(bx, topY + mh / 2, bz);
      const lantern = new THREE.Mesh(boxGeo, brassMat);
      lantern.scale.set(mw * 0.65, 1.0, mw * 0.65);
      lantern.position.set(bx, topY + mh + 0.5, bz);
      const spire = new THREE.Mesh(spireGeo, domeMat);
      spire.scale.setScalar(mw * 0.56);
      spire.position.set(bx, topY + mh + 1.65, bz);
      group.add(shaft, lantern, spire);
    }
  };

  // Surround both -Z (left) and +Z (right) sides
  for (const side of [-1, 1]) {
    for (let i = 0; i < perSide; i++) {
      const far = i % 2 === 0;
      const bx = minX + (i / perSide) * spanX + ((i * 13) % 5) - 2;
      const bz = side * (far ? 38 + (i % 3) * 9 : 21 + (i % 3) * 5.5);
      const bw = 4.6 + (i % 5) * 1.5;
      const bh = far ? 22 + ((i * 7) % 16) : 14 + ((i * 5) % 11);
      addTower(bx, bz, bw, bh, 5.4, far, i + (side === 1 ? 2 : 0));
    }
  }

  // Bookend towers behind spawn (-X) and past goal (+X) so looking straight back or forward is breathtaking
  for (const endSide of [-1, 1]) {
    const endX = endSide === -1 ? arena.worldMinX - 24 : arena.worldMaxX + 24;
    for (let j = -4; j <= 4; j++) {
      const far = Math.abs(j) % 2 === 0;
      const bx = endX + endSide * (far ? 12 : 2);
      const bz = j * 7.8;
      const bw = 5.4 + (Math.abs(j) % 3) * 1.4;
      const bh = far ? 26 + (Math.abs(j * 5) % 12) : 17 + (Math.abs(j * 3) % 10);
      addTower(bx, bz, bw, bh, 5.8, far, Math.abs(j * 3));
    }
  }

  return { group, disposables };
}

// ---------- External FBX / GLB characters (optional, drop-in) ----------
// If public/assets/models/character-male.glb / character-female.glb exist
// (or a universal character.glb/.fbx), rigs use them with AnimationMixer
// clips; otherwise procedural rigs run. Templates load once per session
// and are shared by the lobby (TitleScene3D) and RoomShot (ClashArenaView).

export interface ExternalCharacterTemplate {
  root: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
}

function normalizeExternalClipName(raw: string): string | null {
  const n = raw.toLowerCase();
  if (n.includes('death') || n.includes('die') || n.includes('dying') || n.includes('knock')) return 'death';
  if (n.includes('prone')) return 'prone';
  if (n.includes('crouch')) return 'crouch';
  if (n.includes('jump')) return 'jump';
  if (n.includes('fall')) return 'fall';
  if (n.includes('shoot') || n.includes('aim') || n.includes('fire') || n.includes('rifle')) return 'shoot';
  if (n.includes('hit') || n.includes('hurt')) return 'hit';
  if (n.includes('run') || n.includes('sprint')) return 'run';
  if (n.includes('walk')) return 'walk';
  if (n.includes('idle') || n.includes('stand')) return 'idle';
  return null;
}

async function probeAsset(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    return r.ok;
  } catch {
    return false;
  }
}

export async function loadExternalCharacter(
  baseUrl = '/assets/models/character'
): Promise<ExternalCharacterTemplate | null> {
  try {
    let root: THREE.Object3D | null = null;
    let animations: THREE.AnimationClip[] = [];
    const glbUrl = `${baseUrl}.glb`;
    const fbxUrl = `${baseUrl}.fbx`;
    if (await probeAsset(glbUrl)) {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().loadAsync(glbUrl);
      root = gltf.scene;
      animations = gltf.animations ?? [];
    } else if (await probeAsset(fbxUrl)) {
      const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
      const fbx = await new FBXLoader().loadAsync(fbxUrl);
      root = fbx;
      animations = (fbx as unknown as { animations?: THREE.AnimationClip[] }).animations ?? [];
    }
    if (!root) return null;
    const clips = new Map<string, THREE.AnimationClip>();
    for (const clip of animations) {
      const key = normalizeExternalClipName(clip.name);
      if (key && !clips.has(key)) clips.set(key, clip);
    }
    if (animations.length === 1 && !clips.has('idle')) clips.set('idle', animations[0]);
    if (!clips.has('idle') && clips.has('run')) clips.set('idle', clips.get('run')!);
    if (!clips.has('run') && clips.has('walk')) clips.set('run', clips.get('walk')!);
    return { root, clips };
  } catch {
    return null;
  }
}

export type ExternalGender = 'male' | 'female';

const externalTemplateCache: Record<ExternalGender, ExternalCharacterTemplate | null> = {
  male: null,
  female: null,
};
let externalLoadPromise: Promise<Record<ExternalGender, ExternalCharacterTemplate | null>> | null = null;

/** Kick off the one-time load of the male/female external templates. */
export function ensureExternalCharacters(): Promise<Record<ExternalGender, ExternalCharacterTemplate | null>> {
  if (!externalLoadPromise) {
    externalLoadPromise = (async () => {
      const [male, female] = await Promise.all([
        loadExternalCharacter('/assets/models/character-male').then(
          (t) => t ?? loadExternalCharacter('/assets/models/character')
        ),
        loadExternalCharacter('/assets/models/character-female'),
      ]);
      externalTemplateCache.male = male;
      externalTemplateCache.female = female;
      return externalTemplateCache;
    })().catch(() => externalTemplateCache);
  }
  return externalLoadPromise;
}

/** Synchronous access to a loaded template (null while loading / absent). */
export function getExternalTemplate(gender: ExternalGender): ExternalCharacterTemplate | null {
  return externalTemplateCache[gender];
}

export function externalGenderForCharacter(
  characterId: CharacterId,
  genderOverride?: ExternalGender
): ExternalGender {
  return genderOverride ?? (characterId === 'salma' ? 'female' : 'male');
}

export function createExternalRig(
  template: ExternalCharacterTemplate,
  characterId: CharacterId,
  gender: ExternalGender = 'male'
): RunnerRig {
  const root = cloneSkeleton(template.root) as THREE.Group;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = true;
  });
  // Consistent bind: SkeletonUtils.clone rebinds skins while cloned
  // matrixWorld values are still stale, which corrupts bindMatrix /
  // boneInverses for cm-unit Mixamo rigs (measured height came out
  // ~0.019 instead of ~1.9, making characters render ~100x too large).
  // Update the whole hierarchy first, then rebind every skinned mesh
  // against its current world matrix so inverses match the bones.
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh.skeleton) {
      mesh.skeleton.calculateInverses();
      mesh.bind(mesh.skeleton, mesh.matrixWorld);
      mesh.boundingBox = null;
      mesh.boundingSphere = null;
    }
  });
  const group = new THREE.Group();
  group.add(root);
  // Normalize to ~1.85m tall with feet on the ground (iterative, so the
  // result is correct regardless of the source model's units/bind pose)
  for (let i = 0; i < 3; i++) {
    group.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(group);
    const h = box.getSize(new THREE.Vector3()).y;
    if (!(h > 0.01)) break;
    const f = 1.85 / h;
    if (Math.abs(f - 1) < 0.01) break;
    root.scale.multiplyScalar(f);
  }
  group.updateWorldMatrix(true, true);
  const finalBox = new THREE.Box3().setFromObject(group);
  root.position.y -= finalBox.min.y;

  let hand: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (!hand && /right.?hand/i.test(o.name)) hand = o;
  });
  if (!hand) {
    root.traverse((o) => {
      if (!hand && /hand/i.test(o.name)) hand = o;
    });
  }
  const weaponPivot = new THREE.Group();
  weaponPivot.name = 'weaponPivot';
  (hand ?? root).add(weaponPivot);
  weaponPivot.position.set(0, 4, 0); // palm centre, bone-local cm units (+Y toward fingers)

  const mixer = new THREE.AnimationMixer(root);

  // Weapon grip setup: the hand bone's world scale is ~0.01 on cm-unit
  // Mixamo rigs, which would shrink any attached gun to ~1cm. Counter-scale
  // the pivot, and orient it from the shoot-clip hand pose so the weapon's
  // local +X (barrel direction) points along the character facing (+Z from
  // the feet) while aiming.
  const handBone = hand as THREE.Object3D | null;
  if (handBone) {
    const ws = new THREE.Vector3();
    handBone.getWorldScale(ws);
    if (ws.x > 0) weaponPivot.scale.setScalar(1 / ws.x);
    try {
      group.updateWorldMatrix(true, true);
      const fwd = new THREE.Vector3(0, 0, 1);
      let foot: THREE.Object3D | null = null;
      let toe: THREE.Object3D | null = null;
      root.traverse((o) => {
        if (!foot && /rightfoot$/i.test(o.name)) foot = o;
        if (!toe && /righttoe/i.test(o.name)) toe = o;
      });
      if (foot && toe) {
        const fp = new THREE.Vector3();
        const tp = new THREE.Vector3();
        (foot as THREE.Object3D).getWorldPosition(fp);
        (toe as THREE.Object3D).getWorldPosition(tp);
        fwd.subVectors(tp, fp);
        fwd.y = 0;
        if (fwd.lengthSq() > 1e-8) fwd.normalize();
      }
      const shootClip = template.clips.get('shoot') ?? template.clips.get('idle');
      if (shootClip) {
        mixer.clipAction(shootClip).play();
        mixer.update(0.5);
        group.updateWorldMatrix(true, true);
        const hq = handBone.getWorldQuaternion(new THREE.Quaternion());
        const zw = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
        const yw = new THREE.Vector3().crossVectors(zw, fwd).normalize();
        const desired = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(fwd, yw, zw)
        );
        const local = hq.invert().multiply(desired);
        weaponPivot.quaternion.copy(local);
        weaponPivot.userData.baseQuat = local.clone();
        mixer.stopAllAction();
      }
    } catch {
      // keep identity grip orientation
    }
  }

  const dummyMat = new THREE.MeshStandardMaterial({ color: 0x000000 });
  const mkDummy = (): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BufferGeometry());
    m.visible = false;
    return m;
  };

  return {
    group,
    bodyPivot: group,
    rollPivot: group,
    pelvisPivot: group,
    spinePivot: group,
    headPivot: group,
    hoodFlapPivot: group,
    hairTailPivot: null,
    hipL: group,
    hipR: group,
    kneeL: group,
    kneeR: group,
    shoulderL: group,
    shoulderR: group,
    elbowL: group,
    elbowR: group,
    weaponPivot,
    micTipMat: dummyMat,
    contactShadow: mkDummy(),
    auraRing: mkDummy(),
    targetLockRing: mkDummy(),
    characterId,
    gender,
    hasWeapon: false,
    animPhase: 0,
    rollProgress: 0,
    prevFacing: 1,
    dispose: () => {
      mixer.stopAllAction();
    },
    extMixer: mixer,
    extClips: template.clips,
  };
}
