import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../packages/three',
);
const moduleUrl = (...segments) =>
  pathToFileURL(path.join(packageRoot, ...segments)).href;
const importModule = (...segments) => import(moduleUrl(...segments));

const {
  CasimirComputePass,
  CasimirStorageBuffer,
} = await importModule('compute/index.mjs');
const { CasimirVideoTexture } = await importModule('video/index.mjs');
const {
  StandardTextureUploadCache,
} = await importModule('texture_upload_cache.mjs');
const {
  CasimirD3D12Renderer,
} = await importModule('casimir_d3d12_renderer.mjs');
const { CASIMIR_GPU_USAGE } = await import(
  pathToFileURL(path.resolve(packageRoot, '../gpu/index.mjs')).href,
);

function createEncoder() {
  const operations = [];
  const encoder = {
    operations,
    dispatchCompute(descriptor) {
      operations.push({ op: 'dispatchCompute', descriptor });
      return encoder;
    },
    dispatchAsyncCompute(descriptor) {
      operations.push({ op: 'dispatchAsyncCompute', descriptor });
      return encoder;
    },
    executeIndirect(descriptor) {
      operations.push({ op: 'executeIndirect', descriptor });
      return encoder;
    },
    queueSignal(queue, fence, value) {
      operations.push({ op: 'queueSignal', queue, fence, value });
      return encoder;
    },
    queueWait(queue, fence, value) {
      operations.push({ op: 'queueWait', queue, fence, value });
      return encoder;
    },
    submit(active) {
      operations.push({ op: 'submit', active });
      return true;
    },
  };
  return encoder;
}

function createNativeGpu(overrides = {}) {
  let nextHandle = 1;
  const gpu = {
    isNative: true,
    createdBuffers: [],
    writes: [],
    descriptors: [],
    shaderDescriptors: [],
    pipelineDescriptors: [],
    encoders: [],
    destroyed: [],
    shaderDiagnostic: { ok: true, message: '' },
    createBuffer(descriptor) {
      const resource = { handle: nextHandle++, kind: 'buffer' };
      gpu.createdBuffers.push({ descriptor, resource });
      return resource;
    },
    writeBuffer(resource, offsetBytes, data) {
      gpu.writes.push({ resource, offsetBytes, data });
      return true;
    },
    getDescriptorIndex(resource, viewType) {
      gpu.descriptors.push({ resource, viewType });
      return Number(resource.handle) * 10 + (viewType === 'srv' ? 1 : 2);
    },
    getLastShaderDiag() {
      return gpu.shaderDiagnostic;
    },
    createShaderModule(descriptor) {
      gpu.shaderDescriptors.push(descriptor);
      return gpu.shaderDiagnostic?.ok === false
        ? { handle: 0, kind: 'shader' }
        : { handle: nextHandle++, kind: 'shader' };
    },
    createComputePipeline(descriptor) {
      const resource = { handle: nextHandle++, kind: 'pipeline' };
      gpu.pipelineDescriptors.push({ descriptor, resource });
      return resource;
    },
    createCommandEncoder() {
      const encoder = createEncoder();
      gpu.encoders.push(encoder);
      return encoder;
    },
    destroy(resource) {
      gpu.destroyed.push(resource);
      return true;
    },
    ...overrides,
  };
  return gpu;
}

test('CasimirStorageBuffer mirrors BufferAttribute state and native writes', () => {
  const gpu = createNativeGpu();
  const buffer = new CasimirStorageBuffer(new Float32Array([1, 2, 3, 4]), {
    gpu,
    itemSize: 2,
    indirect: true,
    vertex: true,
    copySrc: true,
    label: 'particles',
  });

  assert.equal(buffer.isBufferAttribute, true);
  assert.equal(buffer.isCasimirStorageBuffer, true);
  assert.equal(buffer.itemSize, 2);
  assert.equal(buffer.count, 2);
  assert.equal(buffer.byteLength, 16);
  assert.equal(buffer.label, 'particles');
  const resource = buffer.ensureGpu(gpu);
  assert.equal(resource, buffer.resource);
  assert.equal(gpu.createdBuffers.length, 1);
  const descriptor = gpu.createdBuffers[0].descriptor;
  assert.equal(descriptor.size, 16);
  assert.equal(descriptor.usage, CASIMIR_GPU_USAGE.STORAGE |
    CASIMIR_GPU_USAGE.COPY_DST |
    CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
    CASIMIR_GPU_USAGE.VERTEX |
    CASIMIR_GPU_USAGE.COPY_SRC);
  assert.equal(gpu.writes.length, 1);
  assert.equal(gpu.writes[0].data, buffer.array);

  const replacement = new Float32Array([8, 9]);
  assert.equal(buffer.write(replacement, 4), true);
  assert.deepEqual(Array.from(buffer.array), [1, 8, 9, 4]);
  assert.equal(buffer.needsUpdate, true);
  assert.equal(gpu.writes[1].offsetBytes, 4);
  assert.equal(gpu.writes[1].data, replacement);
  assert.equal(buffer.getDescriptorIndex('uav'), resource.handle * 10 + 2);
  assert.equal(buffer.getDescriptorIndex('srv'), resource.handle * 10 + 1);
  assert.deepEqual(gpu.descriptors.map((item) => item.viewType), ['uav', 'srv']);

  assert.equal(buffer.ensureGpu(gpu), resource);
  assert.equal(gpu.createdBuffers.length, 1);
  buffer.dispose();
  buffer.dispose();
  assert.equal(gpu.destroyed.length, 1);
  assert.equal(buffer.resource, null);
  assert.equal(buffer.write(replacement), false);
});

test('CasimirComputePass caches pipelines and records standard compute', () => {
  const gpu = createNativeGpu();
  const output = new CasimirStorageBuffer(new Float32Array(16), { gpu });
  const pass = new CasimirComputePass({
    hlsl: 'RWStructuredBuffer<float4> State : register(u0);',
    bindless: false,
    workgroups: [2, 3, 4],
    constants: new Uint32Array([7, 8]),
    uavs: [output],
    name: 'wave-step',
  });

  const first = pass.ensurePipeline(gpu);
  const second = pass.ensurePipeline(gpu);
  assert.equal(first, second);
  assert.equal(gpu.shaderDescriptors.length, 1);
  assert.equal(gpu.pipelineDescriptors.length, 1);
  assert.equal(gpu.shaderDescriptors[0].entryPoint, 'CSMain');
  assert.equal(gpu.shaderDescriptors[0].target, 'cs_6_6');
  assert.equal(gpu.pipelineDescriptors[0].descriptor.bindless, false);

  pass.setWorkgroups(9, 2, 1).setConstants([11, 12]);
  assert.equal(pass.dispatch(gpu), true);
  const encoder = gpu.encoders[0];
  assert.deepEqual(encoder.operations.map((operation) => operation.op), [
    'dispatchCompute',
    'submit',
  ]);
  const dispatch = encoder.operations[0].descriptor;
  assert.equal(dispatch.pipeline, first);
  assert.deepEqual(dispatch.workgroups, [9, 2, 1]);
  assert.deepEqual(dispatch.constants, [11, 12]);
  assert.equal(dispatch.uavs[0], output.resource);
  assert.equal(encoder.operations[1].active, true);

  pass.dispose();
  pass.dispose();
  assert.equal(gpu.destroyed.length, 2);
});

test('CasimirComputePass records async fences and indirect compute', () => {
  const gpu = createNativeGpu();
  const encoder = createEncoder();
  const pass = new CasimirComputePass({
    hlsl: 'void CSMain() {}',
    bindless: true,
    asyncQueue: true,
    constants: new Uint32Array([20, 21]),
  });
  assert.equal(pass.record(encoder, gpu, {
    queueSignal: { queue: 'async', fence: 71, value: 3 },
    queueWait: [{ queue: 'direct', fence: 71, value: 3 }],
  }), encoder);
  assert.deepEqual(encoder.operations.map((operation) => operation.op), [
    'dispatchAsyncCompute',
    'queueSignal',
    'queueWait',
  ]);
  assert.deepEqual(encoder.operations[1], {
    op: 'queueSignal',
    queue: 'async',
    fence: 71,
    value: 3,
  });
  assert.deepEqual(encoder.operations[2], {
    op: 'queueWait',
    queue: 'direct',
    fence: 71,
    value: 3,
  });

  const indirectEncoder = createEncoder();
  const indirectArgs = new CasimirStorageBuffer(12, {
    gpu,
    indirect: true,
    label: 'dispatch arguments',
  });
  pass.record(indirectEncoder, gpu, {
    asyncQueue: false,
    indirectArgs: { argsBuffer: indirectArgs, maxCommandCount: 4 },
  });
  const operation = indirectEncoder.operations[0];
  assert.equal(operation.op, 'executeIndirect');
  assert.equal(operation.descriptor.kind, 'compute');
  assert.equal(operation.descriptor.pipeline, pass.pipeline);
  assert.equal(operation.descriptor.argsBuffer, indirectArgs.resource);
  assert.equal(operation.descriptor.maxCommandCount, 4);
  pass.dispose();
});

test('CasimirComputePass surfaces shader diagnostics and releases owned resources', () => {
  const gpu = createNativeGpu();
  gpu.shaderDiagnostic = {
    ok: false,
    message: 'wave.hlsl(9,5): error X3000: syntax error',
  };
  const pass = new CasimirComputePass({
    hlsl: 'not valid HLSL',
    name: 'broken-wave',
  });
  assert.throws(
    () => pass.ensurePipeline(gpu),
    /wave\.hlsl\(9,5\): error X3000/,
  );
  assert.equal(gpu.pipelineDescriptors.length, 0);
  assert.equal(gpu.destroyed.length, 1);
  pass.dispose();
  pass.dispose();
  assert.equal(gpu.destroyed.length, 1);
});

test('renderer compute methods dispatch natively and fall back safely', () => {
  const gpu = createNativeGpu();
  const renderer = new CasimirD3D12Renderer();
  const calls = [];
  const pass = {
    ensurePipeline(device) {
      calls.push(['ensurePipeline', device]);
    },
    dispatch(device, overrides) {
      calls.push(['dispatch', device, overrides]);
      return true;
    },
  };
  renderer.isNative = true;
  renderer._gpu = gpu;
  assert.equal(renderer.compute(pass), true);
  assert.equal(renderer.computeAsync(pass, { workgroups: [5, 1, 1] }), true);
  assert.equal(calls[1][1], gpu);
  assert.deepEqual(calls[1][2], {});
  assert.deepEqual(calls[3][2], {
    workgroups: [5, 1, 1],
    asyncQueue: true,
  });
  assert.equal(renderer.compute(pass, { prepass: true }), true);
  assert.equal(renderer._pendingPrepassOps.length, 1);
  assert.equal(renderer._pendingPrepassOps[0].op, 'casimirComputePass');

  const fallback = new CasimirD3D12Renderer();
  if (fallback.isNative) fallback.isNative = false;
  assert.equal(fallback.compute(pass), false);
  assert.equal(fallback.computeAsync(pass), false);
});

test('CasimirVideoTexture owns a native NVDEC resource and descriptor', () => {
  let created = 0;
  const resource = { handle: 44, kind: 'texture', width: 1280, height: 720 };
  const gpu = createNativeGpu({
    createVideoTexture(uri, options) {
      created++;
      assert.equal(uri, 'casimir-asset://media/screen.mp4');
      assert.deepEqual(options, { loop: false, autoplay: true, muted: true });
      return resource;
    },
    getDescriptorIndex(target, viewType) {
      assert.equal(target, resource);
      assert.equal(viewType, 'srv');
      return 808;
    },
  });
  const texture = new CasimirVideoTexture(
    'casimir-asset://media/screen.mp4',
    { gpu, loop: false, autoplay: true, muted: true, name: 'screen' },
  );
  assert.equal(texture.isTexture, true);
  assert.equal(texture.isVideoTexture, true);
  assert.equal(texture.isCasimirVideoTexture, true);
  assert.equal(texture.type, 'CasimirVideoTexture');
  assert.equal(texture.flipY, false);
  assert.equal(texture.colorSpace, 'srgb');
  assert.equal(texture.ensureGpu(), resource);
  assert.equal(texture.ensureGpu(gpu), resource);
  assert.equal(created, 1);
  assert.equal(texture.width, 1280);
  assert.equal(texture.height, 720);
  assert.equal(texture.getDescriptorIndex(), 808);
  texture.dispose();
  texture.dispose();
  assert.deepEqual(gpu.destroyed, [resource]);
  assert.equal(texture.getDescriptorIndex(), 0);

  assert.throws(
    () => new CasimirVideoTexture('C:/captures/screen.mp4', { gpu }),
    /casimir-asset:\/\//,
  );
  const unbound = new CasimirVideoTexture('file:///screen.mp4');
  assert.throws(() => unbound.ensureGpu(gpu), /casimir-asset:\/\//);
});

test('texture upload cache resolves native video directly to its Bindless SRV', () => {
  const descriptorRequests = [];
  const gpu = createNativeGpu({
    createVideoTexture() {
      return { handle: 63, kind: 'texture', width: 640, height: 360 };
    },
    getDescriptorIndex(resource, viewType) {
      descriptorRequests.push({ resource, viewType });
      return 2048;
    },
  });
  const texture = new CasimirVideoTexture(
    'casimir-asset://media/screen.mp4',
    { gpu },
  );
  const cache = new StandardTextureUploadCache(gpu);
  const first = cache.resolveColorTexture(texture);
  const second = cache.resolveColorTexture(texture);
  assert.deepEqual(first, {
    srv: 2048,
    width: 640,
    height: 360,
    gpuTexture: texture.resource,
  });
  assert.equal(second.srv, 2048);
  assert.equal(descriptorRequests.length, 2);
  assert.equal(descriptorRequests[0].viewType, 'srv');
  assert.equal(gpu.createdBuffers.length, 0);
  assert.equal(gpu.writes.length, 0);
  assert.equal(typeof gpu.writeTexture, 'undefined');
  texture.dispose();
});

test('compute and video modules and package subpath exports load as clean ESM', async () => {
  const modules = await Promise.all([
    importModule('compute/storage_buffer.mjs'),
    importModule('compute/compute_pass.mjs'),
    importModule('compute/index.mjs'),
    importModule('video/video_texture.mjs'),
    importModule('video/index.mjs'),
    import('@casimir-gpu/three/compute'),
    import('@casimir-gpu/three/video'),
    import('@casimir-gpu/three'),
  ]);
  assert.equal(modules[2].CasimirStorageBuffer, modules[0].CasimirStorageBuffer);
  assert.equal(modules[2].CasimirComputePass, modules[1].CasimirComputePass);
  assert.equal(modules[4].CasimirVideoTexture, modules[3].CasimirVideoTexture);
  assert.equal(modules[5].CasimirStorageBuffer, modules[0].CasimirStorageBuffer);
  assert.equal(modules[6].CasimirVideoTexture, modules[3].CasimirVideoTexture);
  assert.equal(modules[7].CasimirComputePass, modules[1].CasimirComputePass);
});
