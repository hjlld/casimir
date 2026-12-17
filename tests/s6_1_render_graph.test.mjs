import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeRenderer } from '@casimir-gpu/three';
import { RenderGraph } from '../packages/three/src/renderer/RenderGraph.mjs';
import { inspectRenderGraph } from '../packages/three/src/renderer/RenderGraphInspector.mjs';

function nativeRendererFixture() {
  let handle = 0;
  const device = {
    isNative: true, backend: 'native',
    createTexture() { return { handle: ++handle, width: 64, height: 64 }; },
    destroy() { return true; },
    setTargetCanvasSize() {},
    getAdapterInfo() { return { limits: { shadingRateImageTileSize: 16 }, activeResourceCount: 4 }; },
    getMemoryStats() { return { textureCommittedBytes: 0 }; },
    getLastError() { return { seq: 0, message: '' }; },
  };
  return new NativeRenderer({ device, width: 64, height: 64, pixelRatio: 1 });
}

test('getRecordTarget follows the rendered presentation source instead of a fresh display target', () => {
  const renderer = nativeRendererFixture();
  const originalFrame = renderer._frameTarget;
  const originalDisplay = renderer._displayTarget;
  assert.equal(renderer._lastPresentedTarget, null);
  assert.equal(renderer.getRecordTarget(), originalFrame);
  const composite = renderer.renderGraph.passes.find((entry) => entry.id === 'CompositePass');
  let composited = null;
  renderer._renderState = { colorTarget: originalFrame };
  composite.callback({ compositeToCanvas(description) { composited = description.source; } });
  assert.equal(composited, originalFrame);
  assert.equal(renderer._lastPresentedTarget, originalFrame);
  assert.equal(renderer.getRecordTarget(), originalFrame);

  renderer.renderScale = 0.5;
  renderer._lastPresentedTarget = null;
  assert.equal(renderer.getRecordTarget(), originalDisplay);
  renderer._lastPresentedTarget = originalFrame;
  assert.equal(renderer.getRecordTarget(), originalFrame);

  renderer._allocateTargets();
  assert.equal(renderer._lastPresentedTarget, null);
  assert.notEqual(renderer._frameTarget, originalFrame);
  assert.notEqual(renderer._displayTarget, originalDisplay);
});

test('inserted passes inherit names and gpuMs timings match marker pass ids', () => {
  const device = {
    createFence() { return { handle: 1 }; },
    getPassTimings() {
      return { passes: [
        { passId: 2, name: 'Lighting', gpuMs: 0.75 },
        { passId: 1, name: 'Inserted', gpuMs: 0.25 },
      ] };
    },
  };
  const graph = new RenderGraph(device, { name: 'TimingGraph' });
  graph.addPass({ id: 'Lighting', name: 'Lighting', callback() {} });
  graph.insertPassBefore('Lighting', { pass: { id: 'Inserted', record() {} } });
  graph.record({});

  const recorded = graph.inspect().lastRecorded;
  assert.deepEqual(recorded.map((entry) => [entry.id, entry.name, entry.markerPassId]), [
    ['Inserted', 'Inserted', 1],
    ['Lighting', 'Lighting', 2],
  ]);
  const inspected = graph.inspect().passes;
  const inserted = inspected.find((entry) => entry.id === 'Inserted');
  const lighting = inspected.find((entry) => entry.id === 'Lighting');
  assert.equal(inserted.name, 'Inserted');
  assert.equal(inserted.timing.passId, 1);
  assert.equal(inserted.gpuTimeMs, 0.25);
  assert.equal(lighting.timing.passId, 2);
  assert.equal(lighting.gpuTimeMs, 0.75);

  graph.dispose();
});

test('renderer inspection reports active pass-scoped VRS and distinguishes it from global VRS', () => {
  const renderer = {
    device: {
      getAdapterInfo() { return { limits: { shadingRateImageTileSize: 16 }, activeResourceCount: 3 }; },
      getMemoryStats() { return {}; }, getLastError() { return { seq: 0 }; },
    },
    renderGraph: {
      frame: 1, passes: [{
        id: 'Opaque', enabled: true, pass: { enabled: true },
        vrs: { baseRate: '2x2', combiner: 'override' },
      }],
      inspect() { return { passes: [], transients: [] }; },
    },
    cache: { info: {} }, _shadingRate: null, _physicalSize: [640, 360],
    renderWidth: 640, renderHeight: 360, viewport: { width: 640, height: 360 },
    renderScale: 1, _needsGBuffer() { return false; },
  };
  let snapshot = inspectRenderGraph(renderer);
  assert.equal(snapshot.vrs.enabled, true);
  assert.equal(snapshot.vrs.passScoped, true);
  assert.equal(snapshot.vrs.baseRate, '2x2');
  assert.equal(snapshot.vrs.combiner, 'override');

  renderer._shadingRate = { baseRate: '1x1', combiner: 'passthrough' };
  snapshot = inspectRenderGraph(renderer);
  assert.equal(snapshot.vrs.enabled, true);
  assert.equal(snapshot.vrs.passScoped, false);
  assert.equal(snapshot.vrs.baseRate, '1x1');
  assert.equal(snapshot.vrs.combiner, 'passthrough');

  renderer._shadingRate = null;
  renderer.renderGraph.passes[0].enabled = false;
  assert.equal(inspectRenderGraph(renderer).vrs.enabled, false);
});
