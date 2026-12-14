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

float3 CasimirRtSampleEnvironment(
    ByteAddressBuffer frame,
    float3 direction,
    float roughness) {
  uint environmentFlags = frame.Load(1052u);
  uint envMapSrv = frame.Load(1112u);
  uint bgMapSrv = frame.Load(1116u);
  float envIntensity = max(asfloat(frame.Load(1120u)), 0.0);
  uint environmentSrv = envMapSrv != 0u ? envMapSrv : bgMapSrv;
  if (environmentSrv == 0u) {
    return max(asfloat(frame.Load3(1040u)), 0.0);
  }

  bool fromSceneEnvironment = envMapSrv != 0u;
  bool isCube = fromSceneEnvironment
      ? (environmentFlags & 32u) != 0u
      : (environmentFlags & 16u) != 0u;
  bool flipX = fromSceneEnvironment
      ? (environmentFlags & 128u) != 0u
      : (environmentFlags & 64u) != 0u;
  if (isCube) {
    if (flipX) direction.x = -direction.x;
    uint pmremTableSrv = fromSceneEnvironment ? frame.Load(1144u) : 0u;
    if (pmremTableSrv != 0u) {
      ByteAddressBuffer pmremTable = ResourceDescriptorHeap[
          NonUniformResourceIndex(pmremTableSrv)];
      float lod = saturate(roughness) * 5.0;
      uint lodLow = min((uint)floor(lod), 5u);
      uint lodHigh = min(lodLow + 1u, 5u);
      uint lowSrv = pmremTable.Load(lodLow * 4u);
      uint highSrv = pmremTable.Load(lodHigh * 4u);
      TextureCube<float4> lowCube = ResourceDescriptorHeap[
          NonUniformResourceIndex(lowSrv)];
      TextureCube<float4> highCube = ResourceDescriptorHeap[
          NonUniformResourceIndex(highSrv)];
      return lerp(
          lowCube.SampleLevel(CasimirLinearClamp, direction, 0.0).rgb,
          highCube.SampleLevel(CasimirLinearClamp, direction, 0.0).rgb,
          frac(lod)) * envIntensity;
    }
    TextureCube<float4> environmentCube = ResourceDescriptorHeap[
        NonUniformResourceIndex(environmentSrv)];
    return environmentCube.SampleLevel(
        CasimirLinearClamp,
        direction,
        saturate(roughness) * 5.0).rgb * envIntensity;
  }
  Texture2D<float4> environmentTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(environmentSrv)];
  float2 uv = float2(
      atan2(direction.z, direction.x) / 6.28318530718 + 0.5,
      0.5 - asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265359);
  return environmentTexture.SampleLevel(
      CasimirLinearClamp, uv, saturate(roughness) * 5.0).rgb * envIntensity;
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
  uint mip = min(1u, levels - 1u);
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
    float2 barycentrics,
    float3 incomingDirection) {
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
  float3 n0 = asfloat(vertices.Load3(meta.vertexBase + i0 * 48u + 12u));
  float3 n1 = asfloat(vertices.Load3(meta.vertexBase + i1 * 48u + 12u));
  float3 n2 = asfloat(vertices.Load3(meta.vertexBase + i2 * 48u + 12u));
  float weight = max(1.0 - barycentrics.x - barycentrics.y, 0.0);
  float3 localNormal =
      n0 * weight + n1 * barycentrics.x + n2 * barycentrics.y;
  if (dot(localNormal, localNormal) <= 1.0e-10) {
    localNormal = cross(p1 - p0, p2 - p0);
  }
  localNormal = normalize(localNormal);
  ByteAddressBuffer instances =
      ResourceDescriptorHeap[NonUniformResourceIndex(
          frame.Load(dynamicInstance ? 968u : 296u))];
  uint instanceOffset = meta.instanceIndex * 240u;
  float3 inverse0 = asfloat(instances.Load3(instanceOffset + 64u));
  float3 inverse1 = asfloat(instances.Load3(instanceOffset + 80u));
  float3 inverse2 = asfloat(instances.Load3(instanceOffset + 96u));
  float3 worldNormal = inverse0 * localNormal.x +
      inverse1 * localNormal.y +
      inverse2 * localNormal.z;
  worldNormal = normalize(worldNormal);
  if (dot(worldNormal, incomingDirection) > 0.0) {
    worldNormal = -worldNormal;
  }
  return worldNormal;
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
