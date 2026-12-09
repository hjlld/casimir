export const RT_HIT_EVAL_HLSL = String.raw`
struct CasimirRtInstanceMeta {
  uint instanceIndex;
  uint vertexBase;
  uint indexByteOffset;
  uint materialIndex;
  uint flags;
  uint3 padding;
};

CasimirRtInstanceMeta CasimirLoadRtMeta(
    ByteAddressBuffer frame,
    uint instanceIndex) {
  uint metaSrv = frame.Load(336u);
  ByteAddressBuffer meta = ResourceDescriptorHeap[NonUniformResourceIndex(metaSrv)];
  uint4 a = meta.Load4(instanceIndex * 32u);
  uint4 b = meta.Load4(instanceIndex * 32u + 16u);
  CasimirRtInstanceMeta result;
  result.instanceIndex = a.x;
  result.vertexBase = a.y;
  result.indexByteOffset = a.z;
  result.materialIndex = a.w;
  result.flags = b.x;
  result.padding = b.yzw;
  return result;
}

float2 CasimirHitUv(
    ByteAddressBuffer frame,
    CasimirRtInstanceMeta meta,
    uint triangleIndex,
    float2 barycentrics) {
  bool dynamicInstance = (meta.flags & 0x80000000u) != 0u;
  ByteAddressBuffer indices =
      ResourceDescriptorHeap[NonUniformResourceIndex(
          frame.Load(dynamicInstance ? 972u : 340u))];
  ByteAddressBuffer vertices =
      ResourceDescriptorHeap[NonUniformResourceIndex(
          frame.Load(dynamicInstance ? 960u : 276u))];
  uint indexOffset = meta.indexByteOffset + triangleIndex * 12u;
  uint i0 = indices.Load(indexOffset);
  uint i1 = indices.Load(indexOffset + 4u);
  uint i2 = indices.Load(indexOffset + 8u);
  float2 uv0 = asfloat(vertices.Load2(meta.vertexBase + i0 * 48u + 40u));
  float2 uv1 = asfloat(vertices.Load2(meta.vertexBase + i1 * 48u + 40u));
  float2 uv2 = asfloat(vertices.Load2(meta.vertexBase + i2 * 48u + 40u));
  float weight = max(1.0 - barycentrics.x - barycentrics.y, 0.0);
  return uv0 * weight + uv1 * barycentrics.x + uv2 * barycentrics.y;
}

float4 CasimirHitMaterialGroup(
    ByteAddressBuffer frame,
    CasimirRtInstanceMeta meta,
    uint group) {
  bool dynamicInstance = (meta.flags & 0x80000000u) != 0u;
  uint tableSrv = frame.Load(dynamicInstance ? 964u : 292u);
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return asfloat(table.Load4(meta.materialIndex * 64u + group * 16u));
}

uint CasimirHitMaterialSrv(
    ByteAddressBuffer frame,
    CasimirRtInstanceMeta meta,
    uint slot) {
  bool dynamicInstance = (meta.flags & 0x80000000u) != 0u;
  uint tableSrv = frame.Load(dynamicInstance ? 964u : 292u);
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return table.Load(meta.materialIndex * 64u + 48u + slot * 4u);
}

float4 CasimirHitTextureLoad(uint descriptorIndex, float2 uv) {
  Texture2D<float4> texture =
      ResourceDescriptorHeap[NonUniformResourceIndex(descriptorIndex)];
  uint width;
  uint height;
  uint levels;
  texture.GetDimensions(0u, width, height, levels);
  uint mip = min(2u, levels - 1u);
  uint mipWidth = max(width >> mip, 1u);
  uint mipHeight = max(height >> mip, 1u);
  int2 coordinate = min(
      (int2)floor(frac(uv) * float2(mipWidth, mipHeight)),
      int2(mipWidth - 1u, mipHeight - 1u));
  return texture.Load(int3(coordinate, (int)mip));
}

float3 CasimirEvalHitNormal(
    ByteAddressBuffer frame,
    CasimirRtInstanceMeta meta,
    uint triangleIndex,
    float2 barycentrics) {
  bool dynamicInstance = (meta.flags & 0x80000000u) != 0u;
  ByteAddressBuffer indices =
      ResourceDescriptorHeap[NonUniformResourceIndex(
          frame.Load(dynamicInstance ? 972u : 340u))];
  ByteAddressBuffer vertices =
      ResourceDescriptorHeap[NonUniformResourceIndex(
          frame.Load(dynamicInstance ? 960u : 276u))];
  uint indexOffset = meta.indexByteOffset + triangleIndex * 12u;
  uint i0 = indices.Load(indexOffset);
  uint i1 = indices.Load(indexOffset + 4u);
  uint i2 = indices.Load(indexOffset + 8u);
  float3 p0 = asfloat(vertices.Load3(meta.vertexBase + i0 * 48u));
  float3 p1 = asfloat(vertices.Load3(meta.vertexBase + i1 * 48u));
  float3 p2 = asfloat(vertices.Load3(meta.vertexBase + i2 * 48u));
  float3 localNormal = normalize(cross(p1 - p0, p2 - p0));
  ByteAddressBuffer instances =
      ResourceDescriptorHeap[NonUniformResourceIndex(
          frame.Load(dynamicInstance ? 968u : 296u))];
  uint instanceOffset = meta.instanceIndex * 240u;
  float3 world0 = asfloat(instances.Load3(instanceOffset));
  float3 world1 = asfloat(instances.Load3(instanceOffset + 16u));
  float3 world2 = asfloat(instances.Load3(instanceOffset + 32u));
  float3 worldNormal = world0 * localNormal.x +
      world1 * localNormal.y +
      world2 * localNormal.z;
  return normalize(worldNormal);
}

float3 CasimirEvalHitAlbedo(
    ByteAddressBuffer frame,
    CasimirRtInstanceMeta meta,
    uint triangleIndex,
    float2 barycentrics) {
  float2 uv = CasimirHitUv(frame, meta, triangleIndex, barycentrics);
  float4 textureSample = CasimirHitTextureLoad(
      CasimirHitMaterialSrv(frame, meta, 0u), uv);
  return max(CasimirHitMaterialGroup(frame, meta, 0u).rgb *
             textureSample.rgb, 0.0);
}

float3 CasimirEvalHitEmissive(
    ByteAddressBuffer frame,
    CasimirRtInstanceMeta meta,
    uint triangleIndex,
    float2 barycentrics) {
  float2 uv = CasimirHitUv(frame, meta, triangleIndex, barycentrics);
  float4 group = CasimirHitMaterialGroup(frame, meta, 1u);
  float4 sampleValue = CasimirHitTextureLoad(
      CasimirHitMaterialSrv(frame, meta, 3u), uv);
  return group.rgb * sampleValue.rgb * group.w;
}
`;
