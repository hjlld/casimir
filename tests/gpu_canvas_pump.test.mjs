import test from 'node:test';
import assert from 'node:assert/strict';
import { requestNativeDevice } from '@casimir-gpu/gpu';

function fakeGl() {
  const calls = [];
  const gl = {
    SCISSOR_TEST: 100, COLOR_BUFFER_BIT: 200, calls,
    enable(value) { calls.push(['enable', value]); },
    disable(value) { calls.push(['disable', value]); },
    scissor(...values) { calls.push(['scissor', ...values]); },
    clearColor(...values) { calls.push(['clearColor', ...values]); },
    clear(mask) { calls.push(['clear', mask]); },
    getExtension() { return { loseContext() { calls.push(['loseContext']); } }; },
  };
  return gl;
}

test('canvas binding, lazy auxiliary surface, submission pumps and per-handle shader completion', async () => {
  const previousCasimir = globalThis.casimir;
  const previousDocument = globalThis.document;
  const targetSizes = [], submitted = [], textureFormats = [], descriptorCalls = [];
  let reflection = null;
  const raw = {
    CANVAS_COLOR: 1, CANVAS_DEPTH: 2,
    getLastShaderDiag() { return { seq: 1, shaderHandle: 5, ok: true, warningCount: 0, message: '' }; },
    getShaderReflection(handle) { return reflection?.(handle) ?? null; },
    setTargetCanvasSize(width, height) { targetSizes.push([width, height]); return true; },
    submitCommands(commands, active) { submitted.push(['commands', active]); return true; },
    submitBinaryCommands(bytes, active) { submitted.push(['binary', bytes.byteLength, active]); return true; },
    getDescriptorIndex(handle, kind, mip) { descriptorCalls.push([handle, kind, mip]); return 77; },
    createTexture(desc) { textureFormats.push(desc.format); return textureFormats.length; },
  };
  globalThis.casimir = { gpu: raw };
  try {
    const gl = fakeGl();
    const canvas = { width: 640, height: 360, style: {}, getContext(id, options) {
      assert.equal(id, 'webgl2'); assert.equal(options.depth, false); assert.equal(options.stencil, false);
      return gl;
    } };
    const device = requestNativeDevice({ canvas });
    assert.equal(device.isNative, true);
    assert.equal(device.getDescriptorIndex(12, 'uav', 2), 77);
    assert.equal(device.getDescriptorIndex(12, 'srv'), 77);
    assert.deepEqual(descriptorCalls, [[12, 'uav', 2], [12, 'srv', undefined]]);
    const resource = { handle: 99, kind: 'texture' };
    assert.equal(device.getDescriptorIndex(resource, 'srv'), 77);
    assert.equal(device.getDescriptorIndex(resource, 'srv'), 77);
    assert.equal(resource._casimirSrvIndex, 77);
    assert.equal(descriptorCalls.filter((entry) => entry[0] === 99).length, 1);
    const frozen = Object.freeze({ handle: 100, kind: 'texture' });
    assert.equal(device.getDescriptorIndex(frozen, 'uav'), 77);
    assert.equal(device.getDescriptorIndex(frozen, 'uav'), 77);
    assert.equal(descriptorCalls.filter((entry) => entry[0] === 100).length, 1);
    assert.throws(() => device.getDescriptorIndex(12, 'srv', -1), RangeError);
    assert.deepEqual(targetSizes, [[640, 360]]);
    device.createTexture({ width: 16, height: 16, format: 'd32float' });
    assert.deepEqual(textureFormats, ['depth32float']);
    assert.equal(device.submitCommands([], true), true);
    assert.equal(device.createCommandEncoder().submit(false), true);
    assert.equal(device.createCommandEncoder().submit(false), true);
    assert.deepEqual(submitted, [['commands', true]]);
    assert.equal(device.createCommandEncoder().submit(true), true);
    assert.deepEqual(submitted, [['commands', true], ['binary', 0, true]]);
    assert.equal(gl.calls.filter((call) => call[0] === 'clear').length, 2);
    for (const call of gl.calls.filter((entry) => entry[0] === 'clear')) {
      assert.equal(call[1], gl.COLOR_BUFFER_BIT);
    }
    assert.deepEqual(gl.calls.slice(0, 5), [
      ['enable', gl.SCISSOR_TEST], ['scissor', 0, 0, 1, 1],
      ['clearColor', 0, 0, 0, 0], ['clear', gl.COLOR_BUFFER_BIT], ['disable', gl.SCISSOR_TEST],
    ]);

    reflection = (handle) => handle === 6 ? { ok: true, shaderHandle: 6, cbuffers: [], resources: [] } : null;
    const shader6 = { handle: 6 };
    assert.equal(device.getLastShaderDiag(shader6).ok, true);
    const completed = await device.waitForShader(shader6, { maxFrames: 1, label: 'Shader 6' });
    assert.equal(completed.diagnostic.shaderHandle, 6);
    assert.equal(completed.reflection.ok, true);

    reflection = () => ({ ok: false, failed: true, shaderHandle: 7, error: 'invalid input' });
    await assert.rejects(device.waitForShader({ handle: 7 }, { maxFrames: 1, label: 'Shader 7' }), (error) => {
      assert.equal(error.name, 'ShaderCompilationError');
      assert.equal(error.diagnostic.shaderHandle, 7);
      assert.equal(error.diagnostic.message, 'invalid input');
      return true;
    });

    const auxiliaryGl = fakeGl();
    let auxiliary = null, removed = false;
    globalThis.document = {
      body: { appendChild(element) { auxiliary = element; return element; } },
      createElement(tag) {
        assert.equal(tag, 'canvas');
        return { width: 0, height: 0, style: {}, getContext() { return auxiliaryGl; },
          remove() { removed = true; } };
      },
    };
    const headlessDevice = requestNativeDevice();
    assert.equal(headlessDevice.pumpFrame(), true);
    assert.equal(auxiliary.width, 64);
    assert.match(auxiliary.style.cssText, /opacity:0\.004/);
    assert.match(auxiliary.style.cssText, /pointer-events:none/);
    assert.deepEqual(targetSizes.at(-1), [64, 64]);
    const secondGl = fakeGl();
    const secondCanvas = { width: 800, height: 600, style: {}, getContext() { return secondGl; } };
    assert.equal(headlessDevice.bindCanvas(secondCanvas), true);
    assert.equal(removed, true);
    assert.equal(auxiliary.width, 0);
    assert.deepEqual(targetSizes.at(-1), [800, 600]);
    headlessDevice.pumpFrame();
    assert.equal(secondGl.calls.filter((call) => call[0] === 'clear').length, 1);
  } finally {
    globalThis.casimir = previousCasimir;
    globalThis.document = previousDocument;
  }
});
