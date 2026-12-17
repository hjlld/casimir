import { Mesh, MeshStandardMaterial, SphereGeometry } from '@casimir-gpu/three';
import { DirectAssetLoader } from '@casimir-gpu/three/addons/loaders/DirectAssetLoader.mjs';
import { GLTFLoader } from '@casimir-gpu/three/addons/loaders/GLTFLoader.mjs';
import { KTX2Loader } from '@casimir-gpu/three/addons/loaders/KTX2Loader.mjs';
import { GpuRaycaster } from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  async prepare({ scene, device, state }) {
    const ktx2 = new KTX2Loader(device);
    const texture = await ktx2.loadAsync('/open_sdk/tests/fixtures/stained_glass_grill_alpha.ktx2');
    const mesh = new Mesh(new SphereGeometry(0.9, 32, 20), new MeshStandardMaterial({
      color: 0xffffff, map: texture, roughness: 0.42,
    }));
    scene.add(mesh);
    const direct = new DirectAssetLoader(device);
    state.direct = direct;
    state.gltfLoader = new GLTFLoader({ device, ktx2Loader: ktx2 });
    state.raycaster = new GpuRaycaster();
    state.texture = texture;
  },
});
