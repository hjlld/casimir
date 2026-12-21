import test from 'node:test';
import assert from 'node:assert/strict';
import { HLSLMaterial } from '@casimir-gpu/three';

test('HLSLMaterial merges and packs vertex and fragment cbuffer variables', async () => {
  let shader = 0, uniformWrite = null;
  const diagnostics = new Map(), reflections = new Map();
  const device = {
    isNative: true,
    createShaderModule({ target }) {
      const handle = ++shader, fragment = target === 'ps_6_6';
      diagnostics.set(handle, { ok: true, shaderHandle: handle, message: '' });
      reflections.set(handle, { ok: true, inputs: [], resources: [], cbuffers: [{
        name: 'Params', bindPoint: 0, sizeBytes: fragment ? 112 : 96,
        vars: fragment
          ? [{ name: 'depthIndex', startOffset: 96, sizeBytes: 4, varType: 'uint' }]
          : [{ name: 'viewProj', startOffset: 0, sizeBytes: 64, varType: 'float', rows: 4, columns: 4 }],
      }] });
      return { handle };
    },
    getLastShaderDiag(item) { return diagnostics.get(item.handle); },
    getShaderReflection(item) { return reflections.get(item.handle); },
    createBuffer() { return { handle: 70 }; },
    writeBuffer(_buffer, _offset, bytes) { uniformWrite = bytes.slice(); return true; },
    createGraphicsPipeline() { return { handle: 71 }; },
    destroy() { return true; },
    getLastError() { return { seq: 0, message: '' }; },
  };
  const values = Array.from({ length: 16 }, (_, index) => index + 1);
  const material = new HLSLMaterial({
    vertexSource: 'float4 VSMain() : SV_POSITION { return 0; }',
    fragmentSource: 'float4 PSMain() : SV_TARGET { return 1; }',
    uniforms: { viewProj: values, depthIndex: 7 },
  });
  await material.compile(device);
  const view = new DataView(uniformWrite.buffer, uniformWrite.byteOffset, uniformWrite.byteLength);
  for (let index = 0; index < values.length; index++) assert.equal(view.getFloat32(index * 4, true), values[index]);
  assert.equal(view.getUint32(96, true), 7);
  material.dispose();
});
