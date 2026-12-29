import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

/** Deterministic pseudo-random helper for crisp repeatable procedural textures. */
function hash2(x: number, y: number, seed = 1337): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Smoothly converts a grayscale height canvas into a tangent-space normal map. */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [outCanvas, outCtx] = makeCanvas(w, h);
  const dst = outCtx.createImageData(w, h);

  const sample = (x: number, y: number) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * w + x) * 4;
      dst.data[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      dst.data[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      dst.data[i + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      dst.data[i + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  return outCanvas;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isColor: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

export interface PbrTextureGroup {
  map: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export interface GameTextureSet {
  plaster: PbrTextureGroup;
  rooftopTile: PbrTextureGroup;
  asphalt: PbrTextureGroup;
  metal: PbrTextureGroup;
  fabric: PbrTextureGroup;
  wallGrip: PbrTextureGroup;
  awningStripe: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  bridgeDeck: THREE.CanvasTexture;
  windowGrid: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createGameTextures(
  maxAnisotropy = 4,
  texSize: 128 | 256 | 512 = 256,
  includeNormalMaps = true
): GameTextureSet {
  const allTextures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    allTextures.push(t);
    return t;
  };
  const S = texSize;

  // 1. Weathered Moroccan Plaster / Stucco (albedo + height -> normal + roughness)
  const [pAlbedo, pCtx] = makeCanvas(S, S);
  const [pHeight, phCtx] = makeCanvas(S, S);
  const [pRough, prCtx] = makeCanvas(S, S);
  pCtx.fillStyle = '#cf9570';
  pCtx.fillRect(0, 0, S, S);
  phCtx.fillStyle = '#808080';
  phCtx.fillRect(0, 0, S, S);
  prCtx.fillStyle = '#d8d8d8';
  prCtx.fillRect(0, 0, S, S);

  // Broad trowel patina patches
  for (let i = 0; i < 65; i++) {
    const x = hash2(i, 1, 11) * S;
    const y = hash2(i, 2, 11) * S;
    const r = (0.06 + hash2(i, 3, 11) * 0.14) * S;
    const light = hash2(i, 4, 11) > 0.45;
    pCtx.fillStyle = light ? 'rgba(255,232,205,0.065)' : 'rgba(92,48,30,0.07)';
    pCtx.beginPath();
    pCtx.arc(x, y, r, 0, Math.PI * 2);
    pCtx.fill();
    phCtx.fillStyle = light ? 'rgba(220,220,220,0.12)' : 'rgba(60,60,60,0.12)';
    phCtx.beginPath();
    phCtx.arc(x, y, r * 0.8, 0, Math.PI * 2);
    phCtx.fill();
  }
  // Fine stucco sand grain
  for (let i = 0; i < S * 10; i++) {
    const x = Math.floor(hash2(i, 5, 22) * S);
    const y = Math.floor(hash2(i, 6, 22) * S);
    const v = hash2(i, 7, 22);
    const w = 1 + Math.floor(v * 3);
    pCtx.fillStyle = v > 0.5 ? 'rgba(255,244,230,0.09)' : 'rgba(60,30,16,0.1)';
    pCtx.fillRect(x, y, w, 1);
    const hv = Math.floor(105 + v * 65);
    phCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    phCtx.fillRect(x, y, w, 1);
    const rv = Math.floor(185 + v * 58);
    prCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    prCtx.fillRect(x, y, w, 2);
  }
  // Subtle masonry horizontal score lines
  pCtx.strokeStyle = 'rgba(72,38,22,0.18)';
  pCtx.lineWidth = Math.max(1, S / 128);
  phCtx.strokeStyle = 'rgba(40,40,40,0.45)';
  phCtx.lineWidth = Math.max(1.5, S / 96);
  for (let y = S / 4; y < S; y += S / 4) {
    pCtx.beginPath();
    pCtx.moveTo(0, y);
    pCtx.lineTo(S, y);
    pCtx.stroke();
    phCtx.beginPath();
    phCtx.moveTo(0, y);
    phCtx.lineTo(S, y);
    phCtx.stroke();
  }
  // Subtle top/bottom weathering gradient
  const weatherGrad = pCtx.createLinearGradient(0, 0, 0, S);
  weatherGrad.addColorStop(0, 'rgba(55,32,22,0.14)');
  weatherGrad.addColorStop(0.25, 'rgba(0,0,0,0)');
  weatherGrad.addColorStop(0.8, 'rgba(0,0,0,0)');
  weatherGrad.addColorStop(1, 'rgba(38,20,16,0.28)');
  pCtx.fillStyle = weatherGrad;
  pCtx.fillRect(0, 0, S, S);

  const plaster: PbrTextureGroup = {
    map: track(finalizeTexture(pAlbedo, 1.5, 1.5, maxAnisotropy, true)),
    ...(includeNormalMaps
      ? {
          normalMap: track(
            finalizeTexture(heightToNormalCanvas(pHeight, 2.5), 1.5, 1.5, maxAnisotropy, false)
          ),
          roughnessMap: track(finalizeTexture(pRough, 1.5, 1.5, maxAnisotropy, false)),
        }
      : {}),
  };

  // 2. Rooftop Terracotta / Concrete Tiles
  const [rtAlbedo, rtCtx] = makeCanvas(S, S);
  const [rtHeight, rthCtx] = makeCanvas(S, S);
  const [rtRough, rtrCtx] = makeCanvas(S, S);
  const step = S / 4;
  rtCtx.fillStyle = '#5a3a30';
  rtCtx.fillRect(0, 0, S, S);
  rthCtx.fillStyle = '#2a2a2a';
  rthCtx.fillRect(0, 0, S, S);
  rtrCtx.fillStyle = '#f0f0f0';
  rtrCtx.fillRect(0, 0, S, S);

  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const shade = hash2(gx, gy, 33);
      const r = Math.floor(118 + shade * 28);
      const g = Math.floor(82 + shade * 18);
      const b = Math.floor(68 + shade * 14);
      rtCtx.fillStyle = `rgb(${r},${g},${b})`;
      rtCtx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
      rtCtx.strokeStyle = 'rgba(255,220,190,0.12)';
      rtCtx.strokeRect(gx * step + 3, gy * step + 3, step - 6, step - 6);
      const hv = Math.floor(185 + shade * 35);
      rthCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      rthCtx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
      const rv = Math.floor(165 + (1 - shade) * 45);
      rtrCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rtrCtx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }
  const rooftopTile: PbrTextureGroup = {
    map: track(finalizeTexture(rtAlbedo, 2.5, 1.5, maxAnisotropy, true)),
    ...(includeNormalMaps
      ? {
          normalMap: track(
            finalizeTexture(heightToNormalCanvas(rtHeight, 3.2), 2.5, 1.5, maxAnisotropy, false)
          ),
          roughnessMap: track(finalizeTexture(rtRough, 2.5, 1.5, maxAnisotropy, false)),
        }
      : {}),
  };

  // 3. Asphalt / Weathered Concrete (sky bridges, parapets, ledges)
  const [aAlbedo, aCtx] = makeCanvas(S, S);
  const [aHeight, ahCtx] = makeCanvas(S, S);
  const [aRough, arCtx] = makeCanvas(S, S);
  aCtx.fillStyle = '#3b3c46';
  aCtx.fillRect(0, 0, S, S);
  ahCtx.fillStyle = '#808080';
  ahCtx.fillRect(0, 0, S, S);
  arCtx.fillStyle = '#cccccc';
  arCtx.fillRect(0, 0, S, S);
  for (let i = 0; i < S * 14; i++) {
    const x = Math.floor(hash2(i, 1, 77) * S);
    const y = Math.floor(hash2(i, 2, 77) * S);
    const v = hash2(i, 3, 77);
    const shade = Math.floor(42 + v * 46);
    aCtx.fillStyle = `rgb(${shade},${shade + 1},${shade + 6})`;
    aCtx.fillRect(x, y, 2, 2);
    const hv = Math.floor(80 + v * 110);
    ahCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    ahCtx.fillRect(x, y, 2, 2);
    const rv = Math.floor(175 + v * 65);
    arCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    arCtx.fillRect(x, y, 2, 2);
  }
  const asphalt: PbrTextureGroup = {
    map: track(finalizeTexture(aAlbedo, 2, 1, maxAnisotropy, true)),
    ...(includeNormalMaps
      ? {
          normalMap: track(
            finalizeTexture(heightToNormalCanvas(aHeight, 2.8), 2, 1, maxAnisotropy, false)
          ),
          roughnessMap: track(finalizeTexture(aRough, 2, 1, maxAnisotropy, false)),
        }
      : {}),
  };

  // 4. Brushed Steel / Industrial Metal
  const [mAlbedo, mCtx] = makeCanvas(S, S);
  const [mHeight, mhCtx] = makeCanvas(S, S);
  const [mRough, mrCtx] = makeCanvas(S, S);
  mCtx.fillStyle = '#9aa3b2';
  mCtx.fillRect(0, 0, S, S);
  mhCtx.fillStyle = '#808080';
  mhCtx.fillRect(0, 0, S, S);
  mrCtx.fillStyle = '#686868';
  mrCtx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y++) {
    const v = hash2(y, 1, 99);
    const c = Math.floor(140 + v * 35);
    mCtx.fillStyle = `rgb(${c},${c + 4},${c + 10})`;
    mCtx.fillRect(0, y, S, 1);
    const hv = Math.floor(110 + v * 45);
    mhCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    mhCtx.fillRect(0, y, S, 1);
    const rv = Math.floor(68 + (1 - v) * 60);
    mrCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    mrCtx.fillRect(0, y, S, 1);
  }
  const metal: PbrTextureGroup = {
    map: track(finalizeTexture(mAlbedo, 1, 1, maxAnisotropy, true)),
    ...(includeNormalMaps
      ? {
          normalMap: track(
            finalizeTexture(heightToNormalCanvas(mHeight, 1.4), 1, 1, maxAnisotropy, false)
          ),
          roughnessMap: track(finalizeTexture(mRough, 1, 1, maxAnisotropy, false)),
        }
      : {}),
  };

  // 5. Woven Athletic Fabric (subtle micro-weave for hoodies, joggers, awnings)
  const [fAlbedo, fCtx] = makeCanvas(128, 128);
  const [fHeight, fhCtx] = makeCanvas(128, 128);
  fCtx.fillStyle = '#dcdcdc';
  fCtx.fillRect(0, 0, 128, 128);
  fhCtx.fillStyle = '#707070';
  fhCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const alt = ((x + y) / 4) % 2 === 0;
      fCtx.fillStyle = alt ? '#eaeaea' : '#cecece';
      fCtx.fillRect(x, y, 3, 3);
      fhCtx.fillStyle = alt ? '#b8b8b8' : '#555555';
      fhCtx.fillRect(x, y, 3, 3);
    }
  }
  const fabric: PbrTextureGroup = {
    map: track(finalizeTexture(fAlbedo, 3, 3, maxAnisotropy, true)),
    ...(includeNormalMaps
      ? {
          normalMap: track(
            finalizeTexture(heightToNormalCanvas(fHeight, 1.8), 3, 3, maxAnisotropy, false)
          ),
        }
      : {}),
  };

  // 6. Wall-jump Grip Concrete & Cyan LED Chevron Treads
  const [wAlbedo, wCtx] = makeCanvas(S, S);
  const [wHeight, whCtx] = makeCanvas(S, S);
  wCtx.fillStyle = '#2c2f3f';
  wCtx.fillRect(0, 0, S, S);
  whCtx.fillStyle = '#606060';
  whCtx.fillRect(0, 0, S, S);
  for (let i = 0; i < S * 8; i++) {
    const x = Math.floor(hash2(i, 1, 55) * S);
    const y = Math.floor(hash2(i, 2, 55) * S);
    const s = 34 + Math.floor(hash2(i, 3, 55) * 24);
    wCtx.fillStyle = `rgb(${s},${s + 4},${s + 14})`;
    wCtx.fillRect(x, y, 2, 2);
  }
  const bandStep = S / 6;
  for (let y = bandStep / 2; y < S; y += bandStep) {
    wCtx.fillStyle = '#1b2030';
    wCtx.fillRect(0, y - 3, S, 10);
    wCtx.fillStyle = '#38bdf8';
    wCtx.fillRect(4, y, 10, 5);
    wCtx.fillRect(S - 14, y, 10, 5);
    wCtx.fillStyle = 'rgba(56,189,248,0.28)';
    wCtx.fillRect(18, y + 1, S - 36, 3);
    whCtx.fillStyle = '#d8d8d8';
    whCtx.fillRect(0, y - 2, S, 8);
  }
  const wallGrip: PbrTextureGroup = {
    map: track(finalizeTexture(wAlbedo, 1, 2.2, maxAnisotropy, true)),
    ...(includeNormalMaps
      ? {
          normalMap: track(
            finalizeTexture(heightToNormalCanvas(wHeight, 3.0), 1, 2.2, maxAnisotropy, false)
          ),
        }
      : {}),
  };

  // 7. Striped Medina Awning Fabric
  const [awCanvas, awCtx] = makeCanvas(128, 64);
  for (let x = 0; x < 128; x += 16) {
    awCtx.fillStyle = (x / 16) % 2 === 0 ? '#be123c' : '#f8ead2';
    awCtx.fillRect(x, 0, 16, 64);
  }
  const awShade = awCtx.createLinearGradient(0, 0, 0, 64);
  awShade.addColorStop(0, 'rgba(255,255,255,0.08)');
  awShade.addColorStop(0.75, 'rgba(0,0,0,0.06)');
  awShade.addColorStop(1, 'rgba(0,0,0,0.34)');
  awCtx.fillStyle = awShade;
  awCtx.fillRect(0, 0, 128, 64);
  const awningStripe = track(finalizeTexture(awCanvas, 1.5, 1, maxAnisotropy, true));

  // 8. Hazard Warning Stripes
  const [hzCanvas, hzCtx] = makeCanvas(128, 64);
  hzCtx.fillStyle = '#141118';
  hzCtx.fillRect(0, 0, 128, 64);
  hzCtx.fillStyle = '#fb7185';
  for (let x = -64; x < 192; x += 26) {
    hzCtx.beginPath();
    hzCtx.moveTo(x, 64);
    hzCtx.lineTo(x + 13, 64);
    hzCtx.lineTo(x + 39, 0);
    hzCtx.lineTo(x + 26, 0);
    hzCtx.closePath();
    hzCtx.fill();
  }
  const hazardStripe = track(finalizeTexture(hzCanvas, 2, 1, maxAnisotropy, true));

  // 9. Industrial Steel Sky-Bridge Deck
  const [brCanvas, brCtx] = makeCanvas(128, 64);
  brCtx.fillStyle = '#242b38';
  brCtx.fillRect(0, 0, 128, 64);
  brCtx.strokeStyle = '#64748b';
  brCtx.lineWidth = 2;
  for (let x = 0; x < 128; x += 16) {
    brCtx.beginPath();
    brCtx.moveTo(x, 0);
    brCtx.lineTo(x + 16, 64);
    brCtx.moveTo(x + 16, 0);
    brCtx.lineTo(x, 64);
    brCtx.stroke();
  }
  brCtx.fillStyle = '#f59e0b';
  brCtx.fillRect(0, 0, 128, 5);
  brCtx.fillRect(0, 59, 128, 5);
  const bridgeDeck = track(finalizeTexture(brCanvas, 2.5, 1, maxAnisotropy, true));

  // 10. Architectural Medina Skyline Facade (lit warm/cool recessed windows)
  const [winCanvas, winCtx] = makeCanvas(128, 256);
  winCtx.fillStyle = '#271e36';
  winCtx.fillRect(0, 0, 128, 256);
  // Subtle horizontal floor cornices
  winCtx.fillStyle = 'rgba(255,215,180,0.08)';
  for (let y = 12; y < 256; y += 32) {
    winCtx.fillRect(0, y, 128, 3);
  }
  for (let y = 22; y < 246; y += 32) {
    for (let x = 14; x < 114; x += 26) {
      const n = hash2(x, y, 61);
      winCtx.fillStyle = '#150f22';
      winCtx.fillRect(x - 1, y - 1, 14, 19);
      if (n < 0.34) {
        const wg = winCtx.createLinearGradient(x, y, x, y + 17);
        if (n < 0.24) {
          wg.addColorStop(0, '#ffd88a');
          wg.addColorStop(1, '#c26d27');
        } else {
          wg.addColorStop(0, '#7dd3fc');
          wg.addColorStop(1, '#1d4ed8');
        }
        winCtx.fillStyle = wg;
        winCtx.fillRect(x, y, 12, 17);
      } else {
        winCtx.fillStyle = '#1b142c';
        winCtx.fillRect(x, y, 12, 17);
      }
      // Window arch top hint
      winCtx.fillStyle = '#271e36';
      winCtx.fillRect(x, y, 2, 2);
      winCtx.fillRect(x + 10, y, 2, 2);
    }
  }
  const windowGrid = track(finalizeTexture(winCanvas, 1, 1, maxAnisotropy, true));

  // 11. Soft radial contact shadow decal
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(10, 6, 18, 0.62)');
  csGrad.addColorStop(0.55, 'rgba(10, 6, 18, 0.26)');
  csGrad.addColorStop(1, 'rgba(10, 6, 18, 0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = track(new THREE.CanvasTexture(csCanvas));
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  return {
    plaster,
    rooftopTile,
    asphalt,
    metal,
    fabric,
    wallGrip,
    awningStripe,
    hazardStripe,
    bridgeDeck,
    windowGrid,
    contactShadow,
    dispose: () => {
      for (const t of allTextures) t.dispose();
    },
  };
}

/** Creates a smooth golden-hour atmospheric sky dome (zero concentric flat circle bands). */
export function createSkyDome(
  skyStops: [string, string, string, string],
  sunDir: THREE.Vector3
): { mesh: THREE.Mesh; dispose: () => void } {
  const geo = new THREE.SphereGeometry(180, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(skyStops[0]) },
      upperColor: { value: new THREE.Color(skyStops[1]) },
      midColor: { value: new THREE.Color(skyStops[2]) },
      horizonColor: { value: new THREE.Color(skyStops[3]) },
      sunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 upperColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.15, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.08, 0.16, h));
        col = mix(col, upperColor, smoothstep(0.14, 0.48, h));
        col = mix(col, topColor, smoothstep(0.42, 0.92, h));

        // Soft Mie sunset glow & crisp solar disk
        float sunAmt = max(dot(dir, normalize(sunDir)), 0.0);
        col += vec3(1.0, 0.62, 0.30) * pow(sunAmt, 10.0) * 0.48;
        col += vec3(1.0, 0.85, 0.56) * pow(sunAmt, 64.0) * 0.72;
        col += vec3(1.0, 0.96, 0.86) * smoothstep(0.9962, 0.9982, sunAmt) * 1.15;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
