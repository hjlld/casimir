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

async function renderAndReflect() {
  const device = requestNativeDevice();
  assert(device.isNative, 'native GPU unavailable');
  const common = `cbuffer Params : register(b0) { float scale; float3 tintColor; };
`;
  const vertexSource = `${common}
    float4 VSMain(uint id : SV_VertexID) : SV_POSITION {
      float2 p[3] = { float2(0.0, 0.72), float2(-0.72, -0.72), float2(0.72, -0.72) };
      return float4(p[id] * scale, 0.5, 1.0);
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
  const vs = device.createShaderModule({ source: vertexSource, stage: 'vertex', entryPoint: 'VSMain', target: 'vs_6_6' });
  const ps = device.createShaderModule({ source: pixelSource, stage: 'fragment', entryPoint: 'PSMain', target: 'ps_6_6' });
  const sample = device.createShaderModule({ source: sampleSource, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6' });
  await frames(4);
  const reflection = device.getShaderReflection(vs);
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
  assert(packer.writeToBuffer(device, params, 0), 'CBufferPacker upload failed');
  const graphics = device.createGraphicsPipeline({
    vertexShader: vs, fragmentShader: ps, cullMode: 0, depthTest: 0,
    depthWrite: 0, blendMode: 0, colorFormat: 0, depthFormat: 0xFFFFFFFF,
    topology: 0, inputStreams: [],
  });
  const compute = device.createComputePipeline({ shader: sample });
  await frames(4);
  const encoder = device.createCommandEncoder();
  encoder.beginRenderPass({
    colors: [{ texture: target, loadOp: 'clear', clear: [0.1, 0.2, 0.3, 1] }],
  }).setViewportScissor({ x: 0, y: 0, width: 64, height: 64 })
    .drawIndexed({
      pipeline: graphics, indexBuffer: indices, indexCount: 3,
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
  return {
    pass: true, backend: device.backend,
    reflection: { scale: reflection.cbuffers[0].vars[0], tint: reflection.cbuffers[0].vars[1] },
    packerBytes: paramBytes.byteLength, rgb,
    error: device.getLastError().message,
  };
}

async function asyncTimeline() {
  const device = requestNativeDevice();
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
  await frames(3);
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
  const raw = await device.readbackBufferAsync(result, 0, 4096, { maxAttempts: 180 });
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
    type: 3, bodyA: a, bodyB: b, pointA: [0,0,0], pointB: [0,0,0],
    limitMin: 1.5, limitMax: 2.5, enableLimits: true, maxForce: 1000,
  });
  const transformAt = (ids) => {
    const data = new Float32Array(ids.length * 7);
    const count = world.readActiveTransforms(new Uint32Array(ids), data);
    return { count, data: Array.from(data.subarray(0, count * 7)) };
  };
  const before = transformAt([a.id,b.id,falling.id]);
  let contacts = { count: 0, droppedCount: 0 };
  for (let i = 0; i < 90; i++) {
    world.step(1 / 60, 1);
    const drained = world.drainContactEvents();
    contacts.count += drained.count;
  }
  const after = transformAt([a.id,b.id,falling.id]);
  const byId = new Map();
  const ids = [a.id,b.id,falling.id];
  for (let i = 0; i < after.count; i++) byId.set(ids[i], after.data.slice(i*7, i*7+3));
  const pa = byId.get(a.id), pb = byId.get(b.id), pf = byId.get(falling.id);
  const distance = pa && pb ? Math.hypot(pa[0]-pb[0],pa[1]-pb[1],pa[2]-pb[2]) : NaN;
  const diag = {
    pass: contacts.count > 0 && Number.isFinite(distance) && distance <= 2.55 &&
      pf && Math.abs(pf[1] - 1.1) > 0.05,
    contacts: contacts.count, distance, before, after, ground: ground.id, joint: joint.id,
    errorSeq: world.getLastError().seq,
  };
  world.destroy();
  return diag;
}

window.__s1Result = { running: true };
try {
  const a = await renderAndReflect();
  const b = await asyncTimeline();
  const c = await physics();
  window.__s1Result = { running: false, pass: a.pass && b.pass && c.pass,
    reflectionAndGraphics: a, asyncTimeline: b, physics: c };
} catch (error) {
  window.__s1Result = { running: false, pass: false, error: String(error?.stack || error) };
}
