export const LIGHT_CLUSTER_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

static const uint kClusterX = 16u;
static const uint kClusterY = 9u;
static const uint kClusterZ = 24u;
static const uint kMaxClusterLights = 80u;
static const uint kClusterStride = kMaxClusterLights + 1u;
static const uint kInvUnjitteredViewProjOffset = 880u;

float4x4 CasimirLoadClusterMatrix(ByteAddressBuffer frame, uint offset) {
  return float4x4(
      asfloat(frame.Load4(offset + 0u)),
      asfloat(frame.Load4(offset + 16u)),
      asfloat(frame.Load4(offset + 32u)),
      asfloat(frame.Load4(offset + 48u)));
}

float3 CasimirUnprojectFroxel(
    float3 ndc,
    float4x4 invViewProjection) {
  float4 world = mul(float4(ndc, 1.0), invViewProjection);
  return world.xyz / max(abs(world.w), 1.0e-6);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint clusterX = threadId.x;
  uint clusterY = threadId.y;
  uint clusterZ = threadId.z;
  if (clusterX >= kClusterX || clusterY >= kClusterY ||
      clusterZ >= kClusterZ) {
    return;
  }
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  float nearZ = max(asfloat(frame.Load(476u)), 1.0e-5);
  float farZ = max(asfloat(frame.Load(480u)), nearZ + 1.0e-3);
  RWByteAddressBuffer clusters =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  uint clusterIndex =
      (clusterZ * kClusterY + clusterY) * kClusterX + clusterX;
  uint clusterOffset = clusterIndex * kClusterStride * 4u;

  float xPad = 0.5 / (float)kClusterX;
  float yPad = 0.5 / (float)kClusterY;
  float x0 = clamp(
      (float)clusterX / kClusterX * 2.0 - 1.0 - xPad,
      -1.0, 1.0);
  float x1 = clamp(
      (float)(clusterX + 1u) / kClusterX * 2.0 - 1.0 + xPad,
      -1.0, 1.0);
  float y0 = clamp(
      -(float)(clusterY + 1u) / kClusterY * 2.0 + 1.0 - yPad,
      -1.0, 1.0);
  float y1 = clamp(
      -(float)clusterY / kClusterY * 2.0 + 1.0 + yPad,
      -1.0, 1.0);
  float d0 = nearZ * pow(
      farZ / nearZ, (float)clusterZ / (float)kClusterZ);
  float d1 = nearZ * pow(
      farZ / nearZ, (float)(clusterZ + 1u) / (float)kClusterZ);
  float z0 = nearZ * (farZ - d0) /
      max(d0 * (farZ - nearZ), 1.0e-5);
  float z1 = nearZ * (farZ - d1) /
      max(d1 * (farZ - nearZ), 1.0e-5);
  float zMin = min(z0, z1);
  float zMax = max(z0, z1);
  float4x4 invViewProjection =
      CasimirLoadClusterMatrix(frame, kInvUnjitteredViewProjOffset);
  float3 corners[8] = {
    CasimirUnprojectFroxel(float3(x0, y0, zMin), invViewProjection),
    CasimirUnprojectFroxel(float3(x1, y0, zMin), invViewProjection),
    CasimirUnprojectFroxel(float3(x0, y1, zMin), invViewProjection),
    CasimirUnprojectFroxel(float3(x1, y1, zMin), invViewProjection),
    CasimirUnprojectFroxel(float3(x0, y0, zMax), invViewProjection),
    CasimirUnprojectFroxel(float3(x1, y0, zMax), invViewProjection),
    CasimirUnprojectFroxel(float3(x0, y1, zMax), invViewProjection),
    CasimirUnprojectFroxel(float3(x1, y1, zMax), invViewProjection)
  };
  float3 aabbMin = corners[0];
  float3 aabbMax = corners[0];
  for (uint cornerIndex = 1u; cornerIndex < 8u; ++cornerIndex) {
    aabbMin = min(aabbMin, corners[cornerIndex]);
    aabbMax = max(aabbMax, corners[cornerIndex]);
  }
  aabbMin -= 0.35.xxx;
  aabbMax += 0.35.xxx;
  float3 clusterCenter = (aabbMin + aabbMax) * 0.5;

  uint selectedIndices[kMaxClusterLights];
  float selectedScores[kMaxClusterLights];
  uint selectedCount = 0u;
  uint lightCount = frame.Load(240u);
  ByteAddressBuffer lights =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(304u))];
  for (uint lightIndex = 0u; lightIndex < lightCount; ++lightIndex) {
    uint offset = lightIndex * 64u;
    float4 positionType = asfloat(lights.Load4(offset));
    uint lightType = (uint)round(positionType.w);
    float lightRange = max(asfloat(lights.Load(offset + 28u)), 0.25f);
    float3 closest = clamp(positionType.xyz, aabbMin, aabbMax);
    bool intersects = lightType == 2u;
    if (!intersects) {
      float3 delta = positionType.xyz - closest;
      intersects = dot(delta, delta) <= lightRange * lightRange;
    }
    if (!intersects) continue;

    float3 color = max(asfloat(lights.Load3(offset + 32u)), 0.0);
    float intensity = max(asfloat(lights.Load(offset + 44u)), 0.0);
    float luminance = dot(color, float3(0.2126, 0.7152, 0.0722));
    float distanceToCluster = length(positionType.xyz - closest);
    float score = luminance * intensity /
        max(1.0 + distanceToCluster * distanceToCluster, 0.25);

    uint insert = selectedCount < kMaxClusterLights
        ? selectedCount
        : kMaxClusterLights;
    if (insert == kMaxClusterLights) {
      float minimumScore = selectedScores[0];
      uint minimumSlot = 0u;
      for (uint slot = 1u; slot < kMaxClusterLights; ++slot) {
        if (selectedScores[slot] < minimumScore) {
          minimumScore = selectedScores[slot];
          minimumSlot = slot;
        }
      }
      if (score <= minimumScore) continue;
      insert = minimumSlot;
    } else {
      ++selectedCount;
    }
    while (insert > 0u && selectedScores[insert - 1u] < score) {
      selectedScores[insert] = selectedScores[insert - 1u];
      selectedIndices[insert] = selectedIndices[insert - 1u];
      --insert;
    }
    selectedScores[insert] = score;
    selectedIndices[insert] = lightIndex;
  }

  clusters.Store(clusterOffset, min(selectedCount, kMaxClusterLights));
  for (uint slot = 0u; slot < min(selectedCount, kMaxClusterLights); ++slot) {
    clusters.Store(clusterOffset + 4u + slot * 4u, selectedIndices[slot]);
  }
}
`;
