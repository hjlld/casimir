import { MeshStandardMaterial, MeshletAsset, MeshletMesh, SphereGeometry } from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  defaultSphere: false,
  async prepare({ scene, device, renderer, state }) {
    const geometry = new SphereGeometry(1.05, 84, 56);
    const position = geometry.attributes.position;
    for (let index = 0; index < position.count; index++) {
      const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
      const fold = 1 + 0.08 * Math.sin(x * 7 + y * 4) * Math.cos(z * 6 - y * 3);
      position.setXYZ(index, x * fold, y * fold, z * fold);
    }
    position.needsUpdate = true;
    const asset = MeshletAsset.fromGeometry(geometry, { maxVertices: 64, maxTriangles: 124 });
    const meshlet = new MeshletMesh(asset, new MeshStandardMaterial({
      color: 0xe26f36, roughness: 0.38, metalness: 0.16,
    }));
    meshlet.name = 'Sample04Meshlet';
    scene.add(meshlet);
    await meshlet.compile(device, renderer);
    state.meshlet = meshlet;
    state.meshletAsset = asset;
    state.meshletCount = asset.meshletCount;
    state.triangleCount = asset.triangleCount;
    state.vertexCount = asset.vertexCount;
  },
});
state.update = () => {
  if (state.meshlet) {
    state.meshlet.rotation.y += 0.0025;
    state.meshlet.rotation.x += 0.0007;
  }
};
