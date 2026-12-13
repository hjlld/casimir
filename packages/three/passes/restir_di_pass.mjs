export const RESTIR_DI_STRIDE = 32;

export const RESTIR_DI_HLSL = String.raw`
float CasimirLuminance(float3 value) {
  return dot(max(value, 0.0), float3(0.2126, 0.7152, 0.0722));
}

float3 CasimirDiDecodeNormal(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 normal = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (normal.z < 0.0) normal.xy = (1.0 - abs(normal.yx)) * signs;
  return normalize(normal);
}

float CasimirRayVisibility(
    uint tlasSrv,
    float3 origin,
    float3 direction,
    float distance,
    uint rayMask) {
  if (tlasSrv == 0u) return 1.0;
  RaytracingAccelerationStructure accel =
      ResourceDescriptorHeap[NonUniformResourceIndex(tlasSrv)];
  RayDesc ray = { origin, 0.008, direction, max(distance - 0.015, 0.01) };
  RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH |
           RAY_FLAG_FORCE_OPAQUE |
           RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> query;
  query.TraceRayInline(accel, RAY_FLAG_NONE, rayMask, ray);
  while (query.Proceed()) {}
  return query.CommittedStatus() == COMMITTED_TRIANGLE_HIT ? 0.0 : 1.0;
}

uint CasimirReSTIRSampleLight(
    ByteAddressBuffer frame,
    uint2 pixel,
    float3 worldPosition,
    float3 normal,
    float3 viewDirection,
    float3 albedo,
    float metallic,
    float roughness,
    float3 f0,
    uint lightCount,
    float intensityScale,
    out float reservoirWeight,
    uint rayMask) {
  reservoirWeight = 0.0;
  if (lightCount == 0u) return 0xffffffffu;
  uint clusterLightCount =
      min(CasimirClusterLightCount(frame, worldPosition), 80u);
  if (clusterLightCount == 0u) return 0u;
  ByteAddressBuffer lights =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(304u))];
  ByteAddressBuffer previous =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(344u))];
  RWByteAddressBuffer current =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(348u))];
  uint2 screenSize = asuint(frame.Load2(224u));
  uint pixelIndex = pixel.y * screenSize.x + pixel.x;
  uint random = CasimirPcgHash(
      pixelIndex ^ CasimirPcgHash(frame.Load(488u) ^ 0x51ED270Bu));
  uint selected = 0u;
  float selectedWeight = 0.0;
  float totalWeight = 0.0;
  const uint candidateSamples = 8u;
  for (uint sampleIndex = 0u;
       sampleIndex < candidateSamples;
       ++sampleIndex) {
    uint clusterSlot = CasimirPcgHash(random + sampleIndex * 0x9E3779B9u) %
        clusterLightCount;
    uint candidate =
        CasimirClusterLightIndex(frame, worldPosition, clusterSlot);
    if (candidate >= lightCount || candidate == 0u) continue;
    CasimirLight candidateLight = CasimirLoadLight(lights, candidate);
    float3 candidateLightDirection;
    float candidateDistance;
    float candidateWeight = CasimirLightAttenuation(
        candidateLight, worldPosition, candidateLightDirection,
        candidateDistance);
    candidateWeight *= CasimirLuminance(CasimirEvaluateDirectLight(
        frame, candidateLight, worldPosition, normal, viewDirection, albedo,
        metallic, roughness, f0, intensityScale));
    candidateWeight = min(candidateWeight, 1.0e6);
    totalWeight += candidateWeight;
    float choose = frac(CasimirPcgHash(random ^ (sampleIndex * 0x85EBCA6Bu)) *
        2.3283064365386963e-10);
    if (choose * max(totalWeight, 1.0e-8) <= candidateWeight) {
      selected = candidate;
      selectedWeight = candidateWeight;
    }
  }
  if (totalWeight <= 0.0 || selectedWeight <= 1.0e-5) return 0xffffffffu;
  float unbiasedWeight = min(
      (totalWeight / (float)candidateSamples) * (float)clusterLightCount /
          max(selectedWeight, 1.0e-5),
      8.0);

  uint histOffset = pixelIndex * 32u;
  Texture2D<float4> motionVectors = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(320u))];
  Texture2D<float> depthTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  Texture2D<float4> normalRoughness = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];
  float2 motion = motionVectors.Load(int3(pixel, 0)).rg;
  float2 currentUv = (float2(pixel) + 0.5) / max(float2(screenSize), 1.0);
  float2 previousUv = currentUv + motion;
  bool reprojectionValid =
      !any(previousUv < 0.0) && !any(previousUv > 1.0);
  int2 reprojected = clamp(
      (int2)(previousUv * float2(screenSize)),
      int2(0, 0), int2(screenSize) - 1);
  uint neighborChoice = CasimirPcgHash(random + 0x27D4EB2Fu) & 3u;
  int2 neighborOffset = neighborChoice == 0u ? int2(0, 0) :
      neighborChoice == 1u ? int2(-1, 0) :
      neighborChoice == 2u ? int2(1, 0) : int2(0, -1);
  int2 previousPixel = clamp(
      reprojected + neighborOffset, int2(0, 0), int2(screenSize) - 1);
  uint previousHistoryOffset =
      ((uint)previousPixel.y * screenSize.x + (uint)previousPixel.x) * 32u;
  float centerDepth = depthTexture.Load(int3(pixel, 0));
  float previousDepth = depthTexture.Load(int3(previousPixel, 0));
  float relativeDepth = abs(previousDepth - centerDepth) /
      max(abs(centerDepth), 1.0e-5);
  float3 centerNormal =
      CasimirDiDecodeNormal(normalRoughness.Load(int3(pixel, 0)).xy);
  float3 historyNormal =
      CasimirDiDecodeNormal(normalRoughness.Load(int3(previousPixel, 0)).xy);
  bool historyValid = reprojectionValid &&
      previousDepth > 0.0 && relativeDepth < 0.08 &&
      dot(centerNormal, historyNormal) > 0.88;
  uint previousCount = min(previous.Load(previousHistoryOffset), 20u);
  if (asfloat(frame.Load(484u)) < 0.05) previousCount = 0u;
  if (!historyValid) previousCount = 0u;
  uint previousLight = previous.Load(previousHistoryOffset + 4u);
  float previousWeight = min(
      asfloat(previous.Load(previousHistoryOffset + 8u)), 64.0);
  float randomMerge = frac(random * 0.61803398875 + 0.173);
  uint selectedCount = 1u;
  if (previousCount > 0u && previousLight < lightCount) {
    float mergedPrevious = previousWeight * (float)previousCount;
    float total = unbiasedWeight + mergedPrevious;
    if (randomMerge * max(total, 1.0e-8) < mergedPrevious) {
      selected = previousLight;
      selectedCount = previousCount + 1u;
      unbiasedWeight = total;
    } else {
      selectedCount = min(previousCount + 1u, 20u);
      unbiasedWeight = total;
    }
  }
  current.Store(histOffset, selectedCount);
  current.Store(histOffset + 4u, selected);
  current.Store(histOffset + 8u, asuint(unbiasedWeight /
      max((float)selectedCount, 1.0)));
  current.Store(histOffset + 12u, asuint((float)selectedCount));
  current.Store4(histOffset + 16u, uint4(0u, 0u, 0u, 0u));
  reservoirWeight = min(
      unbiasedWeight / max((float)selectedCount, 1.0),
      8.0);
  return selected;
}

float CasimirSoftShadowVisibility(
    uint tlasSrv,
    CasimirLight light,
    float3 worldPosition,
    float3 normal,
    float random,
    uint rayMask) {
  float3 toLight;
  float distance;
  float attenuation = CasimirLightAttenuation(
      light, worldPosition, toLight, distance);
  if (attenuation <= 0.0) return 0.0;
  float3 jittered = CasimirSampleCone(
      toLight,
      saturate(light.sourceRadius / max(distance, light.sourceRadius + 0.2)),
      random,
      frac(random * 13.37));
  float3 origin = worldPosition + normal * 0.015 + toLight * 0.012;
  return CasimirRayVisibility(tlasSrv, origin, jittered, distance, rayMask);
}
`;
