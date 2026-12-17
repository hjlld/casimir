import { RT_COMMON_HEADER } from './RTShaderLibrary.mjs';

export function buildRestirDiShader() {
  return `${RT_COMMON_HEADER}
struct DIReservoir {
  uint lightIndex;
  uint M;
  float weightSum;
  float targetPdf;
  float3 cachedContribution;
  float pad;
};
DIReservoir SampleCandidate(RTSurface surface, float3 viewDirection,
    StructuredBuffer<LightData> lights, uint lightCount, uint seed,
    out float targetPdf) {
  uint selected = min((uint)(RTUnit(seed) * lightCount), lightCount - 1u);
  LightData light = lights[selected];
  float3 toLight = light.directionIntensity.xyz;
  float attenuation = 1.0f;
  if (light.colorType.w > 0.5f) {
    float3 delta = light.positionRange.xyz - surface.position;
    float distanceSquared = max(dot(delta, delta), 1.0e-4f);
    toLight = delta * rsqrt(distanceSquared);
    attenuation = 1.0f / (1.0f + distanceSquared);
  }
  float3 rgb = surface.baseColor * light.colorType.rgb *
      light.directionIntensity.w * attenuation *
      max(dot(surface.normal, normalize(toLight)), 0.0f) / 3.14159265f;
  targetPdf = dot(rgb, float3(0.2126f, 0.7152f, 0.0722f));
  DIReservoir result = (DIReservoir)0;
  result.lightIndex = selected;
  result.cachedContribution = rgb;
  result.targetPdf = targetPdf;
  return result;
}
[numthreads(8,8,1)] void Main(uint3 id : SV_DispatchThreadID) {
  if (id.x >= g2.z || id.y >= g2.w) return;
  float2 size = float2(g2.z, g2.w);
  float2 uv = (float2(id.xy) + 0.5f) / size;
  float3 unusedOrigin;
  RTSurface surface = RTScreenSurface(id.xy, unusedOrigin);
  RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[g0.x];
  StructuredBuffer<RTSceneRecord> table = ResourceDescriptorHeap[g0.y];
  StructuredBuffer<LightData> lights = ResourceDescriptorHeap[g1.w];
  RWStructuredBuffer<DIReservoir> current =
      ResourceDescriptorHeap[g2.y];
  StructuredBuffer<DIReservoir> previous =
      ResourceDescriptorHeap[g2.x];
  uint lightCount = g3.x;
  uint seed = id.x + id.y * g2.z + g3.w * 747796405u;
  DIReservoir reservoir = (DIReservoir)0;
  if (lightCount > 0u && surface.alpha > 0.0f) {
    uint candidates = min(8u, lightCount);
    float selectedWeight = 0.0f;
    for (uint i = 0u; i < candidates; ++i) {
      float targetPdf;
      DIReservoir candidate = SampleCandidate(surface, float3(0,0,-1),
          lights, lightCount, seed + i * 97u, targetPdf);
      float weight = targetPdf * float(lightCount);
      float totalWeight = reservoir.weightSum + weight;
      uint totalM = reservoir.M + 1u;
      if (RTUnit(seed + i * 193u + 7u) * totalWeight < weight ||
          selectedWeight == 0.0f) {
        reservoir = candidate;
        selectedWeight = 1.0f;
      }
      reservoir.weightSum = totalWeight;
      reservoir.M = totalM;
    }
    reservoir.weightSum = max(reservoir.weightSum, 0.0f);
    float2 previousUv = uv -
        RTLoad4(g1.y, id.xy).xy;
    int2 previousPixel = int2(previousUv * size);
    if (g3.z != 0u && all(previousUv >= 0.0f) &&
        all(previousUv < 1.0f)) {
      DIReservoir old = previous[previousPixel.y * (int)g2.z +
          previousPixel.x];
      uint oldM = min(old.M, 20u);
      if (oldM > 0u && old.weightSum > 0.0f && old.lightIndex < lightCount) {
        float oldWeight = old.weightSum / float(max(oldM, 1u));
        reservoir.weightSum += oldWeight;
        reservoir.M += oldM;
      }
    }
    for (uint j = 0u; j < 3u; ++j) {
      int radius = 12;
      int2 offset = int2((int)(RTUnit(seed + j * 53u) * float(radius * 2 + 1)) - radius,
          (int)(RTUnit(seed + j * 71u + 9u) * float(radius * 2 + 1)) - radius);
      int2 neighborPixel = clamp(int2(id.xy) + offset, 0, int2(size) - 1);
      if (g3.z != 0u) {
        DIReservoir old = previous[neighborPixel.y * (int)g2.z +
            neighborPixel.x];
        uint oldM = min(old.M, 20u);
        if (oldM > 0u && old.weightSum > 0.0f &&
            old.lightIndex < lightCount) {
          float candidateWeight = old.weightSum / float(max(oldM, 1u));
          reservoir.weightSum += candidateWeight;
          reservoir.M += oldM;
        }
      }
    }
    if (reservoir.lightIndex < lightCount) {
      float3 toLight = lights[reservoir.lightIndex].directionIntensity.xyz;
      float maximum = 10000.0f;
      if (lights[reservoir.lightIndex].colorType.w > 0.5f) {
        toLight = lights[reservoir.lightIndex].positionRange.xyz -
            surface.position;
        maximum = max(length(toLight), 0.0f);
      }
      if (RTTraceVisibility(tlas, table, surface.position +
          surface.normal * config.y, normalize(toLight), maximum, 0x02u)) {
        reservoir.weightSum = 0.0f;
        reservoir.cachedContribution = 0.0f;
      }
    }
    float targetPdf;
    DIReservoir evaluated = SampleCandidate(surface, float3(0,0,-1),
        lights, lightCount, seed, targetPdf);
    float chosenPdf = reservoir.lightIndex == evaluated.lightIndex ?
        max(evaluated.targetPdf, 1.0e-6f) : max(reservoir.targetPdf, 1.0e-6f);
    float W = reservoir.weightSum /
        (float(max(reservoir.M, 1u)) * chosenPdf);
    current[id.y * g2.z + id.x] = reservoir;
    float3 shaded = reservoir.cachedContribution * W;
    if (any(isnan(shaded)) || any(isinf(shaded))) shaded = 0.0f;
    RTStore(g1.z, id.xy, float4(shaded, 1.0f));
    return;
  }
  current[id.y * g2.z + id.x] = reservoir;
  RTStore(g1.z, id.xy, float4(0.0f, 0.0f, 0.0f, 1.0f));
}`;
}
