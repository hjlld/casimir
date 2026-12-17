import {
  AmbientLight, DirectionalLight, Mesh, MeshStandardMaterial,
  NativeRenderer, PerspectiveCamera, PlaneGeometry, Scene,
} from '@casimir-gpu/three';
import { DirectorStage } from '@casimir-gpu/three/addons/director/DirectorStage.mjs';

const canvas = document.getElementById('c');
const renderer = new NativeRenderer({
  canvas, width: 640, height: 360, pixelRatio: 1, clearColor: 0x061019,
});
const scene = new Scene();
scene.add(new AmbientLight(0xffffff, 0.35));
const light = new DirectionalLight(0xfff2df, 2.8);
light.position.set(3, 5, 4);
scene.add(light);
const ground = new Mesh(new PlaneGeometry(8, 8), new MeshStandardMaterial({
  color: 0x263b4b, roughness: 0.75, metalness: 0.05,
}));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -1.05;
scene.add(ground);
const camera = new PerspectiveCamera(44, 16 / 9, 0.05, 100);
camera.position.set(0, 0.2, 4.2);
camera.lookAt(0, -0.1, 0);
const stage = new DirectorStage({
  renderer, scene, camera, exposeGlobal: true,
});
globalThis.__casimirDirectorStage = stage;
globalThis.__casimirRenderer = renderer;
globalThis.__casimirDevice = renderer.device;
await renderer.ready(scene);
globalThis.__sampleState = {
  ready: true, running: true, renderer, scene, camera, stage,
  framesExecuted: 0,
  inspectRenderGraph: () => renderer.inspectRenderGraph(),
};
const tick = () => {
  if (!globalThis.__sampleState.running) return;
  renderer.render(scene, camera, 1 / 60);
  globalThis.__sampleState.framesExecuted = renderer.info.render.frame;
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
