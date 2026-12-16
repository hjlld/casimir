import { THREE_SKY_HLSL } from '../three_sky.mjs';

export const ATROUS_DENOISE_HLSL = String.raw`
${THREE_SKY_HLSL}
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
  Texture2D<float4> materialIndexTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(320u))];

  int2 center = int2(threadId.xy);
  float centerDepth = depthTexture.Load(int3(center, 0));
  float4 centerNormalRough = normalRoughness.Load(int3(center, 0));
  float4 centerMaterialValue = materialIndexTexture.Load(int3(center, 0));
  uint centerMaterialIndex =
      (uint)round(centerMaterialValue.z) |
      ((uint)round(centerMaterialValue.w) << 10u);
  float3 centerNormal = CasimirAtrousDecodeNormal(centerNormalRough.xy);
  float rawRoughness = centerNormalRough.z;
  float roughness = clamp(rawRoughness, 0.12, 1.0);
  float4 reflectionCenter = reflectionInput.Load(int3(center, 0));
  bool bypassReflectionBlur =
      rawRoughness < 0.08 && reflectionCenter.a > 0.0;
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
        float4 neighborMaterialValue =
            materialIndexTexture.Load(int3(giCoordinate, 0));
        uint neighborMaterialIndex =
            (uint)round(neighborMaterialValue.z) |
            ((uint)round(neighborMaterialValue.w) << 10u);
        float materialWeight =
            centerMaterialIndex == neighborMaterialIndex ? 1.0 : 0.0;
        float weight = depthWeight * normalWeight * spatialWeight *
            materialWeight;
        giAccumulated += giInput.Load(int3(giCoordinate, 0)).rgb * weight;
        giWeightSum += weight;
        directAccumulated +=
            directInput.Load(int3(giCoordinate, 0)).rgb * weight;
        directWeightSum += weight;
      }

      if (reflectionCenter.a > 0.0 && !bypassReflectionBlur) {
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
          float4 neighborMaterialValue =
              materialIndexTexture.Load(int3(reflectionCoordinate, 0));
          uint neighborMaterialIndex =
              (uint)round(neighborMaterialValue.z) |
              ((uint)round(neighborMaterialValue.w) << 10u);
          float materialWeight =
              centerMaterialIndex == neighborMaterialIndex ? 1.0 : 0.0;
          float weight =
              depthWeight * normalWeight * spatialWeight *
              roughnessWeight * materialWeight;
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
      : bypassReflectionBlur
        ? reflectionCenter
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
SamplerState CasimirLinearClamp : register(s0);
static const float CasimirCompositePi = 3.14159265359;
${THREE_SKY_HLSL}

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

float2 CasimirCompositeDfg(
    ByteAddressBuffer frame,
    float roughness,
    float nDotV) {
  uint dfgLutSrv = frame.Load(1252u);
  if (dfgLutSrv == 0u) return 0.0;
  Texture2D<float4> dfgLut = ResourceDescriptorHeap[
      NonUniformResourceIndex(dfgLutSrv)];
  return max(
      dfgLut.SampleLevel(
          CasimirLinearClamp,
          float2(saturate(roughness), saturate(nDotV)),
          0.0).rg,
      0.0);
}

float3 CasimirCompositeMultiscattering(
    float3 f0,
    float f90,
    float2 dfg) {
  float ess = max(dfg.x + dfg.y, 1.0e-4);
  float ems = max(1.0 - ess, 0.0);
  float3 fssEss = f0 * dfg.x + f90 * dfg.y;
  float3 favg = f0 + (1.0 - f0) * (1.0 / 21.0);
  float3 fms = fssEss * favg /
      max(1.0 - ems * favg, 1.0e-4);
  return fssEss + fms * ems;
}

float3 CasimirCompositeMultiBounceOcclusion(
    float visibility,
    float3 albedo) {
  float3 a = albedo * 2.0404 - 0.3324;
  float3 b = albedo * -4.7951 + 0.6417;
  float3 c = albedo * 2.7552 + 0.6903;
  return max(
      ((visibility * a + b) * visibility + c) * visibility,
      visibility);
}

float CasimirCompositeFrostbiteOcclusion(
    float nDotV,
    float roughness,
    float ambientOcclusion) {
  float horizon = saturate(nDotV + ambientOcclusion);
  float occlusion = pow(horizon, exp2(-16.0 * roughness - 1.0));
  return saturate(
      ambientOcclusion - occlusion + 1.0);
}

float2 CasimirEquirectangularUv(float3 direction) {
  return float2(
      atan2(direction.z, direction.x) / (2.0 * CasimirCompositePi) + 0.5,
      0.5 + asin(clamp(direction.y, -1.0, 1.0)) /
          CasimirCompositePi);
}

float3 CasimirCubeDirection(float3 direction, bool flipX) {
  // Three.js cube textures follow the OpenGL/WebGPU cube convention. Native
  // D3D12 TextureCube sampling needs the X axis converted at the lookup.
  return float3(flipX ? -direction.x : direction.x,
                direction.y, direction.z);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 screenSize = asuint(frame.Load2(224u));
  float4 tile = asfloat(frame.Load4(1360u));
  uint2 tileOrigin = uint2(max(tile.xy, 0.0));
  uint2 tileSize = tile.z > 0.0 && tile.w > 0.0
      ? uint2(tile.zw) : screenSize;
  if (threadId.x >= tileSize.x || threadId.y >= tileSize.y) return;
  uint2 pixelCoord = tileOrigin + threadId.xy;
  if (pixelCoord.x >= screenSize.x || pixelCoord.y >= screenSize.y) return;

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
  int3 pixel = int3(pixelCoord, 0);
  uint debugView = frame.Load(256u);
  float4 directValue = directLighting.Load(pixel);
  if (debugView >= 1u && debugView <= 6u) {
    output[pixelCoord] = directValue;
    return;
  }

  Texture2D<float> depthTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  if (depthTexture.Load(pixel) <= 0.0) {
    if ((frame.Load(1128u) & 128u) != 0u) return;
    uint environmentFlags = frame.Load(1052u);
    uint bgMapSrv = frame.Load(1116u);
    float bgBlurriness = saturate(asfloat(frame.Load(1392u)));
    uint backgroundPmremTableSrv = frame.Load(1396u);
    bool skyActive = (environmentFlags & 256u) != 0u;
    bool sceneColorBackground = (environmentFlags & 512u) != 0u;
    float3 backgroundColor = asfloat(frame.Load3(1040u));
    if (bgMapSrv != 0u || backgroundPmremTableSrv != 0u || skyActive) {
      const float4x4 inverseViewProjection = float4x4(
          asfloat(frame.Load4(64u)),
          asfloat(frame.Load4(80u)),
          asfloat(frame.Load4(96u)),
          asfloat(frame.Load4(112u)));
      float2 ndc = (float2(pixelCoord) + 0.5) /
          max(float2(screenSize), 1.0) * 2.0 - 1.0;
      ndc.y = -ndc.y;
      float4 farWorld = mul(float4(ndc, 1.0e-5, 1.0), inverseViewProjection);
      farWorld.xyz /= max(abs(farWorld.w), 1.0e-6);
      float3 rayDirection = normalize(
          farWorld.xyz - asfloat(frame.Load3(192u)));
      float backgroundIntensity =
          max(asfloat(frame.Load(1124u)), 0.0);
      if (bgBlurriness > 0.001 && backgroundPmremTableSrv != 0u) {
        ByteAddressBuffer backgroundPmremTable = ResourceDescriptorHeap[
            NonUniformResourceIndex(backgroundPmremTableSrv)];
        float backgroundMip = 5.0 * bgBlurriness *
            (2.0 - bgBlurriness);
        uint backgroundMipLow = min((uint)floor(backgroundMip), 5u);
        uint backgroundMipHigh = min(backgroundMipLow + 1u, 5u);
        float backgroundMipBlend = frac(backgroundMip);
        uint backgroundLowSrv =
            backgroundPmremTable.Load(backgroundMipLow * 4u);
        uint backgroundHighSrv =
            backgroundPmremTable.Load(backgroundMipHigh * 4u);
        TextureCube<float4> backgroundLow = ResourceDescriptorHeap[
            NonUniformResourceIndex(backgroundLowSrv)];
        TextureCube<float4> backgroundHigh = ResourceDescriptorHeap[
            NonUniformResourceIndex(backgroundHighSrv)];
        float3 backgroundDirection = CasimirCubeDirection(
            rayDirection, (environmentFlags & 64u) != 0u);
        backgroundColor = lerp(
            backgroundLow.SampleLevel(
                CasimirLinearClamp, backgroundDirection, 0.0).rgb,
            backgroundHigh.SampleLevel(
                CasimirLinearClamp, backgroundDirection, 0.0).rgb,
            backgroundMipBlend) * backgroundIntensity;
      } else if (skyActive) {
        backgroundColor = CasimirThreeSkyRadiance(
            rayDirection, CasimirLoadThreeSky(frame));
      } else if ((environmentFlags & 16u) != 0u) {
        TextureCube<float4> backgroundCube = ResourceDescriptorHeap[
            NonUniformResourceIndex(bgMapSrv)];
        backgroundColor = max(
            backgroundCube.SampleLevel(
                CasimirLinearClamp,
                CasimirCubeDirection(
                    rayDirection, (environmentFlags & 64u) != 0u),
                0.0).rgb *
                backgroundIntensity,
            0.0);
      } else {
        Texture2D<float4> backgroundTexture = ResourceDescriptorHeap[
            NonUniformResourceIndex(bgMapSrv)];
        backgroundColor = max(
            backgroundTexture.SampleLevel(
                CasimirLinearClamp,
                CasimirEquirectangularUv(rayDirection),
                0.0).rgb * backgroundIntensity,
            0.0);
      }
    }
    float backgroundAlpha =
        bgMapSrv != 0u || backgroundPmremTableSrv != 0u ||
        skyActive || sceneColorBackground
        ? 1.0
        : saturate(asfloat(frame.Load(1140u)));
    output[pixelCoord] = float4(backgroundColor, backgroundAlpha);
    return;
  }
  Texture2D<float4> rt0 = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(308u))];
  Texture2D<float4> rt1 = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];
  Texture2D<float4> rt2 = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(316u))];
  Texture2D<float4> rt3 = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(320u))];
  float4 material0 = rt0.Load(pixel);
  float4 normalRough = rt1.Load(pixel);
  float4 emissiveAo = rt2.Load(pixel);
  float4 motionMat = rt3.Load(pixel);
  float3 albedo = max(material0.rgb, 0.0);
  float metallic = saturate(material0.a);
  float roughness = clamp(normalRough.z, 0.12, 1.0);
  float ao = saturate(emissiveAo.a);
  float3 normal = CasimirCompositeDecodeNormal(normalRough.xy);
  float2 uv = (float2(threadId.xy) + 0.5) /
      max(float2(tileSize), 1.0);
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
  float3 legacyWorldNormal = normalize(normal);
  float encodedFeature = max(normalRough.w, 0.0);
  uint materialFeature = (uint)round(encodedFeature) & 0x1Fu;
  uint materialIndex =
      ((uint)round(max(motionMat.z, 0.0)) & 0x3FFu) |
      (((uint)round(max(motionMat.w, 0.0)) & 0x3FFu) << 10u);
  float clearcoat =
      (float)(((uint)round(encodedFeature) >> 5u) & 7u) / 7.0;
  float clearcoatRoughness =
      (float)(((uint)round(encodedFeature) >> 8u) & 7u) / 7.0;
  if ((materialFeature & 16u) != 0u) {
    // The G-Buffer evaluates UNLIT environment lighting while the exact
    // TEXCOORD5 material index is still available. Its feature byte does not
    // carry that index, so no material-table lookup is valid here.
    output[pixelCoord] = float4(albedo, 1.0);
    return;
  }
  float ndvRaw;
  normal = CasimirCompositeBendNormalTowardView(
      normal, viewDirection, ndvRaw);

  float3 f0 = lerp(0.04.xxx, albedo, metallic);
  float nDotV = max(dot(normal, viewDirection), 1.0e-4);
  uint phongExtSrv = frame.Load(1104u);
  if (phongExtSrv != 0u) {
    ByteAddressBuffer phongExt = ResourceDescriptorHeap[
        NonUniformResourceIndex(phongExtSrv)];
    uint phongExtOffset = materialIndex * 64u;
    uint phongExtFlags = phongExt.Load(phongExtOffset + 48u);
    if ((phongExtFlags & 0x80u) != 0u) {
      f0 = max(asfloat(phongExt.Load(
          phongExtOffset + 40u)), 0.0).xxx;
    }
  }
  uint envMapSrv = frame.Load(1112u);
  bool hasEnvironmentRadiance = envMapSrv != 0u;
  uint layer2Flags = frame.Load(1256u);
  bool layer2Rtao = (layer2Flags & (1u << 0u)) != 0u;
  bool layer2Gi = (layer2Flags & (1u << 1u)) != 0u;
  bool layer2Reflections = (layer2Flags & (1u << 2u)) != 0u;
  // DFG and the IBL multiple-scattering compensation only affect image
  // radiance when an environment source is actually present. The direct-light
  // path has its own DFG compensation in PBR_COMMON_HLSL.
  float3 totalScatDielectric = 0.0;
  float3 totalScattering = 0.0;
  float2 dfg = 0.0;
  if (hasEnvironmentRadiance || layer2Reflections) {
    dfg = CasimirCompositeDfg(frame, roughness, nDotV);
    totalScatDielectric = CasimirCompositeMultiscattering(
        0.04.xxx, 1.0, dfg);
    float3 totalScatMetallic = CasimirCompositeMultiscattering(
        albedo, 1.0, dfg);
    totalScattering = lerp(
        totalScatDielectric, totalScatMetallic, metallic);
  }
  float3 diffuseAlbedo = albedo * (1.0 - metallic);
  float diffuseOcclusion = CasimirCompositeMultiBounceOcclusion(
      layer2Rtao ? ao : 1.0, diffuseAlbedo);
  float specularAmbientOcclusion = layer2Rtao
      ? CasimirCompositeFrostbiteOcclusion(nDotV, roughness, ao)
      : 1.0;
  float3 specularColorBlended = lerp(0.04.xxx, albedo, metallic);
  float3 specularOcclusion = CasimirCompositeMultiBounceOcclusion(
      specularAmbientOcclusion, specularColorBlended);
  float4 gi = giDenoised.Load(pixel);
  float4 reflectionSample = reflectionDenoised.Load(pixel);
  float giCoverage = layer2Gi ? saturate(gi.a) : 0.0;
  float reflectionCoverage = layer2Reflections
      ? saturate(reflectionSample.a)
      : 0.0;
  uint renderFlags = frame.Load(1128u);
  float3 directTotal = directValue.rgb;
  float hemiT = saturate(normal.y * 0.5 + 0.5);
  uint environmentFlags = frame.Load(1052u);
  float3 hemisphereAmbient = 0.0;
  if ((environmentFlags & 2u) != 0u) {
    float3 hemiEnv = lerp(
        asfloat(frame.Load3(1016u)),
        asfloat(frame.Load3(1004u)),
        hemiT);
    float hemiIntensity = max(asfloat(frame.Load(1028u)), 0.0);
    hemisphereAmbient = hemiEnv * hemiIntensity;
  }
  if ((environmentFlags & 1u) != 0u) {
    hemisphereAmbient += asfloat(frame.Load3(992u));
  }
  hemisphereAmbient *= diffuseOcclusion;
  float3 environmentDiffuseRadiance = 0.0;
  float3 environmentSpecularRadiance = 0.0;
  float3 clearcoatRadiance = 0.0;
  float3 legacyReflection = 0.0;
  uint legacyCombine = 0u;
  float legacyReflectivity = 0.0;
  bool legacyReflectionMaterial = false;
  bool hasPmremTable = false;
  bool hasMaterialEnvMap = false;
  uint materialExtSrv = frame.Load(1104u);
  if (materialExtSrv != 0u) {
    ByteAddressBuffer materialExt = ResourceDescriptorHeap[
        NonUniformResourceIndex(materialExtSrv)];
    uint materialEnvSrv = materialExt.Load(
        materialIndex * 64u + 52u);
    uint materialEnvFlags = materialExt.Load(
        materialIndex * 64u + 56u);
    uint materialExtFlags = materialExt.Load(
        materialIndex * 64u + 48u);
    if ((materialEnvFlags & 1u) != 0u && materialEnvSrv != 0u) {
      hasMaterialEnvMap = true;
      const bool needsLateScattering = !hasEnvironmentRadiance;
      hasEnvironmentRadiance = true;
      if (needsLateScattering) {
        dfg = CasimirCompositeDfg(frame, roughness, nDotV);
        totalScatDielectric = CasimirCompositeMultiscattering(
            0.04.xxx, 1.0, dfg);
        float3 totalScatMetallic = CasimirCompositeMultiscattering(
            albedo, 1.0, dfg);
        totalScattering = lerp(
            totalScatDielectric, totalScatMetallic, metallic);
      }
      float envIntensity = max(asfloat(frame.Load(1120u)), 0.0);
      float3 materialReflection = reflect(
          -viewDirection, legacyWorldNormal);
      if ((materialEnvFlags & 4u) != 0u) {
        float refractionRatio = clamp(
            asfloat(materialExt.Load(materialIndex * 64u + 44u)),
            0.01,
            0.99);
        materialReflection = refract(
            -viewDirection, legacyWorldNormal, refractionRatio);
      }
      // Lambert/Phong envMap is evaluated as Three.js' sharp legacy
      // reflection and must not inherit the PBR roughness response.
      legacyReflectionMaterial =
          (materialExtFlags & 0xC0u) != 0u;
      float materialLod =
          legacyReflectionMaterial || (materialEnvFlags & 64u) != 0u
              ? 0.0
              : roughness * roughness * 5.0;
      float3 materialSpecular = 0.0;
      if ((materialEnvFlags & 2u) != 0u) {
        uint dynamicMipTableSrv = (materialEnvFlags >> 16u) & 0xffffu;
        uint materialCubeSrv = materialEnvSrv;
        if (dynamicMipTableSrv != 0u) {
          ByteAddressBuffer dynamicMipTable = ResourceDescriptorHeap[
              NonUniformResourceIndex(dynamicMipTableSrv)];
          float dynLod =
              saturate(roughness) * saturate(roughness) * 5.0;
          uint mipLow = min((uint)floor(dynLod), 8u);
          uint mipHigh = min(mipLow + 1u, 8u);
          uint lowSrv = dynamicMipTable.Load(mipLow * 4u);
          uint highSrv = dynamicMipTable.Load(mipHigh * 4u);
          TextureCube<float4> lowCube = ResourceDescriptorHeap[
              NonUniformResourceIndex(lowSrv)];
          TextureCube<float4> highCube = ResourceDescriptorHeap[
              NonUniformResourceIndex(highSrv)];
          float3 materialDirection = CasimirCubeDirection(
              materialReflection, (materialEnvFlags & 32u) != 0u);
          materialSpecular = lerp(
              lowCube.SampleLevel(
                  CasimirLinearClamp, materialDirection, 0.0).rgb,
              highCube.SampleLevel(
                  CasimirLinearClamp, materialDirection, 0.0).rgb,
              frac(dynLod));
        } else {
          TextureCube<float4> materialCube = ResourceDescriptorHeap[
              NonUniformResourceIndex(materialCubeSrv)];
          materialSpecular = materialCube.SampleLevel(
              CasimirLinearClamp,
              CasimirCubeDirection(
                  materialReflection, (materialEnvFlags & 32u) != 0u),
              materialLod).rgb;
        }
        if (clearcoat > 0.01) {
          uint clearcoatCubeSrv = materialCubeSrv;
          if (dynamicMipTableSrv != 0u) {
            ByteAddressBuffer dynamicMipTable = ResourceDescriptorHeap[
                NonUniformResourceIndex(dynamicMipTableSrv)];
            uint clearcoatMip = min(
                (uint)round(saturate(clearcoatRoughness) * 8.0), 8u);
            clearcoatCubeSrv = dynamicMipTable.Load(clearcoatMip * 4u);
          }
          TextureCube<float4> clearcoatCube = ResourceDescriptorHeap[
              NonUniformResourceIndex(clearcoatCubeSrv)];
          clearcoatRadiance = clearcoatCube.SampleLevel(
              CasimirLinearClamp,
              CasimirCubeDirection(
                  materialReflection, (materialEnvFlags & 32u) != 0u),
              dynamicMipTableSrv != 0u
                  ? 0.0
                  : clearcoatRoughness * 5.0).rgb;
        }
      } else {
        Texture2D<float4> materialEquirect = ResourceDescriptorHeap[
            NonUniformResourceIndex(materialEnvSrv)];
        materialSpecular = materialEquirect.SampleLevel(
            CasimirLinearClamp,
            CasimirEquirectangularUv(materialReflection),
            materialLod).rgb;
        if (clearcoat > 0.01) {
          clearcoatRadiance = materialEquirect.SampleLevel(
              CasimirLinearClamp,
              CasimirEquirectangularUv(materialReflection),
              clearcoatRoughness * 5.0).rgb;
        }
      }
      float materialEnvIntensity = (materialExtFlags & 0xC0u) != 0u
          ? 1.0
          : ((materialEnvFlags >> 8u) & 255u) * (2.0 / 255.0);
      materialSpecular *= envIntensity * materialEnvIntensity;
      clearcoatRadiance *= envIntensity * materialEnvIntensity;
      if (legacyReflectionMaterial) {
        legacyCombine = (materialEnvFlags >> 3u) & 3u;
        legacyReflectivity =
            (float)((materialEnvFlags >> 8u) & 255u) / 255.0;
        legacyReflection = materialSpecular;
      } else {
        environmentSpecularRadiance =
            max(environmentSpecularRadiance, materialSpecular);
        environmentDiffuseRadiance =
            max(environmentDiffuseRadiance, materialSpecular);
      }
    }
  }
  if (envMapSrv != 0u && !hasMaterialEnvMap) {
    float envIntensity = max(asfloat(frame.Load(1120u)), 0.0);
    float3 reflectionDirection = reflect(-viewDirection, normal);
    float3 environmentSpecularDirection = normalize(
        lerp(
            reflectionDirection,
            normal,
            pow(roughness, 4.0)));
    float3 environmentSpecular;
    float3 environmentDiffuse;
    float3 environmentClearcoat = 0.0;
    uint environmentPmremTableSrv = frame.Load(1144u);
    uint environmentPmremFlags = frame.Load(1148u);
    if ((environmentFlags & 32u) != 0u) {
      TextureCube<float4> environmentCube = ResourceDescriptorHeap[
          NonUniformResourceIndex(envMapSrv)];
      hasPmremTable = environmentPmremTableSrv != 0u;
      ByteAddressBuffer pmremTable = ResourceDescriptorHeap[
          NonUniformResourceIndex(environmentPmremTableSrv)];
      uint prefilteredSrv = envMapSrv;
      uint irradianceSrv = envMapSrv;
      uint clearcoatSrv = envMapSrv;
      if (hasPmremTable) {
        const float maxPmremLod = 5.0;
        float specularMip = maxPmremLod * saturate(roughness) *
            (2.0 - saturate(roughness));
        uint specularMipLow = min((uint)floor(specularMip), 5u);
        uint specularMipHigh = min(specularMipLow + 1u, 5u);
        float specularMipBlend = frac(specularMip);
        uint clearcoatMip = min(
            (uint)round(saturate(clearcoatRoughness) * 5.0), 5u);
        prefilteredSrv = pmremTable.Load(specularMipLow * 4u);
        uint prefilteredHighSrv = pmremTable.Load(specularMipHigh * 4u);
        clearcoatSrv = pmremTable.Load(clearcoatMip * 4u);
        irradianceSrv = pmremTable.Load(24u);
        TextureCube<float4> prefilteredLowCube = ResourceDescriptorHeap[
            NonUniformResourceIndex(prefilteredSrv)];
        TextureCube<float4> prefilteredHighCube = ResourceDescriptorHeap[
            NonUniformResourceIndex(prefilteredHighSrv)];
        float3 lowSpecular = prefilteredLowCube.SampleLevel(
            CasimirLinearClamp,
            CasimirCubeDirection(
                environmentSpecularDirection,
                (environmentFlags & 128u) != 0u),
            0.0).rgb;
        float3 highSpecular = prefilteredHighCube.SampleLevel(
            CasimirLinearClamp,
            CasimirCubeDirection(
                environmentSpecularDirection,
                (environmentFlags & 128u) != 0u),
            0.0).rgb;
        environmentSpecular =
            lerp(lowSpecular, highSpecular, specularMipBlend) *
            envIntensity;
      } else {
        TextureCube<float4> prefilteredCube = ResourceDescriptorHeap[
            NonUniformResourceIndex(prefilteredSrv)];
        environmentSpecular = prefilteredCube.SampleLevel(
            CasimirLinearClamp,
            CasimirCubeDirection(
                environmentSpecularDirection,
                (environmentFlags & 128u) != 0u),
            roughness * 5.0).rgb * envIntensity;
      }
      if (hasPmremTable) {
        TextureCube<float4> irradianceCube = ResourceDescriptorHeap[
            NonUniformResourceIndex(irradianceSrv)];
        environmentDiffuse = irradianceCube.SampleLevel(
            CasimirLinearClamp,
            CasimirCubeDirection(
                normal, (environmentFlags & 128u) != 0u),
            0.0).rgb * envIntensity;
      } else {
        environmentDiffuse = environmentCube.SampleLevel(
            CasimirLinearClamp,
            CasimirCubeDirection(normal, (environmentFlags & 128u) != 0u),
            5.0).rgb * envIntensity;
      }
      environmentClearcoat = environmentCube.SampleLevel(
          CasimirLinearClamp,
          CasimirCubeDirection(
              reflectionDirection, (environmentFlags & 128u) != 0u),
          clearcoatRoughness * 5.0).rgb * envIntensity;
      if (hasPmremTable) {
        TextureCube<float4> clearcoatCube = ResourceDescriptorHeap[
            NonUniformResourceIndex(clearcoatSrv)];
        environmentClearcoat = clearcoatCube.SampleLevel(
            CasimirLinearClamp,
            CasimirCubeDirection(
                reflectionDirection, (environmentFlags & 128u) != 0u),
            0.0).rgb * envIntensity;
      }
    } else {
      Texture2D<float4> environmentTexture = ResourceDescriptorHeap[
          NonUniformResourceIndex(envMapSrv)];
      environmentSpecular = environmentTexture.SampleLevel(
          CasimirLinearClamp,
          CasimirEquirectangularUv(environmentSpecularDirection),
          roughness * 5.0).rgb * envIntensity;
      environmentDiffuse = environmentTexture.SampleLevel(
          CasimirLinearClamp,
          CasimirEquirectangularUv(normal),
          5.0).rgb * envIntensity;
      environmentClearcoat = environmentTexture.SampleLevel(
          CasimirLinearClamp,
          CasimirEquirectangularUv(reflectionDirection),
          clearcoatRoughness * 5.0).rgb * envIntensity;
    }
    environmentDiffuseRadiance = environmentDiffuse;
    environmentSpecularRadiance = environmentSpecular;
    if (clearcoat > 0.01) {
      clearcoatRadiance = max(clearcoatRadiance, environmentClearcoat);
    }
  }
  float3 iblDiffuse = environmentDiffuseRadiance;
  if (layer2Gi) {
    iblDiffuse = iblDiffuse * (1.0 - giCoverage) + gi.rgb;
  }
  float3 diffuseIrradiance =
      hemisphereAmbient / CasimirCompositePi +
      iblDiffuse * diffuseOcclusion;
  float3 indirectDiffuse = diffuseIrradiance * diffuseAlbedo *
      (1.0 - totalScatDielectric);
  float3 specRadiance = environmentSpecularRadiance;
  if (layer2Reflections) {
    specRadiance =
        specRadiance * (1.0 - reflectionCoverage) +
        reflectionSample.rgb;
  }
  float3 indirectSpecular = specRadiance * totalScattering *
      specularOcclusion;
  float3 reflectionContribution = legacyReflectionMaterial
      ? 0.0
      : indirectSpecular;
  float3 color = directTotal + indirectDiffuse + reflectionContribution;
  if (clearcoat > 0.01 && hasEnvironmentRadiance) {
    float2 clearcoatDfg = CasimirCompositeDfg(
        frame, clearcoatRoughness, nDotV);
    float clearcoatEnv =
        0.04 * clearcoatDfg.x + clearcoatDfg.y;
    float clearcoatFresnel = 0.04 + 0.96 *
        pow(1.0 - nDotV, 5.0);
    color = color * (1.0 - clearcoat * clearcoatFresnel) +
        clearcoatRadiance * clearcoatEnv * clearcoat;
  }
  if (legacyReflectivity > 0.0) {
    float legacyWeight = saturate(legacyReflectivity);
    if (legacyCombine < 1u) {
      color = lerp(color, color * legacyReflection, legacyWeight);
    } else if (legacyCombine < 2u) {
      color = lerp(color, legacyReflection, legacyWeight);
    } else {
      color += legacyReflection * legacyWeight;
    }
  }
  if (debugView == 7u) color = directTotal;
  if (debugView == 8u) {
    color = directTotal + indirectDiffuse;
  }
  if (debugView == 9u) {
    color = directTotal + indirectDiffuse + reflectionContribution;
  }
  if (debugView == 10u) color = indirectDiffuse;
  if (debugView == 11u) color = hemisphereAmbient;
  if (debugView == 12u) {
    color = layer2Gi
        ? gi.rgb * diffuseAlbedo * (1.0 - totalScatDielectric)
        : 0.0;
  }
  color += emissiveAo.rgb;
  output[pixelCoord] = float4(color, 1.0);
}
`;
