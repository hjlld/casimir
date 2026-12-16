import {
  CASIMIR_GPU_USAGE,
  CASIMIR_TEXTURE_USAGE,
} from '../gpu/index.mjs';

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

// ANGLE sees the redirected b0 fields under their preserved cbuffer names.
// They are supplied through the system roots when the GPU table path is used.
const STANDARD_CBUFFER_FIELDS = new Set([
  'cb_modelMatrix',
  'cb_modelViewMatrix',
  'cb_normalMatrix',
  'cb_viewMatrix',
  'cb_projectionMatrix',
  'cb_cameraPosition',
  'cb_toneMappingExposure',
]);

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
  return `${renamed}
void main() {
  cu_user_main();
  // D3D12 render targets and the pixel Dry-Run require finite RGBA. GLSL
  // leaves overflow/tangent-pole results implementation-defined; stabilize
  // only non-finite components at the hardware boundary.
  if (isnan(${fragmentOutVar}.r) || isinf(${fragmentOutVar}.r)) ${fragmentOutVar}.r = 0.0;
  if (isnan(${fragmentOutVar}.g) || isinf(${fragmentOutVar}.g)) ${fragmentOutVar}.g = 0.0;
  if (isnan(${fragmentOutVar}.b) || isinf(${fragmentOutVar}.b)) ${fragmentOutVar}.b = 0.0;
  if (isnan(${fragmentOutVar}.a) || isinf(${fragmentOutVar}.a)) ${fragmentOutVar}.a = 1.0;
}
`;
}

function isOnBeforeCompileMaterial(material) {
  if (!material || material.isShaderMaterial === true ||
      material.isRawShaderMaterial === true) return false;
  const current = material.onBeforeCompile;
  const original = current?.__casimirOriginalOnBeforeCompile ?? current;
  const prototype = material.constructor?.prototype?.onBeforeCompile;
  return typeof original === 'function' && original !== prototype;
}

function rewritePmremSamplerCubeIfNeeded(source) {
  let result = String(source ?? '');
  if (!/\bENVMAP_TYPE_PMREM\b/.test(result) ||
      !/\buniform\s+samplerCube\s+envMap\s*;/.test(result)) {
    return result;
  }
  const helper = [
    'uniform samplerCube envMap;',
    'uniform samplerCube cu_envMip2;',
    'uniform samplerCube cu_envMip4;',
    'uniform samplerCube cu_envIrradiance;',
    'vec4 cu_samplePmremCube(vec3 dir, float lod) {',
    '  if (lod >= 7.5) return textureLod(cu_envIrradiance, dir, 0.0);',
    '  float t = clamp(lod / 6.0, 0.0, 1.0);',
    '  if (t <= 0.5) {',
    '    return mix(textureLod(envMap, dir, 0.0), textureLod(cu_envMip2, dir, 0.0), t * 2.0);',
    '  }',
    '  return mix(textureLod(cu_envMip2, dir, 0.0), textureLod(cu_envMip4, dir, 0.0), (t - 0.5) * 2.0);',
    '}',
  ].join('\n');
  result = result.replace(
    /\btextureLod\s*\(\s*envMap\s*,/g,
    'cu_samplePmremCube(',
  );
  result = result.replace(/\buniform\s+samplerCube\s+envMap\s*;/, helper);
  return result;
}

function neutralizeOnBeforeCompileOutput(source) {
  // Three.js expands tonemapping_fragment/colorspace_fragment before handing
  // the source to WebGL. Casimir composites onBeforeCompile materials into a
  // linear HDR target and performs the screen transfer once in POST_AGX.
  // Remove only terminal identity wrappers; texture color-space operators in
  // the body remain untouched.
  const functions =
    '(?:toneMapping|linearToOutputTexel|sRGBTransferOETF|' +
    'ACESFilmicToneMapping|AgXToneMapping|NeutralToneMapping|' +
    'ReinhardToneMapping|CineonToneMapping|LinearToneMapping)';
  const pattern = new RegExp(
    `(\\b[A-Za-z_]\\w*(?:\\s*\\.\\s*(?:rgb|xyz))?)\\s*=\\s*` +
    `${functions}\\s*\\(\\s*\\1\\s*\\)\\s*;`,
    'g',
  );
  return rewritePmremSamplerCubeIfNeeded(
    String(source ?? '').replace(pattern, '$1 = $1;'),
  );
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
    if (referenced(source, 'instanceMatrix') &&
        !/\b(?:attribute|in|uniform|const)\s+(?:(?:highp|mediump|lowp)\s+)?mat4\s+instanceMatrix\b/.test(source)) {
      declarations.push('const mat4 instanceMatrix = mat4(1.0);');
    }
  }
  if (referenced(source, 'luminance') &&
      !/\b(?:float|vec3)\s+luminance\s*\(/.test(source)) {
    declarations.push(
      'float linearToRelativeLuminance(const in vec3 color) {' +
      ' return dot(color, vec3(0.2126729, 0.7151522, 0.0721750)); }',
      'float luminance(const in vec3 color) {' +
      ' return linearToRelativeLuminance(color); }',
    );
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
    if (stage === 'vertex') {
      body300 = body300.replace(
        /\b(?:in|attribute)\s+(?:(?:highp|mediump|lowp)\s+)?mat4\s+instanceMatrix\s*;/g,
        'const mat4 instanceMatrix = mat4(1.0);',
      );
    }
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
  if (stage === 'vertex') {
    body = body.replace(
      /\b(?:in|attribute)\s+(?:(?:highp|mediump|lowp)\s+)?mat4\s+instanceMatrix\s*;/g,
      'const mat4 instanceMatrix = mat4(1.0);',
    );
  }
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

function mergeThreeShaderUniforms(material, compiledUniforms, sourceRenderer) {
  return {
    ...(compiledUniforms || {}),
    ...(sourceRenderer?.properties?.get?.(material)?.uniforms || {}),
    ...(material.userData?.__casimirCompiledShader?.uniforms || {}),
    ...(material.userData?.shader?.uniforms || {}),
    ...(material.uniforms || {}),
  };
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
  if (!gl || typeof gl.getShaderSource !== 'function') return null;

  // Direct O(1) lookup via Three.js WebGLProperties WeakMap:
  // materialProperties holds both the exact compiled WebGLProgram and live
  // parameters.uniforms (including custom uniforms mutated in onBeforeCompile).
  const matProps = sourceRenderer?.properties?.get?.(material);
  if (matProps) {
    let program = matProps.currentProgram || null;
    if (!program && matProps.programs instanceof Map && matProps.programs.size > 0) {
      program = matProps.programs.values().next().value;
    }
    if (!program && matProps.programVariants instanceof Map &&
        matProps.programVariants.size > 0) {
      program = matProps.programVariants.values().next().value;
    }
    if (program?.vertexShader && program?.fragmentShader) {
      const vs = gl.getShaderSource(program.vertexShader);
      const fs = gl.getShaderSource(program.fragmentShader);
      if (vs && fs) {
        return {
          vertexShader: vs,
          fragmentShader: fs,
          uniforms: matProps.uniforms || null,
        };
      }
    }
  }

  // Never fall back to heuristic program scanning for plain ShaderMaterial /
  // RawShaderMaterial that already carry their own explicit GLSL strings, as
  // distinct passes sharing a common uniform header would collide.
  if (!isOnBeforeCompileMaterial(material) &&
      typeof material?.vertexShader === 'string' &&
      typeof material?.fragmentShader === 'string' &&
      material.vertexShader.length > 0 &&
      material.fragmentShader.length > 0) {
    return null;
  }

  const programs = sourceRenderer?.info?.programs;
  if (!Array.isArray(programs) || programs.length === 0) {
    return null;
  }
  const customKey = typeof material?.customProgramCacheKey === 'function'
    ? String(material.customProgramCacheKey() || '')
    : '';
  if (!customKey) return null;

  for (const program of programs) {
    if (!program?.vertexShader || !program?.fragmentShader) continue;
    const pKey = String(program.cacheKey || '');
    if (!pKey.includes(customKey)) continue;
    const vs = gl.getShaderSource(program.vertexShader);
    const fs = gl.getShaderSource(program.fragmentShader);
    if (vs && fs) {
      return {
        vertexShader: vs,
        fragmentShader: fs,
        uniforms: matProps?.uniforms || null,
      };
    }
  }
  return null;
}

class DummyCamera {
  constructor() {
    this.isCamera = true;
    this.layers = { test: () => true };
  }
}

export function captureThreeShader(
  material,
  THREE = null,
  renderer = null,
  sourceRenderer = null,
  compileContext = null,
) {
  if (!material) return null;
  const raw = material.isRawShaderMaterial === true;
  const onBefore = isOnBeforeCompileMaterial(material);
  const hasAuthorGlsl =
    typeof material.vertexShader === 'string' &&
    material.vertexShader.length > 0 &&
    typeof material.fragmentShader === 'string' &&
    material.fragmentShader.length > 0;

  // A WebGL program has already resolved Three.js #include chunks and applied
  // the material defines. Stock passes such as OutputPass are
  // RawShaderMaterials whose author strings still contain tonemapping or
  // colorspace includes. Keep plain author GLSL on its zero-copy path.
  const hasIncludeDirectives = hasAuthorGlsl &&
    /^[ \t]*#include[ \t]+<[^>]+>[ \t]*$/m.test(
      `${material.vertexShader}\n${material.fragmentShader}`,
    );
  const needsResolvedIncludes =
    (raw || material.isShaderMaterial === true) && hasIncludeDirectives;
  const preferCompiledWebGlProgram = onBefore ||
    (raw && hasIncludeDirectives) ||
    (!raw && material.isShaderMaterial === true &&
      sourceRenderer?.isWebGLRenderer === true);
  let compiled =
    onBefore || needsResolvedIncludes || preferCompiledWebGlProgram
    ? extractCompiledWebGlProgramSource(material, sourceRenderer)
    : null;
  if (!compiled &&
      (onBefore || needsResolvedIncludes || preferCompiledWebGlProgram) &&
      sourceRenderer?.isWebGLRenderer === true &&
      typeof sourceRenderer.compile === 'function' &&
      compileContext?.object) {
    try {
      sourceRenderer.compile(
        compileContext.object,
        compileContext.camera || new DummyCamera(),
        compileContext.scene || null,
      );
    } catch {}
    compiled = extractCompiledWebGlProgramSource(material, sourceRenderer);
  }
  if (compiled) {
    return {
      raw,
      kind: raw
        ? 'RawShaderMaterial'
        : (material.isShaderMaterial
          ? 'ShaderMaterial'
          : (material.type || 'ShaderMaterial')),
      vertexShader: compiled.vertexShader,
      fragmentShader: compiled.fragmentShader,
      uniforms: mergeThreeShaderUniforms(
        material,
        compiled.uniforms,
        sourceRenderer,
      ),
      defines: material.defines || {},
    };
  }

  if (!onBefore && hasAuthorGlsl && !needsResolvedIncludes) {
    return {
      raw,
      kind: raw ? 'RawShaderMaterial' : 'ShaderMaterial',
      vertexShader: String(material.vertexShader),
      fragmentShader: String(material.fragmentShader),
      uniforms: material.uniforms || {},
      defines: material.defines || {},
    };
  }

  const compiledFallback = compiled ||
    extractCompiledWebGlProgramSource(material, sourceRenderer);
  let shader = material.userData?.__casimirCompiledShader ||
    material.userData?.shader || null;
  if (!shader && hasAuthorGlsl && !needsResolvedIncludes) {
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
    uniforms: mergeThreeShaderUniforms(
      material,
      shader.uniforms,
      sourceRenderer,
    ),
    defines: shader.defines || material.defines || {},
  };
}

function glslVaryingTypeToHlsl(glslType) {
  switch (String(glslType || '').trim()) {
    case 'float': return 'float';
    case 'vec2': return 'float2';
    case 'vec3': return 'float3';
    case 'vec4': return 'float4';
    case 'int': return 'int';
    case 'ivec2': return 'int2';
    case 'ivec3': return 'int3';
    case 'ivec4': return 'int4';
    case 'uint': return 'uint';
    case 'uvec2': return 'uint2';
    case 'uvec3': return 'uint3';
    case 'uvec4': return 'uint4';
    default: return '';
  }
}

function glslPreprocessorValue(expression, macros, expanding = new Set()) {
  const tokens = String(expression || '').match(
    /0[xX][0-9A-Fa-f]+|\d+|[A-Za-z_]\w*|&&|\|\||==|!=|<=|>=|<<|>>|[()!~+\-*/%<>&|^]/g,
  ) || [];
  let cursor = 0;
  const integer = (token) => {
    if (!token) return 0;
    const value = /^0[xX]/.test(token)
      ? Number.parseInt(token.slice(2), 16)
      : Number.parseInt(token, 10);
    return Number.isFinite(value) ? value | 0 : 0;
  };
  const primary = () => {
    const token = tokens[cursor++];
    if (token === '(') {
      const value = parseOr();
      if (tokens[cursor] === ')') cursor++;
      return value;
    }
    if (token === 'defined') {
      const parenthesized = tokens[cursor] === '(';
      if (parenthesized) cursor++;
      const name = tokens[cursor++] || '';
      if (parenthesized && tokens[cursor] === ')') cursor++;
      return macros.has(name) ? 1 : 0;
    }
    if (/^\d/.test(token || '')) return integer(token);
    if (/^[A-Za-z_]/.test(token || '')) {
      const value = macros.get(token);
      if (typeof value !== 'string' || expanding.has(token)) return 0;
      const nested = new Set(expanding);
      nested.add(token);
      return glslPreprocessorValue(value, macros, nested);
    }
    return 0;
  };
  const unary = () => {
    const operator = tokens[cursor];
    if (operator === '!' || operator === '~' ||
        operator === '+' || operator === '-') {
      cursor++;
      const value = unary();
      return operator === '!' ? Number(value === 0)
        : operator === '~' ? ~value
          : operator === '-' ? -value : value;
    }
    return primary();
  };
  const multiplicative = () => {
    let value = unary();
    while (tokens[cursor] === '*' || tokens[cursor] === '/' || tokens[cursor] === '%') {
      const operator = tokens[cursor++];
      const right = unary();
      value = operator === '*' ? (value * right) | 0
        : right === 0 ? 0 : operator === '/' ? (value / right) | 0 : (value % right) | 0;
    }
    return value;
  };
  const additive = () => {
    let value = multiplicative();
    while (tokens[cursor] === '+' || tokens[cursor] === '-') {
      const operator = tokens[cursor++];
      const right = multiplicative();
      value = (operator === '+' ? value + right : value - right) | 0;
    }
    return value;
  };
  const shift = () => {
    let value = additive();
    while (tokens[cursor] === '<<' || tokens[cursor] === '>>') {
      const operator = tokens[cursor++];
      const right = additive() & 31;
      value = operator === '<<' ? value << right : value >> right;
    }
    return value;
  };
  const relational = () => {
    let value = shift();
    while (['<', '<=', '>', '>='].includes(tokens[cursor])) {
      const operator = tokens[cursor++];
      const right = shift();
      value = Number(operator === '<' ? value < right
        : operator === '<=' ? value <= right
          : operator === '>' ? value > right : value >= right);
    }
    return value;
  };
  const equality = () => {
    let value = relational();
    while (tokens[cursor] === '==' || tokens[cursor] === '!=') {
      const operator = tokens[cursor++];
      const right = relational();
      value = Number(operator === '==' ? value === right : value !== right);
    }
    return value;
  };
  const bitAnd = () => {
    let value = equality();
    while (tokens[cursor] === '&') value &= equality();
    return value;
  };
  const bitXor = () => {
    let value = bitAnd();
    while (tokens[cursor] === '^') value ^= bitAnd();
    return value;
  };
  const bitOr = () => {
    let value = bitXor();
    while (tokens[cursor] === '|') value |= bitXor();
    return value;
  };
  const parseAnd = () => {
    let value = bitOr();
    while (tokens[cursor] === '&&') {
      cursor++;
      const right = bitOr();
      value = Number(value !== 0 && right !== 0);
    }
    return value;
  };
  const parseOr = () => {
    let value = parseAnd();
    while (tokens[cursor] === '||') {
      cursor++;
      const right = parseAnd();
      value = Number(value !== 0 || right !== 0);
    }
    return value;
  };
  return parseOr();
}

export function stripInactivePreprocessorBranches(source) {
  const macros = new Map();
  const conditions = [];
  const output = [];
  const enclosingActive = () => conditions.length === 0 ||
    conditions[conditions.length - 1].active;
  for (const line of String(source || '').split('\n')) {
    const directive = /^\s*#\s*([A-Za-z]+)\b(.*)$/.exec(line);
    if (!directive) {
      if (enclosingActive()) output.push(line);
      continue;
    }
    const name = directive[1];
    const rest = directive[2].trim();
    if (name === 'if' || name === 'ifdef' || name === 'ifndef') {
      const parentActive = enclosingActive();
      let condition = false;
      if (parentActive) {
        if (name === 'if') {
          condition = glslPreprocessorValue(rest, macros) !== 0;
        } else {
          const macro = /^([A-Za-z_]\w*)/.exec(rest)?.[1] || '';
          condition = name === 'ifdef' ? macros.has(macro) : !macros.has(macro);
        }
      }
      conditions.push({
        parentActive,
        active: parentActive && condition,
        taken: parentActive && condition,
        elseSeen: false,
      });
      continue;
    }
    if (name === 'elif' || name === 'else') {
      const frame = conditions[conditions.length - 1];
      if (!frame || frame.elseSeen) continue;
      if (name === 'else') {
        frame.elseSeen = true;
        frame.active = frame.parentActive && !frame.taken;
        frame.taken = frame.taken || frame.active;
      } else {
        const condition = frame.parentActive && !frame.taken &&
          glslPreprocessorValue(rest, macros) !== 0;
        frame.active = condition;
        frame.taken = frame.taken || condition;
      }
      continue;
    }
    if (name === 'endif') {
      conditions.pop();
      continue;
    }
    if (!enclosingActive()) continue;
    if (name === 'define') {
      const definition = /^([A-Za-z_]\w*)(\()?(.*)$/.exec(rest);
      if (definition && definition[2] !== '(') {
        macros.set(definition[1], definition[3].trim() || '1');
      }
    } else if (name === 'undef') {
      macros.delete(/^([A-Za-z_]\w*)/.exec(rest)?.[1] || '');
    }
  }
  return output.join('\n');
}

export function extractVertexOutputVaryingsMarker(vertexGlsl300) {
  const entries = [];
  const seen = new Set();
  const lines = stripInactivePreprocessorBranches(vertexGlsl300).split('\n');
  for (const rawLine of lines) {
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    if (/\bvoid\s+(?:cu_user_main|main)\s*\(/.test(line)) break;
    const match = /^(?:(?:flat|smooth|noperspective|centroid|invariant|precise)\s+)*out\s+(?:(?:highp|mediump|lowp)\s+)?([A-Za-z_]\w*)\s+([^;]+);/.exec(line);
    if (!match) continue;
    const hlslType = glslVaryingTypeToHlsl(match[1]);
    if (!hlslType) continue;
    for (const part of match[2].split(',')) {
      const declarator = /^\s*([A-Za-z_]\w*)\s*(?:\[\s*(\d+)\s*\])?\s*$/.exec(part);
      const name = declarator?.[1];
      const array = declarator?.[2] ? `[${declarator[2]}]` : '';
      if (name && !seen.has(name + array)) {
        seen.add(name + array);
        entries.push(`${hlslType}:${name}${array}`);
      }
    }
  }
  return entries.length > 0
    ? `// @@CASIMIR_VS_VARYINGS:${entries.join(',')}@@\n`
    : '';
}

export function normalizeThreeShader(material, options = {}) {
  const captured = captureThreeShader(
    material,
    options.THREE ?? null,
    options.renderer ?? null,
    options.sourceRenderer ?? null,
    options.compileContext ?? null,
  );
  if (!captured) return null;
  const chunks = options.chunks ?? options.THREE?.ShaderChunk ?? null;
  const fragmentShader = isOnBeforeCompileMaterial(material)
    ? neutralizeOnBeforeCompileOutput(captured.fragmentShader)
    : captured.fragmentShader;
  const vertexDefines =
    /^\s*#version\s+[^\n]*\n/.test(captured.vertexShader)
      ? {}
      : captured.defines;
  const fragmentDefines =
    /^\s*#version\s+[^\n]*\n/.test(fragmentShader)
      ? {}
      : captured.defines;
  const vertex = normalizeGlslEs300(captured.vertexShader, {
    stage: 'vertex',
    raw: captured.raw,
    chunks,
    defines: vertexDefines,
  });
  const varyingMarker = extractVertexOutputVaryingsMarker(vertex);
  const normalizedFragment = normalizeGlslEs300(fragmentShader, {
    stage: 'fragment',
    raw: captured.raw,
    chunks,
    defines: fragmentDefines,
  });
  return {
    ...captured,
    vertex,
    fragment: varyingMarker
      ? normalizedFragment.replace(
          /^(\s*#version\s+300\s+es[^\n]*\n)/,
          `$1${varyingMarker}`,
        )
      : normalizedFragment,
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
  if (value.__casimirPackedFloats) {
    packLinearArray(
      view, offset, value.__casimirPackedFloats,
      'float', variable.sizeBytes,
    );
    return;
  }
  const arrayMatch = /\[[^\]]*\]/.exec(type);
  const elementType = type.replace(/\[[^\]]*\]/g, '').trim();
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
  } else if (arrayMatch && (Array.isArray(value) || ArrayBuffer.isView(value))) {
    // HLSL constant-buffer arrays use the element type's register stride.
    // A vec3[21] therefore occupies 336 bytes (21 * 16), not 21 packed
    // 12-byte vectors.
    const matrix3 = /\bmat3\b/.test(elementType);
    const matrix4 = /\bmat4\b/.test(elementType);
    const components = matrix4 ? 16
      : matrix3 ? 9
        : /\bvec4\b|\bivec4\b|\buvec4\b/.test(elementType) ? 4
          : /\bvec3\b|\bivec3\b|\buvec3\b/.test(elementType) ? 3
            : /\bvec2\b|\bivec2\b|\buvec2\b/.test(elementType) ? 2 : 1;
    const stride = matrix4 ? 64 : matrix3 ? 48 : 16;
    const itemBytes = matrix4 ? 64 : matrix3 ? 48 : components * 4;
    const typed = ArrayBuffer.isView(value);
    const count = typed && components > 1
      ? Math.floor(value.length / components) : value.length;
    for (let index = 0; index < count; index++) {
      const itemOffset = offset + index * stride;
      if (itemOffset + itemBytes > view.byteLength) break;
      if (typed && components > 1) {
        const first = index * components;
        packLinearArray(
          view, itemOffset, Array.from(value.subarray(first, first + components)),
          'float', itemBytes,
        );
      } else {
        packVariable(
          view,
          { ...variable, startOffset: itemOffset, sizeBytes: itemBytes },
          value[index],
          elementType,
        );
      }
    }
  } else if (Array.isArray(value)) {
    packLinearArray(view, offset, value, kind, variable.sizeBytes);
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
  const pattern = /\buniform\s+([^;{}]+);/g;
  let match;
  while ((match = pattern.exec(String(glsl || '')))) {
    let body = match[1].replace(/\blayout\s*\([^)]*\)/g, ' ').trim();
    let previous;
    do {
      previous = body;
      body = body.replace(/^(?:highp|mediump|lowp)\b\s*/, '').trim();
    } while (body !== previous);
    const head = /^([A-Za-z_]\w*)\s+([\s\S]+)$/.exec(body);
    if (!head) continue;
    for (const declarator of head[2].split(',')) {
      const parsed = /^\s*([A-Za-z_]\w*)\s*(\[[^\]]*\])?/.exec(declarator);
      if (parsed) types[parsed[1]] = head[1] + (parsed[2] || '');
    }
  }
  return types;
}

export function packCbufferInto(
  reflection, uniforms = {}, options = {}, target = null, byteOffset = 0,
) {
  const size = Math.max(16, Math.ceil(Number(reflection?.sizeBytes || 0) / 16) * 16);
  const bytes = target ?? new Uint8Array(size);
  const view = new DataView(
    bytes.buffer, bytes.byteOffset + byteOffset, size,
  );
  bytes.fill(0, byteOffset, byteOffset + size);
  const types = options.types || {};
  const skipped = options.skipVariables || null;
  for (const variable of reflection?.vars || []) {
    const name = stripReflectionPrefix(variable.name);
    if (skipped?.has(name)) continue;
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

export function packCbuffer(reflection, uniforms = {}, options = {}) {
  return packCbufferInto(reflection, uniforms, options);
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
  if (name === 'uv') return 'TEXCOORD0';
  if (name === 'uv1') return 'CU_ATTR_uv1';
  if (name === 'uv2') return 'TEXCOORD1';
  if (name === 'uv3') return 'TEXCOORD2';
  return `TEXCOORD${4 + fallback}`;
}

export function declaredVertexInputs(source) {
  const names = [];
  const pattern = /\b(?:in|attribute)\s+([^;{}]+);/g;
  let match;
  while ((match = pattern.exec(source || ''))) {
    let body = match[1].replace(/\blayout\s*\([^)]*\)/g, ' ').trim();
    let previous;
    do {
      previous = body;
      body = body.replace(/^(?:highp|mediump|lowp)\b\s*/, '').trim();
    } while (body !== previous);
    const head = /^([A-Za-z_]\w*)\s+([\s\S]+)$/.exec(body);
    if (!head) continue;
    for (const declarator of head[2].split(',')) {
      const name = /^\s*([A-Za-z_]\w*)/.exec(declarator)?.[1];
      if (name) names.push(name);
    }
  }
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

const CUSTOM_NODE_FIELDS = Object.freeze([
  'colorNode',
  'positionNode',
  'normalNode',
  'emissiveNode',
  'roughnessNode',
  'metalnessNode',
  'opacityNode',
  'alphaTestNode',
  'outputNode',
  'fragmentNode',
  'vertexNode',
  'backdropNode',
  'backdropAlphaNode',
]);

export function hasCustomNodeMaterial(material) {
  return !!material && typeof material === 'object' &&
    CUSTOM_NODE_FIELDS.some((name) => material[name] != null);
}

function findFunctionRange(source, name) {
  const match = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(source);
  if (!match) return null;
  const brace = source.indexOf('{', match.index);
  if (brace < 0) return null;
  let depth = 0;
  let quote = null;
  let lineComment = false;
  let blockComment = false;
  for (let index = brace; index < source.length; index++) {
    const char = source[index];
    const next = source[index + 1];
    if (lineComment) {
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false;
        index++;
      }
      continue;
    }
    if (quote) {
      if (char === '\\') index++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '/' && next === '/') {
      lineComment = true;
      index++;
      continue;
    }
    if (char === '/' && next === '*') {
      blockComment = true;
      index++;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '{') depth++;
    if (char === '}' && --depth === 0) {
      return { start: brace, end: index };
    }
  }
  return null;
}

function mainReturnType(source, mainName = 'main') {
  const escape = String(mainName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(
    `\\bfn\\s+${escape}\\s*\\([\\s\\S]*?\\)\\s*->\\s*([A-Za-z_]\\w*)`,
  ).exec(source);
  return match?.[1] || null;
}

function structFieldForBuiltin(source, structName, builtin) {
  if (!structName) return null;
  const escape = String(structName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(
    `\\bstruct\\s+${escape}\\s*\\{([\\s\\S]*?)\\}`,
  ).exec(source);
  if (!match) return null;
  const field = new RegExp(
    `@builtin\\s*\\(\\s*${builtin}\\s*\\)\\s*([A-Za-z_]\\w*)\\s*:\\s*vec4\\s*<\\s*f32\\s*>`,
  ).exec(match[1]);
  return field?.[1] || null;
}

function patchVertexReversedDepth(source) {
  const range = findFunctionRange(source, 'main');
  if (!range) throw new Error('WGSL vertex shader has no main() function');
  const returnType = mainReturnType(source);
  const positionField = structFieldForBuiltin(source, returnType, 'position');
  if (!positionField) {
    throw new Error(
      `WGSL vertex output ${returnType || '(missing)'} has no vec4 builtin(position)`,
    );
  }
  const body = source.slice(range.start + 1, range.end);
  const matches = [...body.matchAll(/return\s+([A-Za-z_]\w*)\s*;/g)];
  if (matches.length === 0) {
    throw new Error('WGSL vertex main() has no named Varyings return');
  }
  const finalMatch = matches[matches.length - 1];
  const varying = finalMatch[1];
  const patched =
    `${varying}.${positionField}.z = ` +
    `${varying}.${positionField}.w - ${varying}.${positionField}.z;\n\t` +
    finalMatch[0];
  const at = range.start + 1 + finalMatch.index;
  return source.slice(0, at) + patched + source.slice(
    at + finalMatch[0].length,
  );
}

function patchFragmentOutput(source) {
  const range = findFunctionRange(source, 'main');
  if (!range) throw new Error('WGSL fragment shader has no main() function');
  const returnType = mainReturnType(source);
  const body = source.slice(range.start + 1, range.end);
  const struct = returnType
    ? new RegExp(
        `\\bstruct\\s+${returnType}\\s*\\{([\\s\\S]*?)\\}`,
      ).exec(source)?.[1] || null
    : null;
  const colorField = struct
    ? /@location\s*\(\s*0\s*\)\s*([A-Za-z_]\w*)\s*:\s*vec4\s*<\s*f32\s*>/.exec(
        struct,
      )?.[1] || null
    : null;
  if (struct) {
    if (!colorField) {
      throw new Error(
        `WGSL fragment output ${returnType} has no location(0) vec4<f32> color`,
      );
    }
    const matches = [...body.matchAll(/return\s+([A-Za-z_]\w*)\s*;/g)];
    if (matches.length === 0) {
      throw new Error('WGSL fragment main() has no named output return');
    }
    const finalMatch = matches[matches.length - 1];
    const output = finalMatch[1];
    const linear =
      `${output}.${colorField} = vec4<f32>( pow( max( ` +
      `${output}.${colorField}.rgb, vec3<f32>( 0.0 ) ), ` +
      `vec3<f32>( 2.2 ) ), ${output}.${colorField}.a );\n\t`;
    const at = range.start + 1 + finalMatch.index;
    return source.slice(0, at) + linear + finalMatch[0] +
      source.slice(at + finalMatch[0].length);
  }
  const matches = [...body.matchAll(/return\s+([^;]+);/g)];
  if (matches.length === 0) {
    throw new Error('WGSL fragment main() has no return expression');
  }
  const finalMatch = matches[matches.length - 1];
  const expression = finalMatch[1].trim();
  const replacement =
    `{ let cu_wgsl_srgb = ${expression}; ` +
    `let cu_wgsl_linear = vec4<f32>( pow( max( cu_wgsl_srgb.rgb, ` +
    `vec3<f32>( 0.0 ) ), vec3<f32>( 2.2 ) ), cu_wgsl_srgb.a ); ` +
    `return cu_wgsl_linear; }`;
  const at = range.start + 1 + finalMatch.index;
  return source.slice(0, at) + replacement +
    source.slice(at + finalMatch[0].length);
}

function wgslFragmentIsDisplayEncoded(source) {
  let withoutComments = '';
  let blockDepth = 0;
  for (let index = 0; index < source.length; index++) {
    const pair = source.slice(index, index + 2);
    if (blockDepth > 0) {
      if (pair === '/*') {
        blockDepth++;
        index++;
      } else if (pair === '*/') {
        blockDepth--;
        index++;
      } else if (source[index] === '\n') {
        withoutComments += '\n';
      }
      continue;
    }
    if (pair === '//') {
      while (index < source.length && source[index] !== '\n') index++;
      withoutComments += '\n';
    } else if (pair === '/*') {
      blockDepth = 1;
      index++;
    } else {
      withoutComments += source[index];
    }
  }
  return /\b(?:acesFilmicToneMapping|agxToneMapping|neutralToneMapping|reinhardToneMapping|cineonToneMapping|linearToneMapping|sRGBTransferOETF|linearToSRGB|linearToOutputTexel)\s*\(/i.test(
    withoutComments,
  );
}

function parseWgslLocationNames(source) {
  const result = Object.create(null);
  const range = findFunctionRange(source, 'main');
  if (!range) return result;
  const header = source.slice(0, range.start);
  const mainHeader = header.slice(header.lastIndexOf('fn main'));
  for (const match of mainHeader.matchAll(
    /@location\s*\(\s*(\d+)\s*\)\s*([A-Za-z_]\w*)\s*:/g,
  )) {
    result[Number(match[1])] = match[2];
  }
  const inputType = /\(\s*[A-Za-z_]\w*\s*:\s*([A-Za-z_]\w*)\s*\)/.exec(
    mainHeader,
  )?.[1];
  if (inputType) {
    const escape = inputType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const body = new RegExp(
      `\\bstruct\\s+${escape}\\s*\\{([\\s\\S]*?)\\}`,
    ).exec(source)?.[1] || '';
    for (const match of body.matchAll(
      /@location\s*\(\s*(\d+)\s*\)\s*([A-Za-z_]\w*)\s*:/g,
    )) {
      result[Number(match[1])] = match[2];
    }
  }
  return result;
}

function wgslVariableRecords(source) {
  const records = [];
  const pattern =
    /((?:@(?:group|binding)\s*\(\s*\d+\s*\)\s*)+)var\s*(?:<\s*([^>]+?)\s*>)?\s*([A-Za-z_]\w*)\s*(?::\s*([^;=]+?))?\s*(?=\=|;)/g;
  let match;
  while ((match = pattern.exec(source))) {
    const group = /@group\s*\(\s*(\d+)\s*\)/.exec(match[1]);
    const binding = /@binding\s*\(\s*(\d+)\s*\)/.exec(match[1]);
    if (!group || !binding) continue;
    const template = String(match[2] || '').trim();
    const type = String(match[4] || '').trim();
    let kind = null;
    if (/^uniform(?:\s|$)/.test(template)) kind = 'uniform';
    else if (/^sampler(?:_comparison)?\b/.test(type)) kind = 'sampler';
    else if (/^texture_(?:1d|2d|2d_array|3d|cube|cube_array|multisampled_2d)\b/.test(type)) {
      kind = 'texture';
    } else if (/^storage(?:\s|,|$)/.test(template)) {
      const access = template.slice('storage'.length).replace(/^\s*,\s*/, '').trim();
      if (access === '' || access === 'read') kind = 'buffer';
    }
    if (!kind) {
      throw new Error(
        `unsupported WGSL resource declaration ${match[3]} ` +
        `(@group(${group[1]}) @binding(${binding[1]}), type=${type || template || 'unknown'})`,
      );
    }
    records.push({
      attrStart: match.index,
      attrEnd: match.index + match[1].length,
      group: Number(group[1]),
      binding: Number(binding[1]),
      key: `${Number(group[1])}:${Number(binding[1])}`,
      kind,
      name: match[3],
    });
  }
  return records;
}

function rewriteWgslBindings(source, records, maps, stage) {
  let result = source;
  for (const record of [...records].sort((a, b) => b.attrStart - a.attrStart)) {
    let target;
    let group;
    if (record.kind === 'uniform') {
      target = (stage === 'vertex'
        ? maps.vsCbvBindings : maps.psCbvBindings)
        .find((entry) => entry.group === record.group &&
          entry.binding === record.binding);
      group = 0;
    } else if (record.kind === 'texture' || record.kind === 'buffer') {
      target = maps.srvBindings.find((entry) =>
        entry.group === record.group && entry.binding === record.binding);
      group = 1;
    } else {
      target = maps.samplerBindings.find((entry) =>
        entry.group === record.group && entry.binding === record.binding);
      group = 2;
    }
    if (!target) throw new Error(`missing WGSL binding map for ${record.key}`);
    const register = record.kind === 'uniform' ? target.slot & 3 : target.slot;
    const annotation = `@group(${group}) @binding(${register}) `;
    result = result.slice(0, record.attrStart) + annotation +
      result.slice(record.attrEnd);
  }
  return result;
}

export function normalizeWgslForD3d12(
  vertexCode,
  fragmentCode,
  options = {},
) {
  const stripEnable = (source) => String(source || '').replace(
    /^\s*enable\s+[^;\n]+;\s*$/gm,
    '',
  );
  let vertex = stripEnable(vertexCode);
  let fragment = stripEnable(fragmentCode);
  if (!/\bfn\s+main\s*\(/.test(vertex) ||
      !/\bfn\s+main\s*\(/.test(fragment)) {
    throw new Error('WebGPU render object has no live WGSL main() programs');
  }
  const vertexDeclarations = wgslVariableRecords(vertex);
  const fragmentDeclarations = wgslVariableRecords(fragment);
  const maps = {
    vsCbvBindings: [],
    psCbvBindings: [],
    srvBindings: [],
    samplerBindings: [],
  };
  const addUniform = (list, declaration, slot) => {
    if (!list.some((entry) => entry.group === declaration.group &&
        entry.binding === declaration.binding)) {
      list.push({
        group: declaration.group,
        binding: declaration.binding,
        slot,
      });
    }
  };
  for (const declaration of vertexDeclarations) {
    if (declaration.kind !== 'uniform') continue;
    const existing = maps.vsCbvBindings.find((entry) =>
      entry.group === declaration.group &&
      entry.binding === declaration.binding);
    if (!existing) {
      if (maps.vsCbvBindings.length >= 4) {
        throw new Error('WGSL vertex stage exceeds four uniform buffers');
      }
      addUniform(maps.vsCbvBindings, declaration,
        maps.vsCbvBindings.length);
    }
  }
  for (const declaration of fragmentDeclarations) {
    if (declaration.kind !== 'uniform') continue;
    const existing = maps.psCbvBindings.find((entry) =>
      entry.group === declaration.group &&
      entry.binding === declaration.binding);
    if (!existing) {
      if (maps.psCbvBindings.length >= 4) {
        throw new Error('WGSL fragment stage exceeds four uniform buffers');
      }
      addUniform(maps.psCbvBindings, declaration,
        4 + maps.psCbvBindings.length);
    }
  }
  const addShared = (list, declaration, kind, limit, label) => {
    if (!list.some((entry) => entry.group === declaration.group &&
        entry.binding === declaration.binding)) {
      if (list.length >= limit) throw new Error(
        `WGSL pipeline exceeds ${limit} ${label}`,
      );
      list.push({
        group: declaration.group,
        binding: declaration.binding,
        slot: list.length,
        kind,
      });
    }
  };
  for (const declarations of [vertexDeclarations, fragmentDeclarations]) {
    for (const declaration of declarations) {
      if (declaration.kind === 'texture' || declaration.kind === 'buffer') {
        addShared(maps.srvBindings, declaration, declaration.kind, 16,
          'shared SRV bindings');
      } else if (declaration.kind === 'sampler') {
        addShared(maps.samplerBindings, declaration, declaration.kind, 16,
          'shared sampler bindings');
      }
    }
  }
  vertex = rewriteWgslBindings(
    vertex, vertexDeclarations, maps, 'vertex');
  fragment = rewriteWgslBindings(
    fragment, fragmentDeclarations, maps, 'fragment');
  if (options.reversedDepthBuffer !== true) {
    vertex = patchVertexReversedDepth(vertex);
  }
  if (wgslFragmentIsDisplayEncoded(fragment)) {
    fragment = patchFragmentOutput(fragment);
  }
  return {
    sourceLang: 'wgsl',
    vertex,
    fragment,
    vertexInputs: parseWgslLocationNames(vertex),
    ...maps,
  };
}

function packedAttributeBytes(attribute) {
  const data = attribute?.isInterleavedBufferAttribute
    ? attribute.data : attribute;
  const source = data?.array;
  const itemSize = Number(attribute?.itemSize || 0);
  if (!source || !Number.isInteger(itemSize) || itemSize < 1 ||
      itemSize > 4) return null;
  const count = Number(attribute.count || data.count || 0);
  const version = `${Number(attribute.version || 0)}:` +
    `${Number(data.version || 0)}:${attribute.normalized === true ? 1 : 0}`;
  if (source instanceof Float32Array &&
      attribute.isInterleavedBufferAttribute !== true &&
      attribute.normalized !== true) {
    return {
      bytes: new Uint8Array(source.buffer, source.byteOffset, source.byteLength),
      version,
      count,
    };
  }
  const packed = new Float32Array(count * itemSize);
  const getterNames = ['getX', 'getY', 'getZ', 'getW'];
  const scale = attribute.normalized === true
    ? (source instanceof Uint8Array ? 255
      : source instanceof Int8Array ? 127
        : source instanceof Uint16Array ? 65535
          : source instanceof Int16Array ? 32767
            : source instanceof Uint32Array ? 4294967295 : 2147483647)
    : 1;
  const offset = Number(data.offset ?? attribute.offset ?? 0);
  const stride = Number(data.stride ?? itemSize);
  for (let row = 0; row < count; row++) {
    for (let component = 0; component < itemSize; component++) {
      let value;
      if (attribute.isInterleavedBufferAttribute === true) {
        value = source[offset + row * stride + component];
      } else if (typeof attribute[getterNames[component]] === 'function') {
        value = attribute[getterNames[component]](row);
      } else {
        value = source[row * itemSize + component];
      }
      packed[row * itemSize + component] =
        (Number(value) || 0) / scale;
    }
  }
  return {
    bytes: new Uint8Array(packed.buffer),
    version,
    count,
  };
}

function typedArrayBytes(value) {
  if (!value) return null;
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) {
    const converted = new Float32Array(value);
    return new Uint8Array(converted.buffer);
  }
  return null;
}

function bytesEqual(left, right) {
  if (left === right) return true;
  if (!left || !right || left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index++) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function constantBuffersForReflection(reflection) {
  const constantBuffers = reflection?.constantBuffers;
  if (Array.isArray(constantBuffers) && constantBuffers.length > 0) {
    return constantBuffers;
  }
  const cbuffers = reflection?.cbuffers;
  if (Array.isArray(cbuffers) && cbuffers.length > 0) return cbuffers;
  return constantBuffers ?? cbuffers ?? [];
}

function activeCbvSlots(record) {
  const slots = [];
  for (const [baseSlot, reflection] of [
    [0, record.vertexReflection],
    [4, record.fragmentReflection],
  ]) {
    for (const cbuffer of constantBuffersForReflection(reflection)) {
      const bindPoint = Number(cbuffer?.bindPoint);
      if (!Number.isInteger(bindPoint) || bindPoint < 0 || bindPoint >= 2) {
        continue;
      }
      const slot = baseSlot + bindPoint;
      if (!slots.includes(slot)) slots.push(slot);
    }
  }
  return slots.sort((left, right) => left - right);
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
    this._pendingCompileCount = 0;
    this._activeTransientMaterials = new Set();
    this._transientRetryCounts = new WeakMap();
    this._shaderModules = new Map();
    this._pipelines = new Map();
    this._geometry = new WeakMap();
    this._webgpuRuntime = new WeakMap();
    this._boneTextures = new WeakMap();
    this._nodeFrameUpdatedObjects = new WeakMap();
    this._modelViewScratch = new Float32Array(16);
    this._normalScratch = new Float32Array(9);
    this._callbackCache = new WeakMap();
    this._geometryBatchIds = new WeakMap();
    this._nextGeometryBatchId = 1;
    this._ringFrameId = -1;
    this._ringBatchToken = null;
    this._instanceCapacity = 0;
    this._cameraCapacity = 0;
    this._uniformCapacity = 0;
    this._instanceTableCpu = null;
    this._instanceTableFloats = null;
    this._instanceTableBuffer = null;
    this._cameraRingCpu = null;
    this._cameraRingBuffer = null;
    this._uniformRingCpu = null;
    this._uniformRingBuffer = null;
    this._instanceCursor = 0;
    this._cameraCursor = 0;
    this._uniformCursor = 0;
    this._retiredRingResources = [];
    this._frameCustomObjects = 0;
    this._frameCustomDrawCalls = 0;
    this._frameUniformRingUploads = 0;
    this._frameInstancedBatches = 0;
    this.lastTranspilerBackend = 'none';
    this.lastPassDiagnostics = null;
    this.diagnostics = [];
    this.permanentFailure = false;
    this.permanentFailureReason = '';
    this.stats = {
      customDrawCount: 0,
      customShaderMaterials: 0,
      customObjectCount: 0,
      lastFrameCustomObjects: 0,
      customInstancedBatchCount: 0,
      lastFrameCustomDrawCalls: 0,
      customUniformRingWrites: 0,
      lastFrameUniformRingUploads: 0,
      customSyncMs: 0,
    };
  }

  hasPendingCompiles() {
    return this.hasPendingWork();
  }

  hasPendingWork() {
    return this._pendingCompileCount > 0 ||
      this._activeTransientMaterials.size > 0;
  }

  _fail(material, message, permanent = false) {
    const diagnostic = {
      ok: false,
      material: material?.type || 'ShaderMaterial',
      message: String(message || 'custom shader compilation failed'),
    };
    const exists = this.diagnostics.some(
      (entry) => entry.material === diagnostic.material &&
        entry.message === diagnostic.message,
    );
    if (!exists) {
      this.diagnostics.push(diagnostic);
      if (this.diagnostics.length > 32) this.diagnostics.shift();
    }
    if (permanent) {
      this.permanentFailure = true;
      this.permanentFailureReason = diagnostic.message;
    }
    return diagnostic;
  }

  _pipelineFor(record, material, colorFormat = 'rgba16float',
               depthFormat = 'depth32float') {
    const color = typeof colorFormat === 'number'
      ? colorFormat
      : ({ rgba8unorm: 0, rgba16float: 1, rgba32float: 23 }[
          String(colorFormat).toLowerCase()
        ] ?? 1);
    const depth = typeof depthFormat === 'number'
      ? depthFormat
      : depthFormat === 'none' || depthFormat == null
        ? 0xFFFFFFFF
        : ({ depth32float: 8, 'depth32float-stencil8': 22 }[
            String(depthFormat).toLowerCase()
          ] ?? 8);
    const depthEnabled =
      depth !== 0xFFFFFFFF && material?.depthTest !== false;
    const depthWrite = depthEnabled && material?.depthWrite !== false;
    const state = {
      ...record.state,
      depthTest: depthEnabled ? 1 : 0,
      depthWrite: depthWrite ? 1 : 0,
      colorFormat: color,
      depthFormat: depth,
    };
    const topology = material.isPoints ? 2
      : (material.isLine || material.isLineSegments) ? 1 : 0;
    const key = [
      state.cullMode, state.depthTest, state.depthWrite, state.blendMode,
      state.colorFormat, state.depthFormat, topology,
    ].join(':');
    let pipeline = record.pipelines?.get(key);
    if (!pipeline) {
      const streamKey = (record.geometry?.streams || [])
        .map((s) => `${s.semanticName}${s.semanticIndex}:${s.format}:${s.stride}:${s.stepRate}`)
        .join('|');
      const globalKey = `${handleOf(record.vertexShader)}:${handleOf(record.fragmentShader)}:${key}:${streamKey}`;
      pipeline = this._pipelines.get(globalKey);
      if (!pipeline) {
        pipeline = this.gpu.createGraphicsPipeline({
          vertexShader: record.vertexShader,
          fragmentShader: record.fragmentShader,
          ...state,
          depthFunc: 6,
          topology,
          inputStreams: record.geometry.streams,
        });
        if (!handleOf(pipeline)) return null;
        this._pipelines.set(globalKey, pipeline);
      }
      record.pipelines ??= new Map();
      record.pipelines.set(key, pipeline);
    }
    return pipeline;
  }

  _standardUniforms(material, object, camera, scene) {
    const THREE = this.THREE;
    const color = (value, intensity = 1) => {
      const source = value?.isColor === true ? value : { r: 1, g: 1, b: 1 };
      return new Float32Array([
        Number(source.r || 0) * intensity,
        Number(source.g || 0) * intensity,
        Number(source.b || 0) * intensity,
      ]);
    };
    const packed = (values, stride) => {
      const result = new Float32Array(stride * values.length);
      for (let index = 0; index < values.length; index++) {
        result.set(values[index], index * stride);
      }
      return { __casimirPackedFloats: result };
    };
    const view = camera?.matrixWorldInverse?.elements;
    const transformDirection = (value, normalize = true) => {
      const x = Number(value?.x || 0);
      const y = Number(value?.y || 0);
      const z = Number(value?.z || 0);
      let rx = x, ry = y, rz = z;
      if (view?.length === 16) {
        rx = view[0] * x + view[4] * y + view[8] * z;
        ry = view[1] * x + view[5] * y + view[9] * z;
        rz = view[2] * x + view[6] * y + view[10] * z;
      }
      if (normalize) {
        const length = Math.hypot(rx, ry, rz) || 1;
        rx /= length; ry /= length; rz /= length;
      }
      return [rx, ry, rz];
    };
    const transformPoint = (value) => {
      const x = Number(value?.x || 0);
      const y = Number(value?.y || 0);
      const z = Number(value?.z || 0);
      if (view?.length !== 16) return [x, y, z];
      return [
        view[0] * x + view[4] * y + view[8] * z + view[12],
        view[1] * x + view[5] * y + view[9] * z + view[13],
        view[2] * x + view[6] * y + view[10] * z + view[14],
      ];
    };
    const worldPositionOf = (node) => {
      const elements = node?.matrixWorld?.elements;
      if (elements && elements.length >= 15) {
        return {
          x: Number(elements[12] || 0),
          y: Number(elements[13] || 0),
          z: Number(elements[14] || 0),
        };
      }
      return {
        x: Number(node?.position?.x || 0),
        y: Number(node?.position?.y || 0),
        z: Number(node?.position?.z || 0),
      };
    };
    const ambient = [0, 0, 0];
    const directional = [];
    const hemisphere = [];
    const points = [];
    scene?.traverseVisible?.((entry) => {
      if (!entry?.isLight || entry.visible === false) return;
      const intensity = Number.isFinite(entry.intensity) ? entry.intensity : 1;
      if (entry.isAmbientLight) {
        const value = color(entry.color, intensity);
        ambient[0] += value[0]; ambient[1] += value[1]; ambient[2] += value[2];
      } else if (entry.isHemisphereLight && hemisphere.length < 4) {
        const values = new Float32Array(12);
        values.set(transformDirection(worldPositionOf(entry)), 0);
        values.set(color(entry.color, intensity), 4);
        values.set(color(entry.groundColor, intensity), 8);
        hemisphere.push(values);
      } else if (entry.isDirectionalLight && directional.length < 4) {
        const world = worldPositionOf(entry);
        const target = entry.target ? worldPositionOf(entry.target) : { x: 0, y: 0, z: 0 };
        const direction = {
          x: world.x - target.x,
          y: world.y - target.y,
          z: world.z - target.z,
        };
        const values = new Float32Array(8);
        values.set(transformDirection(direction), 0);
        values.set(color(entry.color, intensity), 4);
        directional.push(values);
      } else if (entry.isPointLight && points.length < 4) {
        const world = worldPositionOf(entry);
        const values = new Float32Array(12);
        values.set(transformPoint(world), 0);
        values.set(color(entry.color, intensity), 4);
        values[7] = Number(entry.distance || 0);
        values[8] = Number.isFinite(entry.decay) ? entry.decay : 2;
        points.push(values);
      }
    });
    const uniforms = {
      opacity: material?.opacity ?? 1,
      diffuse: material?.color ?? { r: 1, g: 1, b: 1 },
      roughness: material?.roughness ?? 1,
      metalness: material?.metalness ?? 0,
      emissive: color(
        material?.emissive, material?.emissiveIntensity ?? 1,
      ),
      ior: material?.ior ?? 1.5,
      specularIntensity: material?.specularIntensity ?? 1,
      specularColor: color(
        material?.specularColor ?? { isColor: true, r: 1, g: 1, b: 1 }, 1,
      ),
      isOrthographic: camera?.isOrthographicCamera === true,
      clearcoat: material?.clearcoat ?? 0,
      clearcoatRoughness: material?.clearcoatRoughness ?? 0,
      envMapIntensity:
        (scene?.environmentIntensity == null ? 1 : scene.environmentIntensity) *
        (material?.envMapIntensity == null ? 1 : material.envMapIntensity),
      toneMappingExposure: this.sourceRenderer?.toneMappingExposure ??
        this.renderer?.toneMappingExposure ?? 1,
      ambientLightColor: new Float32Array(ambient),
      directionalLights: packed(directional, 8),
      hemisphereLights: packed(hemisphere, 12),
      pointLights: packed(points, 12),
      bindMatrix: object?.bindMatrix,
      bindMatrixInverse: object?.bindMatrixInverse,
      envMapRotation: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    };
    const textures = {
      map: material?.map,
      normalMap: material?.normalMap,
      roughnessMap: material?.roughnessMap,
      metalnessMap: material?.metalnessMap,
      aoMap: material?.aoMap,
      emissiveMap: material?.emissiveMap,
      alphaMap: material?.alphaMap,
      envMap: material?.envMap ?? scene?.__casimirPmremEnvironment ??
        scene?.environment ?? null,
      boneTexture: object?.skeleton?.boneTexture ?? null,
    };
    return { uniforms, textures };
  }

  _ensureBoneTexture(skeleton) {
    const data = skeleton?.boneMatrices;
    if (!(data instanceof Float32Array) || data.length === 0) return null;
    const pixelCount = Math.max(4, Math.ceil(data.length / 4));
    const size = Math.max(4, Math.ceil(Math.sqrt(pixelCount) / 4) * 4);
    let entry = this._boneTextures.get(skeleton);
    if (!entry || entry.size !== size) {
      const resource = this.gpu.createTexture({
        width: size,
        height: size,
        format: 'rgba32float',
        mipLevels: 1,
        arrayLayers: 1,
        usage:
          CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.COPY_DST,
      });
      if (!resource?.handle) return null;
      entry = {
        resource,
        size,
        uploaded: new Float32Array(size * size * 4),
      };
      this._boneTextures.set(skeleton, entry);
    }
    let changed = false;
    for (let index = 0; index < data.length; index++) {
      if (entry.uploaded[index] !== data[index]) {
        changed = true;
        break;
      }
    }
    if (changed) {
      const upload = new Float32Array(entry.size * entry.size * 4);
      upload.set(data);
      if (!this.gpu.writeTexture(
        entry.resource,
        { width: entry.size, height: entry.size },
        new Uint8Array(upload.buffer),
      )) return null;
      entry.uploaded = upload;
    }
    return entry.resource;
  }

  _standardTexture(name, resourceType, textures, object, material = null) {
    if (name === 'boneTexture' && object?.isSkinnedMesh) {
      return this._ensureBoneTexture(object.skeleton);
    }
    const isEnvSlot = name === 'envMap' || name === 'cu_envMip2' ||
      name === 'cu_envMip4' || name === 'cu_envIrradiance';
    const environment = isEnvSlot ? textures.envMap : null;
    if (environment && Number(resourceType) === 1 && name === 'envMap') {
      const upload = this.resolveTexture(environment);
      const generator = this.renderer?.createPmremGenerator?.();
      const atlas = generator?.ensureCubeUvAtlas?.(environment, upload);
      if (atlas?.gpuTexture) return atlas.gpuTexture;
    }
    if (environment && Number(resourceType) === 2) {
      const pmrem = environment.__casimirPmrem ?? null;
      if (pmrem) {
        if (name === 'cu_envIrradiance' && pmrem.irradiance?.handle) {
          return pmrem.irradiance;
        }
        const mips = Array.isArray(pmrem.mips) ? pmrem.mips : [];
        if (mips.length > 0) {
          const mipIndex = name === 'cu_envMip4'
            ? Math.min(4, mips.length - 1)
            : name === 'cu_envMip2'
              ? Math.min(2, mips.length - 1)
              : 0;
          const chosen = mips[mipIndex]?.gpuTexture ?? mips[mipIndex];
          if (chosen?.handle) return chosen;
        }
      }
      const envUpload = this.renderer?.resolveEnvironmentTexture?.(environment);
      if (envUpload?.isCube && envUpload.gpuTexture?.handle) {
        return envUpload.gpuTexture;
      }
    }
    const texture = textures[name];
    if (!texture?.isTexture) return null;
    return this.resolveTexture(texture)?.gpuTexture ?? null;
  }

  _ensureGeometry(geometry, normalized, reflection, renderObject = null) {
    let record = this._geometry.get(geometry);
    if (!record || record.geometryVersion !== geometry.version) {
      record = { geometryVersion: geometry.version, buffers: new Map(), index: null };
      this._geometry.set(geometry, record);
    }
    const wgsl = normalized.sourceLang === 'wgsl';
    const inputNames = wgsl ? [] : declaredVertexInputs(normalized.vertex);
    const renderAttributes = wgsl
      ? (renderObject?.getAttributes?.() || []) : [];
    const streams = [];
    const vertexBuffers = [];
    const strides = [];
    for (let index = 0; index < reflection.inputs.length; index++) {
      const input = reflection.inputs[index];
      const semantic = String(input.semanticName || '').toUpperCase();
      const semanticIndex = Number(input.semanticIndex) || 0;
      if (semantic.startsWith('SV_')) continue;
      let attributeName = null;
      if (!wgsl && semantic.startsWith('CU_ATTR_')) {
        const wanted = semantic.slice(8).toLowerCase();
        const attrKeys = Object.keys(geometry.attributes || {});
        attributeName = attrKeys.find((k) => k.toLowerCase() === wanted) || null;
      }
      if (!attributeName && !wgsl) {
        for (let nameIndex = 0; nameIndex < inputNames.length; nameIndex++) {
          if (semanticForAttribute(inputNames[nameIndex], nameIndex) ===
              `${semantic}${semanticIndex}`) {
            attributeName = inputNames[nameIndex];
            break;
          }
        }
      }
      if (!attributeName && wgsl && semantic.startsWith('TEXCOORD')) {
        const location = semanticIndex;
        const named = normalized.vertexInputs?.[location] || null;
        if (named && geometry.getAttribute?.(named)) {
          attributeName = named;
        } else {
          const ordered = renderAttributes[location];
          if (ordered) {
            const keys = Object.keys(geometry.attributes || {});
            attributeName = keys.find((key) =>
              geometry.getAttribute(key) === ordered) || null;
          }
        }
      }
      if (!attributeName && !wgsl) {
        attributeName = {
          POSITION0: 'position', POSITION: 'position',
          NORMAL0: 'normal', NORMAL: 'normal',
          TANGENT0: 'tangent', TANGENT: 'tangent',
          COLOR0: 'color', TEXCOORD0: 'uv', TEXCOORD1: 'uv2',
        }[`${semantic}${semanticIndex}`] || null;
      }
      const attribute = attributeName ? geometry.getAttribute?.(attributeName) : null;
      if (!attribute) {
        // WebGL2 / OpenGL ES 3.0 Spec §2.8: any active vertex shader input not
        // bound as an enabled VAO attribute legally receives the default
        // generic attribute value (0, 0, 0, 1). Synthesize a matching D3D12
        // vertex buffer so stock Three.js ShaderMaterials whose prelude/chunks
        // declare unused attributes (e.g. normal or uv) never fail IA layout.
        const posCount = Number(geometry.getAttribute?.('position')?.count || 0);
        const idxCount = Number(geometry.getIndex?.()?.count || 0);
        const vertexCount = Math.max(3, posCount || idxCount || 3);
        if (vertexCount > 2_000_000) return null;
        const mask = Number(input.mask || 0);
        const itemSize = mask === 1 ? 1 : mask <= 3 ? 2 : mask <= 7 ? 3 : 4;
        const fallbackKey = `__default_${semantic}_${semanticIndex}_${itemSize}`;
        let fallback = record.buffers.get(fallbackKey);
        const byteLength = vertexCount * itemSize * 4;
        if (!fallback || fallback.byteLength < byteLength) {
          const floats = new Float32Array(vertexCount * itemSize);
          if (itemSize === 4) {
            for (let v = 3; v < floats.length; v += 4) floats[v] = 1.0;
          }
          const bytes = new Uint8Array(
            floats.buffer,
            floats.byteOffset,
            floats.byteLength,
          );
          const resource = this.gpu.createBuffer({
            size: bytes.byteLength,
            usage: CASIMIR_GPU_USAGE.VERTEX | CASIMIR_GPU_USAGE.COPY_DST,
            data: bytes,
          });
          fallback = {
            resource,
            handle: handleOf(resource),
            version: `default:${vertexCount}:${itemSize}`,
            byteLength: bytes.byteLength,
          };
          record.buffers.set(fallbackKey, fallback);
        }
        const stride = itemSize * 4;
        const inputSlot = vertexBuffers.length;
        streams.push({
          semanticName: semantic,
          semanticIndex,
          format: formatForItemSize(itemSize),
          inputSlot,
          alignedByteOffset: 0,
          stride,
          stepRate: 0,
        });
        vertexBuffers.push(fallback.handle);
        strides.push(stride);
        continue;
      }
      let buffer = record.buffers.get(attributeName);
      const packed = packedAttributeBytes(attribute);
      if (!packed?.bytes?.byteLength) return null;
      const version = packed.version;
      if (!buffer || buffer.version !== version) {
        if (buffer && buffer.byteLength >= packed.bytes.byteLength) {
          this.gpu.writeBuffer(buffer.resource, 0, packed.bytes);
          buffer.version = version;
        } else {
          const resource = this.gpu.createBuffer({
            size: packed.bytes.byteLength,
            usage: CASIMIR_GPU_USAGE.VERTEX |
              CASIMIR_GPU_USAGE.COPY_DST,
            data: packed.bytes,
          });
          buffer = {
            resource,
            handle: handleOf(resource),
            version,
            byteLength: packed.bytes.byteLength,
          };
          record.buffers.set(attributeName, buffer);
        }
      }
      const stride = attribute.itemSize * 4;
      const inputSlot = vertexBuffers.length;
      streams.push({
        semanticName: semantic,
        semanticIndex,
        format: formatForItemSize(attribute.itemSize),
        inputSlot,
        alignedByteOffset: 0,
        stride,
        stepRate: attribute.isInstancedBufferAttribute === true ||
          attribute.data?.isInstancedInterleavedBuffer === true ? 1 : 0,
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
          usage: CASIMIR_GPU_USAGE.INDEX |
            CASIMIR_GPU_USAGE.COPY_DST,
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

  async _ensureShaderStage(sourceLang, stage, source) {
    const cacheKey = `${sourceLang}:${stage}:${source}`;
    let pending = this._shaderModules.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const shader = this.gpu.createShaderModule({
          source,
          sourceLang,
          stage,
          entryPoint: 'main',
        });
        if (!handleOf(shader)) {
          throw new Error(`${stage} shader module allocation failed`);
        }
        const reflection = await this._waitReflection(shader);
        if (!reflection || reflection.ok !== true) {
          const diagnostic = this.gpu.getLastShaderDiag?.();
          throw new Error(
            `${stage} ANGLE/DXC reflection failed for handle ${
              handleOf(shader)}: ${
              reflection?.error || diagnostic?.message || 'no diagnostic'}; ` +
              `diagnosticHandle=${Number(diagnostic?.shaderHandle || 0)}; ` +
              `reflection=${JSON.stringify(this._lastReflection)}`,
          );
        }
        return { shader, reflection };
      })();
      this._shaderModules.set(cacheKey, pending);
    }
    try {
      return await pending;
    } catch (error) {
      this._shaderModules.delete(cacheKey);
      throw error;
    }
  }

  async _waitReflection(shader) {
    let last = null;
    for (let frame = 0; frame < this.maxCompileFrames; frame++) {
      const reflection = this.gpu.getShaderReflection?.(shader);
      if (reflection) last = reflection;
      if (reflection?.ok) return reflection;
      if (reflection?.failed === true) {
        this._lastReflection = reflection;
        return reflection;
      }
      await nextFrame(this.onFrame);
    }
    this._lastReflection = last;
    return null;
  }

  _findRenderObject(object, material) {
    const collection =
      this.sourceRenderer?._renderObjects?._renderObjects ??
      this.sourceRenderer?._objects?._renderObjects;
    if (!collection || typeof collection[Symbol.iterator] !== 'function') {
      this.lastWebGpuRenderObjectSearch = {
        collection: String(collection?.constructor?.name || typeof collection),
        size: Number(collection?.size || 0),
      };
      return null;
    }
    const candidates = collection instanceof Map
      ? collection.values() : collection;
    const search = {
      collection: String(collection.constructor?.name || 'iterable'),
      size: Number(collection.size || 0),
      exact: 0,
      material: 0,
      programs: 0,
      sample: [],
    };
    let materialFallback = null;
    for (const renderObject of candidates) {
      if (search.sample.length < 4) {
        search.sample.push({
          object: renderObject?.object?.name || null,
          material: renderObject?.material?.type || null,
          materialMatch: renderObject?.material === material,
          objectMatch: renderObject?.object === object,
          pipelineKeys: renderObject?.pipeline
            ? Object.keys(renderObject.pipeline).slice(0, 8) : [],
          vertexProgram: renderObject?.pipeline?.vertexProgram
            ? Object.keys(renderObject.pipeline.vertexProgram).slice(0, 8) : [],
          vertexCode: Number(renderObject?.pipeline?.vertexProgram?.code?.length || 0),
          fragmentCode: Number(renderObject?.pipeline?.fragmentProgram?.code?.length || 0),
        });
      }
      const materialMatch = renderObject?.material === material ||
        renderObject?._sourceMaterial === material;
      const exact = renderObject?.object === object && materialMatch;
      if (exact) search.exact++;
      if (materialMatch) search.material++;
      const hasPrograms = !!renderObject?.pipeline?.vertexProgram?.code &&
        !!renderObject?.pipeline?.fragmentProgram?.code;
      if (hasPrograms) search.programs++;
      if (!hasPrograms) continue;
      if (exact) {
        this.lastWebGpuRenderObjectSearch = search;
        return renderObject;
      }
      if (!materialFallback && materialMatch) {
        materialFallback = renderObject;
      }
    }
    this.lastWebGpuRenderObjectSearch = search;
    return materialFallback;
  }

  _invalidateChangedWebGpuRecord(material, object) {
    const record = this._materials.get(material);
    if (!record?.webgpu) return record;
    const versionChanged =
      Number(material.version || 0) !== Number(record.materialVersion || 0);
    const liveCode =
      this._findRenderObject(object, material)?.pipeline
        ?.fragmentProgram?.code;
    const sourceChanged = liveCode != null &&
      liveCode !== record.fragmentProgramCode;
    if (versionChanged || sourceChanged) {
      this._materials.delete(material);
      return null;
    }
    return record;
  }

  compile(material, geometry, object = null, camera = null, scene = null) {
    const existing = this._materials.get(material);
    if (existing?.ready) return Promise.resolve(existing);
    if (existing?.promise) return existing.promise;
    const record = { ready: false };
    const promise = (async () => {
      this._pendingCompileCount++;
      let transientKind = '';
      try {
        const webgpu = this.sourceRenderer?.isWebGPURenderer === true &&
          hasCustomNodeMaterial(material);
        const renderObject = webgpu
          ? this._findRenderObject(object, material) : null;
        let normalized = null;
        if (webgpu) {
          if (!renderObject) {
            const drawingPipeline =
              this.sourceRenderer?.drawingPipeline;
            const gpuDrivenWithoutStandard =
              (drawingPipeline?.isMeshletDrawingPipeline === true ||
               drawingPipeline?.isVisibilityBufferDrawingPipeline === true) &&
              drawingPipeline?.isStandardDrawingPipeline !== true &&
              drawingPipeline?.constructor?.name !==
                'StandardDrawingPipeline';
            if (gpuDrivenWithoutStandard &&
                this.renderer?.hotSwapSucceeded !== true) {
              throw new Error(
                'GPU-driven drawing pipeline has no StandardDrawingPipeline ' +
                'render object for this custom node material',
              );
            }
            transientKind = 'webgpu-render-object';
            try {
              this.sourceRenderer?.compileAsync?.(
                object,
                camera,
                scene,
              )?.catch?.(() => {});
            } catch {}
            throw new Error(
              'no live WebGPU RenderObject with compiled WGSL programs was found; ' +
              JSON.stringify(this.lastWebGpuRenderObjectSearch || null),
            );
          }
          const vertexCode =
            renderObject.pipeline.vertexProgram.code;
          const fragmentCode =
            renderObject.pipeline.fragmentProgram.code;
          record.materialVersion = Number(material.version || 0);
          record.fragmentProgramCode = fragmentCode;
          normalized = normalizeWgslForD3d12(vertexCode, fragmentCode, {
            reversedDepthBuffer: false,
          });
          record.renderObject = renderObject;
        } else {
          normalized = normalizeThreeShader(material, {
            THREE: this.THREE, renderer: this.renderer,
            sourceRenderer: this.sourceRenderer,
            chunks: this.THREE?.ShaderChunk,
            compileContext: { object, camera, scene },
          });
          if (!normalized) {
            if (isOnBeforeCompileMaterial(material)) {
              transientKind = 'on-before-compile-unmaterialized';
            }
            throw new Error('no Three.js GLSL source is available');
          }
        }
        record.webgpu = webgpu;
        record.normalized = normalized;
        record.types = {
          vertex: webgpu ? {} : uniformTypeMap(normalized.vertex),
          fragment: webgpu ? {} : uniformTypeMap(normalized.fragment),
        };
        const sourceLang = webgpu ? 'wgsl' : 'glsl-es-300';
        const vertexStage = await this._ensureShaderStage(
          sourceLang, 'vertex', normalized.vertex,
        );
        const fragmentStage = await this._ensureShaderStage(
          sourceLang, 'fragment', normalized.fragment,
        );
        record.vertexShader = vertexStage.shader;
        record.fragmentShader = fragmentStage.shader;
        const vertexReflection = vertexStage.reflection;
        const fragmentReflection = fragmentStage.reflection;
        record.vertexReflection = vertexReflection;
        record.fragmentReflection = fragmentReflection;
        record.activeCbvSlots = activeCbvSlots(record);
        const transpilerDiag = this.gpu.getLastShaderDiag?.();
        const backend = /^transpiler=([^;]+)/.exec(
          String(transpilerDiag?.message || ''),
        )?.[1];
        if (backend) {
          this.lastTranspilerBackend = backend.replace(
            /-(?:memory|disk)-cache$/, '');
        }
        const geometryRecord = this._ensureGeometry(
          geometry, normalized, vertexReflection, renderObject);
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
        const pipeline = this._pipelineFor(record, material, 1, 8);
        if (!handleOf(pipeline)) {
          throw new Error('graphics pipeline allocation failed');
        }
        record.pipeline = pipeline;
        record.uniformBuffers = new Array(8).fill(null);
        record.uniformBufferSnapshots = new Array(8).fill(null);
        record.objectUniformBuffers = new WeakMap();
        if (webgpu) {
          record.webgpuSeedRuntime = {
            cbvs: new Array(8).fill(null),
            storage: new WeakMap(),
            bindings: null,
            readyAt: performance.now() + 100,
          };
        }
        record.ready = true;
        this._activeTransientMaterials.delete(material);
        this.stats.customShaderMaterials++;
        return record;
      } catch (error) {
        const previous = Number(
          this._transientRetryCounts.get(material) || 0,
        );
        const retryLimit = this.renderer?.hotSwapSucceeded === true
          ? 24
          : Math.min(2, 24);
        const transient = transientKind !== '' && previous < retryLimit;
        if (transientKind !== '') {
          this._transientRetryCounts.set(material, previous + 1);
        }
        if (transient) {
          this._activeTransientMaterials.add(material);
        } else {
          this._activeTransientMaterials.delete(material);
        }
        record.error = this._fail(
          material,
          error?.message || error,
          !transient,
        );
        record.transientRetry = transient;
        if (transient) this._materials.delete(material);
        return record;
      } finally {
        this._pendingCompileCount = Math.max(
          0,
          this._pendingCompileCount - 1,
        );
      }
    })();
    record.promise = promise;
    this._materials.set(material, record);
    if (record.transientRetry === true) this._materials.delete(material);
    return promise;
  }

  _packStageBuffers(record, uniforms, builtins) {
    // Slots 0..1 bind VS b0..b1; slots 4..5 bind PS b0..b1.
    const buffers = new Array(8).fill(null);
    for (const [stageName, baseSlot, reflection, types] of [
      ['vertex', 0, record.vertexReflection, record.types.vertex],
      ['fragment', 4, record.fragmentReflection, record.types.fragment],
    ]) {
      for (const cbuffer of constantBuffersForReflection(reflection)) {
        const bindPoint = Number(cbuffer.bindPoint);
        if (!Number.isInteger(bindPoint) || bindPoint < 0 || bindPoint >= 2) {
          continue;
        }
        const slot = baseSlot + bindPoint;
        buffers[slot] ??= new Uint8Array(4096);
        const packed = packCbuffer(cbuffer, uniforms, {
          types, builtins: { ...builtins, ...builtins[stageName] },
        });
        buffers[slot].set(packed, 0);
      }
    }
    return buffers;
  }

  _isCustomCallback(callback, owner) {
    if (typeof callback !== 'function') return false;
    let value = this._callbackCache.get(callback);
    if (value === undefined) {
      value = callback !== owner?.constructor?.prototype?.onBeforeRender &&
        !/^\s*(?:function\s*\w*\s*\([^)]*\)|(?:\([^)]*\)|[A-Za-z_$]\w*)\s*=>)\s*\{\s*\}\s*$/.test(
          String(callback),
        );
      this._callbackCache.set(callback, value);
    }
    return value;
  }

  beginFrame(frameId = Number(this.renderer?._frameIndex ?? 0)) {
    const resolved = Number(frameId) || 0;
    const batchToken = this.renderer?._frameBatch || null;
    if (this._ringFrameId === resolved &&
        this._ringBatchToken === batchToken) return false;
    this._ringFrameId = resolved;
    this._ringBatchToken = batchToken;
    this._instanceCursor = 0;
    this._cameraCursor = 0;
    this._uniformCursor = 0;
    this._frameCustomObjects = 0;
    this._frameCustomDrawCalls = 0;
    this._frameUniformRingUploads = 0;
    this._frameInstancedBatches = 0;
    return true;
  }

  commitFrame() {
    if (this._retiredRingResources.length === 0) return;
    let write = 0;
    for (let index = 0; index < this._retiredRingResources.length; index++) {
      const entry = this._retiredRingResources[index];
      entry.framesLeft--;
      if (entry.framesLeft <= 0) {
        this.gpu.destroy?.(entry.resource);
      } else {
        this._retiredRingResources[write++] = entry;
      }
    }
    this._retiredRingResources.length = write;
  }

  _growRing(kind, requiredBytes) {
    const fields = kind === 'instance'
      ? {
          capacity: '_instanceCapacity',
          cpu: '_instanceTableCpu',
          buffer: '_instanceTableBuffer',
          used: () => this._instanceCursor * 64,
        }
      : kind === 'camera'
        ? {
            capacity: '_cameraCapacity',
            cpu: '_cameraRingCpu',
            buffer: '_cameraRingBuffer',
            used: () => this._cameraCursor,
          }
        : {
            capacity: '_uniformCapacity',
            cpu: '_uniformRingCpu',
            buffer: '_uniformRingBuffer',
            used: () => this._uniformCursor,
          };
    const capacity = Number(this[fields.capacity] || 0);
    const alignedRequired = Math.ceil(requiredBytes / 256) * 256;
    if (capacity >= alignedRequired && this[fields.buffer]) return false;
    const initialMin = kind === 'camera' ? 4096 : 65536;
    const nextCapacity = Math.max(
      alignedRequired,
      256,
      capacity > 0 ? capacity * 2 : initialMin,
    );
    const nextCpu = new Uint8Array(nextCapacity);
    const oldCpu = this[fields.cpu];
    const preserved = Math.min(
      Number(fields.used()), oldCpu?.byteLength || 0, nextCapacity,
    );
    if (oldCpu && preserved > 0) {
      nextCpu.set(oldCpu.subarray(0, preserved), 0);
    }
    if (this[fields.buffer]) {
      this._retiredRingResources.push({
        resource: this[fields.buffer],
        framesLeft: 4,
      });
    }
    const resource = this.gpu.createBuffer({
      size: nextCapacity,
      usage: CASIMIR_GPU_USAGE.COPY_DST,
    });
    this[fields.capacity] = nextCapacity;
    this[fields.cpu] = nextCpu;
    this[fields.buffer] = resource;
    if (kind === 'instance') {
      this._instanceTableFloats = new Float32Array(nextCpu.buffer);
    }
    return true;
  }

  _packUniformRingSlice(record, uniforms, builtins) {
    const offsets = new Array(8).fill(0);
    const allocated = new Uint8Array(8);
    for (const [stageName, baseSlot, reflection, types] of [
      ['vertex', 0, record.vertexReflection, record.types.vertex],
      ['fragment', 4, record.fragmentReflection, record.types.fragment],
    ]) {
      for (const cbuffer of constantBuffersForReflection(reflection)) {
        const bindPoint = Number(cbuffer.bindPoint);
        if (!Number.isInteger(bindPoint) || bindPoint < 0 || bindPoint >= 2) {
          continue;
        }
        const slot = baseSlot + bindPoint;
        const sizeBytes = Math.max(
          256, Math.ceil(Number(cbuffer.sizeBytes || 0) / 256) * 256,
        );
        let byteOffset = offsets[slot];
        if (allocated[slot] === 0) {
          byteOffset = Math.ceil(this._uniformCursor / 256) * 256;
          this._uniformCursor = byteOffset + sizeBytes;
          this._growRing('uniform', this._uniformCursor);
          offsets[slot] = byteOffset;
          allocated[slot] = 1;
        }
        packCbufferInto(
          cbuffer,
          uniforms,
          {
            types,
            builtins: { ...builtins, ...builtins[stageName] },
            skipVariables: STANDARD_CBUFFER_FIELDS,
          },
          this._uniformRingCpu,
          byteOffset,
        );
      }
    }
    return offsets;
  }

  _preparePassMaterial(
    record, material, object, camera, scene, options = {},
  ) {
    if (this.lastPassDiagnostics === null) {
      this.lastPassDiagnostics = {
        vertexCbufferVars: [
          ...(record.vertexReflection.cbuffers || []),
        ].flatMap((cbuffer) =>
          (cbuffer.vars || []).map((variable) => variable.name)),
        fragmentCbufferVars: [
          ...(record.fragmentReflection.cbuffers || []),
        ].flatMap((cbuffer) =>
          (cbuffer.vars || []).map((variable) => variable.name)),
      };
    }
    const baseUniforms = mergeThreeShaderUniforms(
      material,
      record.normalized.uniforms,
      this.sourceRenderer,
    );
    const onBeforeCompile = isOnBeforeCompileMaterial(material);
    const standard = onBeforeCompile
      ? this._standardUniforms(material, object, camera, scene)
      : { uniforms: {}, textures: {} };
    const uniforms = onBeforeCompile
      ? { ...baseUniforms, ...standard.uniforms }
      : baseUniforms;
    const cameraElements = camera?.matrixWorld?.elements;
    const builtins = {
      cameraPosition: cameraElements?.length === 16
        ? {
            x: Number(cameraElements[12] || 0),
            y: Number(cameraElements[13] || 0),
            z: Number(cameraElements[14] || 0),
          }
        : (camera?.position || { x: 0, y: 0, z: 0 }),
      toneMappingExposure: this.sourceRenderer?.toneMappingExposure ??
        this.renderer?.toneMappingExposure ?? 1,
      ...standard.uniforms,
    };
    const uniformOffsets = this._packUniformRingSlice(
      record, uniforms, builtins,
    );
    const srvTextures = new Array(16).fill(0);
    const samplerModes = new Array(16).fill(0);
    const resources = [
      ...(record.vertexReflection.resources || []),
      ...(record.fragmentReflection.resources || []),
    ];
    for (const resource of resources) {
      if (resource.bindPoint >= 16 ||
          ![1, 2].includes(Number(resource.type))) continue;
      const name = stripReflectionPrefix(resource.name);
      let resourceTexture = null;
      let texture = null;
      if (onBeforeCompile) {
        resourceTexture = this._standardTexture(
          name, resource.type, standard.textures, object, material,
        );
        if (resourceTexture) {
          const sourceTex =
            standard.textures?.[name] ?? bindingValue(uniforms, name);
          texture = sourceTex?.isTexture
            ? sourceTex
            : { isTexture: true, magFilter: 1006, minFilter: 1006 };
        }
      }
      if (!resourceTexture) texture = bindingValue(uniforms, name);
      if (!texture?.isTexture && !resourceTexture) continue;
      if (texture?.isVideoTexture === true) texture.update?.();
      const upload = resourceTexture
        ? { gpuTexture: resourceTexture }
        : this.resolveTexture(texture);
      if (!upload?.gpuTexture) continue;
      srvTextures[resource.bindPoint] = handleOf(upload.gpuTexture);
      samplerModes[resource.bindPoint] = encodeSamplerMode(texture);
    }
    return {
      material,
      onBeforeCompile,
      usedCbvSlots: record.activeCbvSlots || [],
      uniformOffsets,
      srvTextures,
      samplerModes,
      blendMode: record.state.blendMode,
    };
  }

  _bindingLookup(renderObject, runtime) {
    const groups = renderObject.getBindings?.() || [];
    if (runtime.bindings) return runtime.bindings;
    const lookup = new Map();
    groups.forEach((group, groupPosition) => {
      const groupIndex = Number.isInteger(group?.index)
        ? group.index : groupPosition;
      (group?.bindings || []).forEach((binding, bindingPosition) => {
        const bindingIndex = Number.isInteger(binding?.index)
          ? binding.index : bindingPosition;
        lookup.set(`${groupIndex}:${bindingIndex}`, binding);
      });
    });
    runtime.bindings = lookup;
    return lookup;
  }

  _prepareNodeFrame(renderObject, object, material, camera) {
    const nodes = this.sourceRenderer?._nodes;
    const nodeFrame = nodes?.nodeFrame;
    if (!nodes || !nodeFrame) return false;
    const batchToken = this.renderer?._frameBatch ?? null;
    let updatedObjects = batchToken
      ? this._nodeFrameUpdatedObjects.get(batchToken)
      : null;
    if (!updatedObjects) {
      updatedObjects = new WeakSet();
      if (batchToken) {
        this._nodeFrameUpdatedObjects.set(batchToken, updatedObjects);
      }
      nodeFrame.renderer = this.sourceRenderer;
      nodeFrame.scene = renderObject.scene;
      nodeFrame.camera = camera;
      nodeFrame.renderId = Number(nodeFrame.renderId || 0) + 1;
      if (typeof nodeFrame.update === 'function') nodeFrame.update();
    }
    nodeFrame.renderer = this.sourceRenderer;
    nodeFrame.scene = renderObject.scene;
    nodeFrame.object = object;
    nodeFrame.material = renderObject.material || material;
    nodeFrame.camera = camera;
    if (typeof nodes.updateBefore === 'function' &&
        !updatedObjects.has(renderObject)) {
      nodes.updateBefore(renderObject);
      updatedObjects.add(renderObject);
    }
    if (typeof nodes.updateForRender === 'function') {
      nodes.updateForRender(renderObject);
    }
    return true;
  }

  _uploadWebGpuCbv(runtime, slot, bytes) {
    if (!bytes?.byteLength) return 0;
    const paddedLength = Math.max(256, Math.ceil(bytes.byteLength / 256) * 256);
    let entry = runtime.cbvs[slot];
    if (!entry || entry.byteLength < paddedLength) {
      const scratch = new Uint8Array(paddedLength);
      scratch.set(bytes);
      const resource = this.gpu.createBuffer({
        size: paddedLength,
        usage: CASIMIR_GPU_USAGE.COPY_DST,
        data: scratch,
      });
      entry = {
        resource,
        handle: handleOf(resource),
        byteLength: paddedLength,
        scratch,
        uploaded: new Uint8Array(scratch),
      };
      runtime.cbvs[slot] = entry;
      runtime.readyAt = Math.max(
        Number(runtime.readyAt || 0), performance.now() + 64);
    } else {
      entry.scratch.fill(0);
      entry.scratch.set(bytes);
      if (!bytesEqual(entry.uploaded, entry.scratch)) {
        this.gpu.writeBuffer(entry.resource, 0, entry.scratch);
        entry.uploaded.set(entry.scratch);
      }
    }
    return entry.handle;
  }

  _uploadWebGpuStorage(runtime, binding) {
    const attribute = binding.attribute;
    const raw = attribute?.array ?? binding.buffer ?? binding.value;
    const bytes = typedArrayBytes(raw);
    if (!bytes?.byteLength) return 0;
    const size = Math.max(256, Math.ceil(bytes.byteLength / 256) * 256);
    let entry = runtime.storage.get(binding);
    const version = Number.isInteger(attribute?.version)
      ? attribute.version
      : Number.isInteger(binding?.version)
        ? binding.version
        : null;
    if (!entry || entry.byteLength < size) {
      const scratch = new Uint8Array(size);
      scratch.set(bytes);
      const resource = this.gpu.createBuffer({
        size,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: scratch,
      });
      entry = {
        resource,
        handle: handleOf(resource),
        byteLength: size,
        dataLength: bytes.byteLength,
        version,
        scratch,
        uploaded: new Uint8Array(scratch),
      };
      runtime.storage.set(binding, entry);
      runtime.readyAt = Math.max(
        Number(runtime.readyAt || 0), performance.now() + 64);
    } else {
      const staticVersion = version !== null &&
        entry.version === version &&
        entry.dataLength === bytes.byteLength;
      if (staticVersion) return entry.handle;
      entry.scratch.fill(0);
      entry.scratch.set(bytes);
      if (!bytesEqual(entry.uploaded, entry.scratch)) {
        this.gpu.writeBuffer(entry.resource, 0, entry.scratch);
        entry.uploaded.set(entry.scratch);
      }
      entry.version = version;
      entry.dataLength = bytes.byteLength;
    }
    return entry.handle;
  }

  _beginWebGpuDraw(record, material, object, camera, geometry) {
    const renderObject = record.renderObject?.object === object
      ? record.renderObject
      : this._findRenderObject(object, material);
    if (!renderObject) {
      this._fail(material, `no live WebGPU RenderObject for ${object?.name || material?.type}`);
      return null;
    }
    try {
      if (!this._prepareNodeFrame(renderObject, object, material, camera)) {
        throw new Error('WebGPURenderer has no live NodeManager nodeFrame');
      }
    } catch (error) {
      this._fail(material, `WebGPU TSL node update failed: ${error?.message || error}`);
      return null;
    }
    let runtime = this._webgpuRuntime.get(renderObject);
    if (!runtime) {
      runtime = record.webgpuSeedRuntime || {
        cbvs: new Array(8).fill(null),
        storage: new WeakMap(),
        bindings: null,
      };
      if (record.webgpuSeedRuntime) {
        record.webgpuSeedRuntime = null;
      }
      this._webgpuRuntime.set(renderObject, runtime);
    }
    const casimirFrame = Number(this.renderer?._frameIndex || 0);
    const dryRun = !!this.renderer?._dryRunPending ||
      this.renderer?._dryRunThisFrame === true;
    if (!dryRun && performance.now() < Number(runtime.readyAt || 0)) {
      return null;
    }
    const bindings = this._bindingLookup(renderObject, runtime);
    const cbvHandles = new Array(8).fill(0);
    const srvTextures = new Array(16).fill(0);
    const samplerModes = new Array(16).fill(0);
    const nodeManager = this.sourceRenderer?._nodes;
    for (const entry of [
      ...(record.normalized.vsCbvBindings || []),
      ...(record.normalized.psCbvBindings || []),
    ]) {
      const binding = bindings.get(`${entry.group}:${entry.binding}`);
      if (!binding) {
        this._fail(material,
          `missing live WebGPU uniform binding @group(${entry.group}) @binding(${entry.binding})`);
        return null;
      }
      try {
        if (binding.isNodeUniformsGroup || binding.isNodeUniformBuffer) {
          nodeManager?.updateGroup?.(binding);
        }
        binding.update?.();
      } catch (error) {
        this._fail(material,
          `WebGPU uniform update failed for @group(${entry.group}) @binding(${entry.binding}): ${error?.message || error}`);
        return null;
      }
      const bytes = typedArrayBytes(binding.buffer ?? binding.value);
      if (!bytes?.byteLength) {
        this._fail(material,
          `WebGPU uniform binding @group(${entry.group}) @binding(${entry.binding}) has no packed buffer`);
        return null;
      }
      cbvHandles[entry.slot] = this._uploadWebGpuCbv(
        runtime, entry.slot, bytes);
    }
    for (const entry of record.normalized.srvBindings || []) {
      const binding = bindings.get(`${entry.group}:${entry.binding}`);
      if (!binding) {
        this._fail(material,
          `missing live WebGPU SRV binding @group(${entry.group}) @binding(${entry.binding})`);
        return null;
      }
      if (binding.isSampledTexture || binding.texture?.isTexture) {
        try {
          binding.update?.();
        } catch {}
        const texture = binding.texture;
        const upload = this.resolveTexture(texture);
        if (!upload?.gpuTexture) {
          const gpuOnlyTexture = texture?.isRenderTargetTexture === true ||
            texture?.isStorageTexture === true ||
            texture?.isData3DTexture === true ||
            (!texture?.image && !texture?.source?.data);
          this._fail(material,
            `${gpuOnlyTexture
              ? 'unresolvable-gpu-producer-texture'
              : 'WebGPU texture upload failed'}: @group(${entry.group}) @binding(${entry.binding})`,
            gpuOnlyTexture);
          return null;
        }
        srvTextures[entry.slot] = handleOf(upload.gpuTexture);
      } else if (binding.isStorageBuffer || binding.attribute ||
          binding.buffer || binding.value) {
        const handle = this._uploadWebGpuStorage(runtime, binding);
        if (!handle) {
          this._fail(material,
            `WebGPU storage buffer @group(${entry.group}) @binding(${entry.binding}) is empty`);
          return null;
        }
        srvTextures[entry.slot] = handle;
      } else {
        this._fail(material,
          `unsupported live WebGPU SRV binding @group(${entry.group}) @binding(${entry.binding})`);
        return null;
      }
    }
    for (const entry of record.normalized.samplerBindings || []) {
      const binding = bindings.get(`${entry.group}:${entry.binding}`);
      if (!binding) {
        this._fail(material,
          `missing live WebGPU sampler binding @group(${entry.group}) @binding(${entry.binding})`);
        return null;
      }
      samplerModes[entry.slot] = encodeSamplerMode(binding.texture);
    }
    const geo = this._ensureGeometry(
      geometry, record.normalized, record.vertexReflection, renderObject) ||
      record.geometry;
    if (!geo?.vertexBuffers) return null;
    if (!dryRun && performance.now() < Number(runtime.readyAt || 0)) {
      return null;
    }
    return {
      material,
      pipeline: record.pipeline,
      vertexBuffers: geo.vertexBuffers,
      vertexBufferOffsets: new Array(geo.vertexBuffers.length).fill(0),
      vertexBufferStrides: geo.strides,
      indexBuffer: geo.index?.handle || 0,
      indexFormat: geo.index?.format || 0,
      indexOffsetBytes: 0,
      indexOrVertexCount: geo.index?.count ||
        geometry.getAttribute('position')?.count ||
        (Number.isFinite(geometry.drawRange?.count) &&
          geometry.drawRange.count > 0 ? geometry.drawRange.count : 3),
      instanceCount: object.isInstancedMesh ? object.count : 1,
      firstIndexOrVertex: 0,
      baseVertex: 0,
      cbvHandles,
      cbvOffsets: new Array(8).fill(0),
      srvTextures,
      samplerModes,
      renderOrder: Number(material.renderOrder ?? object.renderOrder ?? 0),
      transparent: material.transparent === true,
      blendMode: record.state.blendMode,
    };
  }

  collectPassDraws(requests, camera, options = {}) {
    const startedAt = performance.now();
    this.beginFrame();
    this.renderer?._frameBatch?.bridges?.add?.(this);
    const draws = [];
    const groups = [];
    const batchGroups = new Map();
    const materialTemplates = new Map();
    const geometryCaches = new Map();
    const scene = options.scene ?? null;
    const targetColorFormat = options.colorFormat ?? 'rgba16float';
    const targetDepthFormatFor = (material) => options.depthFormat ??
      (material.depthTest === false && material.depthWrite === false
        ? 'none' : 'depth32float');

    for (let index = 0; index < requests.length; index += 2) {
      const object = requests[index];
      const material = requests[index + 1];
      const geometry = object?.geometry;
      let record = this._invalidateChangedWebGpuRecord(material, object);
      if (!record && geometry) {
        this.compile(material, geometry, object, camera, scene);
        continue;
      }
      if (!record?.ready) continue;
      if (record.webgpu) {
        const draw = this.beginDraw(material, object, camera, options);
        if (draw?.indexOrVertexCount > 0) {
          draws.push(draw);
          this._frameCustomObjects++;
          this._frameCustomDrawCalls++;
          this.stats.customObjectCount++;
        }
        continue;
      }
      const isInstanced = object.isInstancedMesh === true;
      const instArray = isInstanced ? object.instanceMatrix?.array : null;
      const objectInstanceCount = isInstanced
        ? Math.max(
            0,
            Math.min(
              Math.trunc(
                Number(object.count ?? object.instanceMatrix?.count ?? 0),
              ),
              instArray?.length >= 16 ? Math.floor(instArray.length / 16) : 0,
            ),
          )
        : 1;
      if (objectInstanceCount <= 0) continue;

      const objectCallback = this._isCustomCallback(
        object.onBeforeRender, object,
      );
      const materialCallback = this._isCustomCallback(
        material.onBeforeRender, material,
      );
      try {
        if (objectCallback) {
          object.onBeforeRender(
            this.sourceRenderer, scene, camera, geometry, material, null,
          );
        }
        if (materialCallback) {
          material.onBeforeRender(
            this.sourceRenderer, scene, camera, geometry, object, null,
          );
        }
      } catch (error) {
        this._fail(
          material, `onBeforeRender failed: ${error?.message || error}`,
        );
        continue;
      }

      const perObjectUniforms = objectCallback || materialCallback;
      let template = perObjectUniforms
        ? null : materialTemplates.get(material);
      if (!template) {
        template = this._preparePassMaterial(
          record, material, object, camera, scene, options,
        );
        template.pipeline = this._pipelineFor(
          record, material, targetColorFormat,
          targetDepthFormatFor(material),
        );
        if (!template.pipeline) continue;
        template.pipelineHandle = handleOf(template.pipeline);
        template.uniformKey = template.uniformOffsets.join(',');
        template.srvKey = template.srvTextures.join(',');
        template.samplerKey = template.samplerModes.join(',');
        template.outputEncodingMode =
          options.outputEncodingMode === 1 &&
          !template.onBeforeCompile ? 1 : 0;
        if (!perObjectUniforms) materialTemplates.set(material, template);
      }

      let geo;
      let geometryKey;
      if (template.lastGeometryInput === geometry) {
        geo = template.lastGeometry;
        geometryKey = template.lastGeometryKey;
      } else {
        let geometryCache = geometryCaches.get(record);
        if (!geometryCache) {
          geometryCache = new Map();
          geometryCaches.set(record, geometryCache);
        }
        geo = geometryCache.get(geometry);
        if (geo === undefined) {
          geo = this._ensureGeometry(
            geometry, record.normalized, record.vertexReflection, null,
          ) || record.geometry;
          geometryCache.set(geometry, geo);
        }
        if (!geo?.vertexBuffers) continue;
        geometryKey = this._geometryBatchIds.get(geometry);
        if (geometryKey === undefined) {
          geometryKey = this._nextGeometryBatchId++;
          this._geometryBatchIds.set(geometry, geometryKey);
        }
        template.lastGeometryInput = geometry;
        template.lastGeometry = geo;
        template.lastGeometryKey = geometryKey;
      }
      if (!geo?.vertexBuffers) continue;
      const indexFormat = (
        (template.outputEncodingMode << 31) |
        (1 << 30) |
        ((geo.index?.format || 0) & 1)
      ) >>> 0;
      const transparent = material.transparent === true;
      const renderOrder = Number(
        material.renderOrder ?? object.renderOrder ?? 0,
      );
      const batchable = !transparent && !isInstanced;
      const directBatch = template.lastDirectBatch;
      let group = batchable && directBatch &&
          directBatch.geometry === geo &&
          directBatch.indexFormat === indexFormat &&
          directBatch.renderOrder === renderOrder
        ? directBatch.group : null;
      let batchKey = '';
      if (!group && batchable) {
        batchKey = [
          template.pipelineHandle,
          geometryKey,
          indexFormat,
          template.uniformKey,
          template.srvKey,
          template.samplerKey,
          renderOrder,
        ].join('|');
        group = batchGroups.get(batchKey) || null;
      }
      if (!group) {
        group = {
          template,
          geometry: geo,
          indexFormat,
          transparent,
          renderOrder,
          members: [object],
          instanceCount: objectInstanceCount,
          batchable,
        };
        groups.push(group);
        if (batchable) batchGroups.set(batchKey, group);
      } else {
        group.members.push(object);
        group.instanceCount += objectInstanceCount;
      }
      if (batchable) {
        template.lastDirectBatch = { group, geometry: geo, indexFormat, renderOrder };
      }
    }

    const tableGroups = groups.filter((group) => group.instanceCount > 0);
    if (tableGroups.length > 0) {
      const cameraOffset = this._cameraCursor;
      this._cameraCursor = cameraOffset + 256;
      this._growRing('camera', this._cameraCursor);
      const cameraBytes = this._cameraRingCpu;
      const cameraView = new DataView(
        cameraBytes.buffer, cameraBytes.byteOffset + cameraOffset, 256,
      );
      const viewElements = camera?.matrixWorldInverse?.elements;
      const projectionElements = camera?.projectionMatrix?.elements;
      const hasView = viewElements?.length === 16;
      const hasProj = projectionElements?.length === 16;
      for (let index = 0; index < 16; index++) {
        cameraView.setFloat32(
          index * 4,
          hasView ? Number(viewElements[index]) : (index % 5 === 0 ? 1 : 0),
          true,
        );
        cameraView.setFloat32(
          64 + index * 4,
          hasProj ? Number(projectionElements[index]) : (index % 5 === 0 ? 1 : 0),
          true,
        );
      }
      const cameraElements = camera?.matrixWorld?.elements;
      cameraView.setFloat32(128, Number(cameraElements?.[12] || 0), true);
      cameraView.setFloat32(132, Number(cameraElements?.[13] || 0), true);
      cameraView.setFloat32(136, Number(cameraElements?.[14] || 0), true);
      cameraView.setFloat32(
        140,
        Number(
          this.sourceRenderer?.toneMappingExposure ??
          this.renderer?.toneMappingExposure ?? 1,
        ),
        true,
      );

      for (const group of tableGroups) {
        const baseInstance = this._instanceCursor;
        this._instanceCursor += group.instanceCount;
        this._growRing('instance', this._instanceCursor * 64);
        let writeIndex = baseInstance;
        for (let memberIndex = 0;
             memberIndex < group.members.length; memberIndex++) {
          const member = group.members[memberIndex];
          const elements = member.matrixWorld?.elements;
          const hasWorld = elements?.length === 16;
          if (member.isInstancedMesh === true) {
            const inst = member.instanceMatrix?.array;
            const count = Math.max(
              0,
              Math.min(
                Math.trunc(
                  Number(member.count ?? member.instanceMatrix?.count ?? 0),
                ),
                inst?.length >= 16 ? Math.floor(inst.length / 16) : 0,
              ),
            );
            const identityWorld = !hasWorld || (
              elements[0] === 1 && elements[1] === 0 &&
              elements[2] === 0 && elements[3] === 0 &&
              elements[4] === 0 && elements[5] === 1 &&
              elements[6] === 0 && elements[7] === 0 &&
              elements[8] === 0 && elements[9] === 0 &&
              elements[10] === 1 && elements[11] === 0 &&
              elements[12] === 0 && elements[13] === 0 &&
              elements[14] === 0 && elements[15] === 1
            );
            if (identityWorld && inst instanceof Float32Array) {
              this._instanceTableFloats.set(
                inst.subarray(0, count * 16),
                writeIndex * 16,
              );
              writeIndex += count;
            } else {
              for (let instIndex = 0; instIndex < count; instIndex++) {
                const target = writeIndex * 16;
                const src = instIndex * 16;
                for (let col = 0; col < 4; col++) {
                  const b0 = Number(inst[src + col * 4]) || 0;
                  const b1 = Number(inst[src + col * 4 + 1]) || 0;
                  const b2 = Number(inst[src + col * 4 + 2]) || 0;
                  const b3 = Number(inst[src + col * 4 + 3]) || 0;
                  for (let row = 0; row < 4; row++) {
                    this._instanceTableFloats[target + col * 4 + row] =
                      elements[row] * b0 +
                      elements[4 + row] * b1 +
                      elements[8 + row] * b2 +
                      elements[12 + row] * b3;
                  }
                }
                writeIndex++;
              }
            }
          } else {
            const target = writeIndex * 16;
            if (hasWorld) {
              this._instanceTableFloats.set(elements, target);
            } else {
              this._instanceTableFloats.fill(0, target, target + 16);
              this._instanceTableFloats[target] = 1;
              this._instanceTableFloats[target + 5] = 1;
              this._instanceTableFloats[target + 10] = 1;
              this._instanceTableFloats[target + 15] = 1;
            }
            writeIndex++;
          }
        }
        group.baseInstance = baseInstance;
      }
    }

    const instanceHandle = this._instanceTableBuffer
      ? handleOf(this._instanceTableBuffer) : 0;
    const cameraHandle = this._cameraRingBuffer
      ? handleOf(this._cameraRingBuffer) : 0;
    const uniformHandle = this._uniformRingBuffer
      ? handleOf(this._uniformRingBuffer) : 0;
    for (const group of tableGroups) {
      const template = group.template;
      const cbvHandles = new Array(8).fill(0);
      const cbvOffsets = template.uniformOffsets.slice();
      for (const slot of template.usedCbvSlots) {
        cbvHandles[slot] = uniformHandle;
      }
      cbvHandles[3] = instanceHandle;
      cbvHandles[7] = cameraHandle;
      cbvOffsets[3] = group.baseInstance;
      cbvOffsets[7] = this._cameraCursor - 256;
      const draw = {
        material: template.material,
        pipeline: template.pipeline,
        vertexBuffers: group.geometry.vertexBuffers,
        vertexBufferOffsets: new Array(
          group.geometry.vertexBuffers.length,
        ).fill(0),
        vertexBufferStrides: group.geometry.strides,
        indexBuffer: group.geometry.index?.handle || 0,
        indexFormat: group.indexFormat,
        indexOffsetBytes: 0,
        indexOrVertexCount: group.geometry.index?.count ||
          group.members[0].geometry.getAttribute('position')?.count ||
          (Number.isFinite(group.members[0].geometry.drawRange?.count) &&
            group.members[0].geometry.drawRange.count > 0
            ? group.members[0].geometry.drawRange.count : 3),
        instanceCount: group.instanceCount,
        firstIndexOrVertex: 0,
        baseVertex: 0,
        cbvHandles,
        cbvOffsets,
        srvTextures: group.template.srvTextures.slice(),
        samplerModes: group.template.samplerModes.slice(),
        renderOrder: group.renderOrder,
        transparent: group.transparent,
        blendMode: template.blendMode,
        outputEncodingMode: group.template.outputEncodingMode,
        onBeforeCompile: group.template.onBeforeCompile,
        colorFormat: targetColorFormat,
        depthFormat: targetDepthFormatFor(template.material),
      };
      if (draw.indexOrVertexCount > 0) {
        draws.push(draw);
        this._frameCustomObjects += group.instanceCount;
        this._frameCustomDrawCalls++;
        this.stats.customObjectCount += group.instanceCount;
        this.stats.customDrawCount++;
        if (group.instanceCount > 1) this._frameInstancedBatches++;
      }
    }

    if (tableGroups.length > 0) {
      this.gpu.writeBuffer(
        this._instanceTableBuffer,
        0,
        this._instanceTableCpu.subarray(0, this._instanceCursor * 64),
      );
      this.gpu.writeBuffer(
        this._cameraRingBuffer,
        0,
        this._cameraRingCpu.subarray(0, this._cameraCursor),
      );
      if (this._uniformCursor > 0) {
        this.gpu.writeBuffer(
          this._uniformRingBuffer,
          0,
          this._uniformRingCpu.subarray(0, this._uniformCursor),
        );
        this._frameUniformRingUploads++;
      }
    }

    this.stats.lastFrameCustomObjects = this._frameCustomObjects;
    this.stats.lastFrameCustomDrawCalls = this._frameCustomDrawCalls;
    this.stats.lastFrameUniformRingUploads =
      this._frameUniformRingUploads;
    this.stats.customUniformRingWrites += this._frameUniformRingUploads;
    this.stats.customInstancedBatchCount += this._frameInstancedBatches;
    this.stats.customSyncMs = performance.now() - startedAt;
    return draws;
  }

  beginDraw(material, object, camera, options = {}) {
    let record = this._invalidateChangedWebGpuRecord(material, object);
    const geometry = object?.geometry;
    if (!record && geometry) {
      this.compile(material, geometry, object);
      return null;
    }
    if (!record?.ready) return null;
    if (record.webgpu) {
      return this._beginWebGpuDraw(record, material, object, camera, geometry);
    }
    const baseUniforms = mergeThreeShaderUniforms(
      material,
      record.normalized.uniforms,
      this.sourceRenderer,
    );
    const world = object.matrixWorld?.elements || new Float32Array(16);
    const view = camera.matrixWorldInverse?.elements || new Float32Array(16);
    const projection = camera.projectionMatrix?.elements || new Float32Array(16);
    const matrix = (a, b, result) => {
      for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
          let sum = 0;
          for (let k = 0; k < 4; k++) {
            sum += a[k * 4 + row] * b[column * 4 + k];
          }
          result[column * 4 + row] = sum;
        }
      }
    };
    const modelView = this._modelViewScratch;
    matrix(view, world, modelView);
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
    // Column-major inverse-transpose: (M^-1)^T = cofactor(M) / det(M),
    // where column j holds [C_{0,j}, C_{1,j}, C_{2,j}].
    const normal = this._normalScratch;
    normal[0] = c00 * invDet;
    normal[1] = c10 * invDet;
    normal[2] = c20 * invDet;
    normal[3] = c01 * invDet;
    normal[4] = c11 * invDet;
    normal[5] = c21 * invDet;
    normal[6] = c02 * invDet;
    normal[7] = c12 * invDet;
    normal[8] = c22 * invDet;
    const onBeforeCompile = isOnBeforeCompileMaterial(material);
    const standard = onBeforeCompile
      ? this._standardUniforms(
          material, object, camera, options.scene ?? null,
        )
      : { uniforms: {}, textures: {} };
    const uniforms = onBeforeCompile
      ? { ...baseUniforms, ...standard.uniforms }
      : baseUniforms;
    const builtins = {
      modelMatrix: world,
      viewMatrix: view,
      projectionMatrix: projection,
      modelViewMatrix: modelView,
      normalMatrix: normal,
      cameraPosition: camera.position || { x: 0, y: 0, z: 0 },
      toneMappingExposure: this.sourceRenderer?.toneMappingExposure ??
        this.renderer?.toneMappingExposure ?? 1,
      ...standard.uniforms,
    };
    const packed = this._packStageBuffers(record, uniforms, builtins);
    if (!record.firstObject) record.firstObject = object;
    let objectState;
    if (record.firstObject !== object) {
      objectState = record.objectUniformBuffers.get(object);
      if (!objectState) {
        objectState = {
          buffers: new Array(8).fill(null),
          snapshots: new Array(8).fill(null),
        };
        record.objectUniformBuffers.set(object, objectState);
      }
    } else {
      objectState = {
        buffers: record.uniformBuffers,
        snapshots: record.uniformBufferSnapshots,
      };
    }
    const cbvHandles = new Array(8).fill(0);
    for (const slot of record.activeCbvSlots) {
      const bytes = packed[slot];
      if (!bytes) continue;
      let buffer = objectState.buffers[slot];
      let snapshot = objectState.snapshots[slot];
      if (!buffer) {
        buffer = this.gpu.createBuffer({
          size: bytes.byteLength,
          usage: CASIMIR_GPU_USAGE.COPY_DST,
          data: bytes,
        });
        objectState.buffers[slot] = buffer;
        objectState.snapshots[slot] = new Uint8Array(bytes);
      } else if (!bytesEqual(snapshot, bytes)) {
        this.gpu.writeBuffer(buffer, 0, bytes);
        if (snapshot?.byteLength === bytes.byteLength) {
          snapshot.set(bytes);
        } else {
          snapshot = new Uint8Array(bytes);
          objectState.snapshots[slot] = snapshot;
        }
      }
      cbvHandles[slot] = handleOf(buffer);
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
      let resourceTexture = null;
      let texture = null;
      if (onBeforeCompile) {
        resourceTexture = this._standardTexture(
          name, resource.type, standard.textures, object, material,
        );
        if (resourceTexture) {
          const sourceTex = standard.textures?.[name] ?? bindingValue(uniforms, name);
          texture = sourceTex?.isTexture
            ? sourceTex
            : { isTexture: true, magFilter: 1006, minFilter: 1006 };
        }
      }
      if (!resourceTexture) {
        texture = bindingValue(uniforms, name);
      }
      if (!texture?.isTexture && !resourceTexture) continue;
      if (texture?.isVideoTexture === true) texture.update?.();
      const upload = resourceTexture
        ? { gpuTexture: resourceTexture }
        : this.resolveTexture(texture);
      if (!upload?.gpuTexture) continue;
      srvTextures[resource.bindPoint] = handleOf(upload.gpuTexture);
      samplerModes[resource.bindPoint] = encodeSamplerMode(texture);
    }
    const geo = this._ensureGeometry(
      geometry, record.normalized, record.vertexReflection, null) ||
      record.geometry;
    if (!geo?.vertexBuffers) return null;
    const targetColorFormat = options.colorFormat ?? 'rgba16float';
    const targetDepthFormat = options.depthFormat ??
      (material.depthTest === false && material.depthWrite === false
        ? 'none' : 'depth32float');
    const pipeline = this._pipelineFor(
      record, material, targetColorFormat, targetDepthFormat,
    );
    if (!pipeline) return null;
    const outputEncodingMode =
      options.outputEncodingMode === 1 && !onBeforeCompile ? 1 : 0;
    const indexFormat = (
      (outputEncodingMode << 31) | ((geo.index?.format || 0) & 1)
    ) >>> 0;
    this.stats.customDrawCount++;
    return {
      material,
      pipeline,
      vertexBuffers: geo.vertexBuffers,
      vertexBufferOffsets: new Array(geo.vertexBuffers.length).fill(0),
      vertexBufferStrides: geo.strides,
      indexBuffer: geo.index?.handle || 0,
      indexFormat,
      indexOffsetBytes: 0,
      indexOrVertexCount: geo.index?.count ||
        object.geometry.getAttribute('position')?.count ||
        (Number.isFinite(object.geometry.drawRange?.count) &&
          object.geometry.drawRange.count > 0
          ? object.geometry.drawRange.count : 3),
      instanceCount: object.isInstancedMesh ? object.count : 1,
      firstIndexOrVertex: 0,
      baseVertex: 0,
      cbvHandles,
      cbvOffsets: new Array(8).fill(0),
      srvTextures,
      samplerModes,
      renderOrder: Number(material.renderOrder ?? object.renderOrder ?? 0),
      transparent: material.transparent === true,
      blendMode: template.blendMode ?? record.state.blendMode,
      outputEncodingMode,
      onBeforeCompile,
      colorFormat: targetColorFormat,
      depthFormat: targetDepthFormat,
    };
  }

  reset() {
    this._activeTransientMaterials.clear();
    this._pendingCompileCount = 0;
    this.permanentFailure = false;
    this.permanentFailureReason = '';
  }

  dispose() {
    this.reset();
  }
}
