export const PBR_COMMON_HLSL = String.raw`
static const float CasimirPi = 3.14159265359;
SamplerState CasimirLinearClamp : register(s0);

struct CasimirLight {
  float3 position;
  uint type;
  float3 direction;
  float range;
  float3 color;
  float intensity;
  float innerCos;
  float outerCos;
  float sourceRadius;
  uint iesLobe;
  float volumetricScatter;
  float decay;
};

uint CasimirPcgHash(uint value) {
  uint state = value * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float3 CasimirRandom3d(uint2 pixel, uint frameIndex, uint salt) {
  uint seed = CasimirPcgHash(
      pixel.x ^ CasimirPcgHash(pixel.y ^ CasimirPcgHash(frameIndex ^ salt)));
  uint3 randomBits = uint3(
      CasimirPcgHash(seed ^ 0x9E3779B9u),
      CasimirPcgHash(seed ^ 0x85EBCA6Bu),
      CasimirPcgHash(seed ^ 0xC2B2AE35u));
  return float3(randomBits & 0x00FFFFFFu) * (1.0 / 16777216.0);
}

uint CasimirClusterIndexFromWorld(
    ByteAddressBuffer frame,
    float3 worldPosition) {
  float4 clip = mul(float4(worldPosition, 1.0), LoadMatrix(frame, 512u));
  float w = max(abs(clip.w), 1.0e-5);
  float2 ndc = clamp(clip.xy / w, -1.0, 1.0);
  float depth = saturate(clip.z / w);
  float nearZ = max(asfloat(frame.Load(476u)), 1.0e-5);
  float farZ = max(asfloat(frame.Load(480u)), nearZ + 1.0e-3);
  float linearD = clamp(
      (nearZ * farZ) /
          max(nearZ + depth * (farZ - nearZ), 1.0e-5),
      nearZ,
      farZ);
  uint clusterX = min(15u, (uint)((ndc.x * 0.5 + 0.5) * 16.0));
  uint clusterY = min(8u, (uint)((0.5 - ndc.y * 0.5) * 9.0));
  uint clusterZ = min(
      23u,
      (uint)(log(linearD / nearZ) / log(farZ / nearZ) * 24.0));
  return (clusterZ * 9u + clusterY) * 16u + clusterX;
}

uint CasimirClusterLightCount(
    ByteAddressBuffer frame,
    float3 worldPosition) {
  uint clusterSrv = frame.Load(504u);
  if (clusterSrv == 0u) return 0u;
  ByteAddressBuffer clusters =
      ResourceDescriptorHeap[NonUniformResourceIndex(clusterSrv)];
  uint clusterIndex = CasimirClusterIndexFromWorld(frame, worldPosition);
  return min(clusters.Load(clusterIndex * 81u * 4u), 80u);
}

uint CasimirClusterLightIndex(
    ByteAddressBuffer frame,
    float3 worldPosition,
    uint slot) {
  uint clusterSrv = frame.Load(504u);
  if (clusterSrv == 0u) return 0xffffffffu;
  ByteAddressBuffer clusters =
      ResourceDescriptorHeap[NonUniformResourceIndex(clusterSrv)];
  uint clusterIndex = CasimirClusterIndexFromWorld(frame, worldPosition);
  uint clusterOffset = clusterIndex * 81u * 4u;
  if (slot >= min(clusters.Load(clusterOffset), 80u)) {
    return 0xffffffffu;
  }
  return clusters.Load(clusterOffset + 4u + slot * 4u);
}

CasimirLight CasimirLoadLight(ByteAddressBuffer lights, uint index) {
  const uint offset = index * 64u;
  const float4 posAndType = asfloat(lights.Load4(offset));
  const float4 dirAndRange = asfloat(lights.Load4(offset + 16u));
  const float4 colorAndIntensity = asfloat(lights.Load4(offset + 32u));
  const uint4 coneAndPackedRaw = lights.Load4(offset + 48u);
  const float4 coneAndPacked = asfloat(coneAndPackedRaw);
  const uint packed = coneAndPackedRaw.w;
  CasimirLight light;
  light.position = posAndType.xyz;
  light.type = (uint)round(posAndType.w);
  light.direction = normalize(dirAndRange.xyz);
  light.range = dirAndRange.w;
  light.color = max(colorAndIntensity.rgb, 0.0);
  light.intensity = max(colorAndIntensity.w, 0.0);
  light.innerCos = coneAndPacked.x;
  light.outerCos = coneAndPacked.y;
  light.sourceRadius = max(coneAndPacked.z, 0.0);
  light.iesLobe = packed & 3u;
  light.volumetricScatter = saturate((float)((packed >> 4u) & 0xfu) / 15.0);
  light.decay = (packed & 0x10000u) != 0u
      ? (float)((packed >> 8u) & 0xffu) / 31.0
      : 2.0;
  return light;
}

float3 CasimirOrthogonal(float3 axis) {
  float3 candidate = abs(axis.y) < 0.9 ? float3(0.0, 1.0, 0.0) : float3(1.0, 0.0, 0.0);
  return normalize(cross(axis, candidate));
}

float3 CasimirSampleCone(float3 axis, float radius, float u1, float u2) {
  float3 tangent = CasimirOrthogonal(axis);
  float3 bitangent = normalize(cross(axis, tangent));
  float angle = u1 * 6.28318530718;
  float radial = sqrt(u2) * saturate(radius);
  return normalize(axis + tangent * (cos(angle) * radial) +
                   bitangent * (sin(angle) * radial));
}

float CasimirIesLobe(CasimirLight light, float3 directionFromLight) {
  if (light.iesLobe == 1u) {
    float vertical = saturate(abs(dot(directionFromLight, float3(0.0, 1.0, 0.0))));
    return 0.18 + 1.65 * pow(vertical, 1.6);
  }
  if (light.iesLobe == 2u) {
    float downward = saturate(-dot(directionFromLight, float3(0.0, 1.0, 0.0)));
    return 0.08 + 1.9 * pow(downward, 2.2);
  }
  if (light.iesLobe == 3u) {
    return 0.85 + 0.35 * saturate(directionFromLight.y);
  }
  return 1.0;
}

float CasimirLightAttenuation(
    CasimirLight light,
    float3 worldPosition,
    out float3 toLight,
    out float distanceToLight) {
  if (light.type == 2u) {
    toLight = -light.direction;
    distanceToLight = 1.0e4;
    return 1.0;
  }
  float3 delta = light.position - worldPosition;
  distanceToLight = length(delta);
  toLight = delta / max(distanceToLight, 1.0e-5);
  if (distanceToLight >= light.range) return 0.0;
  float distanceSquared = max(dot(delta, delta), 1.0e-5);
  float rangeWindow = saturate(1.0 - pow(distanceSquared /
      max(light.range * light.range, 1.0e-6), 2.0));
  float sourceDistance = max(
      distanceToLight, max(light.sourceRadius, 0.01));
  float attenuation = rangeWindow * rangeWindow;
  if (light.decay > 0.001) {
    attenuation /= pow(sourceDistance, light.decay);
  }
  if (light.type == 1u || light.type == 3u || light.type == 4u) {
    float cone = saturate((dot(-toLight, light.direction) - light.outerCos) /
        max(light.innerCos - light.outerCos, 1.0e-4));
    attenuation *= cone * cone * (3.0 - 2.0 * cone);
  }
  attenuation *= CasimirIesLobe(light, -toLight);
  return attenuation;
}

float CasimirDistributionGGX(float nDotH, float roughness) {
  float a = max(roughness * roughness, 1.0e-4);
  float a2 = a * a;
  float d = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / max(CasimirPi * d * d, 1.0e-7);
}

float CasimirSmithGGX(float nDotV, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float root = sqrt(max(a2 + (1.0 - a2) * nDotV * nDotV, 0.0));
  return max(2.0 * nDotV / max(nDotV + root, 1.0e-5), 1.0e-5);
}

float CasimirHorizonSpecularOcclusion(
    float3 normal,
    float3 viewDirection,
    float roughness,
    float ao) {
  float horizon = saturate(dot(normal, viewDirection) + ao);
  float occlusion = pow(horizon, exp2(-16.0 * roughness - 1.0));
  return saturate((occlusion - 1.0) * rcp(max(1.0e-4, 1.0 - ao)) + 1.0);
}

float3 CasimirDirectMultiScattering(
    ByteAddressBuffer frame,
    float roughness,
    float nDotV,
    float3 f0) {
  uint dfgSrv = frame.Load(1252u);
  float2 dfg = 0.0;
  if (dfgSrv != 0u) {
    Texture2D<float4> dfgLut =
        ResourceDescriptorHeap[NonUniformResourceIndex(dfgSrv)];
    dfg = max(
        dfgLut.SampleLevel(
            CasimirLinearClamp,
            float2(saturate(roughness), saturate(nDotV)),
            0.0).rg,
        0.0);
  }
  float ess = max(dfg.x + dfg.y, 1.0e-4);
  return 1.0 + f0 * (rcp(ess) - 1.0);
}

float CasimirExplicitWrapNdl(const float nDotLRaw) {
  const float wrap = 0.35;
  return saturate((nDotLRaw + wrap) / (1.0 + wrap)) /
      (1.0 + 0.5 * wrap);
}

float3 CasimirEvaluateDirectLightEx(
    ByteAddressBuffer frame,
    CasimirLight light,
    float3 worldPosition,
    float3 normal,
    float3 viewDirection,
    float3 albedo,
    float metallic,
    float roughness,
    float3 f0,
    float intensityScale,
    uint featureFlags,
    float3 multiScatteringCompensation) {
  float3 toLight;
  float distanceToLight;
  float attenuation = CasimirLightAttenuation(
      light, worldPosition, toLight, distanceToLight);
  const float nDotLRaw = dot(normal, toLight);
  const float nDotL = saturate(nDotLRaw);
  const float diffuseWrap =
      (featureFlags & 2u) != 0u ? 1.0 : 0.0;
  const float subsurfaceTint =
      (featureFlags & 4u) != 0u ? 1.0 : 0.0;
  const float diffuseNdl =
      lerp(nDotL, CasimirExplicitWrapNdl(nDotLRaw), diffuseWrap);
  if (max(nDotL, diffuseNdl) <= 0.0 || attenuation <= 0.0) return 0.0;
  float3 h = normalize(viewDirection + toLight);
  float nDotV = max(dot(normal, viewDirection), 1.0e-4);
  float nDotH = saturate(dot(normal, h));
  float hDotV = saturate(dot(h, viewDirection));
  const float punctualRoughness = max(roughness, 0.045);
  const float alpha = punctualRoughness * punctualRoughness;
  const float alphaSquared = alpha * alpha;
  const float oneMinusAlphaSquared = 1.0 - alphaSquared;
  float d = CasimirDistributionGGX(nDotH, punctualRoughness);
  float gv = nDotL * sqrt(
      max(alphaSquared + oneMinusAlphaSquared * nDotV * nDotV, 0.0));
  float gl = nDotV * sqrt(
      max(alphaSquared + oneMinusAlphaSquared * nDotL * nDotL, 0.0));
  float vis = 0.5 / max(gv + gl, 1.0e-5);
  float3 f = f0 + (1.0 - f0) * pow(1.0 - hDotV, 5.0);
  float3 specular = d * vis * f * multiScatteringCompensation;
  specular = min(specular, 10.0.xxx);
  float3 kd = (1.0 - f) * (1.0 - metallic);
  float3 radiance = light.color * light.intensity * intensityScale;
  const float subsurfaceResponse =
      saturate((albedo.r - albedo.b) * 2.5) *
      saturate(albedo.r * 2.2);
  float sssBand = saturate(1.0 - abs(nDotLRaw - 0.05) / 0.55);
  sssBand *= sssBand;
  const float3 sssTint = float3(0.45, 0.14, 0.08);
  const float3 diffuse =
      kd * albedo / CasimirPi * diffuseNdl +
      kd * sssTint *
          (sssBand * subsurfaceResponse * 0.32 * subsurfaceTint);
  return min(
      (diffuse + specular * nDotL) * radiance * attenuation,
      24.0.xxx);
}

float3 CasimirEvaluateDirectLight(
    ByteAddressBuffer frame,
    CasimirLight light,
    float3 worldPosition,
    float3 normal,
    float3 viewDirection,
    float3 albedo,
    float metallic,
    float roughness,
    float3 f0,
    float intensityScale) {
  float3 compensation = CasimirDirectMultiScattering(
      frame,
      roughness,
      saturate(dot(normal, viewDirection)),
      f0);
  return CasimirEvaluateDirectLightEx(
      frame, light, worldPosition, normal, viewDirection, albedo, metallic,
      roughness, f0, intensityScale, 0u, compensation);
}
`;
