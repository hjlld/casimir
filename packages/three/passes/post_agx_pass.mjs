export const POST_AGX_HLSL = String.raw`
static const uint CASIMIR_TONE_MAPPING_LINEAR = 1u;
static const uint CASIMIR_TONE_MAPPING_REINHARD = 2u;
static const uint CASIMIR_TONE_MAPPING_CINEON = 3u;
static const uint CASIMIR_TONE_MAPPING_ACES = 4u;
static const uint CASIMIR_TONE_MAPPING_AGX = 6u;
static const uint CASIMIR_TONE_MAPPING_NEUTRAL = 7u;

float3 CasimirAgxToneMap(float3 color) {
  const float3x3 inputMatrix = float3x3(
      0.842479062253094, 0.0423282422610123, 0.0423756549057051,
      0.0784335999999992, 0.878468636469772, 0.0784336,
      0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const float3x3 outputMatrix = float3x3(
      1.19687900512017, -0.0528968517574562, -0.0529716355144438,
      -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
      -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  color = max(mul(inputMatrix, color), 0.0);
  color = clamp((color * (color + 0.0245786) - 0.000090537) /
                (color * (0.983729 * color + 0.4329510) + 0.238081),
                0.0, 1.0);
  return saturate(mul(outputMatrix, color));
}

float3 CasimirNeutralToneMap(float3 color) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = 0.15;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08
      ? x - 6.25 * x * x
      : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < startCompression) return color;
  const float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * exp(-(peak - startCompression) / d);
  float newPeakMix = lerp(
      newPeak,
      saturate(newPeak - 0.25 * (1.0 - exp(-newPeak))),
      saturate(desaturation + (x - color.r) * 100.0));
  color *= newPeakMix / peak;
  return color;
}

float3 CasimirCineonToneMap(float3 color) {
  color = max(1.04 * color - 0.04, 0.0);
  return 1.0 - exp(-color);
}

float3 CasimirAcesFilmicToneMap(float3 color) {
  const float3x3 inputMatrix = float3x3(
      0.59719, 0.07600, 0.02840,
      0.35458, 0.90834, 0.13383,
      0.04823, 0.01566, 0.83777);
  const float3x3 outputMatrix = float3x3(
      1.60475, -0.10208, -0.00327,
      -0.53108, 1.10813, -0.07276,
      -0.07367, -0.00605, 1.07602);
  color *= 1.0 / 0.6;
  color = mul(color, inputMatrix);
  float3 a = color * (color + 0.0245786) - 0.000090537;
  float3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  return saturate(mul(a / b, outputMatrix));
}

float3 CasimirApplyThreeToneMapping(float3 color, uint mode) {
  if (mode == CASIMIR_TONE_MAPPING_LINEAR) return saturate(color);
  if (mode == CASIMIR_TONE_MAPPING_REINHARD) {
    return color / (1.0.xxx + max(color, 0.0));
  }
  if (mode == CASIMIR_TONE_MAPPING_CINEON) {
    return saturate(CasimirCineonToneMap(color));
  }
  if (mode == CASIMIR_TONE_MAPPING_ACES) {
    return CasimirAcesFilmicToneMap(color);
  }
  if (mode == CASIMIR_TONE_MAPPING_NEUTRAL) {
    return saturate(CasimirNeutralToneMap(color));
  }
  if (mode == CASIMIR_TONE_MAPPING_AGX) {
    return CasimirAgxToneMap(color);
  }
  return color;
}

float3 CasimirLinearToSrgbPost(float3 color) {
  float3 low = color * 12.92;
  float3 high = 1.055 * pow(max(color, 0.0), 1.0 / 2.4) - 0.055;
  return select(color <= 0.0031308, low, high);
}

float3 CasimirHashColor(float3 value) {
  float3 p = frac(value * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return frac((p.xxy + p.yzz) * p.zyx);
}

float3 CasimirTentTap(
    Texture2D<float4> source,
    int2 pixel,
    uint2 size,
    int radius,
    float threshold) {
  float3 accumulated = 0.0;
  float totalWeight = 0.0;
  const int2 offsets[4] = {
    int2(-radius, 0), int2(radius, 0),
    int2(0, -radius), int2(0, radius)
  };
  for (uint index = 0u; index < 4u; ++index) {
    int2 coordinate = clamp(pixel + offsets[index],
        int2(0, 0), int2(size) - 1);
    float3 value = source.Load(int3(coordinate, 0)).rgb;
    float3 knee = max(value - threshold, 0.0) /
        max(value - threshold + threshold, 1.0e-4);
    accumulated += value * knee;
    totalWeight += 1.0;
  }
  return accumulated / totalWeight;
}

float3 CasimirSoftBloomTap(
    Texture2D<float4> source,
    int2 pixel,
    uint2 size,
    int radius,
    float threshold) {
  float3 accumulated = 0.0;
  const int2 offsets[2] = { int2(-radius, 0), int2(radius, 0) };
  for (uint index = 0u; index < 2u; ++index) {
    int2 coordinate = clamp(
        pixel + offsets[index], int2(0, 0), int2(size) - 1);
    float3 value = source.Load(int3(coordinate, 0)).rgb;
    float3 knee = max(value - threshold, 0.0) /
        max(value - threshold + threshold, 1.0e-4);
    accumulated += value * knee;
  }
  return accumulated * 0.5;
}

float3 CasimirPhysicalBloom(
    Texture2D<float4> source,
    int2 pixel,
    uint2 size,
    float threshold,
    float strength,
    uint levels) {
  float3 center = source.Load(int3(pixel, 0)).rgb;
  float3 prefiltered = max(center - threshold, 0.0) /
      max(center - threshold + threshold, 1.0e-4);
  prefiltered *= center;
  float3 bloom = prefiltered * 0.22;
  bloom += CasimirSoftBloomTap(source, pixel, size, 6, threshold) * 0.22;
  if (levels >= 2u) {
    bloom += CasimirTentTap(source, pixel, size, 5, threshold) * 0.18;
  }
  if (levels >= 3u) {
    bloom += CasimirTentTap(source, pixel, size, 11, threshold) * 0.14;
  }
  if (levels >= 4u) {
    bloom += CasimirTentTap(source, pixel, size, 23, threshold) * 0.11;
  }
  return bloom * strength;
}

float3 CasimirApplyGrade(
    float3 color,
    ByteAddressBuffer frame,
    uint2 pixel) {
  float3 lift = asfloat(frame.Load3(396u));
  float3 gamma = max(asfloat(frame.Load3(420u)), 0.01);
  float3 gain = max(asfloat(frame.Load3(432u)), 0.0);
  float saturation = asfloat(frame.Load(444u));
  float contrast = asfloat(frame.Load(448u));
  float grainAmount = asfloat(frame.Load(452u));
  float3 shadowTint = asfloat(frame.Load3(408u));
  color = saturate(color + lift * (1.0 - color));
  color *= gain;
  color = pow(max(color, 0.0), 1.0 / gamma);
  float luminance = dot(color, float3(0.2126, 0.7152, 0.0722));
  color = lerp(luminance.xxx, color, saturation);
  color = (color - 0.18) * contrast + 0.18;
  float shadowMask = 1.0 - smoothstep(0.0, 0.42, luminance);
  color *= 1.0 + shadowTint * shadowMask;
  float2 centered = (float2(pixel) + 0.5) /
      max(float2(asuint(frame.Load2(224u))), 1.0) * 2.0 - 1.0;
  float vignette = 1.0 - asfloat(frame.Load(384u)) *
      pow(saturate(dot(centered, centered) * 0.55), 1.35);
  color *= saturate(vignette);
  float grain = CasimirHashColor(float3(pixel,
      (float)frame.Load(488u))).x - 0.5;
  color += grain * grainAmount;
  return saturate(color);
}
`;
