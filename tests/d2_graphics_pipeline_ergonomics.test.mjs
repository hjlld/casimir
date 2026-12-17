import assert from 'node:assert/strict';
import test from 'node:test';
import { installDeviceBindings } from '../packages/gpu/src/device-bindings.mjs';
import {
  BlendMode, CullMode, DepthFunc, GpuTextureFormat,
} from '../packages/gpu/src/constants.mjs';

function createDevice() {
  const calls = [];
  const device = {};
  installDeviceBindings(device, {
    state: {},
    raw: {
      createGraphicsPipeline(descriptor) {
        calls.push(descriptor);
        return 91;
      },
    },
  });
  return { device, calls };
}

test('D2 graphics pipeline defaults remove native-format magic numbers', () => {
  const { device, calls } = createDevice();
  const pipeline = device.createGraphicsPipeline({
    vertexShader: { handle: 11 },
    pixelShader: { handle: 12 },
    inputStreams: [ { semanticName: 'POSITION', format: 1, stride: 8 } ],
  });
  assert.equal(pipeline.handle, 91);
  assert.deepEqual({
    vertexShader: calls[0].vertexShader,
    fragmentShader: calls[0].fragmentShader,
    colorFormat: calls[0].colorFormat,
    depthFormat: calls[0].depthFormat,
    cullMode: calls[0].cullMode,
    blendMode: calls[0].blendMode,
    depthFunc: calls[0].depthFunc,
    depthTest: calls[0].depthTest,
    depthWrite: calls[0].depthWrite,
    topology: calls[0].topology,
  }, {
    vertexShader: 11,
    fragmentShader: 12,
    colorFormat: GpuTextureFormat.RGBA8_UNORM,
    depthFormat: GpuTextureFormat.INVALID,
    cullMode: CullMode.NONE,
    blendMode: BlendMode.OPAQUE,
    depthFunc: DepthFunc.LESS,
    depthTest: false,
    depthWrite: false,
    topology: 0,
  });
});

test('D2 graphics pipeline names normalize for a depth-enabled pipeline', () => {
  const { device, calls } = createDevice();
  device.createGraphicsPipeline({
    vertexShader: { handle: 21 },
    fragmentShader: { handle: 22 },
    colorFormat: 'rgba16float',
    depthTest: true,
    depthWrite: true,
    depthCompare: 'less-equal',
    cullMode: 'back',
    blendMode: 'alpha',
    topology: 'triangle-strip',
  });
  assert.equal(calls[0].colorFormat, GpuTextureFormat.RGBA16_FLOAT);
  assert.equal(calls[0].depthFormat, GpuTextureFormat.D32_FLOAT);
  assert.equal(calls[0].depthFunc, DepthFunc.LESS_EQUAL);
  assert.equal(calls[0].cullMode, CullMode.BACK);
  assert.equal(calls[0].blendMode, BlendMode.ALPHA);
  assert.equal(calls[0].depthTest, true);
  assert.equal(calls[0].depthWrite, true);
  assert.equal(calls[0].topology, 1);
});
