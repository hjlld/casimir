import {
  BufferUsage, CBufferPacker, CompositeMode, TextureUsage,
  requestNativeDevice,
} from '@casimir-gpu/gpu';
import {
  MotionType, requestPhysics,
} from '@casimir-gpu/jolt-physics';

const frames = (count) => new Promise((resolve) => {
  const step = () => (--count <= 0 ? resolve() : requestAnimationFrame(step));
  requestAnimationFrame(step);
});
const assert = (value, message) => { if (!value) throw new Error(message); };
let activeDevice = null;
async function waitShaderDiagnostic(device, shader, label) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const diagnostic = device.getLastShaderDiag(shader);
    if (diagnostic.shaderHandle === shader.handle && !diagnostic.staleDiagnostic) {
      assert(diagnostic.ok, `${label} compilation failed: ${diagnostic.message}`);
      return diagnostic;
    }
    await frames(1);
  }
  throw new Error(`${label} diagnostic did not arrive`);
}

async function renderAndReflect() {
  const device = requestNativeDevice({ canvas: document.getElementById('c') });
  activeDevice = device;
  assert(device.isNative, 'native GPU unavailable');
  const common = `cbuffer Params : register(b0) { float scale; float3 tintColor; };
`;
  const vertexSource = `${common}
    struct VertexInput { float2 position : POSITION; };
    float4 VSMain(VertexInput input) : SV_POSITION {
      return float4(input.position * scale, 0.5, 1.0);
    }`;
  const pixelSource = `${common}
    float4 PSMain(float4 p : SV_POSITION) : SV_TARGET { return float4(tintColor, 1.0); }`;
  const sampleSource = `
    Texture2D<float4> source : register(t0);
    RWStructuredBuffer<uint> pixels : register(u0);
    uint pack(float4 c) {
      uint r = uint(round(saturate(c.r) * 255.0));
      uint g = uint(round(saturate(c.g) * 255.0));
      uint b = uint(round(saturate(c.b) * 255.0));
      return r | (g << 8) | (b << 16) | (255u << 24);
    }
    [numthreads(5,1,1)] void CSMain(uint id : SV_DispatchThreadID) {
      int2 p = id == 0 ? int2(32,32) : id == 1 ? int2(0,0)
        : id == 2 ? int2(63,0) : id == 3 ? int2(0,63) : int2(63,63);
      pixels[id] = pack(source.Load(int3(p,0)));
    }`;
  const reflectionSource = `
    cbuffer MixedTypes : register(b0) {
      float scalarValue;
      float3 vectorValue;
      uint unsignedValue;
      int signedValue;
      bool enabledValue;
      float4x4 transformValue;
    };
    RWStructuredBuffer<uint> reflectionSink : register(u0);
    [numthreads(1,1,1)] void CSMain() {
      reflectionSink[0] = asuint(scalarValue) + asuint(vectorValue.x) +
        unsignedValue + asuint(signedValue) + (enabledValue ? 1u : 0u) +
        asuint(transformValue[0][0]) + asuint(transformValue[3][3]);
    }`;
  const vs = device.createShaderModule({ source: vertexSource, stage: 'vertex', entryPoint: 'VSMain', target: 'vs_6_6' });
  await waitShaderDiagnostic(device, vs, 'vertex shader');
  const ps = device.createShaderModule({ source: pixelSource, stage: 'fragment', entryPoint: 'PSMain', target: 'ps_6_6' });
  await waitShaderDiagnostic(device, ps, 'pixel shader');
  const sample = device.createShaderModule({ source: sampleSource, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6' });
  await waitShaderDiagnostic(device, sample, 'sampling shader');
  const mixed = device.createShaderModule({ source: reflectionSource, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6' });
  await waitShaderDiagnostic(device, mixed, 'mixed reflection shader');
  const reflection = device.getShaderReflection(vs);
  const mixedReflection = device.getShaderReflection(mixed);
  assert(reflection?.ok, 'DXC reflection unavailable');
  const packer = new CBufferPacker(reflection, { cbuffer: 'Params' });
  packer.set('scale', 0.8);
  packer.set('tintColor', [1.0, 0.25, 0.125]);
  const paramBytes = packer.toUint8Array();
  const params = device.createBuffer({ sizeBytes: 256, usage: BufferUsage.STORAGE | BufferUsage.COPY_DST });
  const pixels = device.createBuffer({ sizeBytes: 20, usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC });
  const target = device.createTexture({
    width: 64, height: 64, format: 'rgba8unorm',
    usage: TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.RENDER_ATTACHMENT,
  });
  const indexes = new Uint32Array(3);
  indexes.set([0, 1, 2]);
  const indices = device.createBuffer({ sizeBytes: 12, usage: BufferUsage.INDEX, data: indexes });
  const vertices = device.createBuffer({
    sizeBytes: 24, usage: BufferUsage.VERTEX,
    data: new Float32Array([0.0, 0.72, -0.72, -0.72, 0.72, -0.72]),
  });
  assert(packer.writeToBuffer(device, params, 0), 'CBufferPacker upload failed');
  await frames(2);
  const uploaded = await device.readbackBufferAsync(params, 0, 20, { maxAttempts: 120 });
  const uploadedView = new DataView(uploaded.buffer, uploaded.byteOffset, uploaded.byteLength);
  const graphics = device.createGraphicsPipeline({
    vertexShader: vs, fragmentShader: ps, cullMode: 0, depthTest: 0,
    depthWrite: 0, blendMode: 0, colorFormat: 0, depthFormat: 0xFFFFFFFF,
    topology: 0, inputStreams: [{
      semanticName: 'POSITION', semanticIndex: 0, format: 1,
      inputSlot: 0, alignedByteOffset: 0, stride: 8, stepRate: 0,
    }],
  });
  const compute = device.createComputePipeline({ shader: sample });
  await frames(4);
  const encoder = device.createCommandEncoder();
  encoder.beginRenderPass({
    colors: [{ texture: target, loadOp: 'clear', clear: [0.1, 0.2, 0.3, 1] }],
  }).setViewportScissor({ x: 0, y: 0, width: 64, height: 64 })
    .drawIndexed({
      pipeline: graphics, vertexBuffers: [{ buffer: vertices, offset: 0, stride: 8 }],
      indexBuffer: indices, indexFormat: 'uint32', indexCount: 3,
      cbvHandles: [params], cbvOffsets: [0],
    }).endRenderPass().dispatchCompute({
      pipeline: compute, srvs: [target], uavs: [pixels], workgroups: [1, 1, 1],
    }).compositeToCanvas({ source: target, mode: 'replace', opacity: 1 });
  assert(encoder.submit(true), 'explicit graphics frame was rejected');
  await frames(4);
  const raw = await device.readbackBufferAsync(pixels, 0, 20, { maxAttempts: 120 });
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const rgb = Array.from({ length: 5 }, (_, i) => {
    const packed = view.getUint32(i * 4, true);
    return [packed & 255, (packed >>> 8) & 255, (packed >>> 16) & 255];
  });
  window.__s1KeepAliveComposite = () => {
    device.createCommandEncoder()
      .compositeToCanvas({ source: target, mode: 'replace', opacity: 1 })
      .submit(true);
  };
  const centerMatches = rgb[0].every((channel, index) =>
    Math.abs(channel - [255, 64, 32][index]) <= 2);
  const cornersMatch = rgb.slice(1).every((pixel) => pixel.every(
    (channel, index) => channel === rgb[0][index] || pixel.every((v, i) =>
      Math.abs(v - [25, 51, 76][i]) <= 1)));
  const mixedVars = mixedReflection?.cbuffers?.find((cbuffer) => cbuffer.name === 'MixedTypes')?.vars || [];
  const typed = mixedVars.length === 6 && mixedVars.every((variable) => (
    typeof variable.varType === 'string' && variable.rows >= 1 && variable.columns >= 1 && variable.elements >= 1));
  const typeMap = Object.fromEntries(mixedVars.map((variable) => [
    variable.name, { varType: variable.varType, rows: variable.rows, columns: variable.columns, elements: variable.elements },
  ]));
  const mixedTypesMatch = typeMap.scalarValue?.varType === 'float' && typeMap.vectorValue?.columns === 3 &&
    typeMap.unsignedValue?.varType === 'uint' && typeMap.signedValue?.varType === 'int' &&
    typeMap.enabledValue?.varType === 'bool' && typeMap.transformValue?.rows === 4 &&
    typeMap.transformValue?.columns === 4 && typeMap.transformValue?.elements === 1;
  return {
    pass: centerMatches && cornersMatch && typed && mixedTypesMatch, centerMatches, cornersMatch,
    mixedReflection: { typed, mixedTypesMatch, variables: typeMap },
    backend: device.backend,
    reflection: { scale: reflection.cbuffers[0].vars[0], tint: reflection.cbuffers[0].vars[1] },
    packerBytes: paramBytes.byteLength,
    uploaded: Array.from({ length: 5 }, (_, i) => uploadedView.getFloat32(i * 4, true)),
    rgb,
    handles: { params: params.handle, pixels: pixels.handle, target: target.handle,
      indices: indices.handle, vertices: vertices.handle, graphics: graphics.handle,
      compute: compute.handle },
    errorHistory: device.getErrorHistory(0),
    error: device.getLastError().message,
  };
}

async function asyncTimeline() {
  const device = requestNativeDevice({ canvas: document.getElementById('c') });
  activeDevice = device;
  const bindlessShader = `
    cbuffer Root : register(b0) { uint sourceIndex; uint destinationIndex; };
    [numthreads(64,1,1)] void CSMain(uint id : SV_DispatchThreadID) {
      RWStructuredBuffer<uint> source = ResourceDescriptorHeap[sourceIndex];
      RWStructuredBuffer<uint> destination = ResourceDescriptorHeap[destinationIndex];
      uint v = source[id]; destination[id] = v * v;
    }`;
  const directShader = `
    cbuffer Root : register(b0) { uint sourceIndex; uint destinationIndex; };
    [numthreads(64,1,1)] void CSMain(uint id : SV_DispatchThreadID) {
      RWStructuredBuffer<uint> source = ResourceDescriptorHeap[sourceIndex];
      RWStructuredBuffer<uint> destination = ResourceDescriptorHeap[destinationIndex];
      destination[id] = source[id] + 1u;
    }`;
  const asyncModule = device.createShaderModule({ source: bindlessShader, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6' });
  const directModule = device.createShaderModule({ source: directShader, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6' });
  const inputData = Uint32Array.from({ length: 1024 }, (_, i) => i + 1);
  const usage = BufferUsage.STORAGE | BufferUsage.COPY_SRC | BufferUsage.COPY_DST;
  const input = device.createBuffer({ sizeBytes: 4096, usage, data: inputData });
  const middle = device.createBuffer({ sizeBytes: 4096, usage });
  const result = device.createBuffer({ sizeBytes: 4096, usage });
  assert(input.handle && middle.handle && result.handle,
    `async buffer handles ${input.handle}/${middle.handle}/${result.handle}`);
  await frames(3);
  let preflightReadback;
  try {
    preflightReadback = Array.from(
      await device.readbackBufferAsync(result, 0, 16, { requestId: 4241, maxAttempts: 120 }),
    );
  } catch (error) {
    preflightReadback = { error: String(error?.message || error), raw: device.getBufferReadback() };
  }
  const asyncPipeline = device.createComputePipeline({ shader: asyncModule, bindless: true });
  const directPipeline = device.createComputePipeline({ shader: directModule, bindless: true });
  const fence = device.createFence(0);
  await frames(3);
  const constants = (source, destination) => [
    device.getDescriptorIndex(source, 'srv'), device.getDescriptorIndex(destination, 'uav'),
  ];
  device.createCommandEncoder().dispatchAsyncCompute({
    pipeline: asyncPipeline, workgroups: [16, 1, 1], constants: constants(input, middle),
  }).queueSignal('compute', fence, 1).queueWait('direct', fence, 1).dispatchCompute({
    pipeline: directPipeline, workgroups: [16, 1, 1], constants: constants(middle, result),
  }).submit(true);
  await frames(5);
  let raw;
  try {
    raw = await device.readbackBufferAsync(result, 0, 4096, {
      requestId: 4242, maxAttempts: 180,
    });
  } catch (error) {
    let shortReadback;
    try {
      shortReadback = Array.from(
        await device.readbackBufferAsync(result, 0, 16, { requestId: 4243, maxAttempts: 60 }),
      );
    } catch (shortError) {
      shortReadback = { error: String(shortError?.message || shortError),
        raw: device.getBufferReadback() };
    }
    return { pass: false, error: String(error?.message || error),
      handles: [input.handle, middle.handle, result.handle],
      asyncPipeline: asyncPipeline.handle, directPipeline: directPipeline.handle,
      fence: fence.handle, lastError: device.getLastError(),
      readback: device.getBufferReadback(), preflightReadback, shortReadback };
  }
  const values = new Uint32Array(raw.buffer, raw.byteOffset, 1024);
  let mismatches = 0;
  for (let i = 0; i < 1024; i++) mismatches += values[i] === (i + 1) ** 2 + 1 ? 0 : 1;
  return { pass: mismatches === 0, mismatches, first: values[0], last: values[1023], error: device.getLastError().message };
}

async function physics() {
  const factory = requestPhysics();
  assert(factory.isNative, 'native Jolt unavailable');
  const world = factory.createWorld({ maxBodies: 16, gravity: [0, -9.81, 0] });
  const ground = world.createBody({
    shapeType: 'box', motionType: 'static', position: [0, -0.5, 0], halfExtents: [8, 0.5, 8],
  });
  const a = world.createBody({
    shapeType: 'box', motionType: 'dynamic', position: [-1, 3, 0], halfExtents: [0.25, 0.25, 0.25], mass: 1,
  });
  const b = world.createBody({
    shapeType: 'box', motionType: 'dynamic', position: [1, 3, 0], halfExtents: [0.25, 0.25, 0.25], mass: 1,
  });
  const falling = world.createBody({
    shapeType: 'sphere', motionType: 'dynamic', position: [0, 1.1, 0], radius: 0.3, mass: 1,
  });
  const joint = world.createConstraint({
    type: 0, bodyA: a, bodyB: b, pointA: [-1,3,0], pointB: [1,3,0],
    axis: [1,0,0], secondaryAxis: [0,1,0], maxForce: 1000,
  });
  const transformAt = (ids) => {
    const data = new Float32Array(ids.length * 7);
    const outputIds = new Uint32Array(ids);
    const count = world.readActiveTransforms(outputIds, data);
    return { count, ids: Array.from(outputIds.subarray(0, count)),
      data: Array.from(data.subarray(0, count * 7)) };
  };
  const before = transformAt([a.id,b.id,falling.id]);
  let contacts = { count: 0, droppedCount: 0 };
  let latest = before;
  for (let i = 0; i < 60; i++) {
    world.step(1 / 60, 1);
    const current = transformAt([a.id,b.id,falling.id]);
    if (current.count > 0) latest = current;
    const drained = world.drainContactEvents();
    contacts.count += drained.count;
  }
  const after = latest;
  const byId = new Map();
  for (let i = 0; i < after.count; i++) {
    byId.set(after.ids[i], after.data.slice(i*7, i*7+3));
  }
  const pa = byId.get(a.id), pb = byId.get(b.id), pf = byId.get(falling.id);
  const distance = pa && pb ? Math.hypot(pa[0]-pb[0],pa[1]-pb[1],pa[2]-pb[2]) : NaN;
  const diag = {
    pass: contacts.count > 0 && Number.isFinite(distance) && distance <= 2.55 &&
      pf && Math.abs(pf[1] - 1.1) > 0.05,
    contacts: contacts.count, distance, before, after, ground: ground.id, joint: joint.id,
    error: world.getLastError(),
  };
  world.destroy();
  return diag;
}

window.__s1Result = { running: true };
const stages = {};
try {
  for (const [name, run] of Object.entries({
    reflectionAndGraphics: renderAndReflect,
    asyncTimeline,
    physics,
  })) {
    try {
      stages[name] = await run();
    } catch (error) {
      stages[name] = { pass: false, error: String(error?.stack || error) };
    }
  }
  window.__s1Result = { running: false,
    pass: Object.values(stages).every((stage) => stage.pass), ...stages };
} catch (error) {
  window.__s1Result = { running: false, pass: false, ...stages,
    error: String(error?.stack || error),
    nativeError: activeDevice?.getLastError?.() ?? null };
}
