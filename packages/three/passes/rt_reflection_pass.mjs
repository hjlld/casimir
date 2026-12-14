export const RT_REFLECTION_HLSL = String.raw`
float3 CasimirDecodeReflectionNormal(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 normal = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (normal.z < 0.0) normal.xy = (1.0 - abs(normal.yx)) * signs;
  return normalize(normal);
}

float4 CasimirBilateralReflectionHistory(
    ByteAddressBuffer frame,
    uint2 pixel,
    float3 centerPosition,
    float3 centerNormal,
    float roughness) {
  Texture2D<float4> history = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(360u))];
  Texture2D<float> depthTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  Texture2D<float4> normalRoughness = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];
  uint2 screenSize = asuint(frame.Load2(224u));
  float3 accumulated = 0.0;
  float weightSum = 0.0;
  float alignmentThreshold = lerp(0.98, 0.68, smoothstep(0.04, 0.65, roughness));
  float normalPower = lerp(96.0, 12.0, smoothstep(0.08, 0.65, roughness));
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
    float3 neighborNormal = CasimirDecodeReflectionNormal(
        normalRoughness.Load(int3(coordinate, 0)).xy);
    float3 delta = worldValue.xyz - centerPosition;
    float alignment = saturate(dot(centerNormal, neighborNormal));
    float distanceSquared = dot(delta, delta);
    if (alignment < alignmentThreshold || distanceSquared > 0.64) continue;
    float weight = (sampleIndex == 0u ? 1.0 : 0.64) *
        exp(-distanceSquared * 14.0) * pow(alignment, normalPower);
    accumulated += history.Load(int3(coordinate, 0)).rgb * weight;
    weightSum += weight;
  }
  return weightSum > 1.0e-5
      ? float4(accumulated / weightSum, 1.0)
      : float4(0.0, 0.0, 0.0, 1.0);
}

float4 CasimirLoadReprojectedReflectionHistory(
    ByteAddressBuffer frame,
    uint2 pixel,
    float3 centerNormal,
    float centerRoughness,
    float3 worldPosition,
    float3 viewDirection,
    float currentHitDistance,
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
      NonUniformResourceIndex(frame.Load(360u))];
  float2 motion = motionVectors.Load(int3(pixel, 0)).rg;
  float2 currentUv = (float2(pixel) + 0.5) / max(float2(screenSize), 1.0);
  float2 previousUv = currentUv + motion;
  float3 virtualPosition =
      worldPosition - viewDirection * min(currentHitDistance, 500.0);
  float4 virtualClip = mul(
      float4(virtualPosition, 1.0), LoadMatrix(frame, 576u));
  float2 virtualNdc =
      virtualClip.xy / max(abs(virtualClip.w), 1.0e-6);
  float2 virtualPrevUv =
      float2(virtualNdc.x * 0.5 + 0.5, 0.5 - virtualNdc.y * 0.5);
  float virtualHistoryWeight =
      1.0 - smoothstep(0.35, 0.48, centerRoughness);
  float2 historyUv = lerp(
      previousUv, virtualPrevUv, virtualHistoryWeight);
  historyValid =
      !any(previousUv < 0.0) && !any(previousUv > 1.0) &&
      !any(historyUv < 0.0) && !any(historyUv > 1.0) &&
      length(motion) <= 0.08;
  if (!historyValid) return float4(0.0, 0.0, 0.0, 0.0);
  int2 previousPixel = clamp(
      (int2)(historyUv * float2(screenSize)),
      int2(0, 0),
      int2(screenSize) - 1);
  float centerDepth = depthTexture.Load(int3(pixel, 0));
  float previousDepth = depthTexture.Load(int3(previousPixel, 0));
  float relativeDepth =
      abs(previousDepth - centerDepth) / max(abs(centerDepth), 1.0e-5);
  float4 previousNormalRough =
      normalRoughness.Load(int3(previousPixel, 0));
  float3 previousNormal =
      CasimirDecodeReflectionNormal(previousNormalRough.xy);
  float4 historySample = history.Load(int3(previousPixel, 0));
  float previousRoughness =
      clamp(previousNormalRough.z, 0.12, 1.0);
  float previousHitDistance = max(0.0, historySample.a - 1.0);
  float relativeHitDelta =
      abs(previousHitDistance - currentHitDistance) /
      max(max(previousHitDistance, currentHitDistance), 0.25);
  historyValid =
      previousDepth > 0.0 &&
      relativeDepth <= 0.05 &&
      dot(centerNormal, previousNormal) >= 0.85 &&
      historySample.a > 0.0 &&
      relativeHitDelta <= 0.20 &&
      abs(previousRoughness - centerRoughness) <= 0.15;
  if (!historyValid) return float4(0.0, 0.0, 0.0, 0.0);
  return historySample;
}

float3 CasimirEvalHitEnvironment(
    ByteAddressBuffer frame,
    CasimirRtInstanceMeta meta,
    float3 normal,
    float3 reflectionDirection,
    float roughness) {
  uint materialExtSrv = frame.Load(1104u);
  if (materialExtSrv != 0u) {
    ByteAddressBuffer extensions = ResourceDescriptorHeap[
        NonUniformResourceIndex(materialExtSrv)];
    uint extOffset = meta.materialIndex * 64u;
    uint envFlags = extensions.Load(extOffset + 56u);
    uint envSrv = extensions.Load(extOffset + 52u);
    if ((envFlags & 1u) != 0u && envSrv != 0u) {
      float envIntensity = max(asfloat(frame.Load(1120u)), 0.0);
      float materialEnvIntensity =
          ((envFlags >> 8u) & 255u) * (2.0 / 255.0);
      if ((envFlags & 2u) != 0u) {
        uint dynamicMipTableSrv = (envFlags >> 16u) & 0xffffu;
        float3 envDirection = reflectionDirection;
        if ((envFlags & 32u) != 0u) envDirection.x = -envDirection.x;
        if (dynamicMipTableSrv != 0u) {
          ByteAddressBuffer dynamicMipTable = ResourceDescriptorHeap[
              NonUniformResourceIndex(dynamicMipTableSrv)];
          float dynLod =
              saturate(roughness) * saturate(roughness) * 5.0;
          uint mipLow = min((uint)floor(dynLod), 8u);
          uint mipHigh = min(mipLow + 1u, 8u);
          TextureCube<float4> lowCube = ResourceDescriptorHeap[
              NonUniformResourceIndex(dynamicMipTable.Load(mipLow * 4u))];
          TextureCube<float4> highCube = ResourceDescriptorHeap[
              NonUniformResourceIndex(dynamicMipTable.Load(mipHigh * 4u))];
          return lerp(
              lowCube.SampleLevel(
                  CasimirLinearClamp, envDirection, 0.0).rgb,
              highCube.SampleLevel(
                  CasimirLinearClamp, envDirection, 0.0).rgb,
              frac(dynLod)) * envIntensity * materialEnvIntensity;
        }
        TextureCube<float4> materialCube = ResourceDescriptorHeap[
            NonUniformResourceIndex(envSrv)];
        return materialCube.SampleLevel(
            CasimirLinearClamp,
            envDirection,
            saturate(roughness) * 5.0).rgb * envIntensity *
            materialEnvIntensity;
      }
      Texture2D<float4> materialTexture = ResourceDescriptorHeap[
          NonUniformResourceIndex(envSrv)];
      float2 uv = float2(
          atan2(reflectionDirection.z, reflectionDirection.x) /
              6.28318530718 + 0.5,
          0.5 - asin(clamp(reflectionDirection.y, -1.0, 1.0)) /
              3.14159265359);
      return materialTexture.SampleLevel(
          CasimirLinearClamp, uv, saturate(roughness) * 5.0).rgb *
          envIntensity * materialEnvIntensity;
    }
  }
  float3 sampleDirection = reflectionDirection;
  if (dot(normal, reflectionDirection) < -0.999) {
    float3 tangent = CasimirOrthogonal(normal);
    sampleDirection = normalize(normal + tangent * 1.0e-4);
  }
  return CasimirRtSampleEnvironment(frame, sampleDirection, roughness);
}

float3 CasimirRtReflection(
    ByteAddressBuffer frame,
    uint2 pixel,
    float3 worldPosition,
    float3 normal,
    float3 viewDirection,
    float roughness,
    float metallic,
    float3 f0,
    float ao,
    uint rayMask) {
  RWTexture2D<float4> current = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(364u))];
  uint tlasSrv = frame.Load(272u);
  bool shouldTrace =
      roughness < 0.48 &&
      (roughness < 0.45 || metallic > 0.25) &&
      tlasSrv != 0u;
  float3 radiance = float3(0.0, 0.0, 0.0);
  float hitDistance = 0.0;
  if (!shouldTrace) {
    current[pixel] = float4(0.0, 0.0, 0.0, 0.0);
    return 0.0;
  }
  hitDistance = 1000.0;
  float3 reflected = reflect(-viewDirection, normal);
  float3 direction = reflected;
  if (roughness >= 0.08) {
    float random = CasimirRandom3d(
        pixel, frame.Load(488u), 0xB5297A4Du).y;
    float3 tangent = CasimirOrthogonal(reflected);
    float3 bitangent = normalize(cross(reflected, tangent));
    float coneAngle = roughness * roughness * 0.72;
    float2 disk = float2(
        cos(random * 6.2831853), sin(random * 6.2831853)) *
        sqrt(frac(random * 5.17)) * coneAngle;
    direction = normalize(
        reflected + tangent * disk.x + bitangent * disk.y);
  }
  RaytracingAccelerationStructure accel =
      ResourceDescriptorHeap[NonUniformResourceIndex(tlasSrv)];
  RayDesc ray = { worldPosition + normal * 0.018, 0.015, direction, 80.0 };
  RayQuery<RAY_FLAG_FORCE_OPAQUE |
           RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> query;
  query.TraceRayInline(
      accel,
      RAY_FLAG_FORCE_OPAQUE | RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES,
      rayMask,
      ray);
  while (query.Proceed()) {}
  if (query.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
    hitDistance = query.CommittedRayT();
    CasimirRtInstanceMeta meta =
        CasimirLoadRtMeta(frame, query.CommittedInstanceID());
    uint primitive = query.CommittedPrimitiveIndex();
    float2 barycentrics = query.CommittedTriangleBarycentrics();
    float3 hitAlbedo = CasimirEvalHitAlbedo(frame, meta, primitive, barycentrics);
    float3 hitEmissive = min(
        CasimirEvalHitEmissive(frame, meta, primitive, barycentrics),
        12.0.xxx);
    float3 hitNormal = CasimirEvalHitNormal(
        frame, meta, primitive, barycentrics, direction);
    float3 hitPosition = worldPosition + direction * query.CommittedRayT();
    float4 hitGroup = CasimirHitMaterialGroup(frame, meta, 2u);
    float hitMetallic = saturate(hitGroup.y);
    float hitRoughness = saturate(hitGroup.x);
    float3 hitF0 = lerp(0.04.xxx, hitAlbedo, hitMetallic);
    float3 hitDiffuseEnvironment = CasimirEvalHitEnvironment(
        frame, meta, hitNormal, hitNormal, 1.0);
    float3 hitSpecularEnvironment = CasimirEvalHitEnvironment(
        frame,
        meta,
        hitNormal,
        reflect(-direction, hitNormal),
        hitRoughness);
    float3 hitEnvironmentIbl =
        hitAlbedo * (1.0 - hitMetallic) * hitDiffuseEnvironment +
        hitF0 * hitSpecularEnvironment;
    radiance = hitEmissive +
        CasimirEvalHitDirect(
            frame, hitPosition, hitNormal, hitAlbedo, true, rayMask) +
        hitEnvironmentIbl;
  } else {
    radiance = CasimirRtSampleEnvironment(frame, direction, roughness);
  }
  float historyWeight = asfloat(frame.Load(484u));
  float4 history = float4(radiance, 1.0);
  float validHistoryWeight = 0.0;
  if (historyWeight > 0.0) {
    bool historyValid = false;
    float4 reprojectedHistory = CasimirLoadReprojectedReflectionHistory(
        frame, pixel, normal, roughness, worldPosition, viewDirection,
        hitDistance, historyValid);
    if (historyValid) {
      history = reprojectedHistory;
      validHistoryWeight = historyWeight;
    }
  }
  float temporalWeight = roughness < 0.08
      ? 0.0
      : (roughness < 0.24 ? 0.72 : 0.62) * validHistoryWeight;
  radiance = lerp(radiance, history.rgb, temporalWeight);
  radiance = min(radiance, 12.0);
  current[pixel] = float4(radiance, hitDistance + 1.0);
  return radiance;
}
`;
