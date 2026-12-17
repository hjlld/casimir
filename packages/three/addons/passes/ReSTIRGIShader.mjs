import { RT_COMMON_HEADER } from './RTShaderLibrary.mjs';

export function buildRestirGiShader() {
  return `${RT_COMMON_HEADER}
struct GIReservoir {
  float3 samplePosition;
  uint M;
  float3 sampleNormal;
  float weightSum;
  float3 radiance;
  float targetPdf;
};
[numthreads(8,8,1)] void Main(uint3 id : SV_DispatchThreadID) {
  if (id.x >= g2.z || id.y >= g2.w) return;
  float2 size = float2(g2.z, g2.w);
  float2 uv = (float2(id.xy) + 0.5f) / size;
  float3 origin;
  RTSurface surface = RTScreenSurface(id.xy, origin);
  RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[g0.x];
  StructuredBuffer<RTSceneRecord> table = ResourceDescriptorHeap[g0.y];
  StructuredBuffer<LightData> lights = ResourceDescriptorHeap[g1.w];
  RWStructuredBuffer<GIReservoir> current =
      ResourceDescriptorHeap[g2.y];
  StructuredBuffer<GIReservoir> previous =
      ResourceDescriptorHeap[max(g2.x, 1u)];
  uint seed = id.x + id.y * g2.z + g3.w * 2891336453u;
  GIReservoir reservoir = (GIReservoir)0;
  if (surface.alpha > 0.0f) {
    float3 bounce = RTCosineDirection(surface.normal,
        RTUnit3(seed).xy);
    RTHit hit = RTTrace(tlas, table, surface.position +
        surface.normal * config.y, bounce, config.x, 0x01u);
    float3 radiance = RTSky(bounce);
    if (hit.hit) {
      radiance = hit.surface.emission;
      uint lightCount = g3.x;
      if (lightCount > 0u) {
        uint selected = min((uint)(RTUnit(seed + 31u) * lightCount),
            lightCount - 1u);
        LightData light = lights[selected];
        float3 toLight = light.directionIntensity.xyz;
        float attenuation = 1.0f;
        if (light.colorType.w > 0.5f) {
          float3 delta = light.positionRange.xyz - hit.surface.position;
          float d2 = max(dot(delta, delta), 1.0e-4f);
          toLight = delta * rsqrt(d2);
          attenuation = 1.0f / (1.0f + d2);
        }
        if (!RTTraceVisibility(tlas, table, hit.surface.position +
            hit.surface.normal * config.y, normalize(toLight), 10000.0f, 0x02u)) {
          radiance += hit.surface.baseColor * light.colorType.rgb *
              light.directionIntensity.w * attenuation *
              max(dot(hit.surface.normal, normalize(toLight)), 0.0f) /
              3.14159265f;
        }
      }
    }
    reservoir.samplePosition = hit.hit ? hit.surface.position :
        surface.position + bounce * max(config.x, 1.0f);
    reservoir.sampleNormal = hit.hit ? hit.surface.normal : -bounce;
    reservoir.radiance = radiance;
    reservoir.targetPdf = max(dot(radiance,
        float3(0.2126f, 0.7152f, 0.0722f)), 1.0e-4f);
    reservoir.weightSum = 1.0f;
    reservoir.M = 1u;
    float2 previousUv = uv - RTLoad4(g1.y, id.xy).xy;
    if (g2.x != 0u && all(previousUv >= 0.0f) &&
        all(previousUv < 1.0f)) {
      int2 previousPixel = int2(previousUv * size);
      GIReservoir old = previous[previousPixel.y * (int)g2.z +
          previousPixel.x];
      uint oldM = min(old.M, 20u);
      float facing = saturate(dot(surface.normal,
          normalize(old.samplePosition - surface.position)));
      if (oldM > 0u && old.weightSum > 0.0f && facing > 0.0f) {
        reservoir.weightSum += old.weightSum / float(max(oldM, 1u)) *
            min(facing * 4.0f, 1.0f);
        reservoir.M += oldM;
      }
    }
    for (uint j = 0u; j < 3u; ++j) {
      int radius = 12;
      int2 offset = int2((int)(RTUnit(seed + j * 53u) * float(radius * 2 + 1)) - radius,
          (int)(RTUnit(seed + j * 71u + 9u) * float(radius * 2 + 1)) - radius);
      int2 neighborPixel = clamp(int2(id.xy) + offset, 0, int2(size) - 1);
      if (g2.x != 0u) {
        GIReservoir old = previous[neighborPixel.y * (int)g2.z +
            neighborPixel.x];
        if (min(old.M, 20u) > 0u && old.weightSum > 0.0f &&
            dot(surface.normal, old.sampleNormal) > 0.0f) {
          reservoir.weightSum += old.weightSum / float(max(old.M, 1u));
          reservoir.M += min(old.M, 20u);
        }
      }
    }
    reservoir.radiance *= reservoir.weightSum /
        (float(max(reservoir.M, 1u)) * max(reservoir.targetPdf, 1.0e-6f));
  }
  current[id.y * g2.z + id.x] = reservoir;
  RTStore(g1.z, id.xy, float4(reservoir.radiance, 1.0f));
}`;
}
