import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BinaryCommandEncoder,
  CBufferPacker,
} from '@casimir-gpu/gpu';

const u32 = (bytes, offset) => new DataView(
  bytes.buffer, bytes.byteOffset, bytes.byteLength,
).getUint32(offset, true);
const f32 = (bytes, offset) => new DataView(
  bytes.buffer, bytes.byteOffset, bytes.byteLength,
).getFloat32(offset, true);
const u64 = (bytes, offset) => new DataView(
  bytes.buffer, bytes.byteOffset, bytes.byteLength,
).getBigUint64(offset, true);

function encoded(action) {
  const encoder = new BinaryCommandEncoder(() => true);
  action(encoder);
  return encoder.finish();
}

test('binary command headers are little endian and exactly sized', () => {
  const cases = [
    [27, 284, (e) => e.dispatchAsyncCompute({ pipeline: 3, workgroups: [4,5,6], constants: [9,10] })],
    [25, 24, (e) => e.queueSignal('compute', 7, 0x100000002n)],
    [26, 24, (e) => e.queueWait('direct', 7, 0x100000002n)],
    [30, 288, (e) => e.dispatchRays({ pipeline: 3, output: 4, width: 320, height: 180 })],
    [15, 124, (e) => e.runRestirDiPass({ tlas: 1, lightsBuffer: 2, colorOut: 3, lightCount: 8 })],
    [16, 136, (e) => e.runRestirGiPass({ tlas: 1, colorOut: 3, skyIntensity: 0.7 })],
    [20, 140, (e) => e.beginRenderPass({
      colors: [{ texture: 11, loadOp: 'clear', clear: [0.1,0.2,0.3,1] }],
      depth: { texture: 12, loadOp: 'clear', clear: 0.25 },
      vrs: { texture: 13, baseRate: '2x2', combiner: 'override' },
      stencil: { loadOp: 'clear', clear: 17 },
    })],
    [21, 8, (e) => e.endRenderPass()],
    [43, 48, (e) => e.setViewportScissor({ x: 1, y: 2, width: 3, height: 4 })],
    [45, 332, (e) => e.drawIndexed({
      pipeline: 2, vertexBuffers: [{ buffer: 3, offset: 4, stride: 16 }],
      indexBuffer: 5, indexCount: 6, cbvHandles: [7],
    })],
    [11, 348, (e) => e.dispatchCompute({ pipeline: 1, srvs: [2], uavs: [3], workgroups: [4,5,6] })],
    [22, 284, (e) => e.dispatchMesh({ pipeline: 1, workgroups: [2,3,4] })],
    [23, 296, (e) => e.executeIndirect({ pipeline: 1, argsBuffer: 2, countBuffer: 3 })],
    [12, 348, (e) => e.runDenoiserPass({ backend: 'dlss_rr', colorIn: 1, colorOut: 2, resetHistory: true })],
    [13, 24, (e) => e.compositeToCanvas({ source: 1, mode: 'multiply', preserveSourceAlpha: true })],
    [37, 16, (e) => e.acquireTransientTexture(9)],
    [38, 16, (e) => e.releaseTransientTexture(9)],
    [39, 48, (e) => e.timestampMarker({ passId: 5, phase: 'end', name: 's1' })],
    [7, 48, (e) => e.createBLAS({ handle: 4, vertexBuffer: 1 })],
    [40, 44, (e) => e.updateBLAS(4, { vertexBuffer: 1 })],
    [9, 84, (e) => e.updateTLAS(8, [{ blas: 3 }])],
    [41, 24, (e) => e.readbackBuffer(6, { dataBytes: 16, requestId: 77 })],
    [28, 52, (e) => e.createTransientTexture({ handle: 5, width: 64, height: 32, format: 1, usage: 2 })],
  ];
  for (const [op, length, action] of cases) {
    const bytes = encoded(action);
    assert.equal(u32(bytes, 0), op);
    assert.equal(u32(bytes, 4), length);
    assert.equal(bytes.byteLength, length);
    assert.equal(bytes.byteLength % 4, 0);
  }
});

test('async compute, rays, and timeline fields match the C ABI offsets', () => {
  const asyncBytes = encoded((e) => e.dispatchAsyncCompute({
    pipeline: 0x11, workgroups: [2, 3, 4], constants: [0x55, 0x66],
  }));
  assert.equal(u32(asyncBytes, 8), 0x11);
  assert.deepEqual([u32(asyncBytes, 12), u32(asyncBytes, 16), u32(asyncBytes, 20)], [2, 3, 4]);
  assert.equal(u32(asyncBytes, 24), 2);
  assert.equal(u32(asyncBytes, 28), 0x55);
  assert.equal(u32(asyncBytes, 32), 0x66);

  const rayBytes = encoded((e) => e.dispatchRays({
    pipeline: 1, output: 2, width: 80, height: 40, depth: 2, constants: [0xABCD],
  }));
  assert.deepEqual(Array.from({ length: 5 }, (_, i) => u32(rayBytes, 8 + i * 4)), [1,2,80,40,2]);
  const bufferRayBytes = encoded((e) => e.dispatchRays({
    pipeline: 1, output: { handle: 9, kind: 'buffer' }, width: 64, height: 32,
  }));
  assert.deepEqual(Array.from({ length: 5 }, (_, i) => u32(bufferRayBytes, 8 + i * 4)),
    [1, 0, 64, 32, 1]);
  assert.equal(u32(rayBytes, 28), 1);
  assert.equal(u32(rayBytes, 32), 0xABCD);

  for (const [op, method] of [[25, 'queueSignal'], [26, 'queueWait']]) {
    const bytes = encoded((e) => e[method]('direct', 0x22, 0x100000002n));
    assert.equal(u32(bytes, 0), op);
    assert.equal(u32(bytes, 8), 0);
    assert.equal(u32(bytes, 12), 0x22);
    assert.equal(u64(bytes, 16), 0x100000002n);
  }
});

test('render pass preserves all VRS Tier 2 parameters', () => {
  const bytes = encoded((e) => e.beginRenderPass({
    colors: [{ texture: 11, loadOp: 'clear', clear: [0.1,0.2,0.3,1] }],
    depth: { texture: 12, loadOp: 'clear', clear: 0.25 },
    vrs: { texture: 13, baseRate: '2x4', combiner: 'max' },
    stencil: { loadOp: 'clear', clear: 17 },
  }));
  assert.equal(u32(bytes, 120), 13);
  assert.equal(u32(bytes, 124), 6);
  assert.equal(u32(bytes, 128), 3);
  assert.ok(Math.abs(f32(bytes, 44) - 0.1) < 1e-6);
  assert.equal(f32(bytes, 116), 0.25);
});

test('composite mode and alpha preservation occupy their exact bits', () => {
  const multiply = encoded((e) => e.compositeToCanvas({
    source: 9, mode: 'multiply', opacity: 0.5, preserveSourceAlpha: true,
  }));
  assert.equal(u32(multiply, 8), 9);
  assert.equal(u32(multiply, 12), 3 | (1 << 8));
  assert.ok(Math.abs(f32(multiply, 16) - 0.5) < 1e-6);
  assert.equal(u32(multiply, 20), 0);
});

test('ReSTIR payloads encode flags and camera data at reflected offsets', () => {
  const di = encoded((e) => e.runRestirDiPass({
    tlas: 1, lightsBuffer: 2, colorOut: 3, lightCount: 9,
    useCanvasDepth: true, resetHistory: true, splitCompare: true,
    invViewProj: Array.from({ length: 16 }, (_, i) => i + 1),
    cameraPos: [1,2,3], ambient: 0.125, exposure: 1.5, bias: 0.03125, splitRatio: 0.375,
  }));
  assert.deepEqual(Array.from({ length: 5 }, (_, i) => u32(di, 8 + i * 4)), [1,2,3,9,7]);
  assert.equal(f32(di, 28), 1);
  assert.equal(f32(di, 88), 16);
  assert.deepEqual([f32(di, 92), f32(di, 96), f32(di, 100)], [1,2,3]);
  assert.deepEqual([f32(di, 104), f32(di, 108), f32(di, 112)], [0.125,1.5,0.03125]);
  assert.ok(Math.abs(f32(di, 116) - 0.375) < 1e-6);
  assert.equal(di.byteLength, 124);

  const gi = encoded((e) => e.runRestirGiPass({
    tlas: 4, colorOut: 5, resetHistory: true, invViewProj: new Float32Array(16),
  }));
  assert.deepEqual([u32(gi, 8), u32(gi, 12), u32(gi, 16), u32(gi, 20)], [4,5,2,0]);
  assert.equal(gi.byteLength, 136);
});

test('CBufferPacker writes DXC offsets for scalar, float3, and matrix', () => {
  const reflection = {
    ok: true,
    shaderHandle: 3,
    inputs: [],
    resources: [],
    cbuffers: [{
      name: 'Params', bindPoint: 0, space: 0, sizeBytes: 80,
      vars: [
        { name: 'scale', startOffset: 0, sizeBytes: 4 },
        { name: 'tintColor', startOffset: 4, sizeBytes: 12 },
        { name: 'm', startOffset: 16, sizeBytes: 64 },
      ],
    }],
  };
  const packer = new CBufferPacker(reflection, { bindPoint: 0 });
  const matrix = new Float32Array(16);
  matrix.set([1,2,3,4, 5,6,7,8, 9,10,11,12, 13,14,15,16]);
  packer.set('scale', 0.8).set('tintColor', [0.2,0.4,0.6]).set('m', matrix);
  const bytes = packer.toUint8Array();
  assert.equal(packer.byteLength, 256);
  assert.ok(Math.abs(f32(bytes, 0) - 0.8) < 1e-6);
  assert.deepEqual([f32(bytes, 4), f32(bytes, 8), f32(bytes, 12)].map((value) => Math.round(value * 10) / 10), [0.2,0.4,0.6]);
  assert.equal(f32(bytes, 16), 1);
  assert.equal(f32(bytes, 76), 16);
  assert.ok(bytes.subarray(80).every((byte) => byte === 0));
  assert.throws(() => packer.set('missing', 1), /Unknown cbuffer variable/);
});

test('CBufferPacker honors reflected scalar types and booleans', () => {
  const vars = [
    { name: 'flags', startOffset: 0, sizeBytes: 4, varType: 'bool', rows: 1, columns: 1, elements: 1 },
    { name: 'signed', startOffset: 4, sizeBytes: 4, varType: 'int', rows: 1, columns: 1, elements: 1 },
    { name: 'unsigned', startOffset: 8, sizeBytes: 4, varType: 'uint', rows: 1, columns: 1, elements: 1 },
    { name: 'mode', startOffset: 12, sizeBytes: 4, varType: 'uint', rows: 1, columns: 1, elements: 1 },
    { name: 'f', startOffset: 16, sizeBytes: 4, varType: 'float', rows: 1, columns: 1, elements: 1 },
    { name: 'v', startOffset: 32, sizeBytes: 12, varType: 'float', rows: 1, columns: 3, elements: 1 },
    { name: 'm', startOffset: 48, sizeBytes: 64, varType: 'float', rows: 4, columns: 4, elements: 1 },
  ];
  const reflection = { ok: true, cbuffers: [{ name: 'Mixed', bindPoint: 0, sizeBytes: 112, vars }] };
  const packer = new CBufferPacker(reflection, { bindPoint: 0 });
  packer.set('flags', true).set('signed', -17).set('unsigned', 0x80000000)
    .set('mode', [7]).set('f', 1.5).set('v', [2, 3, 4])
    .set('m', Array.from({ length: 16 }, (_, i) => i + 0.25));
  const bytes = packer.toUint8Array();
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint32(0, true), 1);
  assert.equal(view.getInt32(4, true), -17);
  assert.equal(view.getUint32(8, true), 0x80000000);
  assert.equal(view.getUint32(12, true), 7);
  assert.equal(view.getFloat32(16, true), 1.5);
  assert.deepEqual([0, 1, 2].map((i) => view.getFloat32(32 + i * 4, true)), [2, 3, 4]);
  assert.equal(view.getFloat32(48, true), 0.25);
  assert.equal(view.getFloat32(108, true), 15.25);
});
