import {
  attribute,
  bindlessTexture,
  discardIf,
  dot,
  float,
  hlslFn,
  int,
  mix,
  normalize,
  rayQueryReflect,
  saturate,
  select,
  uint,
  vec2,
  vec3,
  vec4,
  waveActiveSum,
} from './hlsl_node_builder.mjs';
import { local, output, stage } from './hlsl_node_builder.mjs';

export const CASIMIR_GBUFFER_INPUTS = Object.freeze([
  { name: 'position', type: 'vec4', semantic: 'SV_Position' },
  { name: 'worldPosition', type: 'vec3', semantic: 'TEXCOORD0' },
  { name: 'worldNormal', type: 'vec3', semantic: 'TEXCOORD1' },
  { name: 'worldTangent', type: 'vec4', semantic: 'TEXCOORD2' },
  { name: 'uv0', type: 'vec2', semantic: 'TEXCOORD3' },
  { name: 'motionVector', type: 'vec2', semantic: 'TEXCOORD4' },
  { name: 'materialIndex', type: 'uint', semantic: 'TEXCOORD5' },
  { name: 'meshletId', type: 'uint', semantic: 'TEXCOORD6' },
  { name: 'instanceFlags', type: 'uint', semantic: 'TEXCOORD7' },
  { name: 'instanceColor', type: 'vec4', semantic: 'TEXCOORD8' },
  { name: 'clipProfileIndex', type: 'uint', semantic: 'TEXCOORD9' },
  { name: 'frontFace', type: 'bool', semantic: 'SV_IsFrontFace' },
]);

const G_BUFFER_OUTPUTS = Object.freeze([
  { name: 'rt0', type: 'vec4', semantic: 'SV_Target0' },
  { name: 'rt1', type: 'vec4', semantic: 'SV_Target1' },
  { name: 'rt2', type: 'vec4', semantic: 'SV_Target2' },
  { name: 'rt3', type: 'vec4', semantic: 'SV_Target3' },
]);

function materialTableSrv() {
  return hlslFn(
    `uint CasimirMaterialTableSrv() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return frame.Load(292);
}`,
    [],
    'uint',
    { name: 'CasimirMaterialTableSrv', wgslFallback: uint(0) },
  );
}

function materialExtTableSrv() {
  return hlslFn(
    `uint CasimirMaterialExtTableSrv() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return frame.Load(1104);
}`,
    [],
    'uint',
    { name: 'CasimirMaterialExtTableSrv', wgslFallback: uint(0) },
  );
}

function loadMaterialGroup(group, fallback) {
  const name = `CasimirLoadMaterialGroup${group}`;
  return (tableSrv, materialIndex) => hlslFn(
    `float4 ${name}(uint tableSrv, uint materialIndex) {
  if (tableSrv == 0u) return float4(${fallback.join(', ')});
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return asfloat(table.Load4(materialIndex * 64 + ${group * 16}));
}`,
    [tableSrv, materialIndex],
    'vec4',
    { name, wgslFallback: vec4(...fallback) },
  );
}

function loadMaterialExtGroup(group, fallback) {
  const name = `CasimirLoadMaterialExtGroup${group}`;
  return (tableSrv, materialIndex) => hlslFn(
    `float4 ${name}(uint tableSrv, uint materialIndex) {
  if (tableSrv == 0u) return float4(${fallback.join(', ')});
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return asfloat(table.Load4(materialIndex * 64 + ${group * 16}));
}`,
    [tableSrv, materialIndex],
    'vec4',
    { name, wgslFallback: vec4(...fallback) },
  );
}

const loadMaterial0 = loadMaterialGroup(0, [1, 1, 1, 1]);
const loadMaterial1 = loadMaterialGroup(1, [0, 0, 0, 1]);
const loadMaterial2 = loadMaterialGroup(2, [1, 1, 0.5, 0]);
const loadMaterialExt0 = loadMaterialExtGroup(0, [1, 1, 0, 0]);
const loadMaterialExt1 = loadMaterialExtGroup(1, [1, 0, 0, 0]);
const loadMaterialExt2 = loadMaterialExtGroup(2, [0, 0.5, 0, 1.5]);

function loadMaterialExtFlags(tableSrv, materialIndex) {
  return hlslFn(
    `uint CasimirLoadMaterialExtFlags(uint tableSrv, uint materialIndex) {
  if (tableSrv == 0u) return 0u;
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return table.Load(materialIndex * 64u + 48u);
}`,
    [tableSrv, materialIndex],
    'uint',
    { name: 'CasimirLoadMaterialExtFlags', wgslFallback: uint(0) },
  );
}

function loadMaterialSrv(slot) {
  const name = `CasimirLoadMaterialSrv${slot}`;
  return (tableSrv, materialIndex) => hlslFn(
    `uint ${name}(uint tableSrv, uint materialIndex) {
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return table.Load(materialIndex * 64u + ${48 + slot * 4}u);
}`,
    [tableSrv, materialIndex],
    'uint',
    { name, wgslFallback: uint(1) },
  );
}

const loadMaterialSrv0 = loadMaterialSrv(0);
const loadMaterialSrv1 = loadMaterialSrv(1);
const loadMaterialSrv2 = loadMaterialSrv(2);
const loadMaterialSrv3 = loadMaterialSrv(3);

function loadMaterialFlags(tableSrv, materialIndex) {
  return hlslFn(
    `uint CasimirLoadMaterialFlags(uint tableSrv, uint materialIndex) {
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return table.Load(materialIndex * 64 + 44);
}`,
    [tableSrv, materialIndex],
    'uint',
    { name: 'CasimirLoadMaterialFlags', wgslFallback: uint(0) },
  );
}

function flagTest(name, mask, expected) {
  return (flags) => hlslFn(
    `bool ${name}(uint flags) { return ((flags & ${mask}u) == ${expected}u); }`,
    [flags],
    'bool',
    { name, wgslFallback: false },
  );
}

const isNormalNone = flagTest('CasimirNormalModeNone', 0xC0, 0x00);
const isNormalRgbNormalRoughness = flagTest(
  'CasimirNormalModeRgbNormalRoughness',
  0xC0,
  0x80,
);
const isNormalRgb = flagTest('CasimirNormalModeRgb', 0xC0, 0x40);
const isNormalBc5Rg = flagTest('CasimirNormalModeBc5Rg', 0xC0, 0xC0);
const isMetalScalar = flagTest('CasimirMetalModeScalar', 0x300, 0x000);
const isMetalAlbedoAlpha = flagTest('CasimirMetalModeAlbedoAlpha', 0x300, 0x200);
const isMetalPackedAlphaTransAo = flagTest(
  'CasimirMetalModePackedAlphaTransAo',
  0x300,
  0x300,
);
const isMetalAlphaSss = flagTest(
  'CasimirMetalAlphaSss',
  0x4000,
  0x4000,
);
const isDiffuseWrap = flagTest(
  'CasimirDiffuseWrap',
  0x8000,
  0x8000,
);
const isSubsurfaceTint = flagTest(
  'CasimirSubsurfaceTint',
  0x10000,
  0x10000,
);
const isDoubleSided = flagTest('CasimirDoubleSided', 0x10, 0x10);
const isUnlit = flagTest('CasimirUnlit', 0x20000, 0x20000);
const isGreenFlip = (flags) => hlslFn(
  `bool CasimirNormalGreenFlip(uint flags) { return (flags & 0x20u) != 0u; }`,
  [flags],
  'bool',
  { name: 'CasimirNormalGreenFlip', wgslFallback: false },
);
const isNormalXFlip = (flags) => hlslFn(
  `bool CasimirNormalXFlip(uint flags) { return (flags & 0x2000u) != 0u; }`,
  [flags],
  'bool',
  { name: 'CasimirNormalXFlip', wgslFallback: false },
);
const isMetalAlphaInverted = flagTest(
  'CasimirMetalAlphaInverted',
  0x1000,
  0x1000,
);
const hasClearcoatNormal = flagTest(
  'CasimirHasClearcoatNormal',
  0x100,
  0x100,
);
const hasToon = flagTest('CasimirHasToon', 0x200, 0x200);
const hasMatcap = flagTest('CasimirHasMatcap', 0x400, 0x400);
const hasNormalView = flagTest(
  'CasimirHasNormalView',
  0x800,
  0x800,
);
const hasDepthView = flagTest(
  'CasimirHasDepthView',
  0x1000,
  0x1000,
);
const hasDepthPackRgba = flagTest(
  'CasimirHasDepthPackRgba',
  0x40000,
  0x40000,
);
const hasDistanceView = flagTest(
  'CasimirHasDistanceView',
  0x2000,
  0x2000,
);
const hasShadowOnly = flagTest(
  'CasimirHasShadowOnly',
  0x4000,
  0x4000,
);

function matcapUv(worldNormal, worldPosition) {
  return hlslFn(
    `float2 CasimirMatcapUv(float3 worldNormal, float3 worldPosition) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(frameSrv)];
  float3 viewDirection =
      normalize(asfloat(frame.Load3(192u)) - worldPosition);
  float3 right = normalize(cross(float3(0.0, 1.0, 0.0), viewDirection));
  float3 up = cross(viewDirection, right);
  float3 viewNormal = normalize(float3(
      dot(worldNormal, right),
      dot(worldNormal, up),
      dot(worldNormal, viewDirection)));
  return viewNormal.xy * float2(-0.5, 0.5) + 0.5;
}`,
    [worldNormal, worldPosition],
    'vec2',
    { name: 'CasimirMatcapUv', wgslFallback: vec2(0.5, 0.5) },
  );
}

function cameraDistance(worldPosition) {
  return hlslFn(
    `float CasimirCameraDistance(float3 worldPosition) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(frameSrv)];
  return length(asfloat(frame.Load3(192u)) - worldPosition);
}`,
    [worldPosition],
    'float',
    { name: 'CasimirCameraDistance', wgslFallback: float(0) },
  );
}

function clippingDiscard(worldPosition, clipProfileIndex, isShadowPass = false) {
  return hlslFn(
    `bool CasimirClippingDiscard(
    float3 worldPosition, uint clipProfileIndex, bool isShadowPass) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(frameSrv)];
  uint planeCount = min(frame.Load(1152u), 6u);
  for (uint planeIndex = 0u; planeIndex < planeCount; ++planeIndex) {
    float4 plane = asfloat(frame.Load4(1156u + planeIndex * 16u));
    if (dot(worldPosition, plane.xyz) + plane.w < 0.0) return true;
  }
  uint localClipSrv = frame.Load(1356u);
  if ((frame.Load(1128u) & 64u) == 0u ||
      localClipSrv == 0u || clipProfileIndex == 0u) {
    return false;
  }
  ByteAddressBuffer localClips = ResourceDescriptorHeap[
      NonUniformResourceIndex(localClipSrv)];
  uint profileOffset = clipProfileIndex * 256u;
  uint4 profileHeader = localClips.Load4(profileOffset);
  uint localPlaneCount = min(profileHeader.x, 15u);
  if (localPlaneCount == 0u) return false;
  bool clipIntersection = profileHeader.y != 0u;
  bool clipShadows = profileHeader.z != 0u;
  if (isShadowPass && !clipShadows) return false;
  uint clippedPlaneCount = 0u;
  for (uint localIndex = 0u; localIndex < localPlaneCount; ++localIndex) {
    float4 plane = asfloat(localClips.Load4(
        profileOffset + 16u + localIndex * 16u));
    bool clipped = dot(worldPosition, plane.xyz) + plane.w < 0.0;
    if (!clipIntersection && clipped) return true;
    if (clipIntersection && clipped) ++clippedPlaneCount;
  }
  if (clipIntersection && clippedPlaneCount == localPlaneCount) {
    return true;
  }
  return false;
}`,
    [worldPosition, clipProfileIndex, isShadowPass],
    'bool',
    { name: 'CasimirClippingDiscard', wgslFallback: false },
  );
}

function standardForwardLighting(
  worldPosition,
  worldNormal,
  albedo,
  metallic,
  roughness,
  ao,
  emissive,
) {
  return hlslFn(
    `float3 CasimirStandardForwardLighting(
    float3 worldPosition, float3 worldNormal, float3 albedo,
    float metallic, float roughness, float ao, float3 emissive) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(frameSrv)];
  float3 cameraPosition = asfloat(frame.Load3(192u));
  float3 viewDirection = normalize(cameraPosition - worldPosition);
  float3 normal = normalize(worldNormal);
  float nDotV = max(dot(normal, viewDirection), 1.0e-4);
  float3 f0 = lerp(0.04.xxx, albedo, saturate(metallic));
  float punctualRoughness = max(roughness, 0.045);
  float alpha = punctualRoughness * punctualRoughness;
  float alphaSquared = alpha * alpha;
  float3 direct = 0.0;
  uint lightCount = min(frame.Load(240u), 16u);
  uint lightSrv = frame.Load(304u);
  if (lightSrv != 0u) {
    ByteAddressBuffer lights = ResourceDescriptorHeap[
        NonUniformResourceIndex(lightSrv)];
    for (uint lightIndex = 0u; lightIndex < lightCount; ++lightIndex) {
      uint lightOffset = lightIndex * 64u;
      float4 posAndType = asfloat(lights.Load4(lightOffset));
      float4 dirAndRange = asfloat(lights.Load4(lightOffset + 16u));
      float4 colorAndIntensity = asfloat(lights.Load4(lightOffset + 32u));
      float4 coneAndRadius = asfloat(lights.Load4(lightOffset + 48u));
      uint packed = lights.Load(lightOffset + 60u);
      uint lightType = (uint)round(posAndType.w);
      float3 lightDirection = normalize(dirAndRange.xyz);
      float3 toLight;
      float attenuation = 1.0;
      if (lightType == 2u) {
        toLight = -lightDirection;
      } else {
        float3 delta = posAndType.xyz - worldPosition;
        float distanceToLight = length(delta);
        float range = max(dirAndRange.w, 1.0e-4);
        if (distanceToLight >= range) continue;
        toLight = delta / max(distanceToLight, 1.0e-5);
        float distanceSquared = max(dot(delta, delta), 1.0e-5);
        float rangeWindow = saturate(
            1.0 - pow(distanceSquared / max(range * range, 1.0e-6), 2.0));
        float decay = (packed & 0x10000u) != 0u
            ? (float)((packed >> 8u) & 0xffu) / 31.0
            : 2.0;
        attenuation = rangeWindow * rangeWindow;
        if (decay > 0.001) {
          attenuation /= pow(max(distanceToLight,
              max(coneAndRadius.z, 0.01)), decay);
        }
        if (lightType == 1u || lightType == 3u || lightType == 4u) {
          float cone = saturate(
              (dot(-toLight, lightDirection) - coneAndRadius.y) /
              max(coneAndRadius.x - coneAndRadius.y, 1.0e-4));
          attenuation *= cone * cone * (3.0 - 2.0 * cone);
        }
      }
      float nDotL = saturate(dot(normal, toLight));
      if (attenuation <= 0.0 || nDotL <= 0.0) continue;
      float3 halfway = normalize(toLight + viewDirection);
      float nDotH = saturate(dot(normal, halfway));
      float hDotV = saturate(dot(halfway, viewDirection));
      float a2 = alphaSquared;
      float denominator = nDotH * nDotH * (a2 - 1.0) + 1.0;
      float distribution = a2 /
          max(3.14159265359 * denominator * denominator, 1.0e-7);
      float gv = nDotL * sqrt(max(
          a2 + (1.0 - a2) * nDotV * nDotV, 0.0));
      float gl = nDotV * sqrt(max(
          a2 + (1.0 - a2) * nDotL * nDotL, 0.0));
      float visibility = 0.5 / max(gv + gl, 1.0e-5);
      float3 fresnel = f0 + (1.0 - f0) * pow(1.0 - hDotV, 5.0);
      float3 diffuse = albedo * (1.0 - saturate(metallic)) *
          (1.0 - fresnel) / 3.14159265359;
      float3 specular = distribution * visibility * fresnel;
      float3 radiance = max(colorAndIntensity.rgb, 0.0) *
          max(colorAndIntensity.w, 0.0);
      direct += (diffuse + specular) * radiance *
          attenuation * nDotL;
    }
  }
  float3 hemiSky = asfloat(frame.Load3(1004u));
  float3 hemiGround = asfloat(frame.Load3(1016u));
  float3 hemisphere = lerp(
      hemiGround, hemiSky, saturate(normal.y * 0.5 + 0.5)) *
      max(asfloat(frame.Load(1028u)), 0.0);
  float3 ambient = (hemisphere + asfloat(frame.Load3(992u))) *
      albedo * (1.0 - saturate(metallic)) * saturate(ao) /
      3.14159265359;
  return direct + ambient + max(emissive, 0.0);
}`,
    [
      worldPosition,
      worldNormal,
      albedo,
      metallic,
      roughness,
      ao,
      emissive,
    ],
    'vec3',
    { name: 'CasimirStandardForwardLighting', wgslFallback: albedo },
  );
}

function transformMaterialUv(extSrv, materialIndex, uv, extFlags) {
  return hlslFn(
    `float2 CasimirTransformMaterialUv(
    uint tableSrv, uint materialIndex, float2 uv, uint extFlags) {
  if (tableSrv == 0u || (extFlags & 1u) == 0u) return uv;
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  uint offset = materialIndex * 64u;
  float4 transform0 = asfloat(table.Load4(offset));
  float4 transform1 = asfloat(table.Load4(offset + 16u));
  float2 scaled = uv - transform1.zw;
  float2 rotated = float2(
      transform1.x * scaled.x + transform1.y * scaled.y,
      -transform1.y * scaled.x + transform1.x * scaled.y);
  return rotated * transform0.xy + transform1.zw + transform0.zw;
}`,
    [extSrv, materialIndex, uv, extFlags],
    'vec2',
    { name: 'CasimirTransformMaterialUv', wgslFallback: uv },
  );
}

function decodeOctahedral(oct) {
  return hlslFn(
    `float3 CasimirDecodeOctahedral(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 n = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * signs;
  return normalize(n);
}`,
    [oct],
    'vec3',
    { name: 'CasimirDecodeOctahedral', wgslFallback: vec3(0, 0, 1) },
  );
}

function encodeOctahedral(normal) {
  return hlslFn(
    `float2 CasimirEncodeOctahedral(float3 n) {
  float2 e = n.xy / max(abs(n.x) + abs(n.y) + abs(n.z), 1e-6);
  float2 signs = float2(e.x >= 0.0 ? 1.0 : -1.0, e.y >= 0.0 ? 1.0 : -1.0);
  float2 oct = n.z < 0.0 ? (1.0 - abs(e.yx)) * signs : e;
  return oct * 0.5 + 0.5;
}`,
    [normal],
    'vec2',
    { name: 'CasimirEncodeOctahedral', wgslFallback: normal.xy },
  );
}

function alphaDiscard(albedo, cutoff, flags) {
  return hlslFn(
    `bool CasimirAlphaMaskDiscard(float alpha, float cutoff, uint flags) {
  return ((flags >> 2u) & 3u) == 1u && alpha < cutoff;
}`,
    [albedo, cutoff, flags],
    'bool',
    { name: 'CasimirAlphaMaskDiscard', wgslFallback: false },
  );
}

function reflectedIsHit(reflection) {
  return hlslFn(
    `float CasimirReflectionHit(float4 reflection) {
  return saturate(reflection.w);
}`,
    [reflection],
    'float',
    { name: 'CasimirReflectionHit', wgslFallback: float(0) },
  );
}

function isMeshletDebugView() {
  return hlslFn(
    `bool CasimirIsMeshletDebugView() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return frame.Load(256) == 6u;
}`,
    [],
    'bool',
    { name: 'CasimirIsMeshletDebugView', wgslFallback: false },
  );
}

function frontFaceMaterialValue(index, frontFace) {
  return hlslFn(
    `float CasimirFrontFaceMaterialValue(uint index, bool frontFace) {
  uint materialClass = index == 0u ? 0u : min(index - 1u, 5u);
  uint code = 1u + materialClass * 16u;
  if (!frontFace) code |= 128u;
  return (float)code;
}`,
    [index, frontFace],
    'float',
    { name: 'CasimirFrontFaceMaterialValue', wgslFallback: float(0) },
  );
}

function diagnosticGbufferValue(materialValue, instanceFlags, featureValue) {
  return hlslFn(
    `float CasimirDiagnosticGBufferValue(
    float materialValue,
    uint instanceFlags,
    float featureValue) {
  uint code = (uint)round(materialValue);
  if ((instanceFlags & 2u) != 0u) code |= 256u;
  code |= (uint)round(featureValue) & 14u;
  return (float)code;
}`,
    [materialValue, instanceFlags, featureValue],
    'float',
    { name: 'CasimirDiagnosticGBufferValue', wgslFallback: float(0) },
  );
}

function gbufferFeatureValue(
  instanceFlags,
  diffuseWrap,
  subsurfaceTint,
  unlit,
  clearcoat,
  clearcoatRoughness,
  hasClearcoat,
  toon,
) {
  return hlslFn(
    `float CasimirGBufferFeatureValue(
    uint instanceFlags,
    bool diffuseWrap,
    bool subsurfaceTint,
    bool unlit,
    float clearcoat,
    float clearcoatRoughness,
    bool hasClearcoat,
    bool toon) {
  uint value = 0u;
  if ((instanceFlags & 2u) != 0u) value |= 1u;
  if (diffuseWrap) value |= 2u;
  if (subsurfaceTint) value |= 4u;
  if ((instanceFlags & 4u) != 0u) value |= 8u;
  if (unlit) value |= 16u;
  uint clearcoatQ = hasClearcoat
      ? (uint)round(saturate(clearcoat) * 7.0)
      : 0u;
  uint clearcoatRoughQ = hasClearcoat
      ? (uint)round(saturate(clearcoatRoughness) * 7.0)
      : 0u;
  if (toon) value |= 0x800u;
  return (float)(value | (clearcoatQ << 5u) | (clearcoatRoughQ << 8u));
}`,
    [
      instanceFlags,
      diffuseWrap,
      subsurfaceTint,
      unlit,
      clearcoat,
      clearcoatRoughness,
      hasClearcoat,
      toon,
    ],
    'float',
    { name: 'CasimirGBufferFeatureValue', wgslFallback: float(0) },
  );
}

function materialIndexChannels(materialIndex) {
  return hlslFn(
    `float2 CasimirGBufferMaterialIndex(uint materialIndex) {
  return float2(
      (float)(materialIndex & 0x3FFu),
      (float)((materialIndex >> 10u) & 0x3FFu));
}`,
    [materialIndex],
    'vec2',
    {
      name: 'CasimirGBufferMaterialIndex',
      // The production G-Buffer path consumes this helpers' exact uint
      // implementation below. WGSL has no portable bitcast/bitwise fragment
      // intrinsic in this small cross-compilation fallback, so keep a stable
      // neutral value rather than emitting invalid u32 arithmetic as f32.
      wgslFallback: vec2(0, 0),
    },
  );
}

function unlitEnvironmentAlbedo(
  tableSrv,
  materialIndex,
  worldPosition,
  worldNormal,
  albedo,
  unlit,
) {
  return hlslFn(
    `float3 CasimirUnlitEnvironmentAlbedo(
    uint tableSrv,
    uint materialIndex,
    float3 worldPosition,
    float3 worldNormal,
    float3 albedo,
    bool unlit) {
  if (!unlit || tableSrv == 0u) return albedo;
  ByteAddressBuffer table = ResourceDescriptorHeap[
      NonUniformResourceIndex(tableSrv)];
  uint offset = materialIndex * 64u;
  uint flags = table.Load(offset + 56u);
  uint envSrv = table.Load(offset + 52u);
  if ((flags & 1u) == 0u || envSrv == 0u) return albedo;

  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(frameSrv)];
  float3 viewDirection =
      normalize(asfloat(frame.Load3(192u)) - worldPosition);
  float3 direction = reflect(-viewDirection, normalize(worldNormal));
  if ((flags & 4u) != 0u) {
    direction = refract(-viewDirection, normalize(worldNormal), 0.95);
  }

  float3 environment;
  if ((flags & 2u) != 0u) {
    TextureCube<float4> cube = ResourceDescriptorHeap[
        NonUniformResourceIndex(envSrv)];
    float cubeX = (flags & 16u) != 0u ? -direction.x : direction.x;
    environment = cube.SampleLevel(
        s0, float3(cubeX, direction.y, direction.z), 0.0).rgb;
  } else {
    Texture2D<float4> equirectangular = ResourceDescriptorHeap[
        NonUniformResourceIndex(envSrv)];
    float2 uv = float2(
        atan2(direction.z, direction.x) / 6.28318530718 + 0.5,
        0.5 + asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265359);
    environment = equirectangular.SampleLevel(s0, uv, 0.0).rgb;
  }

  environment *= max(asfloat(frame.Load(1120u)), 0.0);
  float reflectivity =
      (float)((flags >> 8u) & 255u) / 255.0;
  uint combine = (flags >> 3u) & 3u;
  if (combine == 1u) {
    return lerp(albedo, environment, reflectivity);
  }
  if (combine == 2u) {
    return albedo + environment * reflectivity;
  }
  return lerp(albedo, albedo * environment, reflectivity);
}`,
    [
      tableSrv,
      materialIndex,
      worldPosition,
      worldNormal,
      albedo,
      unlit,
    ],
    'vec3',
    {
      name: 'CasimirUnlitEnvironmentAlbedo',
      wgslFallback: albedo,
    },
  );
}

function directDiagnosticMode() {
  return hlslFn(
    `bool CasimirDirectDiagnosticMode() {
  return gParams[0].w != 0u;
}`,
    [],
    'bool',
    { name: 'CasimirDirectDiagnosticMode', wgslFallback: false },
  );
}

function meshletColor(meshletId) {
  return hlslFn(
    `float3 CasimirMeshletColor(uint meshletId) {
  float3 p = frac(float3(meshletId, meshletId, meshletId) *
                  float3(0.1031, 0.11369, 0.13787));
  p += dot(p, p.yzx + 33.33);
  return frac((p.xxy + p.yzz) * p.zyx);
}`,
    [meshletId],
    'vec3',
    { name: 'CasimirMeshletColor', wgslFallback: vec3(0.5) },
  );
}

function decodeNormal(
  normalRough,
  worldPosition,
  uv,
  worldNormal,
  worldTangent,
  normalScale,
  flags,
  frontFace,
) {
  const nxRaw = normalRough.r.mul(2).sub(1);
  const nx = select(
    isNormalXFlip(flags),
    nxRaw.mul(-1),
    nxRaw,
  );
  const nyRaw = normalRough.g.mul(2).sub(1);
  const ny = select(
    isGreenFlip(flags),
    nyRaw.mul(-1),
    nyRaw,
  );
  const nz = saturate(float(1).sub(nx.mul(nx)).sub(ny.mul(ny))).sqrt();
  const nrmr = vec3(nx, ny, nz);
  const bc5 = vec3(
    normalRough.r.mul(2).sub(1),
    ny,
    saturate(float(1).sub(
      normalRough.r.mul(2).sub(1).mul(normalRough.r.mul(2).sub(1)),
    ).sub(ny.mul(ny))).sqrt(),
  );
  const standard = vec3(
    normalRough.r.mul(2).sub(1),
    ny,
    normalRough.b.mul(2).sub(1),
  );
  const tangentNormal = select(
    isNormalNone(flags),
    vec3(0, 0, 1),
    select(
      isNormalRgbNormalRoughness(flags),
      nrmr,
      select(
        isNormalRgb(flags),
        standard,
        select(isNormalBc5Rg(flags), bc5, standard),
      ),
    ),
  );
  return hlslFn(
    `float3 CasimirPerturbNormal2Arb(
    float3 worldPosition,
    float3 surfNorm,
    float2 uv,
    float3 mapN,
    float2 normalScale,
    bool isFrontFace) {
  float3 q0 = ddx(worldPosition);
  float3 q1 = -ddy(worldPosition);
  float2 st0 = ddx(uv);
  float2 st1 = -ddy(uv);
  float3 n = normalize(surfNorm);
  float3 q1perp = cross(q1, n);
  float3 q0perp = cross(n, q0);
  float3 t = q1perp * st0.x + q0perp * st1.x;
  float3 b = q1perp * st0.y + q0perp * st1.y;
  if (!isFrontFace) {
    t = -t;
    b = -b;
  }
  float determinant = max(dot(t, t), dot(b, b));
  if (determinant <= 1.0e-20 || !isfinite(determinant)) {
    return n;
  }
  float scale = rsqrt(determinant);
  float3 perturbed = normalize(
      t * (mapN.x * normalScale.x * scale) +
      b * (mapN.y * normalScale.y * scale) +
      n * mapN.z);
  return all(isfinite(perturbed)) ? perturbed : n;
}

float3 CasimirApplyTangentNormal(
    float3 worldPosition,
    float3 normal,
    float2 uv,
    float4 tangent,
    float3 value,
    float2 normalScale,
    bool frontFace,
    uint flags) {
  if ((flags & 0xC0u) == 0u) {
    return normalize(normal);
  }
  if (abs(tangent.w) <= 0.5) {
    return CasimirPerturbNormal2Arb(
        worldPosition, normal, uv, value, normalScale, frontFace);
  }
  float3 n = normalize(normal);
  value.xy *= normalScale;
  float3 t = tangent.xyz - n * dot(n, tangent.xyz);
  if (length(t) < 1.0e-5) {
    float3 axis = abs(n.y) < 0.9 ? float3(0, 1, 0) : float3(1, 0, 0);
    t = cross(axis, n);
  }
  t = normalize(t);
  float3 b = normalize(cross(n, t) * tangent.w);
  return normalize(t * value.x + b * value.y + n * value.z);
}`,
    [
      worldPosition,
      worldNormal,
      uv,
      worldTangent,
      tangentNormal,
      normalScale,
      frontFace,
      flags,
    ],
    'vec3',
    {
      name: 'CasimirApplyTangentNormal',
      wgslFallback: normalize(worldNormal),
    },
  );
}

function loadNormalScales(tableSrv, materialIndex) {
  return hlslFn(
    `float4 CasimirLoadNormalScales(uint tableSrv, uint materialIndex) {
  if (tableSrv == 0u) return float4(1.0, 1.0, 1.0, 1.0);
  ByteAddressBuffer table = ResourceDescriptorHeap[
      NonUniformResourceIndex(tableSrv)];
  uint packed = table.Load(materialIndex * 64u + 60u);
  return (float4(
      (float)(packed & 255u),
      (float)((packed >> 8u) & 255u),
      (float)((packed >> 16u) & 255u),
      (float)((packed >> 24u) & 255u)) / 63.75) - 2.0;
}`,
    [tableSrv, materialIndex],
    'vec4',
    { name: 'CasimirLoadNormalScales', wgslFallback: vec4(1, 1, 1, 1) },
  );
}

function frontFaceNormal(worldNormal, frontFace, flags) {
  return hlslFn(
    `float3 CasimirFrontFaceNormal(float3 normal, bool frontFace, uint flags) {
  return ((flags & 16u) != 0u && !frontFace) ? -normal : normal;
}`,
    [worldNormal, frontFace, flags],
    'vec3',
    { name: 'CasimirFrontFaceNormal', wgslFallback: normalize(worldNormal) },
  );
}

function applyFlatShading(worldPosition, worldNormal, flags) {
  return hlslFn(
    `float3 CasimirApplyFlatShading(
    float3 worldPosition, float3 worldNormal, uint flags) {
  if ((flags & 0x100000u) == 0u) return worldNormal;
  float3 dx = ddx(worldPosition);
  float3 dy = ddy(worldPosition);
  float3 flatNormal = cross(dx, dy);
  float lengthSquared = dot(flatNormal, flatNormal);
  if (lengthSquared <= 1.0e-20) return worldNormal;
  flatNormal *= rsqrt(lengthSquared);
  if (dot(flatNormal, worldNormal) < 0.0) flatNormal = -flatNormal;
  return flatNormal;
}`,
    [worldPosition, worldNormal, flags],
    'vec3',
    { name: 'CasimirApplyFlatShading', wgslFallback: worldNormal },
  );
}

function frontFaceTangent(worldTangent, frontFace, flags) {
  return hlslFn(
    `float4 CasimirFrontFaceTangent(float4 tangent, bool frontFace, uint flags) {
  float handedness = ((flags & 16u) != 0u && !frontFace) ? -1.0 : 1.0;
  return float4(tangent.xyz, tangent.w * handedness);
}`,
    [worldTangent, frontFace, flags],
    'vec4',
    { name: 'CasimirFrontFaceTangent', wgslFallback: worldTangent },
  );
}

function materialCommon() {
  const materialIndex = attribute('input.materialIndex', 'uint');
  const uv = attribute('input.uv0', 'vec2');
  const worldPosition = attribute('input.worldPosition', 'vec3');
  const worldNormal = attribute('input.worldNormal', 'vec3');
  const worldTangent = attribute('input.worldTangent', 'vec4');
  const frontFace = attribute('input.frontFace', 'bool');
  const motion = attribute('input.motionVector', 'vec2');
  const meshletId = attribute('input.meshletId', 'uint');
  const instanceFlags = attribute('input.instanceFlags', 'uint');
  const instanceColor = attribute('input.instanceColor', 'vec4');
  const clipProfileIndex = attribute('input.clipProfileIndex', 'uint');
  const dynamicReceiver = hlslFn(
    `float CasimirDynamicReceiver(uint flags) {
  return (flags & 2u) != 0u ? 1.0 : 0.0;
}`,
    [instanceFlags],
    'float',
    { name: 'CasimirDynamicReceiver', wgslFallback: float(0) },
  );
  const frameMaterialSrv = materialTableSrv();
  const frameMaterialExtSrv = materialExtTableSrv();
  const fragment = { materialIndex };
  const group0 = loadMaterial0(frameMaterialSrv, materialIndex);
  const group1 = loadMaterial1(frameMaterialSrv, materialIndex);
  const group2 = loadMaterial2(frameMaterialSrv, materialIndex);
  const baseColorSrv = loadMaterialSrv0(frameMaterialSrv, materialIndex);
  const normalRoughSrv = loadMaterialSrv1(frameMaterialSrv, materialIndex);
  const metallicAoSrv = loadMaterialSrv2(frameMaterialSrv, materialIndex);
  const emissiveSrv = loadMaterialSrv3(frameMaterialSrv, materialIndex);
  const flags = loadMaterialFlags(frameMaterialSrv, materialIndex);
  const ext0 = loadMaterialExt0(frameMaterialExtSrv, materialIndex);
  const ext1 = loadMaterialExt1(frameMaterialExtSrv, materialIndex);
  const ext2 = loadMaterialExt2(frameMaterialExtSrv, materialIndex);
  const extFlags = loadMaterialExtFlags(
    frameMaterialExtSrv,
    materialIndex,
  );
  const normalScales = loadNormalScales(
    frameMaterialExtSrv,
    materialIndex,
  );
  const hasClearcoat = hlslFn(
    `bool CasimirHasClearcoat(uint flags) {
  return (flags & 8u) != 0u;
}`,
    [extFlags],
    'bool',
    { name: 'CasimirHasClearcoat', wgslFallback: false },
  );
  const transformedUv = transformMaterialUv(
    frameMaterialExtSrv,
    materialIndex,
    uv,
    extFlags,
  );
  const diffuseWrap = isDiffuseWrap(flags);
  const subsurfaceTint = isSubsurfaceTint(flags);
  const unlit = isUnlit(flags);
  const doubleSided = isDoubleSided(flags);
  const toon = hasToon(extFlags);
  const matcap = hasMatcap(extFlags);
  const normalView = hasNormalView(extFlags);
  const depthView = hasDepthView(extFlags);
  const depthPackRgba = hasDepthPackRgba(extFlags);
  const distanceView = hasDistanceView(extFlags);
  const shadowOnly = hasShadowOnly(extFlags);
  const regularAlbedoTex = bindlessTexture(
    baseColorSrv,
    transformedUv,
    { sampler: 'linearWrap', fallback: vec4(1, 1, 1, 1) },
  );
  const matcapSample = bindlessTexture(
    baseColorSrv,
    matcapUv(worldNormal, worldPosition),
    { sampler: 'linearWrap', fallback: vec4(1, 1, 1, 1) },
  );
  const albedoTex = select(matcap, matcapSample, regularAlbedoTex);
  const normalTex = bindlessTexture(
    normalRoughSrv,
    transformedUv,
    { sampler: 'linearWrap', fallback: vec4(0.5, 0.5, 1, 0.5) },
  );
  const metallicTex = bindlessTexture(
    metallicAoSrv,
    transformedUv,
    { sampler: 'linearWrap', fallback: vec4(1, 0, 1, 1) },
  );
  const emissiveTex = bindlessTexture(
    emissiveSrv,
    transformedUv,
    { sampler: 'linearWrap', fallback: vec4(0, 0, 0, 1) },
  );
  const albedo = group0.mul(albedoTex).mul(
    vec4(instanceColor.x, instanceColor.y, instanceColor.z, 1),
  );
  const geometricNormal = frontFaceNormal(worldNormal, frontFace, flags);
  const geometricTangent = frontFaceTangent(worldTangent, frontFace, flags);
  const decodedNormalTex = normalTex;
  const sampledWorldNormalDecoded = decodeNormal(
    decodedNormalTex,
    worldPosition,
    transformedUv,
    geometricNormal,
    geometricTangent,
    normalScales.xy,
    flags,
    frontFace,
  );
  const worldNormalDecoded = applyFlatShading(
    worldPosition,
    sampledWorldNormalDecoded,
    flags,
  );
  const environmentAlbedo = unlitEnvironmentAlbedo(
    frameMaterialExtSrv,
    materialIndex,
    worldPosition,
    worldNormalDecoded,
    albedo.rgb,
    unlit,
  );
  const normalViewColor = worldNormalDecoded.mul(float(0.5)).add(float(0.5));
  const radialDistance = cameraDistance(worldPosition);
  const standardDepth = hlslFn(
    `float CasimirThreeStandardDepth(float3 worldPosition) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(frameSrv)];
  float4 value = float4(worldPosition, 1.0);
  float4 clip = asfloat(frame.Load4(0u)) * value.x +
      asfloat(frame.Load4(16u)) * value.y +
      asfloat(frame.Load4(32u)) * value.z +
      asfloat(frame.Load4(48u)) * value.w;
  float reversedDepth = clip.z / max(abs(clip.w), 1.0e-6);
  return saturate(1.0 - reversedDepth);
}`,
    [worldPosition],
    'float',
    { name: 'CasimirThreeStandardDepth', wgslFallback: float(0) },
  );
  const packedDepth = hlslFn(
    `float4 CasimirPackDepthRgba(float value) {
  value = saturate(value);
  if (value <= 0.0) return float4(0.0, 0.0, 0.0, 0.0);
  if (value >= 1.0) return float4(1.0, 1.0, 1.0, 1.0);
  float scaled = value * 16777216.0;
  float alpha = frac(scaled);
  float high = floor(scaled);
  float blue = frac(high / 256.0);
  high = floor(high / 256.0);
  float green = frac(high / 256.0);
  float red = floor(high / 256.0);
  return float4(red / 255.0, green * 256.0 / 255.0,
      blue * 256.0 / 255.0, alpha);
}`,
    [standardDepth],
    'vec4',
    { name: 'CasimirPackDepthRgba', wgslFallback: vec4(0, 0, 0, 0) },
  );
  const distanceValue = hlslFn(
    `float CasimirDistanceViewValue(float distanceToCamera) {
  return saturate(distanceToCamera / 1000.0);
}`,
    [radialDistance],
    'float',
    { name: 'CasimirDistanceViewValue', wgslFallback: float(0) },
  );
  const basicDepth = float(1).sub(standardDepth);
  const depthColor = select(
    depthPackRgba,
    packedDepth.rgb,
    vec3(basicDepth, basicDepth, basicDepth),
  );
  const distanceColor = vec3(distanceValue, distanceValue, distanceValue);
  const shadowOnlyColor = albedo.rgb.mul(float(0.035));
  const albedoWithEnvironment = select(
    shadowOnly,
    shadowOnlyColor,
    select(
      distanceView,
      distanceColor,
      select(
        depthView,
        depthColor,
        select(normalView, normalViewColor, environmentAlbedo),
      ),
    ),
  );
  const albedoAlphaMetallic = select(
    isMetalAlphaInverted(flags),
    float(1).sub(albedoTex.a).mul(group2.y),
    albedoTex.a.mul(group2.y),
  );
  const metallic = select(
    isMetalScalar(flags),
    group2.y,
    select(
      isMetalAlbedoAlpha(flags),
      albedoAlphaMetallic,
      select(
        isMetalPackedAlphaTransAo(flags),
        albedoAlphaMetallic,
        metallicTex.g.mul(group2.y),
      ),
    ),
  );
  const ao = select(
    isMetalScalar(flags),
    float(1),
    select(
      isMetalAlbedoAlpha(flags),
      float(1),
      select(
        isMetalPackedAlphaTransAo(flags),
        select(
          isMetalAlphaSss(flags),
          metallicTex.b,
          metallicTex.b.mul(mix(float(0.65), float(1), metallicTex.a)),
        ),
        metallicTex.b,
      ),
    ),
  );
  const roughness = select(
    isNormalRgbNormalRoughness(flags),
    normalTex.a.mul(group2.x),
    select(
      isNormalBc5Rg(flags),
      group2.x,
      select(
        isNormalRgb(flags),
        group2.x,
        normalTex.b.mul(group2.x),
      ),
    ),
  );
  const emissive = group1.xyz.mul(emissiveTex.rgb).mul(group1.w);
  const maskAlpha = select(
    isMetalPackedAlphaTransAo(flags),
    metallicTex.r,
    albedoTex.a,
  );
  Object.assign(fragment, {
    uv,
    worldPosition,
    worldNormal,
    worldTangent,
    frontFace,
    motion,
    meshletId,
    instanceFlags,
    instanceColor,
    clipProfileIndex,
    dynamicReceiver,
    frameMaterialSrv,
    group0,
    group1,
    group2,
    baseColorSrv,
    normalRoughSrv,
    metallicAoSrv,
    emissiveSrv,
    flags,
    ext0,
    ext1,
    ext2,
    extFlags,
    transformedUv,
    hasClearcoat,
    toon,
    matcap,
    normalView,
    depthView,
    depthPackRgba,
    distanceView,
    shadowOnly,
    diffuseWrap,
    unlit,
    subsurfaceTint,
    albedoTex,
    normalTex,
    metallicTex,
    emissiveTex,
    albedo,
    albedoWithEnvironment,
    worldNormalDecoded,
    metallic,
    ao,
    roughness,
    emissive,
    maskAlpha,
    doubleSided,
  });
  return fragment;
}

export function buildStandardPbrGBufferShader() {
  return {
    name: 'casimir-pbr-gbuffer',
    buildHLSL(builder) {
      const m = materialCommon();
      const oct = encodeOctahedral(m.worldNormalDecoded);
      const clusterColor = meshletColor(m.meshletId);
      const meshletDebug = isMeshletDebugView();
      const featureValue = gbufferFeatureValue(
        m.instanceFlags,
        m.diffuseWrap,
        m.subsurfaceTint,
        m.unlit,
        m.ext2.x,
        m.ext2.y,
        m.hasClearcoat,
        m.toon,
      );
      const materialChannels = materialIndexChannels(m.materialIndex);
      const diagnosticMaterial = frontFaceMaterialValue(
        m.materialIndex,
        m.frontFace,
      );
      const diagnosticValue = diagnosticGbufferValue(
        diagnosticMaterial,
        m.instanceFlags,
        featureValue,
      );
      const diagnosticMode = directDiagnosticMode();
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          local('matSrv', 'uint', m.frameMaterialSrv),
          local('m0', 'vec4', m.group0),
          local('m1', 'vec4', m.group1),
          local('m2', 'vec4', m.group2),
          local('matFlags', 'uint', m.flags),
          local('albedoSample', 'vec4', m.albedoTex),
          local('normalSample', 'vec4', m.normalTex),
          local('metalSample', 'vec4', m.metallicTex),
          local('emissiveSample', 'vec4', m.emissiveTex),
          local('albedo', 'vec4', m.albedo),
          local('worldN', 'vec3', m.worldNormalDecoded),
          local('metallic', 'float', m.metallic),
          local('ambientOcclusion', 'float', m.ao),
          local('roughness', 'float', m.roughness),
          local('emissive', 'vec3', m.emissive),
          local('octNormal', 'vec2', oct),
          local('clusterColor', 'vec3', clusterColor),
          local('featureValue', 'float', featureValue),
          local('diagnosticValue', 'float', diagnosticValue),
          discardIf(clippingDiscard(
            m.worldPosition,
            m.clipProfileIndex,
            false,
          )),
          discardIf(alphaDiscard(m.maskAlpha, m.group2.z, m.flags)),
          output('output.rt0', select(
            meshletDebug,
            vec4(clusterColor, 1),
            vec4(
              m.albedoWithEnvironment.x,
              m.albedoWithEnvironment.y,
              m.albedoWithEnvironment.z,
              m.metallic,
            ),
          )),
          output('output.rt1', vec4(
            oct.x,
            oct.y,
            m.roughness,
            select(diagnosticMode, diagnosticValue, featureValue),
          )),
          output('output.rt2', vec4(m.emissive.x, m.emissive.y, m.emissive.z, m.ao)),
          output('output.rt3', vec4(
            m.motion.x,
            m.motion.y,
            materialChannels.x,
            materialChannels.y,
          )),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const oct = encodeOctahedral(m.worldNormalDecoded);
      const clusterColor = meshletColor(m.meshletId);
      const meshletDebug = isMeshletDebugView();
      const featureValue = gbufferFeatureValue(
        m.instanceFlags,
        m.diffuseWrap,
        m.subsurfaceTint,
        m.unlit,
        m.ext2.x,
        m.ext2.y,
        m.hasClearcoat,
        m.toon,
      );
      const materialChannels = materialIndexChannels(m.materialIndex);
      return builder._buildStage({
        entryPoint: 'main',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          local('albedo', 'vec4', m.albedo),
          local('worldN', 'vec3', m.worldNormalDecoded),
          local('metallic', 'float', m.metallic),
          local('ambientOcclusion', 'float', m.ao),
          local('roughness', 'float', m.roughness),
          local('emissiveSample', 'vec4', m.emissiveTex),
          local('octNormal', 'vec2', oct),
          local('clusterColor', 'vec3', clusterColor),
          discardIf(alphaDiscard(m.maskAlpha, m.group2.z, m.flags)),
          output('output.rt0', select(
            meshletDebug,
            vec4(clusterColor, 1),
            vec4(
              m.albedoWithEnvironment.x,
              m.albedoWithEnvironment.y,
              m.albedoWithEnvironment.z,
              m.metallic,
            ),
          )),
          output('output.rt1', vec4(
            oct.x, oct.y, m.roughness, featureValue)),
          output('output.rt2', vec4(m.emissive.x, m.emissive.y, m.emissive.z, m.ao)),
          output('output.rt3', vec4(
            m.motion.x,
            m.motion.y,
            materialChannels.x,
            materialChannels.y,
          )),
        ],
      }, 'wgsl');
    },
  };
}

export function buildEmissiveGBufferShader() {
  return {
    name: 'casimir-emissive-gbuffer',
    buildHLSL(builder) {
      const m = materialCommon();
      const featureValue = gbufferFeatureValue(
        m.instanceFlags,
        m.diffuseWrap,
        m.subsurfaceTint,
        m.unlit,
        m.ext2.x,
        m.ext2.y,
        m.hasClearcoat,
        m.toon,
      );
      const materialChannels = materialIndexChannels(m.materialIndex);
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          local('emissive', 'vec3', m.emissive.mul(float(1.8))),
          output('output.rt0', vec4(0, 0, 0, 0)),
          output('output.rt1', vec4(encodeOctahedral(normalize(m.worldNormal)).x,
            encodeOctahedral(normalize(m.worldNormal)).y, 1,
            featureValue)),
          output('output.rt2', vec4(m.emissive.x, m.emissive.y, m.emissive.z, 1)),
          output('output.rt3', vec4(
            m.motion.x,
            m.motion.y,
            materialChannels.x,
            materialChannels.y,
          )),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const emissive = m.emissive.mul(float(1.8));
      const featureValue = gbufferFeatureValue(
        m.instanceFlags,
        m.diffuseWrap,
        m.subsurfaceTint,
        m.unlit,
        m.ext2.x,
        m.ext2.y,
        m.hasClearcoat,
        m.toon,
      );
      const materialChannels = materialIndexChannels(m.materialIndex);
      return builder._buildStage({
        entryPoint: 'main',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          output('output.rt0', vec4(0, 0, 0, 0)),
          output('output.rt1', vec4(normalize(m.worldNormal).x,
            normalize(m.worldNormal).y, 1, featureValue)),
          output('output.rt2', vec4(emissive.x, emissive.y, emissive.z, 1)),
          output('output.rt3', vec4(
            m.motion.x,
            m.motion.y,
            materialChannels.x,
            materialChannels.y,
          )),
        ],
      }, 'wgsl');
    },
  };
}

function cameraPosition() {
  return hlslFn(
    `float3 CasimirCameraPosition() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return asfloat(frame.Load3(192));
}`,
    [],
    'vec3',
    { name: 'CasimirCameraPosition', wgslFallback: vec3(0, 0, 6) },
  );
}

function tlasSrv() {
  return hlslFn(
    `uint CasimirTlasSrv() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return frame.Load(272);
}`,
    [],
    'uint',
    { name: 'CasimirTlasSrv', wgslFallback: uint(0) },
  );
}

export function buildGlassForwardShader() {
  return {
    name: 'casimir-glass-forward',
    buildHLSL(builder) {
      const m = materialCommon();
      const camera = cameraPosition();
      const tlas = tlasSrv();
      const view = normalize(camera.sub(m.worldPosition));
      const facing = saturate(dot(view, normalize(m.worldNormal)));
      const fresnel = float(1).sub(facing).pow(5).saturate();
      const rayOrigin = m.worldPosition.add(normalize(m.worldNormal).mul(0.002));
      const rayDirection = view.mul(-1).reflect(normalize(m.worldNormal));
      const reflection = rayQueryReflect(
        tlas,
        rayOrigin,
        rayDirection,
        float(100),
        { fallback: vec4(-1, 0, 0, 0) },
      );
      const hit = reflectedIsHit(reflection);
      const roughHighlight = m.roughness.mul(hit).mul(0.15);
      const baseGlassColor = mix(
        m.albedo.rgb,
        m.albedo.rgb.add(float(1).sub(m.albedo.rgb).mul(fresnel)),
        float(0.55).add(roughHighlight),
      );
      const transmission = m.ext2.z.saturate();
      const isPhysicalTransmission = hlslFn(
        `bool CasimirIsPhysicalTransmission(float value) {
  return value > 0.01;
}`,
        [transmission],
        'bool',
        { name: 'CasimirIsPhysicalTransmission', wgslFallback: false },
      );
      const ior = m.ext2.w.max(1);
      const iorF0 = ior.sub(1).div(ior.add(1)).pow(2);
      const physicalFresnel = iorF0.add(
        float(1).sub(iorF0).mul(float(1).sub(facing).pow(5)),
      );
      const tracedGlassReflection = select(
        hit,
        reflection.rgb.max(0),
        baseGlassColor,
      );
      const glassColor = mix(
        baseGlassColor,
        baseGlassColor.mul(float(1).sub(transmission.mul(0.55)))
          .add(tracedGlassReflection.mul(transmission)),
        transmission,
      );
      const physicalAlpha = saturate(
        m.group0.a.mul(
          float(1).sub(transmission).add(
            physicalFresnel.mul(transmission),
          ),
        ),
      );
      const directAlpha = saturate(
        m.maskAlpha.mul(m.group0.a),
      );
      const standardColor = standardForwardLighting(
        m.worldPosition,
        m.worldNormalDecoded,
        m.albedo.rgb,
        m.metallic,
        m.roughness,
        m.ao,
        m.emissive,
      );
      const alpha = select(
        isUnlit(m.flags),
        directAlpha,
        select(isPhysicalTransmission, physicalAlpha, directAlpha),
      );
      const outputColor = select(
        isUnlit(m.flags),
        m.albedo.rgb,
        select(isPhysicalTransmission, glassColor, standardColor),
      );
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: [{ name: 'color', type: 'vec4', semantic: 'SV_Target' }],
        statements: [
          local('ray', 'vec4', reflection),
          local('glassColor', 'vec3', glassColor),
          local('standardColor', 'vec3', standardColor),
          local('alpha', 'float', alpha),
          discardIf(clippingDiscard(
            m.worldPosition,
            m.clipProfileIndex,
            false,
          )),
          discardIf(alphaDiscard(m.maskAlpha, m.group2.z, m.flags)),
          output('output.color', vec4(outputColor.x, outputColor.y, outputColor.z, alpha)),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const view = normalize(vec3(0, 0, 6).sub(m.worldPosition));
      const facing = saturate(dot(view, normalize(m.worldNormal)));
      const fresnel = float(1).sub(facing).pow(5).saturate();
      const roughHighlight = m.roughness.mul(0.15);
      const baseGlassColor = mix(
        m.albedo.rgb,
        m.albedo.rgb.add(float(1).sub(m.albedo.rgb).mul(fresnel)),
        float(0.55).add(roughHighlight),
      );
      const transmission = m.ext2.z.saturate();
      const isPhysicalTransmission = hlslFn(
        `bool CasimirIsPhysicalTransmission(float value) {
  return value > 0.01;
}`,
        [transmission],
        'bool',
        { name: 'CasimirIsPhysicalTransmission', wgslFallback: false },
      );
      const ior = m.ext2.w.max(1);
      const iorF0 = ior.sub(1).div(ior.add(1)).pow(2);
      const physicalFresnel = iorF0.add(
        float(1).sub(iorF0).mul(float(1).sub(facing).pow(5)),
      );
      const glassColor = mix(
        baseGlassColor,
        baseGlassColor.mul(float(1).sub(transmission.mul(0.55))),
        transmission,
      );
      const physicalAlpha = saturate(
        m.group0.a.mul(
          float(1).sub(transmission).add(
            physicalFresnel.mul(transmission),
          ),
        ),
      );
      const directAlpha = saturate(
        m.maskAlpha.mul(m.group0.a),
      );
      const legacyAlpha = saturate(
        m.maskAlpha.mul(m.group0.a).mul(
          float(0.32).add(fresnel.mul(0.55)),
        ),
      );
      const alpha = select(
        isUnlit(m.flags),
        directAlpha,
        select(isPhysicalTransmission, physicalAlpha, legacyAlpha),
      );
      const outputColor = select(
        isUnlit(m.flags),
        m.albedo.rgb,
        glassColor,
      );
      return builder._buildStage({
        entryPoint: 'main',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: [{ name: 'color', type: 'vec4', semantic: 'SV_Target' }],
        statements: [
          local('glassColor', 'vec3', glassColor),
          output('output.color', vec4(outputColor.x, outputColor.y, outputColor.z, alpha)),
        ],
      }, 'wgsl');
    },
  };
}

export function buildDecalForwardShader() {
  return {
    name: 'casimir-decal-forward',
    buildHLSL(builder) {
      const m = materialCommon();
      const alpha = saturate(m.maskAlpha.mul(m.group0.a));
      const litColor = standardForwardLighting(
        m.worldPosition,
        m.worldNormalDecoded,
        m.albedo.rgb,
        m.metallic,
        m.roughness,
        m.ao,
        m.emissive,
      );
      const color = select(isUnlit(m.flags), m.albedo.rgb, litColor);
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: [{ name: 'color', type: 'vec4', semantic: 'SV_Target' }],
        statements: [
          discardIf(clippingDiscard(
            m.worldPosition,
            m.clipProfileIndex,
            false,
          )),
          discardIf(alphaDiscard(m.maskAlpha, m.group2.z, m.flags)),
          output('output.color', vec4(color.x, color.y, color.z, alpha)),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const alpha = saturate(m.maskAlpha.mul(m.group0.a));
      return builder._buildStage({
        entryPoint: 'main',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: [{ name: 'color', type: 'vec4', semantic: 'SV_Target' }],
        statements: [
          discardIf(clippingDiscard(
            m.worldPosition,
            m.clipProfileIndex,
            false,
          )),
          output('output.color', vec4(
            m.albedo.x,
            m.albedo.y,
            m.albedo.z,
            alpha,
          )),
        ],
      }, 'wgsl');
    },
  };
}

export function buildWireframeForwardShader() {
  return {
    name: 'casimir-wireframe-forward',
    buildHLSL(builder) {
      const m = materialCommon();
      const alpha = saturate(m.group0.a);
      const litColor = standardForwardLighting(
        m.worldPosition,
        m.worldNormalDecoded,
        m.albedo.rgb,
        m.metallic,
        m.roughness,
        m.ao,
        m.emissive,
      );
      const color = select(isUnlit(m.flags), m.albedo.rgb, litColor);
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: [{ name: 'color', type: 'vec4', semantic: 'SV_Target' }],
        statements: [
          discardIf(clippingDiscard(
            m.worldPosition,
            m.clipProfileIndex,
            false,
          )),
          discardIf(alphaDiscard(m.maskAlpha, m.group2.z, m.flags)),
          output('output.color', vec4(color.x, color.y, color.z, alpha)),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const alpha = saturate(m.group0.a);
      return builder._buildStage({
        entryPoint: 'main',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: [{ name: 'color', type: 'vec4', semantic: 'SV_Target' }],
        statements: [
          discardIf(clippingDiscard(
            m.worldPosition,
            m.clipProfileIndex,
            false,
          )),
          output('output.color', vec4(
            m.albedo.x,
            m.albedo.y,
            m.albedo.z,
            alpha,
          )),
        ],
      }, 'wgsl');
    },
  };
}

export function buildSurfaceDecalShader() {
  return {
    name: 'casimir-surface-decal',
    buildHLSL(builder) {
      const m = materialCommon();
      const opacity = saturate(m.albedo.a.mul(m.group0.a));
      const featureValue = gbufferFeatureValue(
        m.instanceFlags,
        m.diffuseWrap,
        m.subsurfaceTint,
        m.unlit,
        m.ext2.x,
        m.ext2.y,
        m.hasClearcoat,
        m.toon,
      );
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          local('opacity', 'float', opacity),
          discardIf(clippingDiscard(
            m.worldPosition,
            m.clipProfileIndex,
            false,
          )),
          discardIf(alphaDiscard(m.albedo.a, m.group2.z, m.flags)),
          output('output.rt0', vec4(
            m.albedo.x,
            m.albedo.y,
            m.albedo.z,
            opacity,
          )),
          output('output.rt1', vec4(
            encodeOctahedral(m.worldNormalDecoded).x,
            encodeOctahedral(m.worldNormalDecoded).y,
            m.roughness,
            featureValue,
          )),
          output('output.rt2', vec4(
            m.emissive.x,
            m.emissive.y,
            m.emissive.z,
            opacity,
          )),
          output('output.rt3', vec4(m.motion.x, m.motion.y, 0, opacity)),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const opacity = saturate(m.albedo.a.mul(m.group0.a));
      const featureValue = gbufferFeatureValue(
        m.instanceFlags,
        m.diffuseWrap,
        m.subsurfaceTint,
        m.unlit,
        m.ext2.x,
        m.ext2.y,
        m.hasClearcoat,
        m.toon,
      );
      return builder._buildStage({
        entryPoint: 'main',
        inputs: CASIMIR_GBUFFER_INPUTS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          discardIf(clippingDiscard(
            m.worldPosition,
            m.clipProfileIndex,
            false,
          )),
          discardIf(alphaDiscard(m.albedo.a, m.group2.z, m.flags)),
          output('output.rt0', vec4(
            m.albedo.x,
            m.albedo.y,
            m.albedo.z,
            opacity,
          )),
          output('output.rt1', vec4(
            encodeOctahedral(m.worldNormalDecoded).x,
            encodeOctahedral(m.worldNormalDecoded).y,
            m.roughness,
            featureValue,
          )),
          output('output.rt2', vec4(
            m.emissive.x,
            m.emissive.y,
            m.emissive.z,
            opacity,
          )),
          output('output.rt3', vec4(m.motion.x, m.motion.y, 0, opacity)),
        ],
      }, 'wgsl');
    },
  };
}
