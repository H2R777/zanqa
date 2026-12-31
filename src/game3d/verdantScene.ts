/**
 * Loads the Verdant Ridge Battle Royale island GLB (optimized build in
 * public/assets/maps/verdant_ridge.glb) and exposes the world-space Terrain
 * positions/indices so the view can rasterize the heightfield sampler.
 * Mirrors buildClashArenaScene's { group, dispose } handle shape.
 */
import * as THREE from 'three';

export interface VerdantSceneHandle {
  group: THREE.Group;
  terrainPositions: Float32Array | null;
  terrainIndices: Uint32Array | null;
  dispose: () => void;
}

export async function buildVerdantScene(
  url = '/assets/maps/verdant_ridge.glb',
): Promise<VerdantSceneHandle> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);
  const group = new THREE.Group();
  group.name = 'verdant-ridge';
  group.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);

  let terrainPositions: Float32Array | null = null;
  let terrainIndices: Uint32Array | null = null;

  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const meshName = obj.name || '';
    const isWater = meshName.includes('Water');
    // Terrain receives shadows but doesn't cast (heightfield shading);
    // foliage/structures cast, water never casts.
    obj.receiveShadow = true;
    obj.castShadow = !isWater && meshName !== 'Terrain';
    if (meshName === 'Terrain') {
      const posAttr = obj.geometry.getAttribute('position');
      const world = new Float32Array(posAttr.count * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
        world[i * 3] = v.x;
        world[i * 3 + 1] = v.y;
        world[i * 3 + 2] = v.z;
      }
      terrainPositions = world;
      const idxAttr = obj.geometry.getIndex();
      if (idxAttr) {
        terrainIndices = new Uint32Array(idxAttr.array as ArrayLike<number>);
      } else {
        terrainIndices = new Uint32Array(posAttr.count);
        for (let i = 0; i < posAttr.count; i++) terrainIndices[i] = i;
      }
    }
  });

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        materials.add(m);
        const std = m as THREE.MeshStandardMaterial;
        for (const t of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap]) {
          if (t) textures.add(t);
        }
      }
    }
  });

  return {
    group,
    terrainPositions,
    terrainIndices,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
