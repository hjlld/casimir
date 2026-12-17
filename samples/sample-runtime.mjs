import {
  AmbientLight, DirectionalLight, Mesh, MeshStandardMaterial, NativeRenderer,
  PerspectiveCamera, Scene, SphereGeometry,
} from '@casimir-gpu/three';

export const SAMPLE_WIDTH = 640;
export const SAMPLE_HEIGHT = 360;

function createHud(canvas, options) {
  const existing = document.getElementById('sample-hud');
  if (existing) existing.remove();
  const hud = document.createElement('aside');
  hud.id = 'sample-hud';
  hud.setAttribute('aria-label', 'Sample instrumentation');
  hud.style.cssText = [
    'position:fixed','top:14px','left:14px','z-index:20','pointer-events:none',
    'max-width:min(620px,calc(100vw - 28px))','padding:10px 12px',
    'border:1px solid #30343D','border-radius:8px','background:#0E1117',
    'color:#DCE5EE','font:12px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace',
    'box-shadow:0 8px 30px #0008',
  ].join(';');
  const title = document.createElement('div');
  title.textContent = options.title ?? document.title ?? 'Casimir OpenSDK sample';
  title.style.cssText = 'color:#F2F6FA;font-weight:650;margin-bottom:4px';
  const details = document.createElement('div');
  details.dataset.role = 'instrument-details';
  details.style.cssText = 'color:#7AC6E6';
  const hints = document.createElement('div');
  hints.textContent = options.hints ?? 'Drag to orbit, use the wheel to zoom';
  hints.style.cssText = 'color:#EEB178;margin-top:4px';
  hud.append(title, details, hints);
  document.body.append(hud);
  canvas.setAttribute('aria-describedby', hud.id);
  return details;
}

function graphSummary(renderer) {
  const report = renderer.inspectRenderGraph?.() ?? {};
  const passes = Array.isArray(report.passes) ? report.passes : [];
  if (passes.length === 0) return 'explicit graph pending';
  return passes.map((pass) => {
    const timing = Number.isFinite(pass.gpuTimeMs) ? ` ${pass.gpuTimeMs.toFixed(2)} ms` : '';
    return `${pass.name ?? pass.id ?? 'pass'}${timing}`;
  }).join(' / ');
}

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
    title: options.title ?? document.title ?? 'Casimir OpenSDK sample', hints: options.hints,
    inspectRenderGraph() { return renderer.inspectRenderGraph(); },
    adapter() { return renderer.device.getAdapterInfo(); },
    captureFrame: options.captureFrame ?? null,
  };
  const hudDetails = createHud(canvas, options);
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
      if (state.framesExecuted % 12 === 0) {
        hudDetails.textContent = `D3D12 SM 6.6+ | ${renderer.width ?? SAMPLE_WIDTH}x${
          renderer.height ?? SAMPLE_HEIGHT} | ${graphSummary(renderer)}`;
      }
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
