// Shared renderer constants, lookup tables, and allocation-free utilities.

export function redactHostPaths(value) {
  return String(value ?? '').replace(
    /(?:(?<![A-Za-z0-9])[A-Za-z]:[\\/]|\\\\|(?<![A-Za-z0-9])\/(?:Users|home)\/)[^\r\n\t"'<>|)\]},;]*/g,
    (match) => '<redacted-path>' + (/[.,;:]+$/.exec(match)?.[0] || ''),
  );
}

export const DEBUG_VIEWS = Object.freeze({
  final: 0,
  albedo: 1,
  normal: 2,
  roughness: 3,
  depth: 4,
  motion: 5,
  meshlet: 6,
  direct: 7,
  gi: 8,
  reflections: 9,
  indirect: 10,
  environmentAmbient: 11,
  giIndirect: 12,
});

export const RENDER_MODES = Object.freeze({ pbr: 0, whitebox: 1 });
export const RENDER_FLAG_PRESERVE_COLOR = 128;
export const ENHANCE_TIERS = new Set(['baseline_d3d12', 'enhanced']);
export const LAYER2_DEFAULTS = Object.freeze({
  dxrReflections: false,
  dxrShadows: false,
  restirGi: false,
  rtao: false,
  volumetric: false,
  extraBloom: false,
  superResolution: false,
  dlssRr: false,
});
export const LAYER2_FLAG = Object.freeze({
  rtao: 1 << 0,
  restirGi: 1 << 1,
  dxrReflections: 1 << 2,
  dxrShadows: 1 << 3,
  volumetric: 1 << 4,
  extraBloom: 1 << 5,
  superResolution: 1 << 6,
  dlssRr: 1 << 7,
});
export const DIAGNOSTICS_VERSION = 1;
export const DIAGNOSTICS_HISTORY_LIMIT = 100;
export const ZERO_INDIRECT_ARGS = new Uint32Array([0, 1, 1, 0]);
export const MAX_VISIBLE_ARGS_CAPACITY = 262_144;
export const CUBE_FACE_COUNT = 6;
export const CUBE_FACE_MASK_ALL = (1 << CUBE_FACE_COUNT) - 1;

export function transformColumnMajorPoint(matrix, x, y, z) {
  return [
    matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
    matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
    matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
  ];
}

export function maxWorldScale(matrix) {
  return Math.max(
    Math.hypot(matrix[0], matrix[1], matrix[2]),
    Math.hypot(matrix[4], matrix[5], matrix[6]),
    Math.hypot(matrix[8], matrix[9], matrix[10]),
  );
}

export function extractReversedZFrustumPlanes(viewProjection) {
  const row = (index) => [
    Number(viewProjection[index] || 0),
    Number(viewProjection[4 + index] || 0),
    Number(viewProjection[8 + index] || 0),
    Number(viewProjection[12 + index] || 0),
  ];
  const r0 = row(0);
  const r1 = row(1);
  const r2 = row(2);
  const r3 = row(3);
  const combine = (left, right, leftScale, rightScale) =>
    left.map((value, index) =>
      leftScale * value + rightScale * right[index]);
  return [
    combine(r3, r0, 1, 1),
    combine(r3, r0, 1, -1),
    combine(r3, r1, 1, 1),
    combine(r3, r1, 1, -1),
    combine(r3, r2, 0, 1),
    combine(r3, r2, 1, -1),
  ];
}

export function sphereIntersectsPlanes(center, radius, planes) {
  for (const plane of planes) {
    const normalLength = Math.hypot(plane[0], plane[1], plane[2]);
    const distance =
      plane[0] * center[0] +
      plane[1] * center[1] +
      plane[2] * center[2] +
      plane[3];
    if (distance < -radius * normalLength) return false;
  }
  return true;
}

export function normalizeEnhanceTier(value) {
  return ENHANCE_TIERS.has(value) ? value : 'baseline_d3d12';
}

export function normalizeLayer2(value = {}) {
  const source = value && typeof value === 'object' ? value : {};
  return Object.freeze(Object.fromEntries(
    Object.entries(LAYER2_DEFAULTS).map(([key, fallback]) => [
      key,
      typeof source[key] === 'boolean' ? source[key] : fallback,
    ]),
  ));
}

export function layer2Bits(layer2) {
  let bits = 0;
  for (const [key, bit] of Object.entries(LAYER2_FLAG)) {
    if (layer2?.[key] === true) bits |= bit;
  }
  return bits >>> 0;
}

export const DIRECT_STATS_MAGIC = 0x44534749;
export const DIRECT_STATS_BINS = 1024;
export const DIRECT_STATS_INSTANCE_BINS = 704;
export const DIRECT_MATERIAL_STATS_COUNT = 6;
export const DIRECT_MATERIAL_STATS_STRIDE_WORDS = 17;
export const DIRECT_MATERIAL_ROUGHNESS_BINS = 256;
export const DIRECT_MATERIAL_NDV_BINS = 256;
export const DIRECT_MATERIAL_ALBEDO_BINS = 64;
export const DIRECT_MATERIAL_COLOR_BINS = 64;
export const DIRECT_MATERIAL_STATS_OFFSET =
  196 + (DIRECT_STATS_BINS + DIRECT_STATS_INSTANCE_BINS) * 4;
export const DIRECT_MATERIAL_ROUGHNESS_OFFSET =
  DIRECT_MATERIAL_STATS_OFFSET +
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_STATS_STRIDE_WORDS * 4;
export const DIRECT_MATERIAL_NDV_OFFSET =
  DIRECT_MATERIAL_ROUGHNESS_OFFSET +
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_ROUGHNESS_BINS * 4;
export const DIRECT_MATERIAL_ALBEDO_OFFSET =
  DIRECT_MATERIAL_NDV_OFFSET +
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_NDV_BINS * 4;
export const DIRECT_MATERIAL_COLOR_OFFSET =
  DIRECT_MATERIAL_ALBEDO_OFFSET +
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_ALBEDO_BINS * 4;
export const DIRECT_MATERIAL_STATS_BYTES =
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_STATS_STRIDE_WORDS * 4 +
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_ROUGHNESS_BINS * 4 +
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_NDV_BINS * 4 +
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_ALBEDO_BINS * 4 +
  DIRECT_MATERIAL_STATS_COUNT * DIRECT_MATERIAL_COLOR_BINS * 4;
export const DIRECT_PAIR_OFFSET =
  DIRECT_MATERIAL_STATS_OFFSET + DIRECT_MATERIAL_STATS_BYTES;
export const DIRECT_PAIR_COUNT = 20;
export const DIRECT_PAIR_HALF_WORDS = 84;
export const DIRECT_PAIR_WORDS = DIRECT_PAIR_HALF_WORDS * 2;
export const DIRECT_PAIR_NORMAL_DOT_OFFSET =
  DIRECT_PAIR_OFFSET + 4 + DIRECT_PAIR_COUNT * DIRECT_PAIR_WORDS * 4;
export const DIRECT_EDGE_STATS_OFFSET =
  DIRECT_PAIR_NORMAL_DOT_OFFSET + DIRECT_PAIR_COUNT * 4;
export const DIRECT_NDV_STATS_OFFSET = DIRECT_EDGE_STATS_OFFSET + 6 * 4;
export const DIRECT_NDV_HISTOGRAM_BINS = 256;
export const DIRECT_NDV_HISTOGRAM_OFFSET = DIRECT_NDV_STATS_OFFSET + 6 * 4;
export const DIRECT_PAIR_NORMAL_DIAG_OFFSET =
  DIRECT_NDV_HISTOGRAM_OFFSET + DIRECT_NDV_HISTOGRAM_BINS * 4;
export const DIRECT_PAIR_NORMAL_DIAG_WORDS = 20;
export const DIRECT_PAIR_NORMAL_DIAG_STRIDE = DIRECT_PAIR_NORMAL_DIAG_WORDS * 2 * 4;
export const DIRECT_STATS_BYTE_LENGTH =
  DIRECT_PAIR_NORMAL_DIAG_OFFSET +
  DIRECT_PAIR_COUNT * DIRECT_PAIR_NORMAL_DIAG_STRIDE;

export const FRAME_OFFSET = Object.freeze({
  viewProj: 0,
  invViewProj: 64,
  prevViewProj: 128,
  cameraPos: 192,
  jitterCurr: 208,
  jitterPrev: 216,
  screenSize: 224,
  invScreenSize: 232,
  lightCount: 240,
  instanceCount: 244,
  meshletInstanceCount: 248,
  renderMode: 252,
  debugView: 256,
  exposure: 260,
  lightIntensityScale: 264,
  ambientFill: 268,
  tlasSrv: 272,
  vertexSrv: 276,
  meshletDescSrv: 280,
  meshletVertexSrv: 284,
  meshletTriSrv: 288,
  materialSrv: 292,
  instanceSrv: 296,
  meshletDrawTableSrv: 300,
  lightSrv: 304,
  rt0Srv: 308,
  rt1Srv: 312,
  rt2Srv: 316,
  rt3Srv: 320,
  depthSrv: 324,
  presentFlipY: 328,
  lightingSrv: 332,
  rtInstanceMetaSrv: 336,
  globalIndexSrv: 340,
  restirDiPrevSrv: 344,
  restirDiCurrUav: 348,
  giHistorySrv: 352,
  giHistoryUav: 356,
  reflectionHistorySrv: 360,
  reflectionHistoryUav: 364,
  volumetricSrv: 368,
  postParams: 372,
  exposureEv100: 388,
  gradingLift: 396,
  gradingShadowTint: 408,
  gradingGamma: 420,
  gradingGain: 432,
  gradingParams: 444,
  atmosphereParams: 460,
  cameraNearFar: 476,
  historyWeight: 484,
  frameIndex: 488,
  directHistorySrv: 492,
  directHistoryUav: 496,
  directLightingSrv: 500,
  lightClusterSrv: 504,
  unjitteredViewProj: 512,
  prevUnjitteredViewProj: 576,
  jitterPx: 640,
  standardGlProjMatrix: 648,
  prevStandardGlProjMatrix: 712,
  outputSize: 840,
  volumeSize: 848,
  sourceSize: 856,
  bloomSrv: 864,
  bloomSize: 872,
  invUnjitteredViewProj: 880,
  dustParams: 944,
  secondaryVertexSrv: 960,
  secondaryMaterialSrv: 964,
  secondaryInstanceSrv: 968,
  secondaryGlobalIndexSrv: 972,
  staticTlasSrv: 976,
  previousVertexSrv: 980,
  deformedVertexOffsetSrv: 984,
  ambientColor: 992,
  hemiSkyColor: 1004,
  hemiGroundColor: 1016,
  hemiIntensity: 1028,
  backgroundColor: 1040,
  environmentFlags: 1052,
  fogColor: 1056,
  fogParams: 1068,
  instanceColorSrv: 1088,
  bloomKnee: 1092,
  bloomRadius: 1096,
  bloomFlags: 1100,
  materialExtSrv: 1104,
  vertexColorSrv: 1108,
  envMapSrv: 1112,
  bgMapSrv: 1116,
  envIntensity: 1120,
  bgIntensity: 1124,
  renderFlags: 1128,
  toneMapping: 1132,
  outputColorSpace: 1136,
  outputAlpha: 1140,
  environmentPmremTableSrv: 1144,
  environmentPmremFlags: 1148,
  clippingPlaneCount: 1152,
  clippingPlanes: 1156,
  dfgLutSrv: 1252,
  layer2Flags: 1256,
  skySunTurbidity: 1260,
  skyRayleighMie: 1276,
  skyUpDirectional: 1292,
  skyMieColorShowSun: 1308,
  skyMieAlbedoAbsorptionScale: 1324,
  skyAbsorptionColor: 1340,
  localClipPlanesSrv: 1356,
  tileRect: 1360,
  geometryLodSrv: 1376,
  lodScale: 1380,
  lodThreshold: 1384,
  lodFlags: 1388,
  bgBlurriness: 1392,
  backgroundPmremTableSrv: 1396,
});
export const FRAME_UNIFORM_BYTES = 2048;
export const FRAME_UNIFORM_SLOT_COUNT = 75;
export const ARRAY_CAMERA_FRAME_SLOT_BASE = 7;
export const ARRAY_CAMERA_MAX = 64;

export const LIGHT_CLUSTER_DIMENSIONS = Object.freeze([16, 9, 24]);
export const LIGHT_CLUSTER_STRIDE = 81;
export const UPSCALER_QUALITY_SCALE = Object.freeze({
  native: 1.0,
  quality: 0.67,
  balanced: 0.58,
  performance: 0.5,
});
export const UPSCALER_QUALITY_VALUES = Object.freeze([
  'auto',
  'native',
  'quality',
  'balanced',
  'performance',
]);

export function handleOf(value) {
  return Number(value?.handle ?? value ?? 0) >>> 0;
}

export function getElements(value) {
  if (!value) return null;
  if (value.elements) return value.elements;
  if (typeof value.length === 'number') return value;
  return null;
}
