import { MATERIAL_FLAG } from '../material_flags.mjs';
import { materialFamily } from '../three_dialect_extractor.mjs';
import {
  applyDeclarativeInstanceFlags,
  applyDeclarativeMaterialFlags,
} from './material_declarative.mjs';
import {
  uniformLocalEulerRotation,
} from './tsl_lowering.mjs';

const ALPHA_MODE_OPAQUE = 0;
const ALPHA_MODE_MASK = 1;
const ALPHA_MODE_BLEND = 2;

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

export function explicitFlagConfig(material) {
  const materialConfig = material?.casimirMaterial;
  const textureConfig = material?.casimirTextures;
  const candidate = materialConfig ?? textureConfig;
  return candidate && Number.isFinite(Number(candidate.flags))
    ? candidate
    : null;
}

export function isBasicMaterial(material) {
  return material?.isMeshBasicMaterial === true ||
    material?.isMeshBasicNodeMaterial === true;
}

export function isPhysicalMaterial(material) {
  return material?.isMeshPhysicalMaterial === true ||
    material?.isMeshPhysicalNodeMaterial === true;
}

export function isLambertMaterial(material) {
  return material?.isMeshLambertMaterial === true ||
    material?.isMeshLambertNodeMaterial === true;
}

export function isPhongMaterial(material) {
  return material?.isMeshPhongMaterial === true ||
    material?.isMeshPhongNodeMaterial === true;
}

export function isToonMaterial(material) {
  return materialFamily(material) === 'MeshToonMaterial';
}

export function isMatcapMaterial(material) {
  return materialFamily(material) === 'MeshMatcapMaterial';
}

export function isNormalViewMaterial(material) {
  return materialFamily(material) === 'MeshNormalMaterial';
}

export function isDepthViewMaterial(material) {
  return materialFamily(material) === 'MeshDepthMaterial';
}

export function isDistanceViewMaterial(material) {
  return materialFamily(material) === 'MeshDistanceMaterial';
}

export function isShadowOnlyMaterial(material) {
  return materialFamily(material) === 'ShadowMaterial';
}

export function isUnlitMaterial(material) {
  return isBasicMaterial(material) ||
    isMatcapMaterial(material) ||
    isNormalViewMaterial(material) ||
    isDepthViewMaterial(material) ||
    isDistanceViewMaterial(material) ||
    isShadowOnlyMaterial(material);
}

export function isForwardDecalMaterial(material) {
  return material?.transparent === true &&
    material?.wireframe !== true &&
    material?.polygonOffset === true &&
    (Number(material?.polygonOffsetFactor) < 0 ||
      Number(material?.polygonOffsetUnits) < 0);
}

export function deriveMaterialFlags(material, automaticFlags = 0) {
  const explicit = explicitFlagConfig(material);
  if (explicit) {
    return (
      (Number(explicit.flags) >>> 0) |
      (material?.depthTest === false &&
       material?.colorWrite !== false &&
       material?.stencilWrite !== true
        ? MATERIAL_FLAG.DEPTH_TEST_DISABLED
        : 0)
    ) >>> 0;
  }
  let flags = Number(automaticFlags) >>> 0;
  if (material?.side === 2 || material?.transparent === true) {
    flags |= MATERIAL_FLAG.DOUBLE_SIDED;
  }
  if (isUnlitMaterial(material)) {
    flags |= MATERIAL_FLAG.UNLIT;
  }
  if (material?.vertexColors === true) {
    flags |= MATERIAL_FLAG.HAS_VERTEX_COLORS;
  }
  flags &= ~(3 << MATERIAL_FLAG.ALPHA_SHIFT);
  if (isPhysicalMaterial(material) &&
      finite(material?.transmission) > 0.01) {
    flags |= ALPHA_MODE_BLEND << MATERIAL_FLAG.ALPHA_SHIFT;
  } else if (material?.transparent === true ||
      finite(material?.opacity, 1) < 0.999) {
    flags |= ALPHA_MODE_BLEND << MATERIAL_FLAG.ALPHA_SHIFT;
  } else if (finite(material?.alphaTest) > 0) {
    flags |= ALPHA_MODE_MASK << MATERIAL_FLAG.ALPHA_SHIFT;
  } else {
    flags |= ALPHA_MODE_OPAQUE << MATERIAL_FLAG.ALPHA_SHIFT;
  }
  if (material?.depthTest === false &&
      material?.colorWrite !== false &&
      material?.stencilWrite !== true) {
    flags |= MATERIAL_FLAG.DEPTH_TEST_DISABLED;
  }
  if (isForwardDecalMaterial(material)) {
    flags = (flags & ~3) | 3;
  }
  return applyDeclarativeMaterialFlags(material, flags);
}

export function explicitInstanceFlags(object, material) {
  const sources = [
    object?.casimirInstanceFlags,
    object?.userData?.casimirInstanceFlags,
    material?.casimirInstanceFlags,
    material?.userData?.casimirInstanceFlags,
  ];
  const value = sources.find((candidate) =>
    Number.isFinite(Number(candidate))
  );
  return applyDeclarativeInstanceFlags(
    object,
    material,
    Number(value) >>> 0,
  );
}

export function isCustomMaterialForGbuffer(material) {
  if (!material) return false;
  if (material.isCasimirHLSLMaterial === true ||
      material.isCasimirNodeMaterial === true) return true;
  if (uniformLocalEulerRotation(material)) return false;
  if ([
    'colorNode',
    'positionNode',
    'normalNode',
    'emissiveNode',
    'roughnessNode',
    'metalnessNode',
    'opacityNode',
    'alphaTestNode',
    'outputNode',
    'fragmentNode',
    'vertexNode',
    'backdropNode',
    'backdropAlphaNode',
  ].some((name) => material[name] != null)) return true;
  if (material.isShaderMaterial === true ||
      material.isRawShaderMaterial === true) return true;
  const onBefore = material.onBeforeCompile;
  const unwrapped = onBefore?.__casimirOriginalOnBeforeCompile ?? onBefore;
  const prototype = material.constructor?.prototype?.onBeforeCompile;
  return typeof unwrapped === 'function' && unwrapped !== prototype &&
    !/^\s*(?:function\s*\w*\s*\([^)]*\)|(?:\([^)]*\)|[A-Za-z_$]\w*)\s*=>)\s*\{\s*\}\s*$/.test(
      String(unwrapped),
    );
}
