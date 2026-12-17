import { MeshStandardMaterial, MeshletAsset, MeshletMesh, SphereGeometry } from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  defaultSphere: false,
  async prepare({ scene, device, renderer, state }) {
    const asset = MeshletAsset.fromGeometry(new SphereGeometry(1.05, 48, 32));
    const meshlet = new MeshletMesh(asset, new MeshStandardMaterial({
      color: 0xe26f36, roughness: 0.38, metalness: 0.16,
    }));
    meshlet.name = 'Sample04Meshlet';
    scene.add(meshlet);
    await meshlet.compile(device, renderer);
    state.meshlet = meshlet;
    state.meshletAsset = asset;
  },
});
