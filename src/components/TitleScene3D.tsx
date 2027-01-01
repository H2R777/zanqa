import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CharacterId } from '../shared/types';
import { FpsCap, GraphicsQuality, getQualityProfile } from '../game3d/graphicsSettings';
import { createFramePacer, detectSoftwareGl } from '../game3d/glUtils';
import { createGameTextures, createSkyDome } from '../game3d/textures';
import {
  RunnerRig,
  animateRunnerRig,
  buildEchoBeacon,
  buildPlatformMesh,
  buildRunnerRig,
  createExternalRig,
  ensureExternalCharacters,
  getExternalTemplate,
} from '../game3d/models';
import { LevelPalette, Platform } from '../game/levels';
import { buildWeaponMesh } from '../game3d/arenaModels';

const TITLE_PALETTE: LevelPalette = {
  skyStops: ['#241243', '#6d2f5e', '#d95f38', '#ffb347'],
  farBuilding: '#7a4a2c',
  midBuilding: '#96603a',
  windowGlow: '#ffd88a',
  sunInner: '#fff3cf',
  sunMid: '#ffb74d',
  sunOuter: '#f97316',
  fogHex: '#e08a52',
  keyHex: '#ffb066',
  hemiSkyHex: '#ffd9b0',
  hemiGroundHex: '#b07a4a',
};

interface TitleScene3DProps {
  quality: GraphicsQuality;
  fpsCap: FpsCap;
  selectedCharacter: CharacterId;
  gender: 'male' | 'female';
  /** Squad mates standing beside the hero in the lobby scene. */
  companions?: Array<{ key: string; character: CharacterId }>;
}

export function TitleScene3D({ quality, fpsCap, selectedCharacter, gender, companions }: TitleScene3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFallback, setWebglFallback] = useState(false);
  const selectedCharRef = useRef<CharacterId>(selectedCharacter);
  const genderRef = useRef<'male' | 'female'>(gender);
  const pacerRef = useRef<{ setFpsCap: (cap: FpsCap) => void } | null>(null);

  useEffect(() => {
    selectedCharRef.current = selectedCharacter;
  }, [selectedCharacter]);

  useEffect(() => {
    genderRef.current = gender;
  }, [gender]);

  const companionsRef = useRef<Array<{ key: string; character: CharacterId }>>(companions ?? []);
  // Mirror during render too, so the very next animation frame already sees
  // the newest roster (effect-only sync could lag a frame behind on joins).
  companionsRef.current = companions ?? companionsRef.current;

  useEffect(() => {
    pacerRef.current?.setFpsCap(fpsCap);
  }, [fpsCap]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const isSw = detectSoftwareGl();
      const isTouchMobile =
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches ||
          Math.min(window.innerWidth, window.innerHeight) <= 760);
      const profile = getQualityProfile(quality);
      const useShadows = profile.shadows && !isSw && !isTouchMobile;
      const useBloom = profile.bloom && !isSw && !isTouchMobile;

      renderer = new THREE.WebGLRenderer({
        antialias: profile.antialias && !isSw && !isTouchMobile,
        powerPreference: isTouchMobile ? 'default' : 'high-performance',
        alpha: false,
        failIfMajorPerformanceCaveat: false,
      });
      const glRenderer = renderer;
      renderer.setPixelRatio(
        isSw
          ? 1
          : Math.min(window.devicePixelRatio || 1, isTouchMobile ? 1.5 : profile.maxPixelRatio)
      );
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = useShadows;
      if (useShadows) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(new THREE.Color(TITLE_PALETTE.fogHex), 0.009);

      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envTarget.texture;
        pmrem.dispose();
      } catch {
        envTarget = null;
      }

      const sunDir = new THREE.Vector3(-0.28, 0.1, -1.0).normalize();
      const sky = createSkyDome(TITLE_PALETTE.skyStops, sunDir);
      scene.add(sky.mesh);

    const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 260);
    camera.position.set(1.6, 4.4, 13.5);
    camera.lookAt(0.4, 2.2, -6);

    // Golden-hour key light + cool dusk sky fill + cyan urban rim accent
    const hemi = new THREE.HemisphereLight(
      new THREE.Color(TITLE_PALETTE.hemiSkyHex),
      new THREE.Color(TITLE_PALETTE.hemiGroundHex),
      0.95
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(new THREE.Color(TITLE_PALETTE.keyHex), 2.75);
    sun.position.set(-9, 6.5, -20);
    if (useShadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 70;
      sun.shadow.camera.left = -20;
      sun.shadow.camera.right = 20;
      sun.shadow.camera.top = 18;
      sun.shadow.camera.bottom = -12;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.025;
    }
    scene.add(sun);

    const frontFill = new THREE.DirectionalLight(0xffb88c, 0.95);
    frontFill.position.set(10, 9, 14);
    scene.add(frontFill);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.35);
    rim.position.set(12, 8, -10);
    scene.add(rim);

    const maxAniso = isSw ? 1 : Math.min(profile.anisotropy, renderer.capabilities.getMaxAnisotropy());
    const textures = createGameTextures(maxAniso, profile.textureSize, profile.normalMaps);
    const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];

    // ── Golden Oasis backdrop: sand sea, kasbah fortress, palms & pond ──
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xda9750, roughness: 1, metalness: 0 });
    disposables.push(sandMat);
    const groundGeo = new THREE.CircleGeometry(130, 48);
    groundGeo.rotateX(-Math.PI / 2);
    disposables.push(groundGeo);
    const sandGround = new THREE.Mesh(groundGeo, sandMat);
    sandGround.position.set(0, 0, -18);
    sandGround.receiveShadow = true;
    scene.add(sandGround);

    // Rolling dune ridges fading into the warm haze
    const makeDune = (w: number, d: number, h: number, color: number, seed: number) => {
      const geo = new THREE.PlaneGeometry(w, d, 56, 18);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const ridge = Math.exp(-Math.pow(z / (d * 0.3), 2));
        const wob = 0.74 + 0.26 * Math.sin(x * 0.11 + seed) + 0.12 * Math.sin(x * 0.033 + seed * 2.7);
        pos.setY(i, h * ridge * wob - 0.5);
      }
      geo.computeVertexNormals();
      disposables.push(geo);
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 });
      disposables.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      return mesh;
    };
    const duneFar = makeDune(280, 80, 17, 0xcf8448, 1.7);
    duneFar.position.set(-6, -0.4, -58);
    scene.add(duneFar);
    const duneLeft = makeDune(180, 48, 9, 0xd89454, 4.2);
    duneLeft.position.set(-38, -0.3, -30);
    duneLeft.rotation.y = 0.45;
    scene.add(duneLeft);
    const duneRight = makeDune(180, 48, 8, 0xd28e4e, 8.9);
    duneRight.position.set(40, -0.3, -27);
    duneRight.rotation.y = -0.5;
    scene.add(duneRight);
    const duneNear = makeDune(150, 30, 4.2, 0xdd9a50, 2.6);
    duneNear.position.set(2, -0.5, -17);
    scene.add(duneNear);

    // Moroccan kasbah: tapered mud-brick towers with stepped merlon crowns
    const mudMat = new THREE.MeshStandardMaterial({ map: textures.plaster.map, color: 0xd09a5f, roughness: 0.95 });
    const mudDarkMat = new THREE.MeshStandardMaterial({ color: 0xa9743f, roughness: 1 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x4a2b12, roughness: 0.9 });
    const litWindowMat = new THREE.MeshStandardMaterial({
      color: 0x3a2408, emissive: new THREE.Color('#ffb74d'), emissiveIntensity: 1.6, roughness: 0.6,
    });
    disposables.push(mudMat, mudDarkMat, doorMat, litWindowMat);

    const addMerlons = (parent: THREE.Group, cx: number, cz: number, w: number, d: number, topY: number, mat: THREE.Material) => {
      const geo = new THREE.BoxGeometry(0.34, 0.44, 0.2);
      disposables.push(geo);
      const step = 0.64;
      for (let x = -w / 2 + 0.32; x <= w / 2 - 0.31; x += step) {
        for (const zz of [-d / 2 + 0.07, d / 2 - 0.07]) {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(cx + x, topY + 0.22, cz + zz);
          parent.add(m);
        }
      }
      for (let z = -d / 2 + 0.6; z <= d / 2 - 0.59; z += step) {
        for (const xx of [-w / 2 + 0.07, w / 2 - 0.07]) {
          const m = new THREE.Mesh(geo, mat);
          m.rotation.y = Math.PI / 2;
          m.position.set(cx + xx, topY + 0.22, cz + z);
          parent.add(m);
        }
      }
    };

    const addKasbahTower = (parent: THREE.Group, x: number, z: number, w: number, h: number, mat: THREE.Material) => {
      const geo = new THREE.CylinderGeometry(w * 0.62, w * 0.72, h, 4, 1);
      geo.rotateY(Math.PI / 4);
      disposables.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, h / 2, z);
      mesh.castShadow = useShadows;
      mesh.receiveShadow = true;
      parent.add(mesh);
      addMerlons(parent, x, z, w * 0.9, w * 0.9, h, mat);
    };

    const buildKasbah = () => {
      const g = new THREE.Group();
      const wallFB = new THREE.BoxGeometry(6.4, 3.4, 0.55);
      disposables.push(wallFB);
      for (const zz of [-2.15, 2.15]) {
        const wall = new THREE.Mesh(wallFB, mudDarkMat);
        wall.position.set(0, 1.7, zz);
        wall.castShadow = useShadows;
        wall.receiveShadow = true;
        g.add(wall);
      }
      const wallLR = new THREE.BoxGeometry(0.55, 3.4, 4.4);
      disposables.push(wallLR);
      for (const xx of [-3.15, 3.15]) {
        const wall = new THREE.Mesh(wallLR, mudDarkMat);
        wall.position.set(xx, 1.7, 0);
        wall.castShadow = useShadows;
        wall.receiveShadow = true;
        g.add(wall);
      }
      addKasbahTower(g, -3.15, -2.15, 2.1, 4.8, mudMat);
      addKasbahTower(g, 3.15, -2.15, 2.1, 4.8, mudMat);
      addKasbahTower(g, -3.15, 2.15, 2.1, 5.2, mudMat);
      addKasbahTower(g, 3.15, 2.15, 2.1, 5.2, mudMat);
      addKasbahTower(g, 0, -1.1, 3.0, 7.4, mudMat);
      const doorGeo = new THREE.BoxGeometry(1.05, 1.6, 0.12);
      disposables.push(doorGeo);
      const door = new THREE.Mesh(doorGeo, doorMat);
      door.position.set(0, 0.8, 2.46);
      g.add(door);
      const winGeo = new THREE.BoxGeometry(0.26, 0.36, 0.08);
      disposables.push(winGeo);
      const winPos: Array<[number, number, number]> = [
        [-0.6, 4.4, 0.42], [0.6, 4.4, 0.42], [0, 5.7, 0.42],
        [-3.15, 3.4, 3.24], [3.15, 3.8, 3.24],
        [-1.85, 2.2, 2.47], [1.85, 2.5, 2.47],
      ];
      for (const [x, y, z] of winPos) {
        const win = new THREE.Mesh(winGeo, litWindowMat);
        win.position.set(x, y, z);
        g.add(win);
      }
      return g;
    };

    const kasbahMain = buildKasbah();
    kasbahMain.position.set(-10.5, 0, -16);
    kasbahMain.rotation.y = 0.38;
    kasbahMain.scale.setScalar(1.2);
    scene.add(kasbahMain);
    const kasbahFar = buildKasbah();
    kasbahFar.position.set(15, 0, -27);
    kasbahFar.rotation.y = -0.3;
    kasbahFar.scale.setScalar(0.85);
    scene.add(kasbahFar);

    // Date palms framing the terrace
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 1 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x4f7f36, roughness: 0.9, side: THREE.DoubleSide });
    const frondMat2 = new THREE.MeshStandardMaterial({ color: 0x649544, roughness: 0.9, side: THREE.DoubleSide });
    const dateMat = new THREE.MeshStandardMaterial({ color: 0xd98a2b, roughness: 0.7 });
    disposables.push(trunkMat, frondMat, frondMat2, dateMat);

    const frondGeo = new THREE.PlaneGeometry(0.36, 2.5, 1, 8);
    frondGeo.rotateX(-Math.PI / 2);
    frondGeo.translate(0, 0, -1.25);
    {
      const fp = frondGeo.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const t = THREE.MathUtils.clamp(-fp.getZ(i) / 2.5, 0, 1);
        fp.setX(i, fp.getX(i) * (1 - t * 0.78));
        fp.setY(i, t * 2.5 * 0.34 - t * t * 1.05);
      }
      frondGeo.computeVertexNormals();
    }
    disposables.push(frondGeo);

    const buildPalm = (height: number, lean: number, leanAngle: number) => {
      const g = new THREE.Group();
      const trunkGeo = new THREE.CylinderGeometry(0.09, 0.17, height, 7, 6);
      trunkGeo.translate(0, height / 2, 0);
      const tp = trunkGeo.attributes.position;
      for (let i = 0; i < tp.count; i++) {
        const t = THREE.MathUtils.clamp(tp.getY(i) / height, 0, 1);
        const off = lean * t * t * height * 0.32;
        tp.setX(i, tp.getX(i) + Math.cos(leanAngle) * off);
        tp.setZ(i, tp.getZ(i) + Math.sin(leanAngle) * off);
      }
      trunkGeo.computeVertexNormals();
      disposables.push(trunkGeo);
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.castShadow = useShadows;
      g.add(trunk);
      const crown = new THREE.Group();
      crown.position.set(
        Math.cos(leanAngle) * lean * height * 0.32,
        height,
        Math.sin(leanAngle) * lean * height * 0.32
      );
      const frondCount = 10;
      for (let i = 0; i < frondCount; i++) {
        const frond = new THREE.Mesh(frondGeo, i % 2 === 0 ? frondMat : frondMat2);
        frond.rotation.y = (i / frondCount) * Math.PI * 2 + (i % 3) * 0.18;
        crown.add(frond);
      }
      const nutGeo = new THREE.SphereGeometry(0.1, 8, 6);
      disposables.push(nutGeo);
      for (let i = 0; i < 3; i++) {
        const nut = new THREE.Mesh(nutGeo, dateMat);
        const a = (i / 3) * Math.PI * 2;
        nut.position.set(Math.cos(a) * 0.16, -0.12, Math.sin(a) * 0.16);
        crown.add(nut);
      }
      g.add(crown);
      return g;
    };

    const palmSpots: Array<[number, number, number, number, number]> = [
      [-7.4, 0.2, 4.6, 0.5, 0.9],
      [6.8, 1.8, 5.2, 0.45, 2.4],
      [-7.6, -2.5, 5.8, 0.35, 1.4],
      [8.2, -1.5, 4.4, 0.55, 2.9],
      [-4.2, -5.5, 3.8, 0.6, 1.1],
      [6.5, -6.5, 5.0, 0.4, 2.2],
    ];
    for (const [x, z, h, lean, ang] of palmSpots) {
      const palm = buildPalm(h, lean, ang);
      palm.position.set(x, 0, z);
      scene.add(palm);
    }

    // Oasis pond with sandy rim, rocks and grass tufts
    const pondMat = new THREE.MeshStandardMaterial({ color: 0x2f7fa8, roughness: 0.12, metalness: 0.5, envMapIntensity: 1.5 });
    const pondGeo = new THREE.CircleGeometry(2.2, 36);
    pondGeo.rotateX(-Math.PI / 2);
    disposables.push(pondMat, pondGeo);
    const pond = new THREE.Mesh(pondGeo, pondMat);
    pond.position.set(-4.3, 0.07, 1.0);
    scene.add(pond);
    const rimGeo = new THREE.TorusGeometry(2.2, 0.22, 8, 36);
    rimGeo.rotateX(Math.PI / 2);
    disposables.push(rimGeo);
    const pondRim = new THREE.Mesh(rimGeo, sandMat);
    pondRim.scale.set(1, 0.45, 1);
    pondRim.position.set(-4.3, 0.05, 1.0);
    scene.add(pondRim);

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9c7a55, roughness: 1, flatShading: true });
    disposables.push(rockMat);
    const rockSpots: Array<[number, number, number, number]> = [
      [2.6, 0.9, 0.8, 1.2], [6.9, -1.8, 0.6, 2.4], [-3.4, 1.2, 0.7, 0.6], [3.4, -3.2, 0.5, 3.4], [-6.2, -0.8, 0.9, 2.0],
    ];
    for (const [x, z, s, rot] of rockSpots) {
      const geo = new THREE.IcosahedronGeometry(0.5, 0);
      disposables.push(geo);
      const rock = new THREE.Mesh(geo, rockMat);
      rock.position.set(x, 0.18 * s, z);
      rock.scale.set(s, s * 0.62, s * 0.85);
      rock.rotation.y = rot;
      rock.castShadow = useShadows;
      rock.receiveShadow = true;
      scene.add(rock);
    }

    const tuftMat = new THREE.MeshStandardMaterial({ color: 0x5d8a3c, roughness: 1 });
    const tuftGeo = new THREE.ConeGeometry(0.17, 0.55, 6);
    disposables.push(tuftMat, tuftGeo);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const tuft = new THREE.Mesh(tuftGeo, tuftMat);
      tuft.position.set(-4.3 + Math.cos(a) * 2.5, 0.24, 1.0 + Math.sin(a) * 2.5);
      tuft.rotation.z = Math.cos(a) * 0.18;
      scene.add(tuft);
    }

    // Sandstone terrace the hero stands on (same spot as the old rooftop deck)
    const heroDeck: Platform = {
      id: 'title-hero-deck',
      x: 40,
      y: 260,
      w: 360,
      h: 220,
      style: 'stah',
      color: '#c98d54',
      hasDish: false,
      hasPlant: true,
      hasLaundry: true,
      hasNeonSign: 'amber',
    };
    const heroBuilt = buildPlatformMesh(heroDeck, 360, textures, profile.propDensity);
    heroBuilt.group.position.set(4.1, -0.35, 6.1);
    heroBuilt.group.rotation.y = -0.22;
    disposables.push(...heroBuilt.disposables);
    scene.add(heroBuilt.group);

    // 3D Arabic "الزنقة" Backdrop strictly BEHIND the hero character (z=3.9 < hero z=7.2)
    const titleCanvas = document.createElement('canvas');
    titleCanvas.width = 1280;
    titleCanvas.height = 440;
    const titleCtx = titleCanvas.getContext('2d');
    const titleTexture = new THREE.CanvasTexture(titleCanvas);
    titleTexture.colorSpace = THREE.SRGBColorSpace;
    titleTexture.anisotropy = maxAniso;

    const drawArabicTitle = () => {
      if (!titleCtx) return;
      titleCtx.clearRect(0, 0, titleCanvas.width, titleCanvas.height);
      titleCtx.save();
      titleCtx.direction = 'rtl';
      titleCtx.textAlign = 'center';
      titleCtx.textBaseline = 'middle';
      titleCtx.font = '900 250px "Cairo", "Segoe UI", Tahoma, sans-serif';

      // Soft golden sunset glow behind letters
      titleCtx.shadowColor = 'rgba(249, 115, 22, 0.72)';
      titleCtx.shadowBlur = 32;
      titleCtx.shadowOffsetY = 10;

      // Thick dark espresso outline
      titleCtx.lineJoin = 'round';
      titleCtx.lineWidth = 22;
      titleCtx.strokeStyle = '#3b1605';
      titleCtx.strokeText('الزنقة', titleCanvas.width / 2, titleCanvas.height / 2 + 12);

      // Warm Moroccan gold vertical gradient fill
      titleCtx.shadowColor = 'transparent';
      const grad = titleCtx.createLinearGradient(0, 60, 0, titleCanvas.height - 60);
      grad.addColorStop(0, '#fffaf0');
      grad.addColorStop(0.52, '#fde68a');
      grad.addColorStop(1, '#ea580c');
      titleCtx.fillStyle = grad;
      titleCtx.fillText('الزنقة', titleCanvas.width / 2, titleCanvas.height / 2 + 12);
      titleCtx.restore();
      titleTexture.needsUpdate = true;
    };
    drawArabicTitle();

    // Re-draw once Cairo webfont finishes loading so Arabic shaping is razor-sharp
    let fontsCancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.load) {
      void document.fonts
        .load('900 250px "Cairo"')
        .then(() => {
          if (!fontsCancelled) drawArabicTitle();
        })
        .catch(() => {});
    }

    const titleGeo = new THREE.PlaneGeometry(8.1, 2.78);
    const titleMat = new THREE.MeshBasicMaterial({
      map: titleTexture,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });
    const titleMesh = new THREE.Mesh(titleGeo, titleMat);
    titleMesh.position.set(0.72, 4.88, 3.55);
    scene.add(titleMesh);
    disposables.push(titleGeo, titleMat);

    // Proportioned 3D Hero Runner standing closer to camera, in front of "الزنقة"
    // External male/female GLB characters when present (loaded once per
    // session); procedural rigs otherwise. The tick loop rebuilds rigs
    // once the templates arrive.
    ensureExternalCharacters();
    const makeTitleRig = (chId: CharacterId, withWeapon: boolean, gender: 'male' | 'female'): RunnerRig => {
      const t = getExternalTemplate(gender);
      if (!t) {
        const rig = buildRunnerRig(chId, withWeapon, textures, gender);
        if (withWeapon) { rig.weaponPivot.add(buildWeaponMesh('ak47').group); rig.hasWeapon = true; }
        return rig;
      }
      const rig = createExternalRig(t, chId, gender);
      if (withWeapon) { rig.weaponPivot.add(buildWeaponMesh('ak47').group); rig.hasWeapon = true; }
      return rig;
    };

    let heroRig: RunnerRig = makeTitleRig(selectedCharRef.current, false, genderRef.current);
    heroRig.group.position.set(0.85, 2.42, 7.2);
    heroRig.group.rotation.y = 0;
    heroRig.group.scale.setScalar(1.24);
    heroRig.auraRing.visible = false;
    scene.add(heroRig.group);

    // Squad companions standing beside the hero (their characters appear
    // next to yours as soon as they join your squad/room).
    const companionRigs = new Map<string, { rig: RunnerRig; character: CharacterId }>();
    const COMPANION_SLOTS: Array<[number, number]> = [
      [-1.3, 0.2],
      [1.3, 0.2],
      [-2.35, 0.45],
      [2.35, 0.45],
    ];

    // Floating Golden Brass Echo Beacons
    const echoCoords: Array<[number, number, number]> = [
      [-6.5, 4.7, -1.6],
      [-0.8, 6.2, -5.0],
      [7.6, 4.9, -1.8],
      [-8.6, 5.4, -6.2],
    ];
    const echoes: ReturnType<typeof buildEchoBeacon>[] = [];
    for (const [x, y, z] of echoCoords) {
      const e = buildEchoBeacon();
      e.group.position.set(x, y, z);
      e.group.userData.baseY = y;
      echoes.push(e);
      scene.add(e.group);
    }

    // Solo lobby orbit: drag to rotate the camera around the hero.
    // Disabled (and eased back to the default framing) while companions stand in the lobby.
    const ORBIT_PIVOT = { x: 0.8, y: 3.7, z: 6.0 };
    // Palm crowns / water tank / antenna mast volumes the orbit camera must stay out of [x, z, radius, topY]
    const ORBIT_OBSTACLES: Array<[number, number, number, number]> = [
      [-7.4, 0.2, 1.3, 7], [6.8, 1.8, 1.3, 7.5], [-7.6, -2.5, 1.3, 8], [8.2, -1.5, 1.3, 7],
      [-4.2, -5.5, 1.2, 6.5], [6.5, -6.5, 1.2, 7.5],
      [1.27, 3.9, 0.85, 4.4], [7.8, 5.16, 0.55, 4.8],
    ];
    let orbitYawT = 0, orbitPitchT = 0, orbitYaw = 0, orbitPitch = 0;
    let orbitDragging = false, orbitPointerId = -1, orbitLastX = 0, orbitLastY = 0, orbitCursor = '';
    // Listeners live on window because the lobby overlay (lobby-body, z-10)
    // sits above the canvas; drags starting on UI controls/modals are ignored.
    const onOrbitDown = (e: PointerEvent) => {
      if (companionsRef.current.length > 0) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('button, a, input, select, textarea, [role="button"], [role="dialog"], [data-testid*="modal"]')) return;
      orbitDragging = true;
      orbitPointerId = e.pointerId;
      orbitLastX = e.clientX;
      orbitLastY = e.clientY;
    };
    const onOrbitMove = (e: PointerEvent) => {
      if (!orbitDragging || e.pointerId !== orbitPointerId) return;
      const dx = e.clientX - orbitLastX;
      const dy = e.clientY - orbitLastY;
      orbitLastX = e.clientX;
      orbitLastY = e.clientY;
      orbitYawT = THREE.MathUtils.clamp(orbitYawT + dx * 0.0045, -0.9, 0.9);
      orbitPitchT = THREE.MathUtils.clamp(orbitPitchT - dy * 0.0032, -0.22, 0.5);
    };
    const onOrbitEnd = (e: PointerEvent) => {
      if (e.pointerId !== orbitPointerId) return;
      orbitDragging = false;
      orbitPointerId = -1;
    };
    window.addEventListener('pointerdown', onOrbitDown);
    window.addEventListener('pointermove', onOrbitMove);
    window.addEventListener('pointerup', onOrbitEnd);
    window.addEventListener('pointercancel', onOrbitEnd);

    // Optional subtle bloom post-processing (High preset on real desktop GPUs only)
    let composer: EffectComposer | null = null;
    if (useBloom) {
      try {
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        const bloomPass = new UnrealBloomPass(
          new THREE.Vector2(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight)),
          0.26,
          0.42,
          0.88
        );
        composer.addPass(bloomPass);
      } catch {
        if (composer) {
          try {
            composer.dispose();
          } catch {
            // ignore
          }
        }
        composer = null;
      }
    }

    const resize = () => {
      const w = Math.max(1, container.clientWidth || window.innerWidth || 1280);
      const h = Math.max(1, container.clientHeight || window.innerHeight || 720);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      glRenderer.setSize(w, h, false);
      if (composer) composer.setSize(w, h);
    };
    resize();
    window.addEventListener('resize', resize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(container);

    let lost = false;
    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
    };
    const onRestored = () => {
      lost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const pacer = createFramePacer(renderer.getContext(), isSw, fpsCap);
    pacerRef.current = pacer;

    let t = 0;
    let last = performance.now();
    let active = true;

    const tick = () => {
      if (!active) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      t += dt;

      if (
        heroRig.characterId !== selectedCharRef.current ||
        heroRig.gender !== genderRef.current ||
        (!heroRig.extMixer && !!getExternalTemplate(genderRef.current))
      ) {
        scene.remove(heroRig.group);
        heroRig.dispose();
        heroRig = makeTitleRig(selectedCharRef.current, false, genderRef.current);
        heroRig.group.position.set(0.85, 2.42, 7.2);
        heroRig.group.rotation.y = 0;
        heroRig.group.scale.setScalar(1.24);
        heroRig.auraRing.visible = false;
        scene.add(heroRig.group);
      }

      if (!lost) {
        // Gentle cinematic handheld drift keeping closer hero + rear "الزنقة" well-framed
        const isPortrait = camera.aspect < 1;
        const camBaseZ = isPortrait ? 16.4 : 11.8;
        const soloOrbit = companionsRef.current.length === 0;
        if (!soloOrbit) { orbitYawT = 0; orbitPitchT = 0; }
        const orbitLerp = 1 - Math.exp(-dt * (orbitDragging ? 18 : 6));
        orbitYaw += (orbitYawT - orbitYaw) * orbitLerp;
        orbitPitch += (orbitPitchT - orbitPitch) * orbitLerp;
        const desiredCursor = soloOrbit ? (orbitDragging ? 'grabbing' : 'grab') : '';
        if (desiredCursor !== orbitCursor) { orbitCursor = desiredCursor; document.body.style.cursor = desiredCursor; }
        const swayScale = soloOrbit ? 1 - Math.min(1, Math.abs(orbitYawT) / 0.7) * 0.8 : 1;
        const baseX = (isPortrait ? 1.3 : 0.95) + Math.sin(t * 0.22) * 0.68 * swayScale;
        const baseY = (isPortrait ? 4.35 : 4.28) + Math.sin(t * 0.3) * 0.14 * swayScale;
        const ox = baseX - ORBIT_PIVOT.x;
        const oy = baseY - ORBIT_PIVOT.y;
        const oz = camBaseZ - ORBIT_PIVOT.z;
        const orbitRadius = Math.max(2, Math.hypot(ox, oy, oz));
        const yawNow = Math.atan2(ox, oz) + orbitYaw;
        // Never dip below deck-top height (3.35 world units) anywhere on the orbit
        const elevFloor = Math.asin(THREE.MathUtils.clamp((3.35 - ORBIT_PIVOT.y) / orbitRadius, -1, 1));
        const elevNow = Math.max(elevFloor, THREE.MathUtils.clamp(
          Math.asin(THREE.MathUtils.clamp(oy / orbitRadius, -1, 1)) + orbitPitch, -0.6, 0.9
        ));
        let camX = ORBIT_PIVOT.x + orbitRadius * Math.cos(elevNow) * Math.sin(yawNow);
        const camY = ORBIT_PIVOT.y + orbitRadius * Math.sin(elevNow);
        let camZ = ORBIT_PIVOT.z + orbitRadius * Math.cos(elevNow) * Math.cos(yawNow);
        // Push the camera out of palm / tank / mast volumes so orbiting never clips the decor
        for (const [obX, obZ, obR, obTop] of ORBIT_OBSTACLES) {
          if (camY >= obTop) continue;
          const dx = camX - obX, dz = camZ - obZ;
          const d2 = dx * dx + dz * dz;
          if (d2 < obR * obR && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            camX = obX + (dx / d) * obR;
            camZ = obZ + (dz / d) * obR;
          }
        }
        camera.position.set(camX, camY, camZ);
        camera.lookAt(ORBIT_PIVOT.x, ORBIT_PIVOT.y + 0.05, ORBIT_PIVOT.z - 0.6);

        animateRunnerRig(
          heroRig,
          {
            vx: 0,
            vy: 0,
            onGround: true,
            facing: 1,
            yaw: -0.44,
            runCycle: 0,
            wallSlideSide: 0,
            vaultTimer: 0,
            dashTimer: 0,
            rollTimer: 0,
            scaleX: 1,
            scaleY: 1,
            speakingLevel: 0,
            heroPose: true,
            time: t,
          },
          dt
        );

        // Reconcile companion rigs with the current squad roster.
        try {
          const wanted = companionsRef.current;
          for (const [key, entry] of [...companionRigs.entries()]) {
            if (!wanted.some((c) => c.key === key)) {
              scene.remove(entry.rig.group);
              entry.rig.dispose();
              companionRigs.delete(key);
            }
          }
          wanted.forEach((comp, i) => {
            let entry = companionRigs.get(comp.key);
            if (entry && entry.character !== comp.character) {
              scene.remove(entry.rig.group);
              entry.rig.dispose();
              companionRigs.delete(comp.key);
              entry = undefined;
            }
            if (entry && !entry.rig.extMixer && getExternalTemplate(comp.character === 'salma' ? 'female' : 'male')) {
              scene.remove(entry.rig.group);
              entry.rig.dispose();
              companionRigs.delete(comp.key);
              entry = undefined;
            }
            if (!entry) {
              const rig = makeTitleRig(comp.character, false, comp.character === 'salma' ? 'female' : 'male');
              const slot = COMPANION_SLOTS[i % COMPANION_SLOTS.length];
              rig.group.position.set(0.85 + slot[0], 2.42, 7.2 - slot[1]);
              rig.group.rotation.y = 0;
              rig.group.scale.setScalar(1.24);
              rig.auraRing.visible = false;
              scene.add(rig.group);
              entry = { rig, character: comp.character };
              companionRigs.set(comp.key, entry);
            }
            animateRunnerRig(
              entry.rig,
              {
                vx: 0,
                vy: 0,
                onGround: true,
                facing: 1,
                yaw: -0.44,
                runCycle: 0,
                wallSlideSide: 0,
                vaultTimer: 0,
                dashTimer: 0,
                rollTimer: 0,
                scaleX: 1,
                scaleY: 1,
                speakingLevel: 0,
                heroPose: true,
                time: t + i * 0.63,
              },
              dt
            );
          });
        } catch (err) {
          console.warn('[TITLE_3D_COMPANIONS]', err);
        }

        for (let i = 0; i < echoes.length; i++) {
          const g = echoes[i].group;
          g.rotation.y = t * 1.4 + i;
          g.position.y = (g.userData.baseY as number) + Math.sin(t * 2 + i * 1.3) * 0.3;
        }

        try {
          if (composer) composer.render();
          else glRenderer.render(scene, camera);
        } catch (err) {
          console.warn('[TITLE_3D_RENDER_FALLBACK]', err);
          lost = true;
          setWebglFallback(true);
        }
      }

      pacer.scheduleNext(tick);
    };
    pacer.scheduleNext(tick);
    setWebglFallback(false);

    return () => {
      active = false;
      fontsCancelled = true;
      pacer.cancel();
      pacerRef.current = null;
      ro?.disconnect();
      window.removeEventListener('resize', resize);
      glRenderer.domElement.removeEventListener('webglcontextlost', onLost);
      glRenderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      window.removeEventListener('pointerdown', onOrbitDown);
      window.removeEventListener('pointermove', onOrbitMove);
      window.removeEventListener('pointerup', onOrbitEnd);
      window.removeEventListener('pointercancel', onOrbitEnd);
      document.body.style.cursor = '';
      heroRig.dispose();
      for (const entry of companionRigs.values()) entry.rig.dispose();
      titleTexture.dispose();
      for (const e of echoes) e.dispose();
      for (const d of disposables) d.dispose();
      sky.dispose();
      textures.dispose();
      envTarget?.dispose();
      if (composer) composer.dispose();
      glRenderer.dispose();
    };
    } catch (err) {
      console.warn('[TITLE_3D_INIT_FALLBACK]', err);
      setWebglFallback(true);
      try {
        envTarget?.dispose();
        renderer?.dispose();
      } catch {
        // ignore
      }
      return;
    }
  }, [quality]);

  if (webglFallback) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none flex items-center justify-center overflow-hidden"
        style={{
          background:
            'radial-gradient(circle at 38% 28%, #ffd98a 0%, #e0663c 34%, #8a3a6b 68%, #2e1a52 100%)',
        }}
      >
        <div
          dir="rtl"
          className="font-black select-none -translate-y-8"
          style={{
            fontFamily: '"Cairo", "Segoe UI", Tahoma, sans-serif',
            fontSize: 'clamp(72px, 18vw, 180px)',
            lineHeight: 1,
            color: '#fde68a',
            textShadow: '0 8px 34px rgba(249, 115, 22, 0.7), 0 4px 0 #3b1605',
            opacity: 0.92,
          }}
        >
          الزنقة
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-auto"
      style={{
        background:
          'linear-gradient(180deg, #241243 0%, #6d2f5e 45%, #d95f38 80%, #b85c38 100%)',
      }}
    />
  );
}
