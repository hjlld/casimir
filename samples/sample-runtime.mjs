import {
  AmbientLight, DirectionalLight, Mesh, MeshStandardMaterial, NativeRenderer,
  PerspectiveCamera, Scene, SphereGeometry,
} from '@casimir-gpu/three';

export const SAMPLE_WIDTH = 640;
export const SAMPLE_HEIGHT = 360;

export async function startSample(options = {}) {
  const canvas = document.getElementById('c');
  const renderer = new NativeRenderer({
    canvas, width: SAMPLE_WIDTH, height: SAMPLE_HEIGHT, pixelRatio: 1,
    clearColor: options.clearColor ?? 0x07131f,
  });
  if (!renderer.device?.isNative) throw new Error('D3D12 native device unavailable');
  const scene = new Scene();
  const camera = new PerspectiveCamera(46, SAMPLE_WIDTH / SAMPLE_HEIGHT, 0.05, 200);
  camera.position.set(0, 0.3, 4.2);
  camera.lookAt({ isVector3: true, x: 0, y: 0, z: 0 });
  if (options.defaultLighting !== false) {
    scene.add(new AmbientLight(0x8399b5, 0.35));
    const light = new DirectionalLight(0xffead1, 3);
    light.position.set(3, 5, 4);
    scene.add(light);
  }
  if (options.defaultSphere !== false) {
    const mesh = new Mesh(new SphereGeometry(0.78, 24, 16), new MeshStandardMaterial({
      color: options.color ?? 0x2ea8c7, roughness: 0.38, metalness: 0.12,
    }));
    mesh.name = 'SampleSubject';
    scene.add(mesh);
  }
  const state = {
    renderer, scene, camera, device: renderer.device, ready: false,
    framesExecuted: 0, errors: [], running: true,
    inspectRenderGraph() { return renderer.inspectRenderGraph(); },
    adapter() { return renderer.device.getAdapterInfo(); },
    captureFrame: options.captureFrame ?? null,
  };
  globalThis.__sampleState = state;
  globalThis.__casimirRenderer = renderer;
  globalThis.__casimirDevice = renderer.device;
  await options.prepare?.({ renderer, scene, camera, device: renderer.device, state });
  await renderer.ready(scene);
  const animate = (time) => {
    if (!state.running) return;
    try {
      options.update?.({ renderer, scene, camera, device: renderer.device, state, time });
      state.update?.({ renderer, scene, camera, device: renderer.device, state, time });
      renderer.render(scene, camera, 1 / 60);
      state.framesExecuted = renderer.info.render.frame;
    } catch (error) {
      if (state.errors.length < 32) state.errors.push(String(error?.stack ?? error));
    }
    requestAnimationFrame(animate);
  };
  state.ready = true;
  requestAnimationFrame(animate);
  return state;
}

export function stopSample() {
  if (globalThis.__sampleState) globalThis.__sampleState.running = false;
}
