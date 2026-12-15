// Declarative material.casimir / object.casimir encoder for SceneSyncBridge.
// Translates human-readable capability descriptors into MATERIAL_FLAG and INSTANCE_FLAG
// bitmasks while staying 100% backward-compatible with raw bitmask properties.

import {
  INSTANCE_FLAG,
  MATERIAL_FLAG,
} from '../material_flags.mjs';

function readDeclarativeConfig(target) {
  const direct = target?.casimir;
  if (direct && typeof direct === 'object') return direct;
  const userData = target?.userData?.casimir;
  if (userData && typeof userData === 'object') return userData;
  return null;
}

/**
 * Applies declarative `material.casimir` (or `material.userData.casimir`) flags
 * on top of derived material bitmask flags.
 */
export function applyDeclarativeMaterialFlags(material, baseFlags = 0) {
  const cfg = readDeclarativeConfig(material);
  if (!cfg) return Number(baseFlags) >>> 0;
  let flags = Number(baseFlags) >>> 0;

  if (cfg.doubleSided === true) flags |= MATERIAL_FLAG.DOUBLE_SIDED;
  else if (cfg.doubleSided === false) flags &= ~MATERIAL_FLAG.DOUBLE_SIDED;

  if (cfg.unlit === true) flags |= MATERIAL_FLAG.UNLIT;
  else if (cfg.unlit === false) flags &= ~MATERIAL_FLAG.UNLIT;

  if (cfg.flatShading === true) flags |= MATERIAL_FLAG.FLAT_SHADING;
  else if (cfg.flatShading === false) flags &= ~MATERIAL_FLAG.FLAT_SHADING;

  if (cfg.wireframe === true) flags |= MATERIAL_FLAG.WIREFRAME;
  else if (cfg.wireframe === false) flags &= ~MATERIAL_FLAG.WIREFRAME;

  if (cfg.diffuseWrap === true) flags |= MATERIAL_FLAG.DIFFUSE_WRAP;
  else if (cfg.diffuseWrap === false) flags &= ~MATERIAL_FLAG.DIFFUSE_WRAP;

  if (cfg.subsurfaceTint === true) flags |= MATERIAL_FLAG.SUBSURFACE_TINT;
  else if (cfg.subsurfaceTint === false) flags &= ~MATERIAL_FLAG.SUBSURFACE_TINT;

  if (cfg.normalGreenFlip === true) flags |= MATERIAL_FLAG.NORMAL_GREEN_FLIP;
  else if (cfg.normalGreenFlip === false) flags &= ~MATERIAL_FLAG.NORMAL_GREEN_FLIP;

  if (cfg.normalXFlip === true) flags |= MATERIAL_FLAG.NORMAL_X_FLIP;
  else if (cfg.normalXFlip === false) flags &= ~MATERIAL_FLAG.NORMAL_X_FLIP;

  if (cfg.invertMetallicAlpha === true) flags |= MATERIAL_FLAG.INVERT_METALLIC_ALPHA;
  else if (cfg.invertMetallicAlpha === false) flags &= ~MATERIAL_FLAG.INVERT_METALLIC_ALPHA;

  if (cfg.metallicAlphaSss === true) flags |= MATERIAL_FLAG.METALLIC_ALPHA_SSS;
  else if (cfg.metallicAlphaSss === false) flags &= ~MATERIAL_FLAG.METALLIC_ALPHA_SSS;

  if (cfg.depthTest === false) flags |= MATERIAL_FLAG.DEPTH_TEST_DISABLED;
  else if (cfg.depthTest === true) flags &= ~MATERIAL_FLAG.DEPTH_TEST_DISABLED;

  return flags >>> 0;
}

/**
 * Applies declarative `object.casimir` / `material.casimir` instance flags
 * on top of raw `casimirInstanceFlags`.
 */
export function applyDeclarativeInstanceFlags(object, material, baseFlags = 0) {
  let flags = Number(baseFlags) >>> 0;
  for (const cfg of [readDeclarativeConfig(material), readDeclarativeConfig(object)]) {
    if (!cfg) continue;
    if (cfg.dynamicReceiver === true) flags |= INSTANCE_FLAG.DYNAMIC_RECEIVER;
    else if (cfg.dynamicReceiver === false) flags &= ~INSTANCE_FLAG.DYNAMIC_RECEIVER;

    if (cfg.disableDynamicSelfShadow === true || cfg.selfShadow === false) {
      flags |= INSTANCE_FLAG.DISABLE_DYNAMIC_SELF_SHADOW;
    } else if (cfg.disableDynamicSelfShadow === false || cfg.selfShadow === true) {
      flags &= ~INSTANCE_FLAG.DISABLE_DYNAMIC_SELF_SHADOW;
    }

    if (cfg.depthTest === false) flags |= INSTANCE_FLAG.DEPTH_TEST_DISABLED;
    else if (cfg.depthTest === true) flags &= ~INSTANCE_FLAG.DEPTH_TEST_DISABLED;
  }
  return flags >>> 0;
}
