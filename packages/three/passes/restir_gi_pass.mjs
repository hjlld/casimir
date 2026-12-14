export const RESTIR_GI_HLSL = String.raw`
float3 CasimirEvalHitDirect(
    ByteAddressBuffer frame,
    float3 hitPosition,
    float3 hitNormal,
    float3 hitAlbedo,
    bool traceShadow,
    uint rayMask) {
  ByteAddressBuffer lights =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(304u))];
  uint lightCount = frame.Load(240u);
  uint tlasSrv = frame.Load(272u);
  uint bestIndex = 0xffffffffu;
  uint secondIndex = 0xffffffffu;
  float bestScore = -1.0;
  float secondScore = -1.0;
  uint clusterLightCount = min(
      CasimirClusterLightCount(frame, hitPosition), 80u);
  for (uint slot = 0u; slot < clusterLightCount; ++slot) {
    uint index = CasimirClusterLightIndex(frame, hitPosition, slot);
    if (index >= lightCount || index == 0u) continue;
    CasimirLight light = CasimirLoadLight(lights, index);
    float3 toLight;
    float distance;
    float attenuation = CasimirLightAttenuation(
        light, hitPosition, toLight, distance);
    float score = max(dot(hitNormal, toLight), 0.0) * attenuation *
        CasimirLuminance(light.color) * light.intensity;
    if (score > bestScore) {
      secondScore = bestScore;
      secondIndex = bestIndex;
      bestScore = score;
      bestIndex = index;
    } else if (score > secondScore) {
      secondScore = score;
      secondIndex = index;
    }
  }
  uint candidates[3] = {bestIndex, secondIndex, 0u};
  float3 accumulated = 0.0;
  for (uint candidate = 0u; candidate < 3u; ++candidate) {
    uint index = candidates[candidate];
    if (index >= lightCount) continue;
    bool duplicate = false;
    for (uint previous = 0u; previous < candidate; ++previous) {
      duplicate = duplicate || candidates[previous] == index;
    }
    if (duplicate) continue;
    CasimirLight light = CasimirLoadLight(lights, index);
    float3 toLight;
    float distanceToLight;
    float attenuation = CasimirLightAttenuation(
        light, hitPosition, toLight, distanceToLight);
    float nDotL = saturate(dot(hitNormal, toLight));
    float visibility = 1.0;
    if (traceShadow) {
      visibility = CasimirSoftShadowVisibility(
          tlasSrv, light, hitPosition, hitNormal,
          frac(dot(hitPosition.xz, float2(0.173, 0.317)) +
               0.211 + candidate * 0.173),
          rayMask);
    }
    accumulated += min(
        hitAlbedo / CasimirPi *
            (light.color * light.intensity * nDotL * attenuation *
             visibility),
        6.0.xxx);
  }
  return accumulated;
}

float3 CasimirDecodeGiNormal(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 normal = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (normal.z < 0.0) normal.xy = (1.0 - abs(normal.yx)) * signs;
  return normalize(normal);
}

float4 CasimirBilateralGiHistory(
    ByteAddressBuffer frame,
    uint2 pixel,
    float3 centerPosition,
    float3 centerNormal) {
  Texture2D<float4> history = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(352u))];
  Texture2D<float> depthTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  Texture2D<float4> normalRoughness = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];
  uint2 screenSize = asuint(frame.Load2(224u));
  float3 accumulated = 0.0;
  float accumulatedAo = 0.0;
  float weightSum = 0.0;
  static const int2 offsets[5] = {
      int2(0, 0), int2(-1, 0), int2(1, 0), int2(0, -1), int2(0, 1)
  };
  for (uint sampleIndex = 0u; sampleIndex < 5u; ++sampleIndex) {
    int2 coordinate = int2(pixel) + offsets[sampleIndex];
    if (coordinate.x < 0 || coordinate.y < 0 ||
        coordinate.x >= (int)screenSize.x ||
        coordinate.y >= (int)screenSize.y) {
      continue;
    }
    float depth = depthTexture.Load(int3(coordinate, 0));
    if (depth <= 0.0) continue;
    float2 uv = (float2(coordinate) + 0.5) / max(float2(screenSize), 1.0);
    float2 ndc = uv * 2.0 - 1.0;
    ndc.y = -ndc.y;
    float4 worldValue = mul(float4(ndc, depth, 1.0), LoadMatrix(frame, 64u));
    worldValue.xyz /= max(abs(worldValue.w), 1.0e-6);
    float3 neighborNormal = CasimirDecodeGiNormal(
        normalRoughness.Load(int3(coordinate, 0)).xy);
    float3 delta = worldValue.xyz - centerPosition;
    float alignment = saturate(dot(centerNormal, neighborNormal));
    float distanceSquared = dot(delta, delta);
    if (alignment < 0.72 || distanceSquared > 0.64) continue;
    float weight = (sampleIndex == 0u ? 1.0 : 0.68) *
        exp(-distanceSquared * 12.0) * pow(alignment, 24.0);
    float4 sampleValue = history.Load(int3(coordinate, 0));
    accumulated += sampleValue.rgb * weight;
    accumulatedAo += sampleValue.a * weight;
    weightSum += weight;
  }
  return weightSum > 1.0e-5
      ? float4(accumulated / weightSum, accumulatedAo / weightSum)
      : float4(0.0, 0.0, 0.0, 1.0);
}

float3 CasimirVarianceClampGi(
    ByteAddressBuffer frame,
    uint2 pixel,
    float3 irradiance) {
  if (asfloat(frame.Load(484u)) < 0.05) return irradiance;
  Texture2D<float4> history = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(352u))];
  uint2 screenSize = asuint(frame.Load2(224u));
  float3 mean = 0.0;
  float3 meanSquare = 0.0;
  float sampleCount = 0.0;
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      int2 coordinate = clamp(
          int2(pixel) + int2(x, y),
          int2(0, 0),
          int2(screenSize) - 1);
      float3 value = history.Load(int3(coordinate, 0)).rgb;
      mean += value;
      meanSquare += value * value;
      sampleCount += 1.0;
    }
  }
  mean /= sampleCount;
  meanSquare /= sampleCount;
  float3 sigma = sqrt(max(meanSquare - mean * mean, 0.0));
  return clamp(irradiance, mean - sigma * 3.0, mean + sigma * 3.0);
}

float4 CasimirLoadReprojectedGiHistory(
    ByteAddressBuffer frame,
    uint2 pixel,
    float3 centerNormal,
    out bool historyValid) {
  historyValid = false;
  uint2 screenSize = asuint(frame.Load2(224u));
  Texture2D<float4> motionVectors = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(320u))];
  Texture2D<float> depthTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  Texture2D<float4> normalRoughness = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];
  Texture2D<float4> history = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(352u))];
  float2 motion = motionVectors.Load(int3(pixel, 0)).rg;
  float2 currentUv = (float2(pixel) + 0.5) / max(float2(screenSize), 1.0);
  float2 previousUv = currentUv + motion;
  historyValid =
      !any(previousUv < 0.0) && !any(previousUv > 1.0) &&
      length(motion) <= 0.08;
  if (!historyValid) return float4(0.0, 0.0, 0.0, 1.0);
  int2 previousPixel = clamp(
      (int2)(previousUv * float2(screenSize)),
      int2(0, 0),
      int2(screenSize) - 1);
  float centerDepth = depthTexture.Load(int3(pixel, 0));
  float previousDepth = depthTexture.Load(int3(previousPixel, 0));
  float relativeDepth =
      abs(previousDepth - centerDepth) / max(abs(centerDepth), 1.0e-5);
  float3 previousNormal = CasimirDecodeGiNormal(
      normalRoughness.Load(int3(previousPixel, 0)).xy);
  historyValid =
      previousDepth > 0.0 &&
      relativeDepth <= 0.05 &&
      dot(centerNormal, previousNormal) >= 0.85;
  if (!historyValid) return float4(0.0, 0.0, 0.0, 1.0);
  return history.Load(int3(previousPixel, 0));
}

float4 CasimirReSTIRGi(
    ByteAddressBuffer frame,
    uint2 pixel,
    float3 worldPosition,
    float3 normal,
    float3 albedo,
    float metallic,
    float ao,
    float thickness,
    uint rayMask) {
  uint2 screenSize = asuint(frame.Load2(224u));
  uint pixelIndex = pixel.y * screenSize.x + pixel.x;
  RWTexture2D<float4> current = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(356u))];
  uint tlasSrv = frame.Load(272u);
  uint frameIndex = frame.Load(488u);
  float historyWeight = asfloat(frame.Load(484u));
  float3 randomSource = CasimirRandom3d(pixel, frameIndex, 0x7A31D02Fu);
  float random = randomSource.x;
  float2 disk = float2(cos(random * 6.2831853), sin(random * 6.2831853)) *
      sqrt(frac(random * 7.31));
  float3 tangent = CasimirOrthogonal(normal);
  float3 bitangent = normalize(cross(normal, tangent));
  float3 direction = normalize(normal + tangent * disk.x + bitangent * disk.y);
  float3 irradiance = 0.0;
  float rtao = 1.0;
  float hitDistance = thickness;
  if (tlasSrv != 0u) {
    RaytracingAccelerationStructure accel =
        ResourceDescriptorHeap[NonUniformResourceIndex(tlasSrv)];
    RayDesc ray = { worldPosition + normal * 0.015, 0.02, direction, 45.0 };
    RayQuery<RAY_FLAG_FORCE_OPAQUE |
             RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> query;
    query.TraceRayInline(accel, RAY_FLAG_NONE, rayMask, ray);
    while (query.Proceed()) {}
    if (query.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
      hitDistance = query.CommittedRayT();
      CasimirRtInstanceMeta meta =
          CasimirLoadRtMeta(frame, query.CommittedInstanceID());
      float2 barycentrics = query.CommittedTriangleBarycentrics();
      float3 hitAlbedo = CasimirEvalHitAlbedo(
          frame, meta, query.CommittedPrimitiveIndex(), barycentrics);
      float3 hitEmissive = min(CasimirEvalHitEmissive(
          frame, meta, query.CommittedPrimitiveIndex(), barycentrics),
          4.0.xxx);
      float3 hitNormal = CasimirEvalHitNormal(
          frame, meta, query.CommittedPrimitiveIndex(), barycentrics,
          direction);
      float3 hitPosition = worldPosition + direction * hitDistance;
      irradiance = CasimirEvalHitDirect(
          frame, hitPosition, hitNormal, hitAlbedo, false, rayMask) +
          hitEmissive;
    }
  }
  float rtaoSum = 0.0;
  if (tlasSrv != 0u) {
    RaytracingAccelerationStructure aoAccel =
        ResourceDescriptorHeap[NonUniformResourceIndex(tlasSrv)];
    const uint aoSalts[4] = {
        0x3C6EF372u, 0xBB67AE85u, 0x510E527Fu, 0x9B05688Cu
    };
    if (historyWeight < 0.05) {
      uint quadrant =
          (frameIndex + ((pixel.x & 1u) | ((pixel.y & 1u) << 1u))) & 3u;
      float3 aoRand = CasimirRandom3d(
          pixel, frameIndex, aoSalts[quadrant]);
      float aoAngle = (quadrant * 1.5707963) + aoRand.x * 1.5707963;
      float aoCosTheta = lerp(0.12, 0.72, aoRand.y);
      float aoSinTheta = sqrt(max(1.0 - aoCosTheta * aoCosTheta, 0.0));
      float3 aoDir = normalize(
          normal * aoCosTheta +
          tangent * (cos(aoAngle) * aoSinTheta) +
          bitangent * (sin(aoAngle) * aoSinTheta));
      RayDesc aoRay = { worldPosition + normal * 0.012, 0.008, aoDir, 1.1 };
      RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH |
               RAY_FLAG_FORCE_OPAQUE |
               RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> aoQuery;
      aoQuery.TraceRayInline(aoAccel, RAY_FLAG_NONE, rayMask, aoRay);
      while (aoQuery.Proceed()) {}
      float aoHit = aoQuery.CommittedStatus() == COMMITTED_TRIANGLE_HIT
          ? aoQuery.CommittedRayT() : 1.1;
      rtaoSum = 4.0 * saturate(aoHit / 1.1);
    } else {
      for (uint aoIdx = 0u; aoIdx < 4u; ++aoIdx) {
        float3 aoRand = CasimirRandom3d(pixel, frameIndex, aoSalts[aoIdx]);
        float aoAngle = (aoIdx * 1.5707963) + aoRand.x * 1.5707963;
        float aoCosTheta = lerp(0.12, 0.72, aoRand.y);
        float aoSinTheta = sqrt(max(1.0 - aoCosTheta * aoCosTheta, 0.0));
        float3 aoDir = normalize(
            normal * aoCosTheta +
            tangent * (cos(aoAngle) * aoSinTheta) +
            bitangent * (sin(aoAngle) * aoSinTheta));
        RayDesc aoRay = { worldPosition + normal * 0.012, 0.008, aoDir, 1.1 };
        RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH |
                 RAY_FLAG_FORCE_OPAQUE |
                 RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> aoQuery;
        aoQuery.TraceRayInline(aoAccel, RAY_FLAG_NONE, rayMask, aoRay);
        while (aoQuery.Proceed()) {}
        float aoHit = aoQuery.CommittedStatus() == COMMITTED_TRIANGLE_HIT
            ? aoQuery.CommittedRayT() : 1.1;
        rtaoSum += saturate(aoHit / 1.1);
      }
    }
  } else {
    rtaoSum = 4.0;
  }
  rtao = lerp(0.05, 1.0, pow(saturate(rtaoSum * 0.25), 1.65));
  float3 environment = float3(0.055, 0.072, 0.088);
  irradiance = lerp(environment, irradiance, tlasSrv != 0u ? 0.9 : 0.0);
  irradiance = min(irradiance, 2.5.xxx);
  irradiance = CasimirVarianceClampGi(frame, pixel, irradiance);
  float4 previousValue = float4(irradiance, rtao);
  float validHistoryWeight = 0.0;
  if (historyWeight > 0.0) {
    bool historyValid = false;
    float4 reprojectedHistory = CasimirLoadReprojectedGiHistory(
        frame, pixel, normal, historyValid);
    if (historyValid) {
      previousValue = reprojectedHistory;
      validHistoryWeight = historyWeight;
    }
  }
  float3 accumulated = lerp(
      irradiance, previousValue.rgb, 0.9 * validHistoryWeight);
  current[pixel] = float4(accumulated,
      lerp(rtao, previousValue.a, 0.94 * validHistoryWeight));
  // Keep the signal demodulated. Surface albedo, AO, and metalness are applied
  // once in LIGHTING_COMPOSITE_HLSL after all spatial filtering completes.
  return float4(accumulated, current[pixel].a);
}
`;
