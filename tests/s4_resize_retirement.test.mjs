import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene } from '../packages/three/index.mjs';
import { renderFrame } from '../packages/three/src/internal/renderer/NativeRendererFrame.mjs';

test('NativeRendererFrame defers retired target destruction until GPU framesExecuted advances', () => {
  const destroyed = [];
  let gpuFrames = 360;
  const renderer = {
    isNative: true,
    _ready: true,
    _disposed: false,
    _elapsedSeconds: 0,
    renderWidth: 128,
    renderHeight: 128,
    viewport: { x: 0, y: 0, width: 128, height: 128 },
    scissor: { x: 0, y: 0, width: 128, height: 128 },
    _frameTarget: { handle: 10, width: 128, height: 128 },
    _displayTarget: { handle: 11, width: 128, height: 128 },
    _depthTarget: { handle: 12, width: 128, height: 128 },
    _retiredTargets: [{ resource: { handle: 99 }, afterFrame: 2 }],
    info: { render: { frame: 0, calls: 0, triangles: 0, meshlets: 0 }, memory: {} },
    device: {
      getAdapterInfo: () => ({ framesExecuted: gpuFrames }),
      createCommandEncoder: () => ({
        beginRenderPass() {},
        endRenderPass() {},
        compositeToCanvas() {},
        submit() { return true; },
      }),
      destroy(res) { destroyed.push(res.handle); return true; },
      _drainFrameTasks() {},
    },
    nodeMaterials: { recordPendingComputes() {} },
    cache: { releaseRetired() {}, info: { geometries: 0, textures: 0 } },
    renderGraph: { passes: [], record() {} },
    gBufferPipeline: { _jitter: [0, 0], disable() {} },
    rasterGBufferPipeline: { disable() {} },
    _needsGBuffer: () => false,
    _needsFullGBuffer: () => false,
    _createLights: () => ({ count: 0, srvIndex: 0 }),
    _packBuiltinUniforms() {},
    _forwardPass() {},
    _shouldUseSinglePassMrt: () => false,
    clearColor: { r: 0, g: 0, b: 0 },
    clearAlpha: 1,
    toneMapping: 0,
    toneMappingExposure: 1,
  };
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  // JS ticks 4 frames while GPU is stalled at 360 (e.g. window maximize).
  for (let i = 0; i < 4; i++) renderFrame(renderer, scene, camera, 1 / 60, {});
  assert.deepEqual(destroyed, []);
  assert.equal(renderer._retiredTargets.length, 1);

  // GPU advances 1 frame (361 < 362): still held.
  gpuFrames = 361;
  renderFrame(renderer, scene, camera, 1 / 60, {});
  assert.deepEqual(destroyed, []);

  // GPU advances 2 frames (362 >= 362): safely destroyed.
  gpuFrames = 362;
  renderFrame(renderer, scene, camera, 1 / 60, {});
  assert.deepEqual(destroyed, [99]);
  assert.equal(renderer._retiredTargets.length, 0);
});
