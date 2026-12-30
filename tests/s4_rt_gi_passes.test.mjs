import test from 'node:test';
import assert from 'node:assert/strict';
import { AccelerationStructureManager } from '../packages/three/src/raytracing/AccelerationStructureManager.mjs';
import {
  BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, Scene, RenderGraph,
} from '../packages/three/index.mjs';
import { DXRShadowPass } from '../packages/three/addons/passes/DXRShadowPass.mjs';
import { DXRReflectionPass } from '../packages/three/addons/passes/DXRReflectionPass.mjs';
import { RTAOPass } from '../packages/three/addons/passes/RTAOPass.mjs';
import { ReSTIRDIPass } from '../packages/three/addons/passes/ReSTIRDIPass.mjs';
import { ReSTIRGIPass } from '../packages/three/addons/passes/ReSTIRGIPass.mjs';
import { ATrousDenoisePass } from '../packages/three/addons/passes/ATrousDenoisePass.mjs';
import { PathTracingPass } from '../packages/three/addons/passes/PathTracingPass.mjs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { RayTracingSceneTable } from
  '../packages/three/src/raytracing/RayTracingSceneTable.mjs';
import { buildPathTracingShader } from
  '../packages/three/addons/passes/PathTracingShader.mjs';
import { buildRTShader } from
  '../packages/three/addons/passes/RTShaderLibrary.mjs';
import { RAY_TRACING_COMMON_HLSL } from
  '../packages/three/src/raytracing/RayTracingCommonHlsl.mjs';

function device() {
  let handle = 1;
  return {
    blas: [], tlas: [], buffers: [],
    createBuffer(desc) { this.buffers.push(desc); return { handle: handle++ }; },
    writeBuffer() { return true; },
    createBLAS(desc) { this.blas.push(desc); return { handle: handle++ }; },
    createTLAS(desc) { this.tlas.push(desc.instances); return { handle: handle++ }; },
    getDescriptorIndex() { return 7; },
    destroy() { return true; },
  };
}

const cache = {
  getGeometry() {
    return {
      attributes: new Map([['position', {
        resource: { handle: 50 }, stride: 12, offset: 0, count: 3,
        attribute: { version: 0, gpuBuffer: { version: 0 } },
      }]]),
      index: { resource: { handle: 51 }, offset: 0, count: 3, format: 'uint16' },
    };
  },
};

function triangle() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(
    [0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  return geometry;
}

test('alpha cutout and castShadow derive non-opaque BLAS and TLAS flags', () => {
  const gpu = device();
  const manager = new AccelerationStructureManager(gpu, cache);
  const scene = new Scene();
  const material = new MeshBasicMaterial();
  material.alphaTest = 0.5;
  const mesh = new Mesh(triangle(), material);
  mesh.castShadow = false;
  scene.add(mesh);
  const record = manager.ensure(scene);
  assert.equal(gpu.blas[0].opaque, false);
  assert.equal(gpu.blas[0].geometryFlags, 1);
  assert.equal(record.instances[0].flags, 0x01);
  assert.equal(record.instances[0].mask, 0xfd);
  assert.equal((record.instances[0].mask & 0x01) !== 0, true);
  assert.equal((record.instances[0].mask & 0x02) !== 0, false);
  manager.dispose();
});

test('objects cast and receive shadows by default', () => {
  const gpu = device();
  const manager = new AccelerationStructureManager(gpu, cache);
  const scene = new Scene();
  const mesh = new Mesh(triangle(), new MeshBasicMaterial());
  const noCaster = new Mesh(triangle(), new MeshBasicMaterial());
  noCaster.castShadow = false;
  scene.add(mesh, noCaster);
  assert.equal(mesh.castShadow, true);
  assert.equal(mesh.receiveShadow, true);
  const record = manager.ensure(scene);
  assert.equal(record.instances[0].mask, 0xff);
  assert.equal(record.instances[1].mask, 0xfd);
  manager.dispose();
});

test('Color hex and light colors remain normalized', () => {
  const red = new Color(0xd81820);
  const light = new DirectionalLight(0xffffff, 2).color;
  for (const color of [red, light])
    for (const channel of [color.r, color.g, color.b])
      assert.equal(channel >= 0 && channel <= 1, true);
  assert.equal(red.r > 0.65 && red.g < 0.05 && red.b < 0.05, true);
});

test('RT passes keep auto size and distinguish kind from shadow mode', () => {
  const shadow = new DXRShadowPass({ mode: 'rayquery' });
  const rtpso = new DXRShadowPass({ mode: 'rtpso' });
  assert.equal(shadow.width, 0);
  assert.equal(shadow.height, 0);
  assert.equal(shadow.mode, 'rayquery');
  assert.equal(shadow._passKind, 'shadow');
  assert.deepEqual(shadow._configuration(),
    [shadow.lightRadius, shadow.bias, 0, 0]);
  assert.equal(rtpso.mode, 'rtpso');
  assert.equal(rtpso._passKind, 'shadow');
});

test('ray query shaders exhaust candidates and path depth is not inverted', () => {
  assert.match(RAY_TRACING_COMMON_HLSL,
    /float3 localNormal = float3\(0\.0f, 0\.0f, 0\.0f\)/);
  assert.match(RAY_TRACING_COMMON_HLSL,
    /dot\(cross\(row1, row2\), value\)/);
  assert.match(RAY_TRACING_COMMON_HLSL, /ids\[j\] \* rec\.normalStride/);
  assert.match(RAY_TRACING_COMMON_HLSL, /ids\[j\] \* rec\.uvStride/);
  const path = buildPathTracingShader();
  assert.match(path, /nearH[^]*?RTNearClipZ\(\), 1\.0f\)/);
  assert.match(path, /farH[^]*?RTFarClipZ\(\), 1\.0f\)/);
  assert.match(path, /dot\(s\.normal, -direction\) < 0\.0f/);
  const visibility = buildRTShader('shadow');
  assert.match(visibility, /RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH/);
  assert.doesNotMatch(visibility, /RTTraceVisibility[^]*?\n\s*break;/);
  const trace = visibility.slice(visibility.indexOf('RTHit RTTrace('),
    visibility.indexOf('float3 RTBasis'));
  assert.doesNotMatch(trace, /\bbreak;/);
  assert.match(trace, /dot\(result\.surface\.normal, ray\.Direction\) > 0/);
  const reflection = buildRTShader('reflection');
  assert.match(reflection, /StructuredBuffer<LightData> lights/);
  assert.match(reflection, /RTTraceVisibility\(tlas,\s*table,\s*hit\.surface\.position/);
  const denoise = buildRTShader('denoise');
  assert.doesNotMatch(denoise, /RTLoad4\(g1\.y/);
  assert.match(denoise, /sum\s*\+=\s*sampleValue\.rgb\s*\*\s*w/);
});

test('denoise and path tracing passes expose expected default dependencies', () => {
  assert.deepEqual(new ATrousDenoisePass().dependencies, ['TransparentForwardPass']);
  assert.deepEqual(new PathTracingPass().dependencies, ['OpaqueForwardPass']);
  for (const Pass of [ATrousDenoisePass, PathTracingPass]) {
    const dependencies = ['TransparentForwardPass', 'CustomPass'];
    const pass = new Pass({ dependencies });
    dependencies.length = 0;
    assert.deepEqual(pass.dependencies,
      ['TransparentForwardPass', 'CustomPass']);
  }
});

test('all seven passes expose independent lifecycle and on-demand G-buffer needs', () => {
  const passes = [
    new DXRShadowPass(), new DXRReflectionPass(), new RTAOPass(),
    new ReSTIRDIPass(), new ReSTIRGIPass(), new ATrousDenoisePass(),
    new PathTracingPass(),
  ];
  for (const pass of passes) {
    assert.equal(typeof pass.compile, 'function');
    assert.equal(typeof pass.record, 'function');
    assert.equal(typeof pass.dispose, 'function');
    assert.equal(pass.needsGBuffer, true);
    pass.enabled = false;
    assert.equal(pass.enabled, false);
  }
  assert.equal(new DXRShadowPass().mode, 'rayquery');
  assert.equal(new DXRShadowPass({ mode: 'rtpso' }).mode, 'rtpso');
  assert.equal(new ATrousDenoisePass({ iterations: 9 }).iterations, 4);
});

test('geometry and generated index buffers are bindless', () => {
  const gpu = device();
  const resourceCache = new GpuResourceCache(gpu);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(
    [0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setIndex([0, 1, 2]);
  resourceCache.getGeometry(geometry);
  assert.equal(gpu.buffers.length, 2);
  assert.equal(gpu.buffers.every((desc) => desc.bindless === true), true);

  const managed = device();
  const manager = new AccelerationStructureManager(managed, resourceCache);
  manager.ensure(new Scene().add(new Mesh(geometry, new MeshBasicMaterial())));
  assert.equal(managed.buffers[0].bindless, true);
  manager.dispose();
});

test('scene table records match the 240-byte HLSL layout', () => {
  const writes = [], buffers = [];
  const gpu = {
    createBuffer(desc) { buffers.push(desc); return { handle: 1 }; },
    writeBuffer(buffer, offset, data) { writes.push(Array.from(data)); return true; },
    getDescriptorIndex() { return 7; },
  };
  const record = {
    attributes: new Map([['position', { resource: { handle: 1 },
      offset: 0, stride: 12, attribute: { gpuBuffer: { stride: 12 } } }],
    ['normal', { resource: { handle: 3 }, offset: 0, stride: 12,
      attribute: { gpuBuffer: { stride: 12 } } }],
    ['uv', { resource: { handle: 4 }, offset: 0, stride: 8,
      attribute: { gpuBuffer: { stride: 8 } } }]]),
    index: { resource: { handle: 2 }, offset: 0, count: 3 },
  };
  const renderer = { cache: {
    getGeometry: () => record, ensureTexture: () => null,
    getDescriptorIndex: () => 7,
  } };
  const instances = [0, 1].map((instanceId) => {
    const material = new MeshBasicMaterial();
    material.color.setRGB(instanceId + 0.25, 0, 0);
    const object = new Mesh(new BufferGeometry(), material);
    object.matrixWorld.elements = new Float32Array(
      [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
    object.userData.motionScale = instanceId + 1;
    return { instanceId, instanceIndex: -1, object, mask: 0xff, flags: 0,
      transform: [1,0,0,0, 0,1,0,0, 0,0,1,0] };
  });
  const table = new RayTracingSceneTable(gpu, renderer);
  table.update({ instances });
  assert.equal(buffers[0].structureStride, 240);
  assert.equal(writes[0].length, 2 * 60);
  const floats = new Float32Array(new Uint32Array(writes[0]).buffer);
  assert.equal(floats[60 + 20], 1.25);
  assert.equal(floats[60 + 56], 2);
  assert.equal(writes[0][60 + 57], 12);
  assert.equal(writes[0][60 + 8], 12);
  assert.equal(writes[0][60 + 11], 8);
  assert.equal(writes[0].length, 120);
});

test('scene table includes InstancedMesh world transforms and instance colors', () => {
  const writes = [];
  const gpu = {
    createBuffer() { return { handle: 11 }; },
    writeBuffer(buffer, offset, data) { writes.push(Array.from(data)); return true; },
    getDescriptorIndex() { return 7; },
  };
  const record = {
    attributes: new Map([['position', { resource: { handle: 1 }, offset: 0, stride: 12 }]]),
    index: { resource: { handle: 2 }, offset: 0, count: 3 },
  };
  const renderer = { cache: {
    getGeometry: () => record, ensureTexture: () => null, getDescriptorIndex: () => 7,
  } };
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3));
  const material = new MeshBasicMaterial(); material.color.setRGB(0.5, 0.5, 0.5);
  const object = new InstancedMesh(geometry, material, 1);
  object.setMatrixAt(0, new Matrix4().makeTranslation(2, 3, 4));
  object.setColorAt(0, new Color(0.25, 0.5, 0.75));
  object.updateMatrixWorld(true);
  const table = new RayTracingSceneTable(gpu, renderer);
  table.update({ instances: [{ instanceId: 0, instanceIndex: 0, object, mask: 0xff,
    flags: 0, transform: [1,0,0,2,0,1,0,3,0,0,1,4] }] });
  const floats = new Float32Array(new Uint32Array(writes[0]).buffer);
  assert.ok(Math.abs(floats[20] - 0.125) < 1e-6);
  assert.ok(Math.abs(floats[21] - 0.25) < 1e-6);
  assert.ok(Math.abs(floats[22] - 0.375) < 1e-6);
  assert.equal(floats[32 + 3], 2);
  assert.equal(floats[32 + 7], 3);
  assert.equal(floats[32 + 11], 4);
});

function passHarness(pass) {
  const requests = [], dispatches = [], destroyed = [];
  let nextBuffer = 500;
  const gpu = {
    getDescriptorIndex(resource, view) {
      requests.push({ handle: resource.handle, view });
      return resource.handle * 10 + (view === 'uav' ? 2 : 1);
    },
    createBuffer(desc) {
      return { handle: nextBuffer++, ...desc };
    },
    destroy(resource) { destroyed.push(resource?.handle); return true; },
  };
  const renderer = {
    gBuffer: {
      depth: { handle: 1 }, normalRoughness: { handle: 2 },
      albedoMetallic: { handle: 3 }, motionVectors: { handle: 4 },
    },
    accelerationStructures: {
      get: () => ({ tlas: { handle: 9 }, srvIndex: 90 }),
    },
    gBufferPipeline: {
      table: { buffer: { handle: 8 }, signature: 'scene-a' },
      _viewProjectionInverse: new Float32Array(16),
      _previousViewProj: new Float32Array(16),
      _cameraPosition: [0, 0, 0, 1],
    },
    viewport: { width: 64, height: 64 },
  };
  pass._device = gpu;
  pass._renderer = renderer;
  pass._compiled = { device: gpu, pipeline: { handle: 70 } };
  pass._output = { handle: 101 };
  pass._history = { handle: 102 };
  pass.width = 64; pass.height = 64;
  const encoder = { dispatchCompute(desc) { dispatches.push(desc); } };
  const record = (context = {}) => pass.record(encoder, {
    scene: {}, lights: { count: 0, srvIndex: 0 }, ...context,
  });
  return { requests, dispatches, destroyed, record, renderer, pass };
}

test('pass inputs use SRV descriptors and only output uses UAV', () => {
  const harness = passHarness(new RTAOPass());
  harness.record();
  const gbufferViews = harness.requests.filter((entry) =>
    entry.handle >= 1 && entry.handle <= 4);
  assert.equal(gbufferViews.length, 4);
  assert.equal(gbufferViews.every((entry) => entry.view === 'srv'), true);
  assert.deepEqual(harness.requests.find((entry) => entry.handle === 101),
    { handle: 101, view: 'uav' });
  assert.equal(harness.pass.outputResource.handle, 101);
  assert.equal(harness.dispatches[0].constants[2] > 0, true);
});

test('RTPSO shader dictionaries and reservoir buffers dispose completely', () => {
  const gpu = { destroys: [], destroy(value) { this.destroys.push(value.handle); return true; } };
  const pass = new DXRShadowPass({ mode: 'rtpso' });
  pass._device = gpu;
  pass._compiled = {
    device: gpu, pipeline: { handle: 1 },
    shaders: { RayGen: { handle: 2 }, Miss: { handle: 3 },
      ClosestHit: { handle: 4 }, AnyHit: { handle: 5 } },
  };
  pass.dispose();
  assert.deepEqual(gpu.destroys, [1, 2, 3, 4, 5]);

  const harness = passHarness(new ReSTIRDIPass());
  harness.pass._ensureReservoirs(32);
  assert.equal(harness.pass._reservoirs.length, 2);
  assert.equal(harness.pass._reservoirs.every((buffer) =>
    buffer.structureStride === 32 && buffer.bindless === true), true);
  harness.pass._disposeReservoirs();
  assert.equal(harness.destroyed.length, 2);
});

test('path tracer accumulates static frames and resets on camera motion', () => {
  const harness = passHarness(new PathTracingPass({ takeover: false }));
  const camera = { matrixWorld: { elements: new Array(16).fill(0).map(
    (_, index) => index % 5 === 0 ? 1 : 0) } };
  harness.record({ camera });
  assert.equal(harness.pass.sampleCount, 1);
  harness.record({ camera });
  assert.equal(harness.pass.sampleCount, 2);
  camera.matrixWorld.elements[12] = 1;
  harness.record({ camera });
  assert.equal(harness.pass.sampleCount, 1);
});

test('path tracer keeps progressing while temporal upscaling requests fresh radiance', () => {
  const harness = passHarness(new PathTracingPass({ takeover: false }));
  const camera = { matrixWorld: { elements: new Array(16).fill(0).map(
    (_, index) => index % 5 === 0 ? 1 : 0) } };
  harness.renderer.gBufferPipeline._jitter = [0.25, -0.25];
  harness.renderer.renderGraph = { passes: [{
    enabled: true, pass: { enabled: true, isTemporalUpscaler: true },
  }] };
  harness.record({ camera });
  assert.equal(harness.pass.sampleCount, 1);
  assert.equal(harness.dispatches.at(-1).constants[13], 1);
  harness.record({ camera });
  assert.equal(harness.pass.sampleCount, 2);
  assert.equal(harness.dispatches.at(-1).constants[13], 1);
  harness.renderer.renderGraph.passes[0].enabled = false;
  harness.record({ camera });
  assert.equal(harness.pass.sampleCount, 3);
  assert.equal(harness.dispatches.at(-1).constants[13], 3);
});

test('insertPassBefore adds the target dependency for multi-hop ordering', () => {
  const graph = new RenderGraph({});
  graph.addPass({ id: 'Opaque', callback() {} });
  graph.addPass({ id: 'Composite', dependencies: ['Opaque'], callback() {} });
  graph.insertPassBefore('Composite', { id: 'ReSTIRGI', callback() {} });
  graph.insertPassBefore('Composite', { id: 'ATrous', callback() {} });
  const order = graph._orderedPasses().map((entry) => entry.id);
  assert.equal(order.indexOf('ATrous') < order.indexOf('Composite'), true);
  assert.equal(order.indexOf('ReSTIRGI') < order.indexOf('Composite'), true);
});

test('ReSTIR first frame binds valid distinct reservoirs and Path takeover target', () => {
  const restir = passHarness(new ReSTIRDIPass());
  restir.pass._ensureReservoirs(32);
  restir.record();
  assert.equal(restir.dispatches[0].constants[8] > 0, true);
  assert.equal(restir.dispatches[0].constants[9] > 0, true);
  assert.notEqual(restir.dispatches[0].constants[8],
    restir.dispatches[0].constants[9]);

  const path = passHarness(new PathTracingPass({ takeover: true }));
  const barriers = [];
  const origRecord = path.record;
  path.pass.outputTarget = { handle: 203 };
  path.pass.record({ barrier(list) { barriers.push(...list); }, dispatchCompute(desc) { path.dispatches.push(desc); } },
    { scene: {}, lights: { count: 0, srvIndex: 0 } });
  assert.equal(path.pass.lastConstants[9] > 0, true);
  assert.equal(path.requests.some((entry) =>
    entry.handle === 203 && entry.view === 'uav'), true);
  assert.equal(barriers.some((b) => b.resource?.handle === 203), true);
  void origRecord;
});

test('ATrousDenoisePass honors resolutionScale without thrashing ping/pong and defers resize retirement', () => {
  const destroyed = [];
  const dispatches = [];
  let nextTex = 300;
  const gpu = {
    createTexture(desc) { return { handle: nextTex++, ...desc }; },
    getDescriptorIndex(resource, view) { return resource.handle * 10 + (view === 'uav' ? 2 : 1); },
    destroy(resource) { destroyed.push(resource?.handle); return true; },
  };
  const retired = [];
  const renderer = {
    renderWidth: 256,
    renderHeight: 128,
    viewport: { width: 256, height: 128 },
    _retiredTargets: retired,
    info: { render: { frame: 10 } },
    gBuffer: {
      depth: { handle: 1, width: 256, height: 128 },
      normalRoughness: { handle: 2, width: 256, height: 128 },
      albedoMetallic: { handle: 3, width: 256, height: 128 },
      motionVectors: { handle: 4, width: 256, height: 128 },
    },
    accelerationStructures: { get: () => ({ tlas: { handle: 9 }, srvIndex: 90 }) },
    gBufferPipeline: {
      table: { buffer: { handle: 8 }, signature: 'scene-scale' },
      _viewProjectionInverse: new Float32Array(16),
      _previousViewProj: new Float32Array(16),
      _cameraPosition: [0, 0, 0, 1],
    },
  };
  const upstream = { id: 'HalfShadow', enabled: true, outputResource: { handle: 55, width: 128, height: 64 } };
  const pass = new ATrousDenoisePass({
    resolutionScale: 0.5,
    iterations: 2,
    compose: true,
    inputPass: upstream,
  });
  pass._device = gpu;
  pass._renderer = renderer;
  pass._compiled = { device: gpu, pipeline: { handle: 70 } };
  pass._auxiliary = {
    copy: { pipeline: { handle: 71 }, shader: { handle: 72 } },
    compose: { pipeline: { handle: 73 }, shader: { handle: 74 } },
  };
  const encoder = { barrier() {}, dispatchCompute(desc) { dispatches.push(desc); } };
  const ctx = { scene: {}, lights: { count: 0, srvIndex: 0 }, frameTarget: { handle: 88 } };

  pass.record(encoder, ctx);
  assert.equal(pass.width, 128);
  assert.equal(pass.height, 64);
  assert.equal(pass._ping.width, 128);
  assert.equal(pass._ping.height, 64);
  assert.equal(pass._frameSnapshot.width, 256);
  assert.equal(pass._frameSnapshot.height, 128);
  assert.equal(destroyed.length, 0);
  const pingHandleFrame1 = pass._ping.handle;

  // Second frame at same resolution must NOT reallocate or destroy ping/pong.
  pass.record(encoder, ctx);
  assert.equal(pass._ping.handle, pingHandleFrame1);
  assert.equal(destroyed.length, 0);
  assert.equal(retired.length, 0);

  // Resize must defer old ping/pong/snapshot to renderer._retiredTargets (no immediate destroy).
  renderer.renderWidth = 512;
  renderer.renderHeight = 256;
  renderer.viewport = { width: 512, height: 256 };
  pass.record(encoder, ctx);
  assert.equal(pass.width, 256);
  assert.equal(pass.height, 128);
  assert.equal(pass._frameSnapshot.width, 512);
  assert.equal(pass._frameSnapshot.height, 256);
  assert.equal(destroyed.length, 0);
  assert.equal(retired.length, 3);
  assert.equal(retired.every((e) => e.afterFrame === 12), true);
  assert.match(buildRTShader('denoise'), /RTSampleDenoiseInput/);
  assert.match(buildRTShader('denoise'), /GetDimensions/);
});
