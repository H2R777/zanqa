import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CharacterId } from '../shared/types';
import { FpsCap, GraphicsQuality, getQualityProfile } from '../game3d/graphicsSettings';
import { createFramePacer, detectSoftwareGl } from '../game3d/glUtils';
import { createGameTextures } from '../game3d/textures';
import {
  RunnerRig,
  animateRunnerRig,
  buildEchoBeacon,
  buildRunnerRig,
  createExternalRig,
  ensureExternalCharacters,
  getExternalTemplate,
} from '../game3d/models';
import { LevelPalette } from '../game/levels';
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
        alpha: true,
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
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();

      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envTarget.texture;
        pmrem.dispose();
      } catch {
        envTarget = null;
      }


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

    // Soft blob shadow grounding the hero on the painted village backdrop
    const blobCanvas = document.createElement('canvas');
    blobCanvas.width = 256;
    blobCanvas.height = 128;
    const blobCtx = blobCanvas.getContext('2d');
    if (blobCtx) {
      const blobGrad = blobCtx.createRadialGradient(128, 64, 8, 128, 64, 120);
      blobGrad.addColorStop(0, 'rgba(20,26,12,0.5)');
      blobGrad.addColorStop(0.6, 'rgba(20,26,12,0.28)');
      blobGrad.addColorStop(1, 'rgba(20,26,12,0)');
      blobCtx.fillStyle = blobGrad;
      blobCtx.fillRect(0, 0, 256, 128);
    }
    const blobTexture = new THREE.CanvasTexture(blobCanvas);
    const blobGeo = new THREE.PlaneGeometry(6.4, 2.4);
    blobGeo.rotateX(-Math.PI / 2);
    const blobMat = new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false });
    const blobShadow = new THREE.Mesh(blobGeo, blobMat);
    blobShadow.position.set(0.85, 2.4, 7.0);
    blobShadow.renderOrder = 1;
    scene.add(blobShadow);
    disposables.push(blobGeo, blobMat);

    // 3D "M2JOJ" Backdrop strictly BEHIND the hero character (z=3.9 < hero z=7.2)
    const titleCanvas = document.createElement('canvas');
    titleCanvas.width = 1280;
    titleCanvas.height = 440;
    const titleCtx = titleCanvas.getContext('2d');
    const titleTexture = new THREE.CanvasTexture(titleCanvas);
    titleTexture.colorSpace = THREE.SRGBColorSpace;
    titleTexture.anisotropy = maxAniso;

    const drawTitleText = () => {
      if (!titleCtx) return;
      titleCtx.clearRect(0, 0, titleCanvas.width, titleCanvas.height);
      titleCtx.save();
      titleCtx.direction = 'ltr';
      titleCtx.textAlign = 'center';
      titleCtx.textBaseline = 'middle';
      titleCtx.font = '900 320px "Barlow Condensed", "Cairo", sans-serif';

      // Soft golden sunset glow behind letters
      titleCtx.shadowColor = 'rgba(249, 115, 22, 0.72)';
      titleCtx.shadowBlur = 32;
      titleCtx.shadowOffsetY = 10;

      // Thick dark espresso outline
      titleCtx.lineJoin = 'round';
      titleCtx.lineWidth = 22;
      titleCtx.strokeStyle = '#3b1605';
      titleCtx.strokeText('M2JOJ', titleCanvas.width / 2, titleCanvas.height / 2 + 12);

      // Warm Moroccan gold vertical gradient fill
      titleCtx.shadowColor = 'transparent';
      const grad = titleCtx.createLinearGradient(0, 60, 0, titleCanvas.height - 60);
      grad.addColorStop(0, '#fffaf0');
      grad.addColorStop(0.52, '#fde68a');
      grad.addColorStop(1, '#ea580c');
      titleCtx.fillStyle = grad;
      titleCtx.fillText('M2JOJ', titleCanvas.width / 2, titleCanvas.height / 2 + 12);
      titleCtx.restore();
      titleTexture.needsUpdate = true;
    };
    drawTitleText();

    // Re-draw once Cairo webfont finishes loading so Arabic shaping is razor-sharp
    let fontsCancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.load) {
      void document.fonts
        .load('900 320px "Barlow Condensed"')
        .then(() => {
          if (!fontsCancelled) drawTitleText();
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

    // Solo lobby turntable: drag left/right to rotate the CHARACTER in place.
    // The camera stays fixed; hero yaw eases back to front-facing while companions are present.
    const ORBIT_PIVOT = { x: 0.8, y: 3.7, z: 6.0 };
    // Palm crowns / water tank / antenna mast volumes the orbit camera must stay out of [x, z, radius, topY]
    const ORBIT_OBSTACLES: Array<[number, number, number, number]> = [];
    let orbitYawT = 0, orbitYaw = 0;
    let orbitDragging = false, orbitPointerId = -1, orbitLastX = 0, orbitCursor = '';
    let swayAmt = 1; // smoothed cinematic sway: 0 in solo (rock-steady camera), 1 with companions
    // Listeners live on window because the lobby overlay (lobby-body, z-10)
    // sits above the canvas; drags starting on UI controls/modals are ignored.
    const onOrbitDown = (e: PointerEvent) => {
      if (companionsRef.current.length > 0) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('button, a, input, select, textarea, [role="button"], [role="dialog"], [data-testid*="modal"]')) return;
      orbitDragging = true;
      orbitPointerId = e.pointerId;
      orbitLastX = e.clientX;
    };
    // Horizontal orbit only: drag left/right to rotate around the hero at a fixed height
    const onOrbitMove = (e: PointerEvent) => {
      if (!orbitDragging || e.pointerId !== orbitPointerId) return;
      const dx = e.clientX - orbitLastX;
      orbitLastX = e.clientX;
      orbitYawT = THREE.MathUtils.clamp(orbitYawT + dx * 0.0045, -12, 12);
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
        if (!soloOrbit) orbitYawT = 0;
        const orbitLerp = 1 - Math.exp(-dt * (orbitDragging ? 18 : 6));
        orbitYaw += (orbitYawT - orbitYaw) * orbitLerp;
        const desiredCursor = soloOrbit ? (orbitDragging ? 'grabbing' : 'grab') : '';
        if (desiredCursor !== orbitCursor) { orbitCursor = desiredCursor; document.body.style.cursor = desiredCursor; }
        swayAmt = THREE.MathUtils.damp(swayAmt, soloOrbit ? 0 : 1, 3, dt);
        const swayScale = swayAmt;
        const baseX = (isPortrait ? 1.3 : 0.95) + Math.sin(t * 0.22) * 0.68 * swayScale;
        const baseY = (isPortrait ? 4.35 : 4.28) + Math.sin(t * 0.3) * 0.14 * swayScale;
        const ox = baseX - ORBIT_PIVOT.x;
        const oy = baseY - ORBIT_PIVOT.y;
        const oz = camBaseZ - ORBIT_PIVOT.z;
        const orbitRadius = Math.max(2, Math.hypot(ox, oy, oz));
        const yawNow = Math.atan2(ox, oz); // camera fixed: the hero turns, not the camera
        // Never dip below deck-top height (3.35 world units) anywhere on the orbit
        const elevFloor = Math.asin(THREE.MathUtils.clamp((3.35 - ORBIT_PIVOT.y) / orbitRadius, -1, 1));
        const elevNow = Math.max(elevFloor,
          Math.asin(THREE.MathUtils.clamp(oy / orbitRadius, -1, 1)));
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
            yaw: -0.44 + orbitYaw,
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
      blobTexture.dispose();
      for (const e of echoes) e.dispose();
      for (const d of disposables) d.dispose();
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
          M2JOJ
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
        backgroundImage: 'url(/assets/images/lobby-village.jpg)',
        backgroundSize: 'cover',
        backgroundPosition: 'center 38%',
        backgroundRepeat: 'no-repeat',
        backgroundColor: '#7fb2dd',
      }}
    />
  );
}
