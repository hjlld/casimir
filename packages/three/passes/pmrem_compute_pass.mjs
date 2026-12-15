import { THREE_SKY_HLSL } from '../three_sky.mjs';

export const PMREM_CUBE_FACE_COUNT = 6;
export const PMREM_ROUGHNESS_LODS = Object.freeze([0, 0.2, 0.4, 0.6, 0.8, 1]);

export const PMREM_HLSL = String.raw`
cbuffer CasimirPmremParams : register(b0) {
  uint4 gParams[16];
};
SamplerState CasimirPmremLinearClamp : register(s0);

static const float CasimirPmremPi = 3.14159265359;
groupshared float3 CasimirPmremLds[6][8][8];
${THREE_SKY_HLSL}

float2 CasimirPmremFaceUv(uint face, float3 direction) {
  float2 uv;
  if (face == 0u) {
    uv = float2(-direction.z, -direction.y) / abs(direction.x);
  } else if (face == 1u) {
    uv = float2(direction.z, -direction.y) / abs(direction.x);
  } else if (face == 2u) {
    uv = float2(direction.x, direction.z) / abs(direction.y);
  } else if (face == 3u) {
    uv = float2(direction.x, -direction.z) / abs(direction.y);
  } else if (face == 4u) {
    uv = float2(direction.x, -direction.y) / abs(direction.z);
  } else {
    uv = float2(-direction.x, -direction.y) / abs(direction.z);
  }
  return saturate(uv * 0.5 + 0.5);
}

float3 CasimirPmremFaceDirection(uint face, float2 uv) {
  float2 st = uv * 2.0 - 1.0;
  if (face == 0u) return normalize(float3(1.0, -st.y, -st.x));
  if (face == 1u) return normalize(float3(-1.0, -st.y, st.x));
  if (face == 2u) return normalize(float3(st.x, 1.0, st.y));
  if (face == 3u) return normalize(float3(st.x, -1.0, -st.y));
  if (face == 4u) return normalize(float3(st.x, -st.y, 1.0));
  return normalize(float3(-st.x, -st.y, -1.0));
}

float2 CasimirPmremEquirectUv(float3 direction) {
  return float2(
      atan2(direction.z, direction.x) / (2.0 * CasimirPmremPi) + 0.5,
      0.5 + asin(clamp(direction.y, -1.0, 1.0)) / CasimirPmremPi);
}

float3 CasimirPmremCubeLookup(
    TextureCube<float4> source,
    float3 direction,
    float mip,
    bool flipX) {
  return source.SampleLevel(
      CasimirPmremLinearClamp,
      float3(flipX ? -direction.x : direction.x, direction.y, direction.z),
      mip).rgb;
}

float3 CasimirPmremLdsLookup(float3 direction) {
  float3 d = normalize(direction);
  float3 a = abs(d);
  uint face;
  float2 uv;
  if (a.x >= a.y && a.x >= a.z) {
    if (d.x >= 0.0) {
      face = 0u;
      uv = float2(-d.z, -d.y) / max(a.x, 1.0e-6);
    } else {
      face = 1u;
      uv = float2(d.z, -d.y) / max(a.x, 1.0e-6);
    }
  } else if (a.y >= a.z) {
    if (d.y >= 0.0) {
      face = 2u;
      uv = float2(d.x, d.z) / max(a.y, 1.0e-6);
    } else {
      face = 3u;
      uv = float2(d.x, -d.z) / max(a.y, 1.0e-6);
    }
  } else {
    if (d.z >= 0.0) {
      face = 4u;
      uv = float2(d.x, -d.y) / max(a.z, 1.0e-6);
    } else {
      face = 5u;
      uv = float2(-d.x, -d.y) / max(a.z, 1.0e-6);
    }
  }
  uint x = min((uint)floor(saturate(uv.x * 0.5 + 0.5) * 8.0), 7u);
  uint y = min((uint)floor(saturate(uv.y * 0.5 + 0.5) * 8.0), 7u);
  return CasimirPmremLds[face][y][x];
}

float CasimirPmremRadicalInverse(uint bits) {
  bits = (bits << 16u) | (bits >> 16u);
  bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);
  bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);
  bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);
  bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);
  return float(bits) * 2.3283064365386963e-10;
}

float2 CasimirPmremHammersley(uint index, uint count) {
  return float2(float(index) / float(count),
                CasimirPmremRadicalInverse(index));
}

float3 CasimirPmremTangentBasis(float3 normal, out float3 tangent,
                               out float3 bitangent) {
  float3 up = abs(normal.z) < 0.999
      ? float3(0.0, 0.0, 1.0)
      : float3(1.0, 0.0, 0.0);
  tangent = normalize(cross(up, normal));
  bitangent = cross(normal, tangent);
  return normal;
}

float3 CasimirPmremImportanceSampleGgx(
    float2 xi,
    float3 normal,
    float roughness) {
  float alpha = roughness * roughness;
  float phi = 2.0 * CasimirPmremPi * xi.x;
  float cosTheta = sqrt((1.0 - xi.y) /
      max(1.0 + (alpha * alpha - 1.0) * xi.y, 1.0e-6));
  float sinTheta = sqrt(max(1.0 - cosTheta * cosTheta, 0.0));
  float3 tangent;
  float3 bitangent;
  CasimirPmremTangentBasis(normal, tangent, bitangent);
  return normalize(
      tangent * (cos(phi) * sinTheta) +
      bitangent * (sin(phi) * sinTheta) +
      normal * cosTheta);
}

[numthreads(8, 8, 1)]
void PMREM_EQUIRECT_TO_CUBE_CS(uint3 threadId : SV_DispatchThreadID) {
  const uint faceSize = gParams[0].x;
  const uint destinationMip = gParams[0].y;
  const uint sourceMip = gParams[0].w;
  if (threadId.x >= faceSize || threadId.y >= faceSize ||
      threadId.z >= 6u) {
    return;
  }
  Texture2D<float4> equirect =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].x)];
  RWTexture2DArray<float4> destination =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].y)];
  const float2 uv =
      (float2(threadId.xy) + 0.5) / max(float(faceSize), 1.0);
  const float3 direction = CasimirPmremFaceDirection(threadId.z, uv);
  const float lod = destinationMip == 0u
      ? float(sourceMip)
      : float(sourceMip) + max(float(destinationMip) - 1.0, 0.0);
  destination[threadId] = float4(
      equirect.SampleLevel(
          CasimirPmremLinearClamp,
          CasimirPmremEquirectUv(direction),
          lod).rgb,
      1.0);
}

[numthreads(8, 8, 1)]
void PMREM_SKY_TO_CUBE_CS(uint3 threadId : SV_DispatchThreadID) {
  const uint faceSize = gParams[0].x;
  if (threadId.x >= faceSize || threadId.y >= faceSize ||
      threadId.z >= 6u) {
    return;
  }
  RWTexture2DArray<float4> destination =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].y)];
  const float2 uv =
      (float2(threadId.xy) + 0.5) / max(float(faceSize), 1.0);
  const float3 direction = CasimirPmremFaceDirection(threadId.z, uv);
  const float4 sunTurbidity = asfloat(gParams[2]);
  const float4 rayleighMie = asfloat(gParams[3]);
  const float4 upDirectional = asfloat(gParams[4]);
  const float4 mieColorShowSun = asfloat(gParams[5]);
  const float4 mieAlbedoAbsorptionScale = asfloat(gParams[6]);
  const float4 absorptionColor = asfloat(gParams[7]);
  CasimirThreeSkyParams sky;
  sky.sunDirection = normalize(sunTurbidity.xyz);
  sky.turbidity = max(sunTurbidity.w, 0.0);
  sky.rayleigh = max(rayleighMie.xyz, 0.0);
  sky.mieCoefficient = max(rayleighMie.w, 0.0);
  sky.up = normalize(upDirectional.xyz);
  sky.mieDirectionalG = clamp(upDirectional.w, -0.99, 0.99);
  sky.showSunDisc = saturate(mieColorShowSun.w);
  sky.mieColor = max(mieColorShowSun.xyz, 0.0);
  sky.mieAlbedo = max(
      mieAlbedoAbsorptionScale.xyz, float3(0.0, 0.0, 0.0));
  sky.absorptionScale = max(mieAlbedoAbsorptionScale.w, 0.0);
  sky.absorptionColor = max(absorptionColor.xyz, 0.0);
  destination[threadId] = float4(
      CasimirThreeSkyRadiance(direction, sky), 1.0);
}

bool CasimirPmremRayBoxHit(
    float3 direction,
    float3 center,
    float3 halfExtent,
    out float tHit) {
  float3 safeDirection = float3(
      abs(direction.x) < 1.0e-8
          ? (direction.x < 0.0 ? -1.0e-8 : 1.0e-8)
          : direction.x,
      abs(direction.y) < 1.0e-8
          ? (direction.y < 0.0 ? -1.0e-8 : 1.0e-8)
          : direction.y,
      abs(direction.z) < 1.0e-8
          ? (direction.z < 0.0 ? -1.0e-8 : 1.0e-8)
          : direction.z);
  float3 inverseDirection = 1.0 / safeDirection;
  float3 t0 = (center - halfExtent) * inverseDirection;
  float3 t1 = (center + halfExtent) * inverseDirection;
  float3 tNear = min(t0, t1);
  float3 tFar = max(t0, t1);
  float tEnter = max(max(tNear.x, tNear.y), tNear.z);
  float tExit = min(min(tFar.x, tFar.y), tFar.z);
  if (tEnter > tExit || tExit <= 0.0) return false;
  tHit = tEnter > 0.0 ? tEnter : tExit;
  return true;
}

float CasimirPmremRoomExit(float direction, float center, float halfExtent) {
  if (abs(direction) < 1.0e-8) return 1.0e20;
  return (direction > 0.0 ? center + halfExtent : center - halfExtent) /
      direction;
}

float3 CasimirPmremRoomEnvironment(float3 direction) {
  direction = normalize(direction);
  const float3 roomCenter = float3(-0.757, 9.719, 0.717);
  const float3 roomHalfExtent = float3(15.8565, 14.1525, 14.2955);
  float3 exitDistance = float3(
      CasimirPmremRoomExit(direction.x, roomCenter.x, roomHalfExtent.x),
      CasimirPmremRoomExit(direction.y, roomCenter.y, roomHalfExtent.y),
      CasimirPmremRoomExit(direction.z, roomCenter.z, roomHalfExtent.z));
  float tRoom = min(min(exitDistance.x, exitDistance.y), exitDistance.z);
  float3 hitPosition = direction * tRoom;
  float3 wallNormal = float3(0.0, 0.0, 0.0);
  if (tRoom == exitDistance.x) {
    wallNormal.x = hitPosition.x > roomCenter.x ? -1.0 : 1.0;
  } else if (tRoom == exitDistance.y) {
    wallNormal.y = hitPosition.y > roomCenter.y ? -1.0 : 1.0;
  } else {
    wallNormal.z = hitPosition.z > roomCenter.z ? -1.0 : 1.0;
  }

  const float3 lightPosition = float3(0.418, 12.699, 0.300);
  float3 toLight = lightPosition - hitPosition;
  float lightDistance = max(length(toLight), 1.0e-4);
  float3 lightDirection = toLight / lightDistance;
  float rangeRatio = lightDistance / 28.0;
  float window = saturate(1.0 - pow(rangeRatio, 4.0));
  float attenuation =
      (window * window) / max(lightDistance * lightDistance, 0.01);
  float wallRadiance =
      900.0 * attenuation *
      saturate(dot(wallNormal, lightDirection)) / CasimirPmremPi;
  float3 color = float3(wallRadiance, wallRadiance, wallRadiance);

  float closestHit = tRoom;
  float boxHit;
  if (CasimirPmremRayBoxHit(
          direction,
          float3(-16.116, 10.870, 8.208),
          float3(0.05, 1.214, 1.3695),
          boxHit) &&
      boxHit > 0.0 && boxHit < closestHit) {
    closestHit = boxHit;
    color = float3(50.0, 50.0, 50.0);
  }
  if (CasimirPmremRayBoxHit(
          direction,
          float3(-16.109, 14.521, -8.207),
          float3(0.05, 1.2125, 1.3755),
          boxHit) &&
      boxHit > 0.0 && boxHit < closestHit) {
    closestHit = boxHit;
    color = float3(50.0, 50.0, 50.0);
  }
  if (CasimirPmremRayBoxHit(
          direction,
          float3(14.904, 8.698, -1.832),
          float3(0.075, 2.1325, 3.1655),
          boxHit) &&
      boxHit > 0.0 && boxHit < closestHit) {
    closestHit = boxHit;
    color = float3(17.0, 17.0, 17.0);
  }
  if (CasimirPmremRayBoxHit(
          direction,
          float3(-0.462, 5.390, 14.520),
          float3(2.19, 2.7205, 0.044),
          boxHit) &&
      boxHit > 0.0 && boxHit < closestHit) {
    closestHit = boxHit;
    color = float3(43.0, 43.0, 43.0);
  }
  if (CasimirPmremRayBoxHit(
          direction,
          float3(3.235, 7.986, -12.541),
          float3(1.25, 1.0, 0.05),
          boxHit) &&
      boxHit > 0.0 && boxHit < closestHit) {
    closestHit = boxHit;
    color = float3(20.0, 20.0, 20.0);
  }
  if (CasimirPmremRayBoxHit(
          direction,
          float3(0.0, 16.5, 0.0),
          float3(0.5, 0.05, 0.5),
          boxHit) &&
      boxHit > 0.0 && boxHit < closestHit) {
    closestHit = boxHit;
    color = float3(100.0, 100.0, 100.0);
  }
  return color;
}

[numthreads(8, 8, 1)]
void PMREM_ROOM_ENV_TO_CUBE_CS(uint3 threadId : SV_DispatchThreadID) {
  const uint faceSize = gParams[0].x;
  if (threadId.x >= faceSize || threadId.y >= faceSize ||
      threadId.z >= 6u) {
    return;
  }
  RWTexture2DArray<float4> destination =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].y)];
  const float2 uv =
      (float2(threadId.xy) + 0.5) / max(float(faceSize), 1.0);
  const float3 direction = CasimirPmremFaceDirection(threadId.z, uv);
  destination[threadId] = float4(
      CasimirPmremRoomEnvironment(direction), 1.0);
}

[numthreads(8, 8, 1)]
void PMREM_GGX_PREFILTER_CS(
    uint3 threadId : SV_DispatchThreadID,
    uint3 groupThreadId : SV_GroupThreadID) {
  const uint faceSize = gParams[0].x;
  const uint destinationMip = gParams[0].y;
  const uint sampleCount = max(gParams[0].z, 1u);
  const uint sourceMip = gParams[0].w;
  const bool flipX = (gParams[1].z & 1u) != 0u;
  TextureCube<float4> source =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].x)];
  RWTexture2DArray<float4> destination =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].y)];
  for (uint face = 0u; face < 6u; ++face) {
    const float2 ldsUv = (float2(groupThreadId.xy) + 0.5) / 8.0;
    CasimirPmremLds[face][groupThreadId.y][groupThreadId.x] =
        CasimirPmremCubeLookup(
            source,
            CasimirPmremFaceDirection(face, ldsUv),
            float(sourceMip),
            flipX);
  }
  GroupMemoryBarrierWithGroupSync();
  if (threadId.x >= faceSize || threadId.y >= faceSize ||
      threadId.z >= 6u) {
    return;
  }
  const float2 uv =
      (float2(threadId.xy) + 0.5) / max(float(faceSize), 1.0);
  const float3 normal = CasimirPmremFaceDirection(threadId.z, uv);
  const float roughness = min(float(destinationMip) * 0.2, 1.0);
  if (destinationMip == 0u) {
    destination[threadId] = float4(
        CasimirPmremCubeLookup(source, normal, float(sourceMip), flipX),
        1.0);
    return;
  }
  if (destinationMip >= 3u) {
    const float alpha = roughness * roughness;
    const float alpha2 = alpha * alpha;
    float3 roughAccumulated = 0.0;
    float roughWeightSum = 0.0;
    for (uint face = 0u; face < 3u; ++face) {
      for (uint y = 0u; y < 8u; ++y) {
        for (uint x = 0u; x < 8u; ++x) {
          float2 faceUv =
              (float2(x, y) + 0.5) * (2.0 / 8.0) - 1.0;
          float3 texelDirection =
              face == 0u
                  ? float3(1.0, faceUv)
                  : (face == 1u
                      ? float3(faceUv.x, 1.0, faceUv.y)
                      : float3(faceUv, 1.0));
          float invDistance = rsqrt(dot(faceUv, faceUv) + 1.0);
          float nDotL = dot(normal, texelDirection);
          if (nDotL < 0.0) texelDirection = -texelDirection;
          nDotL = abs(nDotL) * invDistance;
          float d = alpha2 + 1.0 +
              (alpha2 - 1.0) * nDotL;
          float weight = nDotL * invDistance * invDistance *
              invDistance / max(d * d, 1.0e-6);
          roughAccumulated +=
              CasimirPmremLdsLookup(texelDirection) * weight;
          roughWeightSum += weight;
        }
      }
    }
    destination[threadId] = float4(
        roughAccumulated / max(roughWeightSum, 1.0e-6),
        1.0);
    return;
  }
  float3 accumulated = 0.0;
  float weightSum = 0.0;
  for (uint sampleIndex = 0u; sampleIndex < sampleCount; ++sampleIndex) {
    const float3 halfway = CasimirPmremImportanceSampleGgx(
        CasimirPmremHammersley(sampleIndex, sampleCount),
        normal,
        roughness);
    const float3 lightDirection =
        normalize(2.0 * dot(normal, halfway) * halfway - normal);
    const float nDotL = saturate(dot(normal, lightDirection));
    if (nDotL <= 0.0) continue;
    accumulated += CasimirPmremCubeLookup(
        source,
        lightDirection,
        float(sourceMip),
        flipX) * nDotL;
    weightSum += nDotL;
  }
  destination[threadId] = float4(
      accumulated / max(weightSum, 1.0e-5),
      1.0);
}

[numthreads(8, 8, 1)]
void PMREM_IRRADIANCE_CS(
    uint3 threadId : SV_DispatchThreadID,
    uint3 groupThreadId : SV_GroupThreadID) {
  const uint faceSize = gParams[0].x;
  const uint sampleCount = max(gParams[0].z, 1u);
  const uint sourceMip = gParams[0].w;
  const bool flipX = (gParams[1].z & 1u) != 0u;
  TextureCube<float4> source =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].x)];
  RWTexture2DArray<float4> destination =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].y)];
  for (uint face = 0u; face < 6u; ++face) {
    const float2 ldsUv = (float2(groupThreadId.xy) + 0.5) / 8.0;
    CasimirPmremLds[face][groupThreadId.y][groupThreadId.x] =
        CasimirPmremCubeLookup(
            source,
            CasimirPmremFaceDirection(face, ldsUv),
            0.0,
            flipX);
  }
  GroupMemoryBarrierWithGroupSync();
  if (threadId.x >= faceSize || threadId.y >= faceSize ||
      threadId.z >= 6u) {
    return;
  }
  const float2 uv =
      (float2(threadId.xy) + 0.5) / max(float(faceSize), 1.0);
  const float3 normal = CasimirPmremFaceDirection(threadId.z, uv);
  float3 tangent;
  float3 bitangent;
  CasimirPmremTangentBasis(normal, tangent, bitangent);
  float3 accumulated = 0.0;
  for (uint sampleIndex = 0u; sampleIndex < sampleCount; ++sampleIndex) {
    const float2 xi =
        CasimirPmremHammersley(sampleIndex, sampleCount);
    const float phi = 2.0 * CasimirPmremPi * xi.x;
    const float cosTheta = sqrt(1.0 - xi.y);
    const float sinTheta = sqrt(xi.y);
    const float3 direction = normalize(
        tangent * (cos(phi) * sinTheta) +
        bitangent * (sin(phi) * sinTheta) +
        normal * cosTheta);
    accumulated += CasimirPmremLdsLookup(direction);
  }
  destination[threadId] = float4(
      accumulated / max(float(sampleCount), 1.0),
      1.0);
}

[numthreads(8, 8, 1)]
void PMREM_PROBE_CS(uint3 threadId : SV_DispatchThreadID) {
  const uint faceSize = gParams[0].z;
  const bool flipX = (gParams[0].w & 1u) != 0u;
  const uint sourceType = gParams[1].x;
  if (threadId.x >= faceSize || threadId.y >= faceSize ||
      threadId.z >= 6u) {
    return;
  }
  uint sourceSrv = gParams[0].x;
  TextureCube<float4> source =
      ResourceDescriptorHeap[NonUniformResourceIndex(sourceSrv)];
  RWByteAddressBuffer stats =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  const float2 uv =
      (float2(threadId.xy) + 0.5) / max(float(faceSize), 1.0);
  const float3 direction = CasimirPmremFaceDirection(threadId.z, uv);
  float3 radiance;
  if (sourceType == 0u) {
    radiance = CasimirPmremCubeLookup(source, direction, 0.0, flipX);
  } else {
    Texture2D<float4> equirect =
        ResourceDescriptorHeap[NonUniformResourceIndex(sourceSrv)];
    radiance = equirect.SampleLevel(
        CasimirPmremLinearClamp,
        CasimirPmremEquirectUv(direction),
        0.0).rgb;
  }
  const uint encoded = (uint)round(
      saturate(dot(max(radiance, 0.0), float3(0.2126, 0.7152, 0.0722)) /
      16.0) * 65535.0);
  uint ignored;
  stats.InterlockedAdd(0u, encoded, ignored);
  stats.InterlockedMax(4u, encoded, ignored);
  stats.InterlockedMin(8u, encoded, ignored);
  stats.InterlockedAdd(12u, 1u, ignored);
}

`;

// Three.js CubeUV layout: the real filtered cube levels start at the 16px
// min tile and occupy descending bands from the top of a 3*maxFace by
// 4*maxFace atlas. The bottom band also contains horizontally replicated
// lower-LOD views used by textureCubeUV for roughness below minMip.
export const PMREM_CUBE_UV_ATLAS_HLSL = String.raw`
cbuffer CasimirCubeUvAtlasParams : register(b0) {
  uint gWidth;
  uint gHeight;
  uint gMaxMip;
  uint gMinMip;
  uint gDestinationUav;
  uint gSources[8];
};
SamplerState CasimirCubeUvLinearClamp : register(s0);

float2 CasimirCubeUvFaceUv(uint face, float2 local, uint faceSize) {
  // One texel of padded border on every edge. Three.js samples the interior
  // span (faceSize - 2) after adding the one-texel inset.
  float2 normalized = ((local + 0.5 - 1.0) /
      max(float(faceSize) - 2.0, 1.0));
  normalized = saturate(normalized);
  return normalized;
}

float3 CasimirCubeUvFaceDirection(uint face, float2 uv) {
  float2 st = uv * 2.0 - 1.0;
  if (face == 0u) return normalize(float3(1.0, st.y, st.x));
  if (face == 1u) return normalize(float3(-st.x, 1.0, -st.y));
  if (face == 2u) return normalize(float3(-st.x, st.y, 1.0));
  if (face == 3u) return normalize(float3(-1.0, st.y, -st.x));
  if (face == 4u) return normalize(float3(-st.x, -1.0, st.y));
  return normalize(float3(st.x, st.y, -1.0));
}

float4 CasimirCubeUvSample(uint sourceIndex, float3 direction) {
  TextureCube<float4> source = ResourceDescriptorHeap[
      NonUniformResourceIndex(gSources[min(sourceIndex, 7u)])];
  return source.SampleLevel(
      CasimirCubeUvLinearClamp, direction, 0.0);
}

[numthreads(8, 8, 1)]
void PMREM_CUBE_UV_ATLAS_CS(uint3 threadId : SV_DispatchThreadID) {
  if (threadId.x >= gWidth || threadId.y >= gHeight) return;
  const uint maxFace = 1u << gMaxMip;
  const uint minFace = 1u << gMinMip;
  uint mip = gMinMip;
  uint band = 0u;
  uint faceBase = gMinMip;
  // Bands are ordered from the largest face at y=0 to the smallest at the
  // bottom. Each real band has two rows of three cube faces.
  for (uint candidate = gMaxMip + 1u; candidate-- > gMinMip;) {
    const uint face = 1u << candidate;
    const uint top = 4u * (maxFace - face);
    const uint bottom = 4u * (maxFace - face) + 2u * face;
    if (threadId.y >= top && threadId.y < bottom) {
      mip = candidate;
      faceBase = candidate;
      const uint bandWidth = 3u * face;
      band = threadId.x / max(bandWidth, 1u);
      if (candidate == gMinMip && band > 0u) {
        // Replicated low-roughness bands live in the bottom 2*minFace rows.
        band = min(band, 7u);
      } else if (band > 0u) {
        return;
      }
      break;
    }
  }
  const uint face = 1u << mip;
  const uint top = 4u * (maxFace - face);
  const uint bandOffset = band * 3u * minFace;
  const uint localX = threadId.x - bandOffset;
  if (mip == gMinMip && band > 0u && localX >= 3u * face) return;
  const uint column = localX / max(face, 1u);
  if (column >= 3u) return;
  const uint row = (threadId.y - top) / max(face, 1u);
  if (row >= 2u) return;
  const uint cubeFace = column + (row == 1u ? 3u : 0u);
  const float2 localUv = float2(
      float(localX % face), float((threadId.y - top) % face));
  const float2 sampleUv = CasimirCubeUvFaceUv(
      cubeFace, localUv, face);
  const float3 direction = CasimirCubeUvFaceDirection(
      cubeFace, sampleUv);
  uint sourceIndex = 0u;
  if (mip == gMinMip && band > 0u) {
    // Roughness below the 0.21 threshold is represented by filtered bands:
    // .305, .40, .60, .80, .92, 1.0.
    const uint bandSources[7] = {1u, 2u, 2u, 3u, 4u, 5u, 5u};
    sourceIndex = bandSources[min(band - 1u, 6u)];
  } else {
    sourceIndex = min(gMaxMip - faceBase, 5u);
  }
  RWTexture2D<float4> destination = ResourceDescriptorHeap[
      NonUniformResourceIndex(gDestinationUav)];
  destination[threadId.xy] = float4(
      CasimirCubeUvSample(sourceIndex, direction).rgb, 1.0);
}
`;

export function createPmremDispatchPlan({
  faceSize = 256,
  irradianceFaceSize = 32,
  ggxSampleCount = 32,
  irradianceSampleCount = 64,
  mipCount = 6,
} = {}) {
  const size = Math.max(1, Math.trunc(faceSize));
  const lods = [];
  for (let mip = 0; mip < Math.min(6, Math.max(1, mipCount)); mip++) {
    const extent = Math.max(1, size >> mip);
    lods.push(Object.freeze({
      mip,
      extent,
      roughness: PMREM_ROUGHNESS_LODS[mip],
      entryPoint: 'PMREM_GGX_PREFILTER_CS',
      sampleCount: mip === 0 ? 1 : ggxSampleCount,
      workgroups: [
        Math.ceil(extent / 8),
        Math.ceil(extent / 8),
        PMREM_CUBE_FACE_COUNT,
      ],
    }));
  }
  const irradianceSize = Math.max(1, Math.trunc(irradianceFaceSize));
  return Object.freeze({
    cubeFaceSize: size,
    cubemapMipCount: lods.length,
    irradianceFaceSize: irradianceSize,
    equirectToCube: Object.freeze({
      entryPoint: 'PMREM_EQUIRECT_TO_CUBE_CS',
      workgroups: [
        Math.ceil(size / 8),
        Math.ceil(size / 8),
        PMREM_CUBE_FACE_COUNT,
      ],
    }),
    ggxLods: Object.freeze(lods),
    irradiance: Object.freeze({
      entryPoint: 'PMREM_IRRADIANCE_CS',
      sampleCount: irradianceSampleCount,
      workgroups: [
        Math.ceil(irradianceSize / 8),
        Math.ceil(irradianceSize / 8),
        PMREM_CUBE_FACE_COUNT,
      ],
    }),
    cubeUvAtlas: Object.freeze({
      entryPoint: 'PMREM_CUBE_UV_ATLAS_CS',
      minMip: 4,
      minTileSize: 16,
    }),
  });
}
