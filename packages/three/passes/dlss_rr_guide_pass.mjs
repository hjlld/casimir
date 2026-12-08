export const DLSS_RR_GUIDE_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 screenSize = asuint(frame.Load2(224u));
  if (threadId.x >= screenSize.x || threadId.y >= screenSize.y) return;
  int3 pixel = int3(threadId.xy, 0);
  Texture2D<float4> material = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(308u))];
  Texture2D<float4> motionInput = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(320u))];
  Texture2D<float> depthInput = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  Texture2D<float4> normalRoughInput = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];
  RWTexture2D<float> depthOut =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  RWTexture2D<float2> motionOut =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].z)];
  RWTexture2D<float4> diffuseOut =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].w)];
  RWTexture2D<float4> specularOut =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].x)];
  RWTexture2D<float4> normalRoughOut =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].y)];
  RWTexture2D<float> hitDistanceOut =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[1].z)];
  Texture2D<float4> reflectionRaw = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[1].w)];
  float4 materialValue = material.Load(pixel);
  float4 normalRough = normalRoughInput.Load(pixel);
  float3 albedo = max(materialValue.rgb, 0.0);
  float metallic = saturate(materialValue.a);
  float2 f = normalRough.xy * 2.0 - 1.0;
  float3 normal = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (normal.z < 0.0) normal.xy = (1.0 - abs(normal.yx)) * signs;
  normal = normalize(normal);
  float roughness = clamp(normalRough.z, 0.12, 1.0);
  float2 motion = motionInput.Load(pixel).xy;
  float4 reflection = reflectionRaw.Load(pixel);
  depthOut[threadId.xy] = depthInput.Load(pixel);
  motionOut[threadId.xy] = motion;
  diffuseOut[threadId.xy] = float4(albedo * (1.0 - metallic), 1.0);
  specularOut[threadId.xy] = float4(
      lerp(0.04.xxx, albedo, metallic), 1.0);
  normalRoughOut[threadId.xy] = float4(normal, roughness);
  hitDistanceOut[threadId.xy] =
      reflection.a > 0.0 ? reflection.a : 1000.0;
}
`;

export const DLSS_RR_GUIDE_AUX_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

float3 CasimirGuideAuxDecodeNormal(float2 encoded) {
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
  int3 pixel = int3(threadId.xy, 0);
  Texture2D<float4> normalRoughInput = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(312u))];
  Texture2D<float4> reflectionRaw = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[1].x)];
  RWTexture2D<float4> normalRoughOut =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  RWTexture2D<float> hitDistanceOut =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].z)];
  float4 normalRough = normalRoughInput.Load(pixel);
  float roughness = clamp(normalRough.z, 0.12, 1.0);
  float3 normal = CasimirGuideAuxDecodeNormal(normalRough.xy);
  float4 reflection = reflectionRaw.Load(pixel);
  normalRoughOut[threadId.xy] = float4(normal, roughness);
  hitDistanceOut[threadId.xy] =
      reflection.a > 0.0 ? reflection.a : 1000.0;
}
`;
