import {
  AmbientLight, DirectionalLight, Mesh, MeshStandardMaterial,
  NativeRenderer, PerspectiveCamera, Scene, SphereGeometry,
} from '@casimir-gpu/three';
import { OfflineExporter } from '@casimir-gpu/three/addons/exporters/OfflineExporter.mjs';

const COLORS = [0xff1808, 0x08ff28, 0x1028ff];
window.__s5Shader = { running: true, pass: false };
let renderer;
try {
  const only = new URLSearchParams(location.search).get('only') || '';
  renderer = new NativeRenderer({
    canvas: document.getElementById('c'), width: 800, height: 600,
    pixelRatio: 1, clearColor: 0x05070b,
  });
  if (!renderer.device?.isNative) throw new Error('native D3D12 device unavailable');
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 0.25));
  const light = new DirectionalLight(0xffffff, 2.2);
  light.position.set(2, 4, 5);
  scene.add(light);
  const material = new MeshStandardMaterial({
    color: 0xffffff, emissive: 0x333333, emissiveIntensity: 1.5,
    roughness: 0.35, metalness: 0.05,
  });
  const subject = new Mesh(new SphereGeometry(0.82, 28, 18), material);
  scene.add(subject);
  const camera = new PerspectiveCamera(44, 4 / 3, 0.05, 100);
  camera.position.set(0, 0.15, 3.4);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  const originalProjection = Array.from(camera.projectionMatrix.elements);
  await renderer.ready(scene);
  const speechResponse = await fetch('casimir-asset://s6-export/speech.wav');
  if (!speechResponse.ok || (await speechResponse.arrayBuffer()).byteLength < 44) {
    throw new Error(`Audio mount authorization failed: ${speechResponse.status}`);
  }
  const animate = (step) => {
    const color = COLORS[Math.max(0, step.frameIndex) % COLORS.length];
    material.color.setHex(color);
    material.emissive.setHex(color);
  };
  const project = (value) => Math.max(...originalProjection.map(
    (entry, index) => Math.abs(entry - camera.projectionMatrix.elements[index]),
  ));
  let h264 = null; let hevc = null;
  let restoreAfterH264 = null; let restoreAfterHevc = null;
  if (only !== 'hevc') {
    const first = new OfflineExporter(renderer, scene, camera, {
      width: 640, height: 360, fps: 24, codec: 'h264', bitrateMbps: 16,
      warmupFrames: 2, onStep: animate,
      audioTracks: [{ uri: 'casimir-asset://s6-export/speech.wav', startSec: 0, volume: 1 }],
      outputPath: 'casimir-asset://s6-export/out_h264_av.mp4',
      showProgressOverlay: false, pausePageRaf: false,
    });
    h264 = await first.renderRange({ frames: 12 });
    restoreAfterH264 = {
      aspect: camera.aspect, projectionError: project(),
      width: renderer.width, height: renderer.height,
    };
    await first.dispose();
    renderer.render(scene, camera, 0);
    await new Promise((resolve) => setTimeout(resolve, 32));
  }
  if (only !== 'h264') {
    const second = new OfflineExporter(renderer, scene, camera, {
      width: 640, height: 360, fps: 24, codec: 'hevc-10bit', bitrateMbps: 20,
      warmupFrames: 2, onStep: animate,
      outputPath: 'casimir-asset://s6-export/out_hevc10.mp4',
      showProgressOverlay: false, pausePageRaf: false,
    });
    hevc = await second.renderRange({ frames: 8 });
    restoreAfterHevc = {
      aspect: camera.aspect, projectionError: project(),
      width: renderer.width, height: renderer.height,
    };
    await second.dispose();
  }
  window.__s5Shader = {
    running: false, pass: true, h264, hevc,
    restoreAfterH264, restoreAfterHevc,
    lastError: renderer.device.getLastError(),
    errorHistory: renderer.device.getErrorHistory(0)?.recentErrors ?? [],
  };
} catch (error) {
  window.__s5Shader = {
    running: false, pass: false, error: String(error?.stack ?? error),
    lastError: renderer?.device?.getLastError?.() ?? null,
  };
}
