export const DUAL_KAWASE_BLOOM_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
SamplerState CasimirLinearClamp : register(s0);

float CasimirBloomLuminance(float3 color) {
  return dot(color, float3(0.2126, 0.7152, 0.0722));
}

float3 CasimirBloomPrefilter(float3 color, float threshold, float knee) {
  float brightness = max(max(color.r, color.g), color.b);
  float soft = clamp(brightness - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / max(4.0 * knee + 1.0e-5, 1.0e-5);
  float contribution = max(brightness - threshold, soft) /
      max(brightness, 1.0e-5);
  return color * contribution;
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  Texture2D<float4> source =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  Texture2D<float4> detail =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].z)];
  RWTexture2D<float4> destination =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].w)];
  uint mode = gParams[1].x;
  uint2 destinationSize;
  destination.GetDimensions(destinationSize.x, destinationSize.y);
  if (threadId.x >= destinationSize.x ||
      threadId.y >= destinationSize.y) return;
  uint sourceWidth;
  uint sourceHeight;
  uint sourceLevels;
  source.GetDimensions(0u, sourceWidth, sourceHeight, sourceLevels);
  float2 uv = (float2(threadId.xy) + 0.5) /
      float2(destinationSize);
  float2 texel = 1.0 / float2(sourceWidth, sourceHeight);
  float threshold = max(asfloat(frame.Load(372u)), 0.0);
  float knee = max(asfloat(frame.Load(1092u)), 0.001);
  float radius = max(asfloat(frame.Load(1096u)), 0.25);
  if (mode == 0u) {
    static const float2 offsets[4] = {
      float2(-0.5, -0.5), float2(0.5, -0.5),
      float2(-0.5, 0.5), float2(0.5, 0.5)
    };
    float3 accumulated = 0.0;
    float weightSum = 0.0;
    for (uint tap = 0u; tap < 4u; ++tap) {
      float3 value = CasimirBloomPrefilter(
          source.SampleLevel(
              CasimirLinearClamp, uv + offsets[tap] * texel, 0.0).rgb,
          threshold, knee);
      float weight = 1.0 / (1.0 + CasimirBloomLuminance(value));
      accumulated += value * weight;
      weightSum += weight;
    }
    destination[threadId.xy] =
        float4(accumulated / max(weightSum, 1.0e-5), 1.0);
    return;
  }
  if (mode == 1u) {
    float3 center = source.SampleLevel(
        CasimirLinearClamp, uv, 0.0).rgb;
    float3 corners = source.SampleLevel(
        CasimirLinearClamp, uv + float2(-0.5, -0.5) * texel * radius, 0.0).rgb;
    corners += source.SampleLevel(
        CasimirLinearClamp, uv + float2(0.5, -0.5) * texel * radius, 0.0).rgb;
    corners += source.SampleLevel(
        CasimirLinearClamp, uv + float2(-0.5, 0.5) * texel * radius, 0.0).rgb;
    corners += source.SampleLevel(
        CasimirLinearClamp, uv + float2(0.5, 0.5) * texel * radius, 0.0).rgb;
    destination[threadId.xy] =
        float4(center * 0.5 + corners * 0.125, 1.0);
    return;
  }
  float3 accumulated = 0.0;
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      float weight = (x == 0 ? 2.0 : 1.0) *
          (y == 0 ? 2.0 : 1.0);
      accumulated += source.SampleLevel(
          CasimirLinearClamp,
          uv + float2(x, y) * texel * radius,
          0.0).rgb * weight;
    }
  }
  accumulated /= 16.0;
  float3 detailValue = detail.Load(int3(threadId.xy, 0)).rgb;
  destination[threadId.xy] =
      float4(accumulated * 0.72 + detailValue * 0.35, 1.0);
}
`;
