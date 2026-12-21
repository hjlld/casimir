import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isVendoredThreeFile } from './lib/vendor_paths.mjs';
import {
  BinaryCommandEncoder, CullMode, DepthFunc, GpuTextureFormat, VertexFormat,
} from '@casimir-gpu/gpu';
import { BuiltinPipelines, builtinVariant } from '../packages/three/src/renderer/BuiltinPipelines.mjs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { primitiveViewProjection } from '../packages/three/src/renderer/PrimitivePipelines.mjs';
import {
  BufferGeometry, ComputePass, DataTexture, Euler, Group, HLSLMaterial, InstancedMesh, Layers, Matrix4,
  Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, RenderGraph,
  Scene, StorageBuffer, Texture, Vector3, Float32BufferAttribute,
} from '@casimir-gpu/three';

const close = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) <= epsilon, `${a} != ${b}`);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_ROOT = path.join(ROOT, 'packages/three');

test('CPU math, hierarchy, camera projection and duck flags', () => {
  const half = Math.PI / 2;
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), half);
  const matrix = new Matrix4().compose(new Vector3(1, 2, 3), rotation, new Vector3(2, 1, 1));
  close(matrix.determinant(), 2);
  const moved = new Vector3(1, 0, 0).applyMatrix4(matrix);
  close(moved.x, 1); close(moved.y, 2); close(moved.z, 1);
  const restored = moved.applyMatrix4(matrix.clone().invert());
  close(restored.x, 1); close(restored.y, 0); close(restored.z, 0);
  const decom = { position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3() };
  matrix.decompose(decom.position, decom.quaternion, decom.scale);
  close(decom.position.x, 1); close(decom.scale.x, 2);
  const packedMatrix = new Float32Array(16);
  assert.equal(matrix.toArray(packedMatrix), packedMatrix);
  close(packedMatrix[12], 1); close(packedMatrix[13], 2); close(packedMatrix[14], 3);
  const near = 0.1, far = 10, top = Math.tan(Math.PI / 4) * near;
  const perspective = new Matrix4().makePerspective(-top, top, top, -top, near, far);
  close(perspective.elements[10], (10 + 0.1) / (0.1 - 10));
  close(perspective.elements[11], -1);
  close(perspective.elements[14], (2 * 10 * 0.1) / (0.1 - 10));
  close(perspective.elements[15], 0);
  assert.ok(decom.quaternion.angleTo(rotation) < 1e-6);
  const euler = new Euler().setFromQuaternion(rotation);
  close(euler.x, 0); close(euler.y, half); close(euler.z, 0); assert.equal(euler.order, 'XYZ');

  const scene = new Scene(); const group = new Group(); const mesh = new Mesh();
  const material = new MeshStandardMaterial({ color: 0xff0000 });
  close(material.color.r, 1); close(material.color.g, 0); close(material.color.b, 0);
  mesh.material = material; mesh.position.set(2, 0, 0); group.add(mesh); scene.add(group);
  scene.rotation.set(0, half, 0); scene.updateMatrixWorld();
  const world = mesh.getWorldPosition(new Vector3());
  close(world.x, 0); close(world.z, -2);
  assert.equal(scene.isScene, true); assert.equal(mesh.isMesh, true); assert.equal(material.isMaterial, true);
  mesh.layers.set(3); group.layers.set(3); assert.equal(group.layers.test(mesh.layers), true);
  group.layers.set(2); assert.equal(group.layers.test(mesh.layers), false);
  const camera = new PerspectiveCamera(60, 1.5, 0.1, 100);
  assert.ok(Number.isFinite(camera.projectionMatrixInverse.elements[15]));
  close(camera.projectionMatrix.elements[5], 1 / Math.tan(Math.PI / 6));
  const layers = new Layers(); layers.set(4); assert.equal(layers.mask, 1 << 4);
});

test('raster clipping stays top-down and preserves CCW front faces for WebGL presentation flip', () => {
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const viewProjection = new Matrix4().fromArray(primitiveViewProjection(camera));
  const top = new Vector3(0, 1, 0).applyMatrix4(viewProjection);
  const bottom = new Vector3(0, -1, 0).applyMatrix4(viewProjection);
  assert.equal(top.y > 0, true, 'world +Y must remain D3D12 top row');
  assert.equal(bottom.y < 0, true, 'world -Y must remain D3D12 bottom row');
  const a = new Vector3(-1, -1, 0).applyMatrix4(viewProjection);
  const b = new Vector3(1, -1, 0).applyMatrix4(viewProjection);
  const c = new Vector3(0, 1, 0).applyMatrix4(viewProjection);
  const signedArea = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  assert.equal(signedArea > 0, true, 'Three.js CCW front face must remain CCW in D3D12 top-down clip space');
});

test('resource cache pads sub-dword index uploads to D3D12 copy alignment', () => {
  const creates = [], writes = [];
  let handle = 0;
  const device = {
    createBuffer(desc) { creates.push(desc); return { handle: ++handle }; },
    writeBuffer(buffer, offset, data) { writes.push({ buffer, offset, data: data.slice() }); return true; },
    destroy() { return true; },
  };
  const cache = new GpuResourceCache(device);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 0, 1, 0], 3));
  geometry.setIndex([0, 1, 2]);
  cache.getGeometry(geometry);
  const indexCreate = creates.find((desc) => desc.label === 'indices');
  const indexWrite = writes.find((entry) => entry.data.byteLength === 8);
  assert.equal(indexCreate.sizeBytes, 8);
  assert.ok(indexWrite);
  assert.deepEqual(Array.from(indexWrite.data), [0, 0, 1, 0, 2, 0, 0, 0]);
  cache.dispose();
});

test('RenderGraph topo ordering, transient lifetime and async queue timeline', () => {
  let submitBytes = null;
  const encoder = new BinaryCommandEncoder((bytes) => { submitBytes = bytes; return true; });
  let transientCreates = 0, transientDestroys = 0;
  const device = {
    createTransientTexture() { transientCreates++; return { handle: 90 + transientCreates, destroy() { transientDestroys++; } }; },
    createFence() { return { handle: 7 }; },
    destroy() { transientDestroys++; return true; },
    getPassTimings() { return { passes: [{ name: 'AsyncUpdate', gpuMs: 0.25 }, { name: 'Lighting', gpuMs: 0.5 }] }; },
  };
  const graph = new RenderGraph(device, { name: 'UnitGraph' });
  graph.addPass({ id: 'Lighting', callbacks: 0, callback: (e) => e.dispatchCompute({ pipeline: { handle: 20 }, workgroups: [2, 1, 1] }) });
  graph.addPass({ id: 'AsyncUpdate', kind: 'Compute', pass: { isComputePass: true, asyncCompute: true, record: (e) => e.dispatchAsyncCompute({ pipeline: { handle: 10 }, workgroups: [1, 1, 1] }) },
    outputs: [{ name: 'updated', transient: true, width: 8, height: 8, format: 0, usage: 3 }] });
  graph.setPassDependencies('Lighting', ['AsyncUpdate']);
  graph.insertPassBefore('Lighting', { id: 'Noop', callback() {} }); graph.setPassEnabled('Noop', false);
  assert.deepEqual(graph.inspect().passes.filter((p) => p.enabled).map((p) => p.id), ['Lighting', 'AsyncUpdate']);
  graph.record(encoder, {}); assert.equal(submitBytes, null); encoder.submit(false);
  const bytesView = new DataView(submitBytes.buffer, submitBytes.byteOffset, submitBytes.byteLength);
  const codes = []; for (let p = 0; p < submitBytes.length;) { codes.push(bytesView.getUint32(p, true)); p += bytesView.getUint32(p + 4, true); }
  assert.ok(codes.indexOf(27) < codes.indexOf(25));
  assert.ok(codes.indexOf(25) < codes.indexOf(26));
  assert.ok(codes.indexOf(26) < codes.indexOf(11));
  assert.ok(codes.indexOf(37) < codes.indexOf(27));
  assert.ok(codes.indexOf(38) > codes.indexOf(11));
  assert.equal(codes.filter((v) => v === 39).length, 4);
  const inspected = graph.inspect();
  assert.deepEqual(inspected.passes.find((p) => p.id === 'AsyncUpdate').timing.name, 'AsyncUpdate');
  assert.equal(inspected.lastRecorded.find((p) => p.id === 'AsyncUpdate').asyncCompute, true);
  graph.record(new BinaryCommandEncoder(() => true), {});
  graph.record(new BinaryCommandEncoder(() => true), {});
  assert.equal(transientCreates, 1);
  assert.equal(transientDestroys, 0);
  assert.throws(() => { graph.setPassDependencies('AsyncUpdate', ['Lighting']); graph.record(new BinaryCommandEncoder(() => true)); }, /cycle/);
  graph.dispose();
  assert.ok(transientDestroys >= 1);
});

test('RenderGraph async timeline fences increase monotonically across frames', () => {
  const encoder = {
    queueSignal(queue, fence, value) { this.signals.push({ queue, fence, value }); },
    queueWait() {}, timestampMarker() {}, acquireTransientTexture() {}, releaseTransientTexture() {},
    signals: [],
  };
  let fences = 0;
  const graph = new RenderGraph({ createFence() { return { handle: ++fences }; }, getPassTimings() { return null; } });
  const pass = { name: 'AsyncUpdate', asyncCompute: true, record() {} };
  graph.addPass({ id: 'AsyncUpdate', pass });
  for (const expected of [1, 2, 3]) {
    graph.record(encoder);
    assert.equal(pass.fenceValue, expected);
    assert.equal(graph.inspect().lastRecorded[0].fenceValue, expected);
    assert.equal(encoder.signals.at(-1).value, expected);
  }
  assert.equal(fences, 1);
  graph.dispose();
});

test('builtin PSO variants use dense matching streams and optional-attribute flags', async () => {
  const shaderSources = [], pipelineDescriptions = [];
  let nextShader = 0, nextPipeline = 0;
  const device = {
    isNative: true,
    createShaderModule({ source }) {
      const handle = ++nextShader; shaderSources.push(source); return { handle };
    },
    getLastShaderDiag(shader) { return { ok: true, shaderHandle: shader.handle, message: '' }; },
    getShaderReflection() { return { cbuffers: [], resources: [] }; },
    createGraphicsPipeline(description) { pipelineDescriptions.push(description); return { handle: ++nextPipeline }; },
    destroy() { return true; },
  };
  const view = (name, itemSize, stride, array) => ({ name, itemSize, stride, attribute: { array, isInstancedBufferAttribute: false } });
  const float4Physical = builtinVariant({ attributes: new Map([
    ['position', view('position', 4, 16, new Float32Array())],
    ['normal', view('normal', 3, 12, new Float32Array())],
  ]) });
  const float3PositionOnly = builtinVariant({ attributes: new Map([
    ['position', view('position', 3, 12, new Float32Array())],
  ]) });
  const pipelines = new BuiltinPipelines(device);
  await pipelines.prepare([float4Physical, float3PositionOnly]);

  const physicalDescriptions = pipelineDescriptions.slice(0, 24);
  for (const description of physicalDescriptions) {
    assert.deepEqual(description.inputStreams.map((stream) => stream.semanticName), ['POSITION', 'NORMAL']);
    assert.deepEqual(description.inputStreams.map((stream) => stream.inputSlot), [0, 1]);
    assert.deepEqual(description.inputStreams.map((stream) => stream.format), [VertexFormat.FLOAT4, VertexFormat.FLOAT3]);
    assert.equal(description.inputStreams[0].stride, 16);
    assert.equal(description.colorFormat, GpuTextureFormat.RGBA16_FLOAT);
    assert.equal(description.depthFormat, GpuTextureFormat.D32_FLOAT);
    assert.equal(description.depthFunc, DepthFunc.LESS_EQUAL);
    assert.equal([ CullMode.BACK, CullMode.FRONT, CullMode.NONE ].includes(description.cullMode), true);
  }
  assert.deepEqual(new Set(physicalDescriptions.map((description) => description.cullMode)),
    new Set([ CullMode.BACK, CullMode.FRONT, CullMode.NONE ]));
  assert.equal(float4Physical.flags & 1, 0, 'missing vertex color must be explicit');
  assert.equal(float4Physical.flags & 2, 2);
  const physicalVs = shaderSources.find((source) => source.includes('#define BUILTIN_HAS_NORMAL 1'));
  assert.ok(physicalVs?.includes('#define BUILTIN_POSITION_FLOAT4 1'));
  assert.ok(physicalVs.includes('#if defined(BUILTIN_HAS_COLOR)') && physicalVs.includes('float4 inputColor = float4(1.0f'));
  assert.doesNotMatch(physicalVs, /#define BUILTIN_HAS_(UV|COLOR|SKIN) 1/);
  const positionOnlyVs = shaderSources.filter((source) => source.includes('VertexOutput VSMain'))
    .find((source) => !source.includes('#define BUILTIN_HAS_NORMAL 1'));
  assert.ok(positionOnlyVs && !/#define BUILTIN_HAS_(NORMAL|UV|COLOR|SKIN) 1/.test(positionOnlyVs));
  assert.ok(positionOnlyVs.includes('float3 localNormal = float3(0.0f, 0.0f, 1.0f)'));
  assert.notEqual(pipelines.pipeline(float4Physical, 'standard'), pipelines.pipeline(float3PositionOnly, 'standard'));
  const positionOnly = pipelineDescriptions.slice(24);
  assert.equal(positionOnly.length, 24);
  for (const description of positionOnly) {
    assert.equal(description.inputStreams.length, 1);
    assert.equal(description.inputStreams[0].format, VertexFormat.FLOAT3);
  }
  pipelines.dispose();
});

test('HLSL material packs reflected mixed types and bindless resource indices', async () => {
  let nextShader = 0, uniformWrite = null, pipelineDescription = null;
  const shaderDiagnostics = new Map();
  const reflections = new Map();
  const vars = [
    { name: 'color', startOffset: 0, sizeBytes: 16, varType: 'float', rows: 1, columns: 4, elements: 1 },
    { name: 'enabled', startOffset: 16, sizeBytes: 4, varType: 'bool', rows: 1, columns: 1, elements: 1 },
    { name: 'signedValue', startOffset: 20, sizeBytes: 4, varType: 'int', rows: 1, columns: 1, elements: 1 },
    { name: 'textureIndex', startOffset: 24, sizeBytes: 4, varType: 'uint', rows: 1, columns: 1, elements: 1 },
    { name: 'storageIndex', startOffset: 28, sizeBytes: 4, varType: 'uint', rows: 1, columns: 1, elements: 1 },
    { name: 'model', startOffset: 32, sizeBytes: 64, varType: 'float', rows: 4, columns: 4, elements: 1 },
  ];
  const device = {
    isNative: true, getLastError: () => ({ message: '' }),
    createShaderModule({ source, target }) {
      const handle = ++nextShader; shaderDiagnostics.set(handle, { ok: true, shaderHandle: handle, message: '' });
      reflections.set(handle, { ok: true, inputs: target.startsWith('vs_')
        ? [{ semanticName: 'POSITION', semanticIndex: 0 }] : [],
      cbuffers: target.startsWith('ps_') ? [] : [{ name: 'Params', bindPoint: 0, sizeBytes: 112, vars }], resources: [] });
      this.lastSource = source; return { handle };
    },
    getLastShaderDiag(shader) { return shaderDiagnostics.get(shader.handle); },
    getShaderReflection(shader) { return reflections.get(shader.handle); },
    createBuffer() { return { handle: 50, destroy: () => true }; },
    writeBuffer(_buffer, _offset, bytes) { uniformWrite = bytes.slice(); return true; },
    createGraphicsPipeline(description) { pipelineDescription = description; return { handle: 60 }; }, destroy() { return true; },
    getDescriptorIndex(resource, view) { return resource.handle === 90 ? 901 : view === 'uav' ? 702 : 701; },
  };
  const texture = new Texture(); texture.gpuResource = { handle: 90 };
  const storage = new StorageBuffer(64, { device });
  const material = new HLSLMaterial({
    vertexSource: 'float4 VSMain(float3 position : POSITION) : SV_POSITION { return float4(position, 1); }',
    fragmentSource: 'float4 PSMain() : SV_TARGET { return 1; }', defines: { FEATURE_LEVEL: 2 },
    uniforms: { color: [0.25, 0.5, 0.75, 1], enabled: true, signedValue: -7, textureIndex: texture, storageIndex: storage, model: new Matrix4() },
  });
  const compiled = await material.compile(device);
  assert.match(device.lastSource, /#define FEATURE_LEVEL 2/);
  assert.match(device.lastSource, /#define FEATURE_LEVEL 2/);
  const view = new DataView(uniformWrite.buffer, uniformWrite.byteOffset, uniformWrite.byteLength);
  close(view.getFloat32(0, true), 0.25); close(view.getFloat32(12, true), 1);
  assert.equal(view.getUint32(16, true), 1); assert.equal(view.getInt32(20, true), -7);
  assert.equal(view.getUint32(24, true), 901); assert.equal(view.getUint32(28, true), 702);
  close(view.getFloat32(32, true), 1); close(view.getFloat32(92, true), 1);
  assert.deepEqual(compiled.inputStreams.map((stream) => stream.format), [VertexFormat.FLOAT3]);
  assert.equal(pipelineDescription.colorFormat, GpuTextureFormat.RGBA16_FLOAT);
  assert.equal(pipelineDescription.depthFunc, DepthFunc.LESS_EQUAL);
  assert.equal(compiled.pipeline.handle, 60); material.dispose(); storage.dispose();
});

test('HLSL material syncs live uniforms without recreating shaders or its pipeline', async () => {
  let shaderCreates = 0, pipelineCreates = 0, nextShader = 0;
  const writes = [], diagnostics = new Map(), reflections = new Map();
  const vars = [
    { name: 'time', startOffset: 0, sizeBytes: 4, varType: 'float', rows: 1, columns: 1, elements: 1 },
    { name: 'tint', startOffset: 16, sizeBytes: 16, varType: 'float', rows: 1, columns: 4, elements: 1 },
  ];
  const device = {
    isNative: true, getLastError: () => ({ seq: 0, message: '' }),
    createShaderModule() {
      const handle = ++nextShader; shaderCreates++;
      diagnostics.set(handle, { ok: true, shaderHandle: handle, message: '' });
      reflections.set(handle, { ok: true, inputs: [], cbuffers: handle === 1
        ? [{ name: 'Params', bindPoint: 0, sizeBytes: 32, vars }] : [], resources: [] });
      return { handle };
    },
    getLastShaderDiag(shader) { return diagnostics.get(shader.handle); },
    getShaderReflection(shader) { return reflections.get(shader.handle); },
    createBuffer() { return { handle: 80 }; },
    writeBuffer(_buffer, _offset, bytes) { writes.push(bytes.slice()); return true; },
    createGraphicsPipeline() { pipelineCreates++; return { handle: 90 }; },
    destroy() { return true; },
  };
  const material = new HLSLMaterial({
    vertexSource: 'float4 VSMain() : SV_POSITION { return 0; }',
    fragmentSource: 'float4 PSMain() : SV_TARGET { return 1; }',
    uniforms: { time: 0, tint: [1, 1, 1, 1] },
  });
  await material.compile(device);
  const shaderCreationsBefore = shaderCreates;
  material.setUniform('time', 1.25).setUniform('tint', [0.25, 0.5, 0.75, 1]);
  assert.equal(material._compiledVersion, material.version);
  assert.equal(material._uniformsDirty, true);
  assert.equal(material.syncUniforms(device), true);
  assert.equal(material._uniformsDirty, false);
  const updated = new DataView(writes.at(-1).buffer, writes.at(-1).byteOffset, writes.at(-1).byteLength);
  close(updated.getFloat32(0, true), 1.25);
  close(updated.getFloat32(28, true), 1);
  await material.compile(device);
  assert.equal(shaderCreates, shaderCreationsBefore);
  assert.equal(pipelineCreates, 1);
  material.dispose();
});

test('HLSL material selects the richer shared cbuffer reflection from both stages', async () => {
  let shader = 0, uniformWrite = null, uniformSize = 0;
  const diagnostics = new Map(), reflections = new Map();
  const device = {
    isNative: true, getLastError: () => ({ seq: 0, message: '' }),
    createShaderModule({ target }) {
      const handle = ++shader, fragment = target === 'ps_6_6';
      diagnostics.set(handle, { ok: true, shaderHandle: handle, message: '' });
      reflections.set(handle, { ok: true, inputs: [], resources: [],
        cbuffers: [{ name: 'Frame', bindPoint: 0, sizeBytes: fragment ? 96 : 16, vars: fragment ? [
          { name: 'time', startOffset: 0, sizeBytes: 4, varType: 'float', rows: 1, columns: 1, elements: 1 },
          { name: 'mvp', startOffset: 16, sizeBytes: 64, varType: 'float', rows: 4, columns: 4, elements: 1 },
          { name: 'patternIndex', startOffset: 80, sizeBytes: 4, varType: 'uint', rows: 1, columns: 1, elements: 1 },
        ] : [
          { name: 'time', startOffset: 0, sizeBytes: 4, varType: 'float', rows: 1, columns: 1, elements: 1 },
        ] }] });
      return { handle };
    },
    getLastShaderDiag(item) { return diagnostics.get(item.handle); },
    getShaderReflection(item) { return reflections.get(item.handle); },
    createBuffer(description) { uniformSize = description.sizeBytes; return { handle: 70 }; },
    writeBuffer(_buffer, _offset, bytes) { uniformWrite = bytes.slice(); return true; },
    createGraphicsPipeline() { return { handle: 71 }; }, destroy() { return true; },
    getDescriptorIndex() { return 811; },
  };
  const pattern = new Texture(); pattern.gpuResource = { handle: 90 };
  const material = new HLSLMaterial({
    vertexSource: 'float4 VSMain() : SV_POSITION { return 0; }',
    fragmentSource: 'float4 PSMain() : SV_TARGET { return 1; }',
    uniforms: { time: 2, mvp: new Matrix4(), patternIndex: pattern },
  });
  await material.compile(device);
  assert.equal(uniformSize, 256);
  assert.equal(new DataView(uniformWrite.buffer).getUint32(80, true), 811);
  assert.deepEqual(material._compiled.reflection.cbuffers[0].vars.map((entry) => entry.name),
    ['time', 'mvp', 'patternIndex']);
  assert.equal(material._compiled.reflection.cbuffers[0].sizeBytes, 96);
  assert.equal(material._compiledVersion, material.version);
  material.dispose();
});

test('ComputePass packs live uniforms and object overrides into root constant words', async () => {
  const dispatches = [];
  const vars = [
    { name: 'time', startOffset: 0, sizeBytes: 4, varType: 'float', rows: 1, columns: 1, elements: 1 },
    { name: 'gain', startOffset: 16, sizeBytes: 4, varType: 'float', rows: 1, columns: 1, elements: 1 },
  ];
  const device = {
    isNative: true, createShaderModule() { return { handle: 1 }; },
    getLastShaderDiag() { return { ok: true, shaderHandle: 1, message: '' }; },
    getShaderReflection() { return { ok: true, cbuffers: [{ name: 'Params', sizeBytes: 32, vars }] }; },
    createComputePipeline() { return { handle: 2 }; }, destroy() { return true; },
  };
  const pass = new ComputePass({
    hlslSource: '[numthreads(1,1,1)] void CSMain() {}',
    uniforms: { time: 0, gain: 1 },
  });
  await pass.compile(device);
  pass.setUniform('time', 2.5);
  pass.record({ dispatchCompute(descriptor) { dispatches.push(descriptor); } }, { constants: { gain: 3.5 } });
  const words = dispatches[0].constants;
  assert.ok(words instanceof Uint32Array);
  assert.equal(words.byteLength % 4, 0);
  assert.ok(Object.is(new DataView(words.buffer).getFloat32(0, true), 2.5));
  assert.ok(Object.is(new DataView(words.buffer).getFloat32(16, true), 3.5));
  pass.record({ dispatchCompute(descriptor) { dispatches.push(descriptor); } }, { constants: [9, 10] });
  assert.deepEqual(dispatches[1].constants, [9, 10]);
  pass.dispose();
});

test('ComputePass records cs_6_6 async and direct dispatches', async () => {
  const calls = [];
  const device = {
    isNative: true, createShaderModule() { return { handle: 1 }; },
    getLastShaderDiag() { return { ok: true, shaderHandle: 1, message: '' }; },
    getShaderReflection() { return { ok: true, cbuffers: [] }; }, createComputePipeline() { return { handle: 2 }; }, destroy() { return true; },
  };
  const pass = new ComputePass({ hlslSource: '[numthreads(8,1,1)] void CSMain() {}', asyncCompute: true, pushConstants: [4, 5] });
  await pass.compile(device);
  const encoder = { dispatchAsyncCompute(d) { calls.push(['async', d]); }, dispatchCompute(d) { calls.push(['direct', d]); } };
  pass.record(encoder); pass.record(encoder, { asyncCompute: false, workgroups: 2 });
  assert.deepEqual(calls.map((c) => c[0]), ['async', 'direct']); assert.deepEqual(calls[0][1].constants, [4, 5]);
  assert.equal(calls[1][1].workgroups[0], 2); pass.dispose();
});

test('packages/three stays native-only, self-contained and modular', () => {
  const files = []; const walk = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name); if (entry.isDirectory()) walk(full); else if (/\.(mjs|js)$/.test(entry.name)) files.push(full);
  } }; walk(THREE_ROOT);
  const effectiveLines = (text) => {
    let inBlock = false;
    return text.split(/\r?\n/).filter((line) => {
      let code = line.trim();
      if (inBlock) {
        const end = code.indexOf('*/');
        if (end < 0) return false;
        inBlock = false;
        code = code.slice(end + 2).trim();
      }
      while (code.startsWith('/*')) {
        const end = code.indexOf('*/', 2);
        if (end < 0) { inBlock = true; return false; }
        code = code.slice(end + 2).trim();
      }
      return code.length > 0 && !code.startsWith('//');
    }).length;
  };
  let rendererLines = 0;
  for (const file of files) {
    if (isVendoredThreeFile(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const logical = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '')
      .split(/\r?\n/).filter((line) => {
        const value = line.trim();
        return value.endsWith(';') || value.startsWith('return ') ||
          /^(?:if|for|while|switch|catch)\s*\(/.test(value) ||
          /^(?:export )?(?:class|function|const|let)\b.*\{$/.test(value);
      }).length;
    const lines = Math.min(effectiveLines(text), logical);
    assert.ok(lines < 500, `${file} has ${lines} effective code lines`);
    assert.doesNotMatch(text, /window\.casimir\b/);
    assert.doesNotMatch(text, /WebGLRenderer|WebGPURenderer/);
    assert.doesNotMatch(text, /(?:class|export\s+(?:class|const|function))\s+(?:Casimir|D3D12|DXR)[A-Z]/);
    if (file.includes(`${path.sep}src${path.sep}renderer${path.sep}`)) rendererLines += lines;
  }
  assert.ok(rendererLines < 2500, `renderer has ${rendererLines} lines`);
  assert.equal(fs.existsSync(path.join(THREE_ROOT, 'LICENSE.THREE.md')), true);
});
