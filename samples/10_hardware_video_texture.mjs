import { HardwareVideoTexture, Mesh, MeshStandardMaterial, PlaneGeometry } from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

let texture;
const state = await startSample({
  color: 0x8ac9e6,
  async prepare({ scene, device, renderer, camera, state }) {
    const assetUri = 'casimir-asset://s5-video/gate.mp4';
    texture = new HardwareVideoTexture(device, assetUri, {
      width: 256, height: 256, fps: 30, frameCount: 3, loop: true, playing: true,
    });
    await texture.ready(90);
    const screen = new Mesh(new PlaneGeometry(1.75, 1), new MeshStandardMaterial({
      color: 0xffffff, emissive: 0x222222, emissiveMap: texture, map: texture,
      roughness: 0.35, metalness: 0.05,
    }));
    screen.name = 'HardwareVideoScreen';
    screen.position.set(0, 0, 0.2);
    scene.add(screen);
    state.videoTexture = texture;
    state.videoSource = assetUri;
  },
});
state.update = ({ time }) => {
  if (!texture) return;
  texture.seek(time / 1000, { unit: 'seconds' });
};
