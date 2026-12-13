import { extractThreeShaderProgram } from './shader_transpiler_bridge.mjs';

const WEBGL_MIN_REVISION = 155;
const WEBGPU_MIN_REVISION = 171;
const MATERIAL_TEXTURE_FIELDS = Object.freeze([
  'map',
  'normalMap',
  'clearcoatNormalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'envMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'lightMap',
  'gradientMap',
  'matcap',
]);
const NODE_TEXTURE_FIELDS = Object.freeze([
  'colorNode',
  'emissiveNode',
  'normalNode',
  'roughnessNode',
  'metalnessNode',
  'opacityNode',
  'aoNode',
  'envMapNode',
]);
const MATERIAL_FAMILIES = Object.freeze([
  ['isMeshPhysicalNodeMaterial', 'MeshPhysicalMaterial'],
  ['isMeshStandardNodeMaterial', 'MeshStandardMaterial'],
  ['isMeshToonNodeMaterial', 'MeshToonMaterial'],
  ['isMeshMatcapNodeMaterial', 'MeshMatcapMaterial'],
  ['isMeshNormalNodeMaterial', 'MeshNormalMaterial'],
  ['isMeshDepthNodeMaterial', 'MeshDepthMaterial'],
  ['isMeshDistanceNodeMaterial', 'MeshDistanceMaterial'],
  ['isShadowNodeMaterial', 'ShadowMaterial'],
  ['isPointsNodeMaterial', 'PointsMaterial'],
  ['isLineBasicNodeMaterial', 'LineBasicMaterial'],
  ['isLineDashedNodeMaterial', 'LineDashedMaterial'],
  ['isSpriteNodeMaterial', 'SpriteMaterial'],
  ['isMeshLambertNodeMaterial', 'MeshLambertMaterial'],
  ['isMeshPhongNodeMaterial', 'MeshPhongMaterial'],
  ['isMeshBasicNodeMaterial', 'MeshBasicMaterial'],
  ['isMeshPhysicalMaterial', 'MeshPhysicalMaterial'],
  ['isMeshStandardMaterial', 'MeshStandardMaterial'],
  ['isMeshToonMaterial', 'MeshToonMaterial'],
  ['isMeshMatcapMaterial', 'MeshMatcapMaterial'],
  ['isMeshNormalMaterial', 'MeshNormalMaterial'],
  ['isMeshDepthMaterial', 'MeshDepthMaterial'],
  ['isMeshDistanceMaterial', 'MeshDistanceMaterial'],
  ['isShadowMaterial', 'ShadowMaterial'],
  ['isPointsMaterial', 'PointsMaterial'],
  ['isLineDashedMaterial', 'LineDashedMaterial'],
  ['isLineBasicMaterial', 'LineBasicMaterial'],
  ['isSpriteMaterial', 'SpriteMaterial'],
  ['isMeshLambertMaterial', 'MeshLambertMaterial'],
  ['isMeshPhongMaterial', 'MeshPhongMaterial'],
  ['isMeshBasicMaterial', 'MeshBasicMaterial'],
]);

function isObject(value) {
  return value !== null && typeof value === 'object';
}

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function parseThreeRevision(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= 100 && value < 1000) return Math.trunc(value);
    if (value >= 0 && value < 1) return Math.trunc(value * 1000);
  }
  const match = String(value ?? '').match(/(?:^|[^0-9])r?(\d{3})(?:[^0-9]|$)/i);
  return match ? Number(match[1]) : 0;
}

function rendererApi(renderer) {
  if (renderer?.isWebGPURenderer === true ||
      renderer?.backend?.isWebGPUBackend === true) {
    return 'webgpu';
  }
  if (renderer?.isWebGLRenderer === true ||
      renderer?.backend?.isWebGLBackend === true) {
    return 'webgl';
  }
  if (renderer?.isWebGPURenderer === false &&
      renderer?.isWebGLRenderer === false &&
      typeof renderer?.render === 'function') {
    return 'unknown';
  }
  return 'unknown';
}

function rendererRevision(renderer, windowObject) {
  return parseThreeRevision(
    renderer?.__threeRevision ??
    renderer?.three?.REVISION ??
    renderer?.constructor?.REVISION ??
    windowObject?.__THREE__ ??
    windowObject?.THREE?.REVISION ??
    '',
  );
}

function rendererContext(renderer) {
  if (typeof renderer?.getContext !== 'function') return null;
  try {
    return renderer.getContext();
  } catch {
    return null;
  }
}

function isWebGl2Context(context) {
  if (!context) return null;
  const WebGL2 = globalThis.WebGL2RenderingContext;
  if (typeof WebGL2 === 'function' && context instanceof WebGL2) return true;
  const name = String(context.constructor?.name || '');
  if (name === 'WebGL2RenderingContext') return true;
  if (name === 'WebGLRenderingContext') return false;
  if (String(context.constructor?.name || '').includes('WebGL2')) return true;
  return null;
}

function hasModernColorManagement(renderer, windowObject) {
  return renderer?.outputColorSpace != null ||
    renderer?.outputEncoding == null ||
    windowObject?.THREE?.ColorManagement != null ||
    renderer?.capabilities?.isWebGL2 === true;
}

function hasLegacyColorManagement(renderer, windowObject) {
  return renderer?.outputEncoding != null &&
    renderer?.outputColorSpace == null &&
    windowObject?.THREE?.ColorManagement == null;
}

export function classifyThreeSupport({
  renderer = null,
  windowObject = null,
  context = undefined,
  isWebGL2 = undefined,
} = {}) {
  const api = rendererApi(renderer);
  const revision = rendererRevision(renderer, windowObject);
  const resolvedContext = context === undefined
    ? rendererContext(renderer)
    : context;
  const actualWebGl2 = isWebGL2 === undefined
    ? isWebGl2Context(resolvedContext)
    : isWebGL2;

  if (api === 'webgl') {
    if (actualWebGl2 === false ||
        renderer?.capabilities?.isWebGL2 === false) {
      return {
        supported: false,
        code: 'webgl1-unsupported',
        api,
        revision,
        reason: 'Casimir requires WebGL 2 for WebGL Three.js scenes',
      };
    }
    if (revision > 0 && revision < WEBGL_MIN_REVISION) {
      return {
        supported: false,
        code: 'three-version-unsupported',
        api,
        revision,
        reason: `Three.js r${revision} predates the r155 WebGL baseline`,
      };
    }
    if (revision === 0 && hasLegacyColorManagement(renderer, windowObject)) {
      return {
        supported: false,
        code: 'three-version-unsupported',
        api,
        revision,
        reason: 'Legacy outputEncoding without outputColorSpace/ColorManagement',
      };
    }
    return {
      supported: hasModernColorManagement(renderer, windowObject),
      code: hasModernColorManagement(renderer, windowObject)
        ? 'supported'
        : 'three-version-unsupported',
      api,
      revision,
      reason: hasModernColorManagement(renderer, windowObject)
        ? 'WebGL 2 and the modern color-management API are available'
        : 'Modern Three.js WebGL color-management features are absent',
    };
  }

  if (api === 'webgpu') {
    if (revision > 0 && revision < WEBGPU_MIN_REVISION) {
      return {
        supported: false,
        code: 'webgpu-version-unsupported',
        api,
        revision,
        reason: `Three.js r${revision} predates the r171 WebGPU baseline`,
      };
    }
    const stableFeature = renderer?.backend?.isWebGPUBackend === true ||
      renderer?.outputColorSpace != null ||
      renderer?.library != null;
    if (revision === 0 && hasLegacyColorManagement(renderer, windowObject) &&
        !stableFeature) {
      return {
        supported: false,
        code: 'webgpu-version-unsupported',
        api,
        revision,
        reason: 'WebGPU renderer lacks r171+ stable structural features',
      };
    }
    return {
      supported: revision === 0 || revision >= WEBGPU_MIN_REVISION,
      code: revision === 0 || revision >= WEBGPU_MIN_REVISION
        ? 'supported'
        : 'webgpu-version-unsupported',
      api,
      revision,
      reason: revision === 0
        ? 'WebGPU renderer passed by modern structural capability'
        : `Three.js r${revision} satisfies the r171 WebGPU baseline`,
    };
  }

  return {
    supported: true,
    code: 'unknown-renderer-passthrough',
    api,
    revision,
    reason: 'Non-Three renderer is left to the native browser path',
  };
}

function isTexture(value) {
  return isObject(value) && (
    value.isTexture === true ||
    value.isDataTexture === true ||
    value.isCompressedTexture === true ||
    value.isCubeTexture === true ||
    value.isVideoTexture === true ||
    value.image != null ||
    value.source?.data != null
  );
}

function textureFromBinding(binding, seen = new Set(), depth = 0) {
  if (!isObject(binding) || depth > 6 || seen.has(binding)) return null;
  seen.add(binding);
  if (isTexture(binding)) return binding;
  for (const key of [
    'value',
    'texture',
    'node',
    'inputNode',
    'colorNode',
    'source',
  ]) {
    const texture = textureFromBinding(binding[key], seen, depth + 1);
    if (texture) return texture;
  }
  return null;
}

export function materialFamily(material) {
  if (!isObject(material)) return 'UnknownMaterial';
  if (material.isRawShaderMaterial === true) return 'RawShaderMaterial';
  if (material.isShaderMaterial === true) return 'ShaderMaterial';
  const declared = String(
    material.type ||
    material.constructor?.name ||
    '',
  );
  if (declared === 'ShaderMaterial' &&
      material.isShaderMaterial !== true) {
    return declared;
  }
  for (const [flag, family] of MATERIAL_FAMILIES) {
    if (material[flag] === true) return family;
  }
  const normalized = declared.endsWith('NodeMaterial')
    ? declared.replace(/NodeMaterial$/, 'Material')
    : declared || 'UnknownMaterial';
  return normalized === 'RawShaderMaterial'
    ? 'RawShaderMaterial'
    : normalized;
}

export function extractMaterialTextures(material) {
  const textures = {};
  if (!isObject(material)) return textures;
  for (const field of MATERIAL_TEXTURE_FIELDS) {
    const texture = textureFromBinding(material[field]);
    if (texture) textures[field] = texture;
  }
  for (const field of NODE_TEXTURE_FIELDS) {
    const texture = textureFromBinding(material[field]);
    if (!texture) continue;
    if ((field === 'colorNode' || field === 'emissiveNode') &&
        !textures[field === 'colorNode' ? 'map' : 'emissiveMap']) {
      textures[field === 'colorNode' ? 'map' : 'emissiveMap'] = texture;
    } else if (field === 'normalNode' && !textures.normalMap) {
      textures.normalMap = texture;
    } else if (field === 'roughnessNode' && !textures.roughnessMap) {
      textures.roughnessMap = texture;
    } else if (field === 'metalnessNode' && !textures.metalnessMap) {
      textures.metalnessMap = texture;
    } else if (field === 'envMapNode' && !textures.envMap) {
      textures.envMap = texture;
    }
  }
  if (materialFamily(material) === 'MeshMatcapMaterial' &&
      textures.matcap && !textures.map) {
    textures.map = textures.matcap;
  }
  if (materialFamily(material) === 'MeshToonMaterial' &&
      textures.gradientMap && !textures.emissiveMap) {
    textures.gradientMap = textures.gradientMap;
  }
  return textures;
}

export function extractThreeMaterial(material) {
  if (!isObject(material)) return null;
  const family = materialFamily(material);
  const textures = extractMaterialTextures(material);
  const customShader = extractThreeShaderProgram(material, {
    expandOnBeforeCompile: false,
  });
  return {
    family,
    customShader: customShader.detected ? customShader : null,
    nodeMaterial: family.endsWith('NodeMaterial') ||
      String(material.type || '').endsWith('NodeMaterial'),
    textures,
    color: material.color ?? null,
    emissive: material.emissive ?? null,
    roughness: finite(material.roughness, 0.5),
    metalness: finite(material.metalness, 0),
    clearcoat: finite(material.clearcoat, 0),
    clearcoatRoughness: finite(material.clearcoatRoughness, 0),
    transmission: finite(material.transmission, 0),
    ior: finite(material.ior, 1.5),
    sheen: finite(material.sheen, 0),
    sheenRoughness: finite(material.sheenRoughness, 1),
    sheenColor: material.sheenColor ?? null,
    iridescence: finite(material.iridescence, 0),
    iridescenceIOR: finite(material.iridescenceIOR, 1.3),
    anisotropy: finite(material.anisotropy, 0),
    gradientMap: textures.gradientMap ?? null,
    matcap: textures.matcap ?? null,
    size: finite(material.size, 1),
    sizeAttenuation: material.sizeAttenuation !== false,
    linewidth: finite(material.linewidth, 1),
    dashed: material.dashed === true,
    dashSize: finite(material.dashSize, 3),
    gapSize: finite(material.gapSize, 1),
    rotation: finite(material.rotation, 0),
    alphaTest: finite(material.alphaTest, 0),
    toneMapped: material.toneMapped !== false,
    fog: material.fog !== false,
    clippingPlanes: Array.isArray(material.clippingPlanes)
      ? material.clippingPlanes
      : [],
    emissiveIntensity: finite(material.emissiveIntensity, 1),
    normalScale: material.normalScale ?? null,
    clearcoatNormalScale: material.clearcoatNormalScale ?? null,
    transparent: material.transparent === true,
    opacity: finite(material.opacity, 1),
  };
}

export function extractThreeCamera(camera) {
  if (!isObject(camera)) return null;
  return {
    type: camera.isOrthographicCamera === true
      ? 'OrthographicCamera'
      : camera.isPerspectiveCamera === true
        ? 'PerspectiveCamera'
        : String(camera.type || camera.constructor?.name || 'UnknownCamera'),
    fov: finite(camera.fov, 50),
    zoom: finite(camera.zoom, 1),
    aspect: finite(camera.aspect, 1),
    near: finite(camera.near, 0.1),
    far: finite(camera.far, 1000),
    projectionMatrix: camera.projectionMatrix?.elements ?? null,
    matrixWorldInverse: camera.matrixWorldInverse?.elements ?? null,
  };
}

export function extractThreeLight(light) {
  if (!isObject(light)) return null;
  const type = light.isAmbientLight === true
    ? 'AmbientLight'
    : light.isHemisphereLight === true
      ? 'HemisphereLight'
      : light.isDirectionalLight === true
        ? 'DirectionalLight'
        : light.isPointLight === true
          ? 'PointLight'
          : light.isSpotLight === true
            ? 'SpotLight'
            : light.isRectAreaLight === true
              ? 'RectAreaLight'
              : light.isLightProbe === true
                ? 'LightProbe'
                : String(light.type || 'UnknownLight');
  return {
    type,
    color: light.color ?? null,
    groundColor: light.groundColor ?? null,
    intensity: finite(light.intensity, 1),
    distance: finite(light.distance, 0),
    decay: finite(light.decay, 2),
    angle: finite(light.angle, Math.PI / 3),
    penumbra: finite(light.penumbra, 0),
    width: finite(light.width, 0),
    height: finite(light.height, 0),
    castShadow: light.castShadow === true,
    sh: Array.isArray(light.sh) ? light.sh : null,
    position: light.position ?? null,
    target: light.target ?? null,
  };
}

export function extractThreeObject(object) {
  if (!isObject(object)) return null;
  const type = object.isClippingGroup === true ||
      object.type === 'ClippingGroup'
    ? 'ClippingGroup'
    : object.isLOD === true
      ? 'LOD'
      : object.isBatchedMesh === true
        ? 'BatchedMesh'
        : object.isInstancedMesh === true
          ? 'InstancedMesh'
          : object.isSkinnedMesh === true
            ? 'SkinnedMesh'
            : object.isMesh === true
              ? 'Mesh'
              : object.isPoints === true
                ? 'Points'
                : object.isLineSegments === true
                  ? 'LineSegments'
                  : object.isLineLoop === true
                    ? 'LineLoop'
                    : object.isLine === true
                      ? 'Line'
                      : object.isSprite === true
                        ? 'Sprite'
                        : String(object.type || 'Object3D');
  return {
    type,
    visible: object.visible !== false,
    instanceCount: finite(object.count, finite(object.instanceCount, 0)),
    levels: Array.isArray(object.levels)
      ? object.levels.map((level) => ({
        distance: finite(level?.distance, 0),
        hysteresis: finite(level?.hysteresis, 0),
      }))
      : [],
    clippingPlanes: Array.isArray(object.clippingPlanes)
      ? object.clippingPlanes
      : [],
    morphTargetInfluences: object.morphTargetInfluences ?? null,
  };
}

export class ThreeDialectExtractor {
  constructor(windowObject = globalThis.window ?? null) {
    this.windowObject = windowObject;
  }

  classifyRenderer(renderer, options = {}) {
    return classifyThreeSupport({
      ...options,
      renderer,
      windowObject: options.windowObject ?? this.windowObject,
    });
  }

  extractMaterial(material) {
    return extractThreeMaterial(material);
  }

  extractCamera(camera) {
    return extractThreeCamera(camera);
  }

  extractLight(light) {
    return extractThreeLight(light);
  }

  extractObject(object) {
    return extractThreeObject(object);
  }
}

export {
  WEBGL_MIN_REVISION,
  WEBGPU_MIN_REVISION,
};
