import assert from 'node:assert/strict';
import test from 'node:test';

import { CasimirD3D12Renderer } from '../packages/three/casimir_d3d12_renderer.mjs';

function rendererView(overrides = {}) {
  return Object.assign(Object.create(CasimirD3D12Renderer.prototype), {
    _targetWidth: 640,
    _targetHeight: 480,
    _outputWidth: 640,
    _outputHeight: 480,
    _pixelRatio: 1,
    _viewport: [0, 0, 640, 480],
    _scissor: [0, 0, 640, 480],
    _scissorTest: false,
    ...overrides,
  });
}

test('viewport and scissor objects distinguish Vector4 from rectangle fields', () => {
  const renderer = rendererView();
  renderer.setViewport({ x: 4, y: 5, z: 320, w: 240 });
  assert.deepEqual(renderer._viewport, [4, 5, 320, 240]);
  renderer.setViewport({ x: 2, y: 3, width: 200, height: 100 });
  assert.deepEqual(renderer._viewport, [2, 3, 200, 100]);
  renderer.setScissor({ x: 7, y: 8, z: 160, w: 120 });
  assert.deepEqual(renderer._scissor, [7, 8, 160, 120]);
});

test('default framebuffer view uses physical output dimensions', () => {
  for (const pixelRatio of [1, 2]) {
    const outputWidth = 640 * pixelRatio;
    const outputHeight = 480 * pixelRatio;
    const renderer = rendererView({
      _outputWidth: outputWidth,
      _outputHeight: outputHeight,
      _pixelRatio: pixelRatio,
      _viewport: [0, 0, 640, 480],
    });
    const state = renderer._resolvePassViewState(
      null, outputWidth, outputHeight,
    );
    assert.deepEqual(state.viewport, {
      x: 0, y: 0, width: outputWidth, height: outputHeight,
    });
    assert.deepEqual(state.scissor, state.viewport);
    assert.equal(state.tileRect[2], outputWidth);
    assert.equal(state.tileRect[3], outputHeight);
  }
});

test('target and default scissor Vector4 values stay in pixel coordinates', () => {
  const renderer = rendererView({
    _outputWidth: 1280,
    _outputHeight: 960,
    _pixelRatio: 2,
    _viewport: [0, 0, 640, 480],
    _scissor: [320, 0, 320, 480],
    _scissorTest: true,
  });
  const split = renderer._resolvePassViewState(null, 1280, 960);
  assert.deepEqual(split.scissor, {
    x: 640, y: 0, width: 640, height: 960,
  });

  const target = {
    width: 384,
    height: 256,
    viewport: { x: 0, y: 0, z: 384, w: 256 },
  };
  const state = renderer._resolvePassViewState(target, 384, 256);
  assert.deepEqual(state.viewport, {
    x: 0, y: 0, width: 384, height: 256,
  });
});
