import {
  BoxGeometry, HardwareVideoTexture, Mesh, MeshStandardMaterial, PlaneGeometry,
} from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

let texture;
const state = await startSample({
  color: 0x8ac9e6,
  async prepare({ scene, device, renderer, camera, state }) {
    const assetUri = 'casimir-asset://video-demo/gate.mp4';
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
    screen.rotation.y = -0.14;
    scene.add(screen);
    const floor = new Mesh(new PlaneGeometry(8, 8), new MeshStandardMaterial({
      color: 0x506878, roughness: 0.16, metalness: 0.72,
    }));
    floor.name = 'CinemaReflectiveFloor';
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.25;
    scene.add(floor);
    const frame = new Mesh(new BoxGeometry(2.05, 1.28, 0.12), new MeshStandardMaterial({
      color: 0x141b24, roughness: 0.32, metalness: 0.8,
    }));
    frame.position.set(0.03, 0, 0.03);
    frame.rotation.y = -0.14;
    scene.add(frame);
    for (const x of [-2.2, 2.2]) {
      const column = new Mesh(new BoxGeometry(0.22, 2.8, 0.22), new MeshStandardMaterial({
        color: 0x274257, roughness: 0.32, metalness: 0.55,
      }));
      column.position.set(x, 0.15, -0.9);
      scene.add(column);
    }
    state.videoTexture = texture;
    state.videoSource = assetUri;
  },
});
state.update = ({ time }) => {
  if (!texture) return;
  texture.seek(time / 1000, { unit: 'seconds' });
};
