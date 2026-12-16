import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CustomShaderBridge,
  extractVertexOutputVaryingsMarker,
  stripInactivePreprocessorBranches,
} from '../packages/three/custom_shader_bridge.mjs';

test('vertex varying extraction follows the active macro branch', () => {
  const source = [
    '#version 300 es',
    '#define USE_FOG 1',
    '#define FEATURE_LEVEL 2',
    '#define USE_LOGDEPTHBUF',
    '#undef USE_LOGDEPTHBUF',
    '#ifdef USE_SHADOWMAP',
    'out highp vec4 vDirectionalShadowCoord[2];',
    '#endif',
    '#ifdef USE_FOG',
    'out highp vec3 vFog;',
    '#else',
    'out highp vec3 vUnfogged;',
    '#endif',
    '#if defined(USE_LOGDEPTHBUF) || defined(UNKNOWN)',
    'out float vLogDepth;',
    '#elif FEATURE_LEVEL >= 2',
    'out vec2 vDerivedUv;',
    '#else',
    'out float vFallback;',
    '#endif',
    'out vec4 vMaterial[ 3 ];',
    'void main() { gl_Position = vec4(0.0); }',
  ].join('\n');
  const marker = extractVertexOutputVaryingsMarker(source);
  assert.equal(
    marker,
    '// @@CASIMIR_VS_VARYINGS:float3:vFog,float2:vDerivedUv,float4:vMaterial[3]@@\n',
  );
  assert.doesNotMatch(marker, /Shadow|Unfogged|LogDepth|Fallback/);
});

test('nested conditions honor defined, negation, conjunction, and elif', () => {
  const source = [
    '#define A 1',
    '#define C 4',
    '#if defined(A) && !defined(B)',
    '  #if C == 3',
    '  out vec2 vWrong;',
    '  #elif C == 4 && (A || B)',
    '  out vec2 vRight;',
    '  #else',
    '  out vec2 vAlsoWrong;',
    '  #endif',
    '#else',
    '  #if C > 0',
    '  out vec2 vInactiveOuter;',
    '  #endif',
    '#endif',
    'void main() {}',
  ].join('\n');
  const active = stripInactivePreprocessorBranches(source);
  assert.match(active, /vRight/);
  assert.doesNotMatch(active, /vWrong|vAlsoWrong|vInactiveOuter/);
  assert.equal(
    extractVertexOutputVaryingsMarker(source),
    '// @@CASIMIR_VS_VARYINGS:float2:vRight@@\n',
  );
});

test('comma-separated and array varyings are all preserved', () => {
  const marker = extractVertexOutputVaryingsMarker([
    'out highp vec3 vNormal, vTangent;',
    'out vec4 vShadowCoord[2];',
    'void main() {}',
  ].join('\n'));
  assert.equal(
    marker,
    '// @@CASIMIR_VS_VARYINGS:float3:vNormal,float3:vTangent,float4:vShadowCoord[2]@@\n',
  );
});

test('uv and uv1 resolve to distinct attribute semantics', () => {
  let nextHandle = 1;
  const bridge = new CustomShaderBridge({
    createBuffer() {
      return { handle: nextHandle++ };
    },
    writeBuffer() {
      return true;
    },
  });
  const attributes = {
    position: { array: new Float32Array(9), itemSize: 3, count: 3 },
    uv: { array: new Float32Array(6), itemSize: 2, count: 3 },
    uv1: { array: new Float32Array(6), itemSize: 2, count: 3 },
  };
  const geometry = {
    attributes,
    version: 1,
    getAttribute(name) {
      return attributes[name] ?? null;
    },
  };
  const result = bridge._ensureGeometry(
    geometry,
    {
      sourceLang: 'glsl-es-300',
      vertex: [
        'layout(location=0) in vec3 position;',
        'layout(location=1) in vec2 uv;',
        'layout(location=2) in vec2 uv1;',
      ].join('\n'),
    },
    {
      inputs: [
        { semanticName: 'POSITION', semanticIndex: 0 },
        { semanticName: 'TEXCOORD', semanticIndex: 0 },
        { semanticName: 'CU_ATTR_uv1', semanticIndex: 0 },
      ],
    },
  );
  assert.ok(result);
  assert.equal(result.streams.length, 3);
});
