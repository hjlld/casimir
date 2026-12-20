import {
  AmbientLight, BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial,
  NativeRenderer, PerspectiveCamera, Scene,
} from '@casimir-gpu/three';
import { DLSS } from '@casimir-gpu/three/addons/vendor/DLSS.mjs';
import { FSR3 } from '@casimir-gpu/three/addons/vendor/FSR3.mjs';
import { Reflex } from '@casimir-gpu/three/addons/vendor/Reflex.mjs';
import { MetalFX } from '@casimir-gpu/three/addons/vendor/MetalFX.mjs';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass.mjs';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const backend = new URLSearchParams(location.search).get('backend') || 'dlss';
window.__s5Shader = { running: true };
let renderer, pass, reflex, dxrPass;
let keepAlive = false;
try {
  const canvas = document.getElementById('c');
  renderer = new NativeRenderer({ canvas, width: 640, height: 480, clearColor: 0x102030 });
  const device = renderer.device;
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 0.8));
  const light = new DirectionalLight(0xffffff, 4);
  light.position.set(2, 3, 4); scene.add(light);
  const box = new Mesh(new BoxGeometry(2.2, 2.2, 0.5),
    new MeshStandardMaterial({ color: 0xff5a20, roughness: 0.4 }));
  box.position.set(0, 0, 0); scene.add(box);
  const camera = new PerspectiveCamera(50, 640 / 480, 0.1, 100);
  camera.position.set(0.8, 0.5, 4.5); camera.lookAt({ x: 0, y: 0, z: 0, isVector3: true });
  const initialSeq = device.getErrorHistory().errorSeq;
  await renderer.ready(scene);
  for (let attempt = 0; attempt < 40; attempt++) {
    device.pumpFrame();
    const ready = backend === 'dlss' ? DLSS.isSupported(device) :
      backend === 'rr' ? DLSS.isRayReconstructionSupported(device) :
      backend === 'fsr' ? FSR3.isSupported(device) : Reflex.isSupported(device);
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (backend === 'dlss' || backend === 'rr') {
    pass = new DLSS({ mode: 'quality', rayReconstruction: backend === 'rr' }).attach(renderer);
    if (backend === 'rr') {
      dxrPass = new DXRShadowPass({ id: 'S5DxrShadow', mode: 'rayquery',
        lightIndex: 0, samplesPerPixel: 1, bias: 0.01 });
      renderer.renderGraph.insertPassBefore('CompositePass', dxrPass);
    }
  } else if (backend === 'fsr') {
    pass = new FSR3({ mode: 'quality' }).attach(renderer);
  } else if (backend === 'reflex') {
    reflex = new Reflex({ mode: 'boost' }).attach(renderer);
  } else {
    throw new Error(`unknown backend ${backend}`);
  }
  await renderer.ready(scene);
  for (let i = 0; i < 7; i++) {
    renderer.render(scene, camera, 1 / 60);
    await nextFrame();
  }
  device.pumpFrame();
  await nextFrame();
  const beforeDispose = device.getAdapterInfo();
  if (reflex) {
    reflex.dispose();
    device.pumpFrame();
    await nextFrame();
    await nextFrame();
  }
  const adapter = device.getAdapterInfo();
  const error = device.getLastError();
  const vendor = adapter.vendor || {};
  const evaluated = backend === 'dlss' ? vendor.dlssSrEvaluated === true :
    backend === 'rr' ? vendor.dlssRrEvaluated === true :
    backend === 'fsr' ? vendor.fsr3Evaluated === true :
    beforeDispose.vendor?.reflexMode === 2 && vendor.reflexMode === 0;
  const capabilities = {
    dlss: DLSS.isSupported(device), rr: DLSS.isRayReconstructionSupported(device),
    fsr: FSR3.isSupported(device), reflex: Reflex.isSupported(device),
    metalFx: MetalFX.isSupported(device),
  };
  window.__s5Shader = {
    running: false, pass: evaluated && error.seq === initialSeq &&
      capabilities.dlss && capabilities.rr && capabilities.fsr &&
      capabilities.reflex && !capabilities.metalFx,
    backend, evaluated, beforeDispose: beforeDispose.vendor,
    adapter: vendor, capabilities, error, framesExecuted: adapter.framesExecuted,
    display: [renderer._displayTarget?.width, renderer._displayTarget?.height],
    render: [renderer.renderWidth, renderer.renderHeight],
    dxrDispatched: !!dxrPass?.outputResource?.handle,
  };
  keepAlive = true;
  const pump = () => {
    renderer.render(scene, camera, 1 / 60); device.pumpFrame();
    requestAnimationFrame(pump);
  };
  window.__s5PresentOnce = () => {
    renderer.render(scene, camera, 1 / 60);
    device.pumpFrame();
  };
  window.__s5KeepAlive = pump;
  requestAnimationFrame(pump);
} catch (error) {
  window.__s5Shader = {
    running: false, pass: false, backend,
    error: String(error?.stack || error),
    diagnostic: renderer?.device?.getLastError?.() || null,
    vendor: renderer?.device?.getAdapterInfo?.()?.vendor || null,
  };
} finally {
  if (!keepAlive) {
    try { pass?.dispose?.(); reflex?.dispose?.(); dxrPass?.dispose?.(); renderer?.dispose?.(); } catch {}
  }
}
