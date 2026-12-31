import * as THREE from 'three';
import type { WeaponId } from '../shared/types';
import type { ClashArenaMap, CoverBox } from '../game/clashArena';
import type { GameTextureSet } from './textures';
import { applyPbr } from './models';

export interface BuiltWeaponMesh {
  group: THREE.Group;
  muzzleLocal: THREE.Vector3;
  muzzleFlash: THREE.Mesh;
  dispose: () => void;
}

/** Creates a procedural wooden tactical crate texture (planks, wood grain, X-brace, corner grime). */
function createCrateTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  // Warm cedar plank base
  ctx.fillStyle = '#a86532';
  ctx.fillRect(0, 0, S, S);

  // Horizontal planks with alternating warm hues + wood grain lines
  const plankCount = 6;
  const ph = S / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = i % 2 === 0 ? 'rgba(255,214,165,0.08)' : 'rgba(62,32,12,0.12)';
    ctx.fillStyle = shade;
    ctx.fillRect(0, i * ph, S, ph);

    // Subtle grain streaks
    for (let g = 0; g < 9; g++) {
      ctx.fillStyle = g % 2 === 0 ? 'rgba(68,36,14,0.14)' : 'rgba(255,222,180,0.07)';
      const gy = i * ph + ((g * 7 + i * 5) % (ph - 2));
      ctx.fillRect(0, gy, S, 1.5);
    }

    // Dark plank seam
    ctx.fillStyle = 'rgba(42,20,8,0.65)';
    ctx.fillRect(0, i * ph, S, 2.5);
  }

  // Diagonal timber brace
  ctx.save();
  ctx.strokeStyle = 'rgba(92,50,22,0.72)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(14, 14);
  ctx.lineTo(S - 14, S - 14);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(182,118,62,0.35)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(18, 12);
  ctx.lineTo(S - 12, S - 18);
  ctx.stroke();
  ctx.restore();

  // Outer recessed border & ambient edge darkening
  ctx.strokeStyle = 'rgba(48,24,10,0.78)';
  ctx.lineWidth = 22;
  ctx.strokeRect(0, 0, S, S);

  // Subtle corner bolts
  ctx.fillStyle = '#334155';
  const bolts = [
    [22, 22],
    [S - 22, 22],
    [22, S - 22],
    [S - 22, S - 22],
  ];
  for (const [bx, by] of bolts) {
    ctx.beginPath();
    ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stenciled crate emblem (clean geometric diamond)
  ctx.save();
  ctx.strokeStyle = 'rgba(254,243,199,0.28)';
  ctx.lineWidth = 3;
  ctx.translate(S / 2, S / 2);
  ctx.rotate(Math.PI / 4);
  ctx.strokeRect(-22, -22, 44, 44);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Creates a weathered urban asphalt texture with fine stone aggregate and subtle tire tracks. */
function createAsphaltTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#32313b';
  ctx.fillRect(0, 0, S, S);

  // Subtle darker tire track bands
  ctx.fillStyle = 'rgba(18,18,24,0.32)';
  ctx.fillRect(S * 0.16, 0, S * 0.16, S);
  ctx.fillRect(S * 0.68, 0, S * 0.16, S);

  // Fine mineral grain
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const v = 42 + Math.floor(rnd() * 48);
    ctx.fillStyle = `rgba(${v},${v},${v + 6},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Faint warm sandstone dust along road edges
  const gradL = ctx.createLinearGradient(0, 0, 34, 0);
  gradL.addColorStop(0, 'rgba(218,176,134,0.36)');
  gradL.addColorStop(1, 'rgba(218,176,134,0)');
  ctx.fillStyle = gradL;
  ctx.fillRect(0, 0, 34, S);

  const gradR = ctx.createLinearGradient(S, 0, S - 34, 0);
  gradR.addColorStop(0, 'rgba(218,176,134,0.36)');
  gradR.addColorStop(1, 'rgba(218,176,134,0)');
  ctx.fillStyle = gradR;
  ctx.fillRect(S - 34, 0, 34, S);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.needsUpdate = true;
  return tex;
}

/** Creates a soft radial shadow/AO texture for grounding crates, vehicles, and planters. */
function createContactShadowTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S * 0.5);
  g.addColorStop(0, 'rgba(18,10,20,0.58)');
  g.addColorStop(0.58, 'rgba(18,10,20,0.28)');
  g.addColorStop(1, 'rgba(18,10,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Creates a soft additive warm glow sprite for Moroccan brass wall lanterns. */
function createGlowSpriteTexture(): THREE.CanvasTexture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,237,185,0.95)');
  g.addColorStop(0.35, 'rgba(245,158,11,0.45)');
  g.addColorStop(1, 'rgba(245,158,11,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds distinct stylized-realistic 3D firearm meshes oriented along +X (runner local forward).
 * - AK-47: warm wood stock/handguard, curved banana magazine, long barrel & gas tube
 * - UMP-45: compact tactical SMG body, straight mag, vertical grip & red-dot optic
 * - MP40: sleek dark steel tube receiver, folding wire stock, thin long mag
 */
export function buildWeaponMesh(weaponId: WeaponId): BuiltWeaponMesh {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const g = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const m = <T extends THREE.Material>(mat: T): T => {
    disposables.push(mat);
    return mat;
  };

  const darkSteel = m(
    new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.28, metalness: 0.88 })
  );
  const gunmetal = m(
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.34, metalness: 0.78 })
  );
  const polymer = m(
    new THREE.MeshStandardMaterial({ color: 0x141922, roughness: 0.58, metalness: 0.2 })
  );
  const wood = m(
    new THREE.MeshStandardMaterial({ color: 0x9c5328, roughness: 0.62, metalness: 0.06 })
  );
  const accentAmber = m(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.45,
      roughness: 0.28,
    })
  );
  const flashMat = m(
    new THREE.MeshBasicMaterial({
      color: weaponId === 'ak47' ? 0xfef08a : weaponId === 'ump45' ? 0x7dd3fc : 0xfda4af,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  let muzzleLocal = new THREE.Vector3(0.76, 0.04, 0);

  if (weaponId === 'ak47') {
    const recv = new THREE.Mesh(g(new THREE.BoxGeometry(0.32, 0.08, 0.055)), darkSteel);
    recv.position.set(0.08, 0.03, 0);
    const cover = new THREE.Mesh(g(new THREE.BoxGeometry(0.26, 0.025, 0.048)), gunmetal);
    cover.position.set(0.07, 0.075, 0);
    const stock = new THREE.Mesh(g(new THREE.BoxGeometry(0.24, 0.085, 0.045)), wood);
    stock.position.set(-0.18, 0.0, 0);
    stock.rotation.z = -0.14;
    const grip = new THREE.Mesh(g(new THREE.BoxGeometry(0.045, 0.12, 0.04)), wood);
    grip.position.set(-0.02, -0.06, 0);
    grip.rotation.z = -0.35;
    const hg = new THREE.Mesh(g(new THREE.BoxGeometry(0.22, 0.062, 0.05)), wood);
    hg.position.set(0.34, 0.03, 0);
    const barrel = new THREE.Mesh(g(new THREE.CylinderGeometry(0.014, 0.016, 0.42, 8)), darkSteel);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.56, 0.04, 0);
    const gasTube = new THREE.Mesh(g(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8)), gunmetal);
    gasTube.rotation.z = Math.PI / 2;
    gasTube.position.set(0.4, 0.072, 0);
    const mag1 = new THREE.Mesh(g(new THREE.BoxGeometry(0.06, 0.13, 0.036)), darkSteel);
    mag1.position.set(0.16, -0.05, 0);
    mag1.rotation.z = 0.2;
    const mag2 = new THREE.Mesh(g(new THREE.BoxGeometry(0.055, 0.12, 0.034)), gunmetal);
    mag2.position.set(0.2, -0.15, 0);
    mag2.rotation.z = 0.48;
    const sight = new THREE.Mesh(g(new THREE.BoxGeometry(0.02, 0.06, 0.016)), darkSteel);
    sight.position.set(0.68, 0.075, 0);
    group.add(recv, cover, stock, grip, hg, barrel, gasTube, mag1, mag2, sight);
    muzzleLocal = new THREE.Vector3(0.79, 0.04, 0);
  } else if (weaponId === 'ump45') {
    const recv = new THREE.Mesh(g(new THREE.BoxGeometry(0.38, 0.1, 0.062)), polymer);
    recv.position.set(0.12, 0.03, 0);
    const rail = new THREE.Mesh(g(new THREE.BoxGeometry(0.26, 0.016, 0.07)), gunmetal);
    rail.position.set(0.14, 0.088, 0);
    const optic = new THREE.Mesh(g(new THREE.BoxGeometry(0.08, 0.05, 0.044)), darkSteel);
    optic.position.set(0.11, 0.115, 0);
    const dot = new THREE.Mesh(
      g(new THREE.BoxGeometry(0.015, 0.02, 0.024)),
      m(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }))
    );
    dot.position.set(0.15, 0.115, 0);
    const stockTop = new THREE.Mesh(g(new THREE.BoxGeometry(0.21, 0.024, 0.035)), polymer);
    stockTop.position.set(-0.17, 0.04, 0);
    const stockBot = new THREE.Mesh(g(new THREE.BoxGeometry(0.19, 0.02, 0.035)), polymer);
    stockBot.position.set(-0.16, -0.02, 0);
    stockBot.rotation.z = 0.25;
    const butt = new THREE.Mesh(g(new THREE.BoxGeometry(0.028, 0.11, 0.042)), polymer);
    butt.position.set(-0.27, 0.01, 0);
    const grip = new THREE.Mesh(g(new THREE.BoxGeometry(0.044, 0.11, 0.04)), polymer);
    grip.position.set(-0.02, -0.055, 0);
    grip.rotation.z = -0.25;
    const foregrip = new THREE.Mesh(g(new THREE.BoxGeometry(0.032, 0.095, 0.032)), gunmetal);
    foregrip.position.set(0.27, -0.06, 0);
    const mag = new THREE.Mesh(g(new THREE.BoxGeometry(0.044, 0.2, 0.034)), darkSteel);
    mag.position.set(0.17, -0.1, 0);
    const barrel = new THREE.Mesh(g(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 10)), gunmetal);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.4, 0.035, 0);
    group.add(recv, rail, optic, dot, stockTop, stockBot, butt, grip, foregrip, mag, barrel);
    muzzleLocal = new THREE.Vector3(0.51, 0.035, 0);
  } else {
    const body = new THREE.Mesh(g(new THREE.CylinderGeometry(0.032, 0.034, 0.42, 10)), darkSteel);
    body.rotation.z = Math.PI / 2;
    body.position.set(0.12, 0.04, 0);
    const lower = new THREE.Mesh(g(new THREE.BoxGeometry(0.24, 0.055, 0.042)), polymer);
    lower.position.set(0.02, 0.0, 0);
    const strut = new THREE.Mesh(g(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6)), gunmetal);
    strut.rotation.z = Math.PI / 2;
    strut.position.set(-0.2, 0.02, 0);
    const pad = new THREE.Mesh(g(new THREE.BoxGeometry(0.02, 0.095, 0.038)), gunmetal);
    pad.position.set(-0.32, 0.01, 0);
    const grip = new THREE.Mesh(g(new THREE.BoxGeometry(0.04, 0.115, 0.036)), polymer);
    grip.position.set(-0.04, -0.06, 0);
    grip.rotation.z = -0.32;
    const magWell = new THREE.Mesh(g(new THREE.CylinderGeometry(0.024, 0.024, 0.09, 8)), gunmetal);
    magWell.position.set(0.2, -0.02, 0);
    const mag = new THREE.Mesh(g(new THREE.BoxGeometry(0.032, 0.22, 0.028)), darkSteel);
    mag.position.set(0.2, -0.14, 0);
    const badge = new THREE.Mesh(g(new THREE.BoxGeometry(0.06, 0.012, 0.055)), accentAmber);
    badge.position.set(0.12, 0.072, 0);
    const barrel = new THREE.Mesh(g(new THREE.CylinderGeometry(0.012, 0.014, 0.28, 8)), darkSteel);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.45, 0.04, 0);
    group.add(body, lower, strut, pad, grip, magWell, mag, badge, barrel);
    muzzleLocal = new THREE.Vector3(0.61, 0.04, 0);
  }

  const flashGeo = g(new THREE.ConeGeometry(0.12, 0.36, 6));
  flashGeo.rotateZ(-Math.PI / 2);
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.position.copy(muzzleLocal).add(new THREE.Vector3(0.15, 0, 0));
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  return {
    group,
    muzzleLocal,
    muzzleFlash,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Builds a detailed glossy Moroccan vehicle (Petit Taxi, Sedan, or Delivery Van) fitted inside cover AABB. */
function buildVehicleMesh(
  cover: CoverBox,
  textures: GameTextureSet,
  shadowMat: THREE.MeshBasicMaterial,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const carGroup = new THREE.Group();
  carGroup.position.set(cover.x, 0, cover.z);

  const isAlongX = cover.w > cover.d;
  const length = isAlongX ? cover.w : cover.d;
  const width = isAlongX ? cover.d : cover.w;
  const height = cover.h;
  const rotY = isAlongX ? 0 : Math.PI / 2;

  const inner = new THREE.Group();
  inner.rotation.y = rotY;
  carGroup.add(inner);

  // Soft ground AO contact shadow blob under vehicle
  const ao = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(length + 0.95, width + 0.9)),
    shadowMat
  );
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.024;
  inner.add(ao);

  const isVan = cover.variant === 'van';
  const isTaxi = cover.variant === 'taxi';
  const bodyColor = cover.accent || (isTaxi ? '#dc2626' : isVan ? '#f8fafc' : '#2563eb');

  // Glossy automotive clearcoat paint reflects golden sunset & skyline
  const bodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: bodyColor,
      roughness: 0.24,
      metalness: 0.45,
      clearcoat: 0.88,
      clearcoatRoughness: 0.14,
    })
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.3 })
  );
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.92 })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f1f33,
      roughness: 0.08,
      metalness: 0.82,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      emissive: new THREE.Color(0x164e63),
      emissiveIntensity: 0.16,
    })
  );
  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.94, metalness: 0.05 })
  );
  const headLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: new THREE.Color(0xfde68a),
      emissiveIntensity: 1.15,
      roughness: 0.1,
    })
  );
  const tailLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: new THREE.Color(0xe11d48),
      emissiveIntensity: 0.95,
      roughness: 0.15,
    })
  );
  applyPbr(trimMat, textures.metal);

  const wheelR = isVan ? 0.36 : 0.32;
  const chassisH = isVan ? height * 0.8 : height * 0.44;
  const chassisY = wheelR + chassisH / 2 - 0.08;

  const chassis = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(length - 0.16, chassisH, width - 0.08)),
    bodyMat
  );
  chassis.position.y = chassisY;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  inner.add(chassis);

  // Subtle side door crease trim
  const crease = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(length * 0.72, 0.05, width - 0.04)),
    trimMat
  );
  crease.position.set(0, chassisY + 0.02, 0);
  inner.add(crease);

  // Front chrome radiator grille
  const grille = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, chassisH * 0.42, width * 0.44)),
    chromeMat
  );
  grille.position.set(length / 2 - 0.06, chassisY - 0.02, 0);
  inner.add(grille);

  if (isVan) {
    const cab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(length * 0.9, height * 0.32, width - 0.14)),
      bodyMat
    );
    cab.position.set(-length * 0.03, chassisY + chassisH * 0.42, 0);
    cab.castShadow = true;
    inner.add(cab);

    const winFront = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.1, height * 0.32, width - 0.32)),
      glassMat
    );
    winFront.position.set(length * 0.43, chassisY + chassisH * 0.32, 0);
    inner.add(winFront);

    // Side cargo stripe
    const stripeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38, metalness: 0.18 })
    );
    const stripe = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(length * 0.84, 0.16, width - 0.03)),
      stripeMat
    );
    stripe.position.set(-0.08, chassisY + 0.04, 0);
    inner.add(stripe);

    // Van roof rack bars
    const rackGeo = trackGeo(new THREE.BoxGeometry(length * 0.56, 0.06, 0.06));
    for (const side of [-1, 1]) {
      const bar = new THREE.Mesh(rackGeo, chromeMat);
      bar.position.set(-0.22, chassisY + chassisH * 0.61, side * (width * 0.32));
      inner.add(bar);
    }
  } else {
    const cabLen = length * 0.56;
    const cabH = height * 0.42;
    const cab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cabLen, cabH, width - 0.24)),
      bodyMat
    );
    cab.position.set(-0.18, chassisY + chassisH / 2 + cabH / 2 - 0.05, 0);
    cab.castShadow = true;
    inner.add(cab);

    const winBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cabLen + 0.04, cabH * 0.62, width - 0.2)),
      glassMat
    );
    winBand.position.set(-0.18, chassisY + chassisH / 2 + cabH * 0.42, 0);
    inner.add(winBand);

    // Side wing mirrors
    const mirrorGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.1, 0.2));
    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(mirrorGeo, bodyMat);
      mirror.position.set(0.62, chassisY + chassisH / 2 + 0.12, side * (width * 0.52));
      inner.add(mirror);
    }

    // Iconic Casablanca Petit Taxi glowing roof sign!
    if (isTaxi) {
      const signMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: new THREE.Color(0xf59e0b),
          emissiveIntensity: 0.9,
          roughness: 0.2,
        })
      );
      const taxiSign = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.36, 0.18, 0.66)),
        signMat
      );
      taxiSign.position.set(-0.05, chassisY + chassisH / 2 + cabH + 0.05, 0);
      inner.add(taxiSign);
    }
  }

  // Front & rear bumpers
  const bumperGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.22, width - 0.01));
  const bumpF = new THREE.Mesh(bumperGeo, trimMat);
  bumpF.position.set(length / 2 - 0.08, wheelR + 0.08, 0);
  const bumpR = new THREE.Mesh(bumperGeo, trimMat);
  bumpR.position.set(-length / 2 + 0.08, wheelR + 0.08, 0);
  inner.add(bumpF, bumpR);

  // Bright headlights & taillights
  const lightGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.16, 0.34));
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(lightGeo, headLightMat);
    hl.position.set(length / 2 - 0.05, chassisY + 0.08, side * (width * 0.32));
    const tl = new THREE.Mesh(lightGeo, tailLightMat);
    tl.position.set(-length / 2 + 0.05, chassisY + 0.08, side * (width * 0.32));
    inner.add(hl, tl);
  }

  // License plates
  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
  );
  const plateGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.14, 0.48));
  const plateF = new THREE.Mesh(plateGeo, plateMat);
  plateF.position.set(length / 2 - 0.01, wheelR + 0.08, 0);
  const plateR = new THREE.Mesh(plateGeo, plateMat);
  plateR.position.set(-length / 2 + 0.01, wheelR + 0.08, 0);
  inner.add(plateF, plateR);

  // 4 Wheels + gleaming alloy rims
  const tireGeo = trackGeo(new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 16));
  tireGeo.rotateX(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.58, wheelR * 0.58, 0.26, 12));
  rimGeo.rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.position.set(sx * (length * 0.32), wheelR, sz * (width * 0.48));
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, chromeMat);
      rim.position.set(sx * (length * 0.32), wheelR, sz * (width * 0.48));
      inner.add(tire, rim);
    }
  }

  return carGroup;
}

/** Builds a textured wooden tactical supply crate with contact AO shadow & steel corner bands. */
function buildCrateMesh(
  cover: CoverBox,
  crateTex: THREE.CanvasTexture,
  shadowMat: THREE.MeshBasicMaterial,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(cover.x, cover.y, cover.z);

  // Soft ground AO contact shadow beneath crate
  const ao = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(cover.w + 0.78, cover.d + 0.78)),
    shadowMat
  );
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = -cover.h / 2 + 0.024;
  g.add(ao);

  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: cover.variant === 'tall' ? 0xe5b892 : 0xd4a373,
      map: crateTex,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x522e16,
      roughness: 0.72,
      metalness: 0.14,
    })
  );
  const metalCornerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.78 })
  );

  const body = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cover.w, cover.h, cover.d)),
    woodMat
  );
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const ribTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cover.w + 0.06, 0.12, cover.d + 0.06)),
    frameMat
  );
  ribTop.position.y = cover.h / 2 - 0.06;
  const ribBot = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cover.w + 0.06, 0.12, cover.d + 0.06)),
    frameMat
  );
  ribBot.position.y = -cover.h / 2 + 0.06;
  g.add(ribTop, ribBot);

  if (cover.variant === 'tall') {
    const midBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cover.w + 0.08, 0.16, cover.d + 0.08)),
      frameMat
    );
    g.add(midBand);
  }

  // Painted dark steel corner brackets
  const cornerGeo = trackGeo(new THREE.BoxGeometry(0.18, cover.h + 0.03, 0.18));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const c = new THREE.Mesh(cornerGeo, metalCornerMat);
      c.position.set(sx * (cover.w / 2 - 0.06), 0, sz * (cover.d / 2 - 0.06));
      g.add(c);
    }
  }

  return g;
}

/** Builds a detailed Moroccan Date Palm or Mediterranean Olive Tree with contact shadow. */
function buildTreeMesh(
  cover: CoverBox,
  shadowMat: THREE.MeshBasicMaterial,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(cover.x, 0, cover.z);

  const ao = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(3.2, 3.2)),
    shadowMat
  );
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.025;
  g.add(ao);

  const planterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc27a4d, roughness: 0.84, metalness: 0.04 })
  );
  const planterRimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe7cbb0, roughness: 0.7 })
  );
  const soilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b2619, roughness: 0.96 })
  );
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: cover.variant === 'palm' ? 0x7c5032 : 0x5d4332,
      roughness: 0.92,
    })
  );

  // Terracotta planter with crisp pale sandstone coping lip
  const curb = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.95, 1.08, 0.36, 8)),
    planterMat
  );
  curb.position.y = 0.18;
  curb.receiveShadow = true;
  curb.castShadow = true;
  const rim = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.02, 1.0, 0.09, 8)),
    planterRimMat
  );
  rim.position.y = 0.36;
  const soil = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.84, 0.84, 0.38, 8)),
    soilMat
  );
  soil.position.y = 0.19;
  g.add(curb, rim, soil);

  const trunkH = cover.variant === 'palm' ? 5.8 : 3.3;
  const trunkR = Math.min(cover.w, cover.d) * 0.44;
  const trunk = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(trunkR * 0.72, trunkR * 1.06, trunkH, 10)),
    trunkMat
  );
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  if (cover.variant === 'palm') {
    // Segmented bark collar rings for realistic date palm silhouette
    const ringGeo = trackGeo(new THREE.CylinderGeometry(trunkR * 0.98, trunkR * 0.82, 0.18, 9));
    for (let y = 1.0; y < trunkH - 0.5; y += 0.68) {
      const r = new THREE.Mesh(ringGeo, trunkMat);
      r.position.y = y;
      g.add(r);
    }
    const frondLight = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.64, side: THREE.DoubleSide })
    );
    const frondDark = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.72, side: THREE.DoubleSide })
    );
    const frondGeo = trackGeo(new THREE.ConeGeometry(0.5, 3.35, 5));
    frondGeo.scale(1, 1, 0.16);
    const crownY = trunkH + 0.15;
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const frond = new THREE.Mesh(frondGeo, i % 2 === 0 ? frondLight : frondDark);
      frond.position.set(Math.cos(ang) * 1.32, crownY - 0.18, Math.sin(ang) * 1.32);
      frond.rotation.order = 'YXZ';
      frond.rotation.y = -ang + Math.PI / 2;
      frond.rotation.x = 1.15 + (i % 2) * 0.18;
      frond.castShadow = true;
      g.add(frond);
    }
    const dateMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.82 })
    );
    const cocoGeo = trackGeo(new THREE.SphereGeometry(0.18, 7, 7));
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const coco = new THREE.Mesh(cocoGeo, dateMat);
      coco.position.set(Math.cos(ang) * 0.28, crownY - 0.35, Math.sin(ang) * 0.28);
      g.add(coco);
    }
  } else {
    // Three-tone Mediterranean olive canopy (sage / olive / deep leaf)
    const leafColors = [0x4d7c0f, 0x65a30d, 0x3f6212];
    const leafMats = leafColors.map((col) =>
      trackMat(new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 }))
    );
    const puffGeo = trackGeo(new THREE.DodecahedronGeometry(1.42, 1));
    const canopyPositions: Array<[number, number, number, number]> = [
      [0, trunkH + 1.0, 0, 1.12],
      [-0.95, trunkH + 0.45, 0.58, 0.85],
      [0.98, trunkH + 0.5, -0.45, 0.88],
      [0.35, trunkH + 0.55, 0.92, 0.76],
      [-0.48, trunkH + 0.68, -0.88, 0.8],
      [0.1, trunkH + 1.48, -0.15, 0.72],
    ];
    canopyPositions.forEach(([cx, cy, cz, s], idx) => {
      const puff = new THREE.Mesh(puffGeo, leafMats[idx % leafMats.length]);
      puff.position.set(cx, cy, cz);
      puff.scale.set(s, s * 0.66, s);
      puff.castShadow = true;
      g.add(puff);
    });
  }

  return g;
}

/** Builds the high-craft golden-hour Moroccan courtyard Clash Arena from ClashArenaMap. */
export function buildClashArenaScene(
  map: ClashArenaMap,
  textures: GameTextureSet
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  const texDisposables: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Procedural arena textures
  const crateTex = createCrateTexture();
  const asphaltTex = createAsphaltTexture();
  const shadowTex = createContactShadowTexture();
  const glowTex = createGlowSpriteTexture();
  texDisposables.push(crateTex, asphaltTex, shadowTex, glowTex);

  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.95,
    })
  );

  // Full PBR sandstone courtyard floor with normal + roughness maps
  const floorTex = textures.rooftopTile.map.clone();
  floorTex.needsUpdate = true;
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(16, 13);
  texDisposables.push(floorTex);

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2c3a2,
      map: floorTex,
      roughness: 0.84,
      metalness: 0.05,
    })
  );
  if (textures.rooftopTile.normalMap) {
    const fn = textures.rooftopTile.normalMap.clone();
    fn.needsUpdate = true;
    fn.wrapS = THREE.RepeatWrapping;
    fn.wrapT = THREE.RepeatWrapping;
    fn.repeat.set(16, 13);
    floorMat.normalMap = fn;
    floorMat.normalScale = new THREE.Vector2(0.55, 0.55);
    texDisposables.push(fn);
  }
  const floor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(map.halfW * 2 + 6, map.halfD * 2 + 6)),
    floorMat
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Textured asphalt center lane + crisp curbs + crosswalk zebra lines
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.9,
      metalness: 0.05,
    })
  );
  const road = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(13.8, map.halfD * 2 + 0.4)),
    roadMat
  );
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.015;
  road.receiveShadow = true;
  group.add(road);

  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe7d2ba, roughness: 0.78 })
  );
  const curbGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.11, map.halfD * 2));
  for (const sx of [-1, 1]) {
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(sx * 7.05, 0.055, 0);
    curb.receiveShadow = true;
    group.add(curb);
  }

  const stripeMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.65 })
  );
  const dashGeo = trackGeo(new THREE.PlaneGeometry(0.24, 2.2));
  for (let z = -map.halfD + 3; z < map.halfD - 2; z += 4.2) {
    const dash = new THREE.Mesh(dashGeo, stripeMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.022, z);
    group.add(dash);
  }

  // Painted pedestrian crosswalk bars at north & south ends of the center avenue
  const zebraMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.42 })
  );
  const zebraGeo = trackGeo(new THREE.PlaneGeometry(0.75, 2.2));
  for (const zz of [-13.5, 13.5]) {
    for (let x = -5.2; x <= 5.2; x += 1.72) {
      const bar = new THREE.Mesh(zebraGeo, zebraMat);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(x, 0.021, zz);
      group.add(bar);
    }
  }

  // Team A (blue) & Team B (coral) ground spawn zone markers
  const teamZoneGeo = trackGeo(new THREE.PlaneGeometry(6.5, map.halfD * 1.45));
  const zoneAMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14 })
  );
  const zoneA = new THREE.Mesh(teamZoneGeo, zoneAMat);
  zoneA.rotation.x = -Math.PI / 2;
  zoneA.position.set(-map.halfW + 3.8, 0.024, 0);
  const zoneBMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.14 })
  );
  const zoneB = new THREE.Mesh(teamZoneGeo, zoneBMat);
  zoneB.rotation.x = -Math.PI / 2;
  zoneB.position.set(map.halfW - 3.8, 0.024, 0);
  group.add(zoneA, zoneB);

  // Proportionally tiled plaster walls so brick/stucco grain never stretches!
  const makeWallMat = (span: number) => {
    const wt = textures.plaster.map.clone();
    wt.needsUpdate = true;
    wt.wrapS = THREE.RepeatWrapping;
    wt.wrapT = THREE.RepeatWrapping;
    wt.repeat.set(Math.max(2, Math.round(span / 4.2)), 2);
    texDisposables.push(wt);
    return trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd98a5f,
        map: wt,
        roughness: 0.84,
        metalness: 0.04,
      })
    );
  };

  const capMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1d9c0, roughness: 0.72 })
  );
  const archDoorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b2114, roughness: 0.88, metalness: 0.12 })
  );
  const lanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 1.7,
      roughness: 0.15,
    })
  );
  const bracketMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 })
  );
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.78,
  });
  disposables.push(glowMat);

  for (const cover of map.covers) {
    if (cover.kind === 'wall') {
      const alongX = cover.w > cover.d;
      const span = alongX ? cover.w : cover.d;
      const wMat = makeWallMat(span);

      const wall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(cover.w, cover.h, cover.d)),
        wMat
      );
      wall.position.set(cover.x, cover.y, cover.z);
      wall.receiveShadow = true;
      wall.castShadow = true;
      group.add(wall);

      // Decorative terracotta frieze cap band + stone coping
      const cap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(cover.w + 0.34, 0.36, cover.d + 0.34)),
        capMat
      );
      cap.position.set(cover.x, cover.h + 0.12, cover.z);
      group.add(cap);

      // Arched Moroccan Kasbah Medina gate centered on each wall
      const inwardPos = alongX
        ? cover.z < 0 ? cover.z + cover.d / 2 + 0.08 : cover.z - cover.d / 2 - 0.08
        : cover.x < 0 ? cover.x + cover.w / 2 + 0.08 : cover.x - cover.w / 2 - 0.08;
      const gateGroup = new THREE.Group();
      gateGroup.position.set(
        alongX ? cover.x : inwardPos,
        0,
        alongX ? inwardPos : cover.z
      );
      if (!alongX) gateGroup.rotation.y = Math.PI / 2;
      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 3.8, 0.24)), capMat);
      frame.position.y = 1.9;
      const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.5, 3.2, 0.32)), archDoorMat);
      door.position.y = 1.6;
      const archCap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(1.75, 1.75, 0.32, 16, 1, false, 0, Math.PI)),
        archDoorMat
      );
      archCap.rotation.z = Math.PI / 2;
      archCap.rotation.y = Math.PI / 2;
      archCap.position.y = 3.2;
      const archFrame = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(2.3, 2.3, 0.22, 16, 1, false, 0, Math.PI)),
        capMat
      );
      archFrame.rotation.z = Math.PI / 2;
      archFrame.rotation.y = Math.PI / 2;
      archFrame.position.y = 3.2;
      gateGroup.add(frame, archFrame, door, archCap);
      group.add(gateGroup);

      // Kasbah merlons along wall top
      const merlonGeo = trackGeo(
        new THREE.BoxGeometry(alongX ? 1.25 : cover.w + 0.16, 0.68, alongX ? cover.d + 0.16 : 1.25)
      );
      for (let t = -span / 2 + 2; t < span / 2 - 1; t += 4.2) {
        const merlon = new THREE.Mesh(merlonGeo, wMat);
        merlon.position.set(
          alongX ? cover.x + t : cover.x,
          cover.h + 0.58,
          alongX ? cover.z : cover.z + t
        );
        group.add(merlon);
      }

      // Warm hanging wall lanterns with dark iron bracket & additive halo glow
      const lampGeo = trackGeo(new THREE.BoxGeometry(0.3, 0.46, 0.3));
      const brkGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.1, 0.42));
      for (let t = -span / 2 + 6; t < span / 2 - 5; t += 9.5) {
        const lx = alongX ? cover.x + t : inwardPos + (cover.x < 0 ? 0.22 : -0.22);
        const lz = alongX ? inwardPos + (cover.z < 0 ? 0.22 : -0.22) : cover.z + t;

        const brk = new THREE.Mesh(brkGeo, bracketMat);
        brk.position.set(lx, 3.72, lz);
        if (!alongX) brk.rotation.y = Math.PI / 2;
        const lamp = new THREE.Mesh(lampGeo, lanternMat);
        lamp.position.set(lx, 3.4, lz);
        const glow = new THREE.Sprite(glowMat);
        glow.scale.set(2.4, 2.4, 1);
        glow.position.set(lx, 3.4, lz);
        group.add(brk, lamp, glow);
      }
    } else if (cover.kind === 'crate') {
      group.add(buildCrateMesh(cover, crateTex, shadowMat, trackGeo, trackMat));
    } else if (cover.kind === 'car') {
      group.add(buildVehicleMesh(cover, textures, shadowMat, trackGeo, trackMat));
    } else if (cover.kind === 'tree') {
      group.add(buildTreeMesh(cover, shadowMat, trackGeo, trackMat));
    } else if (cover.kind === 'planter') {
      // Collision-only: the planter curb mesh is drawn by buildTreeMesh.
    }
  }

  // Overhead Moroccan festoon string lights crisscrossing high over the courtyard
  const cableMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0x261a24, transparent: true, opacity: 0.72 })
  );
  const bulbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  const bulbGeo = trackGeo(new THREE.SphereGeometry(0.11, 6, 6));
  const stringPairs: Array<[THREE.Vector3, THREE.Vector3]> = [
    [new THREE.Vector3(-map.halfW + 0.4, 6.2, -12), new THREE.Vector3(map.halfW - 0.4, 6.2, -12)],
    [new THREE.Vector3(-map.halfW + 0.4, 6.2, 0), new THREE.Vector3(map.halfW - 0.4, 6.2, 0)],
    [new THREE.Vector3(-map.halfW + 0.4, 6.2, 12), new THREE.Vector3(map.halfW - 0.4, 6.2, 12)],
  ];
  for (const [pA, pB] of stringPairs) {
    const pts: THREE.Vector3[] = [];
    const segs = 14;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const pt = new THREE.Vector3().lerpVectors(pA, pB, t);
      pt.y -= Math.sin(t * Math.PI) * 1.15;
      pts.push(pt);
      if (i > 0 && i < segs && i % 2 === 0) {
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.copy(pt).add(new THREE.Vector3(0, -0.08, 0));
        const halo = new THREE.Sprite(glowMat);
        halo.scale.set(1.3, 1.3, 1);
        halo.position.copy(bulb.position);
        group.add(bulb, halo);
      }
    }
    const lineGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(pts));
    group.add(new THREE.Line(lineGeo, cableMat));
  }

  // Surrounding 360° Medina skyline with riads, domes, Koutoubia-style minarets & lit window grids
  const skyColors = [0xa8604c, 0x864c52, 0x6b3f52, 0xb57250];
  const domeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe6cbb2, roughness: 0.72, metalness: 0.08 })
  );
  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.9 })
  );
  const winMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.78 })
  );
  const winGeo = trackGeo(new THREE.PlaneGeometry(0.85, 1.25));

  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const radius = 37 + (i % 3) * 8.5;
    const bx = Math.cos(ang) * radius;
    const bz = Math.sin(ang) * radius * 0.88;
    const bw = 6.5 + (i % 4) * 2.4;
    const bh = 9.5 + (i % 5) * 4.2;
    const bd = 6.5 + ((i + 1) % 3) * 2.4;
    const bMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: skyColors[i % skyColors.length],
        roughness: 0.88,
      })
    );
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bw, bh, bd)), bMat);
    tower.position.set(bx, bh / 2 - 0.5, bz);
    group.add(tower);

    // Koutoubia-style Minaret spires on every 6th tower
    if (i % 6 === 1) {
      const spire = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, bh + 9, 3.2)), bMat);
      spire.position.set(bx, (bh + 9) / 2, bz);
      const topBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 2.5, 1.7)), domeMat);
      topBox.position.set(bx, bh + 10.2, bz);
      const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.85, 12, 10)), goldMat);
      dome.position.set(bx, bh + 11.7, bz);
      group.add(spire, topBox, dome);
    } else if (i % 4 === 0) {
      // Classic Medina whitewashed rooftop dome
      const dome = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(bw * 0.28, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2)),
        domeMat
      );
      dome.position.set(bx, bh - 0.5, bz);
      group.add(dome);
    }

    // Lit window pairs facing inward
    if (i % 2 === 0) {
      for (const wy of [bh * 0.45, bh * 0.72]) {
        const wMesh = new THREE.Mesh(winGeo, winMat);
        wMesh.position.set(bx * 0.85, wy, bz * 0.85);
        wMesh.lookAt(0, wy, 0);
        group.add(wMesh);
      }
    }
  }

  return {
    group,
    dispose: () => {
      for (const t of texDisposables) t.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
