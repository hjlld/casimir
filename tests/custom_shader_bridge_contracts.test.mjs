import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CustomShaderBridge,
  captureThreeShader,
  normalizeThreeShader,
} from '../packages/three/custom_shader_bridge.mjs';
import { CasimirD3D12Renderer } from '../packages/three/casimir_d3d12_renderer.mjs';

function geometryWithAttributes(attributes) {
  return {
    attributes,
    version: 1,
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
  };
}

test('custom shader input slots stay compact around system-value inputs', () => {
  let nextHandle = 1;
  const bridge = new CustomShaderBridge({
    createBuffer() {
      return { handle: nextHandle++ };
    },
    writeBuffer() {
      return true;
    },
  });
  const geometry = geometryWithAttributes({
    position: { array: new Float32Array(9), itemSize: 3, count: 3 },
    normal: { array: new Float32Array(9), itemSize: 3, count: 3 },
    uv: { array: new Float32Array(6), itemSize: 2, count: 3 },
  });
  const normalized = {
    sourceLang: 'glsl',
    vertex: [
      'in vec3 position;',
      'in vec3 normal;',
      'in vec2 uv;',
    ].join('\n'),
  };
  for (const inputs of [
    [
      { semanticName: 'SV_VertexID' },
      { semanticName: 'POSITION' },
      { semanticName: 'NORMAL' },
      { semanticName: 'TEXCOORD' },
    ],
    [
      { semanticName: 'POSITION' },
      { semanticName: 'SV_InstanceID' },
      { semanticName: 'NORMAL' },
      { semanticName: 'TEXCOORD' },
    ],
  ]) {
    const result = bridge._ensureGeometry(
      geometry,
      normalized,
      { inputs },
    );
    assert.ok(result);
    assert.deepEqual(
      result.streams.map((stream) => stream.inputSlot),
      result.streams.map((_, index) => index),
    );
    assert.equal(result.streams.length, 3);
  }
});

test('captured shaders prefer live material uniforms and retain injected keys', () => {
  const liveTexture = { isTexture: true, name: 'current-frame' };
  const frozenTexture = { isTexture: true, name: 'frozen-frame' };
  const material = {
    isShaderMaterial: true,
    type: 'ShaderMaterial',
    uniforms: { tDiffuse: { value: liveTexture } },
    defines: { FROZEN_DEFINE: 2 },
  };
  const properties = {
    currentProgram: {
      vertexShader: { stage: 'vertex' },
      fragmentShader: { stage: 'fragment' },
    },
    uniforms: {
      tDiffuse: { value: frozenTexture },
      injectedOnly: { value: 7 },
    },
  };
  const sourceRenderer = {
    isWebGLRenderer: true,
    properties: { get: () => properties },
    getContext: () => ({
      getShaderSource(shader) {
        return [
          '#version 300 es',
          shader.stage === 'vertex'
            ? 'in vec3 position; void main(){gl_Position=vec4(position,1.0);}'
            : 'out vec4 color; void main(){color=vec4(1.0);}',
        ].join('\n');
      },
    }),
  };
  const captured = captureThreeShader(
    material,
    null,
    sourceRenderer,
    sourceRenderer,
  );
  assert.equal(captured.uniforms.tDiffuse.value, liveTexture);
  assert.equal(captured.uniforms.injectedOnly.value, 7);

  const normalized = normalizeThreeShader(material, {
    sourceRenderer,
  });
  assert.equal(
    normalized.vertex.match(/^[ \t]*#define[ \t]+FROZEN_DEFINE\b/gm)?.length
      ?? 0,
    0,
  );
});

test('indirect argument expansion replaces every live and replay transient slot', () => {
  let nextHandle = 1;
  const destroyed = [];
  const renderer = Object.create(CasimirD3D12Renderer.prototype);
  Object.assign(renderer, {
    _gpu: {
      createBuffer() {
        return { handle: nextHandle++ };
      },
      getDescriptorIndex(buffer, view) {
        return buffer.handle * 2 + (view === 'uav' ? 1 : 0);
      },
      destroy(buffer) {
        destroyed.push(buffer.handle);
      },
    },
    _visibleArgsCapacity: 65_535,
    _dynamicVisibleArgsCapacity: 0,
    _passTransientSlots: [],
    _baseTransientSlot: null,
    _activeTransientSlot: null,
    _frameUniformBuffer: null,
    _frameSrv: 0,
    _indirectCountBuffer: null,
    _dynamicFrameUniformBuffer: null,
    _dynamicFrameSrv: 0,
  });
  for (const prefix of ['', 'Double', 'Transparent', 'Decal', 'Wireframe']) {
    renderer[`_visible${prefix}ArgsBuffer`] = { handle: nextHandle++ };
    renderer[`_visible${prefix}ArgsSrv`] = 1;
    renderer[`_visible${prefix}ArgsUav`] = 2;
  }
  renderer._baseTransientSlot = renderer._captureTransientSlot();
  renderer._ensureDynamicVisibleArgsCapacity(1);
  renderer._activateTransientSlot(
    renderer._ensurePassTransientSlot(1, true),
  );
  renderer._ensureDynamicVisibleArgsCapacity(70_000);
  renderer._ensureVisibleArgsCapacity(70_000);

  assert.equal(renderer._visibleArgsCapacity, 131_072);
  assert.equal(renderer._dynamicVisibleArgsCapacity, 131_072);
  assert.equal(destroyed.length, new Set(destroyed).size);
  for (const slot of [
    renderer._baseTransientSlot,
    renderer._passTransientSlots[1],
  ]) {
    assert.equal(slot.args.length, 5);
    assert.equal(slot.dynamicArgs.length, 5);
    assert.ok(slot.args.every((entry) => !destroyed.includes(entry.buffer.handle)));
    assert.ok(slot.dynamicArgs.every((entry) =>
      !destroyed.includes(entry.buffer.handle)));
  }
  assert.equal(
    renderer._visibleArgsBuffer,
    renderer._activeTransientSlot.args[0].buffer,
  );
  assert.equal(
    renderer._dynamicVisibleArgsBuffer,
    renderer._activeTransientSlot.dynamicArgs[0].buffer,
  );
});
