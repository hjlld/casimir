import test from 'node:test';
import assert from 'node:assert/strict';
import { RenderGraph } from '../packages/three/src/renderer/RenderGraph.mjs';
import { HardwareVideoTexture } from '../packages/three/index.mjs';
import { DLSS } from '../packages/three/addons/vendor/DLSS.mjs';
import { UPSCALER_MODES } from '../packages/three/addons/vendor/UpscalerPass.mjs';
import { FSR3 } from '../packages/three/addons/vendor/FSR3.mjs';
import { MetalFX } from '../packages/three/addons/vendor/MetalFX.mjs';
import { Reflex } from '../packages/three/addons/vendor/Reflex.mjs';
import { UnsupportedBackendError } from '../packages/three/addons/vendor/errors.mjs';
import { TransientTexturePool } from '../packages/three/addons/passes/TransientTexturePool.mjs';
import { TAAPass } from '../packages/three/addons/passes/TAAPass.mjs';
import { FXAAPass } from '../packages/three/addons/passes/FXAAPass.mjs';
import { AutoExposurePass } from '../packages/three/addons/passes/AutoExposurePass.mjs';
import { BloomPass } from '../packages/three/addons/passes/BloomPass.mjs';
import { DepthOfFieldPass } from '../packages/three/addons/passes/DepthOfFieldPass.mjs';
import { MotionBlurPass } from '../packages/three/addons/passes/MotionBlurPass.mjs';
import { ToneMappingPass } from '../packages/three/addons/passes/ToneMappingPass.mjs';
import { HLSLPostPass } from '../packages/three/addons/passes/HLSLPostPass.mjs';
import {
  BLOOM_COMBINE_SOURCE, DOF_SOURCE, MOTION_BLUR_SOURCE, TONE_MAPPING_SOURCE,
} from '../packages/three/addons/passes/PostShaders.mjs';

function mockDevice(overrides = {}) {
  let handle = 10;
  const commands = [];
  return { isNative: true, backend: 'd3d12', commands,
    getAdapterInfo: () => ({ features: { dlss: true, dlssRayReconstruction: true, fsr3: true,
      reflex: true, dlssFrameGen: true }, vendor: { slVersion: '1', dlssVersion: '2',
      dlssRrVersion: '3', fsrUpscaleVersion: '4', fsrFrameGenVersion: '5' } }),
    createVideoTexture: () => ({ handle: ++handle, kind: 'video-texture' }),
    destroy: () => true,
    createCommandEncoder: () => { const list = []; return { setReflexMode(mode) { list.push(mode); },
      submit(active) { commands.push({ list, active }); return true; } }; },
    ...overrides };
}

function mockRenderer(device = mockDevice()) {
  const graph = new RenderGraph(device);
  graph.addPass({ id: 'OpaqueForwardPass', callback() {} });
  graph.addPass({ id: 'TransparentForwardPass', dependencies: ['OpaqueForwardPass'], callback() {} });
  graph.addPass({ id: 'CompositePass', dependencies: ['TransparentForwardPass'], callback() {} });
  return { device, renderGraph: graph, renderScale: 1, jitter: [0, 0], jitterClears: 0,
    setRenderScale(value) { this.renderScale = value; return this; },
    setJitter(x, y) { this.jitter = [x, y]; return this; },
    clearJitter() { this.jitter = [0, 0]; this.jitterClears++; return this; } };
}

test('vendor capability probes stay honest and MetalFX rejects D3D12', () => {
  const device = mockDevice();
  assert.equal(DLSS.isSupported(device), true);
  assert.equal(DLSS.isRayReconstructionSupported(device), true);
  assert.deepEqual(DLSS.getSupportedVersions(device), { slVersion: '1', dlssVersion: '2',
    dlssRrVersion: '3', frameGenSupported: true });
  assert.equal(FSR3.isSupported(device), true);
  assert.deepEqual(FSR3.getSupportedVersions(device), { upscaleVersion: '4',
    frameGenVersion: '5', frameGenSupported: false });
  assert.equal(Reflex.isSupported(device), true);
  assert.equal(MetalFX.isSupported(device), false);
  assert.throws(() => new MetalFX().compile(device), UnsupportedBackendError);
});

test('DLSS.whenReady uses bounded compact frames and stops on hard provider errors', async () => {
  let pumps = 0, available = false;
  const delayed = {
    _casimirVendorWarmupDone: false,
    pumpFrame() { pumps++; if (pumps >= 2) available = true; },
    getAdapterInfo() {
      return { vendorId: 0x10de, deviceName: 'NVIDIA Test GPU',
        features: { dlss: available }, vendor: { initialized: false, lastError: '' } };
    },
  };
  assert.equal(await DLSS.whenReady(delayed, { maxFrames: 90, intervalMs: 0 }), true);
  assert.equal(pumps, 2);
  assert.equal(delayed._casimirVendorWarmupDone, true);
  let failedPumps = 0;
  const missingDll = {
    pumpFrame() { failedPumps++; },
    getAdapterInfo: () => ({ vendorId: 0x10de, features: { dlss: false },
      vendor: { initialized: false, lastError: 'No Streamline DLL found' } }),
  };
  assert.equal(await DLSS.whenReady(missingDll, { maxFrames: 90, intervalMs: 0 }), false);
  assert.equal(failedPumps, 1);
  assert.equal(missingDll._casimirVendorWarmupDone, true);
});

test('upscaler mode ids match the native Streamline and FFX contracts', () => {
  assert.deepEqual(UPSCALER_MODES.dlaa, { scale: 1, dlssMode: 1 });
  assert.deepEqual(UPSCALER_MODES['native-aa'], { scale: 1, dlssMode: 1 });
  assert.deepEqual(UPSCALER_MODES.quality, { scale: 0.67, dlssMode: 2 });
  assert.deepEqual(UPSCALER_MODES.balanced, { scale: 0.58, dlssMode: 3 });
  assert.deepEqual(UPSCALER_MODES.performance, { scale: 0.5, dlssMode: 4 });
});

test('DLSS and FSR3 own scale/jitter lifecycle and emit native denoiser records', () => {
  const device = mockDevice(), renderer = mockRenderer(device); let calls = 0, reset = false, denoiserCalls = 0;
  device.getDescriptorIndex = () => ++calls;
  const dlss = new DLSS({ mode: 'quality' }).attach(renderer);
  assert.equal(renderer.renderScale, 0.67);
  dlss.beforeRender({ renderer, frame: 0, camera: {} });
  assert.notDeepEqual(renderer.jitter, [0, 0]);
  const history = { elements: new Float32Array(16) }, projection = history;
  const color = { handle: 20 }, display = { handle: 21 }, guides = {
    depth: { handle: 22 }, motionVectors: { handle: 23 },
    normalRoughness: { handle: 24 }, albedoMetallic: { handle: 25 } };
  const encoder = { runDenoiserPass(desc) {
    denoiserCalls ++;
    assert.equal(desc.backend, 'dlss_sr'); assert.equal(desc.colorIn, color);
    assert.equal(desc.colorOut, display); assert.equal(desc.mvec, guides.motionVectors);
    assert.equal(desc.dlssMode, 2); reset = desc.resetHistory;
  } };
  dlss.record(encoder, { renderer, renderState: { colorTarget: color, displayTarget: display,
    gBuffer: guides }, gBuffer: guides, camera: { matrixWorldInverse: history, projectionMatrix: projection,
    position: { x: 0, y: 0, z: 1 } }, previousCamera: null });
  assert.equal(reset, true);
  assert.equal(denoiserCalls, 1);
  dlss.setRayReconstruction(true).record({ runDenoiserPass(desc) {
    assert.equal(desc.backend, 'dlss_rr'); assert.equal(desc.diffAlbedo, guides.albedoMetallic);
  } }, { renderer, renderState: { colorTarget: color, displayTarget: display, gBuffer: guides },
    gBuffer: guides, camera: { matrixWorldInverse: history, projectionMatrix: projection, position: { x: 0, y: 0, z: 1 } } });
  dlss.dispose();
  assert.equal(renderer.renderScale, 1); assert.deepEqual(renderer.jitter, [0, 0]);
  const fsr = new FSR3({ mode: 'balanced' }).attach(renderer);
  assert.equal(renderer.renderScale, 0.58);
  fsr.setEnabled(false); assert.equal(renderer.renderScale, 1);
});

test('Reflex encodes boost and sends off during disposal', () => {
  const device = mockDevice(), renderer = mockRenderer(device);
  const reflex = new Reflex({ mode: 'boost' }).attach(renderer);
  const list = []; reflex.record({ setReflexMode(mode) { list.push(mode); } });
  reflex.dispose();
  assert.deepEqual(list, ['boost']); assert.deepEqual(device.commands.at(-1).list, [0]);
});

test('HardwareVideoTexture waits for readiness, loops and records handle-stable commands', async () => {
  const device = mockDevice(), texture = new HardwareVideoTexture(device, 'clip.mp4',
    { fps: 30, loop: true, frameCount: 12 });
  let pumped = 0; device.pumpFrame = () => { pumped++; };
  device.getAdapterInfo = () => ({ apiSupport: { videoDecode: true }, features: { videoDecode: true } });
  assert.equal(texture.update(0, { stepVideoTexture() { throw new Error('earlier than ready'); } }), false);
  await texture.ready(3);
  assert.equal(pumped, 3);
  const commands = [], encoder = { stepVideoTexture(target, options) {
    assert.equal(target, texture); commands.push({ ...options });
  } };
  texture.stepFrame(13).update(0, encoder);
  assert.equal(texture.currentFrame, 1); assert.equal(commands.at(-1).frameIndex, 1);
  assert.equal(commands.at(-1).handle, texture.handle); assert.equal(texture.playing, false);
  texture.play().seek(1).update(0, encoder);
  texture.update(1 / 30, encoder);
  assert.equal(texture.currentFrame, 2); assert.equal(commands.at(-1).frameIndex, 2);
  texture.dispose(); assert.equal(texture.gpuResource, undefined ?? null);
});

test('TransientTexturePool preserves alias descriptors and lifecycle counters', () => {
  const specified = [], device = mockDevice({
    createTransientTexture(desc) { specified.push(desc); return { handle: 100 + specified.length }; },
    getMemoryStats: () => ({ transientHeapBytes: 4096, transientSavedBytes: 2048 }),
  });
  const pool = new TransientTexturePool(device), acquired = [], released = [];
  const encoder = { acquireTransientTexture: (r) => acquired.push(r.handle),
    releaseTransientTexture: (r) => released.push(r.handle) };
  const a = pool.create('a', { width: 64, height: 64, format: 'rgba16float', usage: 2,
    aliasGroup: 7, lifetimeStartPass: 0, lifetimeEndPass: 1 });
  const b = pool.create('b', { width: 64, height: 64, format: 'rgba16float', usage: 2,
    aliasGroup: 7, lifetimeStartPass: 2, lifetimeEndPass: 3 });
  assert.equal(a.handle, 101); assert.equal(b.handle, 102);
  assert.equal(specified[0].aliasGroup, specified[1].aliasGroup); assert.equal(specified[0].bindless, true);
  pool.acquire(encoder, 'a'); pool.release(encoder, 'a');
  pool.acquire(encoder, 'a'); pool.release(encoder, 'a');
  const stats = pool.getStats();
  assert.deepEqual(acquired, [101, 101]); assert.deepEqual(released, [101, 101]);
  assert.equal(stats.reuseCount, 1); assert.equal(stats.transientHeapBytes, 4096);
  assert.equal(stats.transientSavedBytes, 2048);
});

test('post passes expose SM 6.6 compute and HDR/physics contracts', () => {
  const taa = new TAAPass(), fxaa = new FXAAPass(), exposure = new AutoExposurePass();
  const bloom = new BloomPass(), dof = new DepthOfFieldPass(), motion = new MotionBlurPass();
  const tone = new ToneMappingPass({ mode: 'aces', exposure: exposure });
  const custom = new HLSLPostPass({ uniforms: { strength: 2, tint: [1, 0, 0] },
    hlslSource: 'return inputColor * strength * float4(tint, 1);' });
  assert.match(taa._compute.hlslSource, /MotionTexture/);
  assert.match(taa._compute.hlslSource, /ToYCoCg/);
  assert.match(fxaa._compute.hlslSource, /Luma/);
  assert.match(exposure._compute.hlslSource, /InterlockedAdd\(sHistogram/);
  assert.match(BLOOM_COMBINE_SOURCE, /EffectTexture/);
  assert.match(DOF_SOURCE, /SceneDepth/);
  assert.match(MOTION_BLUR_SOURCE, /MotionTexture/);
  assert.match(TONE_MAPPING_SOURCE, /MapAces/);
  assert.match(custom._compute.hlslSource, /cbuffer PostUniforms/);
  assert.match(custom._compute.hlslSource, /float3 tint/);
  for (const pass of [taa, fxaa, exposure, bloom, dof, motion, tone, custom]) {
    assert.equal(pass.type, pass.constructor.name); assert.equal(pass.needsGBuffer,
      ['TAAPass', 'DepthOfFieldPass', 'MotionBlurPass'].includes(pass.type));
    pass.dispose();
  }
});
