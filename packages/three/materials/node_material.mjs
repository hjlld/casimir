import {
  CasimirHLSLNodeBuilder,
  normalWorld,
} from '../tsl/hlsl_node_builder.mjs';
import {
  contentHash,
  finite,
  normalizedColor,
  stableSerialize,
} from './material_utils.mjs';

let materialSequence = 0;
const NODE_SLOTS = Object.freeze([
  'colorNode',
  'roughnessNode',
  'metalnessNode',
  'emissiveNode',
  'normalNode',
  'positionNode',
  'opacityNode',
  'outputNode',
]);

const hlslCompilationCache = new Map();
const wgslCompilationCache = new Map();

const NODE_FRAME_HLSL = `// Casimir node material, HLSL Shader Model 6.6.
// Reversed-Z [1.0 -> 0.0]: gViewProj is supplied by CasimirD3D12Renderer.
cbuffer CasimirFrameUniforms : register(b0) {
  float4x4 gViewProj;
  float4x4 gModel;
  float4x4 gNormalMatrix;
  float4 gCameraPos;
  float gTime;
  uint gTlasSrv;
  uint3 gFramePadding;
};
SamplerState s0 : register(s0);
SamplerState s1 : register(s1);
SamplerState s2 : register(s2);
SamplerState s3 : register(s3);
struct CasimirVSInput {
  float3 position : POSITION;
  float3 normal : NORMAL;
  float2 uv : TEXCOORD0;
  float4 color : COLOR0;
  float4 tangent : TANGENT;
};
struct CasimirPSInput {
  float4 position : SV_Position;
  float3 worldPosition : TEXCOORD0;
  float3 worldNormal : TEXCOORD1;
  float2 uv0 : TEXCOORD2;
  float3 localPosition : TEXCOORD3;
  float3 localNormal : TEXCOORD4;
  float4 worldTangent : TEXCOORD5;
  float4 color : TEXCOORD6;
};
struct CasimirVSOutput {
  float4 position : SV_Position;
  float3 worldPosition : TEXCOORD0;
  float3 worldNormal : TEXCOORD1;
  float2 uv0 : TEXCOORD2;
  float3 localPosition : TEXCOORD3;
  float3 localNormal : TEXCOORD4;
  float4 worldTangent : TEXCOORD5;
  float4 color : TEXCOORD6;
};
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
}
float CasimirRayQueryShadow(uint tlasIdx, float3 origin, float3 dir, float tMin, float tMax) {
  if (tlasIdx == 0u) return 1.0;
  RaytracingAccelerationStructure accel = ResourceDescriptorHeap[tlasIdx];
  RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH | RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> query;
  RayDesc ray = { origin, tMin, dir, tMax };
  query.TraceRayInline(accel, RAY_FLAG_NONE, 0xffu, ray);
  while (query.Proceed()) {}
  return query.CommittedStatus() == COMMITTED_TRIANGLE_HIT ? 0.0 : 1.0;
}
float4 CasimirRayQueryReflect(uint tlasIdx, float3 origin, float3 dir, float tMax) {
  if (tlasIdx == 0u) return float4(-1.0, 0.0, 0.0, 0.0);
  RaytracingAccelerationStructure accel = ResourceDescriptorHeap[tlasIdx];
  RayQuery<RAY_FLAG_NONE> query;
  RayDesc ray = { origin, 0.001, dir, tMax };
  query.TraceRayInline(accel, RAY_FLAG_NONE, 0xffu, ray);
  while (query.Proceed()) {}
  return float4(query.CommittedRayT(), query.CommittedTriangleBarycentrics(), (float)query.CommittedStatus());
}`;

function number(value) {
  const literal = finite(value).toString();
  return literal.includes('.') || literal.includes('e') || literal.includes('E')
    ? literal : `${literal}.0`;
}

function colorLiteral(color) {
  return `float3(${number(color.r)}, ${number(color.g)}, ${number(color.b)})`;
}

function wgslColorLiteral(color) {
  return `vec3<f32>(${number(color.r)}, ${number(color.g)}, ${number(color.b)})`;
}

function hlslExpression(node, builder) {
  if (node == null) return null;
  const program = builder.buildHLSL(node);
  const marker = 'return float4(';
  const start = program.lastIndexOf(marker);
  const end = program.lastIndexOf(');');
  if (start < 0 || end <= start) {
    throw new Error('CasimirNodeMaterial: unable to emit HLSL node expression');
  }
  return program.slice(start + marker.length, end);
}

function wgslExpression(node, builder) {
  if (node == null) return null;
  const program = builder.buildWGSL(node);
  const marker = 'return vec4<f32>(';
  const start = program.lastIndexOf(marker);
  const end = program.lastIndexOf(');');
  if (start < 0 || end <= start) {
    throw new Error('CasimirNodeMaterial: unable to emit WGSL node expression');
  }
  return program.slice(start + marker.length, end);
}

function cacheSet(cache, key, value) {
  cache.set(key, value);
  return value;
}

function vertexNodeExpression(expression) {
  if (expression == null) return null;
  return expression
    .replace(/\binput\.worldNormal\b/g, 'casimirWorldNormal')
    .replace(/\binput\.worldPosition\b/g, 'casimirWorldPosition')
    .replace(/\binput\.localPosition\b/g, 'casimirLocalPosition')
    .replace(/\binput\.localNormal\b/g, 'casimirLocalNormal')
    .replace(/\binput\.worldTangent\b/g, 'casimirWorldTangent')
    .replace(/\binput\.uv0\b/g, 'casimirUv');
}

function emptyUniformLayout() {
  return {
    byteLength: 0,
    bytes: new Uint8Array(0),
    slots: [],
    uniforms: {},
    textures: {},
    textureSlots: [],
  };
}

const NODE_WGSL_PREAMBLE = `struct CasimirFrameUniforms {
  gViewProj: mat4x4<f32>,
  gModel: mat4x4<f32>,
  gNormalMatrix: mat4x4<f32>,
  gCameraPos: vec4<f32>,
  gTimeData: vec4<f32>,
  gTlasSrv: u32,
  gFramePadding: vec3<u32>,
};
struct CasimirPSInput {
  @builtin(position) position: vec4<f32>,
  @location(0) worldPosition: vec3<f32>,
  @location(1) worldNormal: vec3<f32>,
  @location(2) uv0: vec2<f32>,
  @location(3) localPosition: vec3<f32>,
  @location(4) localNormal: vec3<f32>,
  @location(5) worldTangent: vec4<f32>,
  @location(6) color: vec4<f32>,
};
var<private> gCameraPos: vec4<f32>;
var<private> gTime: f32;`;

export class CasimirNodeMaterial {
  constructor(options = {}) {
    if (!options || typeof options !== 'object') {
      throw new TypeError('CasimirNodeMaterial expects an options object');
    }
    this.isMaterial = true;
    this.isNodeMaterial = true;
    this.isCasimirNodeMaterial = true;
    this.type = 'CasimirNodeMaterial';
    this.uuid = options.uuid ?? `CasimirNodeMaterial-${++materialSequence}`;
    this.name = options.name ?? '';
    this.visible = true;
    this.transparent = options.transparent === true;
    this.opacity = Math.max(0, Math.min(1, finite(options.opacity, 1)));
    this.alphaTest = Math.max(0, finite(options.alphaTest, 0));
    this.depthTest = options.depthTest !== false;
    this.depthWrite = options.depthWrite !== false;
    this.side = finite(options.side, 0);
    this.blending = finite(options.blending, 1);
    this.wireframe = options.wireframe === true;
    this.needsUpdate = true;
    this.userData = {};
    this.renderOrder = 0;
    this.color = normalizedColor(options.color, [1, 1, 1]);
    this.emissive = normalizedColor(options.emissive, [0, 0, 0]);
    this.emissiveIntensity = finite(options.emissiveIntensity, 1);
    this.roughness = Math.max(0, Math.min(1, finite(options.roughness, 0.5)));
    this.metalness = Math.max(0, Math.min(1, finite(options.metalness, 0)));
    for (const slot of NODE_SLOTS) this[slot] = options[slot] ?? null;
    this._disposed = false;
  }

  _cacheKey() {
    return contentHash('CasimirNodeMaterial', {
      color: this.color,
      emissive: this.emissive,
      emissiveIntensity: this.emissiveIntensity,
      roughness: this.roughness,
      metalness: this.metalness,
      opacity: this.opacity,
      alphaTest: this.alphaTest,
      transparent: this.transparent,
      depthTest: this.depthTest,
      depthWrite: this.depthWrite,
      side: this.side,
      blending: this.blending,
      wireframe: this.wireframe,
      nodes: Object.fromEntries(NODE_SLOTS.map(
        (slot) => [slot, stableSerialize(this[slot])],
      )),
    });
  }

  getCacheKey() {
    return this._cacheKey();
  }

  _compileVertexHLSL(builder) {
    const displacement = vertexNodeExpression(
      hlslExpression(this.positionNode, builder),
    );
    const displaced = displacement == null
      ? 'float4(input.position, 1.0)'
      : `float4(input.position + (${displacement}), 1.0)`;
    return `${NODE_FRAME_HLSL}
CasimirVSOutput VSMain(CasimirVSInput input) {
  CasimirVSOutput output;
  float3 casimirLocalPosition = input.position;
  float3 casimirLocalNormal = input.normal;
  float2 casimirUv = input.uv;
  float3 casimirWorldPosition = mul(gModel, float4(casimirLocalPosition, 1.0)).xyz;
  float3 casimirWorldNormal = normalize(mul((float3x3)gNormalMatrix, casimirLocalNormal));
  float4 casimirWorldTangent = float4(normalize(mul((float3x3)gModel, input.tangent.xyz)), input.tangent.w);
  float4 localPosition = ${displaced};
  float4 worldPosition = mul(gModel, localPosition);
  output.position = mul(gViewProj, worldPosition);
  output.worldPosition = worldPosition.xyz;
  output.worldNormal = normalize(mul((float3x3)gNormalMatrix, input.normal));
  output.localPosition = localPosition.xyz;
  output.localNormal = input.normal;
  output.worldTangent = float4(normalize(mul((float3x3)gModel, input.tangent.xyz)), input.tangent.w);
  output.uv0 = input.uv;
  output.color = input.color;
  return output;
}`;
  }

  _compileFragmentHLSL(builder) {
    const color = hlslExpression(this.colorNode, builder) ?? colorLiteral(this.color);
    const roughness = hlslExpression(this.roughnessNode, builder) ?? number(this.roughness);
    const metalness = hlslExpression(this.metalnessNode, builder) ?? number(this.metalness);
    const emissive = hlslExpression(this.emissiveNode, builder) ??
      `(${colorLiteral(this.emissive)} * ${number(this.emissiveIntensity)})`;
    const normal = hlslExpression(
      this.normalNode ?? normalWorld(),
      builder,
    );
    const opacity = hlslExpression(this.opacityNode, builder) ?? number(this.opacity);
    const customOutput = hlslExpression(this.outputNode, builder);
    const outputType = customOutput != null && this.outputNode?.type === 'vec4'
      ? `float4(${customOutput})`
      : `float4((float3)(${customOutput ?? 'litColor'}), alpha)`;
    return `${NODE_FRAME_HLSL}
float4 PSMain(CasimirPSInput input) : SV_Target0 {
  float3 N = normalize((float3)(${normal}));
  float3 V = normalize(gCameraPos.xyz - input.worldPosition);
  float3 baseColor = (float3)(${color});
  float roughnessValue = clamp((float)(${roughness}), 0.045, 1.0);
  float metalnessValue = saturate((float)(${metalness}));
  float3 emissiveValue = (float3)(${emissive});
  float alpha = saturate((float)(${opacity}));
  float3 F0 = lerp(float3(0.04, 0.04, 0.04), baseColor, metalnessValue);
  float3 lightDirection = normalize(float3(0.45, 0.8, 0.35));
  float3 halfVector = normalize(lightDirection + V);
  float NdotL = saturate(dot(N, lightDirection));
  float NdotV = saturate(dot(N, V)) + 1e-5;
  float NdotH = saturate(dot(N, halfVector));
  float HdotV = saturate(dot(halfVector, V));
  float alpha2 = roughnessValue * roughnessValue;
  float denominator = (NdotH * NdotH * (alpha2 * alpha2 - 1.0) + 1.0);
  float distribution = alpha2 / (3.14159265 * denominator * denominator);
  float k = (roughnessValue + 1.0) * (roughnessValue + 1.0) * 0.125;
  float geometry = (NdotL / (NdotL * (1.0 - k) + k)) *
    (NdotV / (NdotV * (1.0 - k) + k));
  float3 fresnel = F0 + (1.0 - F0) * pow(1.0 - HdotV, 5.0);
  float3 specular = distribution * geometry * fresnel /
    max(4.0 * NdotL * NdotV, 1e-5);
  float3 diffuse = baseColor * (1.0 - metalnessValue) / 3.14159265;
  float3 ambient = baseColor * mix(0.035, 0.12, N.y * 0.5 + 0.5);
  float3 litColor = ambient + (diffuse + specular) * NdotL * 3.2 + emissiveValue;
${this.alphaTest > 0
    ? `  if (alpha <= ${number(this.alphaTest)}) discard;\n` : ''}  return ${outputType};
}`;
  }

  compileHLSL() {
    const cacheKey = this.getCacheKey();
    const cached = hlslCompilationCache.get(cacheKey);
    if (cached) return cached;
    const builder = new CasimirHLSLNodeBuilder();
    const result = {
      vertexHLSL: this._compileVertexHLSL(builder),
      fragmentHLSL: this._compileFragmentHLSL(builder),
      cacheKey,
      uniformLayout: emptyUniformLayout(),
      vertexEntry: 'VSMain',
      fragmentEntry: 'PSMain',
      vertexTarget: 'vs_6_6',
      fragmentTarget: 'ps_6_6',
    };
    this.needsUpdate = false;
    return cacheSet(hlslCompilationCache, cacheKey, result);
  }

  compileWGSL() {
    const cacheKey = `${this.getCacheKey()}-wgsl`;
    const cached = wgslCompilationCache.get(cacheKey);
    if (cached) return cached;
    const builder = new CasimirHLSLNodeBuilder();
    const color = wgslExpression(this.colorNode, builder) ??
      wgslColorLiteral(this.color);
    const roughness = wgslExpression(this.roughnessNode, builder) || number(this.roughness);
    const metalness = wgslExpression(this.metalnessNode, builder) || number(this.metalness);
    const emissive = wgslExpression(this.emissiveNode, builder) ??
      `(${wgslColorLiteral(this.emissive)} * ${number(this.emissiveIntensity)})`;
    const normal = wgslExpression(this.normalNode ?? normalWorld(), builder);
    const opacity = wgslExpression(this.opacityNode, builder) || number(this.opacity);
    const customOutput = wgslExpression(this.outputNode, builder);
    const output = customOutput != null && this.outputNode?.type === 'vec4'
      ? `vec4<f32>(${customOutput})`
      : `vec4<f32>(vec3<f32>(${customOutput ?? 'litColor'}), alpha)`;
    const fragmentWGSL = `${NODE_WGSL_PREAMBLE}
@fragment
fn PSMain(input: CasimirPSInput) -> @location(0) vec4<f32> {
  let N = normalize(vec3<f32>(${normal}));
  let V = normalize(gCameraPos.xyz - input.worldPosition);
  let baseColor = vec3<f32>(${color});
  let roughnessValue = clamp(f32(${roughness}), 0.045, 1.0);
  let metalnessValue = clamp(f32(${metalness}), 0.0, 1.0);
  let emissiveValue = vec3<f32>(${emissive});
  let alpha = clamp(f32(${opacity}), 0.0, 1.0);
  let F0 = mix(vec3<f32>(0.04), baseColor, metalnessValue);
  let L = normalize(vec3<f32>(0.45, 0.8, 0.35));
  let H = normalize(L + V);
  let NdotL = max(dot(N, L), 0.0);
  let NdotV = max(dot(N, V), 1e-5);
  let NdotH = max(dot(N, H), 0.0);
  let HdotV = max(dot(H, V), 0.0);
  let a2 = roughnessValue * roughnessValue;
  let denominator = NdotH * NdotH * (a2 * a2 - 1.0) + 1.0;
  let distribution = a2 / (3.14159265 * denominator * denominator);
  let k = (roughnessValue + 1.0) * (roughnessValue + 1.0) * 0.125;
  let geometry = (NdotL / (NdotL * (1.0 - k) + k)) *
    (NdotV / (NdotV * (1.0 - k) + k));
  let fresnel = F0 + (vec3<f32>(1.0) - F0) * pow(1.0 - HdotV, 5.0);
  let specular = distribution * geometry * fresnel /
    max(4.0 * NdotL * NdotV, 1e-5);
  let diffuse = baseColor * (1.0 - metalnessValue) / 3.14159265;
  let ambient = baseColor * mix(0.035, 0.12, N.y * 0.5 + 0.5);
  let litColor = ambient + (diffuse + specular) * NdotL * 3.2 + emissiveValue;
${this.alphaTest > 0 ? `  if (alpha <= ${number(this.alphaTest)}) { discard; }\n` : ''}  return ${output};
}`;
    const result = { fragmentWGSL, cacheKey };
    this.needsUpdate = false;
    return cacheSet(wgslCompilationCache, cacheKey, result);
  }

  clone() {
    const clone = new CasimirNodeMaterial({
      ...this,
      uuid: undefined,
      color: { ...this.color },
      emissive: { ...this.emissive },
    });
    clone.userData = { ...this.userData };
    clone.needsUpdate = true;
    return clone;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.needsUpdate = false;
  }
}
