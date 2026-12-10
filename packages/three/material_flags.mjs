// Public material and instance capability bits shared by the JS bridge and TSL shaders.
export const MATERIAL_FLAG = Object.freeze({
  SHADER_SHIFT: 0,
  ALPHA_SHIFT: 2,
  DOUBLE_SIDED: 1 << 4,
  NORMAL_GREEN_FLIP: 1 << 5,
  NORMAL_MAP_SHIFT: 6,
  METALLIC_AO_SHIFT: 8,
  HAS_BASE_COLOR: 1 << 10,
  HAS_EMISSIVE: 1 << 11,
  INVERT_METALLIC_ALPHA: 1 << 12,
  NORMAL_X_FLIP: 1 << 13,
  METALLIC_ALPHA_SSS: 1 << 14,
  DIFFUSE_WRAP: 1 << 15,
  SUBSURFACE_TINT: 1 << 16,
});

export const INSTANCE_FLAG = Object.freeze({
  DYNAMIC_RECEIVER: 1 << 1,
  DISABLE_DYNAMIC_SELF_SHADOW: 1 << 2,
});

export const GBUFFER_FEATURE = Object.freeze({
  DYNAMIC_RECEIVER: 1 << 0,
  DIFFUSE_WRAP: 1 << 1,
  SUBSURFACE_TINT: 1 << 2,
  DISABLE_DYNAMIC_SELF_SHADOW: 1 << 3,
});

export function encodeGBufferFeatureFlags(instanceFlags = 0, materialFlags = 0) {
  const instance = Number(instanceFlags) >>> 0;
  const material = Number(materialFlags) >>> 0;
  let features = 0;
  if ((instance & INSTANCE_FLAG.DYNAMIC_RECEIVER) !== 0) {
    features |= GBUFFER_FEATURE.DYNAMIC_RECEIVER;
  }
  if ((material & MATERIAL_FLAG.DIFFUSE_WRAP) !== 0) {
    features |= GBUFFER_FEATURE.DIFFUSE_WRAP;
  }
  if ((material & MATERIAL_FLAG.SUBSURFACE_TINT) !== 0) {
    features |= GBUFFER_FEATURE.SUBSURFACE_TINT;
  }
  if ((instance & INSTANCE_FLAG.DISABLE_DYNAMIC_SELF_SHADOW) !== 0) {
    features |= GBUFFER_FEATURE.DISABLE_DYNAMIC_SELF_SHADOW;
  }
  return features >>> 0;
}
