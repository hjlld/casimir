import { contentHash, finite, normalizedColor } from './material_utils.mjs';

let materialSequence = 0;

const TYPE_INFO = Object.freeze({
  float: { hlsl: 'float', align: 4, size: 4, components: 1 },
  int: { hlsl: 'int', align: 4, size: 4, components: 1 },
  uint: { hlsl: 'uint', align: 4, size: 4, components: 1 },
  bool: { hlsl: 'bool', align: 4, size: 4, components: 1 },
  vec2: { hlsl: 'float2', align: 8, size: 8, components: 2 },
  vec3: { hlsl: 'float3', align: 16, size: 12, components: 3 },
  vec4: { hlsl: 'float4', align: 16, size: 16, components: 4 },
  mat3: { hlsl: 'float3x3', align: 16, size: 48, components: 9 },
  mat4: { hlsl: 'float4x4', align: 16, size: 64, components: 16 },
});
const TYPE_ALIASES = Object.freeze({
  f32: 'float',
  i32: 'int',
  u32: 'uint',
  float2: 'vec2',
  float3: 'vec3',
  float4: 'vec4',
  float3x3: 'mat3',
  float4x4: 'mat4',
});

function align(value, alignment) {
  return Math.ceil(value / alignment) * alignment;
}

function canonicalType(type) {
  const normalized = TYPE_ALIASES[String(type).toLowerCase()] ?? String(type).toLowerCase();
  if (!TYPE_INFO[normalized]) {
    throw new TypeError(`CasimirHLSLMaterial: unsupported uniform type "${type}"`);
  }
  return normalized;
}

function inferType(value) {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    if (value.length === 2) return 'vec2';
    if (value.length === 3) return 'vec3';
    if (value.length === 4) return 'vec4';
    if (value.length === 9) return 'mat3';
    if (value.length === 16) return 'mat4';
  }
  if (value && typeof value === 'object') {
    if ('r' in value || 'x' in value) {
      return ['b', 'blue'].some((key) => key in value) ? 'vec3'
        : ['a', 'w'].some((key) => key in value) ? 'vec4' : 'vec2';
    }
  }
  return 'float';
}

function uniformEntry(value) {
  if (value && typeof value === 'object' && !Array.isArray(value) &&
      !ArrayBuffer.isView(value) && typeof value.type === 'string') {
    const type = canonicalType(value.type);
    const count = Math.max(1, Math.trunc(finite(value.count, 1)));
    return {
      type,
      count,
      value: value.value ?? value.values ?? Array.from({ length: count }, () => 0),
    };
  }
  const type = inferType(value);
  const count = type.startsWith('vec') || type.startsWith('mat') || type === 'float'
    ? 1 : 1;
  return { type, count, value };
}

function uniformValue(value) {
  return value && typeof value === 'object' && typeof value.type === 'string' &&
    !Array.isArray(value) && !ArrayBuffer.isView(value)
    ? value.value ?? value.values : value;
}

function cloneUniformValue(value) {
  if (Array.isArray(value)) return value.map(cloneUniformValue);
  if (ArrayBuffer.isView(value)) return value.slice();
  if (value && typeof value === 'object') {
    const copy = {};
    for (const [key, item] of Object.entries(value)) {
      copy[key] = cloneUniformValue(item);
    }
    return copy;
  }
  return value;
}

function componentOf(value, index, fallback = 0) {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    return finite(value[index], fallback);
  }
  if (value && typeof value === 'object') {
    const names = ['r', 'g', 'b', 'a'];
    const axes = ['x', 'y', 'z', 'w'];
    return finite(value[names[index]] ?? value[axes[index]], fallback);
  }
  return index === 0 ? finite(value, fallback) : fallback;
}

function writeScalar(view, offset, type, value) {
  if (type === 'int') view.setInt32(offset, finite(value) | 0, true);
  else if (type === 'uint') view.setUint32(offset, Math.max(0, finite(value)) >>> 0, true);
  else if (type === 'bool') view.setUint32(offset, value ? 1 : 0, true);
  else view.setFloat32(offset, finite(value), true);
}

function writeElement(view, offset, type, value) {
  const info = TYPE_INFO[type];
  if (info.components === 1) {
    writeScalar(view, offset, type, value);
    return;
  }
  for (let component = 0; component < info.components; component++) {
    if (type === 'mat3' || type === 'mat4') {
      const columns = type === 'mat3' ? 3 : 4;
      const column = Math.floor(component / columns);
      const row = component % columns;
      view.setFloat32(offset + column * 16 + row * 4, componentOf(value, component), true);
    } else {
      view.setFloat32(offset + component * 4, componentOf(value, component), true);
    }
  }
}

function validIdentifier(name) {
  if (!/^[A-Za-z_]\w*$/.test(name)) {
    throw new TypeError(`CasimirHLSLMaterial: invalid binding name "${name}"`);
  }
  return name;
}

function textureDeclaration(name) {
  return `Texture2D<float4> get_${name}() {
    return ResourceDescriptorHeap[NonUniformResourceIndex(${name}Descriptor)];
  }`;
}

const RAY_QUERY_HELPERS = `float CasimirRayQueryShadow(uint tlasIdx, float3 origin, float3 dir, float tMin, float tMax) {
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

const DEFAULT_VERTEX_HLSL = `CasimirVSOutput VSMain(CasimirVSInput input) {
  CasimirVSOutput output;
  float4 localPosition = float4(input.position, 1.0);
  float4 worldPosition = mul(gModel, localPosition);
  output.position = mul(gViewProj, worldPosition);
  output.worldPosition = worldPosition.xyz;
  output.worldNormal = normalize(mul((float3x3)gNormalMatrix, input.normal));
  output.localPosition = input.position;
  output.localNormal = input.normal;
  output.worldTangent = float4(normalize(mul((float3x3)gModel, input.tangent.xyz)), input.tangent.w);
  output.uv0 = input.uv;
  output.color = input.color;
  return output;
}`;

const DEFAULT_FRAGMENT_HLSL = `float4 PSMain(CasimirPSInput input) : SV_Target0 {
  return float4(input.color.rgb, 1.0);
}`;

export class CasimirHLSLMaterial {
  constructor(options = {}) {
    if (!options || typeof options !== 'object') {
      throw new TypeError('CasimirHLSLMaterial expects an options object');
    }
    this.isMaterial = true;
    this.isCasimirHLSLMaterial = true;
    this.type = 'CasimirHLSLMaterial';
    this.uuid = options.uuid ?? `CasimirHLSLMaterial-${++materialSequence}`;
    this.name = options.name ?? '';
    this.visible = true;
    this.transparent = options.transparent === true;
    this.opacity = Math.max(0, Math.min(1, finite(options.opacity, 1)));
    this.depthTest = options.depthTest !== false;
    this.depthWrite = options.depthWrite !== false;
    this.side = finite(options.side, 0);
    this.blending = finite(options.blending, 1);
    this.wireframe = options.wireframe === true;
    this.needsUpdate = true;
    this.userData = {};
    this.renderOrder = 0;
    this.vertexHLSL = options.vertexHLSL == null ? DEFAULT_VERTEX_HLSL : String(options.vertexHLSL);
    this.fragmentHLSL = options.fragmentHLSL == null ? DEFAULT_FRAGMENT_HLSL : String(options.fragmentHLSL);
    this.vertexEntry = options.vertexEntry ?? 'VSMain';
    this.fragmentEntry = options.fragmentEntry ?? 'PSMain';
    this.vertexTarget = options.vertexTarget ?? 'vs_6_6';
    this.fragmentTarget = options.fragmentTarget ?? 'ps_6_6';
    this.uniforms = {};
    this.textures = {};
    this.useTlas = options.useTlas === true;
    this.raw = options.raw === true;
    this.color = normalizedColor(options.color, [1, 1, 1]);
    this._disposed = false;
    for (const [name, value] of Object.entries(options.uniforms ?? {})) {
      this.setUniform(name, value);
    }
    for (const [name, texture] of Object.entries(options.textures ?? {})) {
      this.setTexture(name, texture);
    }
    this.needsUpdate = true;
  }

  setUniform(name, value) {
    validIdentifier(name);
    const existing = this.uniforms[name];
    if (existing && typeof existing === 'object' &&
        typeof existing.type === 'string' && !Array.isArray(existing)) {
      const next = { ...existing, value };
      this.uniforms[name] = next;
    } else {
      this.uniforms[name] = value;
    }
    this.needsUpdate = true;
    return this;
  }

  getUniform(name) {
    return uniformValue(this.uniforms[name]);
  }

  setTexture(name, texture) {
    validIdentifier(name);
    const isNew = !Object.hasOwn(this.textures, name);
    this.textures[name] = texture;
    if (isNew) this.needsUpdate = true;
    return this;
  }

  getTexture(name) {
    return this.textures[name] ?? null;
  }

  buildUniformLayout() {
    if (this.raw) {
      return {
        byteLength: 0,
        bytes: new Uint8Array(0),
        slots: [],
        textures: {},
        textureSlots: [],
      };
    }
    const slots = [];
    let cursor = 0;
    for (const name of Object.keys(this.uniforms).sort()) {
      validIdentifier(name);
      const entry = uniformEntry(this.uniforms[name]);
      const info = TYPE_INFO[entry.type];
      const alignment = Math.max(16, info.align);
      const stride = align(Math.max(16, info.size), alignment);
      cursor = align(cursor, info.align);
      slots.push({
        name,
        type: entry.type,
        hlslType: info.hlsl,
        offset: cursor,
        size: info.size,
        count: entry.count,
        arrayStride: entry.count > 1 ? stride : 0,
        value: entry.value,
      });
      cursor += entry.count > 1 ? stride * entry.count : info.size;
    }
    const textureSlots = Object.keys(this.textures).sort().map((name) => {
      validIdentifier(name);
      cursor = align(cursor, 4);
      const slot = { name, offset: cursor, size: 4 };
      cursor += 4;
      return slot;
    });
    const byteLength = Math.max(16, align(cursor, 16));
    const bytes = new Uint8Array(byteLength);
    const view = new DataView(bytes.buffer);
    for (const slot of slots) {
      if (slot.count > 1) {
        if (slot.arrayStride < 16) {
          // Arrays are laid out as 16-byte cbuffer elements. Collection values
          // are flat and index into the declared element type.
          throw new TypeError(
            `CasimirHLSLMaterial: array uniform "${slot.name}" requires an explicit object payload`,
          );
        }
        const flat = Array.isArray(slot.value) || ArrayBuffer.isView(slot.value)
          ? Array.from(slot.value) : [];
        const components = TYPE_INFO[slot.type].components;
        for (let item = 0; item < slot.count; item++) {
          writeElement(
            view,
            slot.offset + item * slot.arrayStride,
            slot.type,
            flat.length >= (item + 1) * components
              ? flat.slice(item * components, (item + 1) * components)
              : slot.value,
          );
        }
      } else {
        writeElement(view, slot.offset, slot.type, slot.value);
      }
    }
    const textures = Object.fromEntries(textureSlots.map((slot) => [slot.name, slot]));
    const uniforms = Object.fromEntries(slots.map((slot) => [slot.name, slot]));
    return { byteLength, bytes, slots, uniforms, textures, textureSlots };
  }

  _preamble() {
    const layout = this.buildUniformLayout();
    const declarations = layout.slots.map((slot) => {
      const array = slot.count > 1 ? `[${slot.count}]` : '';
      return `  ${slot.hlslType} ${slot.name}${array};`;
    });
    for (const slot of layout.textureSlots) {
      declarations.push(`  uint ${slot.name}Descriptor;`);
    }
    const textureGetters = layout.textureSlots.map(
      (slot) => textureDeclaration(slot.name),
    ).join('\n');
    return `// Casimir standard HLSL SM 6.6 material preamble.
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
${declarations.length ? `cbuffer CasimirMaterialUniforms : register(b1) {\n${
  declarations.join('\n')}\n};` : ''}
${textureGetters}
SamplerState CasimirLinearClampSampler : register(s0);
SamplerState CasimirPointClampSampler : register(s1);
SamplerState CasimirLinearWrapSampler : register(s2);
SamplerState CasimirAniso16Sampler : register(s3);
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
${this.useTlas ? RAY_QUERY_HELPERS : ''}`;
  }

  buildVertexHLSL() {
    return this.raw ? this.vertexHLSL : `${this._preamble()}\n${this.vertexHLSL}`;
  }

  buildFragmentHLSL() {
    return this.raw ? this.fragmentHLSL : `${this._preamble()}\n${this.fragmentHLSL}`;
  }

  getCacheKey() {
    const layout = this.buildUniformLayout();
    return contentHash(
      this.type,
      this.vertexTarget,
      this.fragmentTarget,
      this.vertexEntry,
      this.fragmentEntry,
      this.raw,
      this.useTlas,
      this.vertexHLSL,
      this.fragmentHLSL,
      layout.slots.map(({ name, type, count }) => ({ name, type, count })),
      layout.textureSlots.map(({ name }) => name),
    );
  }

  clone() {
    const uniforms = Object.fromEntries(Object.entries(this.uniforms).map(
      ([name, value]) => [name, cloneUniformValue(value)],
    ));
    const clone = new CasimirHLSLMaterial({
      ...this,
      uuid: undefined,
      uniforms,
      textures: { ...this.textures },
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

export const HLSL_MATERIAL_UNIFORM_TYPES = Object.freeze(Object.keys(TYPE_INFO));
