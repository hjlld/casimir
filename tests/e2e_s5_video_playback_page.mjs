import {
  AmbientLight, HardwareVideoTexture, Mesh, MeshBasicMaterial, NativeRenderer,
  PerspectiveCamera, PlaneGeometry, Scene,
} from '@casimir-gpu/three';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const query = new URLSearchParams(location.search);
const requested = Number(query.get('frame') || 1);
window.__s5Shader = { running: true };
let renderer, videoTexture;
let keepAlive = false;
try {
  const uri = 'casimir-asset://s5-video/gate.mp4';
  renderer = new NativeRenderer({ canvas: document.getElementById('c'),
    width: 640, height: 480, clearColor: 0x000000 });
  const device = renderer.device;
  const initialErrorSeq = device.getErrorHistory().errorSeq;
  videoTexture = new HardwareVideoTexture(device, uri,
    { fps: 30, loop: true, frameCount: 12, width: 256, height: 256 });
  const handle = videoTexture.handle;
  await videoTexture.ready(90);
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1));
  const screen = new Mesh(new PlaneGeometry(2.2, 1.7),
    new MeshBasicMaterial({ map: videoTexture, color: 0xffffff }));
  scene.add(screen);
  const camera = new PerspectiveCamera(50, 640 / 480, 0.1, 100);
  camera.position.set(0, 0, 2);
  videoTexture.seek(requested);
  await renderer.ready(scene);
  for (let i = 0; i < 4; i++) {
    renderer.render(scene, camera, 1 / 30);
    await nextFrame();
  }
  device.pumpFrame(); await nextFrame();
  const adapter = device.getAdapterInfo();
  const error = device.getLastError();
  const currentFrame = ((requested % 12) + 12) % 12;
  window.__s5Shader = {
    running: false, pass: videoTexture.handle === handle && adapter.apiSupport?.videoDecode === true &&
      error.seq === initialErrorSeq,
    requested, currentFrame, current: videoTexture.currentFrame,
    handle, handleStable: videoTexture.handle === handle,
    videoDecode: adapter.apiSupport?.videoDecode === true,
    framesExecuted: adapter.framesExecuted, error,
    playable: videoTexture.playing === false,
  };
  keepAlive = true;
  const pump = () => {
    renderer.render(scene, camera, 1 / 30);
    device.pumpFrame();
    requestAnimationFrame(pump);
  };
  requestAnimationFrame(pump);
} catch (error) {
  window.__s5Shader = { running: false, pass: false, requested,
    error: String(error?.stack || error),
    diagnostic: renderer?.device?.getLastError?.() || null,
    adapter: renderer?.device?.getAdapterInfo?.() || null };
} finally {
  if (!keepAlive) {
    try { videoTexture?.dispose?.(); renderer?.dispose?.(); } catch {}
  }
}
