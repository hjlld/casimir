export const SKINNING_PASS_HLSL = String.raw`
cbuffer CasimirSkinningParams : register(b0) {
  uint4 gSkinParams[6];
};

static const uint kVertexStride = 48u;
static const uint kSkinStride = 32u;
static const uint kMatrixStride = 64u;
static const uint kInstanceStride = 240u;
static const uint kMorphRelative = 1u;
static const uint kMorphHasNormals = 2u;

float4 SkinTransformColumnMajor(
    float4 value,
    float4 c0,
    float4 c1,
    float4 c2,
    float4 c3) {
  return c0 * value.x + c1 * value.y + c2 * value.z + c3 * value.w;
}

float4x4 SkinLoadMatrix(ByteAddressBuffer bones, uint offset) {
  return float4x4(
      asfloat(bones.Load4(offset + 0u)),
      asfloat(bones.Load4(offset + 16u)),
      asfloat(bones.Load4(offset + 32u)),
      asfloat(bones.Load4(offset + 48u)));
}

float4x4 SkinMatrixForJoint(
    ByteAddressBuffer bones,
    uint joint,
    uint boneBaseOffset,
    uint boneCount) {
  if (boneCount == 0u || joint >= boneCount) {
    return float4x4(
        1.0f, 0.0f, 0.0f, 0.0f,
        0.0f, 1.0f, 0.0f, 0.0f,
        0.0f, 0.0f, 1.0f, 0.0f,
        0.0f, 0.0f, 0.0f, 1.0f);
  }
  return SkinLoadMatrix(
      bones, (boneBaseOffset + joint) * kMatrixStride);
}

float4 SkinRepeat(float4 value, float4x4 matrix) {
  return SkinTransformColumnMajor(
      value, matrix[0], matrix[1], matrix[2], matrix[3]);
}

float3 LoadMorphDelta(
    ByteAddressBuffer morphTargets,
    uint targetOffset,
    uint vertexOffset,
    float3 baseValue,
    bool relative) {
  float3 target = asfloat(morphTargets.Load3(
      targetOffset + vertexOffset * 12u));
  return relative ? target : target - baseValue;
}

[numthreads(64, 1, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint sourceSrv = gSkinParams[0].x;
  uint skinSrv = gSkinParams[0].y;
  uint boneSrv = gSkinParams[0].z;
  uint outputUav = gSkinParams[0].w;
  uint sourceVertexOffset = gSkinParams[1].x;
  uint vertexCount = gSkinParams[1].y;
  uint boneBaseOffset = gSkinParams[1].z;
  uint boneCount = gSkinParams[1].w;
  uint morphSrv = gSkinParams[2].x;
  uint morphInfluenceSrv = gSkinParams[2].y;
  uint morphTargetCount = gSkinParams[2].z;
  uint morphFlags = gSkinParams[2].w;
  uint morphPositionBase = gSkinParams[3].x;
  uint morphTargetStride = gSkinParams[3].y;
  uint morphNormalBase = gSkinParams[3].z;
  uint previousOutputSrv = gSkinParams[3].w;
  uint frameSrv = gSkinParams[4].x;
  uint instanceSrv = gSkinParams[4].y;
  uint instanceIndex = gSkinParams[4].z;
  uint motionDiagnosticsEnabled = gSkinParams[4].w;
  uint outputVertexOffset = gSkinParams[5].y;
  if (threadId.x >= vertexCount) return;

  uint sourceOffset =
      (sourceVertexOffset + threadId.x) * kVertexStride;
  uint outputOffset =
      (outputVertexOffset + threadId.x) * kVertexStride;
  uint skinOffset = threadId.x * kSkinStride;
  ByteAddressBuffer source =
      ResourceDescriptorHeap[NonUniformResourceIndex(sourceSrv)];
  ByteAddressBuffer skin =
      ResourceDescriptorHeap[NonUniformResourceIndex(skinSrv)];
  ByteAddressBuffer bones =
      ResourceDescriptorHeap[NonUniformResourceIndex(boneSrv)];
  RWByteAddressBuffer output =
      ResourceDescriptorHeap[NonUniformResourceIndex(outputUav)];

  float3 position = asfloat(source.Load3(sourceOffset + 0u));
  float3 normal = asfloat(source.Load3(sourceOffset + 12u));
  float4 tangent = asfloat(source.Load4(sourceOffset + 24u));
  float2 uv0 = asfloat(source.Load2(sourceOffset + 40u));
  float3 morphedPosition = position;
  float3 morphedNormal = normal;
  if (morphTargetCount > 0u) {
    ByteAddressBuffer morphTargets =
        ResourceDescriptorHeap[NonUniformResourceIndex(morphSrv)];
    ByteAddressBuffer morphInfluences =
        ResourceDescriptorHeap[NonUniformResourceIndex(morphInfluenceSrv)];
    bool relative = (morphFlags & kMorphRelative) != 0u;
    bool hasNormalTargets = (morphFlags & kMorphHasNormals) != 0u;
    float3 normalDeltaSum = float3(0.0f, 0.0f, 0.0f);
    for (uint morphTarget = 0u;
         morphTarget < morphTargetCount;
         ++morphTarget) {
      float influence = asfloat(
          morphInfluences.Load(morphTarget * 4u));
      uint positionTargetOffset =
          morphPositionBase + morphTarget * morphTargetStride;
      morphedPosition += influence * LoadMorphDelta(
          morphTargets,
          positionTargetOffset,
          threadId.x,
          position,
          relative);
      if (hasNormalTargets) {
        uint normalTargetOffset =
            morphNormalBase + morphTarget * morphTargetStride;
        normalDeltaSum += influence * LoadMorphDelta(
            morphTargets,
            normalTargetOffset,
            threadId.x,
            normal,
            relative);
      }
    }
    if (hasNormalTargets) {
      float3 morphedNormalSum = normal + normalDeltaSum;
      float morphedNormalLength = length(morphedNormalSum);
      if (morphedNormalLength > 1.0e-6f) {
        morphedNormal = morphedNormalSum / morphedNormalLength;
      }
    }
  }

  float3 skinnedPosition = morphedPosition;
  float3 skinnedNormal = morphedNormal;
  float3 skinnedTangent = tangent.xyz;
  if (boneCount > 0u) {
    uint4 joints = skin.Load4(skinOffset);
    float4 weights = asfloat(skin.Load4(skinOffset + 16u));
    float weightSum =
        weights.x + weights.y + weights.z + weights.w;
    if (weightSum <= 1.0e-6f) {
      weightSum = 0.0f;
    }
    float3 positionSum = float3(0.0f, 0.0f, 0.0f);
    float3 normalSum = float3(0.0f, 0.0f, 0.0f);
    float3 tangentSum = float3(0.0f, 0.0f, 0.0f);
    if (weightSum > 1.0e-6f) {
      uint jointIndices[4] = {joints.x, joints.y, joints.z, joints.w};
      float jointWeights[4] = {weights.x, weights.y, weights.z, weights.w};
      [unroll] for (uint i = 0u; i < 4u; ++i) {
        float4x4 matrix =
            SkinMatrixForJoint(bones, jointIndices[i], boneBaseOffset, boneCount);
        float weight = jointWeights[i];
        positionSum +=
            weight * SkinRepeat(float4(morphedPosition, 1.0f), matrix).xyz;
        normalSum +=
            weight * SkinRepeat(float4(morphedNormal, 0.0f), matrix).xyz;
        tangentSum +=
            weight * SkinRepeat(float4(tangent.xyz, 0.0f), matrix).xyz;
      }
      float invWeightSum = 1.0f / weightSum;
      skinnedPosition = positionSum * invWeightSum;
      float normalLength = length(normalSum);
      if (normalLength > 1.0e-6f) {
        skinnedNormal = normalSum / normalLength;
      }
      float tangentLength = length(tangentSum);
      if (tangentLength > 1.0e-6f) {
        skinnedTangent = tangentSum / tangentLength;
      }
    }
  }

  output.Store3(outputOffset + 0u, asuint(skinnedPosition));
  output.Store3(outputOffset + 12u, asuint(skinnedNormal));
  output.Store3(outputOffset + 24u, asuint(skinnedTangent));
  output.Store(outputOffset + 36u, asuint(tangent.w));
  output.Store2(outputOffset + 40u, asuint(uv0));

  if (motionDiagnosticsEnabled != 0u) {
    ByteAddressBuffer previousOutput =
        ResourceDescriptorHeap[NonUniformResourceIndex(previousOutputSrv)];
    ByteAddressBuffer frameData =
        ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
    ByteAddressBuffer instances =
        ResourceDescriptorHeap[NonUniformResourceIndex(instanceSrv)];
    RWByteAddressBuffer motionCounters =
        ResourceDescriptorHeap[NonUniformResourceIndex(gSkinParams[5].x)];
    uint previousOffset = outputOffset;
    float3 previousPosition =
        asfloat(previousOutput.Load3(previousOffset + 0u));
    uint instanceOffset = instanceIndex * kInstanceStride;
    float4 world0 = asfloat(instances.Load4(instanceOffset + 0u));
    float4 world1 = asfloat(instances.Load4(instanceOffset + 16u));
    float4 world2 = asfloat(instances.Load4(instanceOffset + 32u));
    float4 world3 = asfloat(instances.Load4(instanceOffset + 48u));
    float4 prevWorld0 = asfloat(instances.Load4(instanceOffset + 176u));
    float4 prevWorld1 = asfloat(instances.Load4(instanceOffset + 192u));
    float4 prevWorld2 = asfloat(instances.Load4(instanceOffset + 208u));
    float4 prevWorld3 = asfloat(instances.Load4(instanceOffset + 224u));
    float4 unjit0 = asfloat(frameData.Load4(512u));
    float4 unjit1 = asfloat(frameData.Load4(528u));
    float4 unjit2 = asfloat(frameData.Load4(544u));
    float4 unjit3 = asfloat(frameData.Load4(560u));
    float4 prevUnjit0 = asfloat(frameData.Load4(576u));
    float4 prevUnjit1 = asfloat(frameData.Load4(592u));
    float4 prevUnjit2 = asfloat(frameData.Load4(608u));
    float4 prevUnjit3 = asfloat(frameData.Load4(624u));
    float4 currentWorld = SkinTransformColumnMajor(
        float4(skinnedPosition, 1.0f), world0, world1, world2, world3);
    float4 previousWorld = SkinTransformColumnMajor(
        float4(previousPosition, 1.0f),
        prevWorld0,
        prevWorld1,
        prevWorld2,
        prevWorld3);
    float4 currentClip = SkinTransformColumnMajor(
        currentWorld, unjit0, unjit1, unjit2, unjit3);
    float4 previousClip = SkinTransformColumnMajor(
        previousWorld, prevUnjit0, prevUnjit1, prevUnjit2, prevUnjit3);

    uint previousCounterValue = 0u;
    motionCounters.InterlockedAdd(0u, 1u, previousCounterValue);
    if (length(skinnedPosition) > 1.0e-4f) {
      motionCounters.InterlockedAdd(12u, 1u, previousCounterValue);
    }
    bool finiteMotion =
        isfinite(currentWorld.x) && isfinite(currentWorld.y) &&
        isfinite(currentWorld.z) && isfinite(currentWorld.w) &&
        isfinite(previousWorld.x) && isfinite(previousWorld.y) &&
        isfinite(previousWorld.z) && isfinite(previousWorld.w) &&
        isfinite(currentClip.x) && isfinite(currentClip.y) &&
        isfinite(currentClip.w) &&
        isfinite(previousClip.x) && isfinite(previousClip.y) &&
        isfinite(previousClip.w);
    if (!finiteMotion) {
      motionCounters.InterlockedAdd(8u, 1u, previousCounterValue);
    } else {
      float2 currentNdc =
          currentClip.xy / max(abs(currentClip.w), 1.0e-6f);
      float2 previousNdc =
          previousClip.xy / max(abs(previousClip.w), 1.0e-6f);
      float2 currentUv = float2(
          currentNdc.x * 0.5f + 0.5f,
          0.5f - currentNdc.y * 0.5f);
      float2 previousUv = float2(
          previousNdc.x * 0.5f + 0.5f,
          0.5f - previousNdc.y * 0.5f);
      float motionLength = length(previousUv - currentUv);
      if (motionLength <= 1.0e-7f) {
        motionLength = 0.0f;
      } else {
        motionCounters.InterlockedAdd(4u, 1u, previousCounterValue);
      }
    }
  }
}
`;

export const SKINNING_VERTEX_STRIDE = 48;
export const SKINNING_DATA_STRIDE = 32;
export const SKINNING_BONE_STRIDE = 64;
