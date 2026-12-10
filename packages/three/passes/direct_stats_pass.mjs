export const DIRECT_STATS_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

static const uint kHistogramBins = 1024u;
static const uint kPairSideBytes = 336u;
static const uint kPairBytes = kPairSideBytes * 2u;
static const uint kMaterialCount = 6u;
static const uint kMaterialRoughnessBins = 256u;
static const uint kMaterialNdvBins = 256u;
static const uint kMaterialAlbedoBins = 64u;
static const uint kMaterialColorBins = 64u;
static const uint kMaterialStatsStride = 17u;
static const uint kMaterialStatsOffset = 7108u;
static const uint kMaterialRoughnessOffset = 7516u;
static const uint kMaterialNdvOffset = 13660u;
static const uint kMaterialAlbedoOffset = 19804u;
static const uint kMaterialColorOffset = 21340u;
static const uint kPairOffset = 22876u;
static const uint kPairNormalDotOffset = 36320u;
static const uint kEdgeStatsOffset = 36400u;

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

void StoreFloat(RWByteAddressBuffer destination, uint offset, float value) {
  destination.Store(offset, asuint(value));
}

float DiagnosticRatio(float value, float reference) {
  return max(value, 1.0e-7) / max(reference, 1.0e-7);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID,
            uint3 groupThread : SV_GroupThreadID) {
  uint frameSrv = gParams[0].x;
  uint colorSrv = gParams[0].y;
  uint statsSrv = gParams[0].z;
  uint lightingSrv = gParams[0].w;
  uint detailCoordsSrv = gParams[1].x;
  uint giSrv = gParams[1].y;
  uint directDenoisedSrv = gParams[1].z;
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
    Texture2D<float4> rt0 = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(308u))];
    Texture2D<float4> rt2 = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(316u))];
    Texture2D<float4> directColor = ResourceDescriptorHeap[
        NonUniformResourceIndex(colorSrv)];
    Texture2D<float4> lightingColor = ResourceDescriptorHeap[
        NonUniformResourceIndex(lightingSrv)];
    Texture2D<float4> giTexture = ResourceDescriptorHeap[
        NonUniformResourceIndex(giSrv)];
    Texture2D<float4> directDenoised = ResourceDescriptorHeap[
        NonUniformResourceIndex(directDenoisedSrv)];
    Texture2D<float> depthTexture = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(324u))];
    ByteAddressBuffer lights =
        ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(304u))];
    float4 normalSample = normalRough.Load(int3(pixel, 0));
    float depth = depthTexture.Load(int3(pixel, 0));
    bool staticDiagnosticScope = gParams[1].w != 0u;
    uint encodedChannel = (uint)round(normalSample.w);
    bool dynamicReceiver = (encodedChannel & 256u) != 0u;
    if (dynamicReceiver ||
        (staticDiagnosticScope && depth > 0.0)) {
      float2 uv = (float2(pixel) + 0.5) /
          max(float2(screenSize), 1.0);
      float2 ndc = uv * 2.0 - 1.0;
      ndc.y = -ndc.y;
      float4 worldValue =
          mul(float4(ndc, depth, 1.0), LoadMatrix(frame, 64u));
      float3 worldPosition =
          worldValue.xyz / max(abs(worldValue.w), 1.0e-6);
      float3 normal = DecodeOctahedral(normalSample.xy);
      float3 cameraPosition = asfloat(frame.Load4(192u)).xyz;
      float3 viewDirection =
          normalize(cameraPosition - worldPosition);
      float ndvRaw = dot(normal, viewDirection);
      float3 color = max(directColor.Load(int3(pixel, 0)).rgb, 0.0);
      float3 lighting = max(lightingColor.Load(int3(pixel, 0)).rgb, 0.0);
      float luminance = clamp(dot(color, float3(0.2126, 0.7152, 0.0722)),
                              0.0, 8.0);
      float lightingLuminance = clamp(
          dot(lighting, float3(0.2126, 0.7152, 0.0722)), 0.0, 8.0);
      float albedoLuminance = dot(
          max(rt0.Load(int3(pixel, 0)).rgb, 0.0),
          float3(0.2126, 0.7152, 0.0722));
      float giAlpha = saturate(
          giTexture.Load(int3(pixel, 0)).a);
      float directContact = lerp(
          0.42, 1.0, saturate(rt2.Load(int3(pixel, 0)).a * giAlpha));
      float restirDirectLuminance = dot(
          max(directDenoised.Load(int3(pixel, 0)).rgb *
              max(rt0.Load(int3(pixel, 0)).rgb, 0.0) / 3.14159265,
              0.0),
          float3(0.2126, 0.7152, 0.0722));
      RWByteAddressBuffer stats = ResourceDescriptorHeap[
          NonUniformResourceIndex(statsSrv)];
      uint ignored;
      float encodedMaterial = round(normalSample.w);
      bool hasMaterialCode = encodedMaterial > 0.5;
      bool frontFaceCode =
          hasMaterialCode &&
          ((uint)encodedMaterial & 128u) == 0u;
      uint materialClass = hasMaterialCode
          ? min(
                kMaterialCount - 1u,
                (((uint)encodedMaterial - 1u) / 16u) & 15u)
          : 0u;
      uint roughnessBin = min(
          kMaterialRoughnessBins - 1u,
          (uint)(saturate(normalSample.z) *
                 (float)(kMaterialRoughnessBins - 1u)));
      uint materialStatsBase =
          kMaterialStatsOffset +
          materialClass * kMaterialStatsStride * 4u;
      stats.InterlockedAdd(
          materialStatsBase + 0u, 1u, ignored);
      if (ndvRaw < 0.02) {
        stats.InterlockedAdd(materialStatsBase + 4u, 1u, ignored);
      }
      if (ndvRaw < 0.0) {
        stats.InterlockedAdd(materialStatsBase + 8u, 1u, ignored);
      }
      if (ndvRaw < -0.5) {
        stats.InterlockedAdd(materialStatsBase + 12u, 1u, ignored);
      }
      if (hasMaterialCode) {
        stats.InterlockedAdd(
            materialStatsBase + (frontFaceCode ? 16u : 20u),
            1u, ignored);
      }
      uint fixedNdv = (uint)clamp(
          (int)round((clamp(ndvRaw, -1.0, 1.0) + 1.0) * 1000000.0),
          0, 2000000);
      stats.InterlockedMin(materialStatsBase + 28u, fixedNdv, ignored);
      stats.InterlockedMax(materialStatsBase + 32u, fixedNdv, ignored);
      stats.InterlockedAdd(
          kMaterialRoughnessOffset +
              (materialClass * kMaterialRoughnessBins + roughnessBin) * 4u,
          1u, ignored);
      uint ndvBin = min(
          kMaterialNdvBins - 1u,
          (uint)((saturate(ndvRaw * 0.5 + 0.5)) *
                 (float)(kMaterialNdvBins - 1u)));
      stats.InterlockedAdd(
          kMaterialNdvOffset +
              (materialClass * kMaterialNdvBins + ndvBin) * 4u,
          1u, ignored);
      uint albedoBin = min(
          kMaterialAlbedoBins - 1u,
          (uint)(saturate(albedoLuminance) *
                 (float)(kMaterialAlbedoBins - 1u)));
      stats.InterlockedAdd(
          kMaterialAlbedoOffset +
              (materialClass * kMaterialAlbedoBins + albedoBin) * 4u,
          1u, ignored);
      uint colorBin = min(
          kMaterialColorBins - 1u,
          (uint)(saturate(luminance) *
                 (float)(kMaterialColorBins - 1u)));
      stats.InterlockedAdd(
          kMaterialColorOffset +
              (materialClass * kMaterialColorBins + colorBin) * 4u,
          1u, ignored);
      uint fixedLuminance = (uint)round(luminance * 1000000.0);
      static const int2 pairDirections[8] = {
        int2(1, 0), int2(-1, 0), int2(0, 1), int2(0, -1),
        int2(1, 1), int2(-1, 1), int2(1, -1), int2(-1, -1)
      };
      bool foundDarkPair = false;
      int2 darkPairPixel = int2(-1, -1);
      float darkPairNormalDot = 0.0;
      if (luminance >= 0.025) {
        for (uint directionIndex = 0u;
             directionIndex < 8u;
             ++directionIndex) {
          for (uint distancePx = 1u;
               distancePx <= 8u;
               ++distancePx) {
            int2 candidate =
                int2(pixel) + pairDirections[directionIndex] *
                    (int)distancePx;
            if (candidate.x < 0 || candidate.y < 0 ||
                candidate.x >= (int)screenSize.x ||
                candidate.y >= (int)screenSize.y) {
              continue;
            }
            float candidateDepth =
                depthTexture.Load(int3(candidate, 0));
            if (candidateDepth <= 0.0 ||
                abs(candidateDepth - depth) /
                    max(abs(depth), 1.0e-5) >= 0.02) {
              continue;
            }
            float4 candidateNormalRough =
                normalRough.Load(int3(candidate, 0));
            float candidateNormalDot = dot(
                normal, DecodeOctahedral(candidateNormalRough.xy));
            uint candidateChannel =
                (uint)round(candidateNormalRough.w);
            float candidateMaterialCode = candidateChannel;
            if ((!staticDiagnosticScope &&
                 (candidateChannel & 256u) == 0u) ||
                candidateMaterialCode <= 0.5 ||
                candidateNormalDot <= 0.90) {
              continue;
            }
            float candidateLuminance = dot(
                max(directColor.Load(int3(candidate, 0)).rgb, 0.0),
                float3(0.2126, 0.7152, 0.0722));
            if (candidateLuminance <= 0.008 &&
                luminance / max(candidateLuminance, 1.0e-6) >= 4.0) {
              float3 candidateAlbedo = max(
                  rt0.Load(int3(candidate, 0)).rgb, 0.0);
              float candidateAlbedoLuminance = dot(
                  candidateAlbedo,
                  float3(0.2126, 0.7152, 0.0722));
              float candidateLightingLuminance = dot(
                  max(lightingColor.Load(int3(candidate, 0)).rgb, 0.0),
                  float3(0.2126, 0.7152, 0.0722));
              float candidateGiAlpha = saturate(
                  giTexture.Load(int3(candidate, 0)).a);
              float candidateContact = lerp(
                  0.42, 1.0,
                  saturate(
                      rt2.Load(int3(candidate, 0)).a *
                      candidateGiAlpha));
              float candidateRestirLuminance = dot(
                  max(
                      directDenoised.Load(int3(candidate, 0)).rgb *
                      candidateAlbedo / 3.14159265,
                      0.0),
                  float3(0.2126, 0.7152, 0.0722));
              float albedoRatio = DiagnosticRatio(
                  albedoLuminance, candidateAlbedoLuminance);
              float lightingRatio = DiagnosticRatio(
                  lightingLuminance / max(albedoLuminance, 1.0e-7),
                  candidateLightingLuminance /
                      max(candidateAlbedoLuminance, 1.0e-7));
              float restirRatio = DiagnosticRatio(
                  restirDirectLuminance / max(albedoLuminance, 1.0e-7),
                  candidateRestirLuminance /
                      max(candidateAlbedoLuminance, 1.0e-7));
              float contactRatio = DiagnosticRatio(
                  directContact, candidateContact);
              float dominantRatio = max(
                  max(albedoRatio, lightingRatio),
                  max(restirRatio, contactRatio));
              uint factor = 5u;
              if (dominantRatio > 1.5) {
                factor = lightingRatio >= dominantRatio
                    ? 2u
                    : albedoRatio >= dominantRatio
                      ? 1u
                      : restirRatio >= dominantRatio
                        ? 3u
                        : 4u;
              }
              stats.InterlockedAdd(kEdgeStatsOffset, 1u, ignored);
              stats.InterlockedAdd(
                  kEdgeStatsOffset + factor * 4u, 1u, ignored);
              stats.InterlockedAdd(
                  materialStatsBase + 40u, 1u, ignored);
              stats.InterlockedAdd(
                  materialStatsBase + (40u + factor * 4u), 1u, ignored);
              if (!foundDarkPair) {
                foundDarkPair = true;
                darkPairPixel = candidate;
                darkPairNormalDot = candidateNormalDot;
              }
            }
          }
        }
      }
      uint count = 1u;
      uint nearBlack = luminance < 0.002 ? 1u : 0u;
      uint bin = min(kHistogramBins - 1u, (uint)(luminance * 128.0));
      if (nearBlack != 0u) {
        stats.InterlockedAdd(materialStatsBase + 24u, 1u, ignored);
      }
      if (bin == 0u) {
        stats.InterlockedAdd(materialStatsBase + 36u, 1u, ignored);
      }
      if (foundDarkPair && detailCoordsSrv == 0u) {
        uint pairIndex;
        stats.InterlockedAdd(kPairOffset, 1u, pairIndex);
        if (pairIndex < 20u) {
          uint pairBase = kPairOffset + 4u + pairIndex * kPairBytes;
          stats.Store(pairBase + 0u, pixel.x);
          stats.Store(pairBase + 4u, pixel.y);
          stats.Store(
              pairBase + kPairSideBytes + 0u,
              (uint)darkPairPixel.x);
          stats.Store(
              pairBase + kPairSideBytes + 4u,
              (uint)darkPairPixel.y);
          StoreFloat(
              stats, kPairNormalDotOffset + pairIndex * 4u,
              darkPairNormalDot);
        }
      }
      int detailSlot = -1;
      if (detailCoordsSrv != 0u) {
        ByteAddressBuffer detailCoordinates = ResourceDescriptorHeap[
            NonUniformResourceIndex(detailCoordsSrv)];
        uint detailPairCount = min(detailCoordinates.Load(0u), 20u);
        for (uint detailIndex = 0u;
             detailIndex < detailPairCount && detailSlot < 0;
             ++detailIndex) {
          uint brightOffset = 4u + detailIndex * 8u;
          uint darkOffset = 4u + (20u + detailIndex) * 8u;
          uint2 brightCoordinate = detailCoordinates.Load2(brightOffset);
          uint2 darkCoordinate = detailCoordinates.Load2(darkOffset);
          if (threadId.x == brightCoordinate.x &&
              threadId.y == brightCoordinate.y) {
            detailSlot = (int)detailIndex;
          } else if (threadId.x == darkCoordinate.x &&
                     threadId.y == darkCoordinate.y) {
            detailSlot = (int)(20u + detailIndex);
          }
        }
      }
      if (detailSlot >= 0) {
        float3 albedo = max(rt0.Load(int3(pixel, 0)).rgb, 0.0);
        float ao = saturate(rt2.Load(int3(pixel, 0)).a);
        float giAlpha = saturate(giTexture.Load(int3(pixel, 0)).a);
        float contactAo = saturate(ao * giAlpha);
        uint detailPairIndex = (uint)detailSlot % 20u;
        bool isDarkDetail = detailSlot >= 20;
        uint detailBase =
            kPairOffset + 4u + detailPairIndex * kPairBytes +
            (isDarkDetail ? kPairSideBytes : 0u);
        StoreFloat(
            stats, detailBase + 120u, giAlpha);
        float directContact = lerp(0.42, 1.0, contactAo);
        StoreFloat(
            stats, detailBase + 124u, directContact);
        float restirLuminance = dot(
            directDenoised.Load(int3(pixel, 0)).rgb * albedo / 3.14159265,
            float3(0.2126, 0.7152, 0.0722));
        StoreFloat(
            stats, detailBase + 128u, restirLuminance);
        StoreFloat(
            stats, detailBase + 132u, luminance);
      }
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
