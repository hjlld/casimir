const HLSL_TYPES = new Set(['float', 'int', 'uint', 'vec2', 'vec3', 'vec4', 'bool', 'void']);

function asNode(value, type = null) {
  if (value instanceof TslNode) return value;
  if (typeof value === 'number') return float(value, type);
  if (typeof value === 'boolean') return new TslNode('bool', 'literal', [value]);
  return new TslNode(type ?? 'float', 'identifier', [String(value)]);
}

function typeOf(value) {
  return value instanceof TslNode ? value.type : (typeof value === 'number' ? 'float' : 'bool');
}

function hlslType(type) {
  if (type === 'vec2') return 'float2';
  if (type === 'vec3') return 'float3';
  if (type === 'vec4') return 'float4';
  return type;
}

function wgslType(type) {
  if (type === 'float') return 'f32';
  if (type === 'int') return 'i32';
  if (type === 'uint') return 'u32';
  if (type === 'bool') return 'bool';
  if (type === 'vec2') return 'vec2<f32>';
  if (type === 'vec3') return 'vec3<f32>';
  if (type === 'vec4') return 'vec4<f32>';
  return type;
}

function numberLiteral(value) {
  if (!Number.isFinite(value)) {
    throw new Error(`Casimir TSL: non-finite literal ${value}`);
  }
  return Number.isInteger(value) ? `${value}.0` : String(value);
}

function samplerInfo(name) {
  switch (name) {
    case 'linearClamp':
    case 's0':
      return { register: 's0', helper: 'CasimirSampleLinearClamp', wgsl: 'linearClamp' };
    case 'pointClamp':
    case 'point':
    case 's1':
      return { register: 's1', helper: 'CasimirSamplePointClamp', wgsl: 'pointClamp' };
    case 'linearWrap':
    case 's2':
      return { register: 's2', helper: 'CasimirSampleLinearWrap', wgsl: 'linearWrap' };
    case 'aniso16':
    case 's3':
    default:
      return { register: 's3', helper: 'CasimirSampleAniso16', wgsl: 'aniso16' };
  }
}

export class TslNode {
  constructor(type, op, args = [], options = {}) {
    this.type = type;
    this.op = op;
    this.args = args;
    this.options = options;
    for (const property of [
      'xyz', 'rgb', 'xy', 'rg', 'x', 'y', 'z', 'w', 'r', 'g', 'b', 'a',
    ]) {
      if (Object.hasOwn(this, property)) continue;
      Object.defineProperty(this, property, {
        enumerable: true,
        get: () => new TslNode(
          property === 'xyz' || property === 'rgb' ? 'vec3' :
            property === 'xy' || property === 'rg' ? 'vec2' : 'float',
          'component',
          [this],
          { swizzle: property },
        ),
      });
    }
  }

  add(value) {
    return new TslNode(this.type, 'binary', [this, asNode(value)], { operator: '+' });
  }

  sub(value) {
    return new TslNode(this.type, 'binary', [this, asNode(value)], { operator: '-' });
  }

  mul(value) {
    return new TslNode(this.type, 'binary', [this, asNode(value)], { operator: '*' });
  }

  div(value) {
    return new TslNode(this.type, 'binary', [this, asNode(value)], { operator: '/' });
  }

  dot(value) {
    return dot(this, value);
  }

  cross(value) {
    return unary('vec3', 'cross', this, asNode(value));
  }

  normalize() {
    return normalize(this);
  }

  clamp(lower, upper) {
    return clamp(this, lower, upper);
  }

  saturate() {
    return saturate(this);
  }

  mix(value, factor) {
    return mix(this, value, factor);
  }

  pow(value) {
    return unary(this.type, 'pow', this, asNode(value));
  }

  sqrt() {
    return unary(this.type, 'sqrt', this);
  }

  max(value) {
    return unary(this.type, 'max', this, asNode(value));
  }

  min(value) {
    return unary(this.type, 'min', this, asNode(value));
  }

  abs() {
    return unary(this.type, 'abs', this);
  }

  length() {
    return new TslNode('float', 'length', [this]);
  }

  reflect(normal) {
    return new TslNode(this.type, 'reflect', [this, asNode(normal)]);
  }
}

function unary(type, operation, ...args) {
  return new TslNode(type, operation, args);
}

function binary(type, operation, a, b) {
  return new TslNode(type, operation, [asNode(a), asNode(b)]);
}

export function float(value, type = 'float') {
  return new TslNode(type, 'literal', [value]);
}

export function int(value) {
  return new TslNode('int', 'literal', [Math.trunc(value)]);
}

export function uint(value) {
  return new TslNode('uint', 'literal', [Math.max(0, Math.trunc(value))]);
}

export function vec2(...values) {
  return new TslNode('vec2', 'construct', values.map((value) => asNode(value)));
}

export function vec3(...values) {
  return new TslNode('vec3', 'construct', values.map((value) => asNode(value)));
}

export function vec4(...values) {
  return new TslNode('vec4', 'construct', values.map((value) => asNode(value)));
}

export function uniform(name, type, slot) {
  return new TslNode(type, 'uniform', [], { name, slot });
}

export function varying(name, type, semantic) {
  return new TslNode(type, 'varying', [], { name, semantic });
}

export function attribute(name, type) {
  return new TslNode(type, 'attribute', [], { name });
}

function inputValue(name, type) {
  return new TslNode(type, 'identifier', [], { name: `input.${name}` });
}

export function uv(index = 0) {
  const descriptor = Math.max(0, Math.trunc(Number(index) || 0));
  return inputValue(`uv${descriptor}`, 'vec2');
}

export function positionWorld() {
  return inputValue('worldPosition', 'vec3');
}

export function positionLocal() {
  return inputValue('localPosition', 'vec3');
}

export function normalWorld() {
  return inputValue('worldNormal', 'vec3');
}

export function normalLocal() {
  return inputValue('localNormal', 'vec3');
}

export function cameraPosition() {
  return new TslNode('vec3', 'identifier', [], { name: 'gCameraPos.xyz' });
}

export function time() {
  return new TslNode('float', 'identifier', [], { name: 'gTime' });
}

export function fresnel(
  power = 5,
  normalNode = normalWorld(),
  viewDirNode = null,
) {
  const normal = asNode(normalNode, 'vec3');
  const viewDirection = viewDirNode == null
    ? normalize(cameraPosition().sub(positionWorld()))
    : asNode(viewDirNode, 'vec3');
  return saturate(float(1).sub(saturate(dot(normal, viewDirection))))
    .pow(asNode(power));
}

export function dot(a, b) {
  return binary('float', 'dot', a, b);
}

export function normalize(value) {
  return unary(typeOf(value), 'normalize', asNode(value));
}

export function clamp(value, lower, upper) {
  return unary(typeOf(value), 'clamp', asNode(value), asNode(lower), asNode(upper));
}

export function saturate(value) {
  return unary(typeOf(value), 'saturate', asNode(value));
}

export function mix(a, b, factor) {
  return unary(typeOf(a), 'mix', asNode(a), asNode(b), asNode(factor));
}

export function smoothstep(edge0, edge1, value) {
  return unary(typeOf(value), 'smoothstep', asNode(value), asNode(edge0), asNode(edge1));
}

export function select(condition, whenTrue, whenFalse) {
  return new TslNode(typeOf(whenTrue), 'select', [
    asNode(condition), asNode(whenTrue), asNode(whenFalse),
  ]);
}

export function discardIf(condition) {
  return new TslNode('void', 'statement', [asNode(condition)], { statement: 'discard' });
}

export function Fn(definition) {
  if (typeof definition !== 'function') {
    throw new Error('Casimir TSL Fn requires a function');
  }
  return new TslNode('void', 'fn', [], { definition });
}

export function bindlessTexture(descriptorIndexNode, uvNode, options = {}) {
  return new TslNode('vec4', 'bindlessTexture', [
    asNode(descriptorIndexNode, 'uint'),
    asNode(uvNode, 'vec2'),
  ], {
    sampler: samplerInfo(options.sampler ?? 'aniso16').register,
    fallback: options.fallback ? asNode(options.fallback, 'vec4') : vec4(1, 1, 1, 1),
  });
}

export function texture2D(descriptorOrIndex, uvNode = uv(), options = {}) {
  return bindlessTexture(descriptorOrIndex, uvNode, options);
}

export function rayQueryShadow(tlasIdxNode, originNode, dirNode, tMinNode, tMaxNode, options = {}) {
  return new TslNode('float', 'rayQueryShadow', [
    asNode(tlasIdxNode, 'uint'),
    asNode(originNode, 'vec3'),
    asNode(dirNode, 'vec3'),
    asNode(tMinNode),
    asNode(tMaxNode),
  ], {
    fallback: options.fallback ? asNode(options.fallback) : float(1),
  });
}

export function rayQueryReflect(tlasIdxNode, originNode, dirNode, tMaxNode, options = {}) {
  return new TslNode('vec4', 'rayQueryReflect', [
    asNode(tlasIdxNode, 'uint'),
    asNode(originNode, 'vec3'),
    asNode(dirNode, 'vec3'),
    asNode(tMaxNode),
  ], {
    fallback: options.fallback
      ? asNode(options.fallback, 'vec4')
      : vec4(-1, 0, 0, 0),
  });
}

export function waveActiveSum(value, options = {}) {
  return new TslNode(typeOf(value), 'waveActiveSum', [asNode(value)], {
    fallback: options.fallback ? asNode(options.fallback) : asNode(value),
  });
}

export function hlslFn(code, inputs, returnType, options = {}) {
  if (typeof code !== 'string' || !code.trim()) {
    throw new Error('Casimir TSL hlslFn requires HLSL code');
  }
  const name = options.name ?? `CasimirFn_${Math.abs(hashString(code))}`;
  return new TslNode(returnType, 'hlslFn', inputs.map((value) => asNode(value)), {
    code,
    name,
    wgslFallback: options.wgslFallback ? asNode(options.wgslFallback, returnType) : float(0, returnType),
  });
}

function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash | 0;
}

function local(name, type, value) {
  return new TslNode('void', 'statement', [asNode(value, type)], {
    statement: 'local',
    name,
    valueType: type,
  });
}

function output(name, value) {
  return new TslNode('void', 'statement', [asNode(value)], {
    statement: 'output',
    name,
  });
}

function collectNodes(root, out = new Set()) {
  if (root instanceof TslNode) {
    if (out.has(root)) return out;
    out.add(root);
    for (const argument of root.args) collectNodes(argument, out);
    if (root.options?.fallback) collectNodes(root.options.fallback, out);
    if (root.options?.wgslFallback) collectNodes(root.options.wgslFallback, out);
  } else if (Array.isArray(root)) {
    for (const value of root) collectNodes(value, out);
  }
  return out;
}

function generateHLSL(node) {
  if (!(node instanceof TslNode)) return String(node);
  const args = node.args;
  switch (node.op) {
    case 'literal': {
      const value = args[0];
      if (node.type === 'bool') return value ? 'true' : 'false';
      if (node.type === 'int') return `${Math.trunc(value)}`;
      if (node.type === 'uint') return `${Math.max(0, Math.trunc(value))}u`;
      return numberLiteral(value);
    }
    case 'identifier':
    case 'uniform':
    case 'attribute':
    case 'varying':
      return node.options.name ?? args[0];
    case 'component':
      return `${generateHLSL(args[0])}.${node.options.swizzle}`;
    case 'construct': {
      const target = hlslType(node.type);
      if (args.length === 1 && args[0]?.type === node.type) return generateHLSL(args[0]);
      return `${target}(${args.map(generateHLSL).join(', ')})`;
    }
    case 'binary':
      return `(${generateHLSL(args[0])} ${node.options.operator} ${generateHLSL(args[1])})`;
    case 'dot':
      return `dot(${generateHLSL(args[0])}, ${generateHLSL(args[1])})`;
    case 'cross':
      return `cross(${generateHLSL(args[0])}, ${generateHLSL(args[1])})`;
    case 'normalize':
      return `normalize(${generateHLSL(args[0])})`;
    case 'reflect':
      return `reflect(${generateHLSL(args[0])}, ${generateHLSL(args[1])})`;
    case 'length':
      return `length(${generateHLSL(args[0])})`;
    case 'clamp':
      return `${node.op}(${args.map(generateHLSL).join(', ')})`;
    case 'mix':
      return `lerp(${args.map(generateHLSL).join(', ')})`;
    case 'saturate':
      return `saturate(${generateHLSL(args[0])})`;
    case 'smoothstep':
      return `smoothstep(${generateHLSL(args[1])}, ${generateHLSL(args[2])}, ${generateHLSL(args[0])})`;
    case 'pow':
    case 'max':
    case 'min':
      return `${node.op}(${args.map(generateHLSL).join(', ')})`;
    case 'sqrt':
    case 'abs':
      return `${node.op}(${generateHLSL(args[0])})`;
    case 'select':
      return `(${generateHLSL(args[0])} ? ${generateHLSL(args[1])} : ${generateHLSL(args[2])})`;
    case 'bindlessTexture':
      return `${samplerInfo(node.options.sampler).helper}(${generateHLSL(args[0])}, ${generateHLSL(args[1])})`;
    case 'rayQueryShadow':
      return `CasimirRayQueryShadow(${args.map(generateHLSL).join(', ')})`;
    case 'rayQueryReflect':
      return `CasimirRayQueryReflect(${args.map(generateHLSL).join(', ')})`;
    case 'waveActiveSum':
      return `WaveActiveSum(${generateHLSL(args[0])})`;
    case 'hlslFn':
      return `${node.options.name}(${args.map(generateHLSL).join(', ')})`;
    default:
      throw new Error(`Casimir TSL: unsupported HLSL node ${node.op}`);
  }
}

function generateWGSL(node) {
  if (!(node instanceof TslNode)) return String(node);
  const args = node.args;
  switch (node.op) {
    case 'literal': {
      const value = args[0];
      if (node.type === 'bool') return value ? 'true' : 'false';
      if (node.type === 'int') return `${Math.trunc(value)}i`;
      if (node.type === 'uint') return `${Math.max(0, Math.trunc(value))}u`;
      return numberLiteral(value);
    }
    case 'identifier':
    case 'uniform':
    case 'attribute':
    case 'varying':
      return node.options.name ?? args[0];
    case 'component':
      return `${generateWGSL(args[0])}.${node.options.swizzle}`;
    case 'construct':
      return `${wgslType(node.type)}(${args.map(generateWGSL).join(', ')})`;
    case 'binary':
      return `(${generateWGSL(args[0])} ${node.options.operator} ${generateWGSL(args[1])})`;
    case 'dot':
      return `dot(${generateWGSL(args[0])}, ${generateWGSL(args[1])})`;
    case 'cross':
      return `cross(${generateWGSL(args[0])}, ${generateWGSL(args[1])})`;
    case 'normalize':
    case 'reflect':
    case 'length':
      return `${node.op}(${args.map(generateWGSL).join(', ')})`;
    case 'clamp':
    case 'mix':
      return `${node.op}(${args.map(generateWGSL).join(', ')})`;
    case 'saturate':
      return `clamp(${generateWGSL(args[0])}, 0.0, 1.0)`;
    case 'smoothstep':
    case 'pow':
    case 'max':
    case 'min':
    case 'sqrt':
    case 'abs':
      return `${node.op}(${args.map(generateWGSL).join(', ')})`;
    case 'select':
      return `select(${generateWGSL(args[2])}, ${generateWGSL(args[1])}, ${generateWGSL(args[0])})`;
    case 'bindlessTexture':
    case 'rayQueryShadow':
    case 'rayQueryReflect':
    case 'waveActiveSum':
    case 'hlslFn':
      return generateWGSL(node.options.fallback ?? node.options.wgslFallback);
    default:
      throw new Error(`Casimir TSL: unsupported WGSL node ${node.op}`);
  }
}

function statementHLSL(node) {
  const value = node.args[0];
  if (node.options.statement === 'discard') return `if (${generateHLSL(value)}) discard;`;
  if (node.options.statement === 'local') {
    return `${hlslType(node.options.valueType)} ${node.options.name} = ${generateHLSL(value)};`;
  }
  if (node.options.statement === 'output') {
    return `${node.options.name} = ${generateHLSL(value)};`;
  }
  throw new Error(`Casimir TSL: unsupported HLSL statement ${node.options.statement}`);
}

function statementWGSL(node) {
  const value = node.args[0];
  if (node.options.statement === 'discard') return `if (${generateWGSL(value)}) { discard; }`;
  if (node.options.statement === 'local') {
    return `let ${node.options.name}: ${wgslType(node.options.valueType)} = ${generateWGSL(value)};`;
  }
  if (node.options.statement === 'output') {
    return `${node.options.name} = ${generateWGSL(value)};`;
  }
  throw new Error(`Casimir TSL: unsupported WGSL statement ${node.options.statement}`);
}

function semanticLocation(semantic) {
  const match = /^TEXCOORD(\d+)$/.exec(semantic ?? '');
  return match ? Number(match[1]) : 0;
}

function buildInputStruct(backend, inputs) {
  const structName = backend === 'hlsl' ? 'CasimirPSInput' : 'CasimirPSInput';
  const fields = inputs.map((field) => {
    if (backend === 'hlsl') {
      return `  ${hlslType(field.type)} ${field.name} : ${field.semantic};`;
    }
    const attribute = field.semantic === 'SV_Position'
      ? '@builtin(position)'
      : field.semantic === 'SV_IsFrontFace'
        ? '@builtin(front_facing)'
        : `@location(${semanticLocation(field.semantic)})`;
    return `  ${attribute} ${field.name}: ${wgslType(field.type)},`;
  });
  return `struct ${structName} {\n${fields.join('\n')}\n};`;
}

function buildOutputStruct(backend, outputs) {
  const fields = outputs.map((field) => {
    if (backend === 'hlsl') {
      return `  ${hlslType(field.type)} ${field.name} : ${field.semantic};`;
    }
    return `  @location(${semanticLocation(field.semantic)}) ${field.name}: ${wgslType(field.type)},`;
  });
  return `struct CasimirPSOutput {\n${fields.join('\n')}\n};`;
}

function hlslPreamble() {
  return `cbuffer CasimirParams : register(b0) {
  uint4 gParams[16];
};
SamplerState s0 : register(s0);
SamplerState s1 : register(s1);
SamplerState s2 : register(s2);
SamplerState s3 : register(s3);
float4 CasimirSampleLinearClamp(uint index, float2 uv) {
  Texture2D<float4> texture = ResourceDescriptorHeap[NonUniformResourceIndex(index)];
  return texture.Sample(s0, uv);
}
float4 CasimirSamplePointClamp(uint index, float2 uv) {
  Texture2D<float4> texture = ResourceDescriptorHeap[NonUniformResourceIndex(index)];
  return texture.Sample(s1, uv);
}
float4 CasimirSampleLinearWrap(uint index, float2 uv) {
  Texture2D<float4> texture = ResourceDescriptorHeap[NonUniformResourceIndex(index)];
  return texture.Sample(s2, uv);
}
float4 CasimirSampleAniso16(uint index, float2 uv) {
  Texture2D<float4> texture = ResourceDescriptorHeap[NonUniformResourceIndex(index)];
  return texture.Sample(s3, uv);
}`;
}

function rayQueryHelpers() {
  return `float CasimirRayQueryShadow(uint tlasIdx, float3 origin, float3 dir, float tMin, float tMax) {
  if (tlasIdx == 0u) return 1.0;
  RaytracingAccelerationStructure accel = ResourceDescriptorHeap[tlasIdx];
  RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH | RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> q;
  RayDesc ray = { origin, tMin, dir, tMax };
  q.TraceRayInline(accel, RAY_FLAG_NONE, 0xffu, ray);
  while (q.Proceed()) {}
  return q.CommittedStatus() == COMMITTED_TRIANGLE_HIT ? 0.0 : 1.0;
}
float4 CasimirRayQueryReflect(uint tlasIdx, float3 origin, float3 dir, float tMax) {
  if (tlasIdx == 0u) return float4(-1.0, 0.0, 0.0, 0.0);
  RaytracingAccelerationStructure accel = ResourceDescriptorHeap[tlasIdx];
  RayQuery<RAY_FLAG_NONE> q;
  RayDesc ray = { origin, 0.001, dir, tMax };
  q.TraceRayInline(accel, RAY_FLAG_NONE, 0xffu, ray);
  while (q.Proceed()) {}
  return float4(q.CommittedRayT(), q.CommittedTriangleBarycentrics(), (float)q.CommittedStatus());
}`;
}

const WGSL_PREAMBLE = `struct CasimirParams { data: array<vec4<u32>, 16> };
@group(0) @binding(0) var<uniform> gParams: CasimirParams;`;

export class CasimirHLSLNodeBuilder {
  _program(root, stageConfig, backend) {
    if (root && typeof root.buildHLSL === 'function') {
      return backend === 'hlsl' ? root.buildHLSL(this) : root.buildWGSL(this);
    }
    if (!(root instanceof TslNode)) {
      throw new Error('CasimirHLSLNodeBuilder requires a TSL node or stage program');
    }
    const expression = backend === 'hlsl' ? generateHLSL(root) : generateWGSL(root);
    if (backend === 'hlsl') {
      const nodes = collectNodes(root);
      const needsRayQuery = [...nodes].some(
        (node) => node.op === 'rayQueryShadow' || node.op === 'rayQueryReflect',
      );
      const declarations = [...new Set([...nodes]
        .filter((node) => node.op === 'hlslFn')
        .map((node) => node.options.code))];
      return `${hlslPreamble()}
${needsRayQuery ? rayQueryHelpers() : ''}
${declarations.join('\n')}
float4 PSMain() : SV_Target0 {
  return float4(${expression});
}`;
    }
    return `${WGSL_PREAMBLE}
@fragment
fn main() -> @location(0) vec4<f32> {
  return vec4<f32>(${expression});
}`;
  }

  _buildStage(stage, backend) {
    const nodes = collectNodes(stage.statements);
    const needsRayQuery = [...nodes].some(
      (node) => node.op === 'rayQueryShadow' || node.op === 'rayQueryReflect',
    );
    const declarations = [...nodes]
      .filter((node) => node.op === 'hlslFn')
      .map((node) => node.options.code);
    const uniqueDeclarations = [...new Set(declarations)];
    const inputStruct = buildInputStruct(backend, stage.inputs ?? []);
    const outputStruct = buildOutputStruct(backend, stage.outputs ?? []);
    const body = stage.statements.map((node) => {
      if (node instanceof TslNode && node.op === 'statement') {
        return backend === 'hlsl' ? statementHLSL(node) : statementWGSL(node);
      }
      return backend === 'hlsl'
        ? `  ${generateHLSL(node)};`
        : `  ${generateWGSL(node)};`;
    });
    if (backend === 'hlsl') {
      return `${hlslPreamble()}
${inputStruct}
${outputStruct}
${needsRayQuery ? rayQueryHelpers() : ''}
${uniqueDeclarations.join('\n')}
CasimirPSOutput ${stage.entryPoint ?? 'PSMain'}(CasimirPSInput input) {
  CasimirPSOutput output = (CasimirPSOutput)0;
${body.map((line) => `  ${line}`).join('\n')}
  return output;
}`;
    }
    const wgslBody = body.map((line) => `  ${line}`).join('\n');
    const wgslInput = stage.inputs?.length ? 'input: CasimirPSInput' : '';
    return `${WGSL_PREAMBLE}
${inputStruct}
${outputStruct}
@fragment
fn ${stage.entryPoint ?? 'main'}(${wgslInput}) -> CasimirPSOutput {
  var output: CasimirPSOutput;
${wgslBody}
  return output;
}`;
  }

  buildHLSL(rootNode, stageConfig = {}) {
    if (rootNode && typeof rootNode.buildHLSL === 'function') {
      return rootNode.buildHLSL(this);
    }
    if (stageConfig && stageConfig.statements) {
      return this._buildStage(stageConfig, 'hlsl');
    }
    return this._program(rootNode, stageConfig, 'hlsl');
  }

  buildWGSL(rootNode, stageConfig = {}) {
    if (rootNode && typeof rootNode.buildWGSL === 'function') {
      return rootNode.buildWGSL(this);
    }
    if (stageConfig && stageConfig.statements) {
      return this._buildStage(stageConfig, 'wgsl');
    }
    return this._program(rootNode, stageConfig, 'wgsl');
  }
}

export function stage(statements, configuration = {}) {
  const stageDefinition = {
    statements,
    entryPoint: configuration.entryPoint ?? 'PSMain',
    inputs: configuration.inputs ?? [],
    outputs: configuration.outputs ?? [],
    name: configuration.name ?? 'CasimirTSLStage',
  };
  return {
    name: stageDefinition.name,
    buildHLSL(builder = new CasimirHLSLNodeBuilder()) {
      return builder._buildStage(stageDefinition, 'hlsl');
    },
    buildWGSL(builder = new CasimirHLSLNodeBuilder()) {
      return builder._buildStage(stageDefinition, 'wgsl');
    },
  };
}

export {
  HLSL_TYPES,
  asNode,
  hlslType,
  local,
  output,
  wgslType,
};
