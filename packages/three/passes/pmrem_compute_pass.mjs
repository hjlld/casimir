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

float CasimirPmremRoomPanel(
    float2 coordinate,
    float2 minimum,
    float2 maximum,
    float radiance) {
  float2 edge = smoothstep(minimum - 0.025, minimum + 0.025, coordinate) *
      (1.0 - smoothstep(maximum - 0.025, maximum + 0.025, coordinate));
  return edge.x * edge.y * radiance;
}

float3 CasimirPmremRoomEnvironment(float3 direction) {
  direction = normalize(direction);
  float3 color = float3(0.055, 0.050, 0.044);
  if (direction.y < 0.0) {
    color = lerp(
        color, float3(0.036, 0.034, 0.031), saturate(-direction.y));
  } else {
    color = lerp(color, float3(0.085, 0.080, 0.072),
        saturate(direction.y));
  }
  float3 absolute = abs(direction);
  if (absolute.x >= absolute.y && absolute.x >= absolute.z) {
    float2 coordinate = direction.yz / absolute.x;
    if (direction.x < 0.0) {
      color += CasimirPmremRoomPanel(
          coordinate, float2(0.28, 0.32), float2(0.72, 0.82), 18.0);
      color += CasimirPmremRoomPanel(
          coordinate, float2(-0.78, 0.36), float2(-0.35, 0.85), 18.0);
    } else {
      color += CasimirPmremRoomPanel(
          coordinate, float2(-0.48, 0.18), float2(0.48, 0.68), 7.0);
    }
  } else if (absolute.y >= absolute.z) {
    float2 coordinate = direction.xz / absolute.y;
    if (direction.y > 0.0) {
      color += CasimirPmremRoomPanel(
          coordinate, float2(-0.34, -0.34), float2(0.34, 0.34), 34.0);
    }
  } else {
    float2 coordinate = direction.xy / absolute.z;
    if (direction.z > 0.0) {
      color += CasimirPmremRoomPanel(
          coordinate, float2(-0.58, -0.58), float2(0.58, 0.58), 15.0);
    } else {
      color += CasimirPmremRoomPanel(
          coordinate, float2(-0.42, -0.32), float2(0.42, 0.48), 8.0);
    }
  }
  const float mainLight = 900.0 / (1.0 + 180.0 * (1.0 - direction.y));
  color += float3(1.0, 0.94, 0.86) * mainLight;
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
  });
}
