export const DIRECT_STATS_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

static const uint kHistogramBins = 1024u;

groupshared uint groupCount[64];
groupshared uint groupNearBlack[64];
groupshared uint groupMin[64];
groupshared uint groupMax[64];
groupshared uint groupRaySamples[64];
groupshared uint groupMerged01Hits[64];
groupshared uint groupMergedFFHits[64];
groupshared uint groupStatic01Hits[64];
groupshared uint groupStaticFFHits[64];
groupshared uint groupInwardSamples[64];
groupshared uint groupInwardMerged01Hits[64];
groupshared uint groupInwardMergedFFHits[64];
groupshared uint groupInwardStatic01Hits[64];
groupshared uint groupInwardStaticFFHits[64];

float4x4 LoadMatrix(ByteAddressBuffer data, uint offset) {
  return float4x4(
      asfloat(data.Load4(offset + 0u)),
      asfloat(data.Load4(offset + 16u)),
      asfloat(data.Load4(offset + 32u)),
      asfloat(data.Load4(offset + 48u)));
}

float3 DecodeOctahedral(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 n = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(
      f.x >= 0.0 ? 1.0 : -1.0,
      f.y >= 0.0 ? 1.0 : -1.0);
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * signs;
  return normalize(n);
}

bool TraceAny(
    uint tlasSrv,
    float3 origin,
    float3 direction,
    float distance,
    uint rayMask) {
  if (tlasSrv == 0u) return false;
  RaytracingAccelerationStructure accel =
      ResourceDescriptorHeap[NonUniformResourceIndex(tlasSrv)];
  RayDesc ray = {
    origin,
    0.008,
    direction,
    max(distance - 0.015, 0.01),
  };
  RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH |
           RAY_FLAG_FORCE_OPAQUE |
           RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> query;
  query.TraceRayInline(accel, RAY_FLAG_NONE, rayMask, ray);
  while (query.Proceed()) {}
  return query.CommittedStatus() == COMMITTED_TRIANGLE_HIT;
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID,
            uint3 groupThread : SV_GroupThreadID) {
  uint frameSrv = gParams[0].x;
  uint colorSrv = gParams[0].y;
  uint statsSrv = gParams[0].z;
  uint lightingSrv = gParams[0].w;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint mergedTlasSrv = frame.Load(272u);
  uint staticTlasSrv = frame.Load(976u);
  uint2 screenSize = asuint(frame.Load2(224u));
  uint2 pixel = threadId.xy;
  bool validPixel =
      pixel.x < screenSize.x && pixel.y < screenSize.y;

  uint localCount = 0u;
  uint localNearBlack = 0u;
  uint localMin = 0xffffffffu;
  uint localMax = 0u;
  uint localRaySamples = 0u;
  uint localMerged01Hits = 0u;
  uint localMergedFFHits = 0u;
  uint localStatic01Hits = 0u;
  uint localStaticFFHits = 0u;
  uint localInwardSamples = 0u;
  uint localInwardMerged01Hits = 0u;
  uint localInwardMergedFFHits = 0u;
  uint localInwardStatic01Hits = 0u;
  uint localInwardStaticFFHits = 0u;
  if (validPixel) {
    Texture2D<float4> normalRough = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(312u))];
    Texture2D<float4> directColor = ResourceDescriptorHeap[
        NonUniformResourceIndex(colorSrv)];
    Texture2D<float4> lightingColor = ResourceDescriptorHeap[
        NonUniformResourceIndex(lightingSrv)];
    Texture2D<float> depthTexture = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(324u))];
    ByteAddressBuffer lights =
        ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(304u))];
    float4 normalSample = normalRough.Load(int3(pixel, 0));
    if (normalSample.w > 0.5) {
      float depth = depthTexture.Load(int3(pixel, 0));
      float2 uv = (float2(pixel) + 0.5) /
          max(float2(screenSize), 1.0);
      float2 ndc = uv * 2.0 - 1.0;
      ndc.y = -ndc.y;
      float4 worldValue =
          mul(float4(ndc, depth, 1.0), LoadMatrix(frame, 64u));
      float3 worldPosition =
          worldValue.xyz / max(abs(worldValue.w), 1.0e-6);
      float3 normal = DecodeOctahedral(normalSample.xy);
      float3 color = max(directColor.Load(int3(pixel, 0)).rgb, 0.0);
      float3 lighting = max(lightingColor.Load(int3(pixel, 0)).rgb, 0.0);
      float luminance = clamp(dot(color, float3(0.2126, 0.7152, 0.0722)),
                              0.0, 8.0);
      float lightingLuminance = clamp(
          dot(lighting, float3(0.2126, 0.7152, 0.0722)), 0.0, 8.0);
      uint fixedLuminance = (uint)round(luminance * 1000000.0);
      uint count = 1u;
      uint nearBlack = luminance < 0.002 ? 1u : 0u;
      uint bin = min(kHistogramBins - 1u, (uint)(luminance * 128.0));
      uint ignored;
      RWByteAddressBuffer stats = ResourceDescriptorHeap[
          NonUniformResourceIndex(statsSrv)];
      uint quantizedX = (uint)clamp(
          (int)round((worldPosition.x + 64.0) * 4096.0),
          0, 524287);
      uint quantizedY = (uint)clamp(
          (int)round((worldPosition.y + 64.0) * 4096.0),
          0, 524287);
      uint quantizedZ = (uint)clamp(
          (int)round((worldPosition.z + 64.0) * 4096.0),
          0, 524287);
      stats.InterlockedMin(60u, quantizedX, ignored);
      stats.InterlockedMax(64u, quantizedX, ignored);
      stats.InterlockedMin(68u, quantizedY, ignored);
      stats.InterlockedMax(72u, quantizedY, ignored);
      stats.InterlockedMin(76u, quantizedZ, ignored);
      stats.InterlockedMax(80u, quantizedZ, ignored);
      if (lightingLuminance < 0.002) {
        stats.InterlockedAdd(96u, 1u, ignored);
      }
      if (luminance < 0.002 && lightingLuminance >= 0.002) {
        stats.InterlockedAdd(100u, 1u, ignored);
      }
      stats.InterlockedAdd(196u + bin * 4u, 1u, ignored);
      if (depth > 0.0 && frame.Load(240u) > 18u) {
        uint lightIndices[2] = {1u, 18u};
        for (uint lightSlot = 0u; lightSlot < 2u; ++lightSlot) {
          uint lightIndex = lightIndices[lightSlot];
          uint lightOffset = lightIndex * 64u;
          float4 lightPositionType =
              asfloat(lights.Load4(lightOffset));
          float4 lightColorIntensity =
              asfloat(lights.Load4(lightOffset + 32u));
          float3 delta = lightPositionType.xyz - worldPosition;
          float distance = length(delta);
          if (lightColorIntensity.w > 0.0) {
            float3 toLight = delta / max(distance, 1.0e-5);
            float3 origin =
                worldPosition + normal * 0.015 + toLight * 0.012;
            localRaySamples += 1u;
            localMerged01Hits += TraceAny(
                mergedTlasSrv, origin, toLight, distance, 0x01u) ? 1u : 0u;
            localMergedFFHits += TraceAny(
                mergedTlasSrv, origin, toLight, distance, 0xFFu) ? 1u : 0u;
            localStatic01Hits += TraceAny(
                staticTlasSrv, origin, toLight, distance, 0x01u) ? 1u : 0u;
            localStaticFFHits += TraceAny(
                staticTlasSrv, origin, toLight, distance, 0xFFu) ? 1u : 0u;
          }
        }
      }
      if (depth > 0.0) {
        float3 inward = -normal;
        float3 inwardOrigin = worldPosition + normal * 0.015;
        localInwardSamples = 1u;
        localInwardMerged01Hits =
            TraceAny(mergedTlasSrv, inwardOrigin, inward, 3.0, 0x01u)
                ? 1u : 0u;
        localInwardMergedFFHits =
            TraceAny(mergedTlasSrv, inwardOrigin, inward, 3.0, 0xFFu)
                ? 1u : 0u;
        localInwardStatic01Hits =
            TraceAny(staticTlasSrv, inwardOrigin, inward, 3.0, 0x01u)
                ? 1u : 0u;
        localInwardStaticFFHits =
            TraceAny(staticTlasSrv, inwardOrigin, inward, 3.0, 0xFFu)
                ? 1u : 0u;
      }
      localCount = count;
      localNearBlack = nearBlack;
      localMin = fixedLuminance;
      localMax = fixedLuminance;
    }
  }

  uint threadIndex = groupThread.y * 8u + groupThread.x;
  groupCount[threadIndex] = localCount;
  groupNearBlack[threadIndex] = localNearBlack;
  groupMin[threadIndex] = localMin;
  groupMax[threadIndex] = localMax;
  groupRaySamples[threadIndex] = localRaySamples;
  groupMerged01Hits[threadIndex] = localMerged01Hits;
  groupMergedFFHits[threadIndex] = localMergedFFHits;
  groupStatic01Hits[threadIndex] = localStatic01Hits;
  groupStaticFFHits[threadIndex] = localStaticFFHits;
  groupInwardSamples[threadIndex] = localInwardSamples;
  groupInwardMerged01Hits[threadIndex] = localInwardMerged01Hits;
  groupInwardMergedFFHits[threadIndex] = localInwardMergedFFHits;
  groupInwardStatic01Hits[threadIndex] = localInwardStatic01Hits;
  groupInwardStaticFFHits[threadIndex] = localInwardStaticFFHits;
  GroupMemoryBarrierWithGroupSync();
  for (uint stride = 32u; stride > 0u; stride >>= 1u) {
    if (threadIndex < stride) {
      const uint source = threadIndex + stride;
      groupCount[threadIndex] += groupCount[source];
      groupNearBlack[threadIndex] += groupNearBlack[source];
      groupMin[threadIndex] =
          min(groupMin[threadIndex], groupMin[source]);
      groupMax[threadIndex] =
          max(groupMax[threadIndex], groupMax[source]);
      groupRaySamples[threadIndex] += groupRaySamples[source];
      groupMerged01Hits[threadIndex] += groupMerged01Hits[source];
      groupMergedFFHits[threadIndex] += groupMergedFFHits[source];
      groupStatic01Hits[threadIndex] += groupStatic01Hits[source];
      groupStaticFFHits[threadIndex] += groupStaticFFHits[source];
      groupInwardSamples[threadIndex] += groupInwardSamples[source];
      groupInwardMerged01Hits[threadIndex] +=
          groupInwardMerged01Hits[source];
      groupInwardMergedFFHits[threadIndex] +=
          groupInwardMergedFFHits[source];
      groupInwardStatic01Hits[threadIndex] +=
          groupInwardStatic01Hits[source];
      groupInwardStaticFFHits[threadIndex] +=
          groupInwardStaticFFHits[source];
    }
    GroupMemoryBarrierWithGroupSync();
  }
  if (threadIndex == 0u && groupCount[0] > 0u) {
    RWByteAddressBuffer stats = ResourceDescriptorHeap[
        NonUniformResourceIndex(statsSrv)];
    uint ignored;
    stats.InterlockedAdd(4u, groupCount[0], ignored);
    stats.InterlockedAdd(8u, groupNearBlack[0], ignored);
    stats.InterlockedMin(12u, groupMin[0], ignored);
    stats.InterlockedMax(16u, groupMax[0], ignored);
    stats.InterlockedAdd(20u, groupRaySamples[0], ignored);
    stats.InterlockedAdd(24u, groupMerged01Hits[0], ignored);
    stats.InterlockedAdd(28u, groupMergedFFHits[0], ignored);
    stats.InterlockedAdd(32u, groupStatic01Hits[0], ignored);
    stats.InterlockedAdd(36u, groupStaticFFHits[0], ignored);
    stats.InterlockedAdd(40u, groupInwardSamples[0], ignored);
    stats.InterlockedAdd(44u, groupInwardMerged01Hits[0], ignored);
    stats.InterlockedAdd(48u, groupInwardMergedFFHits[0], ignored);
    stats.InterlockedAdd(52u, groupInwardStatic01Hits[0], ignored);
    stats.InterlockedAdd(56u, groupInwardStaticFFHits[0], ignored);
  }
}
`;
