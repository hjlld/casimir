import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GLSLCompat, SHADER_TRANSPILER_SECURITY, expandGLSLChunks,
  normalizeShaderSecurityOptions,
} from '../packages/three/addons/compat/GLSLCompat.mjs';

test('GLSLCompat expands local and custom chunks and literal defines', () => {
  const source = `
#define GAIN (BASE * 2.0)
#include <common>
#include <uv_pars_vertex>
out vec2 value;
void main() { value = uv * GAIN; gl_Position = vec4(saturatevec); }`;
  const expanded = expandGLSLChunks(source, {
    chunks: { custom: 'const float CUSTOM = 4.0;' },
    defines: { BASE: '2.0', ENABLED: true },
  });
  assert.match(expanded, /#define BASE 2\.0/);
  assert.match(expanded, /#define ENABLED 1/);
  assert.match(expanded, /#define PI 3\.14159/);
  assert.doesNotMatch(expanded, /#include/);
  assert.match(expanded, /\(2\.0\) \* 2\.0/);
});

test('GLSLCompat rejects include cycles and malformed define names', () => {
  assert.throws(() => expandGLSLChunks('#include <a>', { chunks: { a: '#include <b>', b: '#include <a>' } }),
    /include cycle/);
  assert.throws(() => expandGLSLChunks('', { defines: { 'bad-name': 1 } }), /Invalid GLSL define/);
});

test('GLSLCompat security normalization is strict and deterministic', () => {
  assert.deepEqual(normalizeShaderSecurityOptions().errors, []);
  const invalid = normalizeShaderSecurityOptions({
    rejectUnsafeExtensions: false,
    maxSourceBytes: SHADER_TRANSPILER_SECURITY.maxSourceBytes + 1,
    maxLoopDepth: 0,
  });
  assert.equal(invalid.errors.length, 3);
  assert.match(invalid.errors.join(' '), /rejectUnsafeExtensions/);
  assert.match(invalid.errors.join(' '), /maxSourceBytes/);
  assert.match(invalid.errors.join(' '), /maxLoopDepth/);
});

function nativeDevice() {
  return {
    isNative: true,
    createShaderModule(value) { return { handle: 17, value }; },
    async waitForShader() {
      return {
        diagnostic: { ok: true, errorCount: 0 },
        reflection: { ok: true, shaderHandle: 17, inputs: [], cbuffers: [], resources: [] },
      };
    },
    getLastShaderDiag() { return { ok: true }; },
    getShaderReflection() { return null; },
    getLastError() { return { seq: 0, message: '' }; },
  };
}

test('GLSLCompat submits translated requests and caches successful SHA-256 keys', async () => {
  const compat = new GLSLCompat(nativeDevice());
  const request = {
    source: '#include <common>\nvoid main() { gl_Position = vec4(PI); }',
    sourceLang: 'glsl', stage: 'vertex',
  };
  const first = await compat.transpileShader(request);
  const second = await compat.transpileShader(request);
  assert.equal(first.ok, true);
  assert.equal(first.diagnostics.backendUsed, 'native-shader-transpiler-dxc');
  assert.equal(second.diagnostics.cacheHit, true);
  assert.equal(await compat.cacheSize, 1);
});

test('GLSLCompat rejects unsafe extensions, deep loops, and oversized source', async () => {
  const compat = new GLSLCompat(nativeDevice());
  const extension = await compat.transpileShader({
    source: '#extension GL_EXT_color_buffer_float : enable\nvoid main(){}',
    stage: 'fragment',
  });
  assert.equal(extension.ok, false);
  assert.equal(extension.diagnostics.status, 'unsafe-extension-rejected');

  const loops = await compat.transpileShader({
    source: 'void main(){for(;;){for(;;){for(;;){}}}}',
    stage: 'vertex', security: { maxLoopDepth: 2 },
  });
  assert.equal(loops.ok, false);
  assert.equal(loops.diagnostics.status, 'loop-depth-exceeded');

  const large = await compat.transpileShader({
    source: `void main(){${' '.repeat(200)}}`,
    stage: 'vertex', security: { maxSourceBytes: 64 },
  });
  assert.equal(large.ok, false);
  assert.equal(large.diagnostics.status, 'source-too-large');
});
