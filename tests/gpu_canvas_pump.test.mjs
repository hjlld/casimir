import test from 'node:test';
import assert from 'node:assert/strict';
import { requestNativeDevice } from '@casimir-gpu/gpu';

function fakePresenter() {
  const calls = { adapter: [], configure: [], submit: [], unconfigure: 0 };
  const texture = { createView() { calls.view = true; return { label: 'view' }; } };
  const device = {
    lost: new Promise(() => {}),
    createCommandEncoder() {
      const pass = {
        ended: false,
        setViewport(...args) { calls.viewport = args; },
        setScissorRect(...args) { calls.scissor = args; },
        end() { this.ended = true; calls.end = (calls.end || 0) + 1; },
      };
      return {
        beginRenderPass(desc) { calls.pass = desc; assert.equal(pass.ended, false); return pass; },
        finish() { return { label: 'present-trigger' }; },
      };
    },
    queue: { submit(commands) { calls.submit.push(commands); } },
  };
  const adapter = { async requestDevice() { calls.deviceRequested = true; return device; } };
  const gpu = {
    async requestAdapter(options) { calls.adapter.push(options); return adapter; },
    getPreferredCanvasFormat() { return 'bgra8unorm'; },
  };
  const context = {
    configure(desc) { calls.configure.push(desc); calls.context = this; },
    unconfigure() { calls.unconfigure++; calls.unconfiguredContext = this; },
    getCurrentTexture() { calls.textureRequests = (calls.textureRequests || 0) + 1; return texture; },
  };
  return { calls, context, gpu };
}

test('WebGPU canvas binding, singleton device, present trigger and shader completion', async () => {
  const previousCasimir = globalThis.casimir;
  const previousDocument = globalThis.document;
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const targetSizes = [], submitted = [], textureFormats = [], descriptorCalls = [];
  const presenter = fakePresenter();
  let reflection = null;
  const raw = {
    CANVAS_COLOR: 1, CANVAS_DEPTH: 2,
    getLastShaderDiag() { return { seq: 1, shaderHandle: 5, ok: true, warningCount: 0, message: '' }; },
    getShaderReflection(handle) { return reflection?.(handle) ?? null; },
    setTargetCanvasSize(width, height) { targetSizes.push([width, height]); return true; },
    submitCommands(commands, active) { submitted.push(['commands', active]); return true; },
    submitBinaryCommands(bytes, active) { submitted.push(['binary', bytes.byteLength, active]); return true; },
    pumpFrame() { submitted.push(['pump']); return true; },
    getDescriptorIndex(handle, kind, mip) { descriptorCalls.push([handle, kind, mip]); return 77; },
    createTexture(desc) { textureFormats.push(desc.format); return textureFormats.length; },
  };
  globalThis.casimir = { gpu: raw };
  Object.defineProperty(globalThis, 'navigator', { value: { gpu: presenter.gpu }, configurable: true, writable: true });
  try {
    const contextIds = [];
    const canvas = { width: 640, height: 360, style: {}, getContext(id) {
      contextIds.push(id);
      return presenter.context;
    } };
    const device = requestNativeDevice({ canvas });
    assert.equal(device.isNative, true);
    assert.deepEqual(contextIds, ['webgpu']);
    assert.equal(contextIds.includes('webgl'), false);
    assert.equal(contextIds.includes('webgl2'), false);
    assert.equal(await device.whenCanvasReady(), true);
    assert.equal(presenter.calls.adapter.length, 1);
    assert.deepEqual(presenter.calls.adapter[0], { powerPreference: 'high-performance' });
    assert.equal(presenter.calls.configure[0].format, 'bgra8unorm');
    assert.equal(presenter.calls.configure[0].alphaMode, 'opaque');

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

    assert.equal(device.pumpFrame(), true);
    assert.equal(presenter.calls.submit.length, 1);
    assert.equal(presenter.calls.end, 1);
    assert.equal(presenter.calls.pass.colorAttachments[0].loadOp, 'clear');
    assert.deepEqual(presenter.calls.pass.colorAttachments[0].clearValue, { r: 0, g: 0, b: 0, a: 1 });
    assert.equal(presenter.calls.viewport, undefined);
    assert.equal(presenter.calls.scissor, undefined);
    assert.deepEqual(submitted, [['pump']]);
    const textureRequestsBeforeNativeQueuePump = presenter.calls.textureRequests;
    assert.equal(device.pumpNativeQueue(), true);
    assert.equal(presenter.calls.textureRequests, textureRequestsBeforeNativeQueuePump);
    assert.deepEqual(submitted, [['pump'], ['pump']]);
    assert.equal(device.createCommandEncoder().submit(false), true);
    assert.equal(device.createCommandEncoder().submit(false), true);
    assert.deepEqual(submitted, [['pump'], ['pump']]);
    assert.equal(device.createCommandEncoder().submit(true), true);
    assert.deepEqual(submitted, [['pump'], ['pump'], ['binary', 0, true], ['pump']]);
    assert.equal(presenter.calls.submit.length, 2);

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

    const auxiliaryPresenter = fakePresenter();
    let auxiliary = null, removed = false;
    globalThis.document = {
      body: { appendChild(element) { auxiliary = element; return element; } },
      createElement(tag) {
        assert.equal(tag, 'canvas');
        return { width: 0, height: 0, style: {}, getContext(id) {
          assert.equal(id, 'webgpu');
          return auxiliaryPresenter.context;
        }, remove() { removed = true; } };
      },
    };
    const headlessDevice = requestNativeDevice();
    assert.equal(await headlessDevice.whenCanvasReady(), true);
    assert.equal(auxiliary.width, 64);
    assert.equal(auxiliary.height, 64);
    assert.match(auxiliary.style.cssText, /opacity:0\.004/);
    assert.match(auxiliary.style.cssText, /pointer-events:none/);
    assert.deepEqual(targetSizes.at(-1), [64, 64]);
    assert.equal(presenter.calls.adapter.length, 1);
    const secondPresenter = fakePresenter();
    const secondCanvas = { width: 800, height: 600, style: {}, getContext() { return secondPresenter.context; } };
    assert.equal(headlessDevice.bindCanvas(secondCanvas), true);
    assert.equal(removed, true);
    assert.equal(auxiliary.width, 0);
    assert.equal(auxiliaryPresenter.calls.unconfigure, 1);
    assert.equal(await headlessDevice.whenCanvasReady(), true);
    assert.equal(secondPresenter.calls.configure.length, 1);
    assert.deepEqual(targetSizes.at(-1), [800, 600]);
    const sharedSubmissionsBefore = presenter.calls.submit.length;
    headlessDevice.pumpFrame();
    assert.equal(presenter.calls.submit.length, sharedSubmissionsBefore + 1);

    secondCanvas.width = 0;
    assert.equal(headlessDevice.pumpFrame(), true);
    assert.equal(secondPresenter.calls.textureRequests, 1);
    secondCanvas.width = 1024; secondCanvas.height = 768;
    headlessDevice.pumpFrame();
    assert.equal(secondPresenter.calls.configure.length, 2);
    assert.equal(secondPresenter.calls.textureRequests, 2);
    const alphaPresenter = fakePresenter();
    const alphaCanvas = { width: 320, height: 180, style: {}, getContext() { return alphaPresenter.context; } };
    assert.equal(headlessDevice.bindCanvas(alphaCanvas, { alpha: true }), true);
    assert.equal(await headlessDevice.whenCanvasReady(), true);
    assert.equal(alphaPresenter.calls.configure[0].alphaMode, 'premultiplied');
  } finally {
    globalThis.casimir = previousCasimir;
    globalThis.document = previousDocument;
    if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator);
    else delete globalThis.navigator;
  }
});
