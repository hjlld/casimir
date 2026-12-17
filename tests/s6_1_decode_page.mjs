import {
  AmbientLight, DataTexture, HardwareVideoTexture, Mesh, MeshBasicMaterial,
  NativeRenderer, PerspectiveCamera, PlaneGeometry, Scene,
} from '@casimir-gpu/three';

window.__s5Shader = { running: true, pass: false };
let renderer;
try {
  const frameIndex = Number(new URLSearchParams(location.search).get('frame') || 1);
  renderer = new NativeRenderer({
    canvas: document.getElementById('c'), width: 640, height: 360,
    pixelRatio: 1, clearColor: 0x000000,
  });
  const video = new HardwareVideoTexture(renderer.device,
    'casimir-asset://s6-export/out_h264_av.mp4', {
      width: 640, height: 360, fps: 24, frameCount: 12, loop: false, playing: false,
    });
  await video.ready(120);
  video.seek(frameIndex, { unit: 'frames' });
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1));
  const material = new MeshBasicMaterial({ color: 0xffffff, map: video });
  const plane = new Mesh(new PlaneGeometry(2, 1.125), material);
  scene.add(plane);
  const camera = new PerspectiveCamera(40, 16 / 9, 0.05, 20);
  camera.position.set(0, 0, 2.3);
  camera.lookAt(0, 0, 0);
  await renderer.ready(scene);
  for (let index = 0; index < 3; index++) {
    renderer.render(scene, camera, 1 / 24);
    renderer.device.pumpFrame();
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  window.__s5Shader = {
    running: false, pass: renderer.device.getLastError().seq === 0,
    frameIndex, currentFrame: video.currentFrame,
    lastError: renderer.device.getLastError(),
  };
  const keepRendering = () => {
    renderer.render(scene, camera, 1 / 24);
    requestAnimationFrame(keepRendering);
  };
  requestAnimationFrame(keepRendering);
} catch (error) {
  window.__s5Shader = {
    running: false, pass: false, error: String(error?.stack ?? error),
    lastError: renderer?.device?.getLastError?.() ?? null,
  };
}
