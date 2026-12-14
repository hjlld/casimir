const GLSL_VERSION_PATTERN = /^\s*#version[^\n]*(?:\n|$)/gm;

const STANDARD_UNIFORMS = Object.freeze({
  modelMatrix: 'mat4',
  modelViewMatrix: 'mat4',
  projectionMatrix: 'mat4',
  viewMatrix: 'mat4',
  normalMatrix: 'mat3',
  cameraPosition: 'vec3',
  toneMappingExposure: 'float',
});

const STANDARD_ATTRIBUTES = Object.freeze({
  position: 'vec3',
  normal: 'vec3',
  uv: 'vec2',
  uv1: 'vec2',
  uv2: 'vec2',
  uv3: 'vec2',
  color: 'vec4',
  tangent: 'vec4',
});

function referenced(source, name) {
  return new RegExp(`\\b${name}\\b`).test(source);
}

function replaceIdentifier(source, from, to) {
  return String(source).replace(new RegExp(`\\b${from}\\b`, 'g'), to);
}

function wrapMain(source, stage, fragmentOutVar = 'cu_fragColor') {
  const mainPattern = /\bvoid\s+main\s*\(\s*(?:void\s*)?\)\s*\{/;
  const match = mainPattern.exec(source);
  if (!match) return null;
  const renamed = `${source.slice(0, match.index)}void cu_user_main() {${source.slice(
    match.index + match[0].length,
  )}`;
  if (stage === 'vertex') {
    return `${renamed}
void main() {
  cu_user_main();
  gl_Position.z = 0.5 * (gl_Position.w - gl_Position.z);
}
`;
  }
  // Convert display-referred sRGB output from WebGL custom shaders into linear
  // HDR for Casimir's rgba16float _compositeOut (which postOutput sRGB-encodes).
  return `${renamed}
void main() {
  cu_user_main();
  ${fragmentOutVar}.rgb = pow(max(${fragmentOutVar}.rgb, vec3(0.0)), vec3(2.2));
}
`;
}

export function expandShaderChunks(source, chunks, stack = []) {
  return String(source ?? '').replace(
    /^[ \t]*#include[ \t]+<([^>]+)>[ \t]*$/gm,
    (whole, name) => {
      if (!chunks || typeof chunks[name] !== 'string') return whole;
      if (stack.includes(name)) {
        throw new Error(`Recursive Three.js shader chunk: ${[...stack, name].join(' -> ')}`);
      }
      return expandShaderChunks(chunks[name], chunks, [...stack, name]);
    },
  );
}

function declarationsForStage(stage, raw, source) {
  if (raw) return '';
  const declarations = [];
  for (const [name, type] of Object.entries(STANDARD_UNIFORMS)) {
    const declared = new RegExp(
      `\\buniform\\s+[A-Za-z_]\\w*(?:\\s*\\[[^\\]]+\\])?\\s+${name}\\b`,
    ).test(source);
    if (referenced(source, name) && !declared) {
      declarations.push(`uniform ${type} ${name};`);
    }
  }
  if (stage === 'vertex') {
    for (const [name, type] of Object.entries(STANDARD_ATTRIBUTES)) {
      const declared = new RegExp(
        `\\b(?:attribute|in)\\s+[A-Za-z_]\\w*\\s+${name}\\b`,
      ).test(source);
      if (referenced(source, name) && !declared) {
        declarations.push(`in ${type} ${name};`);
      }
    }
  }
  return declarations.join('\n');
}

export function normalizeGlslEs300(source, options = {}) {
  const stage = options.stage === 'vertex' ? 'vertex' : 'fragment';
  const raw = options.raw === true;
  const chunks = options.chunks ?? null;
  const sourceText = String(source ?? '');
  const already300 = /^\s*#version\s+300\s+es\b/m.test(sourceText);
  if (already300) {
    let body300 = sourceText.replace(GLSL_VERSION_PATTERN, '');
    // Strip WebGL extension directives unsupported by strict ANGLE ES3 HLSL mode.
    body300 = body300.replace(/^\s*#extension[^\n]*(?:\n|$)/gm, '');
    // Detect Three.js's declared fragment output variable (usually pc_fragColor).
    let outVar = 'pc_fragColor';
    if (stage === 'fragment') {
      const outMatch = /\blayout\s*\(\s*location\s*=\s*0\s*\)\s*out\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+([A-Za-z_]\w*)\s*;/.exec(body300) ||
        /\bout\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+([A-Za-z_]\w*)\s*;/.exec(body300);
      if (outMatch) outVar = outMatch[1];
    }
    const wrapped300 = wrapMain(body300, stage, outVar);
    if (!wrapped300) {
      throw new Error(`GLSL ${stage} shader has no void main() entry point`);
    }
    return `#version 300 es\n${wrapped300}\n`;
  }
  let body = expandShaderChunks(sourceText, chunks);
  body = body.replace(GLSL_VERSION_PATTERN, '');
  const defines = Object.entries(options.defines ?? {})
    .filter(([name]) => /^[A-Za-z_]\w*$/.test(name))
    .map(([name, value]) => `#define ${name} ${value === true ? 1 : value}`)
    .join('\n');
  const declarations = declarationsForStage(stage, raw, body);

  body = replaceIdentifier(body, 'attribute', 'in');
  body = replaceIdentifier(body, 'varying', stage === 'vertex' ? 'out' : 'in');
  body = replaceIdentifier(body, 'texture2D', 'texture');
  body = replaceIdentifier(body, 'textureCube', 'texture');
  body = replaceIdentifier(body, 'texture2DProj', 'textureProj');
  body = body.replace(/\bgl_FragData\s*\[\s*0\s*\]/g, 'cu_fragColor');
  body = replaceIdentifier(body, 'gl_FragColor', 'cu_fragColor');

  const fragmentOutput = stage === 'fragment'
    ? 'layout(location=0) out vec4 cu_fragColor;'
    : '';
  const wrapped = wrapMain(body, stage, 'cu_fragColor');
  if (!wrapped) {
    throw new Error(`GLSL ${stage} shader has no void main() entry point`);
  }
  return [
    '#version 300 es',
    'precision highp float;',
    'precision highp int;',
    defines,
    declarations,
    fragmentOutput,
    wrapped,
  ].filter(Boolean).join('\n') + '\n';
}

function shaderLibraryForMaterial(material, THREE) {
  const type = String(material?.type || '');
  if (type === 'MeshNormalMaterial') return 'normal';
  if (type === 'MeshStandardMaterial' ||
      type === 'MeshPhysicalMaterial') return 'physical';
  const shortName = type.replace(/^Mesh/, '').replace(/Material$/, '')
    .replace(/^./, (letter) => letter.toLowerCase());
  return THREE?.ShaderLib?.[shortName] ? shortName : null;
}

function cloneUniforms(uniforms) {
  const result = {};
  for (const [name, binding] of Object.entries(uniforms ?? {})) {
    result[name] = binding && typeof binding === 'object'
      ? { ...binding }
      : { value: binding };
  }
  return result;
}

export function installOnBeforeCompileCapture(material) {
  if (!material || typeof material.onBeforeCompile !== 'function') {
    return false;
  }
  const current = material.onBeforeCompile;
  if (current.__casimirCaptureWrapper === true) return true;
  const wrapper = function casimirOnBeforeCompileCapture(shader, renderer) {
    const result = current.call(this, shader, renderer);
    try {
      material.userData ||= {};
      material.userData.__casimirCompiledShader = {
        vertexShader: String(shader?.vertexShader || ''),
        fragmentShader: String(shader?.fragmentShader || ''),
        uniforms: shader?.uniforms || {},
        defines: shader?.defines || material.defines || {},
      };
    } catch {}
    return result;
  };
  wrapper.__casimirCaptureWrapper = true;
  wrapper.__casimirOriginalOnBeforeCompile = current;
  material.onBeforeCompile = wrapper;
  return true;
}

function extractCompiledWebGlProgramSource(material, sourceRenderer) {
  const gl = sourceRenderer?.getContext?.();
  const programs = sourceRenderer?.info?.programs;
  if (!gl || typeof gl.getShaderSource !== 'function' || !Array.isArray(programs) || programs.length === 0) {
    return null;
  }
  const customKey = typeof material?.customProgramCacheKey === 'function'
    ? String(material.customProgramCacheKey() || '')
    : '';
  const matType = String(material?.type || '');
  const matName = String(material?.name || '');
  const rawFragSnippet = typeof material?.fragmentShader === 'string' && material.fragmentShader.length > 24
    ? material.fragmentShader.trim().split('\n').map((l) => l.trim()).find((l) => l.length > 16 && !l.startsWith('//') && !l.startsWith('#')) || ''
    : '';

  let best = null;
  let bestScore = -1;
  for (const program of programs) {
    if (!program?.vertexShader || !program?.fragmentShader) continue;
    const vs = gl.getShaderSource(program.vertexShader);
    const fs = gl.getShaderSource(program.fragmentShader);
    if (!vs || !fs) continue;
    let score = 0;
    const pName = String(program.name || '');
    const pKey = String(program.cacheKey || '');
    if (customKey && pKey.includes(customKey)) score += 100;
    if (matName && pName === matName) score += 50;
    if (matType && pName === matType) score += 30;
    if (rawFragSnippet && fs.includes(rawFragSnippet)) score += 80;
    if (score > bestScore) {
      bestScore = score;
      best = { vertexShader: vs, fragmentShader: fs };
    }
  }
  return bestScore > 0 ? best : null;
}

export function captureThreeShader(material, THREE = null, renderer = null, sourceRenderer = null) {
  if (!material) return null;
  const raw = material.isRawShaderMaterial === true;
  const compiled = extractCompiledWebGlProgramSource(material, sourceRenderer);
  const liveUniforms = material.userData?.shader?.uniforms ||
    material.userData?.__casimirCompiledShader?.uniforms ||
    material.uniforms || {};
  if (compiled) {
    return {
      raw,
      kind: raw ? 'RawShaderMaterial' : (material.isShaderMaterial ? 'ShaderMaterial' : (material.type || 'ShaderMaterial')),
      vertexShader: compiled.vertexShader,
      fragmentShader: compiled.fragmentShader,
      uniforms: liveUniforms,
      defines: material.defines || {},
    };
  }
  let shader = material.userData?.__casimirCompiledShader ||
    material.userData?.shader || null;
  if (!shader && (material.vertexShader || material.fragmentShader)) {
    shader = {
      vertexShader: String(material.vertexShader || ''),
      fragmentShader: String(material.fragmentShader || ''),
      uniforms: material.uniforms || {},
      defines: material.defines || {},
    };
  }
  if (!shader && typeof material.onBeforeCompile === 'function') {
    const libraryName = shaderLibraryForMaterial(material, THREE);
    const library = libraryName ? THREE?.ShaderLib?.[libraryName] : null;
    if (library) {
      shader = {
        vertexShader: String(library.vertexShader || ''),
        fragmentShader: String(library.fragmentShader || ''),
        uniforms: {
          ...cloneUniforms(library.uniforms),
          ...cloneUniforms(material.uniforms),
        },
        defines: { ...(library.defines || {}), ...(material.defines || {}) },
      };
      material.onBeforeCompile(shader, renderer);
      material.userData ||= {};
      material.userData.shader = shader;
    }
  }
  if (!shader?.vertexShader || !shader?.fragmentShader) return null;
  return {
    raw,
    kind: raw ? 'RawShaderMaterial' : 'ShaderMaterial',
    vertexShader: String(shader.vertexShader),
    fragmentShader: String(shader.fragmentShader),
    uniforms: shader.uniforms || material.uniforms || {},
    defines: shader.defines || material.defines || {},
  };
}

export function normalizeThreeShader(material, options = {}) {
  const captured = captureThreeShader(
    material,
    options.THREE ?? null,
    options.renderer ?? null,
    options.sourceRenderer ?? null,
  );
  if (!captured) return null;
  const chunks = options.chunks ?? options.THREE?.ShaderChunk ?? null;
  return {
    ...captured,
    vertex: normalizeGlslEs300(captured.vertexShader, {
      stage: 'vertex',
      raw: captured.raw,
      chunks,
      defines: captured.defines,
    }),
    fragment: normalizeGlslEs300(captured.fragmentShader, {
      stage: 'fragment',
      raw: captured.raw,
      chunks,
      defines: captured.defines,
    }),
  };
}

function stripReflectionPrefix(name) {
  return String(name || '').replace(/^_+/, '');
}

function bindingValue(uniforms, name) {
  const bracket = String(name || '').indexOf('[');
  if (bracket > 0) {
    const base = name.slice(0, bracket);
    const idx = Number.parseInt(name.slice(bracket + 1), 10);
    const arr = bindingValue(uniforms, base);
    return Array.isArray(arr) && Number.isInteger(idx) ? arr[idx] : undefined;
  }
  const direct = uniforms?.[name] ?? uniforms?.[`_${name}`];
  if (direct && typeof direct === 'object' && 'value' in direct) return direct.value;
  return direct;
}

function packLinearArray(view, offset, value, scalarKind = 'float', maxBytes = Infinity) {
  const values = ArrayBuffer.isView(value) || Array.isArray(value)
    ? value : [value];
  const limit = Math.min(view.byteLength, offset + Math.max(0, Number(maxBytes) || view.byteLength));
  const setter = scalarKind === 'int' ? 'setInt32' : 'setFloat32';
  for (let index = 0; index < values.length; index++) {
    const at = offset + index * 4;
    if (at + 4 > limit) break;
    view[setter](at, scalarKind === 'int'
      ? Math.trunc(Number(values[index]) || 0)
      : Number(values[index]) || 0, true);
  }
}

function packMatrix3(view, offset, value) {
  const elements = value?.elements ?? value;
  if (!elements || elements.length < 9) return;
  // ANGLE HLSL emits mul(transpose(M3), v) on column_major float3x3, so upload
  // Three.js column-major matrices in row-major order (16-byte row stride).
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const at = offset + row * 16 + col * 4;
      if (at + 4 <= view.byteLength) {
        view.setFloat32(at, Number(elements[col * 3 + row]) || 0, true);
      }
    }
  }
}

function packMatrix4(view, offset, value) {
  const elements = value?.elements ?? value;
  if (!elements || elements.length < 16) return;
  // ANGLE HLSL emits mul(transpose(M4), v) on column_major float4x4, so upload
  // Three.js column-major matrices in row-major order (transposed).
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const at = offset + (row * 4 + col) * 4;
      if (at + 4 <= view.byteLength) {
        view.setFloat32(at, Number(elements[col * 4 + row]) || 0, true);
      }
    }
  }
}

function packVariable(view, variable, value, type = '') {
  if (value == null || variable.startOffset + 4 > view.byteLength) return;
  const offset = variable.startOffset;
  const kind = /(?:^|\s)(?:i?vec|ivec|bool|int)/.test(type) &&
    !/float|vec[234]\s*$/i.test(type) ? 'int' : 'float';
  if (/mat3/.test(type) || value?.isMatrix3 === true ||
      (value?.elements?.length === 9)) {
    packMatrix3(view, offset, value);
  } else if (/mat4/.test(type) || value?.isMatrix4 === true ||
      (value?.elements?.length === 16)) {
    packMatrix4(view, offset, value);
  } else if (value?.isColor === true) {
    packLinearArray(view, offset, [value.r, value.g, value.b, value.a ?? 1], 'float', variable.sizeBytes);
  } else if (value?.isVector2 === true) {
    packLinearArray(view, offset, [value.x, value.y], 'float', variable.sizeBytes);
  } else if (value?.isVector3 === true) {
    packLinearArray(view, offset, [value.x, value.y, value.z], 'float', variable.sizeBytes);
  } else if (value?.isVector4 === true) {
    packLinearArray(view, offset, [value.x, value.y, value.z, value.w], 'float', variable.sizeBytes);
  } else if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      const item = value[index];
      const itemOffset = offset + Math.floor(index * variable.sizeBytes / value.length);
      packVariable(view, { ...variable, startOffset: itemOffset, sizeBytes: 16 },
        item, type.replace(/\[[^\]]*\]/, ''));
    }
  } else if (ArrayBuffer.isView(value) && !value?.elements) {
    packLinearArray(view, offset, value, kind, variable.sizeBytes);
  } else if (typeof value === 'boolean') {
    view.setUint32(offset, value ? 1 : 0, true);
  } else if (typeof value === 'number') {
    if (kind === 'int') view.setInt32(offset, Math.trunc(value), true);
    else view.setFloat32(offset, value, true);
  }
}

export function uniformTypeMap(glsl) {
  const types = Object.create(null);
  const pattern = /\buniform\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*(?:\[[^\]]+\])?\s*;/g;
  let match;
  while ((match = pattern.exec(String(glsl || '')))) {
    types[match[2]] = match[1];
  }
  return types;
}

export function packCbuffer(reflection, uniforms = {}, options = {}) {
  const size = Math.max(16, Math.ceil(Number(reflection?.sizeBytes || 0) / 16) * 16);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  const types = options.types || {};
  for (const variable of reflection?.vars || []) {
    const name = stripReflectionPrefix(variable.name);
    let value = bindingValue(uniforms, name);
    if (value == null) value = options.builtins?.[name];
    if (value == null && /^(viewport|depthRange)$/i.test(name)) {
      value = name.toLowerCase() === 'viewport'
        ? [options.viewport?.[0] || 0, options.viewport?.[1] || 0,
            options.viewport?.[2] || 0, options.viewport?.[3] || 0]
        : [0, 1];
    }
    packVariable(view, variable, value, types[name] || '');
  }
  return bytes;
}

export function encodeSamplerMode(texture) {
  const wrap = (mapping) => {
    if (mapping === 1000) return 0;
    if (mapping === 1001) return 1;
    if (mapping === 1002) return 2;
    return 1;
  };
  const nearest =
    texture?.magFilter === 1003 || texture?.minFilter === 1003 ? 16 : 0;
  return wrap(texture?.wrapS) | (wrap(texture?.wrapT) << 2) | nearest;
}

function semanticForAttribute(name, fallback) {
  if (name === 'position') return 'POSITION0';
  if (name === 'normal') return 'NORMAL0';
  if (name === 'tangent') return 'TANGENT0';
  if (name === 'color') return 'COLOR0';
  if (name === 'uv' || name === 'uv1') return 'TEXCOORD0';
  if (name === 'uv2') return 'TEXCOORD1';
  if (name === 'uv3') return 'TEXCOORD2';
  return `TEXCOORD${4 + fallback}`;
}

function declaredVertexInputs(source) {
  const names = [];
  const pattern = /\bin\s+(?:highp\s+|mediump\s+|lowp\s+)?[A-Za-z_]\w*\s+([A-Za-z_]\w*)\s*;/g;
  let match;
  while ((match = pattern.exec(source || ''))) names.push(match[1]);
  return names;
}

function formatForItemSize(itemSize) {
  if (itemSize === 1) return 0;
  if (itemSize === 2) return 1;
  if (itemSize === 3) return 2;
  return 3;
}

async function sha256(source) {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(source));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function handleOf(value) {
  return Number(value?.handle ?? value ?? 0) >>> 0;
}

function nextFrame(callback) {
  if (typeof callback === 'function') return callback();
  if (typeof globalThis.requestAnimationFrame === 'function') {
    return new Promise((resolve) => globalThis.requestAnimationFrame(resolve));
  }
  return new Promise((resolve) => globalThis.setTimeout(resolve, 0));
}

export class CustomShaderBridge {
  constructor(gpu, options = {}) {
    this.gpu = gpu;
    this.renderer = options.renderer ?? null;
    this.sourceRenderer = options.sourceRenderer ?? null;
    this.THREE = options.THREE ?? null;
    this.resolveTexture = options.resolveTexture ?? (() => null);
    this.onFrame = options.onFrame ?? null;
    this.maxCompileFrames = Math.max(1, options.maxCompileFrames || 240);
    this._materials = new WeakMap();
    this._pipelines = new Map();
    this._geometry = new WeakMap();
    this.diagnostics = [];
    this.stats = { customDrawCount: 0, customShaderMaterials: 0 };
  }

  _fail(material, message) {
    const diagnostic = {
      ok: false,
      material: material?.type || 'ShaderMaterial',
      message: String(message || 'custom shader compilation failed'),
    };
    this.diagnostics.push(diagnostic);
    if (this.diagnostics.length > 256) this.diagnostics.shift();
    return diagnostic;
  }

  _ensureGeometry(geometry, normalizedVertex, reflection) {
    let record = this._geometry.get(geometry);
    if (!record || record.geometryVersion !== geometry.version) {
      record = { geometryVersion: geometry.version, buffers: new Map(), index: null };
      this._geometry.set(geometry, record);
    }
    const inputNames = declaredVertexInputs(normalizedVertex);
    const streams = [];
    const vertexBuffers = [];
    const strides = [];
    for (let index = 0; index < reflection.inputs.length; index++) {
      const input = reflection.inputs[index];
      const semantic = String(input.semanticName || '').toUpperCase();
      const semanticIndex = Number(input.semanticIndex) || 0;
      let attributeName = null;
      if (semantic.startsWith('CU_ATTR_')) {
        const wanted = semantic.slice(8).toLowerCase();
        const attrKeys = Object.keys(geometry.attributes || {});
        attributeName = attrKeys.find((k) => k.toLowerCase() === wanted) || null;
      }
      if (!attributeName) {
        for (let nameIndex = 0; nameIndex < inputNames.length; nameIndex++) {
          if (semanticForAttribute(inputNames[nameIndex], nameIndex) ===
              `${semantic}${semanticIndex}`) {
            attributeName = inputNames[nameIndex];
            break;
          }
        }
      }
      if (!attributeName) {
        attributeName = {
          POSITION0: 'position', POSITION: 'position',
          NORMAL0: 'normal', NORMAL: 'normal',
          TANGENT0: 'tangent', TANGENT: 'tangent',
          COLOR0: 'color', TEXCOORD0: 'uv', TEXCOORD1: 'uv2',
        }[`${semantic}${semanticIndex}`] || null;
      }
      const attribute = attributeName ? geometry.getAttribute?.(attributeName) : null;
      if (!attribute) return null;
      let buffer = record.buffers.get(attributeName);
      const version = Number(attribute.version || 0);
      if (!buffer || buffer.version !== version) {
        const source = attribute.array instanceof Float32Array
          ? attribute.array : new Float32Array(attribute.array);
        const bytes = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
        if (buffer && buffer.byteLength >= source.byteLength) {
          this.gpu.writeBuffer(buffer.resource, 0, bytes);
          buffer.version = version;
        } else {
          const resource = this.gpu.createBuffer({
            size: source.byteLength,
            usage: 4,
            data: bytes,
          });
          buffer = { resource, handle: handleOf(resource), version, byteLength: source.byteLength };
          record.buffers.set(attributeName, buffer);
        }
      }
      const stride = attribute.itemSize * 4;
      streams.push({
        semanticName: semantic,
        semanticIndex,
        format: formatForItemSize(attribute.itemSize),
        inputSlot: index,
        alignedByteOffset: 0,
        stride,
      });
      vertexBuffers.push(buffer.handle);
      strides.push(stride);
    }
    const indexAttribute = geometry.getIndex?.();
    if (indexAttribute) {
      const source = indexAttribute.array instanceof Uint32Array
        ? indexAttribute.array : new Uint16Array(indexAttribute.array);
      const version = Number(indexAttribute.version || 0);
      if (!record.index || record.index.version !== version) {
        const resource = this.gpu.createBuffer({
          size: source.byteLength,
          usage: 2,
          data: new Uint8Array(source.buffer, source.byteOffset, source.byteLength),
        });
        record.index = {
          resource,
          handle: handleOf(resource),
          version,
          format: source instanceof Uint32Array ? 1 : 0,
          count: source.length,
        };
      }
    }
    return { streams, vertexBuffers, strides, index: record.index };
  }

  async _waitReflection(shader) {
    let last = null;
    for (let frame = 0; frame < this.maxCompileFrames; frame++) {
      const reflection = this.gpu.getShaderReflection?.(shader);
      if (reflection) last = reflection;
      if (reflection?.ok) return reflection;
      await nextFrame(this.onFrame);
    }
    this._lastReflection = last;
    return null;
  }

  compile(material, geometry) {
    const existing = this._materials.get(material);
    if (existing?.ready) return Promise.resolve(existing);
    if (existing?.promise) return existing.promise;
    const record = { ready: false };
    const promise = (async () => {
      try {
        const normalized = normalizeThreeShader(material, {
          THREE: this.THREE, renderer: this.renderer,
          sourceRenderer: this.sourceRenderer,
          chunks: this.THREE?.ShaderChunk,
        });
        if (!normalized) throw new Error('no Three.js GLSL source is available');
        record.normalized = normalized;
        record.types = {
          vertex: uniformTypeMap(normalized.vertex),
          fragment: uniformTypeMap(normalized.fragment),
        };
        record.vertexShader = this.gpu.createShaderModule({
          source: normalized.vertex, sourceLang: 'glsl-es-300',
          stage: 'vertex', entryPoint: 'main',
        });
        if (!handleOf(record.vertexShader)) {
          throw new Error('vertex shader module allocation failed');
        }
        const vertexReflection = await this._waitReflection(record.vertexShader);
        if (!vertexReflection) {
          const diagnostic = this.gpu.getLastShaderDiag?.();
          throw new Error(
            `vertex ANGLE/DXC reflection failed for handle ${
              handleOf(record.vertexShader)}: ${
              diagnostic?.message || 'no diagnostic'}; ` +
              `diagnosticHandle=${Number(diagnostic?.shaderHandle || 0)}; ` +
              `reflection=${JSON.stringify(this._lastReflection)}`,
          );
        }
        record.fragmentShader = this.gpu.createShaderModule({
          source: normalized.fragment, sourceLang: 'glsl-es-300',
          stage: 'fragment', entryPoint: 'main',
        });
        if (!handleOf(record.fragmentShader)) {
          throw new Error('fragment shader module allocation failed');
        }
        const fragmentReflection = await this._waitReflection(record.fragmentShader);
        if (!fragmentReflection) {
          throw new Error(
            `fragment ANGLE/DXC reflection failed for handle ${
              handleOf(record.fragmentShader)}: ${
              this.gpu.getLastShaderDiag?.()?.message || 'no diagnostic'}`,
          );
        }
        record.vertexReflection = vertexReflection;
        record.fragmentReflection = fragmentReflection;
        const geometryRecord = this._ensureGeometry(
          geometry, normalized.vertex, vertexReflection);
        if (!geometryRecord) throw new Error('geometry does not match vertex inputs');
        record.geometry = geometryRecord;
        const cullMode = Number(material.side) === 2 ? 0
          : Number(material.side) === 1 ? 1 : 2;
        const blendMode = material.blending === 2 ? 2
          : material.transparent ? 1 : 0;
        const state = {
          cullMode,
          depthTest: material.depthTest === false ? 0 : 1,
          depthWrite: material.depthWrite === false ? 0 : 1,
          blendMode,
          colorFormat: 1,
          depthFormat: 8,
        };
        record.state = state;
        const key = await sha256(JSON.stringify({
          vertex: normalized.vertex,
          fragment: normalized.fragment,
          ...state,
        }));
        let pipeline = this._pipelines.get(key);
        if (!pipeline) {
          pipeline = this.gpu.createGraphicsPipeline({
            vertexShader: record.vertexShader,
            fragmentShader: record.fragmentShader,
            ...state,
            depthFunc: 6,
            topology: material.isPoints ? 2
              : (material.isLine || material.isLineSegments) ? 1 : 0,
            inputStreams: geometryRecord.streams,
          });
          if (!handleOf(pipeline)) throw new Error('graphics pipeline allocation failed');
          this._pipelines.set(key, pipeline);
        }
        record.pipeline = pipeline;
        record.uniformBuffers = Array.from({ length: 4 }, () =>
          this.gpu.createBuffer({ size: 4096, usage: 0 }));
        record.ready = true;
        this.stats.customShaderMaterials++;
        return record;
      } catch (error) {
        record.error = this._fail(material, error?.message || error);
        return record;
      }
    })();
    record.promise = promise;
    this._materials.set(material, record);
    return promise;
  }

  _packStageBuffers(record, uniforms, builtins) {
    // Slots 0..1 bind VS b0..b1; slots 2..3 bind PS b0..b1.
    const buffers = Array.from({ length: 4 }, () => new Uint8Array(4096));
    for (const [stageName, baseSlot, reflection, types] of [
      ['vertex', 0, record.vertexReflection, record.types.vertex],
      ['fragment', 2, record.fragmentReflection, record.types.fragment],
    ]) {
      for (const cbuffer of reflection.cbuffers || []) {
        if (cbuffer.bindPoint >= 2) continue;
        const packed = packCbuffer(cbuffer, uniforms, {
          types, builtins: { ...builtins, ...builtins[stageName] },
        });
        buffers[baseSlot + cbuffer.bindPoint].set(packed, 0);
      }
    }
    return buffers;
  }

  beginDraw(material, object, camera) {
    let record = this._materials.get(material);
    const geometry = object?.geometry;
    if (!record && geometry) {
      record = { ready: false };
      this._materials.set(material, record);
      this.compile(material, geometry);
      return null;
    }
    if (!record?.ready) return null;
    const uniforms = material.userData?.shader?.uniforms ||
      material.userData?.__casimirCompiledShader?.uniforms ||
      record.normalized.uniforms || material.uniforms || {};
    const world = object.matrixWorld?.elements || new Float32Array(16);
    const view = camera.matrixWorldInverse?.elements || new Float32Array(16);
    const projection = camera.projectionMatrix?.elements || new Float32Array(16);
    const matrix = (a, b) => {
      const result = new Float32Array(16);
      for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
          let sum = 0;
          for (let k = 0; k < 4; k++) {
            sum += a[k * 4 + row] * b[column * 4 + k];
          }
          result[column * 4 + row] = sum;
        }
      }
      return result;
    };
    const modelView = matrix(view, world);
    // Compute proper 3x3 inverse-transpose of modelViewMatrix (column-major).
    const m00 = modelView[0], m10 = modelView[1], m20 = modelView[2];
    const m01 = modelView[4], m11 = modelView[5], m21 = modelView[6];
    const m02 = modelView[8], m12 = modelView[9], m22 = modelView[10];
    const c00 = m11 * m22 - m21 * m12;
    const c10 = -(m01 * m22 - m21 * m02);
    const c20 = m01 * m12 - m11 * m02;
    const c01 = -(m10 * m22 - m20 * m12);
    const c11 = m00 * m22 - m20 * m02;
    const c21 = -(m00 * m12 - m10 * m02);
    const c02 = m10 * m21 - m20 * m11;
    const c12 = -(m00 * m21 - m20 * m01);
    const c22 = m00 * m11 - m10 * m01;
    const det = m00 * c00 + m01 * c01 + m02 * c02;
    const invDet = Math.abs(det) > 1e-12 ? 1 / det : 1;
    // Column-major inverse-transpose = cofactor matrix scaled by invDet (stored column-major).
    const normal = new Float32Array([
      c00 * invDet, c01 * invDet, c02 * invDet,
      c10 * invDet, c11 * invDet, c12 * invDet,
      c20 * invDet, c21 * invDet, c22 * invDet,
    ]);
    const builtins = {
      modelMatrix: world,
      viewMatrix: view,
      projectionMatrix: projection,
      modelViewMatrix: modelView,
      normalMatrix: normal,
      cameraPosition: camera.position || { x: 0, y: 0, z: 0 },
      toneMappingExposure: this.sourceRenderer?.toneMappingExposure ??
        this.renderer?.toneMappingExposure ?? 1,
      opacity: material.opacity ?? 1,
      diffuse: material.color ?? { r: 1, g: 1, b: 1 },
    };
    const packed = this._packStageBuffers(record, uniforms, builtins);
    if (!record.firstObject) record.firstObject = object;
    let objectBuffers = record.uniformBuffers;
    if (record.firstObject !== object) {
      if (!record.objectUniformBuffers) record.objectUniformBuffers = new WeakMap();
      objectBuffers = record.objectUniformBuffers.get(object);
      if (!objectBuffers) {
        objectBuffers = Array.from({ length: 4 }, () =>
          this.gpu.createBuffer({ size: 4096, usage: 0 }));
        record.objectUniformBuffers.set(object, objectBuffers);
      }
    }
    const cbvHandles = [];
    for (let index = 0; index < 4; index++) {
      this.gpu.writeBuffer(objectBuffers[index], 0, packed[index]);
      cbvHandles.push(handleOf(objectBuffers[index]));
    }
    const resources = [
      ...(record.vertexReflection.resources || []),
      ...(record.fragmentReflection.resources || []),
    ];
    const srvTextures = new Array(16).fill(0);
    const samplerModes = new Array(16).fill(0);
    for (const resource of resources) {
      if (resource.bindPoint >= 16 ||
          ![1, 2].includes(Number(resource.type))) continue;
      const name = stripReflectionPrefix(resource.name);
      const texture = bindingValue(uniforms, name);
      if (!texture?.isTexture) continue;
      const upload = this.resolveTexture(texture);
      if (!upload?.gpuTexture) continue;
      srvTextures[resource.bindPoint] = handleOf(upload.gpuTexture);
      samplerModes[resource.bindPoint] = encodeSamplerMode(texture);
    }
    const geo = this._ensureGeometry(
      geometry, record.normalized.vertex, record.vertexReflection) ||
      record.geometry;
    if (!geo?.vertexBuffers) return null;
    return {
      material,
      pipeline: record.pipeline,
      vertexBuffers: geo.vertexBuffers,
      vertexBufferOffsets: new Array(geo.vertexBuffers.length).fill(0),
      vertexBufferStrides: geo.strides,
      indexBuffer: geo.index?.handle || 0,
      indexFormat: geo.index?.format || 0,
      indexOffsetBytes: 0,
      indexOrVertexCount: geo.index?.count || object.geometry.getAttribute('position')?.count || 0,
      instanceCount: object.isInstancedMesh ? object.count : 1,
      firstIndexOrVertex: 0,
      baseVertex: 0,
      cbvHandles,
      cbvOffsets: [0, 0, 0, 0],
      srvTextures,
      samplerModes,
    };
  }
}
