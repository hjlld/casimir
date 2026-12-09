import { PBR_COMMON_HLSL } from './pbr_common_hlsl.mjs';

export const VOLUMETRIC_FOG_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
float4x4 LoadMatrix(ByteAddressBuffer data, uint offset) {
  return float4x4(
    asfloat(data.Load4(offset + 0u)),
    asfloat(data.Load4(offset + 16u)),
    asfloat(data.Load4(offset + 32u)),
    asfloat(data.Load4(offset + 48u)));
}
${PBR_COMMON_HLSL}

float3 CasimirHash(float3 value) {
  float3 p = frac(value * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return frac((p.xxy + p.yzz) * p.zyx);
}

float CasimirPhase(float cosine, float anisotropy) {
  float g2 = anisotropy * anisotropy;
  return (1.0 - g2) /
      max(4.0 * 3.14159265 * pow(1.0 + g2 - 2.0 * anisotropy * cosine, 1.5),
          1.0e-4);
}

float CasimirVolShadow(
    uint tlasSrv,
    float3 origin,
    float3 direction,
    float distanceToLight) {
  if (tlasSrv == 0u) return 1.0;
  RaytracingAccelerationStructure accel =
      ResourceDescriptorHeap[NonUniformResourceIndex(tlasSrv)];
  RayDesc ray = {
      origin,
      0.02,
      direction,
      clamp(distanceToLight, 0.05, 64.0)
  };
  RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH |
           RAY_FLAG_FORCE_OPAQUE |
           RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> query;
  query.TraceRayInline(accel, RAY_FLAG_NONE, 0xffu, ray);
  while (query.Proceed()) {}
  return query.CommittedStatus() == COMMITTED_TRIANGLE_HIT ? 0.0 : 1.0;
}

float3 CasimirVolumetricLightContribution(
    ByteAddressBuffer lights,
    uint lightIndex,
    float3 samplePosition,
    float3 rayDirection,
    uint step,
    uint clusterSlot,
    uint tlasSrv,
    float godStrength) {
  CasimirLight light = CasimirLoadLight(lights, lightIndex);
  if (light.volumetricScatter <= 0.0) return 0.0;
  float3 toLight;
  float distanceToLight;
  float attenuation = CasimirLightAttenuation(
      light, samplePosition, toLight, distanceToLight);
  if (attenuation <= 0.0) return 0.0;
  if (lightIndex == 0u) {
    float beamCos = dot(-toLight, light.direction);
    float narrowBeam = smoothstep(cos(0.22), cos(0.08), beamCos);
    attenuation *= narrowBeam;
  }
  float visibility = 1.0;
  const bool heroShadowSample = lightIndex == 0u && (step & 1u) == 0u;
  const bool practicalShadowSample =
      lightIndex != 0u && clusterSlot < 2u &&
      light.volumetricScatter >= 0.2 &&
      (step & 7u) == 0u;
  if (heroShadowSample || practicalShadowSample) {
    visibility = CasimirVolShadow(
        tlasSrv, samplePosition, toLight, distanceToLight);
  }
  float phase = 1.0;
  if (lightIndex == 0u) {
    float isoPhase = 1.0 / (4.0 * 3.14159265);
    phase = lerp(
        isoPhase,
        CasimirPhase(dot(rayDirection, toLight), 0.52),
        0.55);
  } else {
    phase = CasimirPhase(dot(rayDirection, toLight), 0.42);
  }
  float heroWeight = lightIndex == 0u ? 3.8 * godStrength : 1.0;
  return min(
      light.color * light.intensity * attenuation * phase *
          light.volumetricScatter * visibility * heroWeight,
      16.0.xxx);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 screenSize = asuint(frame.Load2(224u));
  uint2 halfSize = max((screenSize + 1u) / 2u, 1u);
  if (threadId.x >= halfSize.x || threadId.y >= halfSize.y) return;
  Texture2D<float> depthTexture =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(324u))];
  ByteAddressBuffer lights =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(304u))];
  RWTexture2D<float4> output =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  uint2 pixel = min(threadId.xy * 2u, screenSize - 1u);
  float depth = depthTexture.Load(int3(pixel, 0));
  float2 uv = (float2(pixel) + 0.5) / max(float2(screenSize), 1.0);
  float2 ndc = uv * 2.0 - 1.0;
  ndc.y = -ndc.y;
  float4 worldClip = float4(ndc, depth > 0.0 ? depth : 1.0e-5, 1.0);
  float4 worldValue = mul(worldClip, LoadMatrix(frame, 64u));
  worldValue.xyz /= max(abs(worldValue.w), 1.0e-6);
  float3 cameraPosition = asfloat(frame.Load3(192u));
  float3 rayVector = worldValue.xyz - cameraPosition;
  float rayLength = depth > 0.0 ? length(rayVector) : 44.0;
  float3 rayDirection = normalize(rayVector);
  float maxDistance = min(rayLength, 44.0);
  static const float bayer4x4[16] = {
      0.0 / 16.0,  8.0 / 16.0,  2.0 / 16.0, 10.0 / 16.0,
     12.0 / 16.0,  4.0 / 16.0, 14.0 / 16.0,  6.0 / 16.0,
      3.0 / 16.0, 11.0 / 16.0,  1.0 / 16.0,  9.0 / 16.0,
     15.0 / 16.0,  7.0 / 16.0, 13.0 / 16.0,  5.0 / 16.0
  };
  uint bayerIndex = ((pixel.y & 3u) << 2u) | (pixel.x & 3u);
  float orderedJitter = bayer4x4[bayerIndex];
  uint stepCount = clamp((uint)asfloat(frame.Load(472u)), 16u, 24u);
  float stepSize = maxDistance / max((float)stepCount, 1.0);
  float hazeDensity = max(asfloat(frame.Load(460u)), 0.0);
  float heightFalloff = max(asfloat(frame.Load(464u)), 0.0);
  float distanceFalloff = max(asfloat(frame.Load(468u)), 0.0);
  float godStrength = max(asfloat(frame.Load(456u)), 0.0);
  uint lightCount = frame.Load(240u);
  uint tlasSrv = frame.Load(272u);
  float3 scattered = 0.0;
  float transmittance = 1.0;
  for (uint step = 0u; step < stepCount; ++step) {
    if (transmittance < 0.02) break;
    float distanceAlongRay = (step + orderedJitter) * stepSize;
    float3 samplePosition = cameraPosition + rayDirection * distanceAlongRay;
    float heightDensity = max(
        exp(-max(samplePosition.y, 0.0) * heightFalloff),
        0.42);
    float distanceDensity = exp(-distanceAlongRay * distanceFalloff * 0.035);
    float density = hazeDensity * heightDensity * distanceDensity * stepSize;
    if (density <= 1.0e-5) continue;
    float3 localScatter = 0.0;
    if (lightCount > 0u) {
      localScatter += CasimirVolumetricLightContribution(
          lights, 0u, samplePosition, rayDirection, step, 0u, tlasSrv,
          godStrength);
    }
    uint clusterLightCount = min(
        CasimirClusterLightCount(frame, samplePosition), 80u);
    for (uint slot = 0u; slot < clusterLightCount; ++slot) {
      uint lightIndex =
          CasimirClusterLightIndex(frame, samplePosition, slot);
      if (lightIndex >= lightCount || lightIndex == 0u) continue;
      localScatter += CasimirVolumetricLightContribution(
          lights, lightIndex, samplePosition, rayDirection, step, slot, tlasSrv,
          godStrength);
    }
    scattered += localScatter * density * transmittance;
    transmittance *= exp(-density * 0.75);
  }
  float3 atmosphere = float3(0.032, 0.048, 0.058) *
      (1.0 - transmittance) * godStrength * 0.30;
  output[threadId.xy] = float4(scattered + atmosphere, transmittance);
}
`;
