import { Mesh, MeshStandardMaterial, SphereGeometry } from '@casimir-gpu/three';
import { DirectAssetLoader } from '@casimir-gpu/three/addons/loaders/DirectAssetLoader.mjs';
import { GLTFLoader } from '@casimir-gpu/three/addons/loaders/GLTFLoader.mjs';
import { KTX2Loader } from '@casimir-gpu/three/addons/loaders/KTX2Loader.mjs';
import { GpuRaycaster } from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

function inlineTriangleFixture() {
  const positions = new Float32Array([
    -0.38, -0.55, 0, 0.38, -0.55, 0, 0, 0.62, 0,
  ]);
  const indices = new Uint16Array([0, 1, 2]);
  const bytes = new Uint8Array(positions.byteLength + indices.byteLength);
  bytes.set(new Uint8Array(positions.buffer), 0);
  bytes.set(new Uint8Array(indices.buffer), positions.byteLength);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const uri = `data:application/octet-stream;base64,${btoa(binary)}`;
  return {
    asset: { version: '2.0' }, scene: 0,
    scenes: [{ nodes: [0, 1, 2] }],
    nodes: [
      { mesh: 0, translation: [-1.35, 0.05, 0.1] },
      { mesh: 0, translation: [1.25, 0.18, -0.1], scale: [0.88, 0.88, 0.88] },
      { mesh: 0, translation: [0.15, -0.08, -0.55], scale: [1.12, 1.12, 1.12] },
    ],
    meshes: [{ primitives: [{
      attributes: { POSITION: 0 }, indices: 1, material: 0,
    }] }],
    materials: [{ name: 'Fixture bronze', pbrMetallicRoughness: {
      baseColorFactor: [0.78, 0.43, 0.18, 1], metallicFactor: 0.62, roughnessFactor: 0.3,
    } }],
    buffers: [{ byteLength: bytes.byteLength, uri }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.38, -0.55, 0], max: [0.38, 0.62, 0] },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
  };
}

const state = await startSample({
  async prepare({ scene, device, state }) {
    const ktx2 = new KTX2Loader(device);
    const texture = await ktx2.loadAsync('/open_sdk/tests/fixtures/stained_glass_grill_alpha.ktx2');
    const mesh = new Mesh(new SphereGeometry(0.9, 32, 20), new MeshStandardMaterial({
      color: 0xffffff, map: texture, roughness: 0.42,
    }));
    scene.add(mesh);
    const direct = new DirectAssetLoader(device);
    const gltfLoader = new GLTFLoader({ device, ktx2Loader: ktx2 });
    const parsed = await gltfLoader.parseAsync(inlineTriangleFixture());
    parsed.scene.name = 'FixtureHierarchy';
    scene.add(parsed.scene);
    const raycaster = new GpuRaycaster();
    state.direct = direct;
    state.gltfLoader = gltfLoader;
    state.gltf = parsed;
    state.raycaster = raycaster;
    state.texture = texture;
    state.raycaster.set([0.15, 0.05, 2], [0, 0, -1]);
    let picking = false;
    state.update = () => {
      if (picking || state.framesExecuted < 2) return;
      picking = true;
      raycaster.intersectSceneAsync(state.renderer, state.scene)
        .then((hit) => {
          state.pick = hit ? {
            object: hit.object?.name || hit.object?.uuid || 'fixture',
            distance: hit.distance,
          } : null;
          state.pickCount = (state.pickCount ?? 0) + 1;
        })
        .catch((error) => { state.pickError = String(error?.message ?? error); })
        .finally(() => { picking = false; });
    };
  },
});
