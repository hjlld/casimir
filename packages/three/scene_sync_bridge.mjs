import {
  CASIMIR_GPU_USAGE,
  CASIMIR_TEXTURE_USAGE,
} from '../gpu/index.mjs';
import {
  EXT_FLAG,
  GBUFFER_FEATURE,
  INSTANCE_FLAG,
  MATERIAL_FLAG,
  encodeGBufferFeatureFlags,
} from './material_flags.mjs';
import { StandardTextureUploadCache } from './texture_upload_cache.mjs';
import { UnsupportedFeatureRegistry } from './unsupported_feature_registry.mjs';
import {
  ThreeDialectExtractor,
  materialFamily,
} from './three_dialect_extractor.mjs';
import {
  createShaderTranspilerBridge,
  extractThreeShaderProgram,
} from './shader_transpiler_bridge.mjs';
import {
  createReversedZOrthographicProjection,
} from './three_parity.mjs';
import {
  applyDeclarativeInstanceFlags,
  applyDeclarativeMaterialFlags,
} from './sync/material_declarative.mjs';
import tierACapabilityManifest from './tier_a_capability_manifest.json' with {
  type: 'json',
};
import {
  extractThreeSkyParameters,
  isThreeSkyObject,
} from './three_sky.mjs';

const INSTANCE_STRIDE = 240;
const MATERIAL_STRIDE = 64;
const LIGHT_STRIDE = 64;
const RT_INSTANCE_META_STRIDE = 32;
const LOCAL_CLIP_PLANE_CAPACITY = 15;
const LOCAL_CLIP_PROFILE_STRIDE = 256;
const DYNAMIC_MATERIAL_FLAG = Object.freeze({
  DOUBLE_SIDED: MATERIAL_FLAG.DOUBLE_SIDED,
  HAS_BASE_COLOR: MATERIAL_FLAG.HAS_BASE_COLOR,
  HAS_EMISSIVE: MATERIAL_FLAG.HAS_EMISSIVE,
});
const ALPHA_MODE_OPAQUE = 0;
const ALPHA_MODE_MASK = 1;
const ALPHA_MODE_BLEND = 2;
const TEXTURE_SRV_FIELDS = Object.freeze([
  'baseColorSrv',
  'normalRoughnessSrv',
  'metallicAoSrv',
  'emissiveSrv',
]);
const TIER_A_NODES = new Set(
  tierACapabilityManifest.supported?.nodes ?? [],
);
for (const directBridgeNode of [
  'Points',
  'Line',
  'LineSegments',
  'Sprite',
]) {
  TIER_A_NODES.add(directBridgeNode);
}
const TIER_A_MATERIALS = new Set(
  tierACapabilityManifest.supported?.materials ?? [],
);
const TIER_A_CAMERAS = new Set(
  tierACapabilityManifest.supported?.cameras ?? [],
);
const STENCIL_COMPARE = new Map([
  [512, 1], [513, 2], [514, 3], [515, 4],
  [516, 5], [517, 6], [518, 7], [519, 8],
]);
const STENCIL_OPERATION = new Map([
  [0, 2], [7680, 1], [7681, 3], [7682, 4], [7683, 5],
  [5386, 6], [34055, 7], [34056, 8],
]);
const clearStencilCallbacks = new WeakMap();

function callsClearStencil(callback) {
  if (typeof callback !== 'function') return false;
  const cached = clearStencilCallbacks.get(callback);
  if (cached !== undefined) return cached;
  let cleared = false;
  try {
    callback.call(null, {
      clearStencil() {
        cleared = true;
      },
    });
  } catch {
    // Most callbacks use other renderer methods before reaching
    // clearStencil. The source check below remains a side-effect-free hint.
  }
  if (!cleared) {
    try {
      cleared = /\.clearStencil\s*\(/.test(Function.prototype.toString.call(callback));
    } catch {
      cleared = false;
    }
  }
  clearStencilCallbacks.set(callback, cleared);
  return cleared;
}

function stencilStateFor(object, material) {
  const numeric = (value, fallback) => {
    const converted = Number(value);
    return Number.isFinite(converted) ? Math.trunc(converted) : fallback;
  };
  return {
    renderOrder: Number(object?.renderOrder) || 0,
    colorWrite: material?.colorWrite !== false,
    depthTest: material?.depthTest !== false,
    depthWrite: material?.depthWrite !== false,
    side: numeric(material?.side, 0),
    stencilWrite: material?.stencilWrite === true,
    stencilRef: numeric(material?.stencilRef, 0) & 0xFF,
    stencilFuncMask: numeric(material?.stencilFuncMask, 0xFF) & 0xFF,
    stencilWriteMask: numeric(material?.stencilWriteMask, 0xFF) & 0xFF,
    stencilFunc: STENCIL_COMPARE.get(
      numeric(material?.stencilFunc, 519),
    ) ?? 8,
    stencilFailOp: STENCIL_OPERATION.get(
      numeric(material?.stencilFail, 7680),
    ) ?? 1,
    stencilDepthFailOp: STENCIL_OPERATION.get(
      numeric(material?.stencilZFail, 7680),
    ) ?? 1,
    stencilPassOp: STENCIL_OPERATION.get(
      numeric(material?.stencilZPass, 7680),
    ) ?? 1,
    clearStencilAfter: callsClearStencil(object?.onAfterRender),
  };
}

function hasTextureSrv(config) {
  return !!config && typeof config === 'object' &&
    TEXTURE_SRV_FIELDS.some(
      (field) => (Number(config[field]) >>> 0) !== 0,
    );
}

function explicitFlagConfig(material) {
  const materialConfig = material?.casimirMaterial;
  const textureConfig = material?.casimirTextures;
  const candidate = materialConfig ?? textureConfig;
  return candidate && Number.isFinite(Number(candidate.flags))
    ? candidate
    : null;
}

function isBasicMaterial(material) {
  return material?.isMeshBasicMaterial === true ||
    material?.isMeshBasicNodeMaterial === true;
}

function isPhysicalMaterial(material) {
  return material?.isMeshPhysicalMaterial === true ||
    material?.isMeshPhysicalNodeMaterial === true;
}

function isLambertMaterial(material) {
  return material?.isMeshLambertMaterial === true ||
    material?.isMeshLambertNodeMaterial === true;
}

function isPhongMaterial(material) {
  return material?.isMeshPhongMaterial === true ||
    material?.isMeshPhongNodeMaterial === true;
}

function isToonMaterial(material) {
  return materialFamily(material) === 'MeshToonMaterial';
}

function isMatcapMaterial(material) {
  return materialFamily(material) === 'MeshMatcapMaterial';
}

function isNormalViewMaterial(material) {
  return materialFamily(material) === 'MeshNormalMaterial';
}

function isDepthViewMaterial(material) {
  return materialFamily(material) === 'MeshDepthMaterial';
}

function isDistanceViewMaterial(material) {
  return materialFamily(material) === 'MeshDistanceMaterial';
}

function isShadowOnlyMaterial(material) {
  return materialFamily(material) === 'ShadowMaterial';
}

function isUnlitMaterial(material) {
  return isBasicMaterial(material) ||
    isMatcapMaterial(material) ||
    isNormalViewMaterial(material) ||
    isDepthViewMaterial(material) ||
    isDistanceViewMaterial(material) ||
    isShadowOnlyMaterial(material);
}

function isForwardDecalMaterial(material) {
  return material?.transparent === true &&
    material?.wireframe !== true &&
    material?.polygonOffset === true &&
    (Number(material?.polygonOffsetFactor) < 0 ||
      Number(material?.polygonOffsetUnits) < 0);
}

function deriveMaterialFlags(material, automaticFlags = 0) {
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

function encodeInstanceColor(instanceColor, instanceIndex) {
  if (!instanceColor?.array ||
      typeof instanceColor.array.length !== 'number') {
    return 0xffffffff;
  }
  const itemSize = Math.max(1, Math.trunc(Number(instanceColor.itemSize) || 3));
  const component = (index, fallback) => {
    if (index >= itemSize) return fallback;
    return Math.round(
      Math.max(0, Math.min(
        1,
        attributeComponent(instanceColor, instanceIndex, index, fallback),
      )) *
      255,
    );
  };
  return (
    component(0, 1) |
    (component(1, 1) << 8) |
    (component(2, 1) << 16) |
    (component(3, 1) << 24)
  ) >>> 0;
}

function encodeBatchColor(colorData, instanceIndex) {
  const offset = instanceIndex * 4;
  if (!colorData || offset + 3 >= colorData.length) return 0xffffffff;
  const component = (index) => Math.round(
    Math.max(0, Math.min(1, finite(colorData[offset + index], 1))) * 255,
  );
  return (
    component(0) |
    (component(1) << 8) |
    (component(2) << 16) |
    (component(3) << 24)
  ) >>> 0;
}

function colorTriplet(color, fallback = [1, 1, 1]) {
  if (!color) return [...fallback];
  return [
    finite(color.r, fallback[0]),
    finite(color.g, fallback[1]),
    finite(color.b, fallback[2]),
  ];
}

function transformPoint(matrix, x, y, z) {
  return [
    matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
    matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
    matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
  ];
}

function attributeColor(attribute, index, fallback) {
  if (!attribute?.array ||
      typeof attribute.array.length !== 'number') {
    return fallback;
  }
  const itemSize = Math.max(1, Math.trunc(Number(attribute.itemSize) || 3));
  return [
    attributeComponent(attribute, index, 0, fallback[0]),
    attributeComponent(
      attribute,
      index,
      itemSize > 1 ? 1 : 0,
      fallback[1],
    ),
    attributeComponent(
      attribute,
      index,
      itemSize > 2 ? 2 : 0,
      fallback[2],
    ),
    itemSize > 3
      ? attributeComponent(attribute, index, 3, fallback[3])
      : fallback[3],
  ];
}

function explicitInstanceFlags(object, material) {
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

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function align4(value) {
  return (value + 3) & ~3;
}

function align4Bytes(value) {
  if (!value || value.byteLength === align4(value.byteLength)) return value;
  const aligned = new Uint8Array(align4(value.byteLength));
  aligned.set(value);
  return aligned;
}

function bytesEqual(left, right) {
  if (left === right) return true;
  if (!left || !right || left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index++) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function writeBufferIfChanged(bridge, buffer, snapshotKey, bytes) {
  const previous = bridge[snapshotKey];
  if (bytesEqual(previous, bytes)) return false;
  bridge.gpu.writeBuffer(buffer, 0, bytes);
  if (previous?.byteLength === bytes.byteLength) {
    previous.set(bytes);
  } else {
    bridge[snapshotKey] = new Uint8Array(bytes);
  }
  return true;
}

function rememberBufferBytes(bridge, snapshotKey, bytes) {
  bridge[snapshotKey] = new Uint8Array(bytes);
}

function identityMatrix() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function matrixElements(value) {
  if (!value) return identityMatrix();
  if (Array.isArray(value)) return new Float32Array(value);
  if (value.elements && typeof value.elements.length === 'number') {
    return new Float32Array(value.elements);
  }
  if (typeof value.length === 'number') return new Float32Array(value);
  return identityMatrix();
}

function multiplyColumnMajor(a, b) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let k = 0; k < 4; k++) {
        value += a[k * 4 + row] * b[column * 4 + k];
      }
      out[column * 4 + row] = value;
    }
  }
  return out;
}

function multiplyColumnMajorInto(out, outOffset, a, aOffset, b, bOffset) {
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let k = 0; k < 4; k++) {
        value += a[aOffset + k * 4 + row] *
          b[bOffset + column * 4 + k];
      }
      out[outOffset + column * 4 + row] = value;
    }
  }
}

function invertColumnMajor(matrix) {
  const [a00, a01, a02, a03,
    a10, a11, a12, a13,
    a20, a21, a22, a23,
    a30, a31, a32, a33] = matrix;
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  const determinant = b00 * b11 - b01 * b10 + b02 * b09 +
    b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(determinant) < 1e-12) return identityMatrix();
  const inverseDet = 1 / determinant;
  return new Float32Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * inverseDet,
    (a02 * b10 - a01 * b11 - a03 * b09) * inverseDet,
    (a31 * b05 - a32 * b04 + a33 * b03) * inverseDet,
    (a22 * b04 - a21 * b05 - a23 * b03) * inverseDet,
    (a12 * b08 - a10 * b11 - a13 * b07) * inverseDet,
    (a00 * b11 - a02 * b08 + a03 * b07) * inverseDet,
    (a32 * b02 - a30 * b05 - a33 * b01) * inverseDet,
    (a20 * b05 - a22 * b02 + a23 * b01) * inverseDet,
    (a10 * b10 - a11 * b08 + a13 * b06) * inverseDet,
    (a01 * b08 - a00 * b10 - a03 * b06) * inverseDet,
    (a30 * b04 - a31 * b02 + a33 * b00) * inverseDet,
    (a21 * b02 - a20 * b04 - a23 * b00) * inverseDet,
    (a11 * b07 - a10 * b09 - a12 * b06) * inverseDet,
    (a00 * b09 - a01 * b07 + a02 * b06) * inverseDet,
    (a31 * b01 - a30 * b03 - a32 * b00) * inverseDet,
    (a20 * b03 - a21 * b01 + a22 * b00) * inverseDet,
  ]);
}

function transposeColumnMajor(matrix, affine = false) {
  const out = new Float32Array(16);
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 4; column++) {
      out[column * 4 + row] = matrix[row * 4 + column];
    }
  }
  if (affine) out.set([0, 0, 0, 1], 12);
  return out;
}

function matrixEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) {
    if (Math.abs(a[index] - b[index]) > 1e-7) return false;
  }
  return true;
}

function matrixRangeEqual(a, aOffset, b, bOffset, length) {
  if (!a || !b || aOffset + length > a.length ||
      bOffset + length > b.length) {
    return false;
  }
  for (let index = 0; index < length; index++) {
    if (Math.abs(a[aOffset + index] - b[bOffset + index]) > 1e-7) {
      return false;
    }
  }
  return true;
}

function normalize3(x, y, z) {
  const length = Math.hypot(x, y, z);
  return length > 1e-8 ? [x / length, y / length, z / length] : [0, 0, -1];
}

function objectWorldPosition(object, fallback = [0, 0, 0]) {
  const elements = object?.matrixWorld?.elements;
  if (elements?.length >= 16 &&
      Number.isFinite(elements[12]) &&
      Number.isFinite(elements[13]) &&
      Number.isFinite(elements[14])) {
    return [elements[12], elements[13], elements[14]];
  }
  return [
    finite(object?.position?.x, fallback[0]),
    finite(object?.position?.y, fallback[1]),
    finite(object?.position?.z, fallback[2]),
  ];
}

function attributeItemSize(attribute) {
  return Math.max(1, Math.trunc(Number(attribute?.itemSize) || 1));
}

function attributeComponent(attribute, index, component, fallback = 0) {
  if (!attribute || index < 0 || index >= Number(attribute.count || 0)) {
    return fallback;
  }
  const getter = component === 0
    ? attribute.getX
    : component === 1
      ? attribute.getY
      : component === 2
        ? attribute.getZ
        : attribute.getW;
  if (typeof getter === 'function') {
    return finite(getter.call(attribute, index), fallback);
  }
  const values = attribute.array;
  const stride = Math.max(
    1,
    Math.trunc(Number(attribute.data?.stride) || attributeItemSize(attribute)),
  );
  const baseOffset = Math.max(0, Math.trunc(Number(attribute.offset) || 0));
  const offset = baseOffset + index * stride + component;
  if (!values || offset >= values.length) return fallback;
  const raw = finite(values[offset], fallback);
  if (attribute.normalized !== true) return raw;
  const typeMax = values instanceof Uint8Array ||
      values instanceof Uint8ClampedArray
    ? 255
    : values instanceof Uint16Array
      ? 65535
      : values instanceof Int8Array
        ? 127
        : values instanceof Int16Array
          ? 32767
          : 1;
  return raw / typeMax;
}

function objectFeatureType(object) {
  if (!object) return 'Object3D';
  if (object.isClippingGroup === true ||
      object.type === 'ClippingGroup') {
    return 'ClippingGroup';
  }
  if (object.isLOD === true) return 'LOD';
  if (object.isBatchedMesh === true) return 'BatchedMesh';
  if (object.isInstancedMesh === true) return 'InstancedMesh';
  if (object.isSkinnedMesh === true) return 'SkinnedMesh';
  if (object.isMesh === true) return 'Mesh';
  if (object.isPoints === true) return 'Points';
  if (object.isLineSegments === true) return 'LineSegments';
  if (object.isLineLoop === true) return 'LineLoop';
  if (object.isLine === true) return 'Line';
  if (object.isSprite === true) return 'Sprite';
  return String(object.type || 'Object3D');
}

function materialFeatureType(material) {
  if (!material) return '';
  if (material.isRawShaderMaterial === true) return 'RawShaderMaterial';
  if (material.isShaderMaterial === true) return 'ShaderMaterial';
  return materialFamily(material);
}

function hasCustomNodeMaterial(material) {
  if (!material || typeof material !== 'object') return false;
  for (const name of [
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
  ]) {
    if (material[name] != null) return true;
  }
  return false;
}

function isRenderableObject(object) {
  return object?.isMesh === true ||
    object?.isPoints === true ||
    object?.isSprite === true ||
    object?.isLine === true ||
    object?.isSkinnedMesh === true;
}

function attributeRevision(attribute) {
  if (!attribute) return '0:0:0:0';
  return [
    Number(attribute.version) || 0,
    Number(attribute.count) || 0,
    Number(attribute.itemSize) || 0,
    Number(attribute.array?.length) || 0,
  ].join(':');
}

function geometryRevisionKey(geometry) {
  const attributes = geometry?.attributes ?? {};
  return [
    attributeRevision(attributes.position),
    attributeRevision(attributes.normal),
    attributeRevision(attributes.uv),
    attributeRevision(attributes.color),
    attributeRevision(attributes.tangent),
    attributeRevision(geometry?.index),
  ].join('|');
}

function rangedAttribute(attribute, start, count) {
  if (!attribute?.array || count <= 0) return null;
  return {
    array: attribute.array,
    itemSize: Math.max(1, Math.trunc(Number(attribute.itemSize) || 1)),
    normalized: attribute.normalized === true,
    count,
    version: Number(attribute.version) || 0,
    getX(index) { return attribute.getX(start + index); },
    getY(index) { return attribute.getY(start + index); },
    getZ(index) { return attribute.getZ(start + index); },
    getW(index) {
      return typeof attribute.getW === 'function'
        ? attribute.getW(start + index)
        : attribute.array[(start + index) * attribute.itemSize + 3];
    },
  };
}

function batchedSliceGeometry(geometry, range) {
  const vertexStart = Math.max(0, Math.trunc(Number(range?.vertexStart) || 0));
  const vertexCount = Math.max(0, Math.trunc(Number(range?.vertexCount) || 0));
  if (!geometry?.attributes?.position || vertexCount <= 0) return null;
  const attributes = {};
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const sliced = rangedAttribute(attribute, vertexStart, vertexCount);
    if (sliced) attributes[name] = sliced;
  }
  let index = null;
  if (geometry.index?.array) {
    const indexStart = Math.max(0, Math.trunc(Number(range?.indexStart) || 0));
    const indexCount = Math.max(
      0,
      Math.trunc(Number(range?.indexCount) || 0),
    );
    const adjusted = new Uint32Array(indexCount);
    for (let entry = 0; entry < indexCount; entry++) {
      adjusted[entry] = Math.max(
        0,
        Number(geometry.index.array[indexStart + entry] || 0) - vertexStart,
      );
    }
    index = {
      array: adjusted,
      count: adjusted.length,
      itemSize: 1,
      version: 0,
    };
  }
  return {
    attributes,
    index,
    groups: [],
    userData: { casimirBatchedSlice: true },
  };
}

function numericTransformHash(matrix, objectId = 0) {
  let hash = 2166136261 ^ (Number(objectId) >>> 0);
  for (let index = 0; index < Math.min(16, matrix?.length || 0); index++) {
    const quantized = Math.round((Number(matrix[index]) || 0) * 1e6);
    hash ^= quantized;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function numericPropertyHash(values, seed = 2166136261) {
  let hash = seed >>> 0;
  for (const value of values) {
    const number = Number(value);
    const quantized = Number.isFinite(number)
      ? Math.round(number * 1e6)
      : -1;
    hash ^= quantized;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hashNumericValue(hash, value) {
  const number = Number(value);
  const quantized = Number.isFinite(number)
    ? Math.round(number * 1e6)
    : -1;
  hash ^= quantized;
  return Math.imul(hash, 16777619);
}

function externalEnvironmentSignature(texture) {
  const external = texture?.__casimirExternalEnvironment;
  if (!external) return '';
  return [
    Number(external.srv) >>> 0,
    Number(external.arrayLayers) || 1,
    external.isCube === true ? 1 : 0,
    String(external.version || ''),
  ].join(':');
}

function environmentSourceSignature(texture) {
  const image = texture?.image;
  const sources = Array.isArray(image) ? image : [image];
  if (!sources.length || sources.some((source) => !source)) return '';
  const sourceIds = sources.map((source) => String(
    source?.currentSrc || source?.src || source?.uuid || '',
  ).trim());
  if (sourceIds.some((sourceId) => sourceId.length === 0)) return '';
  return [
    ...sourceIds,
    `format:${String(texture?.format ?? '')}`,
    `colorSpace:${String(texture?.colorSpace ?? '')}`,
    `flipY:${texture?.flipY === true ? 1 : 0}`,
    `premultiplyAlpha:${texture?.premultiplyAlpha === true ? 1 : 0}`,
    `generateMipmaps:${texture?.generateMipmaps === true ? 1 : 0}`,
  ].join('|');
}

function materialFastSignature(material) {
  let hash = 2166136261;
  hash = hashNumericValue(hash, material.color?.r);
  hash = hashNumericValue(hash, material.color?.g);
  hash = hashNumericValue(hash, material.color?.b);
  hash = hashNumericValue(hash, material.emissive?.r);
  hash = hashNumericValue(hash, material.emissive?.g);
  hash = hashNumericValue(hash, material.emissive?.b);
  hash = hashNumericValue(hash, material.emissiveIntensity);
  hash = hashNumericValue(hash, material.roughness);
  hash = hashNumericValue(hash, material.metalness);
  hash = hashNumericValue(hash, material.clearcoat);
  hash = hashNumericValue(hash, material.clearcoatRoughness);
  hash = hashNumericValue(hash, material.transmission);
  hash = hashNumericValue(hash, material.opacity);
  hash = hashNumericValue(hash, material.alphaTest);
  hash = hashNumericValue(hash, material.side);
  hash = hashNumericValue(hash, material.vertexColors === true ? 1 : 0);
  hash = hashNumericValue(hash, material.transparent === true ? 1 : 0);
  hash = hashNumericValue(hash, material.depthWrite === false ? 0 : 1);
  hash = hashNumericValue(hash, material.blending);
  hash = hashNumericValue(hash, material.map?.version);
  hash = hashNumericValue(hash, material.map?.offset?.x);
  hash = hashNumericValue(hash, material.map?.offset?.y);
  hash = hashNumericValue(hash, material.map?.repeat?.x);
  hash = hashNumericValue(hash, material.map?.repeat?.y);
  hash = hashNumericValue(hash, material.map?.center?.x);
  hash = hashNumericValue(hash, material.map?.center?.y);
  hash = hashNumericValue(hash, material.map?.rotation);
  hash = hashNumericValue(hash, material.map?.matrixAutoUpdate === false ? 0 : 1);
  hash = hashNumericValue(hash, material.normalMap?.version);
  hash = hashNumericValue(hash, material.clearcoatNormalMap?.version);
  hash = hashNumericValue(hash, material.roughnessMap?.version);
  hash = hashNumericValue(hash, material.metalnessMap?.version);
  hash = hashNumericValue(hash, material.aoMap?.version);
  hash = hashNumericValue(hash, material.emissiveMap?.version);
  hash = hashNumericValue(hash, material.envMap?.version);
  const envExternal = externalEnvironmentSignature(material.envMap);
  for (let index = 0; index < envExternal.length; index++) {
    hash = hashNumericValue(hash, envExternal.charCodeAt(index));
  }
  hash = hashNumericValue(hash, material.normalScale?.x);
  hash = hashNumericValue(hash, material.normalScale?.y);
  hash = hashNumericValue(hash, material.clearcoatNormalScale?.x);
  hash = hashNumericValue(hash, material.clearcoatNormalScale?.y);
  return hash >>> 0;
}

function computeGeneratedNormals(geometry, position, vertexCount) {
  const normals = new Float32Array(vertexCount * 3);
  const source = geometry?.index?.array;
  const triangleCount = source
    ? Math.floor(source.length / 3)
    : Math.floor(vertexCount / 3);
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const ia = source ? Number(source[triangle * 3]) : triangle * 3;
    const ib = source ? Number(source[triangle * 3 + 1]) : triangle * 3 + 1;
    const ic = source ? Number(source[triangle * 3 + 2]) : triangle * 3 + 2;
    if (ia >= vertexCount || ib >= vertexCount || ic >= vertexCount) continue;
    const ax = attributeComponent(position, ia, 0);
    const ay = attributeComponent(position, ia, 1);
    const az = attributeComponent(position, ia, 2);
    const abx = attributeComponent(position, ib, 0) - ax;
    const aby = attributeComponent(position, ib, 1) - ay;
    const abz = attributeComponent(position, ib, 2) - az;
    const acx = attributeComponent(position, ic, 0) - ax;
    const acy = attributeComponent(position, ic, 1) - ay;
    const acz = attributeComponent(position, ic, 2) - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const index of [ia, ib, ic]) {
      normals[index * 3] += nx;
      normals[index * 3 + 1] += ny;
      normals[index * 3 + 2] += nz;
    }
  }
  for (let index = 0; index < vertexCount; index++) {
    const offset = index * 3;
    const normal = normalize3(
      normals[offset],
      normals[offset + 1],
      normals[offset + 2],
    );
    normals[offset] = normal[0];
    normals[offset + 1] = normal[1];
    normals[offset + 2] = normal[2];
  }
  return {
    count: vertexCount,
    itemSize: 3,
    normalized: false,
    getX(index) { return normals[index * 3]; },
    getY(index) { return normals[index * 3 + 1]; },
    getZ(index) { return normals[index * 3 + 2]; },
  };
}

function computeGeneratedTangents(
  geometry,
  position,
  normal,
  uv,
  vertexCount,
) {
  const tangentBasis = new Float32Array(vertexCount * 3);
  const bitangentBasis = new Float32Array(vertexCount * 3);
  const source = geometry?.index?.array;
  const triangleCount = source
    ? Math.floor(source.length / 3)
    : Math.floor(vertexCount / 3);
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const ia = source ? Number(source[triangle * 3]) : triangle * 3;
    const ib = source ? Number(source[triangle * 3 + 1]) : triangle * 3 + 1;
    const ic = source ? Number(source[triangle * 3 + 2]) : triangle * 3 + 2;
    if (ia >= vertexCount || ib >= vertexCount || ic >= vertexCount) continue;
    const ax = attributeComponent(position, ia, 0);
    const ay = attributeComponent(position, ia, 1);
    const az = attributeComponent(position, ia, 2);
    const abx = attributeComponent(position, ib, 0) - ax;
    const aby = attributeComponent(position, ib, 1) - ay;
    const abz = attributeComponent(position, ib, 2) - az;
    const acx = attributeComponent(position, ic, 0) - ax;
    const acy = attributeComponent(position, ic, 1) - ay;
    const acz = attributeComponent(position, ic, 2) - az;
    let tx = 1;
    let ty = 0;
    let tz = 0;
    let bx = 0;
    let by = 1;
    let bz = 0;
    if (uv) {
      const ua = attributeComponent(uv, ia, 0);
      const va = attributeComponent(uv, ia, 1);
      const du1 = attributeComponent(uv, ib, 0) - ua;
      const dv1 = attributeComponent(uv, ib, 1) - va;
      const du2 = attributeComponent(uv, ic, 0) - ua;
      const dv2 = attributeComponent(uv, ic, 1) - va;
      const determinant = du1 * dv2 - du2 * dv1;
      if (Math.abs(determinant) > 1e-12) {
        const reciprocal = 1 / determinant;
        tx = (abx * dv2 - acx * dv1) * reciprocal;
        ty = (aby * dv2 - acy * dv1) * reciprocal;
        tz = (abz * dv2 - acz * dv1) * reciprocal;
        bx = (acx * du1 - abx * du2) * reciprocal;
        by = (acy * du1 - aby * du2) * reciprocal;
        bz = (acz * du1 - abz * du2) * reciprocal;
      } else {
        tx = ty = tz = bx = by = bz = 0;
      }
    }
    for (const index of [ia, ib, ic]) {
      tangentBasis[index * 3] += tx;
      tangentBasis[index * 3 + 1] += ty;
      tangentBasis[index * 3 + 2] += tz;
      bitangentBasis[index * 3] += bx;
      bitangentBasis[index * 3 + 1] += by;
      bitangentBasis[index * 3 + 2] += bz;
    }
  }
  const tangents = new Float32Array(vertexCount * 4);
  for (let index = 0; index < vertexCount; index++) {
    const normalValue = normalize3(
      attributeComponent(normal, index, 0),
      attributeComponent(normal, index, 1),
      attributeComponent(normal, index, 2),
    );
    const offset = index * 3;
    let tx = tangentBasis[offset];
    let ty = tangentBasis[offset + 1];
    let tz = tangentBasis[offset + 2];
    const projection =
      tx * normalValue[0] + ty * normalValue[1] + tz * normalValue[2];
    tx -= normalValue[0] * projection;
    ty -= normalValue[1] * projection;
    tz -= normalValue[2] * projection;
    let length = Math.hypot(tx, ty, tz);
    if (length < 1e-8) {
      const axis = Math.abs(normalValue[0]) < 0.8
        ? [1, 0, 0]
        : [0, 1, 0];
      tx = axis[1] * normalValue[2] - axis[2] * normalValue[1];
      ty = axis[2] * normalValue[0] - axis[0] * normalValue[2];
      tz = axis[0] * normalValue[1] - axis[1] * normalValue[0];
      length = Math.hypot(tx, ty, tz);
    }
    if (length < 1e-8) {
      tx = 1;
      ty = 0;
      tz = 0;
    } else {
      tx /= length;
      ty /= length;
      tz /= length;
    }
    const crossX = normalValue[1] * tz - normalValue[2] * ty;
    const crossY = normalValue[2] * tx - normalValue[0] * tz;
    const crossZ = normalValue[0] * ty - normalValue[1] * tx;
    const handedness =
      crossX * bitangentBasis[offset] +
      crossY * bitangentBasis[offset + 1] +
      crossZ * bitangentBasis[offset + 2] < 0
        ? -1
        : 1;
    tangents[index * 4] = tx;
    tangents[index * 4 + 1] = ty;
    tangents[index * 4 + 2] = tz;
    // A zero handedness marks a generated tangent basis. The pixel shader then
    // builds the cotangent frame from screen-space derivatives, avoiding
    // vertex-level seam and sphere-pole handedness flips.
    tangents[index * 4 + 3] = handedness * 0;
  }
  return {
    count: vertexCount,
    itemSize: 4,
    normalized: false,
    getX(index) { return tangents[index * 4]; },
    getY(index) { return tangents[index * 4 + 1]; },
    getZ(index) { return tangents[index * 4 + 2]; },
    getW(index) { return tangents[index * 4 + 3]; },
  };
}

export function validateCasimirAssetUri(uri) {
  if (typeof uri !== 'string' || !uri.startsWith('casimir-asset://')) {
    throw new Error('Casimir security policy: expected a casimir-asset:// URI');
  }
  const authorityAndPath = uri.slice('casimir-asset://'.length);
  if (!authorityAndPath || authorityAndPath.includes('\\') ||
      /[\u0000-\u001f\u007f]/.test(authorityAndPath)) {
    throw new Error('Casimir security policy: invalid virtual asset URI');
  }
  const slash = authorityAndPath.indexOf('/');
  if (slash <= 0 || slash === authorityAndPath.length - 1) {
    throw new Error('Casimir security policy: missing mount identifier or asset path');
  }
  const mountId = authorityAndPath.slice(0, slash);
  if (!/^[A-Za-z0-9._-]+$/.test(mountId) || mountId.includes('..') ||
      /^[A-Za-z]:$/.test(mountId)) {
    throw new Error('Casimir security policy: invalid mount identifier');
  }
  const path = authorityAndPath.slice(slash + 1);
  if (path.includes('..') || path.includes(':') || path.startsWith('/')) {
    throw new Error('Casimir security policy: invalid virtual asset URI');
  }
  return uri;
}

export class CasimirMeshletAsset {
  constructor(descriptor = {}) {
    this.isObject3D = true;
    this.isCasimirMeshletAsset = true;
    this.type = 'CasimirMeshletAsset';
    this.visible = true;
    this.name = typeof descriptor.name === 'string' ? descriptor.name : '';
    this.matrix = { elements: identityMatrix() };
    this.matrixWorld = { elements: identityMatrix() };
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.quaternion = { x: 0, y: 0, z: 0, w: 1 };
    this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.children = [];
    this.parent = null;
    this.meshletCount = finite(descriptor.meshletCount);
    this.triangleCount = finite(descriptor.triangleCount);
    this.textureCount = finite(descriptor.textureCount);
    this.instanceCount = finite(descriptor.instanceCount);
    this.allTexturesReady = false;
    this.staticVersion = 0;
    this.worldBounds = descriptor.worldBounds ?? null;
    this.resources = descriptor.resources ?? null;
    this.assetDirty = true;
    this._disposed = false;
  }

  add(object) {
    if (!object) return this;
    object.parent = this;
    this.children.push(object);
    return this;
  }

  updateMatrixWorld() {
    return this.matrixWorld;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.resources?.dispose?.();
  }
}

function getPosition(attribute) {
  if (!attribute || !attribute.array || attribute.count <= 0) return null;
  return attribute;
}

function packVertexColors(attribute, vertexCount) {
  if (!(attribute?.count > 0) || vertexCount <= 0) return null;
  const itemSize = Math.max(1, Math.trunc(Number(attribute.itemSize) || 3));
  if (itemSize < 3) return null;
  const values = attribute.data?.array ?? attribute.array;
  const words = new Uint32Array(vertexCount);
  const typeScale = values instanceof Uint8Array ||
    values instanceof Uint8ClampedArray
    ? 255
    : values instanceof Uint16Array
      ? 65535
      : 1;
  const componentScale = attribute.normalized === true ? 1 : typeScale;
  for (let index = 0; index < vertexCount; index++) {
    const component = (componentIndex, fallback = 1) => Math.round(
      Math.max(0, Math.min(
        1,
        attributeComponent(attribute, index, componentIndex, fallback) /
          componentScale,
      )) *
      255,
    );
    words[index] = (
      component(0, 1) |
      (component(1, 1) << 8) |
      (component(2, 1) << 16) |
      ((itemSize > 3 ? component(3, 1) : 255) << 24)
    ) >>> 0;
  }
  return words;
}

function packGeometry(geometry, indexRange = null) {
  const position = getPosition(geometry?.attributes?.position);
  if (!position) return null;
  const sourceNormal = getPosition(geometry.attributes.normal);
  const uv = getPosition(geometry.attributes.uv);
  const sourceTangent = getPosition(geometry.attributes.tangent);
  const vertexCount = Math.max(0, Math.trunc(position.count));
  const normal = sourceNormal ??
    computeGeneratedNormals(geometry, position, vertexCount);
  const tangent = sourceTangent ??
    computeGeneratedTangents(
      geometry,
      position,
      normal,
      uv,
      vertexCount,
    );
  const vertexBytes = new Uint8Array(vertexCount * 48);
  const view = new DataView(vertexBytes.buffer);
  for (let index = 0; index < vertexCount; index++) {
    const offset = index * 48;
    const x = attributeComponent(position, index, 0);
    const y = attributeComponent(position, index, 1);
    const z = attributeComponent(position, index, 2);
    view.setFloat32(offset, x, true);
    view.setFloat32(offset + 4, y, true);
    view.setFloat32(offset + 8, z, true);
    const n = normalize3(
      attributeComponent(normal, index, 0),
      attributeComponent(normal, index, 1),
      attributeComponent(normal, index, 2, 1),
    );
    view.setFloat32(offset + 12, n[0], true);
    view.setFloat32(offset + 16, n[1], true);
    view.setFloat32(offset + 20, n[2], true);
    view.setFloat32(
      offset + 24,
      attributeComponent(tangent, index, 0, 1),
      true,
    );
    view.setFloat32(
      offset + 28,
      attributeComponent(tangent, index, 1),
      true,
    );
    view.setFloat32(
      offset + 32,
      attributeComponent(tangent, index, 2),
      true,
    );
    view.setFloat32(
      offset + 36,
      attributeComponent(tangent, index, 3, 1),
      true,
    );
    if (uv) {
      view.setFloat32(offset + 40, attributeComponent(uv, index, 0), true);
      view.setFloat32(offset + 44, attributeComponent(uv, index, 1), true);
    }
  }
  let sourceIndices;
  if (geometry.index?.array) {
    const source = geometry.index.array;
    sourceIndices = source instanceof Uint32Array
      ? source
      : Uint32Array.from(source);
  } else {
    sourceIndices = new Uint32Array(vertexCount);
    for (let index = 0; index < vertexCount; index++) {
      sourceIndices[index] = index;
    }
  }
  const rangeStart = Math.max(
    0,
    Math.trunc(Number(indexRange?.start) || 0),
  );
  const rangeCount = indexRange
    ? Math.min(
      Math.max(0, Math.trunc(Number(indexRange.count) || 0)),
      sourceIndices.length - rangeStart,
    )
    : sourceIndices.length - rangeStart;
  const indices = sourceIndices.slice(rangeStart, rangeStart + rangeCount);
  const meshletVertices = [];
  const meshletTriangles = [];
  const descriptors = [];
  let triangleStart = 0;
  while (triangleStart + 2 < indices.length) {
    const localVertices = new Map();
    const localIndices = [];
    const meshletVertexStart = meshletVertices.length;
    let triangleCount = 0;
    while (triangleStart + 2 < indices.length && triangleCount < 124) {
      const triangle = [
        indices[triangleStart],
        indices[triangleStart + 1],
        indices[triangleStart + 2],
      ];
      if (triangle.some((value) => value >= vertexCount)) break;
      const candidate = new Set(localVertices.keys());
      for (const value of triangle) candidate.add(value);
      if (candidate.size > 64 && triangleCount > 0) break;
      for (const value of triangle) {
        if (!localVertices.has(value)) {
          localVertices.set(value, localVertices.size);
          meshletVertices.push(value);
        }
      }
      for (const value of triangle) {
        localIndices.push(localVertices.get(value));
      }
      triangleCount++;
      triangleStart += 3;
    }
    if (!triangleCount) break;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (const vertexIndex of localVertices.keys()) {
      const x = attributeComponent(position, vertexIndex, 0);
      const y = attributeComponent(position, vertexIndex, 1);
      const z = attributeComponent(position, vertexIndex, 2);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      maxZ = Math.max(maxZ, z);
      nx += attributeComponent(normal, vertexIndex, 0);
      ny += attributeComponent(normal, vertexIndex, 1);
      nz += attributeComponent(normal, vertexIndex, 2);
    }
    const center = [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
    const radius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5;
    const cone = normalize3(nx, ny, nz);
    descriptors.push({
      vertexOffset: meshletVertexStart,
      triangleOffset: meshletTriangles.length,
      vertexCount: localVertices.size,
      triangleCount,
      center,
      radius,
      cone,
    });
    meshletTriangles.push(...localIndices);
  }
  const descriptorBytes = new Uint8Array(Math.max(1, descriptors.length) * 60);
  const descriptorView = new DataView(descriptorBytes.buffer);
  for (let index = 0; index < descriptors.length; index++) {
    const descriptor = descriptors[index];
    const offset = index * 60;
    descriptorView.setUint32(offset, descriptor.vertexOffset, true);
    descriptorView.setUint32(offset + 4, descriptor.triangleOffset, true);
    descriptorView.setUint32(offset + 8, descriptor.vertexCount, true);
    descriptorView.setUint32(offset + 12, descriptor.triangleCount, true);
    for (let axis = 0; axis < 3; axis++) {
      descriptorView.setFloat32(offset + 16 + axis * 4, descriptor.center[axis], true);
    }
    descriptorView.setFloat32(offset + 28, descriptor.radius, true);
    for (let axis = 0; axis < 3; axis++) {
      descriptorView.setFloat32(offset + 32 + axis * 4, descriptor.center[axis], true);
      descriptorView.setFloat32(offset + 44 + axis * 4, descriptor.cone[axis], true);
    }
    descriptorView.setFloat32(offset + 56, 1.0, true);
  }
  let gMinX = Infinity, gMinY = Infinity, gMinZ = Infinity;
  let gMaxX = -Infinity, gMaxY = -Infinity, gMaxZ = -Infinity;
  for (let i = 0; i < vertexCount; i++) {
    const x = attributeComponent(position, i, 0);
    const y = attributeComponent(position, i, 1);
    const z = attributeComponent(position, i, 2);
    if (x < gMinX) gMinX = x;
    if (y < gMinY) gMinY = y;
    if (z < gMinZ) gMinZ = z;
    if (x > gMaxX) gMaxX = x;
    if (y > gMaxY) gMaxY = y;
    if (z > gMaxZ) gMaxZ = z;
  }
  const boundingSphere = vertexCount > 0
    ? [
      (gMinX + gMaxX) * 0.5,
      (gMinY + gMaxY) * 0.5,
      (gMinZ + gMaxZ) * 0.5,
      Math.max(1e-4, Math.hypot(gMaxX - gMinX, gMaxY - gMinY, gMaxZ - gMinZ) * 0.5),
    ]
    : [0, 0, 0, 1];
  return {
    vertexBytes,
    vertexCount,
    indices,
    meshletVertices: Uint32Array.from(meshletVertices),
    meshletTriangles: Uint8Array.from(meshletTriangles),
    descriptorBytes,
    meshletCount: descriptors.length,
    lods: [{ meshletOffset: 0, meshletCount: descriptors.length, error: 0 }],
    boundingSphere,
    colorWords: packVertexColors(
      geometry.attributes?.color,
      vertexCount,
    ),
  };
}

function packFromMeshoptClusters(geometry, clusters) {
  const vertexArray = clusters?.vertexArray;
  const indexArray = clusters?.indexArray;
  const chunkArray = clusters?.chunkArray;
  const lodOffsetValues = clusters?.lodOffsetValues;
  const stride = Math.max(2, Math.trunc(Number(clusters?.stride) || 2));
  const lodCount = Math.min(
    6,
    Math.max(0, Math.trunc(Number(clusters?.lodCount) || 0)),
  );
  if (!vertexArray?.length || !indexArray?.length || !chunkArray?.length ||
      !Array.isArray(lodOffsetValues) || lodCount === 0) {
    return null;
  }
  const floatsPerVertex = stride * 4;
  const vertexCount = Math.floor(vertexArray.length / floatsPerVertex);
  if (vertexCount <= 0) return null;

  const vertexBytes = new Uint8Array(vertexCount * 48);
  const view = new DataView(vertexBytes.buffer);
  for (let i = 0; i < vertexCount; i++) {
    const base = i * floatsPerVertex;
    const x = finite(vertexArray[base + 0]);
    const y = finite(vertexArray[base + 1]);
    const z = finite(vertexArray[base + 2]);
    const u = finite(vertexArray[base + 3]);
    const n = normalize3(
      finite(vertexArray[base + 4]),
      finite(vertexArray[base + 5]),
      finite(vertexArray[base + 6], 1),
    );
    const v = finite(vertexArray[base + 7]);
    const upX = Math.abs(n[1]) < 0.99 ? 0 : 1;
    const upY = Math.abs(n[1]) < 0.99 ? 1 : 0;
    const t = normalize3(upY * n[2], -upX * n[2], upX * n[1] - upY * n[0]);
    const offset = i * 48;
    view.setFloat32(offset + 0, x, true);
    view.setFloat32(offset + 4, y, true);
    view.setFloat32(offset + 8, z, true);
    view.setFloat32(offset + 12, n[0], true);
    view.setFloat32(offset + 16, n[1], true);
    view.setFloat32(offset + 20, n[2], true);
    view.setFloat32(offset + 24, t[0], true);
    view.setFloat32(offset + 28, t[1], true);
    view.setFloat32(offset + 32, t[2], true);
    view.setFloat32(offset + 36, 1.0, true);
    view.setFloat32(offset + 40, u, true);
    view.setFloat32(offset + 44, v, true);
  }

  const meshletVertices = [];
  const meshletTriangles = [];
  const descriptors = [];
  const lods = [];
  const lod0Indices = [];
  const MESHLET_TRIS = 64;

  for (let lodIdx = 0; lodIdx < lodCount; lodIdx++) {
    const info = lodOffsetValues[lodIdx];
    const triStart = Math.max(0, Math.trunc(Number(info?.x) || 0));
    const numTris = Math.max(0, Math.trunc(Number(info?.y) || 0));
    const chunkStart = Math.max(0, Math.trunc(Number(info?.z) || 0));
    const error = Math.max(0, finite(info?.w));
    const numChunks = Math.floor(numTris / MESHLET_TRIS);
    const lodMeshletOffset = descriptors.length;

    for (let m = 0; m < numChunks; m++) {
      const chunkIdx = chunkStart + m;
      const chunkTriBase = (triStart + m * MESHLET_TRIS) * 3;
      const chunkTris = [];
      for (let t = 0; t < MESHLET_TRIS; t++) {
        const idxOff = chunkTriBase + t * 3;
        if (idxOff + 2 >= indexArray.length) break;
        const a = indexArray[idxOff + 0] >>> 0;
        const b = indexArray[idxOff + 1] >>> 0;
        const c = indexArray[idxOff + 2] >>> 0;
        if (a === b || b === c || a === c ||
            a >= vertexCount || b >= vertexCount || c >= vertexCount) {
          continue;
        }
        chunkTris.push(a, b, c);
        if (lodIdx === 0) lod0Indices.push(a, b, c);
      }
      if (chunkTris.length === 0) continue;

      let cursor = 0;
      while (cursor + 2 < chunkTris.length) {
        const localMap = new Map();
        const localIdx = [];
        const mvStart = meshletVertices.length;
        let triCount = 0;
        while (cursor + 2 < chunkTris.length && triCount < 124) {
          const a = chunkTris[cursor];
          const b = chunkTris[cursor + 1];
          const c = chunkTris[cursor + 2];
          let added = 0;
          if (!localMap.has(a)) added++;
          if (b !== a && !localMap.has(b)) added++;
          if (c !== a && c !== b && !localMap.has(c)) added++;
          if (localMap.size + added > 64 && triCount > 0) break;
          for (const vIdx of [a, b, c]) {
            let local = localMap.get(vIdx);
            if (local === undefined) {
              local = localMap.size;
              localMap.set(vIdx, local);
              meshletVertices.push(vIdx);
            }
            localIdx.push(local);
          }
          triCount++;
          cursor += 3;
        }
        if (triCount === 0) break;
        const cb = chunkIdx * 8;
        descriptors.push({
          vertexOffset: mvStart,
          triangleOffset: meshletTriangles.length,
          vertexCount: localMap.size,
          triangleCount: triCount,
          center: [
            finite(chunkArray[cb + 0]),
            finite(chunkArray[cb + 1]),
            finite(chunkArray[cb + 2]),
          ],
          radius: Math.max(1e-4, finite(chunkArray[cb + 3])),
          cone: [
            finite(chunkArray[cb + 4]),
            finite(chunkArray[cb + 5]),
            finite(chunkArray[cb + 6]),
          ],
          coneCutoff: finite(chunkArray[cb + 7], 1.0),
        });
        for (let k = 0; k < localIdx.length; k++) {
          meshletTriangles.push(localIdx[k]);
        }
      }
    }

    const lodMeshletCount = descriptors.length - lodMeshletOffset;
    if (lodMeshletCount > 0) {
      lods.push({
        meshletOffset: lodMeshletOffset,
        meshletCount: lodMeshletCount,
        error,
      });
    }
  }
  if (descriptors.length === 0 || lods.length === 0) return null;

  const descriptorBytes = new Uint8Array(descriptors.length * 60);
  const descriptorView = new DataView(descriptorBytes.buffer);
  for (let i = 0; i < descriptors.length; i++) {
    const d = descriptors[i];
    const offset = i * 60;
    descriptorView.setUint32(offset + 0, d.vertexOffset, true);
    descriptorView.setUint32(offset + 4, d.triangleOffset, true);
    descriptorView.setUint32(offset + 8, d.vertexCount, true);
    descriptorView.setUint32(offset + 12, d.triangleCount, true);
    descriptorView.setFloat32(offset + 16, d.center[0], true);
    descriptorView.setFloat32(offset + 20, d.center[1], true);
    descriptorView.setFloat32(offset + 24, d.center[2], true);
    descriptorView.setFloat32(offset + 28, d.radius, true);
    descriptorView.setFloat32(offset + 32, d.center[0], true);
    descriptorView.setFloat32(offset + 36, d.center[1], true);
    descriptorView.setFloat32(offset + 40, d.center[2], true);
    descriptorView.setFloat32(offset + 44, d.cone[0], true);
    descriptorView.setFloat32(offset + 48, d.cone[1], true);
    descriptorView.setFloat32(offset + 52, d.cone[2], true);
    descriptorView.setFloat32(offset + 56, d.coneCutoff, true);
  }
  const bs = clusters.boundingSphere ?? geometry.boundingSphere;
  const boundingSphere = bs
    ? [
      finite(bs.center?.x),
      finite(bs.center?.y),
      finite(bs.center?.z),
      Math.max(1e-4, finite(bs.radius, 1)),
    ]
    : [0, 0, 0, 1];
  return {
    vertexBytes,
    vertexCount,
    indices: Uint32Array.from(lod0Indices),
    meshletVertices: Uint32Array.from(meshletVertices),
    meshletTriangles: Uint8Array.from(meshletTriangles),
    descriptorBytes,
    meshletCount: descriptors.length,
    lods,
    boundingSphere,
    colorWords: null,
  };
}

function isSkinnedObject(object) {
  return object?.isSkinnedMesh === true &&
    !!object.geometry?.attributes?.skinIndex &&
    !!object.geometry?.attributes?.skinWeight &&
    !!object.skeleton;
}

function isMorphObject(object) {
  const positions = object?.geometry?.morphAttributes?.position;
  return Array.isArray(positions) && positions.length > 0 &&
    typeof object?.morphTargetInfluences?.length === 'number' &&
    object.morphTargetInfluences.length > 0;
}

function packSkinData(geometry, vertexCount) {
  const skinIndex = geometry?.attributes?.skinIndex;
  const skinWeight = geometry?.attributes?.skinWeight;
  if (!(skinIndex?.count > 0) || !(skinWeight?.count > 0) ||
      vertexCount <= 0) {
    return null;
  }
  const bytes = new Uint8Array(vertexCount * 32);
  const view = new DataView(bytes.buffer);
  const indexSize = Math.max(1, Math.trunc(skinIndex.itemSize || 4));
  const weightSize = Math.max(1, Math.trunc(skinWeight.itemSize || 4));
  const weights = new Float32Array(4);
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const offset = vertex * 32;
    let weightSum = 0;
    for (let component = 0; component < 4; component++) {
      const sourceComponent = Math.min(component, weightSize - 1);
      const value = Math.max(
        0,
        attributeComponent(skinWeight, vertex, sourceComponent, 0),
      );
      weights[component] = value;
      weightSum += value;
    }
    if (weightSum > 1e-8) {
      for (let component = 0; component < 4; component++) {
        weights[component] /= weightSum;
      }
    } else {
      weights[0] = 1;
    }
    for (let component = 0; component < 4; component++) {
      const sourceComponent = Math.min(component, indexSize - 1);
      const joint = Math.max(
        0,
        Math.trunc(attributeComponent(
          skinIndex,
          vertex,
          sourceComponent,
          0,
        )),
      );
      view.setUint32(offset + component * 4, joint, true);
      view.setFloat32(offset + 16 + component * 4, weights[component], true);
    }
  }
  return bytes;
}

function packMorphData(geometry, vertexCount) {
  const positions = geometry?.morphAttributes?.position;
  const normals = geometry?.morphAttributes?.normal;
  if (!Array.isArray(positions) || positions.length === 0 ||
      vertexCount <= 0) {
    return null;
  }
  const targetCount = Math.max(
    positions.length,
    Array.isArray(normals) ? normals.length : 0,
  );
  const targetStride = vertexCount * 12;
  const hasNormals = Array.isArray(normals) && normals.length > 0;
  const bytes = new Uint8Array(
    targetCount * targetStride * (hasNormals ? 2 : 1),
  );
  const view = new DataView(bytes.buffer);
  const writeTarget = (attributes, blockBase, target) => {
    const attribute = attributes?.[target];
    const count = Math.min(vertexCount, Math.trunc(attribute?.count || 0));
    const targetBase = blockBase + target * targetStride;
    if (!(attribute?.count > 0)) return;
    for (let vertex = 0; vertex < count; vertex++) {
      const destination = targetBase + vertex * 12;
      view.setFloat32(
        destination,
        attributeComponent(attribute, vertex, 0, 0),
        true,
      );
      view.setFloat32(
        destination + 4,
        attributeComponent(attribute, vertex, 1, 0),
        true,
      );
      view.setFloat32(
        destination + 8,
        attributeComponent(attribute, vertex, 2, 0),
        true,
      );
    }
  };
  for (let target = 0; target < targetCount; target++) {
    writeTarget(
      positions,
      0,
      target,
    );
    if (hasNormals) {
      writeTarget(
        normals,
        targetCount * targetStride,
        target,
      );
    }
  }
  return {
    bytes,
    targetCount,
    targetStride,
    normalBase: hasNormals ? targetCount * targetStride : 0,
    relative: geometry.morphTargetsRelative === true,
    hasNormals,
  };
}

function halton(index, base) {
  let result = 0;
  let fraction = 1 / base;
  let value = index;
  while (value > 0) {
    result += fraction * (value % base);
    value = Math.floor(value / base);
    fraction /= base;
  }
  return result;
}

function reversedProjection(camera, width, height, jitterPxX = 0, jitterPxY = 0) {
  const near = Math.max(1e-7, finite(camera.near, 0.1));
  const far = Math.max(near + 1e-3, finite(camera.far, 1000));
  if (camera?.isOrthographicCamera === true) {
    const out = createReversedZOrthographicProjection(camera);
    out[12] += 2 * jitterPxX / Math.max(1, width);
    out[13] -= 2 * jitterPxY / Math.max(1, height);
    return out;
  }
  const rawFovDeg = finite(camera.fov, 50);
  const fovSign = rawFovDeg < 0 ? -1 : 1;
  const fov = fovSign *
    Math.max(1e-3, Math.abs(rawFovDeg) * Math.PI / 180);
  const aspect = Math.max(1e-4, finite(camera.aspect, width / Math.max(1, height)));
  const zoom = Math.max(1e-4, finite(camera.zoom, 1));
  const halfHeight = near * Math.tan(fov * 0.5) / zoom;
  let viewHeight = 2 * halfHeight;
  let viewWidth = aspect * viewHeight;
  let left = -0.5 * viewWidth;
  let top = halfHeight;
  const view = camera.view;
  if (view?.enabled === true) {
    const fullWidth = Math.max(1e-6, finite(view.fullWidth, width));
    const fullHeight = Math.max(1e-6, finite(view.fullHeight, height));
    left += finite(view.offsetX) * viewWidth / fullWidth;
    top -= finite(view.offsetY) * viewHeight / fullHeight;
    viewWidth *= Math.max(0, finite(view.width, width)) / fullWidth;
    viewHeight *= Math.max(0, finite(view.height, height)) / fullHeight;
  }
  const right = left + viewWidth;
  const bottom = top - viewHeight;
  const out = new Float32Array(16);
  out[0] = 2 * near / Math.max(1e-12, right - left);
  out[5] = 2 * near / Math.max(1e-12, top - bottom);
  out[8] = -(right + left) / Math.max(1e-12, right - left) +
    (2 * jitterPxX) / Math.max(1, width);
  out[9] = -(top + bottom) / Math.max(1e-12, top - bottom) -
    (2 * jitterPxY) / Math.max(1, height);
  out[10] = near / (far - near);
  out[11] = -1;
  out[14] = far * near / (far - near);
  return out;
}

function standardGlProjection(camera, width, height) {
  const near = Math.max(1e-7, finite(camera.near, 0.1));
  const far = Math.max(near + 1e-3, finite(camera.far, 1000));
  if (camera?.isOrthographicCamera === true) {
    const zoom = Math.max(1e-4, finite(camera.zoom, 1));
    const left = finite(camera.left, -1);
    const right = Math.max(left + 1e-4, finite(camera.right, 1));
    const bottom = finite(camera.bottom, -1);
    const top = Math.max(bottom + 1e-4, finite(camera.top, 1));
    const out = new Float32Array(16);
    out[0] = 2 * zoom / (right - left);
    out[5] = 2 * zoom / (top - bottom);
    out[10] = -2 / (far - near);
    out[12] = -(right + left) * zoom / (right - left);
    out[13] = -(top + bottom) * zoom / (top - bottom);
    out[14] = -(far + near) / (far - near);
    out[15] = 1;
    return out;
  }
  const rawFovDeg = finite(camera.fov, 50);
  const fovSign = rawFovDeg < 0 ? -1 : 1;
  const fov = fovSign *
    Math.max(1e-3, Math.abs(rawFovDeg) * Math.PI / 180);
  const aspect = Math.max(
    1e-4,
    finite(camera.aspect, width / Math.max(1, height)),
  );
  const zoom = Math.max(1e-4, finite(camera.zoom, 1));
  const halfHeight = near * Math.tan(fov * 0.5) / zoom;
  let viewHeight = 2 * halfHeight;
  let viewWidth = aspect * viewHeight;
  let left = -0.5 * viewWidth;
  let top = halfHeight;
  const view = camera.view;
  if (view?.enabled === true) {
    const fullWidth = Math.max(1e-6, finite(view.fullWidth, width));
    const fullHeight = Math.max(1e-6, finite(view.fullHeight, height));
    left += finite(view.offsetX) * viewWidth / fullWidth;
    top -= finite(view.offsetY) * viewHeight / fullHeight;
    viewWidth *= Math.max(0, finite(view.width, width)) / fullWidth;
    viewHeight *= Math.max(0, finite(view.height, height)) / fullHeight;
  }
  const right = left + viewWidth;
  const bottom = top - viewHeight;
  const out = new Float32Array(16);
  out[0] = 2 * near / Math.max(1e-12, right - left);
  out[5] = 2 * near / Math.max(1e-12, top - bottom);
  out[8] = (right + left) / Math.max(1e-12, right - left);
  out[9] = (top + bottom) / Math.max(1e-12, top - bottom);
  out[10] = -(far + near) / (far - near);
  out[11] = -1;
  out[14] = -2 * far * near / (far - near);
  return out;
}

function cameraFrame(
  camera,
  width,
  height,
  frameIndex,
  jitterEnabled,
  previousUnjitteredViewProj,
) {
  if (camera?.isArrayCamera === true &&
      Array.isArray(camera.cameras) && camera.cameras.length > 0) {
    camera = camera.cameras[0];
  }
  const view = matrixElements(camera?.matrixWorldInverse);
  const phase = (frameIndex % 16) + 1;
  const jitterPx = jitterEnabled
    ? [halton(phase, 2) - 0.5, halton(phase, 3) - 0.5]
    : [0, 0];
  const projection = reversedProjection(camera, width, height, ...jitterPx);
  const unjitteredProjection = reversedProjection(camera, width, height, 0, 0);
  const standardGlProjMatrix = standardGlProjection(camera, width, height);
  const viewProj = multiplyColumnMajor(projection, view);
  const unjitteredViewProj = multiplyColumnMajor(unjitteredProjection, view);
  const inverseViewProj = invertColumnMajor(viewProj);
  return {
    viewMatrix: view,
    projMatrix: projection,
    standardGlProjMatrix,
    viewProj,
    unjitteredViewProj,
    invUnjitteredViewProj: invertColumnMajor(unjitteredViewProj),
    prevUnjitteredViewProj:
      previousUnjitteredViewProj ?? unjitteredViewProj,
    invViewProj: inverseViewProj,
    jitterPx,
    cameraPos: camera?.position
      ? [finite(camera.position.x), finite(camera.position.y), finite(camera.position.z)]
      : [0, 0, 0],
    cameraNear: Math.max(1e-7, finite(camera?.near, 0.1)),
    cameraFar: Math.max(1e-3, finite(camera?.far, 1000)),
  };
}

export class SceneSyncBridge {
  constructor(gpuDevice = null, options = {}) {
    this.gpu = gpuDevice;
    this.sourceRenderer = options.sourceRenderer ?? null;
    this._isNativeAsActive = typeof options.isNativeAsActive === 'function'
      ? options.isNativeAsActive
      : () => false;
    this._dialectExtractor = new ThreeDialectExtractor(
      options.windowObject ?? globalThis.window ?? null,
    );
    this._shaderTranspilerBridge = createShaderTranspilerBridge(
      gpuDevice,
      { renderer: options.renderer ?? null },
    );
    this._customShaderSubmissions = new WeakSet();
    this._shaderTranspileTelemetry = [];
    this._geometryCache = new WeakMap();
    this._groupGeometryCache = new WeakMap();
    this._batchedMeshCache = new WeakMap();
    this._materialCache = new WeakMap();
    this._memberTransforms = new WeakMap();
    this._objectIds = new WeakMap();
    this._nextObjectId = 1;
    this._skinObjectCache = new WeakMap();
    this._morphObjectCache = new WeakMap();
    this._instanceObjectCache = new WeakMap();
    this._skeletonBufferCache = new WeakMap();
    this._skinParity = 0;
    this._frameIndex = 0;
    this._previousViewProj = null;
    this._previousUnjitteredViewProj = null;
    this._previousStandardGlProjMatrix = null;
    this._staticAssetWorld = null;
    this._jitterEnabled = options.jitter !== false;
    this.legacyLightCompensation = 1;
    this._rayTracingEnabled = true;
    this.clippingPlanes = [];
    this.localClippingEnabled = false;
    this._unsupported = new UnsupportedFeatureRegistry(
      options.onUnsupportedFeature,
    );
    this._resources = [];
    this._pendingGeometryUploads = [];
    this._whiteTexture = null;
    this._normalTexture = null;
    this._aoMetalTexture = null;
    this._blackTexture = null;
    this._materialBuffer = null;
    this._materialExtBuffer = null;
    this._materialExtCapacity = 0;
    this._materialExtSrv = 0;
    this._instanceBuffer = null;
    this._instanceColorBuffer = null;
    this._instanceColorCapacity = 0;
    this._instanceColorSrv = 0;
    this._deformedVertexOffsetBuffer = null;
    this._deformedVertexOffsetCapacity = 0;
    this._deformedVertexOffsetSrv = 0;
    this._deformedVertexOffsetWriteSnapshot = null;
    this._lightBuffer = null;
    this._particleAlphaBuffer = null;
    this._particleAdditiveBuffer = null;
    this._lineBuffer = null;
    this._particleAlphaCapacity = 0;
    this._particleAdditiveCapacity = 0;
    this._lineCapacity = 0;
    this._materialCapacity = 0;
    this._instanceCapacity = 0;
    this._lightCapacity = 0;
    this._rtMetaBuffer = null;
    this._rtMetaCapacity = 0;
    this._materialWriteSnapshot = null;
    this._materialExtWriteSnapshot = null;
    this._localClipPlanesBuffer = null;
    this._localClipPlanesCapacity = 0;
    this._localClipPlanesSrv = 0;
    this._localClipPlanesWriteSnapshot = null;
    this._clipPlaneIds = new WeakMap();
    this._nextClipPlaneId = 1;
    this._instanceWriteSnapshot = null;
    this._instanceGpuOwnedSlots = new Uint8Array(0);
    this._instanceColorWriteSnapshot = null;
    this._lightWriteSnapshot = null;
    this._particleAlphaWriteSnapshot = null;
    this._particleAdditiveWriteSnapshot = null;
    this._lineWriteSnapshot = null;
    this._rtMetaWriteSnapshot = null;
    this._rtTlas = null;
    this._rtTlasSignature = '';
    this._materialSrv = 0;
    this._instanceSrv = 0;
    this._lightSrv = 0;
    this._materialCacheSize = 0;
    this._morphInfluenceUploads = 0;
    this._morphIdleSkips = 0;
    this._deformedBlasCache = new Map();
    this._deformedBlasResources = new Set();
    this._staticBlasGeometries = new Set();
    this._lastFrame = null;
    this._flatScene = null;
    this._flatSceneCamera = null;
    this._flatSceneObjects = [];
    this._flatSceneSignature = 0;
    this._gpuParticleSystems = new Set();
    this._syncPhaseMs = {
      collect: 0,
      combinedGeometry: 0,
      rayTracing: 0,
      tables: 0,
      camera: 0,
      materials: 0,
      overlays: 0,
      total: 0,
    };
    this._fastSyncEligible = false;
    this._fastSyncObjects = null;
    this._fastSyncMaterials = null;
    this._fastSyncGeometries = null;
    this._fastSyncLights = null;
    this._fastSyncEnvironment = null;
    this._instanceBytesScratch = null;
    this._instanceViewScratch = null;
    this._transformOnlyFrames = 0;
    this._transformOnlyFallbacks = 0;
    this._textureUploader = new StandardTextureUploadCache(gpuDevice, {
      onTextureReady: () => {
        this._materialWriteSnapshot = null;
        this._materialExtWriteSnapshot = null;
        this._fastSyncEligible = false;
        this._fastSyncEnvironment = null;
      },
      onUnsupportedFeature: (signal) => this._unsupportedFeature(
        signal.featureKey,
        signal.detail,
        {
          objectType: 'Texture',
          textureUuid: signal.textureUuid,
          textureVersion: signal.textureVersion,
        },
      ),
    });
  }

  get unsupportedSignals() {
    return this._unsupported.signals;
  }

  get silentDropCount() {
    return 0;
  }

  get shaderTranspileDiagnostics() {
    return [
      ...this._shaderTranspileTelemetry,
      ...this._shaderTranspilerBridge.diagnostics,
    ];
  }

  _submitCustomShaderPrograms(material) {
    if (!material || this._customShaderSubmissions.has(material)) return;
    const extracted = extractThreeShaderProgram(material);
    if (!extracted.detected) return;
    this._customShaderSubmissions.add(material);
    this._shaderTranspileTelemetry.push(Object.freeze({
      status: 'queued',
      programs: extracted.programs.map((program) => ({
        materialKind: program.materialKind,
        sourceLang: program.sourceLang,
        stage: program.stage,
        sourceBytes: program.sourceBytes,
      })),
      diagnostics: [...extracted.diagnostics],
    }));
    this._shaderTranspilerBridge.submitMaterial(material, {
      expandOnBeforeCompile: true,
    }).then((result) => {
      this._shaderTranspileTelemetry.push(Object.freeze({
        status: result.ok ? 'native-transpile-queued' : 'safe-fallback',
        result,
      }));
    }).catch((error) => {
      this._shaderTranspileTelemetry.push(Object.freeze({
        status: 'safe-fallback',
        message: String(error?.message || error),
      }));
    });
  }

  _unsupportedFeature(featureKey, detail, extra = {}) {
    return this._unsupported.emit(featureKey, detail, {
      phase: 'scene-sync',
      frame: this._frameIndex,
      ...extra,
    });
  }

  _objectId(object) {
    let id = this._objectIds.get(object);
    if (id === undefined) {
      id = this._nextObjectId++;
      this._objectIds.set(object, id);
    }
    return id;
  }

  _memberKey(object, groupIndex = -1, instanceIndex = -1) {
    return `${this._objectId(object)}:${groupIndex}:${instanceIndex}`;
  }

  _previousMemberMatrix(object, key) {
    return this._memberTransforms.get(object)?.get(key) ?? null;
  }

  _rememberMemberMatrix(object, key, matrix) {
    let transforms = this._memberTransforms.get(object);
    if (!transforms) {
      transforms = new Map();
      this._memberTransforms.set(object, transforms);
    }
    const previous = transforms.get(key);
    if (previous?.length === matrix.length) {
      previous.set(matrix);
    } else {
      transforms.set(key, new Float32Array(matrix));
    }
  }

  _groupGeometry(geometry, group, groupIndex, object = null) {
    if (!geometry?.attributes?.position) return null;
    let groups = this._groupGeometryCache.get(geometry);
    if (!groups) {
      groups = new Map();
      this._groupGeometryCache.set(geometry, groups);
    }
    const start = Math.max(0, Math.trunc(finite(group?.start)));
    const count = Math.max(0, Math.trunc(finite(group?.count)));
    const materialIndex = Math.max(0, Math.trunc(finite(group?.materialIndex)));
    const key =
      `${groupIndex}:${start}:${count}:${materialIndex}:${geometryRevisionKey(geometry)}`;
    if (groups.has(key)) return groups.get(key);
    const cpu = packGeometry(geometry, { start, count });
    if (!cpu?.indices.length) {
      this._unsupportedFeature(
        'GeometryGroup',
        `Material group ${groupIndex} has no packable indexed triangles`,
        { objectType: 'GeometryGroup' },
      );
      return null;
    }
    const sourceRecord = this._geometry(geometry, object);
    if (!sourceRecord) return null;
    cpu.skinData = sourceRecord.cpu.skinData;
    cpu.morphData = sourceRecord.cpu.morphData;
    const record = {
      cpu,
      gpu: sourceRecord.gpu,
      isMaterialGroup: true,
      sharedRecord: sourceRecord,
      isSkinned: sourceRecord.isSkinned === true,
      isMorphTarget: sourceRecord.isMorphTarget === true,
      groupIndex,
      groupStart: start,
      groupCount: count,
      groupMaterialIndex: materialIndex,
    };
    groups.set(key, record);
    return record;
  }

  _ensureDefaultTexture() {
    if (this._whiteTexture || !this.gpu?.isNative) return;
    const createDefault = (texels) => {
      const texture = this.gpu.createTexture({
        width: 1,
        height: 1,
        format: 'rgba8unorm',
        usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.COPY_DST,
      });
      this.gpu.writeTexture(
        texture,
        { width: 1, height: 1 },
        new Uint8Array(texels),
      );
      this._resources.push(texture);
      return texture;
    };
    this._whiteTexture = createDefault([255, 255, 255, 255]);
    this._normalTexture = createDefault([128, 128, 255, 255]);
    this._aoMetalTexture = createDefault([255, 255, 255, 255]);
    this._blackTexture = createDefault([0, 0, 0, 255]);
  }

  _geometry(geometry, object = null) {
    const cached = this._geometryCache.get(geometry);
    const revision = geometryRevisionKey(geometry);
    if (cached) {
      if (cached.revision !== revision) {
        const pipelineClusters =
      this.sourceRenderer?.drawingPipeline?.isMeshletDrawingPipeline === true
        ? this.sourceRenderer.drawingPipeline._clusters?.get?.(geometry) ?? null
        : null;
    const cpu = (pipelineClusters
      ? packFromMeshoptClusters(geometry, pipelineClusters)
      : null) ?? packGeometry(geometry);
        if (!cpu) {
          this._unsupportedFeature(
            'Geometry',
            'Geometry position data became unavailable after a version change',
            { objectType: objectFeatureType(object) },
          );
          return null;
        }
        cached.cpu = cpu;
        cached.revision = revision;
        if (isSkinnedObject(object)) {
          cached.cpu.skinData = packSkinData(geometry, cpu.vertexCount);
          cached.isSkinned = !!cached.cpu.skinData;
          this._ensureSkinGeometryBuffer(cached);
        }
        if (isMorphObject(object)) {
          cached.cpu.morphData = packMorphData(geometry, cpu.vertexCount);
          cached.isMorphTarget = !!cached.cpu.morphData;
          this._ensureMorphGeometryBuffer(cached);
        }
      }
      if (isSkinnedObject(object) && !cached.cpu.skinData) {
        cached.cpu.skinData = packSkinData(geometry, cached.cpu.vertexCount);
        cached.isSkinned = !!cached.cpu.skinData;
        this._ensureSkinGeometryBuffer(cached);
      }
      if (isMorphObject(object) && !cached.cpu.morphData) {
        cached.cpu.morphData = packMorphData(
          geometry,
          cached.cpu.vertexCount,
        );
        cached.isMorphTarget = !!cached.cpu.morphData;
        this._ensureMorphGeometryBuffer(cached);
      }
      return cached;
    }
    const pipelineClusters =
      this.sourceRenderer?.drawingPipeline?.isMeshletDrawingPipeline === true
        ? this.sourceRenderer.drawingPipeline._clusters?.get?.(geometry) ?? null
        : null;
    const cpu = (pipelineClusters
      ? packFromMeshoptClusters(geometry, pipelineClusters)
      : null) ?? packGeometry(geometry);
    if (!cpu) {
      this._unsupportedFeature(
        'Geometry',
        'Geometry has no readable position attribute',
        { objectType: objectFeatureType(object) },
      );
      return null;
    }
    const record = { cpu, gpu: null, revision };
    if (isSkinnedObject(object)) {
      cpu.skinData = packSkinData(geometry, cpu.vertexCount);
      record.isSkinned = !!cpu.skinData;
    }
    if (isMorphObject(object)) {
      cpu.morphData = packMorphData(geometry, cpu.vertexCount);
      record.isMorphTarget = !!cpu.morphData;
    }
    if (this.gpu?.isNative) {
      record.gpu = {
        skinBuffer: null,
        skinSrv: 0,
        morphBuffer: null,
        morphSrv: 0,
      };
      this._ensureSkinGeometryBuffer(record);
      this._ensureMorphGeometryBuffer(record);
    }
    this._geometryCache.set(geometry, record);
    return record;
  }

  _ensureSkinGeometryBuffer(record) {
    if (!record?.isSkinned || !record.cpu?.skinData ||
        !record.gpu || record.gpu.skinBuffer || !this.gpu?.isNative) {
      return;
    }
    record.gpu.skinBuffer = this.gpu.createBuffer({
      size: Math.max(4, record.cpu.skinData.byteLength),
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      data: record.cpu.skinData,
    });
    if (!record.gpu.skinBuffer?.handle) {
      throw new Error('SceneSyncBridge skin buffer allocation rejected');
    }
    record.gpu.skinSrv = this.gpu.getDescriptorIndex(
      record.gpu.skinBuffer,
      'srv',
    );
    this._resources.push(record.gpu.skinBuffer);
  }

  _destroyTrackedResource(resource) {
    if (!resource) return;
    this.gpu?.destroy?.(resource);
    const index = this._resources.indexOf(resource);
    if (index >= 0) this._resources.splice(index, 1);
  }

  _destroyDeformedBlas(cacheKey, cached) {
    if (!cacheKey || !cached) return;
    this._destroyTrackedResource(cached.blas);
    this._deformedBlasResources.delete(cached.blas);
    this._deformedBlasCache.delete(cacheKey);
  }

  _ensureMorphGeometryBuffer(record) {
    if (!record?.isMorphTarget || !record.cpu?.morphData ||
        !record.gpu || record.gpu.morphBuffer ||
        !this.gpu?.isNative) {
      return;
    }
    record.gpu.morphBuffer = this.gpu.createBuffer({
      size: Math.max(4, record.cpu.morphData.bytes.byteLength),
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      data: record.cpu.morphData.bytes,
    });
    if (!record.gpu.morphBuffer?.handle) {
      throw new Error('SceneSyncBridge morph target buffer allocation rejected');
    }
    record.gpu.morphSrv = this.gpu.getDescriptorIndex(
      record.gpu.morphBuffer,
      'srv',
    );
    this._resources.push(record.gpu.morphBuffer);
  }

  _skinObject(object, geometry) {
    if (!this.gpu?.isNative || !geometry?.gpu?.skinBuffer) return null;
    const skeleton = object.skeleton;
    if (typeof skeleton.update === 'function') skeleton.update();
    const source = skeleton.boneMatrices;
    if (!source || source.length < 16 || source.length % 16 !== 0) return null;
    const boneCount = source.length / 16;
    const bind = object.bindMatrix?.elements;
    const bindInverse = object.bindMatrixInverse?.elements;
    let runtime = this._skinObjectCache.get(object);
    if (!runtime) {
      runtime = {
        boneBaseOffset: 0,
        boneBuffer: null,
        boneSrv: 0,
        boneCapacityBytes: 0,
        boneMatrices: null,
        rawMatricesSnapshot: null,
        scratchMatrices: null,
        effectiveMatrices: null,
        boneCount: 0,
        bindMatrixInitialized: false,
        hasBind: false,
        matricesReady: false,
      };
      this._skinObjectCache.set(object, runtime);
    }
    if (!runtime.bindSnapshot) {
      runtime.bindSnapshot = new Float32Array(16);
      runtime.bindInverseSnapshot = new Float32Array(16);
    }
    const hasBind = bind?.length === 16 && bindInverse?.length === 16;
    const bindChanged =
      hasBind !== runtime.hasBind ||
      (hasBind && (
        !runtime.bindMatrixInitialized ||
        !matrixEqual(runtime.bindSnapshot, bind) ||
        !matrixEqual(runtime.bindInverseSnapshot, bindInverse)
      ));
    if (hasBind) {
      runtime.bindSnapshot.set(bind);
      runtime.bindInverseSnapshot.set(bindInverse);
      runtime.bindMatrixInitialized = true;
    }
    if (runtime.scratchMatrices?.length !== source.length) {
      runtime.scratchMatrices = new Float32Array(source.length);
      runtime.boneMatrices = new Float32Array(source.length);
      runtime.rawMatricesSnapshot = new Float32Array(source.length);
      runtime.effectiveMatrices = hasBind
        ? new Float32Array(source.length)
        : null;
      runtime.matricesReady = false;
    }
    if (hasBind && runtime.effectiveMatrices?.length !== source.length) {
      runtime.effectiveMatrices = new Float32Array(source.length);
    }
    const scratchMatrices = runtime.scratchMatrices;
    const boneMatrices = runtime.boneMatrices;
    for (let index = 0; index < source.length; index++) {
      const value = Number(source[index]);
      if (!Number.isFinite(value)) {
        throw new Error('SkinnedMesh skeleton produced a non-finite bone matrix');
      }
      scratchMatrices[index] = value;
    }

    const rawMatricesSnapshot = runtime.rawMatricesSnapshot;
    const rawChanged =
      !runtime.matricesReady ||
      !matrixEqual(rawMatricesSnapshot, scratchMatrices);
    rawMatricesSnapshot.set(scratchMatrices);
    const recomputeMatrices =
      !runtime.matricesReady || rawChanged || bindChanged;
    if (recomputeMatrices && hasBind) {
      const effective = runtime.effectiveMatrices;
      for (let bone = 0; bone < boneCount; bone++) {
        const start = bone * 16;
        multiplyColumnMajorInto(
          effective,
          start,
          scratchMatrices,
          start,
          bind,
          0,
        );
        multiplyColumnMajorInto(
          scratchMatrices,
          start,
          bindInverse,
          0,
          effective,
          start,
        );
      }
    }

    const requiredBytes = Math.max(64, boneMatrices.byteLength);
    const changed = recomputeMatrices &&
      !matrixEqual(boneMatrices, scratchMatrices);
    const replaceBoneBuffer =
      runtime.boneBuffer &&
      (runtime.boneCapacityBytes < requiredBytes ||
       runtime.boneCount !== boneCount);
    if (!runtime.boneBuffer || replaceBoneBuffer) {
      if (runtime.boneBuffer) {
        this._destroyTrackedResource(runtime.boneBuffer);
      }
      runtime.boneCapacityBytes = Math.max(
        64,
        1 << Math.ceil(Math.log2(Math.max(1, requiredBytes))),
      );
      runtime.boneBuffer = this.gpu.createBuffer({
        size: runtime.boneCapacityBytes,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: scratchMatrices,
      });
      if (!runtime.boneBuffer?.handle) {
        throw new Error('SceneSyncBridge bone buffer allocation rejected');
      }
      runtime.boneSrv = this.gpu.getDescriptorIndex(runtime.boneBuffer, 'srv');
      this._resources.push(runtime.boneBuffer);
    } else if (changed) {
      this.gpu.writeBuffer(runtime.boneBuffer, 0, scratchMatrices);
    }
    if (recomputeMatrices) {
      boneMatrices.set(scratchMatrices);
    }
    runtime.matricesReady = true;
    runtime.boneCount = boneCount;
    runtime.hasBind = hasBind;
    runtime.bindMode = object.bindMode;
    runtime.skeleton = skeleton;
    runtime.skinBuffer = geometry.gpu.skinBuffer;
    runtime.skinSrv = geometry.gpu.skinSrv;
    return runtime;
  }

  _morphObject(object, geometry) {
    if (!this.gpu?.isNative || !geometry?.gpu?.morphBuffer) return null;
    const influences = object?.morphTargetInfluences;
    if (typeof influences?.length !== 'number' ||
        influences.length === 0) {
      return null;
    }
    const packedCount = geometry.cpu?.morphData?.targetCount ?? 0;
    const targetCount = Math.min(packedCount, influences.length);
    if (targetCount <= 0) return null;
    let runtime = this._morphObjectCache.get(object);
    if (!runtime) {
      runtime = {
        influenceBuffer: null,
        influenceSrv: 0,
        values: new Float32Array(targetCount),
        targetCount,
        active: false,
      };
      this._morphObjectCache.set(object, runtime);
    } else if (runtime.values?.length !== targetCount) {
      runtime.values = new Float32Array(targetCount);
    }
    const values = runtime.values;
    let changed = false;
    let active = false;
    for (let target = 0; target < targetCount; target++) {
      const value = Number(influences[target]);
      if (!Number.isFinite(value)) {
        throw new Error(
          'Mesh morphTargetInfluences produced a non-finite value',
        );
      }
      changed = changed || Math.abs(values[target] - value) > 1.0e-7;
      values[target] = value;
      active = active || Math.abs(value) > 1.0e-7;
    }
    if (!runtime.influenceBuffer ||
        runtime.influenceBufferSize !== values.byteLength) {
      if (runtime.influenceBuffer) {
        this.gpu.destroy(runtime.influenceBuffer);
      }
      runtime.influenceBuffer = this.gpu.createBuffer({
        size: Math.max(4, values.byteLength),
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: values,
      });
      if (!runtime.influenceBuffer?.handle) {
        throw new Error(
          'SceneSyncBridge morph influence buffer allocation rejected',
        );
      }
      runtime.influenceSrv = this.gpu.getDescriptorIndex(
        runtime.influenceBuffer,
        'srv',
      );
      runtime.influenceBufferSize = values.byteLength;
      this._resources.push(runtime.influenceBuffer);
      this._morphInfluenceUploads++;
    } else if (changed) {
      this.gpu.writeBuffer(runtime.influenceBuffer, 0, values);
      this._morphInfluenceUploads++;
    }
    runtime.targetCount = targetCount;
    runtime.active = active;
    runtime.morphBuffer = geometry.gpu.morphBuffer;
    runtime.morphSrv = geometry.gpu.morphSrv;
    runtime.geometry = geometry;
    return runtime;
  }

  _material(materialObject) {
    if (!materialObject) return 0;
    const current = this._materialCache.get(materialObject);
    if (current !== undefined) return current;
    const index = this._materialCacheSize = (this._materialCacheSize || 0) + 1;
    this._materialCache.set(materialObject, index);
    return index;
  }

  _batchGeometryAt(object, state, geometryId) {
    if (typeof object.getGeometryAt === 'function') {
      return object.getGeometryAt(geometryId);
    }
    const range = typeof object.getGeometryRangeAt === 'function'
      ? object.getGeometryRangeAt(geometryId, {})
      : object._geometryInfo?.[geometryId] ??
        object._reservedRanges?.[geometryId];
    if (!range) return null;
    const revision = geometryRevisionKey(object.geometry);
    const key = [
      geometryId,
      range.vertexStart,
      range.vertexCount,
      range.indexStart,
      range.indexCount,
      revision,
    ].join(':');
    let geometry = state.geometrySlices.get(key);
    if (!geometry) {
      geometry = batchedSliceGeometry(object.geometry, range);
      if (geometry) state.geometrySlices.set(key, geometry);
    }
    return geometry;
  }

  _collectBatchedMeshEntries(object, addEntry, updates, entries) {
    const matrixData = object._matricesTexture?.image?.data;
    const count = Math.max(
      0,
      Math.trunc(finite(object.instanceCount, object.count)),
    );
    if (!this.gpu?.isNative ||
        !matrixData ||
        count <= 0 ||
        typeof object.customSort === 'function') {
      const fallbackState = { geometrySlices: new Map() };
      const objectWorld = matrixElements(object.matrixWorld);
      const matrixElementsBuf = new Float32Array(16);
      const matrixTarget = {
        elements: matrixElementsBuf,
        fromArray(source, offset = 0) {
          for (let index = 0; index < 16; index++) {
            matrixElementsBuf[index] = source[offset + index];
          }
          return this;
        },
      };
      const world = new Float32Array(16);
      for (let instanceId = 0; instanceId < count; instanceId++) {
        if (typeof object.getVisibleAt === 'function' &&
            object.getVisibleAt(instanceId) === false) {
          continue;
        }
        const geometryId = typeof object.getGeometryIdAt === 'function'
          ? object.getGeometryIdAt(instanceId)
          : instanceId;
        const geometry = this._batchGeometryAt(
          object,
          fallbackState,
          geometryId,
        );
        if (!geometry ||
            object.getMatrixAt(instanceId, matrixTarget) === false) {
          continue;
        }
        multiplyColumnMajorInto(
          world,
          0,
          objectWorld,
          0,
          matrixElementsBuf,
          0,
        );
        addEntry({
          object,
          geometry: this._geometry(geometry, object),
          material: Array.isArray(object.material)
            ? object.material[0]
            : object.material,
          world,
          sourceInstanceIndex: instanceId,
          instanceColor: encodeInstanceColor(object.instanceColor, instanceId),
        });
      }
      return;
    }

    let state = this._batchedMeshCache.get(object);
    if (!state) {
      state = {
        geometryRevision: '',
        instanceCount: -1,
        geometrySlices: new Map(),
        entries: [],
        matrixVersion: -1,
        colorVersion: -1,
        matrixDataLength: 0,
        colorDataLength: 0,
        matrixBuffer: null,
        matrixSrv: 0,
        colorBuffer: null,
        colorSrv: 0,
        objectWorldBuffer: null,
        objectWorldSrv: 0,
        objectWorld: new Float32Array(16),
        lastDispatchObjectWorld: new Float32Array(16),
        lastDispatchMatrixVersion: -1,
        lastDispatchColorVersion: -1,
        updateInputReady: false,
        unchangedInputFrames: 0,
        metaBuffer: null,
        metaSrv: 0,
        metaCapacity: 0,
      };
      this._batchedMeshCache.set(object, state);
    }

    const geometryRevision = geometryRevisionKey(object.geometry);
    const rebuild = object._visibilityChanged === true ||
      state.instanceCount !== count ||
      state.geometryRevision !== geometryRevision ||
      state.entries.length === 0;
    if (rebuild) {
      if (state.geometryRevision !== geometryRevision) {
        state.geometrySlices.clear();
      }
      state.entries.length = 0;
      const metadata = [];
      for (let instanceId = 0; instanceId < count; instanceId++) {
        const instanceInfo = object._instanceInfo?.[instanceId];
        if (instanceInfo?.active === false) continue;
        if (typeof object.getVisibleAt === 'function') {
          let visible = false;
          try {
            visible = object.getVisibleAt(instanceId) !== false;
          } catch {
            visible = false;
          }
          if (!visible) continue;
        }
        const geometryId = typeof object.getGeometryIdAt === 'function'
          ? object.getGeometryIdAt(instanceId)
          : instanceInfo?.geometryIndex ?? instanceId;
        const geometry = this._batchGeometryAt(
          object,
          state,
          geometryId,
        );
        if (!geometry) continue;
        const world = new Float32Array(16);
        multiplyColumnMajorInto(
          world,
          0,
          object.matrixWorld.elements,
          0,
          matrixData,
          instanceId * 16,
        );
        const entry = addEntry({
          object,
          geometry: this._geometry(geometry, object),
          material: Array.isArray(object.material)
            ? object.material[0]
            : object.material,
          world,
          sourceInstanceIndex: instanceId,
          instanceColor: encodeBatchColor(
            object._colorsTexture?.image?.data ?? object.instanceColor?.array,
            instanceId,
          ),
        });
        if (!entry) continue;
        entry.gpuDrivenBatch = true;
        entry.batchState = state;
        entry.batchInstanceId = instanceId;
        state.entries.push(entry);
        metadata.push(entry.instanceIndex, instanceId);
      }
      state.instanceCount = count;
      state.geometryRevision = geometryRevision;
      state.updateInputReady = false;
      object._visibilityChanged = false;
      const metaBytes = new Uint8Array(
        Math.max(8, metadata.length * Uint32Array.BYTES_PER_ELEMENT),
      );
      new Uint32Array(metaBytes.buffer).set(metadata);
      if (!state.metaBuffer || state.metaCapacity < metaBytes.byteLength) {
        if (state.metaBuffer) this.gpu.destroy(state.metaBuffer);
        state.metaCapacity = Math.max(
          64,
          1 << Math.ceil(Math.log2(Math.max(64, metaBytes.byteLength))),
        );
        state.metaBuffer = this.gpu.createBuffer({
          size: state.metaCapacity,
          usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
          data: new Uint8Array(state.metaCapacity),
        });
        state.metaSrv = state.metaBuffer?.handle
          ? this.gpu.getDescriptorIndex(state.metaBuffer, 'srv')
          : 0;
        this._resources.push(state.metaBuffer);
      }
      if (metaBytes.byteLength > 0) {
        this.gpu.writeBuffer(state.metaBuffer, 0, metaBytes);
      }
    } else {
      for (const entry of state.entries) {
        entry.instanceIndex = entries.length;
        entries.push(entry);
      }
    }

    const matrixVersion = Number(object._matricesTexture?.version) || 0;
    if (!state.matrixBuffer ||
        state.matrixDataLength !== matrixData.byteLength) {
      if (state.matrixBuffer) this.gpu.destroy(state.matrixBuffer);
      state.matrixDataLength = matrixData.byteLength;
      state.matrixBuffer = this.gpu.createBuffer({
        size: Math.max(64, matrixData.byteLength),
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: matrixData,
      });
      state.matrixSrv = state.matrixBuffer?.handle
        ? this.gpu.getDescriptorIndex(state.matrixBuffer, 'srv')
        : 0;
      state.matrixVersion = matrixVersion;
      this._resources.push(state.matrixBuffer);
    } else if (state.matrixVersion !== matrixVersion) {
      this.gpu.writeBuffer(state.matrixBuffer, 0, matrixData);
      state.matrixVersion = matrixVersion;
    }

    const colorData = object._colorsTexture?.image?.data ?? null;
    if (colorData) {
      const colorVersion = Number(object._colorsTexture?.version) || 0;
      if (!state.colorBuffer ||
          state.colorDataLength !== colorData.byteLength) {
        if (state.colorBuffer) this.gpu.destroy(state.colorBuffer);
        state.colorDataLength = colorData.byteLength;
        state.colorBuffer = this.gpu.createBuffer({
          size: Math.max(16, colorData.byteLength),
          usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
          data: colorData,
        });
        state.colorSrv = state.colorBuffer?.handle
          ? this.gpu.getDescriptorIndex(state.colorBuffer, 'srv')
          : 0;
        state.colorVersion = colorVersion;
        this._resources.push(state.colorBuffer);
      } else if (state.colorVersion !== colorVersion) {
        this.gpu.writeBuffer(state.colorBuffer, 0, colorData);
        state.colorVersion = colorVersion;
      }
    }

    if (!state.objectWorldBuffer) {
      state.objectWorldBuffer = this.gpu.createBuffer({
        size: 64,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: state.objectWorld,
      });
      state.objectWorldSrv = state.objectWorldBuffer?.handle
        ? this.gpu.getDescriptorIndex(state.objectWorldBuffer, 'srv')
        : 0;
      this._resources.push(state.objectWorldBuffer);
    }
    const worldSource = object.matrixWorld?.elements;
    let objectWorldChanged = false;
    if (worldSource?.length >= 16) {
      for (let index = 0; index < 16; index++) {
        const value = finite(worldSource[index]);
        if (state.objectWorld[index] !== value) {
          state.objectWorld[index] = value;
          objectWorldChanged = true;
        }
      }
      if (objectWorldChanged) {
        this.gpu.writeBuffer(
          state.objectWorldBuffer,
          0,
          state.objectWorld,
        );
      }
    }
    const colorVersion = Number(object._colorsTexture?.version) || 0;
    const dispatchInputsChanged =
      !state.updateInputReady ||
      state.lastDispatchMatrixVersion !== matrixVersion ||
      state.lastDispatchColorVersion !== colorVersion ||
      !matrixEqual(state.lastDispatchObjectWorld, state.objectWorld);
    if (dispatchInputsChanged) {
      state.lastDispatchMatrixVersion = matrixVersion;
      state.lastDispatchColorVersion = colorVersion;
      state.lastDispatchObjectWorld.set(state.objectWorld);
      state.unchangedInputFrames = 0;
      state.updateInputReady = true;
    } else {
      state.unchangedInputFrames = Math.min(
        2,
        state.unchangedInputFrames + 1,
      );
    }
    if (state.entries.length > 0 &&
        state.matrixSrv && state.metaSrv && state.objectWorldSrv) {
      updates.push({
        state,
        count: state.entries.length,
        customSort: typeof object.customSort === 'function',
        idleSkip: state.unchangedInputFrames >= 2,
      });
    }
  }

  _flushPendingGeometryUploads(maxBytes = 1024 * 1024) {
    if (!this.gpu?.isNative || this._pendingGeometryUploads.length === 0) {
      return true;
    }
    let uploadedBytes = 0;
    const chunkSize = 256 * 1024;
    while (this._pendingGeometryUploads.length > 0 &&
           uploadedBytes < maxBytes) {
      const upload = this._pendingGeometryUploads[0];
      if (!upload.buffer?.handle) {
        this._pendingGeometryUploads.shift();
        continue;
      }
      const remaining = upload.data.byteLength - upload.offset;
      if (remaining <= 0) {
        this._pendingGeometryUploads.shift();
        continue;
      }
      const chunkBytes = Math.min(
        chunkSize,
        remaining,
        maxBytes - uploadedBytes,
      );
      const chunk = upload.data.subarray(
        upload.offset,
        upload.offset + chunkBytes,
      );
      if (!this.gpu.writeBuffer(upload.buffer, upload.offset, chunk)) {
        return false;
      }
      upload.offset += chunkBytes;
      uploadedBytes += chunkBytes;
      if (upload.offset >= upload.data.byteLength) {
        this._pendingGeometryUploads.shift();
      }
    }
    return this._pendingGeometryUploads.length === 0;
  }

  _ensureCombinedGeometry(entries, options = {}) {
    if (!this.gpu?.isNative) return null;
    const hasDeformation = entries.some((entry) => entry.isDeformedMesh);
    const uniqueGeometryKey = [];
    const seenGeometry = new Set();
    for (const entry of entries) {
      if (seenGeometry.has(entry.geometry)) continue;
      seenGeometry.add(entry.geometry);
      uniqueGeometryKey.push(entry.geometry);
    }
    const key = uniqueGeometryKey;
    const geometryRevision = uniqueGeometryKey
      .map((record) => record.revision ??
        geometryRevisionKey(record.cpu?.geometry ?? record))
      .join('|');
    const dynamicKey = entries
      .filter((entry) => entry.isDeformedMesh)
      .map((entry) => entry.object);
    const previousKey = this._combinedGeometryKey;
    const previousDynamicKey = this._combinedGeometryDynamicKey;
    if (this._combinedGeometry &&
        this._combinedGeometryHasDeformation === hasDeformation &&
        previousKey?.length === key.length &&
        key.every((geometry, index) => geometry === previousKey[index]) &&
        geometryRevision === this._combinedGeometryRevision &&
        previousDynamicKey?.length === dynamicKey.length &&
        dynamicKey.every(
          (object, index) => object === previousDynamicKey[index],
        )) {
      if (options.rebuildLegacyDrawTable !== false) {
        this._updateDynamicDrawTable(this._combinedGeometry, entries);
      }
      this._ensureSecondaryDeformedBuffer(this._combinedGeometry);
      this._bindDeformedSlots(this._combinedGeometry, entries);
      this._selectDeformedBuffers(this._combinedGeometry);
      return this._combinedGeometry;
    }

    const retiredCombinedResources =
      new Set(this._combinedGeometryResources ?? []);
    this._pendingGeometryUploads = this._pendingGeometryUploads.filter(
      (upload) => !retiredCombinedResources.has(upload.buffer),
    );
    for (const resource of retiredCombinedResources) {
      try {
        this.gpu.destroy(resource);
      } catch (error) {
        console.warn(
          '[Casimir/fallback] combined geometry teardown failed',
          { resource, error },
        );
      }
    }
    const unique = new Map();
    let vertexBase = 0;
    let meshletBase = 0;
    let triangleBase = 0;
    let indexBase = 0;
    let meshletVertexCount = 0;
    let triangleByteCount = 0;
    const uniqueList = [];
    for (const entry of entries) {
      const record = entry.geometry;
      if (unique.has(record)) continue;
      const sharedRecord = record.isMaterialGroup
        ? record.sharedRecord ?? null
        : null;
      if (sharedRecord) {
        let sharedBase = unique.get(sharedRecord);
        if (!sharedBase) {
          sharedBase = {
            geometryIndex: uniqueList.length,
            vertexBase,
            meshletBase,
            triangleBase,
            indexBase,
            vertexCount: sharedRecord.cpu.vertexCount,
            indexCount: 0,
            meshletCount: 0,
            lods: [],
            boundingSphere: sharedRecord.cpu.boundingSphere ?? [0, 0, 0, 1],
            vertexOnly: true,
          };
          unique.set(sharedRecord, sharedBase);
          uniqueList.push(sharedBase);
          vertexBase += sharedRecord.cpu.vertexCount;
        }
        const meta = {
          geometryIndex: uniqueList.length,
          vertexBase: sharedBase.vertexBase,
          meshletBase,
          triangleBase,
          indexBase,
          vertexCount: record.cpu.vertexCount,
          indexCount: record.cpu.indices.length,
          meshletCount: record.cpu.meshletCount,
          lods: record.cpu.lods ?? [{
            meshletOffset: 0,
            meshletCount: record.cpu.meshletCount,
            error: 0,
          }],
          boundingSphere: record.cpu.boundingSphere ?? [0, 0, 0, 1],
          sharedVertexBase: true,
        };
        unique.set(record, meta);
        uniqueList.push(meta);
        meshletBase += record.cpu.meshletCount;
        triangleBase += record.cpu.meshletTriangles.byteLength;
        indexBase += record.cpu.indices.byteLength;
        meshletVertexCount += record.cpu.meshletVertices.length;
        triangleByteCount += record.cpu.meshletTriangles.byteLength;
        continue;
      }
      const meta = {
        geometryIndex: uniqueList.length,
        vertexBase,
        meshletBase,
        triangleBase,
        indexBase,
        vertexCount: record.cpu.vertexCount,
        indexCount: record.cpu.indices.length,
        meshletCount: record.cpu.meshletCount,
        lods: record.cpu.lods ?? [{
          meshletOffset: 0,
          meshletCount: record.cpu.meshletCount,
          error: 0,
        }],
        boundingSphere: record.cpu.boundingSphere ?? [0, 0, 0, 1],
      };
      unique.set(record, meta);
      uniqueList.push(meta);
      vertexBase += record.cpu.vertexCount;
      meshletBase += record.cpu.meshletCount;
      triangleBase += record.cpu.meshletTriangles.byteLength;
      indexBase += record.cpu.indices.byteLength;
      meshletVertexCount += record.cpu.meshletVertices.length;
      triangleByteCount += record.cpu.meshletTriangles.byteLength;
    }

    const deformedSlots = new WeakMap();
    let deformedVertexCursor = vertexBase;
    let deformedSlotCount = 0;
    for (const entry of entries) {
      if (!entry.isDeformedMesh) continue;
      const base = unique.get(entry.geometry);
      if (!base || deformedSlots.has(entry.object)) continue;
      deformedSlots.set(entry.object, {
        vertexBase: deformedVertexCursor,
        vertexOffset: deformedVertexCursor - base.vertexBase,
      });
      deformedVertexCursor += entry.geometry.cpu.vertexCount;
      deformedSlotCount++;
    }

    const combinedVertices = new Uint8Array(vertexBase * 48);
    const deformedVertices = hasDeformation
      ? new Uint8Array(deformedVertexCursor * 48)
      : null;
    const combinedDescriptors = new Uint8Array(meshletBase * 60);
    const combinedMeshletBounds = new Float32Array(meshletBase * 4);
    const combinedMeshletVertices = new Uint32Array(meshletVertexCount);
    const combinedMeshletTriangles = new Uint8Array(triangleByteCount);
    const combinedHitIndices = new Uint32Array(indexBase / 4);
    let descriptorCursor = 0;
    let meshletVertexCursor = 0;
    let triangleCursor = 0;
    for (const [record, base] of unique) {
      const cpu = record.cpu;
      combinedVertices.set(cpu.vertexBytes, base.vertexBase * 48);
      if (base.meshletCount === 0) continue;
      combinedDescriptors.set(cpu.descriptorBytes, base.meshletBase * 60);
      const descriptorView = new DataView(
        combinedDescriptors.buffer,
        combinedDescriptors.byteOffset + base.meshletBase * 60,
        cpu.meshletCount * 60,
      );
      for (let index = 0; index < cpu.meshletCount; index++) {
        const offset = index * 60;
        const boundOffset = (base.meshletBase + index) * 4;
        const sourceOffset = base.meshletBase * 60 + offset;
        const sourceView = new DataView(
          combinedDescriptors.buffer,
          combinedDescriptors.byteOffset + sourceOffset,
          60,
        );
        combinedMeshletBounds[boundOffset] =
          sourceView.getFloat32(16, true);
        combinedMeshletBounds[boundOffset + 1] =
          sourceView.getFloat32(20, true);
        combinedMeshletBounds[boundOffset + 2] =
          sourceView.getFloat32(24, true);
        combinedMeshletBounds[boundOffset + 3] =
          sourceView.getFloat32(28, true);
        descriptorView.setUint32(
          offset,
          descriptorView.getUint32(offset, true) + meshletVertexCursor,
          true,
        );
        descriptorView.setUint32(
          offset + 4,
          descriptorView.getUint32(offset + 4, true) + base.triangleBase,
          true,
        );
      }
      for (const vertex of cpu.meshletVertices) {
        combinedMeshletVertices[meshletVertexCursor++] =
          vertex + base.vertexBase;
      }
      combinedMeshletTriangles.set(cpu.meshletTriangles, triangleCursor);
      triangleCursor += cpu.meshletTriangles.byteLength;
      combinedHitIndices.set(cpu.indices, base.indexBase / 4);
      descriptorCursor += cpu.meshletCount;
    }
    if (deformedVertices) {
      deformedVertices.set(combinedVertices, 0);
      for (const entry of entries) {
        if (!entry.isDeformedMesh) continue;
        const slot = deformedSlots.get(entry.object);
        if (!slot) continue;
        deformedVertices.set(
          entry.geometry.cpu.vertexBytes,
          slot.vertexBase * 48,
        );
      }
    }
    const hasVertexColors = [...unique.keys()].some(
      (record) => record.cpu.colorWords?.length,
    );
    const vertexColorWords = hasVertexColors
      ? new Uint32Array(
        hasDeformation ? deformedVertexCursor : vertexBase,
      )
      : null;
    if (vertexColorWords) {
      vertexColorWords.fill(0xffffffff);
      for (const [record, base] of unique) {
        if (!record.cpu.colorWords) continue;
        vertexColorWords.set(
          record.cpu.colorWords,
          base.vertexBase,
        );
      }
      if (hasDeformation) {
        for (const entry of entries) {
          if (!entry.isDeformedMesh || !entry.geometry.cpu.colorWords) continue;
          const slot = deformedSlots.get(entry.object);
          if (!slot) continue;
          vertexColorWords.set(
            entry.geometry.cpu.colorWords,
            slot.vertexBase,
          );
        }
      }
    }

    const isForwardDecal = (entry) =>
      isForwardDecalMaterial(entry.material);
    const orderedEntries = entries.slice().sort((left, right) => {
      if (isForwardDecal(left) && isForwardDecal(right)) {
        return (Number(left.object?.renderOrder) || 0) -
            (Number(right.object?.renderOrder) || 0) ||
          left.instanceIndex - right.instanceIndex;
      }
      return 0;
    });
    const geometryLodBytes = new Uint8Array(Math.max(1, uniqueList.length) * 128);
    const geometryLodView = new DataView(geometryLodBytes.buffer);
    for (let g = 0; g < uniqueList.length; g++) {
      const meta = uniqueList[g];
      const off = g * 128;
      const bs = meta.boundingSphere ?? [0, 0, 0, 1];
      geometryLodView.setFloat32(off + 0, bs[0], true);
      geometryLodView.setFloat32(off + 4, bs[1], true);
      geometryLodView.setFloat32(off + 8, bs[2], true);
      geometryLodView.setFloat32(off + 12, Math.max(1e-4, bs[3]), true);
      const lods = meta.lods ?? [];
      const lodCount = Math.min(6, lods.length);
      geometryLodView.setUint32(off + 16, lodCount, true);
      for (let l = 0; l < lodCount; l++) {
        const lod = lods[l];
        const loff = off + 32 + l * 16;
        geometryLodView.setUint32(
          loff + 0,
          (meta.meshletBase + lod.meshletOffset) >>> 0,
          true,
        );
        geometryLodView.setUint32(loff + 4, lod.meshletCount >>> 0, true);
        geometryLodView.setFloat32(loff + 8, Math.max(0, lod.error || 0), true);
        geometryLodView.setUint32(loff + 12, 0, true);
      }
    }

    let totalLod0Draws = 0;
    let maxLodLevels = 1;
    for (const entry of orderedEntries) {
      const base = unique.get(entry.geometry);
      const lod0 = base?.lods?.[0]?.meshletCount ?? base?.meshletCount ?? 0;
      totalLod0Draws += lod0;
      if ((base?.lods?.length || 1) > maxLodLevels) {
        maxLodLevels = base.lods.length;
      }
    }
    const useTwoPassGpuCull = maxLodLevels > 1 || totalLod0Draws > 65_535;
    const drawEntries = [];
    if (!useTwoPassGpuCull) {
      for (const entry of orderedEntries) {
        const instanceIndex = entry.instanceIndex;
        const base = unique.get(entry.geometry);
        const lod0 = base?.lods?.[0]?.meshletCount ?? base?.meshletCount ?? 0;
        for (let meshlet = 0; meshlet < lod0; meshlet++) {
          drawEntries.push(instanceIndex, base.meshletBase + meshlet);
        }
      }
    }
    const drawTableCapacity = Math.max(
      4096,
      1 << Math.ceil(Math.log2(
        Math.max(2, drawEntries.length * Uint32Array.BYTES_PER_ELEMENT),
      )),
    );
    const drawTable = new Uint32Array(
      drawTableCapacity / Uint32Array.BYTES_PER_ELEMENT,
    );
    if (drawEntries.length > 0) drawTable.set(drawEntries);
    const allocate = (size, usage, data) => {
      const descriptor = { size: Math.max(4, align4(size)), usage };
      const deferUpload =
        data !== undefined && data.byteLength > 512 * 1024;
      if (data !== undefined && !deferUpload) descriptor.data = data;
      const buffer = this.gpu.createBuffer(descriptor);
      if (!buffer?.handle) {
        throw new Error(
          'SceneSyncBridge combined buffer allocation rejected ' +
          `(IPC queue full or OOM, requestedBytes=${descriptor.size})`,
        );
      }
      if (deferUpload) {
        const bytes = data instanceof Uint8Array
          ? data
          : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        this._pendingGeometryUploads.push({
          buffer,
          offset: 0,
          data: bytes,
        });
      }
      return buffer;
    };
    const create = (data, usage) =>
      allocate(data.byteLength, usage, data);
    const storage = CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST;
    const vertexBuffer = create(combinedVertices, storage | CASIMIR_GPU_USAGE.RT_BUILD);
    const deformedVertexBuffers = hasDeformation
      ? [
        create(
          deformedVertices,
          CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST |
            CASIMIR_GPU_USAGE.RT_BUILD,
        ),
        null,
      ]
      : null;
    const globalIndexBuffer = create(
      combinedHitIndices,
      storage | CASIMIR_GPU_USAGE.INDEX | CASIMIR_GPU_USAGE.RT_BUILD,
    );
    const descriptorBuffer = create(combinedDescriptors, storage);
    const meshletVertexBuffer = create(combinedMeshletVertices, storage);
    const meshletTriBuffer = create(align4Bytes(combinedMeshletTriangles), storage);
    const drawTableBuffer = create(
      drawTable,
      storage | CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT,
    );
    const geometryLodBuffer = create(geometryLodBytes, storage);
    const vertexColorBuffer = vertexColorWords
      ? create(vertexColorWords, storage)
      : null;
    this._combinedGeometryResources = [
      vertexBuffer,
      globalIndexBuffer,
      descriptorBuffer,
      meshletVertexBuffer,
      meshletTriBuffer,
      drawTableBuffer,
      geometryLodBuffer,
    ];
    if (vertexColorBuffer) {
      this._combinedGeometryResources.push(vertexColorBuffer);
    }
    if (deformedVertexBuffers) {
      this._combinedGeometryResources.push(...deformedVertexBuffers.filter(Boolean));
    }
    this._resources.push(...this._combinedGeometryResources);
    this._combinedGeometryKey = key;
    this._combinedGeometryRevision = geometryRevision;
    this._combinedGeometryDynamicKey = dynamicKey;
    this._combinedGeometryHasDeformation = hasDeformation;
    const combined = {
      vertexBuffer,
      deformedVertexBuffers,
      deformedInitialBytes: deformedVertices,
      skinnedVertexBuffers: deformedVertexBuffers,
      globalIndexBuffer,
      vertexSrv: this.gpu.getDescriptorIndex(vertexBuffer, 'srv'),
      globalIndexSrv: this.gpu.getDescriptorIndex(globalIndexBuffer, 'srv'),
      meshletDescSrv: this.gpu.getDescriptorIndex(descriptorBuffer, 'srv'),
      meshletVertexSrv: this.gpu.getDescriptorIndex(meshletVertexBuffer, 'srv'),
      meshletTriSrv: this.gpu.getDescriptorIndex(meshletTriBuffer, 'srv'),
      meshletBounds: combinedMeshletBounds,
      drawTableSrv: this.gpu.getDescriptorIndex(drawTableBuffer, 'srv'),
      geometryLodSrv: this.gpu.getDescriptorIndex(geometryLodBuffer, 'srv'),
      geometryLodBuffer,
      useTwoPassGpuCull,
      drawCount: useTwoPassGpuCull ? totalLod0Draws : drawEntries.length / 2,
      drawEntries,
      drawTableBuffer,
      vertexColorBuffer,
      vertexColorSrv: vertexColorBuffer
        ? this.gpu.getDescriptorIndex(vertexColorBuffer, 'srv')
        : 0,
      vertexColorEnabled: hasVertexColors,
      drawTableCapacity,
      drawTableSnapshot: new Uint8Array(drawTable.buffer),
      unique,
      deformedSlots,
      deformedSlotCount,
      dynamicHistoryInitialized: false,
      waitingForSecondaryBuffer: false,
      dynamicBufferActive: new WeakMap(),
      newBlasEntries: new Set(),
    };
    this._bindDeformedSlots(combined, entries);
    this._selectDeformedBuffers(combined);
    this._combinedGeometry = combined;
    return combined;
  }

  _updateDynamicDrawTable(combined, entries) {
    if (!combined || !this.gpu?.isNative) return;
    if (combined.useTwoPassGpuCull) {
      let totalLod0Draws = 0;
      for (let i = 0; i < entries.length; i++) {
        const base = combined.unique.get(entries[i].geometry);
        if (base) {
          totalLod0Draws += base.lods?.[0]?.meshletCount ?? base.meshletCount ?? 0;
        }
      }
      combined.drawCount = totalLod0Draws;
      return;
    }
    const drawEntries = [];
    for (let instanceIndex = 0; instanceIndex < entries.length; instanceIndex++) {
      const base = combined.unique.get(entries[instanceIndex].geometry);
      if (!base) continue;
      const lod0 = base.lods?.[0]?.meshletCount ?? base.meshletCount ?? 0;
      for (let meshlet = 0; meshlet < lod0; meshlet++) {
        drawEntries.push(instanceIndex, base.meshletBase + meshlet);
      }
    }
    const requiredBytes = Math.max(
      8,
      drawEntries.length * Uint32Array.BYTES_PER_ELEMENT,
    );
    let buffer = combined.drawTableBuffer;
    if (!buffer || combined.drawTableCapacity < requiredBytes) {
      if (buffer) this.gpu.destroy(buffer);
      combined.drawTableCapacity = Math.max(
        4096,
        1 << Math.ceil(Math.log2(requiredBytes)),
      );
      buffer = this.gpu.createBuffer({
        size: combined.drawTableCapacity,
        usage: CASIMIR_GPU_USAGE.STORAGE |
          CASIMIR_GPU_USAGE.COPY_DST |
          CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT,
        data: new Uint32Array(
          combined.drawTableCapacity / Uint32Array.BYTES_PER_ELEMENT,
        ),
      });
      if (!buffer?.handle) {
        throw new Error(
          'SceneSyncBridge dynamic draw table allocation rejected',
        );
      }
      combined.drawTableBuffer = buffer;
      combined.drawTableSrv = this.gpu.getDescriptorIndex(buffer, 'srv');
      combined.drawTableSnapshot = null;
      this._resources.push(buffer);
    }
    const bytes = new Uint8Array(combined.drawTableCapacity);
    bytes.set(new Uint8Array(
      new Uint32Array(drawEntries).buffer,
    ), 0);
    if (!bytesEqual(combined.drawTableSnapshot, bytes)) {
      this.gpu.writeBuffer(buffer, 0, bytes);
      combined.drawTableSnapshot = bytes;
    }
    combined.drawCount = drawEntries.length / 2;
  }

  _ensureSecondaryDeformedBuffer(combined) {
    if (!combined?.deformedVertexBuffers?.[0] ||
        combined.deformedVertexBuffers[1] ||
        !combined.deformedInitialBytes ||
        !this.gpu?.isNative) {
      return;
    }
    const buffer = this.gpu.createBuffer({
      size: Math.max(4, align4(combined.deformedInitialBytes.byteLength)),
      usage: CASIMIR_GPU_USAGE.STORAGE |
        CASIMIR_GPU_USAGE.COPY_DST |
        CASIMIR_GPU_USAGE.RT_BUILD,
      data: combined.deformedInitialBytes,
    });
    if (!buffer?.handle) {
      throw new Error(
        'SceneSyncBridge secondary deformed buffer allocation rejected',
      );
    }
    combined.deformedVertexBuffers[1] = buffer;
    combined.waitingForSecondaryBuffer = true;
    this._combinedGeometryResources.push(buffer);
    this._resources.push(buffer);
  }

  _bindDeformedSlots(combined, entries) {
    for (const entry of entries) {
      if (!entry.isDeformedMesh) {
        entry.deformedVertexBase = 0;
        entry.deformedVertexOffset = 0;
        continue;
      }
      const slot = combined?.deformedSlots?.get(entry.object);
      if (!slot) {
        throw new Error(
          'SceneSyncBridge missing per-instance deformation slot',
        );
      }
      entry.deformedVertexBase = slot.vertexBase;
      entry.deformedVertexOffset = slot.vertexOffset;
    }
  }

  _selectDeformedBuffers(combined) {
    if (!combined) return;
    if (!combined.deformedVertexBuffers) {
      combined.currentSkinnedVertexBuffer = null;
      combined.previousSkinnedVertexBuffer = null;
      combined.currentDeformedVertexBuffer = null;
      combined.previousDeformedVertexBuffer = null;
      combined.renderVertexBuffer = combined.vertexBuffer;
      combined.renderVertexSrv = combined.vertexSrv;
      combined.previousVertexSrv = combined.vertexSrv;
      combined.skinningParity = 0;
      return;
    }
    const currentIndex = combined.waitingForSecondaryBuffer
      ? 0
      : this._skinParity & 1;
    combined.currentSkinnedVertexBuffer =
      combined.deformedVertexBuffers[currentIndex];
    combined.previousSkinnedVertexBuffer =
      combined.waitingForSecondaryBuffer
        ? combined.currentSkinnedVertexBuffer
        : combined.deformedVertexBuffers[currentIndex ^ 1];
    combined.currentDeformedVertexBuffer =
      combined.currentSkinnedVertexBuffer;
    combined.previousDeformedVertexBuffer =
      combined.previousSkinnedVertexBuffer;
    combined.renderVertexBuffer = combined.currentSkinnedVertexBuffer;
    combined.renderVertexSrv = this.gpu.getDescriptorIndex(
      combined.currentSkinnedVertexBuffer,
      'srv',
    );
    combined.previousVertexSrv =
      combined.dynamicHistoryInitialized &&
        !combined.waitingForSecondaryBuffer
      ? this.gpu.getDescriptorIndex(
        combined.previousSkinnedVertexBuffer,
        'srv',
      )
      : combined.renderVertexSrv;
    combined.skinningParity = currentIndex;
  }

  _writeRayTracing(entries, geometryTables, materialFlagsByIndex = null) {
    if (!this._rayTracingEnabled) {
      return {
        tlasSrv: 0,
        rtInstanceMetaSrv: 0,
        rtInstanceMetaBytes: null,
        tlasUpdate: null,
      };
    }
    const adapter = this.gpu?.getAdapterInfo?.();
    if (!adapter?.features?.dxr || !this.gpu?.createBLAS || !this.gpu?.createTLAS) {
      return { tlasSrv: 0, rtInstanceMetaSrv: 0 };
    }
    const unique = geometryTables.unique;
    const staticGeometries = new Set(
      entries
        .filter((entry) => !entry.isDeformedMesh)
        .map((entry) => entry.geometry),
    );

    for (const [geometry, base] of unique) {
      if (!base.vertexCount || !base.indexCount) continue;
      if (!staticGeometries.has(geometry)) continue;
      const layout =
        `${base.vertexBase}:${base.indexBase}:${base.vertexCount}:` +
        `${base.indexCount}`;
      if (geometry.rtBlas &&
          (geometry.rtBlasAllowUpdate !== false ||
           geometry.rtBlasLayout !== layout)) {
        this._destroyTrackedResource(geometry.rtBlas);
        geometry.rtBlas = null;
      }
      if (geometry.rtBlas) continue;
      const blas = this.gpu.createBLAS({
        vertexBuffer: geometryTables.vertexBuffer,
        vertexByteOffset: base.vertexBase * 48,
        vertexCount: base.vertexCount,
        vertexStride: 48,
        indexBuffer: geometryTables.globalIndexBuffer,
        indexByteOffset: base.indexBase,
        indexCount: base.indexCount,
        opaque: true,
        allowUpdate: false,
      });
      if (blas?.handle) {
        geometry.rtBlas = blas;
        geometry.rtBlasAllowUpdate = false;
        geometry.rtBlasLayout = layout;
        this._resources.push(blas);
        this._staticBlasGeometries.add(geometry);
      }
    }

    for (const entry of entries) {
      if (!entry.isDeformedMesh) {
        entry.rtBlas = entry.geometry.rtBlas ?? null;
        continue;
      }
      const base = unique.get(entry.geometry);
      if (!base || !base.vertexCount || !base.indexCount ||
          !geometryTables.currentDeformedVertexBuffer) {
        entry.rtBlas = null;
        continue;
      }
      const layout =
        `${entry.deformedVertexBase}:${base.indexBase}:` +
        `${base.vertexCount}:${base.indexCount}`;
      let cached = this._deformedBlasCache.get(entry.trackingKey);
      if (cached && cached.layout !== layout) {
        this._destroyDeformedBlas(entry.trackingKey, cached);
        cached = null;
      }
      if (!cached) {
        const blas = this.gpu.createBLAS({
          vertexBuffer: geometryTables.currentDeformedVertexBuffer,
          vertexByteOffset: entry.deformedVertexBase * 48,
          vertexCount: base.vertexCount,
          vertexStride: 48,
          indexBuffer: geometryTables.globalIndexBuffer,
          indexByteOffset: base.indexBase,
          indexCount: base.indexCount,
          opaque: true,
          allowUpdate: true,
        });
        if (!blas?.handle) {
          throw new Error(
            'SceneSyncBridge per-instance deformed BLAS allocation rejected',
          );
        }
        cached = {
          blas,
          layout,
          readyFrame: this._frameIndex + 2,
        };
        this._deformedBlasCache.set(entry.trackingKey, cached);
        this._deformedBlasResources.add(blas);
        this._resources.push(blas);
        geometryTables.newBlasEntries.add(entry.object);
      }
      entry.rtBlas = cached.blas;
    }

    const liveDeformedEntries = new Set(
      entries
        .filter((entry) => entry.isDeformedMesh)
        .map((entry) => entry.trackingKey),
    );
    for (const [cacheKey, cached] of this._deformedBlasCache) {
      if (liveDeformedEntries.has(cacheKey)) continue;
      this._destroyDeformedBlas(cacheKey, cached);
    }

    const liveStaticGeometries = new Set(
      entries
        .filter((entry) => !entry.isDeformedMesh)
        .map((entry) => entry.geometry),
    );
    for (const geometry of this._staticBlasGeometries) {
      if (liveStaticGeometries.has(geometry)) continue;
      if (geometry.rtBlas) this._destroyTrackedResource(geometry.rtBlas);
      geometry.rtBlas = null;
      geometry.rtBlasAllowUpdate = false;
      geometry.rtBlasLayout = '';
      this._staticBlasGeometries.delete(geometry);
    }

    const metaBytes = new Uint8Array(
      Math.max(1, entries.length) * RT_INSTANCE_META_STRIDE,
    );
    const metaView = new DataView(metaBytes.buffer);
    const tlasInstances = [];
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      const base = unique.get(entry.geometry);
      const dynamic = entry.isDeformedMesh;
      const offset = index * RT_INSTANCE_META_STRIDE;
      metaView.setUint32(offset, index, true);
      metaView.setUint32(
        offset + 4,
        (dynamic
          ? entry.deformedVertexBase
          : (base?.vertexBase ?? 0)) * 48,
        true,
      );
      metaView.setUint32(offset + 8, base?.indexBase ?? 0, true);
      metaView.setUint32(offset + 12, entry.materialIndex, true);
      metaView.setUint32(offset + 16, 0, true);
      const blas = entry.rtBlas;
      if (!blas) continue;
      const materialFlags = Number(
        materialFlagsByIndex?.get(entry.materialIndex) ??
        entry.materialFlags ??
        0,
      ) >>> 0;
      const alphaMode = (materialFlags >> 2) & 3;
      if (alphaMode !== 0) continue;
      tlasInstances.push({
        blas,
        instanceId: index,
        mask: dynamic ? 0x02 : 0xFF,
        flags: 0,
        transform: [
          entry.world[0], entry.world[4], entry.world[8], entry.world[12],
          entry.world[1], entry.world[5], entry.world[9], entry.world[13],
          entry.world[2], entry.world[6], entry.world[10], entry.world[14],
        ],
      });
    }

    if (!this._rtMetaBuffer || this._rtMetaCapacity < metaBytes.byteLength) {
      if (this._rtMetaBuffer) this.gpu.destroy(this._rtMetaBuffer);
      this._rtMetaCapacity = Math.max(32, metaBytes.byteLength);
      this._rtMetaBuffer = this.gpu.createBuffer({
        size: this._rtMetaCapacity,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: metaBytes,
      });
      rememberBufferBytes(this, '_rtMetaWriteSnapshot', metaBytes);
      this._resources.push(this._rtMetaBuffer);
    } else {
      writeBufferIfChanged(
        this,
        this._rtMetaBuffer,
        '_rtMetaWriteSnapshot',
        metaBytes,
      );
    }

    let signature = (2166136261 ^ tlasInstances.length) >>> 0;
    for (const instance of tlasInstances) {
      const transformHash = numericTransformHash(
        instance.transform,
        instance.instanceId,
      );
      signature = Math.imul(
        signature ^ transformHash ^ (Number(instance.mask) >>> 0),
        16777619,
      ) >>> 0;
    }
    const hasDynamicInstances = entries.some(
      (entry) =>
        (entry.instanceFlags & INSTANCE_FLAG.DYNAMIC_RECEIVER) !== 0,
    );
    let pendingTlasUpdate = null;
    if (tlasInstances.length) {
      if (!this._rtTlas) {
        this._rtTlas = this.gpu.createTLAS({ instances: tlasInstances });
        if (this._rtTlas) this._resources.push(this._rtTlas);
      }
      if (this._rtTlas &&
          (hasDynamicInstances || signature !== this._rtTlasSignature)) {
        pendingTlasUpdate = {
          tlas: this._rtTlas,
          instances: tlasInstances,
          signature,
        };
      }
    }
    return {
      tlasSrv: this._rtTlas
        ? this.gpu.getDescriptorIndex(this._rtTlas, 'srv')
        : 0,
      rtInstanceMetaSrv: this._rtMetaBuffer
        ? this.gpu.getDescriptorIndex(this._rtMetaBuffer, 'srv')
        : 0,
      rtInstanceMetaBytes: metaBytes,
      tlasUpdate: pendingTlasUpdate,
      dynamicTlasMask02Count: tlasInstances.filter(
        (instance) => (instance.mask & 0xFF) === 0x02,
      ).length,
      dynamicTlasMaskInvalidCount: tlasInstances.filter(
        (instance) => (instance.mask & 0xFF) !== 0x02,
      ).length,
      blasUpdateEnabledGeometryCount: entries.filter(
        (entry) => entry.isDeformedMesh && entry.rtBlas,
      ).length,
      blasUpdateEnabledInstanceCount: entries.filter(
        (entry) => entry.isDeformedMesh && entry.rtBlas,
      ).length,
      deformedBlasCount: entries.filter(
        (entry) => entry.isDeformedMesh && entry.rtBlas,
      ).length,
    };
  }

  _writeOverlayTables(particles = null, lineSegments = []) {
    if (!this.gpu?.isNative) return null;
    const ensureBuffer = (buffer, capacity, bytes, key, label) => {
      if (!bytes.byteLength) {
        return { buffer, capacity, created: false, write: false };
      }
      if (buffer && capacity >= bytes.byteLength) {
        const write = !bytesEqual(this[key], bytes);
        if (write) writeBufferIfChanged(this, buffer, key, bytes);
        return { buffer, capacity, created: false, write };
      }
      if (buffer) this.gpu.destroy(buffer);
      const nextCapacity =
        1 << Math.ceil(Math.log2(Math.max(64, bytes.byteLength)));
      const next = this.gpu.createBuffer({
        size: nextCapacity,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: bytes,
      });
      if (!next?.handle) {
        throw new Error(`SceneSyncBridge ${label} allocation rejected`);
      }
      this._resources.push(next);
      rememberBufferBytes(this, key, bytes);
      return { buffer: next, capacity: nextCapacity, created: true, write: true };
    };
    const encodeParticles = (records) => {
      const bytes = new Uint8Array(records.length * 64);
      const view = new DataView(bytes.buffer);
      for (let index = 0; index < records.length; index++) {
        const record = records[index];
        const offset = index * 64;
        for (let component = 0; component < 3; component++) {
          view.setFloat32(offset + component * 4, record.position[component], true);
        }
        view.setFloat32(offset + 12, record.sizeX, true);
        view.setFloat32(offset + 16, record.sizeY, true);
        view.setFloat32(offset + 20, record.rotation, true);
        for (let component = 0; component < 4; component++) {
          view.setFloat32(
            offset + 24 + component * 4,
            record.color[component],
            true,
          );
        }
        view.setUint32(offset + 40, record.textureSrv >>> 0, true);
        view.setUint32(offset + 44, record.flags >>> 0, true);
        view.setFloat32(offset + 48, record.softFadeRange, true);
      }
      return bytes;
    };
    const alphaBytes = encodeParticles(particles?.alpha ?? []);
    const additiveBytes = encodeParticles(particles?.additive ?? []);
    const alpha = ensureBuffer(
      this._particleAlphaBuffer,
      this._particleAlphaCapacity,
      alphaBytes,
      '_particleAlphaWriteSnapshot',
      'alpha particle table',
    );
    const additive = ensureBuffer(
      this._particleAdditiveBuffer,
      this._particleAdditiveCapacity,
      additiveBytes,
      '_particleAdditiveWriteSnapshot',
      'additive particle table',
    );
    this._particleAlphaBuffer = alpha.buffer;
    this._particleAdditiveBuffer = additive.buffer;
    this._particleAlphaCapacity = alpha.capacity;
    this._particleAdditiveCapacity = additive.capacity;
    const depthTestLines = lineSegments.filter(
      (line) => (line.flags & 1) !== 0,
    );
    const noDepthLines = lineSegments.filter(
      (line) => (line.flags & 1) === 0,
    );
    const orderedLineSegments = [...depthTestLines, ...noDepthLines];
    const lineDepthCount = depthTestLines.length;
    const lineNoDepthCount = noDepthLines.length;
    const lineBytes = new Uint8Array(orderedLineSegments.length * 64);
    const lineView = new DataView(lineBytes.buffer);
    for (let index = 0; index < orderedLineSegments.length; index++) {
      const line = orderedLineSegments[index];
      const offset = index * 64;
      for (let component = 0; component < 3; component++) {
        lineView.setFloat32(offset + component * 4, line.p0[component], true);
        lineView.setFloat32(
          offset + 16 + component * 4,
          line.p1[component],
          true,
        );
      }
      lineView.setFloat32(offset + 12, line.width, true);
      lineView.setUint32(offset + 28, line.flags >>> 0, true);
      for (let component = 0; component < 4; component++) {
        lineView.setFloat32(
          offset + 32 + component * 4,
          line.color0[component],
          true,
        );
        lineView.setFloat32(
          offset + 48 + component * 4,
          line.color1[component],
          true,
        );
      }
    }
    const lines = ensureBuffer(
      this._lineBuffer,
      this._lineCapacity,
      lineBytes,
      '_lineWriteSnapshot',
      'line segment table',
    );
    this._lineBuffer = lines.buffer;
    this._lineCapacity = lines.capacity;
    return {
      particleAlphaBuffer: alpha.buffer,
      particleAdditiveBuffer: additive.buffer,
      lineBuffer: lines.buffer,
      particleAlphaSrv: alpha.buffer
        ? this.gpu.getDescriptorIndex(alpha.buffer, 'srv')
        : 0,
      particleAdditiveSrv: additive.buffer
        ? this.gpu.getDescriptorIndex(additive.buffer, 'srv')
        : 0,
      lineSrv: lines.buffer
        ? this.gpu.getDescriptorIndex(lines.buffer, 'srv')
        : 0,
      alphaParticleCount: particles?.alpha?.length ?? 0,
      additiveParticleCount: particles?.additive?.length ?? 0,
      particleCount:
        (particles?.alpha?.length ?? 0) +
        (particles?.additive?.length ?? 0),
      spriteCount: particles?.spriteCount ?? 0,
      lineSegmentCount: orderedLineSegments.length,
      lineDepthCount,
      lineNoDepthCount,
      gpuParticleSystems: particles?.gpuParticleSystems ?? [],
      gpuParticleSystemCount:
        particles?.gpuParticleSystems?.length ?? 0,
      gpuParticleCount: (particles?.gpuParticleSystems ?? []).reduce(
        (sum, system) => sum + Math.max(0, system.maxParticles || 0),
        0,
      ),
    };
  }

  _writeTables(entries, lights, environment = null, particles = null,
    lineSegments = [], tableOptions = {}) {
    if (!this.gpu?.isNative) return null;
    const tablesStarted = performance.now();
    this._ensureDefaultTexture();
    const ensureTableCapacity = (buffer, capacity, bytes, label) => {
      if (buffer && capacity >= bytes.byteLength) {
        return { buffer, capacity, created: false };
      }
      if (buffer) this.gpu.destroy(buffer);
      const nextCapacity =
        1 << Math.ceil(Math.log2(Math.max(64, bytes.byteLength)));
      const next = this.gpu.createBuffer({
        size: nextCapacity,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: bytes,
      });
      if (!next?.handle) {
        throw new Error(`SceneSyncBridge ${label} allocation rejected`);
      }
      this._resources.push(next);
      return { buffer: next, capacity: nextCapacity, created: true };
    };
    const materialMap = this._materialCache;
    const materialCount = (this._materialCacheSize || 0) + 1;
    const materialBytes = new Uint8Array(Math.max(1, materialCount) * MATERIAL_STRIDE);
    const materialView = new DataView(materialBytes.buffer);
    const materialExtBytes = new Uint8Array(
      Math.max(1, materialCount) * MATERIAL_STRIDE,
    );
    const materialExtView = new DataView(materialExtBytes.buffer);
    const materialObjects = [];
    const materialBindings = [];
    const materialFlagsByIndex = new Map();
    let physicalMaterialCount = 0;
    let uvTransformMaterialCount = 0;
    let environmentMaterialPendingCount = 0;
    const materialEnvironmentUploads = new Map();
    let hasMaterialExt = false;
    for (const entry of entries) {
      const key = entry.material;
      if (!key) continue;
      const index = materialMap.get(key);
      if (index !== undefined && !materialObjects[index]) materialObjects[index] = key;
    }
    const clipPlaneId = (plane) => {
      if (!plane || typeof plane !== 'object') return 0;
      let id = this._clipPlaneIds.get(plane);
      if (!id) {
        id = this._nextClipPlaneId++;
        this._clipPlaneIds.set(plane, id);
      }
      return id;
    };
    const clipProfiles = [new Uint8Array(LOCAL_CLIP_PROFILE_STRIDE)];
    const clipProfilesByKey = new Map();
    for (const entry of entries) {
      const planes = [];
      const seenPlanes = new Set();
      let clipIntersection = entry.material?.clipIntersection === true;
      let clipShadows = entry.material?.clipShadows === true;
      for (let cursor = entry.object; cursor; cursor = cursor.parent) {
        if (cursor.isClippingGroup !== true &&
            cursor.type !== 'ClippingGroup') continue;
        clipIntersection = clipIntersection ||
          cursor.clipIntersection === true;
        clipShadows = clipShadows || cursor.clipShadows === true;
        for (const plane of cursor.clippingPlanes ?? []) {
          if (!seenPlanes.has(plane)) {
            seenPlanes.add(plane);
            planes.push(plane);
          }
        }
      }
      for (const plane of entry.material?.clippingPlanes ?? []) {
        if (!seenPlanes.has(plane)) {
          seenPlanes.add(plane);
          planes.push(plane);
        }
      }
      if (planes.length === 0) {
        entry.clipProfileIndex = 0;
        continue;
      }
      const limitedPlanes = planes.slice(0, LOCAL_CLIP_PLANE_CAPACITY);
      const profileKey = `${clipIntersection ? 1 : 0}:${clipShadows ? 1 : 0}:` +
        limitedPlanes.map(clipPlaneId).join(',');
      let profileIndex = clipProfilesByKey.get(profileKey);
      if (profileIndex === undefined) {
        profileIndex = clipProfiles.length;
        clipProfilesByKey.set(profileKey, profileIndex);
        const bytes = new Uint8Array(LOCAL_CLIP_PROFILE_STRIDE);
        const view = new DataView(bytes.buffer);
        view.setUint32(0, limitedPlanes.length, true);
        view.setUint32(4, clipIntersection ? 1 : 0, true);
        view.setUint32(8, clipShadows ? 1 : 0, true);
        for (let planeIndex = 0; planeIndex < limitedPlanes.length; planeIndex++) {
          const plane = limitedPlanes[planeIndex];
          const planeOffset = 16 + planeIndex * 16;
          view.setFloat32(planeOffset, finite(plane?.normal?.x), true);
          view.setFloat32(planeOffset + 4, finite(plane?.normal?.y), true);
          view.setFloat32(planeOffset + 8, finite(plane?.normal?.z), true);
          view.setFloat32(planeOffset + 12, finite(plane?.constant), true);
        }
        clipProfiles.push(bytes);
      }
      entry.clipProfileIndex = profileIndex;
    }
    if (clipProfiles.length > 1) {
      const profileBytes = new Uint8Array(
        clipProfiles.length * LOCAL_CLIP_PROFILE_STRIDE,
      );
      for (let index = 0; index < clipProfiles.length; index++) {
        profileBytes.set(clipProfiles[index], index * LOCAL_CLIP_PROFILE_STRIDE);
      }
      const profileTable = ensureTableCapacity(
        this._localClipPlanesBuffer,
        this._localClipPlanesCapacity,
        profileBytes,
        'local clipping profile table',
      );
      this._localClipPlanesBuffer = profileTable.buffer;
      this._localClipPlanesCapacity = profileTable.capacity;
      if (profileTable.created) {
        rememberBufferBytes(
          this,
          '_localClipPlanesWriteSnapshot',
          profileBytes,
        );
        this._localClipPlanesSrv = this.gpu.getDescriptorIndex(
          this._localClipPlanesBuffer,
          'srv',
        );
      } else {
        writeBufferIfChanged(
          this,
          this._localClipPlanesBuffer,
          '_localClipPlanesWriteSnapshot',
          profileBytes,
        );
      }
    } else {
      this._localClipPlanesSrv = 0;
    }
    const whiteSrv = this.gpu.getDescriptorIndex(this._whiteTexture, 'srv');
    const normalSrv = this.gpu.getDescriptorIndex(this._normalTexture, 'srv');
    const aoMetalSrv = this.gpu.getDescriptorIndex(this._aoMetalTexture, 'srv');
    const blackSrv = this.gpu.getDescriptorIndex(this._blackTexture, 'srv');
    for (let index = 1; index < materialCount; index++) {
      const material = materialObjects[index] ?? {};
      const offset = index * MATERIAL_STRIDE;
      const color = material.color ?? { r: 0.8, g: 0.8, b: 0.8 };
      const emissive = material.emissive ?? { r: 0, g: 0, b: 0 };
      const legacyDiffuseScale = isPhongMaterial(material) ? 1.05 : 1;
      materialView.setFloat32(
        offset, finite(color.r, 0.8) * legacyDiffuseScale, true);
      materialView.setFloat32(
        offset + 4, finite(color.g, 0.8) * legacyDiffuseScale, true);
      materialView.setFloat32(
        offset + 8, finite(color.b, 0.8) * legacyDiffuseScale, true);
      materialView.setFloat32(offset + 12, finite(material.opacity, 1), true);
      materialView.setFloat32(offset + 16, finite(emissive.r), true);
      materialView.setFloat32(offset + 20, finite(emissive.g), true);
      materialView.setFloat32(offset + 24, finite(emissive.b), true);
      materialView.setFloat32(offset + 28, finite(material.emissiveIntensity, 1), true);
      const phongBaseRoughness = isPhongMaterial(material)
        ? Math.max(
          0.08,
          Math.min(
            1,
            Math.sqrt(
              2 / (Math.max(1, finite(material.shininess, 30)) + 2),
            ),
          ),
        )
        : 0.5;
      let phongRoughness = phongBaseRoughness;
      if (isPhongMaterial(material)) {
        const spec = material.specular;
        const specLuma = spec
          ? (0.2126 * finite(spec.r) + 0.7152 * finite(spec.g) +
            0.0722 * finite(spec.b))
          : 0.0056;
        if (specLuma < 0.04) {
          const specFactor = Math.sqrt(Math.max(0, specLuma) / 0.04);
          phongRoughness = phongBaseRoughness +
            (0.94 - phongBaseRoughness) * (1 - specFactor);
        }
      }
      const mappedRoughness = isLambertMaterial(material)
        ? 1
        : isPhongMaterial(material)
          ? phongRoughness
          : isToonMaterial(material)
            ? 0.85
            : finite(material.roughness, 0.5);
      const mappedMetalness =
        isLambertMaterial(material) ||
          isPhongMaterial(material) ||
          isUnlitMaterial(material)
          ? 0
          : finite(material.metalness);
      materialView.setFloat32(offset + 32, mappedRoughness, true);
      materialView.setFloat32(offset + 36, mappedMetalness, true);
      materialView.setFloat32(
        offset + 40,
        Math.max(0, finite(material.alphaTest)),
        true,
      );
      const textureUpload = this._textureUploader.resolve(material);
      const textureConfig = textureUpload?.explicit ??
        (textureUpload?.automatic ? textureUpload : null);
      const automaticFlags = textureUpload?.automatic
        ? textureUpload.flags
        : 0;
      let flags = deriveMaterialFlags(material, automaticFlags);
      if (isUnlitMaterial(material)) {
        flags |= MATERIAL_FLAG.UNLIT;
      }
      if (material.vertexColors === true) {
        flags |= MATERIAL_FLAG.HAS_VERTEX_COLORS;
      }
      if (material.flatShading === true) {
        flags |= MATERIAL_FLAG.FLAT_SHADING;
      }
      if (material.wireframe === true) {
        flags |= MATERIAL_FLAG.WIREFRAME;
      }
      const doubleSided = (flags & DYNAMIC_MATERIAL_FLAG.DOUBLE_SIDED) !== 0;
      let baseSrv = whiteSrv;
      let normalMapSrv = whiteSrv;
      let metallicAoSrv = whiteSrv;
      let emissiveSrv = whiteSrv;
      if (textureConfig) {
        baseSrv = (Number(textureConfig.baseColorSrv) >>> 0) ||
          whiteSrv;
        normalMapSrv = (Number(textureConfig.normalRoughnessSrv) >>> 0) ||
          normalSrv;
        metallicAoSrv = (Number(textureConfig.metallicAoSrv) >>> 0) ||
          aoMetalSrv;
        emissiveSrv = (Number(textureConfig.emissiveSrv) >>> 0) ||
          blackSrv;
      }
      materialFlagsByIndex.set(index, flags);
      materialView.setUint32(offset + 44, flags >>> 0, true);
      materialView.setUint32(offset + 48, baseSrv >>> 0, true);
      materialView.setUint32(offset + 52, normalMapSrv >>> 0, true);
      materialView.setUint32(offset + 56, metallicAoSrv >>> 0, true);
      materialView.setUint32(offset + 60, emissiveSrv >>> 0, true);
      const textureTransform =
        material.map ?? material.emissiveMap ?? material.normalMap ?? null;
      const repeatX = finite(textureTransform?.repeat?.x, 1);
      const repeatY = finite(textureTransform?.repeat?.y, 1);
      const offsetX = finite(textureTransform?.offset?.x);
      const offsetY = finite(textureTransform?.offset?.y);
      const centerX = finite(textureTransform?.center?.x);
      const centerY = finite(textureTransform?.center?.y);
      const rotation = finite(textureTransform?.rotation);
      const hasUvTransform =
        textureTransform !== null &&
        (repeatX !== 1 || repeatY !== 1 ||
         offsetX !== 0 || offsetY !== 0 ||
         centerX !== 0 || centerY !== 0 ||
         rotation !== 0);
      const clearcoat = isPhysicalMaterial(material)
        ? Math.max(0, Math.min(1, finite(material.clearcoat)))
        : 0;
      const clearcoatRoughness = Math.max(
        0,
        Math.min(1, finite(material.clearcoatRoughness, 0.5)),
      );
      const legacySpecular = isPhongMaterial(material)
        ? Math.max(
          0,
          Math.min(
            1,
            1.6 * Math.max(
              finite(material.specular?.r),
              finite(material.specular?.g),
              finite(material.specular?.b),
            ),
          ),
        )
        : 0;
      const transmission = isPhysicalMaterial(material)
        ? Math.max(0, Math.min(1, finite(material.transmission)))
        : legacySpecular;
      const ior = Math.max(1, finite(material.ior, 1.5));
      const encodeNormalScale = (value) => Math.max(
        0,
        Math.min(
          255,
          Math.round(
            (Math.max(-2, Math.min(2, finite(value, 1))) + 2) * 63.75,
          ),
        ),
      );
      const packedNormalScales =
        encodeNormalScale(material.normalScale?.x) |
        (encodeNormalScale(material.normalScale?.y) << 8) |
        (encodeNormalScale(material.clearcoatNormalScale?.x) << 16) |
        (encodeNormalScale(material.clearcoatNormalScale?.y) << 24);
      const environmentSource = environmentSourceSignature(material.envMap);
      const existingEnvironment = environmentSource
        ? materialEnvironmentUploads.get(environmentSource)
        : null;
      let materialEnvUpload = null;
      if (existingEnvironment) {
        const mapping = Number(material.envMap?.mapping);
        const preferCurrent =
          mapping !== 302 && existingEnvironment.mapping === 302;
        if (!preferCurrent) {
          materialEnvUpload = existingEnvironment.upload;
          // Complete any already-started duplicate upload without allowing it
          // to replace the canonical material SRV.
          this._textureUploader.resolveEnvironmentTexture(material.envMap);
        } else {
          materialEnvUpload =
            this._textureUploader.resolveEnvironmentTexture(material.envMap);
          if (materialEnvUpload) {
            materialEnvironmentUploads.set(environmentSource, {
              upload: materialEnvUpload,
              mapping,
            });
          }
        }
      } else {
        materialEnvUpload =
          this._textureUploader.resolveEnvironmentTexture(material.envMap);
        if (environmentSource && materialEnvUpload) {
          materialEnvironmentUploads.set(environmentSource, {
            upload: materialEnvUpload,
            mapping: Number(material.envMap?.mapping),
          });
        }
      }
      if (material.envMap && !materialEnvUpload) {
        environmentMaterialPendingCount++;
      }
      let extFlags = 0;
      if (hasUvTransform) extFlags |= EXT_FLAG.HAS_UV_TRANSFORM;
      if (isUnlitMaterial(material)) extFlags |= EXT_FLAG.UNLIT;
      if (material.vertexColors === true) extFlags |= EXT_FLAG.HAS_VERTEX_COLORS;
      if (clearcoat > 0.01) extFlags |= EXT_FLAG.CLEARCOAT;
      if (material.clearcoatNormalMap) {
        extFlags |= EXT_FLAG.CLEARCOAT_NORMAL;
      }
      if (transmission > 0.01) extFlags |= EXT_FLAG.TRANSMISSION;
      if (isPhysicalMaterial(material)) extFlags |= EXT_FLAG.PHYSICAL;
      if (isLambertMaterial(material)) extFlags |= EXT_FLAG.LAMBERT;
      if (isPhongMaterial(material)) extFlags |= EXT_FLAG.PHONG;
      if (isToonMaterial(material)) extFlags |= EXT_FLAG.TOON;
      if (isMatcapMaterial(material)) extFlags |= EXT_FLAG.MATCAP;
      if (isNormalViewMaterial(material)) extFlags |= EXT_FLAG.NORMAL_VIEW;
      if (isDepthViewMaterial(material)) extFlags |= EXT_FLAG.DEPTH_VIEW;
      if (isDistanceViewMaterial(material)) extFlags |= EXT_FLAG.DISTANCE_VIEW;
      if (isShadowOnlyMaterial(material)) extFlags |= EXT_FLAG.SHADOW_ONLY;
      if (Array.isArray(material.clippingPlanes) &&
          material.clippingPlanes.length > 0) {
        extFlags |= EXT_FLAG.CLIPPING;
      }
      if (material.clipIntersection === true) {
        extFlags |= EXT_FLAG.CLIP_INTERSECTION;
      }
      if (material.clipShadows === true) {
        extFlags |= EXT_FLAG.CLIP_SHADOWS;
      }
      // Material environment bit layout. Keep this in sync with
      // ATROUS_DENOISE_HLSL:
      //   bit 0      (1u):   hasMaterialEnvMap
      //   bit 1      (2u):   isCube
      //   bit 2      (4u):   isRefraction
      //   bits 3..4         legacyCombine (0=Multiply, 1=Mix, 2=Add)
      //   bit 5      (32u):  cubeXFlip
      //   bit 6      (64u):  native dynamic CubeCamera (use base mip)
      //   bits 8..15        legacyReflectivity (0..255)
      //   bits 16..31       dynamic CubeCamera mip-table SRV
      let materialEnvFlags = 0;
      if (materialEnvUpload) {
        materialEnvFlags |= 1;
        if (materialEnvUpload.isCube) materialEnvFlags |= 2;
        const envMapping = Number(material.envMap?.mapping);
        if (envMapping === 302 || envMapping === 304) {
          materialEnvFlags |= 4;
        }
        if (materialEnvUpload.cubeXFlip === true) materialEnvFlags |= 32;
        if (materialEnvUpload.isDynamicCubeCamera === true) {
          materialEnvFlags |= 64;
          const mipTableSrv =
            Number(materialEnvUpload.materialMipTableSrv) >>> 0;
          if (mipTableSrv > 0 && mipTableSrv <= 0xffff) {
            materialEnvFlags |= mipTableSrv << 16;
          }
        }
        const combine = Math.max(
          0,
          Math.min(2, Math.trunc(finite(material.combine))),
        );
        const reflectivity = Math.max(
          0,
          Math.min(1, finite(material.reflectivity, 1)),
        );
        const envMapIntensity = Math.max(
          0,
          Math.min(2, finite(material.envMapIntensity, 1)),
        );
        materialEnvFlags |= combine << 3;
        const packedEnvIntensity = (extFlags & 0xC0) !== 0
          ? reflectivity
          : envMapIntensity * 0.5;
        materialEnvFlags |= Math.round(packedEnvIntensity * 255) << 8;
      }
      if (extFlags || materialEnvUpload) hasMaterialExt = true;
      const extOffset = index * MATERIAL_STRIDE;
      materialExtView.setFloat32(extOffset, repeatX, true);
      materialExtView.setFloat32(extOffset + 4, repeatY, true);
      materialExtView.setFloat32(extOffset + 8, offsetX, true);
      materialExtView.setFloat32(extOffset + 12, offsetY, true);
      materialExtView.setFloat32(extOffset + 16, Math.cos(rotation), true);
      materialExtView.setFloat32(extOffset + 20, Math.sin(rotation), true);
      materialExtView.setFloat32(extOffset + 24, centerX, true);
      materialExtView.setFloat32(extOffset + 28, centerY, true);
      materialExtView.setFloat32(extOffset + 32, clearcoat, true);
      materialExtView.setFloat32(extOffset + 36, clearcoatRoughness, true);
      materialExtView.setFloat32(extOffset + 40, transmission, true);
      // Physical materials use the IOR at +44. Legacy Lambert/Phong
      // materials use the same slot for Three.js' refractionRatio.
      const legacyRefractionRatio = Math.max(
        0.01,
        Math.min(0.99, finite(material.refractionRatio, 0.98)),
      );
      materialExtView.setFloat32(
        extOffset + 44,
        isPhysicalMaterial(material) ? ior : legacyRefractionRatio,
        true,
      );
      materialExtView.setUint32(extOffset + 48, extFlags >>> 0, true);
      materialExtView.setUint32(
        extOffset + 52,
        materialEnvUpload?.srv ?? 0,
        true,
      );
      materialExtView.setUint32(
        extOffset + 56,
        materialEnvFlags >>> 0,
        true,
      );
      materialExtView.setUint32(
        extOffset + 60,
        packedNormalScales >>> 0,
        true,
      );
      if (hasUvTransform) uvTransformMaterialCount++;
      if (isPhysicalMaterial(material)) physicalMaterialCount++;
      materialBindings.push({
        materialIndex: index,
        name: String(material.name || ''),
        doubleSided,
        flags: flags >>> 0,
        alphaMode: (flags >>> 2) & 3,
        extFlags,
        envMapSrv: materialEnvUpload?.srv ?? 0,
        envMapFlags: materialEnvFlags,
      });
    }
    const materialTable = ensureTableCapacity(
      this._materialBuffer,
      this._materialCapacity,
      materialBytes,
      'material table',
    );
    this._materialBuffer = materialTable.buffer;
    this._materialCapacity = materialTable.capacity;
    if (materialTable.created) {
      rememberBufferBytes(this, '_materialWriteSnapshot', materialBytes);
      this._materialSrv = this.gpu.getDescriptorIndex(this._materialBuffer, 'srv');
    } else {
      writeBufferIfChanged(
        this,
        this._materialBuffer,
        '_materialWriteSnapshot',
        materialBytes,
      );
    }
    if (hasMaterialExt) {
      const materialExtTable = ensureTableCapacity(
        this._materialExtBuffer,
        this._materialExtCapacity,
        materialExtBytes,
        'material extension table',
      );
      this._materialExtBuffer = materialExtTable.buffer;
      this._materialExtCapacity = materialExtTable.capacity;
      if (materialExtTable.created) {
        rememberBufferBytes(
          this,
          '_materialExtWriteSnapshot',
          materialExtBytes,
        );
        this._materialExtSrv = this.gpu.getDescriptorIndex(
          this._materialExtBuffer,
          'srv',
        );
      } else {
        writeBufferIfChanged(
          this,
          this._materialExtBuffer,
          '_materialExtWriteSnapshot',
          materialExtBytes,
        );
      }
    } else {
      this._materialExtSrv = 0;
    }

    this._syncPhaseMs.materials = performance.now() - tablesStarted;
    const combinedStarted = performance.now();
    const geometryTables = this._ensureCombinedGeometry(entries, tableOptions);
    this._syncPhaseMs.combinedGeometry =
      performance.now() - combinedStarted;
    let deformedVertexOffsetSrv = 0;
    if (entries.some((entry) => entry.isDeformedMesh)) {
      const deformedVertexOffsets = new Uint32Array(
        Math.max(1, entries.length),
      );
      for (let index = 0; index < entries.length; index++) {
        const entry = entries[index];
        deformedVertexOffsets[index] = entry.isDeformedMesh
          ? entry.deformedVertexOffset
          : 0;
      }
      if (!this._deformedVertexOffsetBuffer ||
          this._deformedVertexOffsetCapacity <
            deformedVertexOffsets.byteLength) {
        if (this._deformedVertexOffsetBuffer) {
          this.gpu.destroy(this._deformedVertexOffsetBuffer);
        }
        this._deformedVertexOffsetCapacity = Math.max(
          4,
          deformedVertexOffsets.byteLength,
        );
        this._deformedVertexOffsetBuffer = this.gpu.createBuffer({
          size: this._deformedVertexOffsetCapacity,
          usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
          data: deformedVertexOffsets,
        });
        if (!this._deformedVertexOffsetBuffer?.handle) {
          throw new Error(
            'SceneSyncBridge deformed vertex offset buffer allocation rejected',
          );
        }
        this._deformedVertexOffsetSrv = this.gpu.getDescriptorIndex(
          this._deformedVertexOffsetBuffer,
          'srv',
        );
        rememberBufferBytes(
          this,
          '_deformedVertexOffsetWriteSnapshot',
          deformedVertexOffsets,
        );
        this._resources.push(this._deformedVertexOffsetBuffer);
      } else {
        writeBufferIfChanged(
          this,
          this._deformedVertexOffsetBuffer,
          '_deformedVertexOffsetWriteSnapshot',
          deformedVertexOffsets,
        );
      }
      deformedVertexOffsetSrv = this._deformedVertexOffsetSrv;
    }
    const instanceBytes = new Uint8Array(
      Math.max(1, entries.length) * INSTANCE_STRIDE,
    );
    const instanceView = new DataView(instanceBytes.buffer);
    this._instanceBytesScratch = instanceBytes;
    this._instanceViewScratch = instanceView;
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      const offset = index * INSTANCE_STRIDE;
      for (let value = 0; value < 16; value++) {
        instanceView.setFloat32(offset + value * 4, entry.world[value], true);
        instanceView.setFloat32(offset + 64 + value * 4, entry.inverseTranspose[value], true);
        instanceView.setFloat32(
          offset + 176 + value * 4,
          entry.prevModelMatrix[value],
          true,
        );
      }
      for (let axis = 0; axis < 4; axis++) {
        instanceView.setFloat32(offset + 128 + axis * 4, entry.aabbMin[axis] ?? 0, true);
        instanceView.setFloat32(offset + 144 + axis * 4, entry.aabbMax[axis] ?? 0, true);
      }
      instanceView.setUint32(
        offset + 160,
        entry.clipProfileIndex >>> 0,
        true,
      );
      const geomMeta = geometryTables.unique?.get(entry.geometry);
      instanceView.setUint32(
        offset + 164,
        (geomMeta?.geometryIndex ?? 0) >>> 0,
        true,
      );
      instanceView.setUint32(offset + 168, entry.materialIndex, true);
      instanceView.setUint32(offset + 172, entry.instanceFlags, true);
    }
    const instanceTable = ensureTableCapacity(
      this._instanceBuffer,
      this._instanceCapacity,
      instanceBytes,
      'instance table',
    );
    this._instanceBuffer = instanceTable.buffer;
    this._instanceCapacity = instanceTable.capacity;
    const gpuOwnedSlots = new Uint8Array(entries.length);
    let hasGpuDrivenBatch = false;
    for (let index = 0; index < entries.length; index++) {
      if (entries[index].gpuDrivenBatch === true) {
        gpuOwnedSlots[index] = 1;
        hasGpuDrivenBatch = true;
      }
    }
    const previousGpuOwnedSlots = this._instanceGpuOwnedSlots;
    if (instanceTable.created) {
      rememberBufferBytes(this, '_instanceWriteSnapshot', instanceBytes);
      this._instanceSrv = this.gpu.getDescriptorIndex(this._instanceBuffer, 'srv');
    } else if (hasGpuDrivenBatch || previousGpuOwnedSlots.length > 0) {
      const sizeMismatch =
        this._instanceWriteSnapshot?.byteLength !== instanceBytes.byteLength;
      if (sizeMismatch) {
        this._instanceWriteSnapshot = new Uint8Array(instanceBytes.byteLength);
      }
      const snapshot = this._instanceWriteSnapshot;
      let start = 0;
      while (start < entries.length) {
        while (start < entries.length && gpuOwnedSlots[start] !== 0) start++;
        let end = start;
        while (end < entries.length && gpuOwnedSlots[end] === 0) end++;
        if (end <= start) continue;
        const startByte = start * INSTANCE_STRIDE;
        const endByte = end * INSTANCE_STRIDE;
        const slice = instanceBytes.subarray(startByte, endByte);
        let changed =
          sizeMismatch ||
          !bytesEqual(
            snapshot.subarray(startByte, endByte),
            slice,
          );
        for (let index = start; index < end && !changed; index++) {
          changed = previousGpuOwnedSlots[index] === 1;
        }
        if (changed) {
          this.gpu.writeBuffer(
            this._instanceBuffer,
            startByte,
            slice,
          );
          snapshot.set(slice, startByte);
        }
        start = end;
      }
    } else {
      writeBufferIfChanged(
        this,
        this._instanceBuffer,
        '_instanceWriteSnapshot',
        instanceBytes,
      );
    }
    this._instanceGpuOwnedSlots = gpuOwnedSlots;
    const instanceColors = new Uint32Array(
      entries.map((entry) => entry.instanceColor ?? 0xffffffff),
    );
    const instanceColorTable = ensureTableCapacity(
      this._instanceColorBuffer,
      this._instanceColorCapacity,
      new Uint8Array(instanceColors.buffer),
      'instance color table',
    );
    this._instanceColorBuffer = instanceColorTable.buffer;
    this._instanceColorCapacity = instanceColorTable.capacity;
    if (instanceColorTable.created) {
      rememberBufferBytes(
        this,
        '_instanceColorWriteSnapshot',
        new Uint8Array(instanceColors.buffer),
      );
      this._instanceColorSrv = this.gpu.getDescriptorIndex(
        this._instanceColorBuffer,
        'srv',
      );
    } else {
      writeBufferIfChanged(
        this,
        this._instanceColorBuffer,
        '_instanceColorWriteSnapshot',
        new Uint8Array(instanceColors.buffer),
      );
    }

    const lightBytes = new Uint8Array(Math.max(1, lights.length) * LIGHT_STRIDE);
    const lightView = new DataView(lightBytes.buffer);
    for (let index = 0; index < lights.length; index++) {
      const light = lights[index];
      const offset = index * LIGHT_STRIDE;
      light.updateMatrixWorld?.(true);
      const position = objectWorldPosition(light);
      const color = light.color ?? { r: 1, g: 1, b: 1 };
      const type = light.isDirectionalLight
        ? 2
        : light.isRectAreaLight
          ? 3
          : light.isSpotLight
            ? 1
            : light.isIesLight
              ? 4
              : 0;
      let direction = [0, -1, 0];
      if (light.target) {
        light.target.updateMatrixWorld?.(true);
        const targetPosition = objectWorldPosition(
          light.target,
          [light.target.position?.x, light.target.position?.y,
            light.target.position?.z],
        );
        direction = normalize3(
          targetPosition[0] - position[0],
          targetPosition[1] - position[1],
          targetPosition[2] - position[2],
        );
      }
      lightView.setFloat32(offset, position[0], true);
      lightView.setFloat32(offset + 4, position[1], true);
      lightView.setFloat32(offset + 8, position[2], true);
      lightView.setFloat32(offset + 12, type, true);
      lightView.setFloat32(offset + 16, direction[0], true);
      lightView.setFloat32(offset + 20, direction[1], true);
      lightView.setFloat32(offset + 24, direction[2], true);
      // Three.js uses distance === 0 for the standard physically-correct
      // inverse-square light with no cutoff. Encoding that as 1e-4 made every
      // un-ranged point/spot light fail the range test and emitted black direct
      // lighting. Use a finite sentinel large enough to preserve falloff while
      // keeping cluster bounds valid.
      const authoredRange = finite(light.distance, 0);
      const lightRange = authoredRange > 1e-4 ? authoredRange : 1e6;
      lightView.setFloat32(offset + 28, lightRange, true);
      lightView.setFloat32(offset + 32, finite(color.r, 1), true);
      lightView.setFloat32(offset + 36, finite(color.g, 1), true);
      lightView.setFloat32(offset + 40, finite(color.b, 1), true);
      lightView.setFloat32(
        offset + 44,
        Math.max(0, finite(light.intensity)) *
          Math.max(0, finite(this.legacyLightCompensation, 1)),
        true,
      );
      lightView.setFloat32(offset + 48, Math.cos(finite(light.angle, Math.PI / 8)), true);
      lightView.setFloat32(offset + 52, Math.cos(finite(light.angle, Math.PI / 4)), true);
      const radius = light.isRectAreaLight
        ? Math.max(finite(light.width, 0), finite(light.height, 0)) * 0.5
        : Math.max(
          0,
          finite(
            light.radius,
            finite(light.sourceRadius, Math.min(
              0.35,
              Math.max(0.025, finite(light.distance, 25) * 0.03),
            )),
          ),
        );
      lightView.setFloat32(offset + 56, Math.max(0, radius), true);
      const iesLobe = {
        none: 0,
        'vertical-bicone': 1,
        downward: 2,
        symmetric: 3,
      }[light.iesLobe] ?? (Number.isFinite(light.iesLobe)
        ? light.iesLobe
        : light.isIesLight
          ? 1
          : light.isSpotLight
            ? 2
            : light.isRectAreaLight
              ? 3
              : 0);
      const scatter = Math.max(
        0,
        Math.min(
          1,
          finite(
            light.volumetricScatter,
            light.isDirectionalLight ? 0 : 0.12,
          ),
        ),
      );
      const decay = Number.isFinite(Number(light.decay))
        ? Math.max(0, Math.min(8, Number(light.decay)))
        : 2;
      const decayEncoded = Math.round(decay * 31) & 0xff;
      const packedConeParameters =
        Math.max(0, Math.min(3, iesLobe)) |
        (Math.round(scatter * 15) << 4) |
        (decayEncoded << 8) |
        (1 << 16);
      lightView.setUint32(
        offset + 60,
        packedConeParameters >>> 0,
        true,
      );
    }
    const lightTable = ensureTableCapacity(
      this._lightBuffer,
      this._lightCapacity,
      lightBytes,
      'light table',
    );
    this._lightBuffer = lightTable.buffer;
    this._lightCapacity = lightTable.capacity;
    if (lightTable.created) {
      rememberBufferBytes(this, '_lightWriteSnapshot', lightBytes);
      this._lightSrv = this.gpu.getDescriptorIndex(this._lightBuffer, 'srv');
    } else {
      writeBufferIfChanged(
        this,
        this._lightBuffer,
        '_lightWriteSnapshot',
        lightBytes,
      );
    }
    const rayTracingStarted = performance.now();
    const rayTracingTables = this._writeRayTracing(
      entries,
      geometryTables,
      materialFlagsByIndex,
    );
    this._syncPhaseMs.rayTracing =
      performance.now() - rayTracingStarted;
    const skinningDispatches = [];
    let morphIdleSkips = 0;
    let morphActiveMeshCount = 0;
    if (geometryTables.currentDeformedVertexBuffer) {
      const dispatchedObjects = new Set();
      for (const entry of entries) {
        if (!entry.isDeformedMesh) continue;
        if (dispatchedObjects.has(entry.object)) continue;
        const base = geometryTables.unique.get(entry.geometry);
        if (!base) {
          continue;
        }
        dispatchedObjects.add(entry.object);
        const parity = geometryTables.skinningParity & 1;
        const activeByBuffer = geometryTables.dynamicBufferActive.get(
          entry.object,
        ) ?? [false, false];
        geometryTables.dynamicBufferActive.set(
          entry.object,
          activeByBuffer,
        );
        const skinned = entry.isSkinnedMesh === true && !!entry.skin;
        const morphActive = entry.morphTargetInfluencesActive === true;
        const mustResetOutput = !skinned && activeByBuffer[parity];
        if (!skinned && !morphActive && !mustResetOutput) {
          morphIdleSkips++;
          continue;
        }
        morphActiveMeshCount +=
          entry.isMorphTargetMesh && morphActive ? 1 : 0;
        activeByBuffer[parity] = skinned || morphActive;
        const morphData = entry.morph?.morphData ??
          entry.geometry.cpu.morphData;
        const morphTargetCount = entry.morph?.targetCount ?? 0;
        const blasUpdates = [];
        if (!geometryTables.newBlasEntries.has(entry.object)) {
          for (const groupEntry of entries) {
            if (groupEntry.object !== entry.object ||
                !groupEntry.isDeformedMesh ||
                !groupEntry.rtBlas) {
              continue;
            }
            const groupBase = geometryTables.unique.get(groupEntry.geometry);
            const groupBlas =
              this._deformedBlasCache.get(groupEntry.trackingKey);
            if (!groupBase ||
                (groupBlas &&
                 Number(groupBlas.readyFrame || 0) > this._frameIndex)) {
              continue;
            }
            blasUpdates.push({
              handle: groupEntry.rtBlas,
              vertexBuffer: geometryTables.currentSkinnedVertexBuffer,
              vertexByteOffset: groupEntry.deformedVertexBase * 48,
              vertexCount: groupEntry.geometry.cpu.vertexCount,
              vertexStride: 48,
              indexBuffer: geometryTables.globalIndexBuffer,
              indexByteOffset: groupBase.indexBase,
              indexCount: groupEntry.geometry.cpu.indices.length,
              geometryFlags: 0,
            });
          }
        }
        skinningDispatches.push({
          entry,
          sourceBuffer: geometryTables.vertexBuffer,
          skinBuffer: entry.skin?.skinBuffer ?? geometryTables.vertexBuffer,
          boneBuffer: entry.skin?.boneBuffer ?? geometryTables.vertexBuffer,
          outputBuffer: geometryTables.currentSkinnedVertexBuffer,
          previousOutputBuffer: geometryTables.dynamicHistoryInitialized
            ? geometryTables.previousSkinnedVertexBuffer
            : geometryTables.currentSkinnedVertexBuffer,
          morphBuffer: entry.morph?.morphBuffer ??
            geometryTables.vertexBuffer,
          morphInfluenceBuffer:
            entry.morph?.influenceBuffer ?? geometryTables.vertexBuffer,
          morphTargetCount,
          morphFlags:
            (morphData?.relative ? 1 : 0) |
            (morphData?.hasNormals ? 2 : 0),
          morphPositionBase: 0,
          morphTargetStride: morphData?.targetStride ?? 0,
          morphNormalBase: morphData?.normalBase ?? 0,
          sourceVertexOffset: base.vertexBase,
          outputVertexOffset: entry.deformedVertexBase,
          vertexCount: entry.geometry.cpu.vertexCount,
          boneBaseOffset: entry.skin?.boneBaseOffset ?? 0,
          boneCount: entry.skin?.boneCount ?? 0,
          instanceIndex: entry.instanceIndex,
          blas: entry.rtBlas ?? null,
          blasUpdate: blasUpdates[0] ?? null,
          blasUpdates,
        });
      }
    }
    geometryTables.newBlasEntries.clear();
    let dynamicReceiverFlagCount = 0;
    let transparentInstanceCount = 0;
    let surfaceDecalCount = 0;
    let wireframeInstanceCount = 0;
    let alphaCutoutInstanceCount = 0;
    let unlitInstanceCount = 0;
    let noDepthInstanceCount = 0;
    let hasStencilMaterials = false;
    const gbufferFeatureFlags = [];
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      const instanceFlags = instanceView.getUint32(
        index * INSTANCE_STRIDE + 172,
        true,
      );
      const materialIndex = instanceView.getUint32(
        index * INSTANCE_STRIDE + 168,
        true,
      );
      const materialFlags = materialFlagsByIndex.get(materialIndex) ?? 0;
      const featureFlags = encodeGBufferFeatureFlags(
        instanceFlags,
        materialFlags,
      );
      gbufferFeatureFlags.push({
        materialIndex,
        instanceFlags,
        materialFlags,
        featureFlags,
      });
      if ((featureFlags & GBUFFER_FEATURE.DYNAMIC_RECEIVER) !== 0) {
        dynamicReceiverFlagCount++;
      }
      const alphaMode =
        (materialFlags >>> MATERIAL_FLAG.ALPHA_SHIFT) & 3;
      if (alphaMode === ALPHA_MODE_BLEND) transparentInstanceCount++;
      if (alphaMode === ALPHA_MODE_MASK) alphaCutoutInstanceCount++;
      if ((materialFlags & 3) === 3) surfaceDecalCount++;
      if ((materialFlags & MATERIAL_FLAG.WIREFRAME) !== 0) {
        wireframeInstanceCount++;
      }
      if ((materialFlags & MATERIAL_FLAG.UNLIT) !== 0) {
        unlitInstanceCount++;
      }
      if ((materialFlags & MATERIAL_FLAG.DEPTH_TEST_DISABLED) !== 0) {
        noDepthInstanceCount++;
      }
      hasStencilMaterials ||= entry.stencilWrite === true;
    }
    const stencilPassEntries = hasStencilMaterials
      ? entries
        .filter((entry) => {
          if (entry.stencilWrite === true) return true;
          const flags =
            materialFlagsByIndex.get(entry.materialIndex) ?? 0;
          return ((flags >>> MATERIAL_FLAG.ALPHA_SHIFT) & 3) ===
            ALPHA_MODE_OPAQUE;
        })
        .map((entry) => {
          const base = geometryTables.unique.get(entry.geometry);
          const lod = base?.lods?.[0];
          return {
            originalIndex: entry.instanceIndex,
            renderOrder: entry.renderOrder,
            instanceIndex: entry.instanceIndex,
            meshletBase: (
              (base?.meshletBase ?? 0) + (lod?.meshletOffset ?? 0)
            ) >>> 0,
            meshletCount: (
              lod?.meshletCount ?? base?.meshletCount ?? 0
            ) >>> 0,
            stencilState: { ...entry.stencilState },
            clearStencilAfter: entry.clearStencilAfter === true,
          };
        })
        .sort((left, right) =>
          left.renderOrder - right.renderOrder ||
          left.originalIndex - right.originalIndex)
      : [];
    const overlaysStarted = performance.now();
    const overlayTables = this._writeOverlayTables(particles, lineSegments);
    this._syncPhaseMs.overlays = performance.now() - overlaysStarted;
    return {
      ...geometryTables,
      ...rayTracingTables,
      vertexSrv: geometryTables.renderVertexSrv,
      previousVertexSrv: geometryTables.previousVertexSrv,
      currentSkinnedVertexBuffer: geometryTables.currentSkinnedVertexBuffer,
      previousSkinnedVertexBuffer: geometryTables.previousSkinnedVertexBuffer,
      currentDeformedVertexBuffer:
        geometryTables.currentDeformedVertexBuffer,
      previousDeformedVertexBuffer:
        geometryTables.previousDeformedVertexBuffer,
      skinningDispatches,
      skinnedMeshCount: entries.filter((entry) => entry.isSkinnedMesh).length,
      morphMeshCount: entries.filter(
        (entry) => entry.isMorphTargetMesh,
      ).length,
      deformedMeshCount: entries.filter(
        (entry) => entry.isDeformedMesh,
      ).length,
      deformedVertexSlotCount: geometryTables.deformedSlotCount,
      deformedVertexOffsetSrv,
      deferredSecondaryBuffer: geometryTables.waitingForSecondaryBuffer,
      morphActiveMeshCount,
      morphInfluenceUploads: this._morphInfluenceUploads,
      morphIdleSkips,
      dynamicReceiverFlagCount,
      gbufferFeatureFlags,
      skinDispatchCount: skinningDispatches.length,
      combinedHasDeformation:
        geometryTables.deformedVertexBuffers !== null,
      materialBuffer: this._materialBuffer,
      materialSrv: this._materialSrv,
      materialExtBuffer: this._materialExtBuffer,
      materialExtSrv: this._materialExtSrv,
      localClipPlanesBuffer: this._localClipPlanesBuffer,
      localClipPlanesSrv: this._localClipPlanesSrv,
      localClipProfileCount: clipProfiles.length - 1,
      vertexColorEnabled: !!geometryTables.vertexColorEnabled,
      vertexColorSrv: geometryTables.vertexColorSrv ?? 0,
      instanceBuffer: this._instanceBuffer,
      instanceSrv: this._instanceSrv,
      instanceBufferRecreated: instanceTable.created,
      instanceColorBuffer: this._instanceColorBuffer,
      instanceColorSrv: this._instanceColorSrv,
      instanceColorBufferRecreated: instanceColorTable.created,
      lightBuffer: this._lightBuffer,
      lightSrv: this._lightSrv,
      lightCount: lights.length,
      materialBindings,
      activeLightCount: Math.min(18, lights.length),
      volumetricLightCount: Math.min(6, lights.length),
      instanceCount: entries.length,
      transparentInstanceCount,
      surfaceDecalCount,
      wireframeInstanceCount,
      alphaCutoutInstanceCount,
      unlitInstanceCount,
      noDepthInstanceCount,
      hasStencilMaterials,
      stencilPassEntries,
      physicalMaterialCount,
      uvTransformMaterialCount,
      environmentMaterialPendingCount,
      textureUploadStats: { ...this._textureUploader.stats },
      syncPhaseMs: { ...this._syncPhaseMs },
      ...(overlayTables ?? {}),
    };
  }

  _tryFastSync(scene, camera, width, height) {
    const previous = this._lastFrame;
    if (!this._fastSyncEligible || !previous?.entries?.length ||
        !this._previousViewProj ||
        !this._previousUnjitteredViewProj ||
        !this._previousStandardGlProjMatrix ||
        previous.entries.length !== this._fastSyncObjects.length) {
      return null;
    }
    if (this.localClippingEnabled || previous.entries.some((entry) =>
      Array.isArray(entry.material?.clippingPlanes) &&
      entry.material.clippingPlanes.length > 0)) {
      // Local clip planes are mutable world-space data. Their normal and
      // constant may change without any Three.js version/revision bump, so
      // transform-only reuse would leave the GPU profile buffer stale.
      return null;
    }
    if (this._flatSceneObjects.some((object) =>
      object?.isCasimirGpuParticleSystem === true ||
      object?.isPoints === true ||
      object?.isLine === true ||
      object?.isSprite === true)) {
      return null;
    }
    if (scene.environment !== this._fastSyncEnvironment.environment ||
        scene.background !== this._fastSyncEnvironment.background ||
        scene.fog != null) {
      return null;
    }
    const environment = this._fastSyncEnvironment;
    const externalSignature = [
      externalEnvironmentSignature(scene.environment),
      externalEnvironmentSignature(scene.background),
    ].join('|');
    if (externalSignature !== environment.externalSignature) {
      return null;
    }
    if (finite(scene.environmentIntensity, 1) !==
          environment.environmentIntensity ||
        finite(scene.backgroundIntensity, 1) !==
          environment.backgroundIntensity ||
        numericPropertyHash([
          scene.background?.isColor === true
            ? scene.background.r
            : undefined,
          scene.background?.isColor === true
            ? scene.background.g
            : undefined,
          scene.background?.isColor === true
            ? scene.background.b
            : undefined,
          scene.environmentRotation?.x,
          scene.environmentRotation?.y,
          scene.environmentRotation?.z,
        ]) !== environment.colorSignature) {
      return null;
    }
    const currentSky = this._flatSceneObjects.find(
      (object) => object?.visible !== false && isThreeSkyObject(object),
    );
    const currentSkySignature = currentSky
      ? extractThreeSkyParameters(currentSky)?.signature ?? ''
      : '';
    if (currentSkySignature !== environment.skySignature) return null;
    for (const [index, entry] of previous.entries.entries()) {
      const object = this._fastSyncObjects[index];
      const material = Array.isArray(object?.material)
        ? object.material[entry.materialGroupIndex]
        : object?.material;
      if (object !== entry.object ||
          material !== entry.material ||
          entry.geometry !== this._fastSyncGeometries[index] ||
          object?.geometry !==
            this._fastSyncObjectGeometries[index]) {
        return null;
      }
      if (object.visible !== this._fastSyncVisibility[index] ||
          material?.visible === false ||
          materialFastSignature(material) !==
            this._fastSyncMaterialSignatures[index]) {
        return null;
      }
    }
    for (let index = 0; index < previous.lights.length; index++) {
      const light = previous.lights[index];
      light.updateMatrixWorld?.(true);
      light.target?.updateMatrixWorld?.(true);
      if (this._fastSyncLights[index] !== light ||
          numericPropertyHash([
            light.color?.r,
            light.color?.g,
            light.color?.b,
            light.intensity,
            light.distance,
            light.decay,
            light.power,
            light.visible === false ? 0 : 1,
            light.target?.position?.x,
            light.target?.position?.y,
            light.target?.position?.z,
            light.shadow?.radius,
            light.shadow?.bias,
          ]) !== this._fastSyncLightSignatures[index] ||
          !matrixEqual(
            matrixElements(light.matrixWorld),
            this._fastSyncEnvironment.lightWorlds[index],
          ) ||
          !matrixEqual(
            matrixElements(light.target?.matrixWorld),
            this._fastSyncEnvironment.lightTargetWorlds[index],
          )) {
        return null;
      }
    }
    if (typeof this._updateSceneObjects === 'function') {
      this._updateSceneObjects();
    }
    let anyChanged = false;
    for (const object of this._fastSyncEnvironment.objects) {
      const entries = this._fastSyncEnvironment.entriesByObject.get(object);
      if (!entries?.length) continue;
      const world = matrixElements(object.matrixWorld);
      const priorWorld = this._fastSyncEnvironment.worlds.get(object);
      if (!matrixEqual(world, priorWorld)) {
        for (const entry of entries) {
          entry.prevModelMatrix.set(entry.world);
          entry.world.set(world);
          entry.inverseTranspose.set(
            transposeColumnMajor(invertColumnMajor(world), true),
          );
          entry.changed = true;
        }
        priorWorld.set(world);
        anyChanged = true;
      } else {
        for (const entry of entries) entry.changed = false;
      }
    }
    let pendingTlasUpdate = null;
    if (anyChanged) {
      this._writeInstanceTableFast(previous.entries);
      if (this._rtTlas) {
        const tlasInstances = [];
        const materialFlagsByIndex = new Map(
          (previous.materialBindings ?? []).map(
            (binding) => [binding.materialIndex, binding.flags],
          ),
        );
        for (const entry of previous.entries) {
          const materialFlags = Number(
            materialFlagsByIndex.get(entry.materialIndex) ??
            entry.materialFlags ??
            0,
          ) >>> 0;
          const alphaMode = (materialFlags >> 2) & 3;
          if (!entry.rtBlas || alphaMode !== 0) continue;
          tlasInstances.push({
            blas: entry.rtBlas,
            instanceId: entry.instanceIndex,
            mask: entry.isDeformedMesh ? 0x02 : 0xFF,
            flags: 0,
            transform: [
              entry.world[0], entry.world[4], entry.world[8],
              entry.world[12],
              entry.world[1], entry.world[5], entry.world[9],
              entry.world[13],
              entry.world[2], entry.world[6], entry.world[10],
              entry.world[14],
            ],
          });
        }
        let signature = (2166136261 ^ tlasInstances.length) >>> 0;
        for (const instance of tlasInstances) {
          const transformHash = numericTransformHash(
            instance.transform,
            instance.instanceId,
          );
          signature = Math.imul(
            signature ^ transformHash ^ (Number(instance.mask) >>> 0),
            16777619,
          ) >>> 0;
        }
        pendingTlasUpdate = {
          tlas: this._rtTlas,
          instances: tlasInstances,
          signature,
        };
      }
    }
    const currentCamera = cameraFrame(
      camera,
      width,
      height,
      this._frameIndex++,
      this._jitterEnabled,
      this._previousUnjitteredViewProj,
    );
    currentCamera.prevStandardGlProjMatrix =
      this._previousStandardGlProjMatrix ??
      currentCamera.standardGlProjMatrix;
    currentCamera.prevViewProj = currentCamera.prevUnjitteredViewProj;
    for (let index = 0; index < 16; index++) {
      this._previousViewProj[index] =
        currentCamera.viewProj[index];
      this._previousUnjitteredViewProj[index] =
        currentCamera.unjitteredViewProj[index];
      this._previousStandardGlProjMatrix[index] =
        currentCamera.standardGlProjMatrix[index];
    }
    this._syncPhaseMs.collect = 0;
    this._syncPhaseMs.combinedGeometry = 0;
    this._syncPhaseMs.rayTracing = 0;
    this._syncPhaseMs.tables = 0;
    this._syncPhaseMs.camera = 0;
    this._syncPhaseMs.materials = 0;
    this._syncPhaseMs.overlays = 0;
    this._syncPhaseMs.total = 0;
    const tableState = pendingTlasUpdate
      ? { ...previous.tableState, tlasUpdate: pendingTlasUpdate }
      : previous.tableState;
    const frame = {
      ...previous,
      cameraState: currentCamera,
      frameIndex: this._frameIndex,
      tlasUpdate: pendingTlasUpdate,
      tableState,
      syncPhaseMs: { ...this._syncPhaseMs },
      steadyFastPathActive: true,
      transformOnlyFastPath: true,
      transformOnlyFastPathRatio: this._transformOnlyFrames /
        Math.max(
          1,
          this._transformOnlyFrames + this._transformOnlyFallbacks,
        ),
    };
    this._lastFrame = frame;
    this._transformOnlyFrames++;
    return frame;
  }

  forceTlasUpdate(frame = this._lastFrame) {
    if (!this._rtTlas || !frame?.entries?.length) return null;
    const materialFlagsByIndex = new Map(
      (frame.materialBindings ?? []).map(
        (binding) => [binding.materialIndex, binding.flags],
      ),
    );
    const tlasInstances = [];
    for (const entry of frame.entries) {
      const materialFlags = Number(
        materialFlagsByIndex.get(entry.materialIndex) ??
        entry.materialFlags ??
        0,
      ) >>> 0;
      const alphaMode = (materialFlags >> 2) & 3;
      if (!entry.rtBlas || alphaMode !== 0) continue;
      tlasInstances.push({
        blas: entry.rtBlas,
        instanceId: entry.instanceIndex,
        mask: entry.isDeformedMesh ? 0x02 : 0xFF,
        flags: 0,
        transform: [
          entry.world[0], entry.world[4], entry.world[8], entry.world[12],
          entry.world[1], entry.world[5], entry.world[9], entry.world[13],
          entry.world[2], entry.world[6], entry.world[10], entry.world[14],
        ],
      });
    }
    if (!tlasInstances.length) return null;
    let signature = (2166136261 ^ tlasInstances.length) >>> 0;
    for (const instance of tlasInstances) {
      const transformHash = numericTransformHash(
        instance.transform,
        instance.instanceId,
      );
      signature = Math.imul(
        signature ^ transformHash ^ (Number(instance.mask) >>> 0),
        16777619,
      ) >>> 0;
    }
    this._rtTlasSignature = signature;
    return {
      tlas: this._rtTlas,
      instances: tlasInstances,
      signature,
    };
  }

  _writeInstanceTableFast(entries) {
    if (!this._instanceBuffer || !this._instanceBytesScratch ||
        !this._instanceViewScratch) {
      return;
    }
    const view = this._instanceViewScratch;
    const bytes = this._instanceBytesScratch;
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      const offset = index * INSTANCE_STRIDE;
      for (let value = 0; value < 16; value++) {
        view.setFloat32(
          offset + value * 4,
          entry.world[value],
          true,
        );
        view.setFloat32(
          offset + 64 + value * 4,
          entry.inverseTranspose[value],
          true,
        );
        view.setFloat32(
          offset + 176 + value * 4,
          entry.prevModelMatrix[value],
          true,
        );
      }
    }
    this.gpu.writeBuffer(
      this._instanceBuffer,
      0,
      bytes,
    );
  }

  _cacheFastSyncState(scene, frame) {
    const entries = frame?.entries ?? [];
    const eligible =
      entries.length > 0 &&
      entries.every((entry) =>
        entry.sourceInstanceIndex < 0 &&
        !entry.isDeformedMesh,
      ) &&
      Number(frame.particleCount || 0) === 0 &&
      Number(frame.alphaParticleCount || 0) === 0 &&
      Number(frame.additiveParticleCount || 0) === 0 &&
      Number(frame.lineSegmentCount || 0) === 0 &&
      Number(frame.spriteCount || 0) === 0 &&
      Number(frame.gpuParticleSystemCount || 0) === 0 &&
      Number(frame.texturePendingSources || 0) === 0 &&
      Number(frame.environmentMaterialPendingCount || 0) === 0 &&
      this._flatScene === scene;
    this._fastSyncEligible = eligible;
    if (!eligible) return;
    const objects = [];
    const seen = new Set();
    const entriesByObject = new Map();
    const worlds = new Map();
    for (const entry of entries) {
      if (!seen.has(entry.object)) {
        seen.add(entry.object);
        objects.push(entry.object);
        entriesByObject.set(entry.object, []);
        worlds.set(entry.object, new Float32Array(entry.world));
      }
      entriesByObject.get(entry.object).push(entry);
    }
    this._fastSyncObjects = entries.map((entry) => entry.object);
    this._fastSyncMaterials = entries.map((entry) => entry.material);
    this._fastSyncGeometries = entries.map((entry) => entry.geometry);
    this._fastSyncObjectGeometries =
      entries.map((entry) => entry.object.geometry);
    this._fastSyncVisibility =
      entries.map((entry) => entry.object.visible);
    this._fastSyncMaterialSignatures =
      entries.map((entry) => materialFastSignature(entry.material));
    this._fastSyncLights = [...(frame.lights ?? [])];
    this._fastSyncLightSignatures = this._fastSyncLights.map((light) =>
      numericPropertyHash([
        light.color?.r,
        light.color?.g,
        light.color?.b,
        light.intensity,
        light.distance,
        light.decay,
        light.power,
        light.visible === false ? 0 : 1,
        light.target?.position?.x,
        light.target?.position?.y,
        light.target?.position?.z,
        light.shadow?.radius,
        light.shadow?.bias,
      ])
    );
    this._fastSyncEnvironment = {
      environment: scene.environment ?? null,
      background: scene.background ?? null,
      externalSignature: [
        externalEnvironmentSignature(scene.environment),
        externalEnvironmentSignature(scene.background),
      ].join('|'),
      environmentIntensity: finite(scene.environmentIntensity, 1),
      backgroundIntensity: finite(scene.backgroundIntensity, 1),
      colorSignature: numericPropertyHash([
        scene.background?.isColor === true ? scene.background.r : undefined,
        scene.background?.isColor === true ? scene.background.g : undefined,
        scene.background?.isColor === true ? scene.background.b : undefined,
        scene.environmentRotation?.x,
        scene.environmentRotation?.y,
        scene.environmentRotation?.z,
      ]),
      skySignature: (() => {
        const skyObject = this._flatSceneObjects.find(
          (object) =>
            object?.visible !== false && isThreeSkyObject(object),
        );
        return skyObject
          ? extractThreeSkyParameters(skyObject)?.signature ?? ''
          : '';
      })(),
      lightWorlds: this._fastSyncLights.map((light) =>
        matrixElements(light.matrixWorld)
      ),
      lightTargetWorlds: this._fastSyncLights.map((light) =>
        matrixElements(light.target?.matrixWorld)
      ),
      objects,
      entriesByObject,
      worlds,
    };
  }

  sync(scene, camera) {
    const syncStarted = performance.now();
    this._flushPendingGeometryUploads();
    this._textureUploader?.flushPendingUploads?.();
    scene?.updateMatrixWorld?.(true);
    camera?.updateMatrixWorld?.(true);
    const width = Math.max(1, Math.trunc(scene?._casimirWidth ?? 1280));
    const height = Math.max(1, Math.trunc(scene?._casimirHeight ?? 720));
    const cameraDialect = this._dialectExtractor.extractCamera(camera);
    const directChildren = Array.isArray(scene?.children) ? scene.children : [];
    let structureSignature = this._flatSceneObjects.length;
    for (const object of this._flatSceneObjects) {
      structureSignature = Math.imul(
        structureSignature ^
          (Number(object?.children?.length) || 0) ^
          (object?.visible === false ? 1 : 0),
        16777619,
      );
    }
    structureSignature = Math.imul(
      structureSignature ^
        (Number(camera?.children?.length) || 0) ^
        (camera ? 0x9e3779b9 : 0),
      16777619,
    );
    if (scene !== this._flatScene ||
        camera !== this._flatSceneCamera ||
        structureSignature !== this._flatSceneSignature ||
        this._flatSceneObjects.length === 0) {
      const flattened = [];
      const flattenedSet = new Set();
      const append = (object) => {
        if (!object || flattenedSet.has(object)) return;
        flattenedSet.add(object);
        flattened.push(object);
      };
      if (typeof scene?.traverse === 'function') {
        scene.traverse(append);
      } else {
        const flatten = (object) => {
          if (!object) return;
          append(object);
          if (Array.isArray(object.children)) {
            object.children.forEach(flatten);
          }
        };
        directChildren.forEach(flatten);
      }
      if (Array.isArray(camera?.children)) {
        const appendCameraSubtree = (object) => {
          if (!object) return;
          append(object);
          for (const child of object.children ?? []) {
            appendCameraSubtree(child);
          }
        };
        for (const child of camera.children) appendCameraSubtree(child);
      }
      this._flatScene = scene;
      this._flatSceneCamera = camera;
      this._flatSceneObjects = flattened;
      structureSignature = flattened.length;
      for (const object of flattened) {
        structureSignature = Math.imul(
          structureSignature ^
            (Number(object?.children?.length) || 0) ^
            (object?.visible === false ? 1 : 0),
          16777619,
        );
      }
      this._flatSceneSignature = structureSignature;
    }
    const fastFrame = this._tryFastSync(
      scene,
      camera,
      Math.max(1, Math.trunc(scene?._casimirWidth ?? 1280)),
      Math.max(1, Math.trunc(scene?._casimirHeight ?? 720)),
    );
    if (fastFrame) return fastFrame;
    this._transformOnlyFallbacks++;
    const staticAssets = directChildren.filter(
      (object) => object?.visible !== false && object?.isCasimirMeshletAsset,
    );
    const staticAssetWorld = staticAssets.length === 1
      ? matrixElements(staticAssets[0].matrixWorld)
      : null;
    const staticAssetChanged = staticAssetWorld !== null &&
      (this._staticAssetWorld === null ||
       !matrixEqual(staticAssetWorld, this._staticAssetWorld));
    if (staticAssets.length === 1 &&
        directChildren.length === 1 &&
        !staticAssetChanged &&
        !staticAssets[0].assetDirty &&
        this._lastFrame?.meshletAsset === staticAssets[0]) {
      const currentCamera = cameraFrame(
        camera,
        width,
        height,
        this._frameIndex++,
        this._jitterEnabled,
        this._previousUnjitteredViewProj,
      );
      currentCamera.prevStandardGlProjMatrix =
        this._previousStandardGlProjMatrix ??
        currentCamera.standardGlProjMatrix;
      currentCamera.prevViewProj = currentCamera.prevUnjitteredViewProj;
      this._previousViewProj = new Float32Array(currentCamera.viewProj);
      this._previousUnjitteredViewProj =
        new Float32Array(currentCamera.unjitteredViewProj);
      this._previousStandardGlProjMatrix =
        new Float32Array(currentCamera.standardGlProjMatrix);
      const frame = {
        ...this._lastFrame,
        cameraState: currentCamera,
        frameIndex: this._frameIndex,
      };
      this._lastFrame = frame;
      return frame;
    }

    const dynamicObjects = [];
    const lights = [];
    const ambientLights = [];
    const hemisphereLights = [];
    const lightProbes = [];
    const clippingGroups = [];
    const entries = [];
    const alphaParticles = [];
    const additiveParticles = [];
    const lineSegments = [];
    const gpuParticleSystems = [];
    const batchUpdates = [];
    let spriteCount = 0;
    let activeSkyObject = null;
    const activeDynamicObjects = new Set();
    const lodExcludedObjects = new WeakSet();
    const previousTrackingKeys = new Set(
      (this._lastFrame?.entries ?? []).map((entry) => entry.trackingKey),
    );
    const addEntry = ({
      object,
      geometry,
      material,
      world,
      inverseTranspose = null,
      groupIndex = -1,
      sourceInstanceIndex = -1,
      instanceColor = 0xffffffff,
    }) => {
      if (material?.visible === false) return;
      if (material?.isShadowMaterial === true ||
          isShadowOnlyMaterial(material)) {
        // Raster Layer 1 has no shadow map. Emitting ShadowMaterial as an
        // opaque G-Buffer slab would replace the scene background with black.
        return;
      }
      if (!geometry || !material) {
        this._unsupportedFeature(
          !material ? 'Material' : 'Geometry',
          !material
            ? 'Visible renderable item has no material'
            : 'Visible renderable item has no packable meshlet geometry',
          {
            objectType: objectFeatureType(object),
            materialType: materialFeatureType(material),
          },
        );
        return;
      }
      const materialType = materialFeatureType(material);
      const customShader = extractThreeShaderProgram(material, {
        expandOnBeforeCompile: false,
      });
      const customNodeMaterial = hasCustomNodeMaterial(material);
      if (customNodeMaterial ||
          (material.isNodeMaterial !== true && customShader.detected)) {
        // Custom materials are recorded by the reflection-driven custom
        // forward pass. They intentionally contribute no meshlet table entry.
        return;
      }
      if (!TIER_A_MATERIALS.has(materialType)) {
        this._unsupportedFeature(
          materialType || 'UnknownMaterial',
          `Material ${materialType || '(unknown)'} requires the H7 hybrid compositor`,
          {
            objectType: objectFeatureType(object),
            materialType,
          },
        );
        return;
      }
      const trackingKey = this._memberKey(
        object,
        groupIndex,
        sourceInstanceIndex,
      );
      const previous = this._previousMemberMatrix(object, trackingKey);
      const wasPresent = previousTrackingKeys.has(trackingKey);
      const changed = !previous || !wasPresent || !matrixEqual(previous, world);
      const prevModelMatrix = !changed && wasPresent
        ? world
        : previous && wasPresent
          ? new Float32Array(previous)
          : new Float32Array(world);
      const skinned = isSkinnedObject(object);
      const morphTarget = isMorphObject(object);
      const skin = skinned ? this._skinObject(object, geometry) : null;
      if (skinned && !skin) {
        throw new Error(
          'SkinnedMesh requires skinIndex, skinWeight, skeleton, and valid boneMatrices',
        );
      }
      const morph = morphTarget ? this._morphObject(object, geometry) : null;
      if (morphTarget && !morph) {
        throw new Error(
          'Morph mesh requires position targets and valid morphTargetInfluences',
        );
      }
      const deformed = skinned || !!morph;
      const bounds = object.geometry.boundingBox;
      const aabbMin = bounds?.min
        ? [finite(bounds.min.x), finite(bounds.min.y), finite(bounds.min.z), 0]
        : [-1, -1, -1, 0];
      const aabbMax = bounds?.max
        ? [finite(bounds.max.x), finite(bounds.max.y), finite(bounds.max.z), 0]
        : [1, 1, 1, 0];
      const stencilState = stencilStateFor(object, material);
      const entry = {
        object,
        geometry,
        trackingKey,
        instanceIndex: entries.length,
        sourceInstanceIndex,
        materialGroupIndex: groupIndex,
        isMaterialGroup: groupIndex >= 0,
        instanceColor,
        world,
        prevModelMatrix,
        inverseTranspose: inverseTranspose ||
          transposeColumnMajor(invertColumnMajor(world), true),
        material,
        materialIndex: this._material(material),
        ...stencilState,
        stencilState,
        aabbMin,
        aabbMax,
        changed,
        isSkinnedMesh: skinned,
        isMorphTargetMesh: morphTarget,
        isDeformedMesh: deformed,
        morphTargetInfluencesActive: morph?.active === true,
        instanceFlags:
          explicitInstanceFlags(object, material) |
          (material.depthTest === false &&
           material.colorWrite !== false &&
           material.stencilWrite !== true
            ? INSTANCE_FLAG.DEPTH_TEST_DISABLED
            : 0) |
          (deformed ? INSTANCE_FLAG.DYNAMIC_RECEIVER : 0),
        skin,
        morph,
      };
      entries.push(entry);
      if (!activeDynamicObjects.has(object)) {
        activeDynamicObjects.add(object);
        dynamicObjects.push(object);
      }
      return entry;
    };
    const rememberDynamic = (object) => {
      if (activeDynamicObjects.has(object)) return;
      activeDynamicObjects.add(object);
      dynamicObjects.push(object);
    };
    const materialColor4 = (material, color = material?.color) => {
      const rgb = colorTriplet(color);
      return [
        rgb[0],
        rgb[1],
        rgb[2],
        Math.max(0, Math.min(1, finite(material?.opacity, 1))),
      ];
    };
    const particleTextureSrv = (material) =>
      this._textureUploader.resolveColorTexture(material?.map)?.srv ?? 0;
    const pushParticle = (material, record) => {
      const additive = finite(material?.blending) === 2;
      const target = additive
        ? additiveParticles
        : alphaParticles;
      target.push({
        ...record,
        flags: record.flags | (additive ? 8 : 0),
      });
    };
    const collectPoints = (object) => {
      const position = object.geometry?.attributes?.position;
      if (!position?.array || position.count <= 0) return;
      const material = Array.isArray(object.material)
        ? object.material[0]
        : object.material;
      if (!material) return;
      const world = matrixElements(object.matrixWorld);
      const worldScale = Math.max(
        Math.hypot(world[0], world[1], world[2]),
        Math.hypot(world[4], world[5], world[6]),
        Math.hypot(world[8], world[9], world[10]),
      );
      const materialColor = materialColor4(material);
      const colorAttribute = object.geometry.attributes.color;
      const sizeAttribute = object.geometry.attributes.size;
      const materialSize = Math.max(0.0001, finite(material.size, 1));
      const textureSrv = particleTextureSrv(material);
      const sizeAttenuation = material.sizeAttenuation !== false;
      const depthTest = material.depthTest !== false;
      const softFadeRange = Math.max(
        0.001,
        finite(material.userData?.casimirSoftParticleRange, 0.45),
      );
      const itemSize = Math.max(1, Math.trunc(position.itemSize || 3));
      for (let index = 0; index < position.count; index++) {
        const source = index * itemSize;
        const point = transformPoint(
          world,
          finite(position.array[source]),
          finite(position.array[source + 1]),
          finite(position.array[source + 2]),
        );
        const rawSize = sizeAttribute?.array
          ? finite(sizeAttribute.array[index], materialSize)
          : materialSize;
        const size = sizeAttenuation
          ? Math.max(0.0001, rawSize * worldScale)
          : Math.max(0.25, rawSize);
        const color = attributeColor(colorAttribute, index, materialColor);
        pushParticle(material, {
          position: point,
          sizeX: size,
          sizeY: size,
          rotation: 0,
          color: [
            color[0] * materialColor[0],
            color[1] * materialColor[1],
            color[2] * materialColor[2],
            color[3] * materialColor[3],
          ],
          textureSrv,
          flags:
            (textureSrv ? 1 : 0) |
            (sizeAttenuation ? 2 : 0) |
            (depthTest ? 4 : 0),
          softFadeRange,
        });
      }
      rememberDynamic(object);
    };
    const collectSprite = (object) => {
      const material = Array.isArray(object.material)
        ? object.material[0]
        : object.material;
      if (!material) return;
      const world = matrixElements(object.matrixWorld);
      const textureSrv = particleTextureSrv(material);
      const color = materialColor4(material);
      pushParticle(material, {
        position: [world[12], world[13], world[14]],
        sizeX: Math.max(
          0.0001,
          Math.hypot(world[0], world[1], world[2]),
        ),
        sizeY: Math.max(
          0.0001,
          Math.hypot(world[4], world[5], world[6]),
        ),
        rotation: finite(material.rotation),
        color,
        textureSrv,
        flags:
          (textureSrv ? 1 : 0) |
          2 |
          (material.depthTest !== false ? 4 : 0),
        softFadeRange: Math.max(
          0.001,
          finite(material.userData?.casimirSoftParticleRange, 0.35),
        ),
      });
      spriteCount++;
      rememberDynamic(object);
    };
    const collectLine = (object) => {
      const position = object.geometry?.attributes?.position;
      if (!position?.array || position.count < 2) return;
      const material = Array.isArray(object.material)
        ? object.material[0]
        : object.material;
      if (!material) return;
      const world = matrixElements(object.matrixWorld);
      const itemSize = Math.max(1, Math.trunc(position.itemSize || 3));
      const points = [];
      for (let index = 0; index < position.count; index++) {
        const source = index * itemSize;
        points.push(transformPoint(
          world,
          finite(position.array[source]),
          finite(position.array[source + 1]),
          finite(position.array[source + 2]),
        ));
      }
      const materialColor = materialColor4(material);
      const colorAttribute = object.geometry.attributes.color;
      const width = Math.max(0.5, finite(material.linewidth, 1.75));
      const pushLine = (start, end) => {
        lineSegments.push({
          p0: points[start],
          p1: points[end],
          width,
          color0: attributeColor(colorAttribute, start, materialColor),
          color1: attributeColor(colorAttribute, end, materialColor),
          flags: material.depthTest !== false ? 1 : 0,
        });
      };
      if (object.isLineSegments === true) {
        for (let index = 0; index + 1 < points.length; index += 2) {
          pushLine(index, index + 1);
        }
      } else {
        for (let index = 0; index + 1 < points.length; index++) {
          pushLine(index, index + 1);
        }
        if (object.isLineLoop === true && points.length > 2) {
          pushLine(points.length - 1, 0);
        }
      }
      rememberDynamic(object);
    };
    const isHierarchyVisible = (object) => {
      for (let cursor = object; cursor; cursor = cursor.parent) {
        if (cursor.visible === false) return false;
      }
      return true;
    };
    const collect = (object) => {
      if (!object || !isHierarchyVisible(object)) return;
      const tracedMaterial = Array.isArray(object.material)
        ? object.material[0] : object.material;
      const traceClip = Array.isArray(tracedMaterial?.clippingPlanes) &&
        tracedMaterial.clippingPlanes.length > 0;
      if (traceClip) {
        this._lastClipCollectTrace = {
          objectType: object.type,
          instanced: object.isInstancedMesh === true,
          stage: 'hierarchy-visible',
        };
      }
      if (lodExcludedObjects.has(object)) return;
      if (object.isCasimirMeshletAsset) return;
      if (isThreeSkyObject(object)) {
        activeSkyObject ??= object;
        return;
      }
      if (object.isLOD === true) {
        let selectedLevel = typeof object.getCurrentLevel === 'function'
          ? Math.trunc(Number(object.getCurrentLevel()))
          : -1;
        const levels = Array.isArray(object.levels) ? object.levels : [];
        if (selectedLevel < 0) {
          const cameraPosition = new Float32Array(3);
          const cameraWorld = matrixElements(camera?.matrixWorld);
          cameraPosition.set([
            cameraWorld[12],
            cameraWorld[13],
            cameraWorld[14],
          ]);
          const world = matrixElements(object.matrixWorld);
          const dx = world[12] - cameraPosition[0];
          const dy = world[13] - cameraPosition[1];
          const dz = world[14] - cameraPosition[2];
          const distance = Math.hypot(dx, dy, dz);
          selectedLevel = 0;
          for (let level = 0; level < levels.length; level++) {
            if (distance >= finite(levels[level]?.distance, Infinity)) {
              selectedLevel = level;
            }
          }
        }
        selectedLevel = Math.max(0, Math.min(
          Math.max(0, object.children.length - 1),
          selectedLevel,
        ));
        const excludeSubtree = (root) => {
          if (!root) return;
          lodExcludedObjects.add(root);
          for (const child of root.children ?? []) excludeSubtree(child);
        };
        for (let index = 0; index < object.children.length; index++) {
          if (index !== selectedLevel) excludeSubtree(object.children[index]);
        }
        rememberDynamic(object);
        return;
      }
      if (object.isClippingGroup === true ||
          object.type === 'ClippingGroup') {
        if (Array.isArray(object.clippingPlanes) &&
            object.clippingPlanes.length > 0) {
          clippingGroups.push(object);
        }
        return;
      }
      if (isRenderableObject(object)) {
        const objectType = objectFeatureType(object);
        if (!TIER_A_NODES.has(objectType)) {
          this._unsupportedFeature(
            objectType,
            `Renderable object ${objectType} requires the H7 hybrid compositor`,
            { objectType },
          );
          return;
        }
        if (traceClip) this._lastClipCollectTrace.stage = 'tier-a';
      }
      if (object.isCasimirGpuParticleSystem === true) {
        if (object._ensureGpu?.(this.gpu, this._textureUploader)) {
          gpuParticleSystems.push(object);
          this._gpuParticleSystems.add(object);
          rememberDynamic(object);
        }
        return;
      }
      if (object.isLight) {
        if (object.isAmbientLight) ambientLights.push(object);
        else if (object.isHemisphereLight) hemisphereLights.push(object);
        else if (object.isLightProbe === true) lightProbes.push(object);
        else lights.push(object);
        dynamicObjects.push(object);
        return;
      }
      if (object.isPoints === true && object.geometry) {
        if (object.material?.visible !== false) collectPoints(object);
        return;
      }
      if (object.isSprite === true) {
        if (object.material?.visible !== false) collectSprite(object);
        return;
      }
      if (object.isLine === true && object.geometry) {
        if (object.material?.visible !== false) collectLine(object);
        return;
      }
      if ((!object.isMesh && object.isSkinnedMesh !== true) ||
          !object.geometry) return;
      if (traceClip) this._lastClipCollectTrace.stage = 'mesh';
      if (object.isBatchedMesh === true &&
          typeof object.getMatrixAt === 'function') {
        this._collectBatchedMeshEntries(
          object,
          addEntry,
          batchUpdates,
          entries,
        );
        rememberDynamic(object);
        return;
      }
      const isCustomMaterialForGbuffer = (mat) => {
        if (!mat) return false;
        if (hasCustomNodeMaterial(mat)) return true;
        if (mat.isNodeMaterial === true) return false;
        if (mat.isShaderMaterial === true || mat.isRawShaderMaterial === true) {
          return true;
        }
        const onBefore = mat.onBeforeCompile;
        const unwrapped = onBefore?.__casimirOriginalOnBeforeCompile ?? onBefore;
        const proto = mat.constructor?.prototype?.onBeforeCompile;
        return typeof unwrapped === 'function' && unwrapped !== proto &&
          !/^\s*(?:function\s*\w*\s*\([^)]*\)|(?:\([^)]*\)|[A-Za-z_$]\w*)\s*=>)\s*\{\s*\}\s*$/.test(
            String(unwrapped));
      };
      const materialArray = Array.isArray(object.material)
        ? object.material
        : null;
      if (!materialArray && isCustomMaterialForGbuffer(object.material)) {
        return;
      }
      if (materialArray && materialArray.every((m) => isCustomMaterialForGbuffer(m))) {
        return;
      }
      const groups = materialArray &&
        Array.isArray(object.geometry.groups) &&
        object.geometry.groups.length > 0
        ? object.geometry.groups
        : null;
      const baseGeometry = groups ? null : this._geometry(object.geometry, object);
      if (!groups && !baseGeometry) {
        this._unsupportedFeature(
          'Geometry',
          'Visible mesh geometry could not be packed',
          {
            objectType: objectFeatureType(object),
            materialType: materialFeatureType(
              materialArray?.[0] ?? object.material,
            ),
          },
        );
        return;
      }
      if (traceClip) this._lastClipCollectTrace.stage = 'geometry';
      const objectWorld = matrixElements(object.matrixWorld);
      const isInstanced = object.isInstancedMesh === true &&
        !!object.instanceMatrix?.array;
      const instanceCount = isInstanced
        ? Math.min(
          Math.max(0, Math.trunc(finite(object.count))),
          Math.max(
            0,
            Math.trunc(
              Number(object.instanceMatrix.count) ||
              object.instanceMatrix.array.length / 16,
            ),
          ),
        )
        : 1;
      const instanceMatrices = isInstanced
        ? object.instanceMatrix.array
        : null;
      const instanceCacheKey = isInstanced
        ? [
          numericTransformHash(objectWorld, this._objectId(object)),
          Number(object.instanceMatrix.version) || 0,
          instanceCount,
          geometryRevisionKey(object.geometry),
          groups?.length || 0,
        ].join(':')
        : '';
      const cachedInstances = isInstanced
        ? this._instanceObjectCache.get(object)
        : null;
      const structuralMaterial = materialArray?.[0] ?? object.material;
      const mutableClipping = Array.isArray(
        structuralMaterial?.clippingPlanes,
      ) && structuralMaterial.clippingPlanes.length > 0;
      if (isInstanced &&
          !mutableClipping &&
          cachedInstances?.entries?.length &&
          cachedInstances.lastObjectWorld &&
          matrixEqual(cachedInstances.lastObjectWorld, objectWorld) &&
          cachedInstances.instanceCount === instanceCount &&
          cachedInstances.geometry === baseGeometry &&
          cachedInstances.material === structuralMaterial &&
          cachedInstances.groupCount === (groups?.length || 0)) {
        const matrixVersion = Number(object.instanceMatrix.version) || 0;
        const colorVersion = Number(object.instanceColor?.version) || 0;
        const updateColors =
          cachedInstances.lastInstanceColorVersion !== colorVersion;
        const skipMatrixMath =
          cachedInstances.lastInstanceMatrixVersion === matrixVersion &&
          cachedInstances.instanceMatricesConverged === true;
        const world = skipMatrixMath
          ? null
          : (this._instanceWorldScratch ??= new Float32Array(16));
        let matricesConverged = true;
        for (const entry of cachedInstances.entries) {
          const sourceIndex = Math.max(
            0,
            Number(entry.sourceInstanceIndex) || 0,
          );
          if (!skipMatrixMath) {
            multiplyColumnMajorInto(
              world,
              0,
              objectWorld,
              0,
              instanceMatrices,
              sourceIndex * 16,
            );
            const changed = !matrixEqual(entry.world, world);
            if (changed) {
              matricesConverged = false;
              entry.prevModelMatrix.set(entry.world);
              const linearUnchanged =
                entry.world[0] === world[0] &&
                entry.world[1] === world[1] &&
                entry.world[2] === world[2] &&
                entry.world[4] === world[4] &&
                entry.world[5] === world[5] &&
                entry.world[6] === world[6] &&
                entry.world[8] === world[8] &&
                entry.world[9] === world[9] &&
                entry.world[10] === world[10];
              entry.world.set(world);
              entry.changed = true;
              if (!linearUnchanged) {
                entry.inverseTranspose.set(
                  transposeColumnMajor(
                    invertColumnMajor(entry.world),
                    true,
                  ),
                );
              }
            } else {
              entry.changed = false;
              if (!matrixEqual(entry.prevModelMatrix, entry.world)) {
                entry.prevModelMatrix.set(entry.world);
              }
            }
          } else {
            entry.changed = false;
          }
          if (updateColors) {
            entry.instanceColor = encodeInstanceColor(
              object.instanceColor,
              sourceIndex,
            );
          }
          entry.instanceIndex = entries.length;
          entry.materialIndex = this._material(entry.material);
          entries.push(entry);
        }
        cachedInstances.lastInstanceMatrixVersion = matrixVersion;
        cachedInstances.lastInstanceColorVersion = colorVersion;
        cachedInstances.colorVersion = colorVersion;
        if (!skipMatrixMath) {
          cachedInstances.instanceMatricesConverged = matricesConverged;
        }
        cachedInstances.lastObjectWorld.set(objectWorld);
        cachedInstances.objectWorld.set(objectWorld);
        rememberDynamic(object);
        return;
      }
      if (cachedInstances?.key === instanceCacheKey &&
          !mutableClipping &&
          cachedInstances.items?.length) {
        for (const cached of cachedInstances.items) {
          addEntry({
            ...cached,
            instanceColor: encodeInstanceColor(
              object.instanceColor,
              cached.sourceInstanceIndex,
            ),
          });
        }
        return;
      }
      const entryStart = entries.length;
      const preparedInstances = [];
      for (let sourceInstanceIndex = 0;
           sourceInstanceIndex < instanceCount;
           sourceInstanceIndex++) {
        const world = isInstanced
          ? multiplyColumnMajor(
            objectWorld,
            matrixElements(
              instanceMatrices.subarray
                ? instanceMatrices.subarray(
                  sourceInstanceIndex * 16,
                  sourceInstanceIndex * 16 + 16,
                )
                : instanceMatrices.slice(
                  sourceInstanceIndex * 16,
                  sourceInstanceIndex * 16 + 16,
                ),
            ),
          )
          : new Float32Array(objectWorld);
        const instanceColor = isInstanced
          ? encodeInstanceColor(object.instanceColor, sourceInstanceIndex)
          : 0xffffffff;
        const inverseTranspose =
          transposeColumnMajor(invertColumnMajor(world), true);
        if (groups) {
          for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
            const group = groups[groupIndex];
            const materialIndex = Math.max(
              0,
              Math.trunc(finite(group?.materialIndex)),
            );
            const material = materialArray[materialIndex];
            const geometry = this._groupGeometry(
              object.geometry,
              group,
              groupIndex,
              object,
            );
            addEntry({
              object,
              geometry,
              material,
              world,
              inverseTranspose,
              groupIndex,
              sourceInstanceIndex: isInstanced ? sourceInstanceIndex : -1,
              instanceColor,
            });
            preparedInstances.push({
              object,
              geometry,
              material,
              world,
              inverseTranspose,
              groupIndex,
              sourceInstanceIndex: isInstanced ? sourceInstanceIndex : -1,
            });
          }
        } else {
          addEntry({
            object,
            geometry: baseGeometry,
            material: materialArray?.[0] ?? object.material,
            world,
            inverseTranspose,
            sourceInstanceIndex: isInstanced ? sourceInstanceIndex : -1,
            instanceColor,
          });
          preparedInstances.push({
            object,
            geometry: baseGeometry,
            material: materialArray?.[0] ?? object.material,
            world,
            inverseTranspose,
            sourceInstanceIndex: isInstanced ? sourceInstanceIndex : -1,
          });
        }
      }
      if (isInstanced) {
        this._instanceObjectCache.set(object, {
          key: instanceCacheKey,
          items: preparedInstances,
          entries: entries.slice(entryStart),
          objectWorld: new Float32Array(objectWorld),
          lastObjectWorld: new Float32Array(objectWorld),
          lastInstanceMatrixVersion:
            Number(object.instanceMatrix.version) || 0,
          lastInstanceColorVersion:
            Number(object.instanceColor?.version) || 0,
          instanceMatricesConverged: false,
          instanceCount,
          geometry: baseGeometry,
          material: structuralMaterial,
          groupCount: groups?.length || 0,
          colorVersion: Number(object.instanceColor?.version) || 0,
        });
      }
      if (traceClip) {
        this._lastClipCollectTrace.stage = 'entries';
        this._lastClipCollectTrace.entryCount = entries.length;
      }
    };
    const collectStarted = performance.now();
    for (const object of this._flatSceneObjects) {
      collect(object);
    }
    this._syncPhaseMs.collect = performance.now() - collectStarted;
    const ambientColor = [0, 0, 0];
    for (const light of ambientLights) {
      const color = colorTriplet(light.color);
      const intensity = Math.max(0, finite(light.intensity, 1)) *
        Math.max(0, finite(this.legacyLightCompensation, 1));
      for (let component = 0; component < 3; component++) {
        ambientColor[component] += color[component] * intensity;
      }
    }
    for (const probe of lightProbes) {
      const sh = Array.isArray(probe.sh) ? probe.sh : [];
      const dc = sh[0];
      const intensity = Math.max(0, finite(probe.intensity, 1));
      for (let component = 0; component < 3; component++) {
        const value = component === 0
          ? finite(dc?.r)
          : component === 1
            ? finite(dc?.g)
            : finite(dc?.b);
        ambientColor[component] += Math.max(0, value) * intensity;
      }
    }
    const hemiSkyColor = [0, 0, 0];
    const hemiGroundColor = [0, 0, 0];
    let hemiIntensity = 0;
    for (const light of hemisphereLights) {
      const intensity = Math.max(0, finite(light.intensity, 1)) *
        Math.max(0, finite(this.legacyLightCompensation, 1));
      const sky = colorTriplet(light.color);
      const ground = colorTriplet(light.groundColor, [0.1, 0.1, 0.1]);
      hemiIntensity += intensity;
      for (let component = 0; component < 3; component++) {
        hemiSkyColor[component] += sky[component] * intensity;
        hemiGroundColor[component] += ground[component] * intensity;
      }
    }
    if (hemiIntensity > 1e-8) {
      for (let component = 0; component < 3; component++) {
        hemiSkyColor[component] /= hemiIntensity;
        hemiGroundColor[component] /= hemiIntensity;
      }
    }
    const fog = scene?.fog;
    const background = scene?.background?.isColor === true
      ? scene.background
      : null;
    const backgroundTexture = scene?.background?.isTexture === true
      ? scene.background
      : null;
    const sky = activeSkyObject
      ? extractThreeSkyParameters(activeSkyObject)
      : null;
    const authoredEnvironmentTexture =
      scene?.environment?.isTexture === true ? scene.environment : null;
    const pmremEnvironment = scene?.__casimirPmremEnvironment;
    const environmentTexture =
      pmremEnvironment?.isTexture === true &&
      pmremEnvironment.sourceTexture === authoredEnvironmentTexture
        ? pmremEnvironment
        : authoredEnvironmentTexture;
    const backgroundUpload = this._textureUploader.resolveEnvironmentTexture(
      backgroundTexture,
    );
    const environmentUpload = this._textureUploader.resolveEnvironmentTexture(
      environmentTexture,
    );
    const environment = {
      ambientColor,
      ambientLightCount: ambientLights.length + lightProbes.length,
      lightProbeCount: lightProbes.length,
      clippingPlaneCount: 0,
      clippingPlanes: [],
      hemiSkyColor,
      hemiGroundColor,
      hemiIntensity,
      hemisphereLightCount: hemisphereLights.length,
      backgroundColor: background ? colorTriplet(background) : null,
      backgroundConfigured: !!background || !!backgroundTexture || !!sky,
      sky,
      bgMapSrv: backgroundUpload?.srv ?? 0,
      envMapSrv: environmentUpload?.srv ?? 0,
      bgMapIsCube: backgroundUpload?.isCube === true,
      envMapIsCube: environmentUpload?.isCube === true,
      bgMapCubeXFlip: backgroundUpload?.cubeXFlip === true,
      envMapCubeXFlip: environmentUpload?.cubeXFlip === true,
      environmentPmremTableSrv:
        Number(environmentUpload?.pmremTableSrv) >>> 0,
      environmentPmremFlags:
        Number(environmentUpload?.pmremFlags) >>> 0,
      environmentPmremVersion:
        Number(environmentUpload?.pmremVersion) >>> 0,
      backgroundExternalSignature:
        externalEnvironmentSignature(backgroundTexture),
      environmentExternalSignature:
        externalEnvironmentSignature(environmentTexture),
      bgIntensity: Math.max(0, finite(scene?.backgroundIntensity, 1)),
      envIntensity: Math.max(0, finite(scene?.environmentIntensity, 1)),
      envMapActive: !!environmentUpload,
      bgMapActive: !!backgroundUpload,
      fog: fog
        ? {
          mode: fog.isFogExp2 === true ? 2 : fog.isFog === true ? 1 : 0,
          color: colorTriplet(fog.color),
          density: Math.max(0, finite(fog.density)),
          near: Math.max(0, finite(fog.near)),
          far: Math.max(0, finite(fog.far)),
        }
        : null,
    };
    const tablesStarted = performance.now();
    const nativeAsActive =
      this._isNativeAsActive(entries.length) === true;
    const requiresLegacyDrawTable =
      camera?.isCubeCamera === true ||
      entries.some((entry) => entry.stencilWrite === true);
    const tableState = this._writeTables(
      entries,
      lights,
      environment,
      {
        alpha: alphaParticles,
        additive: additiveParticles,
        spriteCount,
        gpuParticleSystems,
      },
      lineSegments,
      {
        rebuildLegacyDrawTable:
          !nativeAsActive || requiresLegacyDrawTable,
      },
    );
    if (tableState) tableState.batchUpdates = batchUpdates;
    this._syncPhaseMs.tables = performance.now() - tablesStarted;
    const cameraStarted = performance.now();
    const cameraType = camera?.isCubeCamera === true
      ? 'CubeCamera'
      : camera?.isArrayCamera === true
        ? 'ArrayCamera'
        : camera?.isOrthographicCamera === true
          ? 'OrthographicCamera'
          : camera?.isPerspectiveCamera === true
            ? 'PerspectiveCamera'
            : String(camera?.type || 'UnknownCamera');
    if (!TIER_A_CAMERAS.has(cameraType)) {
      this._unsupportedFeature(
        cameraType,
        `Camera ${cameraType} requires the H7 hybrid compositor`,
        { objectType: cameraType },
      );
    }
    const currentCamera = cameraFrame(
      camera,
      width,
      height,
      this._frameIndex++,
      this._jitterEnabled,
      this._previousUnjitteredViewProj,
    );
    currentCamera.dialect = cameraDialect;
    this._syncPhaseMs.camera = performance.now() - cameraStarted;
    this._syncPhaseMs.total = performance.now() - syncStarted;
    currentCamera.prevStandardGlProjMatrix =
      this._previousStandardGlProjMatrix ??
      currentCamera.standardGlProjMatrix;
    currentCamera.prevViewProj = currentCamera.prevUnjitteredViewProj;
    this._previousViewProj = new Float32Array(currentCamera.viewProj);
    this._previousUnjitteredViewProj =
      new Float32Array(currentCamera.unjitteredViewProj);
    this._previousStandardGlProjMatrix =
      new Float32Array(currentCamera.standardGlProjMatrix);
    if (staticAssets.length === 1) {
      staticAssets[0].assetDirty = false;
      staticAssets[0].staticVersion++;
    }
    const frame = {
      staticAssets,
      meshletAsset: staticAssets.length === 1 ? staticAssets[0] : null,
      dynamicObjects,
      entries,
      lights,
      environment,
      lightCount: lights.length,
      lightProbeCount: lightProbes.length,
      clippingGroupCount: clippingGroups.length,
      instanceCount: entries.length,
      instancedInstanceCount: entries.filter(
        (entry) => entry.sourceInstanceIndex >= 0,
      ).length,
      materialGroupInstanceCount: entries.filter(
        (entry) => entry.isMaterialGroup,
      ).length,
      transparentInstanceCount:
        tableState?.transparentInstanceCount ?? 0,
      hasStencilMaterials: tableState?.hasStencilMaterials === true,
      stencilPassEntries: tableState?.stencilPassEntries ?? [],
      surfaceDecalCount: tableState?.surfaceDecalCount ?? 0,
      wireframeInstanceCount: tableState?.wireframeInstanceCount ?? 0,
      noDepthInstanceCount: tableState?.noDepthInstanceCount ?? 0,
      alphaCutoutInstanceCount:
        tableState?.alphaCutoutInstanceCount ?? 0,
      unlitInstanceCount: tableState?.unlitInstanceCount ?? 0,
      physicalMaterialCount: tableState?.physicalMaterialCount ?? 0,
      uvTransformMaterialCount:
        tableState?.uvTransformMaterialCount ?? 0,
      vertexColorEnabled: tableState?.vertexColorEnabled === true,
      envMapActive: environment.envMapActive === true,
      bgMapActive: environment.bgMapActive === true,
      envMapIsCube: environment.envMapIsCube === true,
      bgMapIsCube: environment.bgMapIsCube === true,
      legacyLightsCompensated:
        Math.abs(this.legacyLightCompensation - 1) > 1e-8,
      textureUploads: this._textureUploader.stats.uploads,
      textureCacheHits: this._textureUploader.stats.cacheHits,
      texturePendingSources: this._textureUploader.stats.pendingSources,
      environmentMaterialPendingCount:
        tableState?.environmentMaterialPendingCount ?? 0,
      compressedUploads: this._textureUploader.stats.compressedUploads,
      cTranscodedUploads:
        this._textureUploader.stats.cTranscodedUploads,
      textureInPlaceUpdates: this._textureUploader.stats.inPlaceUpdates,
      ownedAutoTextureCount: this._textureUploader.ownedAutoTextureCount,
      particleCount: tableState?.particleCount ?? 0,
      alphaParticleCount: tableState?.alphaParticleCount ?? 0,
      additiveParticleCount: tableState?.additiveParticleCount ?? 0,
      spriteCount: tableState?.spriteCount ?? 0,
      lineSegmentCount: tableState?.lineSegmentCount ?? 0,
      lineDepthCount: tableState?.lineDepthCount ?? 0,
      lineNoDepthCount: tableState?.lineNoDepthCount ?? 0,
      batchedMeshCount: batchUpdates.length,
      batchedMeshGpuInstanceCount: batchUpdates.reduce(
        (sum, update) => sum + update.count,
        0,
      ),
      gpuParticleSystemCount:
        tableState?.gpuParticleSystemCount ?? 0,
      gpuParticleCount: tableState?.gpuParticleCount ?? 0,
      skinnedMeshCount: tableState?.skinnedMeshCount ?? 0,
      morphMeshCount: tableState?.morphMeshCount ?? 0,
      deformedMeshCount: tableState?.deformedMeshCount ?? 0,
      deformedVertexSlotCount:
        tableState?.deformedVertexSlotCount ?? 0,
      deformedBlasCount: tableState?.deformedBlasCount ?? 0,
      morphActiveMeshCount: tableState?.morphActiveMeshCount ?? 0,
      morphInfluenceUploads: tableState?.morphInfluenceUploads ?? 0,
      morphIdleSkips: tableState?.morphIdleSkips ?? 0,
      skinningDispatches: tableState?.skinningDispatches ?? [],
      tlasUpdate: tableState?.tlasUpdate ?? null,
      tlasSignature: tableState?.tlasUpdate?.signature ?? '',
      blasUpdateEnabledGeometryCount:
        tableState?.blasUpdateEnabledGeometryCount ?? 0,
      tableState,
      cameraState: currentCamera,
      frameIndex: this._frameIndex,
      nativeSynced: !!tableState,
      syncPhaseMs: { ...this._syncPhaseMs },
    };
    if (staticAssetWorld !== null) {
      this._staticAssetWorld = new Float32Array(staticAssetWorld);
    }
    this._lastFrame = frame;
    this._cacheFastSyncState(scene, frame);
    return frame;
  }

  invalidateEnvironmentSync() {
    this._fastSyncEligible = false;
    this._fastSyncEnvironment = null;
    this._lastFrame = null;
  }

  commitFrame() {
    const entries = this._lastFrame?.entries ?? [];
    const activeKeys = new Set(entries.map((entry) => entry.trackingKey));
    for (const entry of entries) {
      this._rememberMemberMatrix(
        entry.object,
        entry.trackingKey,
        entry.world,
      );
    }
    const activeObjects = new Set(entries.map((entry) => entry.object));
    for (const object of activeObjects) {
      const transforms = this._memberTransforms.get(object);
      if (!transforms) continue;
      for (const key of transforms.keys()) {
        if (!activeKeys.has(key)) transforms.delete(key);
      }
    }
    if (this._lastFrame?.tlasSignature) {
      this._rtTlasSignature = this._lastFrame.tlasSignature;
    }
    if (this._lastFrame?.skinningDispatches?.length) {
      const deferredSecondaryBuffer =
        this._combinedGeometry?.waitingForSecondaryBuffer === true;
      if (!deferredSecondaryBuffer) {
        this._skinParity ^= 1;
      } else {
        this._combinedGeometry.waitingForSecondaryBuffer = false;
      }
      if (this._combinedGeometry?.deformedVertexBuffers) {
        this._combinedGeometry.dynamicHistoryInitialized = true;
      }
    }
  }

  resetTemporalHistory() {
    this._previousViewProj = null;
    this._previousUnjitteredViewProj = null;
    this._previousStandardGlProjMatrix = null;
    this._staticAssetWorld = null;
    this._memberTransforms = new WeakMap();
    this._fastSyncEligible = false;
    this._fastSyncEnvironment = null;
    this._fastSyncScene = null;
    this._fastSyncObjects = [];
    this._lastFrame = null;
    if (this._combinedGeometry) {
      this._combinedGeometry.dynamicHistoryInitialized = false;
    }
  }

  buildCameraState(camera, width, height) {
    return cameraFrame(
      camera,
      Math.max(1, Math.trunc(Number(width) || 1)),
      Math.max(1, Math.trunc(Number(height) || 1)),
      this._frameIndex,
      false,
      null,
    );
  }

  dispose() {
    this._textureUploader.dispose();
    const seen = new Set();
    for (const resource of this._resources) {
      if (!resource || seen.has(resource.handle)) continue;
      seen.add(resource.handle);
      try {
        this.gpu?.destroy?.(resource);
      } catch (error) {
        console.warn(
          '[Casimir/fallback] scene bridge resource teardown failed',
          { resource, error },
        );
      }
    }
    this._resources.length = 0;
    this._deformedBlasCache.clear();
    this._deformedBlasResources.clear();
    this._staticBlasGeometries.clear();
    this._particleAlphaBuffer = null;
    this._particleAdditiveBuffer = null;
    this._lineBuffer = null;
    this._particleAlphaCapacity = 0;
    this._particleAdditiveCapacity = 0;
    this._lineCapacity = 0;
    this._particleAlphaWriteSnapshot = null;
    this._particleAdditiveWriteSnapshot = null;
    this._lineWriteSnapshot = null;
    this._materialExtBuffer = null;
    this._materialExtCapacity = 0;
    this._materialExtSrv = 0;
    this._materialExtWriteSnapshot = null;
    this._localClipPlanesBuffer = null;
    this._localClipPlanesCapacity = 0;
    this._localClipPlanesSrv = 0;
    this._localClipPlanesWriteSnapshot = null;
    this._combinedGeometry = null;
    this._combinedGeometryResources = [];
    this._pendingGeometryUploads = [];
    for (const system of this._gpuParticleSystems) {
      system.dispose?.();
    }
    this._gpuParticleSystems.clear();
    this._lastFrame = null;
  }
}

export { INSTANCE_STRIDE, LIGHT_STRIDE, MATERIAL_STRIDE };
