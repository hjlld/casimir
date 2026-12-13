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

float2 CasimirEquirectangularUv(float3 direction) {
  return float2(
      atan2(direction.z, direction.x) / (2.0 * CasimirCompositePi) + 0.5,
      0.5 - asin(clamp(direction.y, -1.0, 1.0)) /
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
    uint environmentFlags = frame.Load(1052u);
    uint bgMapSrv = frame.Load(1116u);
    float3 backgroundColor = (environmentFlags & 4u) != 0u
        ? asfloat(frame.Load3(1040u))
        : float3(0.012, 0.020, 0.035);
    if (bgMapSrv != 0u) {
      const float4x4 inverseViewProjection = float4x4(
          asfloat(frame.Load4(64u)),
          asfloat(frame.Load4(80u)),
          asfloat(frame.Load4(96u)),
          asfloat(frame.Load4(112u)));
      float2 ndc = (float2(threadId.xy) + 0.5) /
          max(float2(screenSize), 1.0) * 2.0 - 1.0;
      ndc.y = -ndc.y;
      float4 farWorld = mul(float4(ndc, 1.0e-5, 1.0), inverseViewProjection);
      farWorld.xyz /= max(abs(farWorld.w), 1.0e-6);
      float3 rayDirection = normalize(
          farWorld.xyz - asfloat(frame.Load3(192u)));
      float backgroundIntensity =
          max(asfloat(frame.Load(1124u)), 0.0);
      if ((environmentFlags & 16u) != 0u) {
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
    output[threadId.xy] = float4(backgroundColor, 1.0);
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
    output[threadId.xy] = float4(albedo, 1.0);
    return;
  }
  float ndvRaw;
  normal = CasimirCompositeBendNormalTowardView(
      normal, viewDirection, ndvRaw);

  float3 f0 = lerp(0.04.xxx, albedo, metallic);
  float nDotV = max(dot(normal, viewDirection), 1.0e-4);
  const float ambientFill =
      clamp(asfloat(frame.Load(268u)), 0.0, 0.5);
  float3 fresnel = f0 + (max(
      float3(1.0 - roughness, 1.0 - roughness, 1.0 - roughness), f0) - f0) *
      pow(1.0 - nDotV, 5.0);
  float horizon = CasimirCompositeHorizon(
      normal, viewDirection, roughness, ao);
  float4 gi = giDenoised.Load(pixel);
  float4 reflectionSample = reflectionDenoised.Load(pixel);
  float3 reflection = reflectionSample.rgb;
  float reflectionMiss = reflectionSample.a >= 999.0 ? 1.0 : 0.0;
  float3 restirDirect =
      directDenoised.Load(pixel).rgb * albedo / CasimirCompositePi;
  uint renderFlags = frame.Load(1128u);
  bool rasterLightTier = (renderFlags & 8u) != 0u;
  float giAo = rasterLightTier ? 1.0 : gi.a;
  float contactAo = saturate(ao * giAo);
  float indirectAo = contactAo;
  float directContact = lerp(0.24, 1.0, contactAo);
  float specOcclusion = lerp(0.12, 1.0, giAo);
  float3 directTotal = (directValue.rgb + restirDirect) * directContact;
  float hemiT = saturate(normal.y * 0.5 + 0.5);
  float3 hemiEnv = lerp(
      float3(0.11, 0.09, 0.075),
      float3(0.16, 0.18, 0.21),
      hemiT);
  uint environmentFlags = frame.Load(1052u);
  float hemiIntensity = 1.0;
  if ((environmentFlags & 2u) != 0u) {
    hemiEnv = lerp(
        asfloat(frame.Load3(1016u)),
        asfloat(frame.Load3(1004u)),
        hemiT);
    hemiIntensity = max(asfloat(frame.Load(1028u)), 0.0);
  }
  float3 hemisphereAmbient =
      hemiEnv * ambientFill * hemiIntensity * 0.15 *
      (1.0 - metallic) * albedo * indirectAo;
  if ((environmentFlags & 1u) != 0u) {
    hemisphereAmbient += asfloat(frame.Load3(992u)) *
        (1.0 - metallic) * albedo * indirectAo / CasimirCompositePi;
  }
  float3 indirect =
      gi.rgb * (1.0 - metallic) * albedo * indirectAo + hemisphereAmbient;
  float3 reflectionRadiance = reflection;
  float3 clearcoatRadiance = 0.0;
  float3 legacyReflection = 0.0;
  uint legacyCombine = 0u;
  float legacyReflectivity = 0.0;
  bool legacyReflectionMaterial = false;
  bool hasPmremTable = false;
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
      float3 materialSpecular;
      if ((materialEnvFlags & 2u) != 0u) {
        uint dynamicMipTableSrv = (materialEnvFlags >> 16u) & 0xffffu;
        uint materialCubeSrv = materialEnvSrv;
        uint materialMip = (uint)round(saturate(materialLod) * 0.2);
        if (dynamicMipTableSrv != 0u) {
          ByteAddressBuffer dynamicMipTable = ResourceDescriptorHeap[
              NonUniformResourceIndex(dynamicMipTableSrv)];
          materialMip = min(
              (uint)round(saturate(roughness) * 8.0), 8u);
          materialCubeSrv = dynamicMipTable.Load(materialMip * 4u);
        }
        TextureCube<float4> materialCube = ResourceDescriptorHeap[
            NonUniformResourceIndex(materialCubeSrv)];
        materialSpecular = materialCube.SampleLevel(
            CasimirLinearClamp,
            CasimirCubeDirection(
                materialReflection, (materialEnvFlags & 32u) != 0u),
            dynamicMipTableSrv != 0u ? 0.0 : materialLod).rgb;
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
      materialSpecular *= envIntensity;
      clearcoatRadiance *= envIntensity;
      if (legacyReflectionMaterial) {
        legacyCombine = (materialEnvFlags >> 3u) & 3u;
        legacyReflectivity =
            (float)((materialEnvFlags >> 8u) & 255u) / 255.0;
        legacyReflection = materialSpecular;
      } else {
        indirect += materialSpecular * (1.0 - metallic) * albedo *
            indirectAo;
        reflectionRadiance = max(reflectionRadiance, materialSpecular);
      }
    }
  }
  uint envMapSrv = frame.Load(1112u);
  if (envMapSrv != 0u) {
    float envIntensity = max(asfloat(frame.Load(1120u)), 0.0);
    float3 reflectionDirection = reflect(-viewDirection, normal);
    float3 environmentSpecularDirection = normalize(
        lerp(reflectionDirection, normal, roughness * roughness));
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
        uint specularMip = min(
            (uint)round(saturate(roughness) * 5.0), 5u);
        uint clearcoatMip = min(
            (uint)round(saturate(clearcoatRoughness) * 5.0), 5u);
        prefilteredSrv = pmremTable.Load(specularMip * 4u);
        clearcoatSrv = pmremTable.Load(clearcoatMip * 4u);
        irradianceSrv = pmremTable.Load(24u);
      }
      TextureCube<float4> prefilteredCube = ResourceDescriptorHeap[
          NonUniformResourceIndex(prefilteredSrv)];
      environmentSpecular = prefilteredCube.SampleLevel(
          CasimirLinearClamp,
          CasimirCubeDirection(
              environmentSpecularDirection,
              (environmentFlags & 128u) != 0u),
          hasPmremTable ? 0.0 : roughness * 5.0).rgb * envIntensity;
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
    indirect += environmentDiffuse * (1.0 - metallic) * albedo *
        indirectAo;
    reflectionRadiance = lerp(
        max(reflectionRadiance, environmentSpecular),
        environmentSpecular,
        reflectionMiss);
    if (clearcoat > 0.01) {
      clearcoatRadiance = max(clearcoatRadiance, environmentClearcoat);
    }
  }
  if (metallic >= 0.2) {
    // reflectionRadiance already contains the material envMap and
    // scene.environment IBL terms accumulated above. Only add the GI term;
    // never replace the accumulated specular energy with the raw SSR buffer.
    float3 physicalEnvironment =
        reflectionRadiance + gi.rgb * 0.75 * gi.a;
    float metallicEnvWeight = smoothstep(0.1, 0.35, metallic) * 0.65;
    reflectionRadiance = lerp(
      reflectionRadiance, physicalEnvironment, metallicEnvWeight);
  }
  float roughnessResponse =
      1.0 - smoothstep(0.18, 0.45, roughness);
  float3 reflectionContribution = reflectionRadiance * fresnel * horizon *
      lerp(hasPmremTable ? 1.0 : roughnessResponse, 1.0, metallic) *
      specOcclusion;
  if (legacyReflectionMaterial) {
    // Legacy Lambert/Phong envMap uses Three.js envmap_fragment combine only.
    reflectionContribution = 0.0;
  }
  if (clearcoat > 0.01) {
    float clearcoatFresnel = 0.04 + 0.96 *
        pow(1.0 - nDotV, 5.0);
    float clearcoatResponse = hasPmremTable
        ? 1.0
        : 1.0 - smoothstep(0.08, 0.55, clearcoatRoughness);
    reflectionContribution += clearcoatRadiance * clearcoat *
        clearcoatFresnel * clearcoatResponse;
  }
  float3 color = directTotal + indirect + reflectionContribution;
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
    color = directTotal + indirect;
  }
  if (debugView == 9u) {
    color = directTotal + indirect + reflectionContribution;
  }
  if (debugView == 10u) color = indirect;
  if (debugView == 11u) color = hemisphereAmbient;
  if (debugView == 12u) {
    color = gi.rgb * (1.0 - metallic) * albedo * indirectAo;
  }
  color += emissiveAo.rgb;
  output[threadId.xy] = float4(color, 1.0);
}
`;
