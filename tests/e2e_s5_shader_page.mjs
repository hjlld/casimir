import {
  AmbientLight, DirectionalLight, Mesh, MeshStandardMaterial, NativeRenderer,
  PerspectiveCamera, PlaneGeometry, Scene,
} from '@casimir-gpu/three';
import { TextureUsage } from '@casimir-gpu/gpu';
import { ComputePass } from '@casimir-gpu/three';
import { AutoExposurePass } from '@casimir-gpu/three/addons/passes/AutoExposurePass';
import { BloomPass } from '@casimir-gpu/three/addons/passes/BloomPass';
import { FXAAPass } from '@casimir-gpu/three/addons/passes/FXAAPass';
import { ToneMappingPass } from '@casimir-gpu/three/addons/passes/ToneMappingPass';
import { HLSLPostPass } from '@casimir-gpu/three/addons/passes/HLSLPostPass';
import { TAAPass } from '@casimir-gpu/three/addons/passes/TAAPass';
import { DepthOfFieldPass } from '@casimir-gpu/three/addons/passes/DepthOfFieldPass';
import { MotionBlurPass } from '@casimir-gpu/three/addons/passes/MotionBlurPass';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
window.__s5Shader = { running: true };
let renderer = null;
try {
  const canvas = document.getElementById('c');
  renderer = new NativeRenderer({ canvas, width: 320, height: 240, clearColor: 0x050910 });
  const { device } = renderer;
  if (!device.isNative) throw new Error('native device unavailable');
  const submittedDispatches = [];
  const submitBinary = device.submitBinaryCommands.bind(device);
  device.submitBinaryCommands = (bytes, active) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let offset = 0;
    while (offset + 8 <= view.byteLength) {
      const op = view.getUint32(offset, true), size = view.getUint32(offset + 4, true);
      if (op === 11 && offset + 12 <= view.byteLength) submittedDispatches.push(
        { pipeline: view.getUint32(offset + 8, true), active });
      offset += size;
    }
    return submitBinary(bytes, active);
  };
  const scene = new Scene();
  scene.add(new AmbientLight(0x404050, 0.4));
  const light = new DirectionalLight(0xffffff, 3); light.position.set(0, 2, 3); scene.add(light);
  scene.add(new Mesh(new PlaneGeometry(3, 3), new MeshStandardMaterial({ color: 0xff3300 })));
  const camera = new PerspectiveCamera(50, 320 / 240, 0.1, 50);
  camera.position.set(0, 0, 3); camera.lookAt({ x: 0, y: 0, z: 0, isVector3: true });
  const direct = new ComputePass({ hlslSource: '[numthreads(1,1,1)] void CSMain() {}', bindless: true });
  await direct.compile(device);
  const exposure = new AutoExposurePass({ minExposure: 0.5, maxExposure: 2, adaptationSpeed: 4 });
  const only = new URLSearchParams(location.search).get('only');
  if (!only || only === 'auto') exposure.attach(renderer);
  const passes = [
    new FXAAPass({ id: 'Fxaa' }), new BloomPass({ id: 'Bloom', threshold: 1, strength: 0.25 }),
    new ToneMappingPass({ id: 'Tone', mode: 'aces', exposure }),
    new HLSLPostPass({ id: 'Custom', uniforms: { strength: 1 }, hlslSource: 'return inputColor * strength;' }),
  ];
  for (const pass of passes) if (!only || only === pass.id.toLowerCase()) pass.attach(renderer);
  const compileOnly = [new TAAPass({ id: 'TAA' }), new DepthOfFieldPass({ id: 'Dof' }),
    new MotionBlurPass({ id: 'Motion' })];
  for (const pass of compileOnly) if (!only || only === pass.id.toLowerCase()) {
    pass.attach(renderer); pass.setEnabled(!!only);
  }
  for (const pass of passes) if (pass.renderer) await pass.compile(device, renderer);
  if (exposure.renderer) await exposure.compile(device, renderer);
  for (const pass of compileOnly) if (pass.renderer) await pass.compile(device, renderer);
  const tile = Math.max(1, device.getAdapterInfo().shadingRateImageTileSize || 16);
  const rateWidth = Math.ceil(320 / tile), rateHeight = Math.ceil(240 / tile);
  const rateTexture = device.createTexture({ width: rateWidth, height: rateHeight, format: 'r8uint',
    usage: TextureUsage.SHADING_RATE | TextureUsage.STORAGE | TextureUsage.SAMPLED | TextureUsage.COPY_DST, bindless: true,
    label: 'S5 VRS 1x1' });
  device.writeTexture(rateTexture, { width: rateWidth, height: rateHeight, bytesPerRow: rateWidth },
    new Uint8Array(rateWidth * rateHeight));
  renderer.setShadingRate({ image: rateTexture, baseRate: '2x2', combiner: 'override' });
  await renderer.ready(scene);
  await renderer.ready(scene);
  await nextFrame(); await nextFrame();
  for (let i = 0; i < 2; i++) {
    device.createCommandEncoder().submit(false);
    await nextFrame();
  }
  const probeEncoder = device.createCommandEncoder();
  probeEncoder.dispatchCompute({ pipeline: direct._compiled.pipeline, workgroups: [1, 1, 1], constants: [] });
  const probeSubmit = probeEncoder.submit(false);
  const pipelineHandles = { fxaa: passes[0]._compute?._compiled?.pipeline?.handle || 0,
    bloom: Object.fromEntries(Object.entries(passes[1]._pipelines || {}).map(([name, pass]) =>
      [name, pass._compiled.pipeline.handle])),
    tone: passes[2]._compute?._compiled?.pipeline?.handle || 0,
    custom: passes[3]._compute?._compiled?.pipeline?.handle || 0,
    direct: direct._compiled.pipeline.handle, probeSubmit,
    exposure: exposure._clearPipeline ? [exposure._clearPipeline._compiled.pipeline.handle,
      exposure._histogramPipeline._compiled.pipeline.handle, exposure._finalize._compiled.pipeline.handle] : [],
    taa: compileOnly[0]._compute?._compiled?.pipeline?.handle || 0,
    dof: compileOnly[1]._compute?._compiled?.pipeline?.handle || 0,
    motion: compileOnly[2]._compute?._compiled?.pipeline?.handle || 0 };
  for (let i = 0; i < 4; i++) { renderer.render(scene, camera, 1 / 60); await nextFrame(); }
  const pipelineProbe = {};
  for (const handle of [5, 20, 18, 22, 27, 29, 31, 33, 35, 37, 39, 41, 43]) {
    const probe = device.createCommandEncoder();
    probe.dispatchCompute({ pipeline: { handle }, workgroups: [0, 0, 0], constants: [] });
    probe.submit(false);
    pipelineProbe[handle] = device.getLastError();
  }
  const error = device.getLastError();
  window.__s5Shader = { running: false, pass: error.seq === 0,
    frame: renderer.info.render.frame, scale: renderer.renderScale,
    passes: renderer.renderGraph.inspect().lastRecorded.map((entry) => entry.name),
    exposureBuffer: exposure.getExposureBuffer()?.handle || 0,
    bloomStats: passes[1].getStats(), pipelineHandles, submittedDispatches, pipelineProbe, lastError: error,
    vrs: { tile, rateWidth, rateHeight, infoTile: device.getAdapterInfo().shadingRateImageTileSize },
    adapter: device.getAdapterInfo(),
    errors: device.getErrorHistory(0).recentErrors.slice(-24) };
  const keepAlive = () => {
    renderer.render(scene, camera, 1 / 60);
    device.pumpFrame();
    requestAnimationFrame(keepAlive);
  };
  requestAnimationFrame(keepAlive);
} catch (error) {
  window.__s5Shader = { running: false, pass: false, error: String(error?.stack || error),
    diagnostics: renderer?.device?.getLastShaderDiag?.() || null,
    lastError: renderer?.device?.getLastError?.() || null };
}
