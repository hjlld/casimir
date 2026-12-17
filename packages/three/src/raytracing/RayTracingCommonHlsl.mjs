export const RAY_TRACING_COMMON_HLSL = `
struct RTSceneRecord {
  uint vertexSrv, indexSrv, vertexStride, indexOffsetBytes;
  uint vertexBase, positionOffset, normalSrv, normalBase;
  uint normalOffset, uvSrv, uvBase, uvOffset;
  uint packed, opaque, instanceMask, castShadow;
  uint baseMapIndex, emissiveMapIndex, alphaMapIndex, materialFlags;
  float4 baseColor;
  float4 emissiveOpacity;
  float4 surface; // roughness, metalness, alphaTest, reserved
  uint world[12];
  uint previousWorld[12];
  float motionScale;
  uint pad0, pad1, pad2;
};

RTSurface RTEvaluateSurface(
    StructuredBuffer<RTSceneRecord> table, uint instanceId,
    uint primitiveIndex, float2 bary) {
  RTSurface outSurface = (RTSurface)0;
  RTSceneRecord rec = table[instanceId];
  Buffer<float> indices = ResourceDescriptorHeap[
      NonUniformResourceIndex(rec.indexSrv)];
  uint indexBase = rec.indexOffsetBytes >> 2u;
  uint i0 = asuint(indices[indexBase + primitiveIndex * 3u]);
  uint i1 = asuint(indices[indexBase + primitiveIndex * 3u + 1u]);
  uint i2 = asuint(indices[indexBase + primitiveIndex * 3u + 2u]);
  float3 weights = float3(1.0f - bary.x - bary.y, bary.x, bary.y);
  uint ids[3] = {i0, i1, i2};
  Buffer<float> positions = ResourceDescriptorHeap[
      NonUniformResourceIndex(rec.vertexSrv)];
  uint strideWords = max(rec.vertexStride, 12u) >> 2u;
  uint positionBase = (rec.vertexBase + rec.positionOffset) >> 2u;
  float3 localPosition = float3(0.0f, 0.0f, 0.0f);
  [unroll] for (uint i = 0u; i < 3u; ++i) {
    uint at = positionBase + ids[i] * strideWords;
    localPosition += weights[i] * float3(
        positions[at], positions[at + 1u], positions[at + 2u]);
  }
  float3 worldPosition = float3(
      dot(float3(asfloat(rec.world[0]), asfloat(rec.world[1]),
        asfloat(rec.world[2])), localPosition) + asfloat(rec.world[3]),
      dot(float3(asfloat(rec.world[4]), asfloat(rec.world[5]),
        asfloat(rec.world[6])), localPosition) + asfloat(rec.world[7]),
      dot(float3(asfloat(rec.world[8]), asfloat(rec.world[9]),
        asfloat(rec.world[10])), localPosition) + asfloat(rec.world[11]));
  float3 worldNormal = float3(0.0f, 1.0f, 0.0f);
  if (!rec.packed && rec.normalSrv != 0u) {
    Buffer<float> normals = ResourceDescriptorHeap[
        NonUniformResourceIndex(rec.normalSrv)];
    uint normalBase = (rec.normalBase + rec.normalOffset) >> 2u;
    float3 localNormal = float3(0.0f, 0.0f, 0.0f);
    [unroll] for (uint j = 0u; j < 3u; ++j) {
      uint at = normalBase + ids[j] * strideWords;
      localNormal += weights[j] * float3(
          normals[at], normals[at + 1u], normals[at + 2u]);
    }
    worldNormal = float3(
        dot(float3(asfloat(rec.world[0]), asfloat(rec.world[1]),
          asfloat(rec.world[2])), localNormal),
        dot(float3(asfloat(rec.world[4]), asfloat(rec.world[5]),
          asfloat(rec.world[6])), localNormal),
        dot(float3(asfloat(rec.world[8]), asfloat(rec.world[9]),
          asfloat(rec.world[10])), localNormal));
  }
  float2 uv = float2(0.0f, 0.0f);
  uint uvSrv = rec.packed ? rec.vertexSrv : rec.uvSrv;
  uint uvBase = (rec.packed ? rec.vertexBase + rec.uvOffset :
      rec.uvBase + rec.uvOffset) >> 2u;
  if (uvSrv != 0u) {
    Buffer<float> uvs = ResourceDescriptorHeap[NonUniformResourceIndex(uvSrv)];
    [unroll] for (uint k = 0u; k < 3u; ++k) {
      uint at = uvBase + ids[k] * strideWords;
      uv += weights[k] * float2(uvs[at], uvs[at + 1u]);
    }
  }
  float4 baseColor = rec.baseColor;
  if (rec.baseMapIndex != 0u) {
    Texture2D<float4> tex = ResourceDescriptorHeap[
        NonUniformResourceIndex(rec.baseMapIndex)];
    uint width, height;
    tex.GetDimensions(width, height);
    baseColor *= tex.Load(int3(clamp(int2(uv * float2(width, height)),
        0, int2(width - 1u, height - 1u)), 0));
  }
  float4 emission = float4(rec.emissiveOpacity.rgb, 1.0f);
  if (rec.emissiveMapIndex != 0u) {
    Texture2D<float4> map = ResourceDescriptorHeap[
        NonUniformResourceIndex(rec.emissiveMapIndex)];
    uint ew, eh;
    map.GetDimensions(ew, eh);
    emission.rgb *= map.Load(int3(clamp(int2(uv * float2(ew, eh)),
        0, int2(ew - 1u, eh - 1u)), 0)).rgb;
  }
  outSurface.position = worldPosition;
  outSurface.normal = normalize(worldNormal + float3(0.0f, 1.0e-8f, 0.0f));
  outSurface.uv = uv;
  outSurface.baseColor = baseColor.rgb;
  outSurface.alpha = baseColor.a;
  outSurface.emission = emission.rgb;
  outSurface.roughness = rec.surface.x;
  outSurface.metalness = rec.surface.y;
  outSurface.alphaTest = rec.surface.z;
  outSurface.instanceId = instanceId;
  return outSurface;
}

bool RTAcceptHit(StructuredBuffer<RTSceneRecord> table, uint instanceId,
                 uint primitiveIndex, float2 bary) {
  RTSurface surface = RTEvaluateSurface(table, instanceId, primitiveIndex, bary);
  return surface.alpha >= surface.alphaTest;
}
`;

export const RT_SURFACE_STRUCT = `
struct RTSurface {
  float3 position;
  uint instanceId;
  float3 normal;
  float alpha;
  float2 uv;
  float2 pad;
  float3 baseColor;
  float roughness;
  float3 emission;
  float metalness;
  float alphaTest;
  float pad2;
};
`;
