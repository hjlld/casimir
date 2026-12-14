export const LINE_MS_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

struct LineVertex {
  float4 position : SV_Position;
  float4 color : TEXCOORD0;
  float edgeDist : TEXCOORD1;
};

float4x4 CasimirLineLoadMatrix(ByteAddressBuffer frame, uint offset) {
  return float4x4(
      asfloat(frame.Load4(offset + 0u)),
      asfloat(frame.Load4(offset + 16u)),
      asfloat(frame.Load4(offset + 32u)),
      asfloat(frame.Load4(offset + 48u)));
}

[outputtopology("triangle")]
[numthreads(16, 1, 1)]
void MSMain(in uint3 groupId : SV_GroupID,
            in uint3 groupThread : SV_GroupThreadID,
            out vertices LineVertex vertices[64],
            out indices uint3 triangles[32]) {
  uint frameSrv = gParams[0].x;
  uint lineSrv = gParams[0].y;
  uint lineCount = gParams[0].z;
  uint lineBase = gParams[1].x;
  uint lineIndex = lineBase + groupId.x * 16u + groupThread.x;
  uint localCount = min(16u, lineCount - groupId.x * 16u);
  SetMeshOutputCounts(localCount * 4u, localCount * 2u);
  if (groupThread.x >= localCount) return;

  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  ByteAddressBuffer lines =
      ResourceDescriptorHeap[NonUniformResourceIndex(lineSrv)];
  uint offset = lineIndex * 64u;
  float3 point0 = asfloat(lines.Load3(offset));
  float width = max(asfloat(lines.Load(offset + 12u)), 0.5);
  float3 point1 = asfloat(lines.Load3(offset + 16u));
  uint flags = lines.Load(offset + 28u);
  float4 color0 = asfloat(lines.Load4(offset + 32u));
  float4 color1 = asfloat(lines.Load4(offset + 48u));
  float4x4 viewProjection = CasimirLineLoadMatrix(frame, 0u);
  float4 clip0 = mul(float4(point0, 1.0), viewProjection);
  float4 clip1 = mul(float4(point1, 1.0), viewProjection);
  uint baseVertex = groupThread.x * 4u;
  uint triangleBase = groupThread.x * 2u;
  if (clip0.w <= 1.0e-4 || clip1.w <= 1.0e-4) {
    LineVertex emptyVertex;
    emptyVertex.position = float4(0.0, 0.0, 0.0, 0.0);
    emptyVertex.color = float4(0.0, 0.0, 0.0, 0.0);
    emptyVertex.edgeDist = 0.0;
    for (uint clipVertex = 0u; clipVertex < 4u; ++clipVertex) {
      vertices[baseVertex + clipVertex] = emptyVertex;
    }
    triangles[triangleBase] = uint3(0u, 0u, 0u);
    triangles[triangleBase + 1u] = uint3(0u, 0u, 0u);
    return;
  }
  uint2 screenSize = max(asuint(frame.Load2(224u)), 1u);
  float2 screen0 = (clip0.xy / clip0.w * 0.5 + 0.5) *
      float2(screenSize);
  float2 screen1 = (clip1.xy / clip1.w * 0.5 + 0.5) *
      float2(screenSize);
  float2 direction = screen1 - screen0;
  if (dot(direction, direction) <= 1.0e-6) {
    LineVertex emptyVertex;
    emptyVertex.position = float4(0.0, 0.0, 0.0, 0.0);
    emptyVertex.color = float4(0.0, 0.0, 0.0, 0.0);
    emptyVertex.edgeDist = 0.0;
    for (uint directionVertex = 0u;
         directionVertex < 4u;
         ++directionVertex) {
      vertices[baseVertex + directionVertex] = emptyVertex;
    }
    triangles[triangleBase] = uint3(0u, 0u, 0u);
    triangles[triangleBase + 1u] = uint3(0u, 0u, 0u);
    return;
  }
  direction = normalize(direction);
  float2 normal = float2(-direction.y, direction.x);
  float2 ndcOffset = normal * width * 0.5 * 2.0 /
      float2(screenSize);
  LineVertex output;
  output.color = color0;
  output.edgeDist = -1.0;
  output.position = float4(
      clip0.xy - ndcOffset * clip0.w, clip0.z, clip0.w);
  vertices[baseVertex] = output;
  output.edgeDist = 1.0;
  output.position = float4(
      clip0.xy + ndcOffset * clip0.w, clip0.z, clip0.w);
  vertices[baseVertex + 1u] = output;
  output.color = color1;
  output.position = float4(
      clip1.xy + ndcOffset * clip1.w, clip1.z, clip1.w);
  vertices[baseVertex + 2u] = output;
  output.edgeDist = -1.0;
  output.position = float4(
      clip1.xy - ndcOffset * clip1.w, clip1.z, clip1.w);
  vertices[baseVertex + 3u] = output;
  triangles[triangleBase] = uint3(baseVertex, baseVertex + 1u, baseVertex + 2u);
  triangles[triangleBase + 1u] = uint3(baseVertex, baseVertex + 2u, baseVertex + 3u);
}

float4 PSMain(LineVertex input) : SV_Target {
  float coverage = 1.0 - smoothstep(0.72, 1.0, abs(input.edgeDist));
  float alpha = saturate(input.color.a * coverage);
  if (alpha <= 1.0e-5) discard;
  return float4(input.color.rgb, alpha);
}
`;
