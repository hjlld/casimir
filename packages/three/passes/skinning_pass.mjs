export const SKINNING_PASS_HLSL = String.raw`
cbuffer CasimirSkinningParams : register(b0) {
  uint4 gSkinParams[2];
};

static const uint kVertexStride = 48u;
static const uint kSkinStride = 32u;
static const uint kMatrixStride = 64u;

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

[numthreads(64, 1, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint sourceSrv = gSkinParams[0].x;
  uint skinSrv = gSkinParams[0].y;
  uint boneSrv = gSkinParams[0].z;
  uint outputUav = gSkinParams[0].w;
  uint vertexOffset = gSkinParams[1].x;
  uint vertexCount = gSkinParams[1].y;
  uint boneBaseOffset = gSkinParams[1].z;
  uint boneCount = gSkinParams[1].w;
  if (threadId.x >= vertexCount) return;

  uint vertexIndex = vertexOffset + threadId.x;
  uint sourceOffset = vertexIndex * kVertexStride;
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
  uint4 joints = skin.Load4(skinOffset);
  float4 weights = asfloat(skin.Load4(skinOffset + 16u));
  float weightSum =
      weights.x + weights.y + weights.z + weights.w;

  float3 skinnedPosition = position;
  float3 skinnedNormal = normal;
  float3 skinnedTangent = tangent.xyz;
  if (weightSum > 1.0e-6f) {
    float3 positionSum = float3(0.0f, 0.0f, 0.0f);
    float3 normalSum = float3(0.0f, 0.0f, 0.0f);
    float3 tangentSum = float3(0.0f, 0.0f, 0.0f);
    uint jointIndices[4] = {joints.x, joints.y, joints.z, joints.w};
    float jointWeights[4] = {weights.x, weights.y, weights.z, weights.w};
    [unroll] for (uint i = 0u; i < 4u; ++i) {
      float4x4 matrix =
          SkinMatrixForJoint(bones, jointIndices[i], boneBaseOffset, boneCount);
      float weight = jointWeights[i];
      positionSum += weight * SkinRepeat(float4(position, 1.0f), matrix).xyz;
      normalSum += weight * SkinRepeat(float4(normal, 0.0f), matrix).xyz;
      tangentSum += weight * SkinRepeat(float4(tangent.xyz, 0.0f), matrix).xyz;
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

  output.Store3(sourceOffset + 0u, asuint(skinnedPosition));
  output.Store3(sourceOffset + 12u, asuint(skinnedNormal));
  output.Store3(sourceOffset + 24u, asuint(skinnedTangent));
  output.Store(sourceOffset + 36u, asuint(tangent.w));
  output.Store2(sourceOffset + 40u, asuint(uv0));
}
`;

export const SKINNING_VERTEX_STRIDE = 48;
export const SKINNING_DATA_STRIDE = 32;
export const SKINNING_BONE_STRIDE = 64;
