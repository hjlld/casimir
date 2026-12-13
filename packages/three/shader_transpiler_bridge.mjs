const MAX_SOURCE_BYTES = 262144;
const MAX_LOOP_DEPTH = 32;
const SECURITY_POLICY_VERSION = 1;

export const SHADER_TRANSPILER_SECURITY = Object.freeze({
  validateSyntaxAndTypes: true,
  enforceRobustBoundsClamping: true,
  rejectUnsafeExtensions: true,
  maxSourceBytes: MAX_SOURCE_BYTES,
  maxLoopDepth: MAX_LOOP_DEPTH,
});

function utf8Bytes(value) {
  return new TextEncoder().encode(String(value ?? '')).byteLength;
}

function normalizeStage(value) {
  if (value === 'vertex') return 'vertex';
  if (value === 'fragment' || value === 'pixel') return 'fragment';
  return 'compute';
}

function normalizeSourceLang(value) {
  return value === 'wgsl' ? 'wgsl' : 'glsl-es-300';
}

export function normalizeShaderSecurityOptions(value = {}) {
  const options = {
    ...SHADER_TRANSPILER_SECURITY,
    ...(value && typeof value === 'object' ? value : {}),
  };
  const errors = [];
  if (options.validateSyntaxAndTypes !== true) {
    errors.push('validateSyntaxAndTypes cannot be disabled');
  }
  if (options.enforceRobustBoundsClamping !== true) {
    errors.push('enforceRobustBoundsClamping cannot be disabled');
  }
  if (options.rejectUnsafeExtensions !== true) {
    errors.push('rejectUnsafeExtensions cannot be disabled');
  }
  const maxSourceBytes = Math.trunc(Number(options.maxSourceBytes));
  const maxLoopDepth = Math.trunc(Number(options.maxLoopDepth));
  if (!(maxSourceBytes > 0 && maxSourceBytes <= MAX_SOURCE_BYTES)) {
    errors.push('maxSourceBytes must be in [1, 262144]');
  }
  if (!(maxLoopDepth > 0 && maxLoopDepth <= MAX_LOOP_DEPTH)) {
    errors.push('maxLoopDepth must be in [1, 32]');
  }
  return Object.freeze({
    validateSyntaxAndTypes: true,
    enforceRobustBoundsClamping: true,
    rejectUnsafeExtensions: true,
    maxSourceBytes,
    maxLoopDepth,
    errors: Object.freeze(errors),
  });
}

function uniformBindings(uniforms) {
  if (!uniforms || typeof uniforms !== 'object') return [];
  return Object.entries(uniforms).slice(0, 256).map(([name, binding]) => {
    const value = binding?.value ?? binding;
    const data = value?.image ?? value?.data ?? value?.array ?? value;
    return {
      name,
      kind: String(
        value?.constructor?.name || binding?.type || typeof value || 'unknown',
      ),
      arrayLength: Number(data?.length || 0),
      texture: value?.isTexture === true,
    };
  });
}

function makeProgram(material, materialKind, stage, source, uniforms = {}) {
  const normalizedStage = normalizeStage(stage);
  return {
    material,
    materialKind,
    sourceLang: 'glsl-es-300',
    stage: normalizedStage,
    entryPoint: 'main',
    source: String(source || ''),
    uniforms: uniformBindings(uniforms),
    sourceBytes: utf8Bytes(source),
  };
}

function extractWgslSource(node) {
  if (!node || (typeof node !== 'object' && typeof node !== 'function')) {
    return '';
  }
  for (const candidate of [
    node.wgsl,
    node.computeWGSL,
    node.userData?.casimirWGSL,
    node.userData?.wgsl,
    node.computeNode?.wgsl,
    node.node?.wgsl,
    node.wgslFn?.source,
    node.userData?.wgslFnResult,
  ]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate;
  }
  return '';
}

export function extractThreeShaderProgram(material, options = {}) {
  const diagnostics = [];
  if (!material || typeof material !== 'object') {
    return {
      detected: false,
      programs: [],
      diagnostics: ['material is not an object'],
    };
  }
  const programs = [];
  const isShader =
    material.isShaderMaterial === true ||
    material.isRawShaderMaterial === true ||
    material.type === 'ShaderMaterial' ||
    material.type === 'RawShaderMaterial';
  if (isShader) {
    let shader = {
      vertexShader: String(material.vertexShader || ''),
      fragmentShader: String(material.fragmentShader || ''),
      uniforms: material.uniforms || {},
      defines: material.defines || {},
      extensions: material.extensions || {},
    };
    if (typeof material.onBeforeCompile === 'function') {
      if (options.expandOnBeforeCompile === false) {
        diagnostics.push('onBeforeCompile expansion deferred');
      } else {
        try {
          const expanded = material.onBeforeCompile(
            shader,
            options.renderer ?? null,
          );
          if (expanded && typeof expanded === 'object') shader = expanded;
        } catch (error) {
          diagnostics.push(
            `onBeforeCompile failed: ${String(error?.message || error)}`,
          );
        }
      }
    }
    if (shader.vertexShader) {
      programs.push(makeProgram(
        material,
        material.isRawShaderMaterial === true
          ? 'RawShaderMaterial'
          : 'ShaderMaterial',
        'vertex',
        shader.vertexShader,
        shader.uniforms,
      ));
    }
    if (shader.fragmentShader) {
      programs.push(makeProgram(
        material,
        material.isRawShaderMaterial === true
          ? 'RawShaderMaterial'
          : 'ShaderMaterial',
        'fragment',
        shader.fragmentShader,
        shader.uniforms,
      ));
    }
  }

  const computeCandidates = [
    material.computeNode,
    material.userData?.computeNode,
    material.userData?.casimirComputeNode,
    material.isComputeNode === true ? material : null,
  ].filter(Boolean);
  for (const candidate of computeCandidates) {
    const source = extractWgslSource(candidate);
    if (!source) continue;
    programs.push({
      ...makeProgram(
        material,
        'ComputeNode',
        'compute',
        source,
        candidate.uniforms,
      ),
      sourceLang: 'wgsl',
      computeNode: candidate,
    });
    break;
  }

  if (programs.length === 0) {
    diagnostics.push('no ShaderMaterial RAW/GLSL or ComputeNode WGSL source found');
  }
  return {
    detected: programs.length > 0,
    programs,
    diagnostics,
  };
}

async function sha256Hex(bytes) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto SHA-256 is unavailable');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function unwrapHandle(resource) {
  return Number(resource?.handle ?? resource ?? 0) >>> 0;
}

export class ShaderTranspilerBridge {
  constructor(gpuDevice, options = {}) {
    this.gpu = gpuDevice;
    this.renderer = options.renderer ?? null;
    this._cache = new Map();
    this._materialPrograms = new WeakMap();
    this._diagnostics = [];
  }

  get diagnostics() {
    return this._diagnostics.slice();
  }

  _record(diagnostic) {
    this._diagnostics.push(Object.freeze(diagnostic));
    if (this._diagnostics.length > 512) this._diagnostics.shift();
  }

  async submit(request) {
    const startedAt = performance.now();
    const source = String(request?.source ?? '');
    const security = normalizeShaderSecurityOptions(request?.security);
    if (security.errors.length > 0) {
      const diagnostic = {
        ok: false,
        status: 'security-rejected',
        backendUsed: 'none',
        cacheHit: false,
        boundsClamped: false,
        elapsedUs: Math.round((performance.now() - startedAt) * 1000),
        message: security.errors.join('; '),
      };
      this._record(diagnostic);
      return Object.freeze({ ok: false, shader: null, diagnostics: diagnostic });
    }
    if (!source.trim()) {
      const diagnostic = {
        ok: false,
        status: 'invalid-argument',
        backendUsed: 'none',
        cacheHit: false,
        boundsClamped: false,
        elapsedUs: Math.round((performance.now() - startedAt) * 1000),
        message: 'shader source is empty',
      };
      this._record(diagnostic);
      return Object.freeze({ ok: false, shader: null, diagnostics: diagnostic });
    }
    if (utf8Bytes(source) > security.maxSourceBytes) {
      const diagnostic = {
        ok: false,
        status: 'source-too-large',
        backendUsed: 'none',
        cacheHit: false,
        boundsClamped: false,
        elapsedUs: Math.round((performance.now() - startedAt) * 1000),
        message: `source exceeds ${security.maxSourceBytes} bytes`,
      };
      this._record(diagnostic);
      return Object.freeze({ ok: false, shader: null, diagnostics: diagnostic });
    }
    if (!this.gpu?.isNative || typeof this.gpu.createShaderModule !== 'function') {
      const diagnostic = {
        ok: false,
        status: 'native-transpiler-unavailable',
        backendUsed: 'safe-browser-fallback',
        cacheHit: false,
        boundsClamped: true,
        elapsedUs: Math.round((performance.now() - startedAt) * 1000),
        message: 'native D3D12 transpiler bridge is unavailable; caller may use browser renderer',
      };
      this._record(diagnostic);
      return Object.freeze({
        ok: false,
        shader: null,
        fallback: 'browser-renderer',
        diagnostics: diagnostic,
      });
    }
    if (request?.targetLang && request.targetLang !== 'hlsl-sm66') {
      const diagnostic = {
        ok: false,
        status: 'unsupported-target',
        backendUsed: 'none',
        cacheHit: false,
        boundsClamped: false,
        elapsedUs: Math.round((performance.now() - startedAt) * 1000),
        message: 'F4 native bridge currently emits HLSL SM 6.6',
      };
      this._record(diagnostic);
      return Object.freeze({ ok: false, shader: null, diagnostics: diagnostic });
    }

    const sourceLang = normalizeSourceLang(request?.sourceLang);
    const stage = normalizeStage(request?.stage);
    const entryPoint = String(request?.entryPoint || 'main').slice(0, 63);
    const sourceSha256 = await sha256Hex(new TextEncoder().encode(source));
    const cacheKey = [
      sourceSha256,
      sourceLang,
      'hlsl-sm66',
      stage,
      entryPoint,
      SECURITY_POLICY_VERSION,
    ].join(':');
    const cached = this._cache.get(cacheKey);
    if (cached) {
      const diagnostic = {
        ...cached.diagnostics,
        cacheHit: true,
        backendUsed: `${cached.diagnostics.backendUsed}-frontend-hit`,
        elapsedUs: Math.round((performance.now() - startedAt) * 1000),
      };
      return Object.freeze({
        ok: true,
        shader: cached.shader,
        frontendCacheHit: true,
        diagnostics: Object.freeze(diagnostic),
      });
    }

    const shader = this.gpu.createShaderModule({
      source,
      sourceLang,
      targetLang: 'hlsl-sm66',
      stage,
      entryPoint,
      security: {
        validateSyntaxAndTypes: true,
        enforceRobustBoundsClamping: true,
        rejectUnsafeExtensions: true,
        maxSourceBytes: security.maxSourceBytes,
        maxLoopDepth: security.maxLoopDepth,
      },
    });
    const handle = unwrapHandle(shader);
    const diagnostic = {
      ok: handle !== 0,
      status: handle ? 'native-transpile-queued' : 'native-submit-rejected',
      backendUsed: 'native-ic-shader-transpiler',
      cacheHit: false,
      boundsClamped: true,
      sourceSha256,
      cacheKey,
      elapsedUs: Math.round((performance.now() - startedAt) * 1000),
      message: handle
        ? 'transpile/create-shader command queued in the sandboxed GPU process'
        : String(this.gpu.getLastError?.()?.message || 'createShaderModule rejected request'),
    };
    const result = Object.freeze({
      ok: diagnostic.ok,
      shader: diagnostic.ok ? shader : null,
      diagnostics: Object.freeze(diagnostic),
    });
    if (diagnostic.ok) this._cache.set(cacheKey, result);
    this._record(diagnostic);
    return result;
  }

  async submitMaterial(material, options = {}) {
    const extracted = extractThreeShaderProgram(material, {
      ...options,
      renderer: options.renderer ?? this.renderer,
    });
    if (!extracted.detected) {
      this._record({
        ok: false,
        status: 'unsupported-source',
        backendUsed: 'none',
        cacheHit: false,
        boundsClamped: false,
        elapsedUs: 0,
        message: extracted.diagnostics.join('; '),
      });
      return Object.freeze({
        ok: false,
        programs: Object.freeze([]),
        diagnostics: extracted.diagnostics,
      });
    }
    const results = [];
    for (const program of extracted.programs) {
      results.push(await this.submit(program));
    }
    const materialResult = Object.freeze({
      ok: results.every((result) => result.ok),
      programs: Object.freeze(results),
      diagnostics: Object.freeze([...extracted.diagnostics]),
    });
    this._materialPrograms.set(material, materialResult);
    return materialResult;
  }

  getMaterialPrograms(material) {
    return this._materialPrograms.get(material) ?? null;
  }
}

export function createShaderTranspilerBridge(gpuDevice, options = {}) {
  return new ShaderTranspilerBridge(gpuDevice, options);
}
