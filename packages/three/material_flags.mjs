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
  UNLIT: 1 << 17,
  HAS_VERTEX_COLORS: 1 << 18,
  DEPTH_TEST_DISABLED: 1 << 19,
  FLAT_SHADING: 1 << 20,
  WIREFRAME: 1 << 21,
});

export const INSTANCE_FLAG = Object.freeze({
  DYNAMIC_RECEIVER: 1 << 1,
  DISABLE_DYNAMIC_SELF_SHADOW: 1 << 2,
  DEPTH_TEST_DISABLED: 1 << 3,
});

export const GBUFFER_FEATURE = Object.freeze({
  DYNAMIC_RECEIVER: 1 << 0,
  DIFFUSE_WRAP: 1 << 1,
  SUBSURFACE_TINT: 1 << 2,
  DISABLE_DYNAMIC_SELF_SHADOW: 1 << 3,
  UNLIT: 1 << 4,
  TOON: 1 << 11,
});

export const EXT_FLAG = Object.freeze({
  HAS_UV_TRANSFORM: 1 << 0,
  UNLIT: 1 << 1,
  HAS_VERTEX_COLORS: 1 << 2,
  CLEARCOAT: 1 << 3,
  TRANSMISSION: 1 << 4,
  PHYSICAL: 1 << 5,
  LAMBERT: 1 << 6,
  PHONG: 1 << 7,
  CLEARCOAT_NORMAL: 1 << 8,
  TOON: 1 << 9,
  MATCAP: 1 << 10,
  NORMAL_VIEW: 1 << 11,
  DEPTH_VIEW: 1 << 12,
  DISTANCE_VIEW: 1 << 13,
  SHADOW_ONLY: 1 << 14,
  CLIPPING: 1 << 15,
  CLIP_INTERSECTION: 1 << 16,
  CLIP_SHADOWS: 1 << 17,
  DEPTH_PACK_RGBA: 1 << 18,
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
  if ((material & MATERIAL_FLAG.UNLIT) !== 0) {
    features |= GBUFFER_FEATURE.UNLIT;
  }
  return features >>> 0;
}
