export const ATROUS_DENOISE_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

float3 CasimirAtrousDecodeNormal(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 normal = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (normal.z < 0.0) normal.xy = (1.0 - abs(normal.yx)) * signs;
  return normalize(normal);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 screenSize = asuint(frame.Load2(224u));
  if (threadId.x >= screenSize.x || threadId.y >= screenSize.y) return;

  Texture2D<float4> giInput =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  Texture2D<float4> reflectionInput =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].z)];
  RWTexture2D<float4> giOutput =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].w)];
  RWTexture2D<float4> reflectionOutput =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].x)];
  Texture2D<float4> directInput =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].z)];
  RWTexture2D<float4> directOutput =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].w)];
  Texture2D<float> depthTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  Texture2D<float4> normalRoughness = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];

  int2 center = int2(threadId.xy);
  float centerDepth = depthTexture.Load(int3(center, 0));
  float4 centerNormalRough = normalRoughness.Load(int3(center, 0));
  float3 centerNormal = CasimirAtrousDecodeNormal(centerNormalRough.xy);
  float roughness = clamp(centerNormalRough.z, 0.12, 1.0);
  float4 reflectionCenter = reflectionInput.Load(int3(center, 0));
  uint baseStep = max(1u, gParams[1].y);
  float reflectionStepScale = lerp(0.55, 1.35, smoothstep(0.08, 0.7, roughness));
  int giStep = (int)baseStep;
  int reflectionStep = max(1, (int)round((float)baseStep * reflectionStepScale));
  float giNormalPower = 10.0;
  float reflectionNormalPower = lerp(96.0, 16.0, roughness);
  float3 giAccumulated = 0.0;
  float giWeightSum = 0.0;
  float3 reflectionAccumulated = 0.0;
  float reflectionWeightSum = 0.0;
  float3 directAccumulated = 0.0;
  float directWeightSum = 0.0;

  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      int2 giCoordinate = clamp(
          center + int2(x * giStep, y * giStep),
          int2(0, 0),
          int2(screenSize) - 1);
      float giDepthValue = depthTexture.Load(int3(giCoordinate, 0));
      if (giDepthValue > 0.0) {
        float giRelativeDepth =
            abs(giDepthValue - centerDepth) / max(abs(centerDepth), 1.0e-5);
        float3 giNormal = CasimirAtrousDecodeNormal(
            normalRoughness.Load(int3(giCoordinate, 0)).xy);
        float alignment = saturate(dot(centerNormal, giNormal));
        float depthWeight = exp(-giRelativeDepth * (18.0 / max(1.0, (float)baseStep)));
        float normalWeight = pow(alignment, giNormalPower);
        float spatialWeight = (x == 0 && y == 0) ? 1.0 : 0.75;
        float weight = depthWeight * normalWeight * spatialWeight;
        giAccumulated += giInput.Load(int3(giCoordinate, 0)).rgb * weight;
        giWeightSum += weight;
        directAccumulated +=
            directInput.Load(int3(giCoordinate, 0)).rgb * weight;
        directWeightSum += weight;
      }

      if (reflectionCenter.a > 0.0) {
        int2 reflectionCoordinate = clamp(
            center + int2(x * reflectionStep, y * reflectionStep),
            int2(0, 0),
            int2(screenSize) - 1);
        float4 reflectionSample =
            reflectionInput.Load(int3(reflectionCoordinate, 0));
        if (reflectionSample.a <= 0.0) continue;
        float reflectionDepthValue =
            depthTexture.Load(int3(reflectionCoordinate, 0));
        if (reflectionDepthValue > 0.0) {
          float reflectionRelativeDepth = abs(
              reflectionDepthValue - centerDepth) /
              max(abs(centerDepth), 1.0e-5);
          float4 reflectionNormalRough =
              normalRoughness.Load(int3(reflectionCoordinate, 0));
          float3 reflectionNormal =
              CasimirAtrousDecodeNormal(reflectionNormalRough.xy);
          float neighborRoughness =
              clamp(reflectionNormalRough.z, 0.12, 1.0);
          float roughnessWeight =
              exp(-abs(neighborRoughness - roughness) * 16.0);
          float alignment = saturate(dot(centerNormal, reflectionNormal));
          float depthWeight = exp(
              -reflectionRelativeDepth * (24.0 / max(1.0, (float)baseStep)));
          float normalWeight = pow(alignment, reflectionNormalPower);
          float spatialWeight = (x == 0 && y == 0) ? 1.0 : 0.72;
          float weight =
              depthWeight * normalWeight * spatialWeight * roughnessWeight;
          reflectionAccumulated += reflectionSample.rgb * weight;
          reflectionWeightSum += weight;
        }
      }
    }
  }

  float4 giCenter = giInput.Load(int3(center, 0));
  giOutput[threadId.xy] = giWeightSum > 1.0e-5
      ? float4(giAccumulated / giWeightSum, giCenter.a)
      : giCenter;
  reflectionOutput[threadId.xy] = reflectionCenter.a <= 0.0
      ? float4(0.0, 0.0, 0.0, 0.0)
      : reflectionWeightSum > 1.0e-5
        ? float4(
            reflectionAccumulated / reflectionWeightSum,
            reflectionCenter.a)
        : reflectionCenter;
  float3 directCenter = directInput.Load(int3(center, 0)).rgb;
  directOutput[threadId.xy] = directWeightSum > 1.0e-5
      ? float4(directAccumulated / directWeightSum, 1.0)
      : float4(directCenter, 1.0);
}
`;

export const LIGHTING_COMPOSITE_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
static const float CasimirCompositePi = 3.14159265359;

float3 CasimirCompositeDecodeNormal(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 normal = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (normal.z < 0.0) normal.xy = (1.0 - abs(normal.yx)) * signs;
  return normalize(normal);
}

float3 CasimirCompositeBendNormalTowardView(
    float3 normalRaw,
    float3 viewDirection,
    out float ndvRaw) {
  ndvRaw = dot(normalRaw, viewDirection);
  float3 corrected = normalRaw;
  if (ndvRaw < 0.02) {
    float3 tangentPart = normalRaw - viewDirection * ndvRaw;
    corrected = normalize(
        tangentPart + viewDirection * 0.02 + normalRaw * 1.0e-4);
  }
  return normalize(corrected);
}

float CasimirCompositeHorizon(
    float3 normal,
    float3 viewDirection,
    float roughness,
    float ao) {
  float horizon = saturate(dot(normal, viewDirection) + ao);
  float occlusion = pow(horizon, exp2(-16.0 * roughness - 1.0));
  return saturate((occlusion - 1.0) / max(1.0e-4, 1.0 - ao) + 1.0);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 screenSize = asuint(frame.Load2(224u));
  if (threadId.x >= screenSize.x || threadId.y >= screenSize.y) return;

  RWTexture2D<float4> output =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  Texture2D<float4> giDenoised =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].z)];
  Texture2D<float4> reflectionDenoised =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].w)];
  Texture2D<float4> directDenoised =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].x)];
  Texture2D<float4> directLighting = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(500u))];
  int3 pixel = int3(threadId.xy, 0);
  uint debugView = frame.Load(256u);
  float4 directValue = directLighting.Load(pixel);
  if (debugView >= 1u && debugView <= 6u) {
    output[threadId.xy] = directValue;
    return;
  }

  Texture2D<float> depthTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  if (depthTexture.Load(pixel) <= 0.0) {
    output[threadId.xy] = float4(0.012, 0.020, 0.035, 1.0);
    return;
  }
  Texture2D<float4> rt0 = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(308u))];
  Texture2D<float4> rt1 = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];
  Texture2D<float4> rt2 = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(316u))];
  float4 material0 = rt0.Load(pixel);
  float4 normalRough = rt1.Load(pixel);
  float4 emissiveAo = rt2.Load(pixel);
  float3 albedo = max(material0.rgb, 0.0);
  float metallic = saturate(material0.a);
  float roughness = clamp(normalRough.z, 0.12, 1.0);
  float ao = saturate(emissiveAo.a);
  float3 normal = CasimirCompositeDecodeNormal(normalRough.xy);
  float2 uv = (float2(threadId.xy) + 0.5) / max(float2(screenSize), 1.0);
  float2 ndc = uv * 2.0 - 1.0;
  ndc.y = -ndc.y;
  float depth = depthTexture.Load(pixel);
  float4 worldValue = float4(ndc, depth, 1.0);
  const float4x4 inverseViewProjection = float4x4(
      asfloat(frame.Load4(64u)),
      asfloat(frame.Load4(80u)),
      asfloat(frame.Load4(96u)),
      asfloat(frame.Load4(112u)));
  worldValue = mul(worldValue, inverseViewProjection);
  worldValue.xyz /= max(abs(worldValue.w), 1.0e-6);
  float3 viewDirection =
      normalize(asfloat(frame.Load3(192u)) - worldValue.xyz);
  float ndvRaw;
  normal = CasimirCompositeBendNormalTowardView(
      normal, viewDirection, ndvRaw);

  float3 f0 = lerp(0.04.xxx, albedo, metallic);
  float nDotV = max(dot(normal, viewDirection), 1.0e-4);
  const bool isCharacter = normalRough.w > 0.5;
  const float3 cameraPosition = asfloat(frame.Load3(192u));
  const float camDist = length(cameraPosition - worldValue.xyz);
  const float ambientFill =
      clamp(asfloat(frame.Load(268u)), 0.0, 0.5);
  float3 fresnel = f0 + (max(
      float3(1.0 - roughness, 1.0 - roughness, 1.0 - roughness), f0) - f0) *
      pow(1.0 - nDotV, 5.0);
  float horizon = CasimirCompositeHorizon(
      normal, viewDirection, roughness, ao);
  float4 gi = giDenoised.Load(pixel);
  float3 reflection = reflectionDenoised.Load(pixel).rgb;
  float3 restirDirect =
      directDenoised.Load(pixel).rgb * albedo / CasimirCompositePi;
  float contactAo = saturate(ao * gi.a);
  float charContactAo = lerp(0.38, 1.0, contactAo);
  float indirectAo = isCharacter ? charContactAo : contactAo;
  float directContact = isCharacter
      ? lerp(0.42, 1.0, contactAo)
      : lerp(0.24, 1.0, contactAo);
  float specOcclusion = lerp(0.12, 1.0, gi.a);
  float3 directTotal = (directValue.rgb + restirDirect) * directContact;
  float hemiT = saturate(normal.y * 0.5 + 0.5);
  float3 hemiEnv = lerp(
      float3(0.11, 0.09, 0.075),
      float3(0.16, 0.18, 0.21),
      hemiT);
  float3 hemisphereAmbient =
      isCharacter
      ? 0.0
      : hemiEnv * ambientFill * 0.15 *
            (1.0 - metallic) * albedo * indirectAo;
  float3 indirect =
      gi.rgb * (1.0 - metallic) * albedo * indirectAo + hemisphereAmbient;
  if (isCharacter) {
    float effectiveAmbient = max(ambientFill, 0.06);
    float3 charAmbient =
        hemiEnv * effectiveAmbient * 1.15 *
        (1.0 - metallic) * albedo * charContactAo;
    float closeFactor = 1.0 - smoothstep(1.4, 8.5, camDist);
    float3 camFillDir =
        normalize(viewDirection + float3(0.0, 0.35, 0.0));
    float camWrap =
        saturate((dot(normal, camFillDir) + 0.45) / 1.45);
    float skinWarmth =
        saturate((albedo.r - albedo.b) * 2.5) *
        saturate(albedo.r * 2.2) * (1.0 - metallic);
    float3 camFillColor = lerp(
        float3(0.95, 0.94, 0.92),
        float3(1.0, 0.91, 0.84),
        skinWarmth);
    float envLuma =
        dot(gi.rgb, float3(0.2126, 0.7152, 0.0722));
    float darkBoost =
        lerp(1.0, 0.65, saturate(envLuma * 2.5));
    float3 charCameraFill =
        albedo * (1.0 - metallic) * camFillColor * camWrap *
        (0.14 * closeFactor * darkBoost) * charContactAo;
    float3 cameraHalf =
        normalize(viewDirection + camFillDir);
    float cameraGlint = pow(
        saturate(dot(normal, cameraHalf)),
        lerp(96.0, 18.0, roughness));
    float glintResponse =
        saturate(1.0 - roughness * 0.5) *
        (1.0 - metallic) * charContactAo;
    float3 cameraEyeGlint =
        camFillColor * cameraGlint *
        (0.018 * closeFactor * darkBoost) * glintResponse;
    float rimTerm =
        pow(1.0 - nDotV, 3.2) *
        saturate(normal.y * 0.45 + 0.55);
    float3 rimTint =
        max(gi.rgb * 0.8, float3(0.045, 0.052, 0.062));
    float3 charRim =
        rimTint * rimTerm * (0.35 + 0.45 * closeFactor) *
        charContactAo * lerp(0.35, 1.0, 1.0 - roughness * 0.5);
    indirect += max(charAmbient, 0.0) +
        max(charCameraFill + cameraEyeGlint, 0.0) +
        max(charRim, 0.0);
  }
  float3 reflectionRadiance = reflection;
  if (metallic >= 0.2) {
    float3 physicalEnvironment = gi.rgb * 0.75 * gi.a;
    float metallicEnvWeight = smoothstep(0.1, 0.35, metallic) * 0.65;
    reflectionRadiance = max(reflection, physicalEnvironment);
    reflectionRadiance = lerp(
      reflection, reflectionRadiance, metallicEnvWeight);
  }
  float roughnessResponse =
      1.0 - smoothstep(0.18, 0.45, roughness);
  float3 reflectionContribution = reflectionRadiance * fresnel * horizon *
      lerp(roughnessResponse, 1.0, metallic) * specOcclusion;
  float3 color = directTotal + indirect + reflectionContribution;
  if (debugView == 7u) color = directTotal;
  if (debugView == 8u) {
    color = directTotal + indirect;
  }
  if (debugView == 9u) {
    color = directTotal + indirect + reflectionContribution;
  }
  color += emissiveAo.rgb;
  output[threadId.xy] = float4(color, 1.0);
}
`;
