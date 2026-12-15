import type {
  CasimirGpuAdapterInfo,
  CasimirNativeGpuDevice,
  CasimirTextureResource,
} from '../gpu/index.js';
import type {
  CasimirPhysics as AtomicCasimirPhysics,
  CasimirPhysicsBodyDesc as AtomicBodyDesc,
  CasimirPhysicsBodyId,
  CasimirPhysicsCharacterDesc,
  CasimirPhysicsCharacterId,
  CasimirPhysicsCharacterState,
  CasimirPhysicsConstraintDesc,
  CasimirPhysicsConstraintId,
  CasimirPhysicsContactEvent,
  CasimirPhysicsRaycastScratch,
  CasimirPhysicsShapeCastDesc,
  CasimirPhysicsShapeCastHit,
  CasimirPhysicsShapeDesc,
  CasimirPhysicsShapeId,
  CasimirPhysicsQuat,
  CasimirPhysicsVec3,
  CasimirPhysicsWorldId,
} from '../jolt-physics/index.js';
import type { CasimirRuntimeHealth } from '../sdk/index.js';

export type { CasimirRuntimeHealth } from '../sdk/index.js';
export {
  CasimirHLSLMaterial,
  CasimirNodeMaterial,
  NativeMaterialBridge,
} from './materials/index.js';
export type {
  CasimirHLSLMaterialOptions,
  CasimirNodeMaterialCompiledHLSL,
  CasimirNodeMaterialCompiledWGSL,
  CasimirNodeMaterialOptions,
  HLSLUniformDeclaration,
  HLSLUniformLayout,
  HLSLUniformSlot,
  HLSLUniformType,
  HLSLUniformValue,
  NativeMaterialBridgeOptions,
  NativeMaterialDrawContext,
  NativeMaterialDrawDescriptor,
} from './materials/index.js';
export * from './tsl/index.js';

export interface ShaderTranspilerSecurityOptions {
  validateSyntaxAndTypes?: true;
  enforceRobustBoundsClamping?: true;
  rejectUnsafeExtensions?: boolean;
  maxSourceBytes?: number;
  maxLoopDepth?: number;
}

export interface ShaderTranspilerProgram {
  material?: object;
  materialKind: 'ShaderMaterial' | 'RawShaderMaterial' | 'ComputeNode';
  sourceLang: 'glsl-es-300' | 'wgsl';
  stage: 'vertex' | 'fragment' | 'compute';
  entryPoint: string;
  source: string;
  uniforms: readonly {
    name: string;
    kind: string;
    arrayLength: number;
    texture: boolean;
  }[];
  sourceBytes: number;
}

export interface ShaderTranspilerDiagnostic {
  ok: boolean;
  status: string;
  backendUsed: string;
  cacheHit: boolean;
  boundsClamped: boolean;
  sourceSha256?: string;
  cacheKey?: string;
  elapsedUs: number;
  message: string;
}

export interface ShaderTranspilerResult {
  ok: boolean;
  shader: ReturnType<CasimirNativeGpuDevice['createShaderModule']> | null;
  frontendCacheHit?: boolean;
  fallback?: 'browser-renderer';
  diagnostics: ShaderTranspilerDiagnostic;
}

export interface ShaderTranspilerMaterialResult {
  ok: boolean;
  programs: readonly ShaderTranspilerResult[];
  diagnostics: readonly string[];
}

export const SHADER_TRANSPILER_SECURITY: Readonly<{
  validateSyntaxAndTypes: true;
  enforceRobustBoundsClamping: true;
  rejectUnsafeExtensions: true;
  maxSourceBytes: 262144;
  maxLoopDepth: 32;
}>;

export function normalizeShaderSecurityOptions(
  options?: ShaderTranspilerSecurityOptions,
): Readonly<ShaderTranspilerSecurityOptions & { errors: readonly string[] }>;

export function extractThreeShaderProgram(
  material: object,
  options?: {
    expandOnBeforeCompile?: boolean;
    renderer?: object | null;
  },
): Readonly<{
  detected: boolean;
  programs: readonly ShaderTranspilerProgram[];
  diagnostics: readonly string[];
}>;

export class ShaderTranspilerBridge {
  constructor(
    gpuDevice: CasimirNativeGpuDevice,
    options?: { renderer?: object | null },
  );
  readonly diagnostics: readonly ShaderTranspilerDiagnostic[];
  submit(program: ShaderTranspilerProgram): Promise<ShaderTranspilerResult>;
  submitMaterial(
    material: object,
    options?: {
      expandOnBeforeCompile?: boolean;
      renderer?: object | null;
    },
  ): Promise<ShaderTranspilerMaterialResult>;
  getMaterialPrograms(material: object): ShaderTranspilerMaterialResult | null;
}

export function createShaderTranspilerBridge(
  gpuDevice: CasimirNativeGpuDevice,
  options?: { renderer?: object | null },
): ShaderTranspilerBridge;

export declare function publishRuntimeHealth(
  patch?: Partial<CasimirRuntimeHealth>,
): CasimirRuntimeHealth;
export declare function getRuntimeHealth(): CasimirRuntimeHealth;

export type {
  CasimirPhysicsBodyId,
  CasimirPhysicsCharacterDesc,
  CasimirPhysicsCharacterId,
  CasimirPhysicsCharacterState,
  CasimirPhysicsConstraintDesc,
  CasimirPhysicsConstraintId,
  CasimirPhysicsContactEvent,
  CasimirPhysicsRaycastScratch,
  CasimirPhysicsShapeCastDesc,
  CasimirPhysicsShapeCastHit,
  CasimirPhysicsShapeDesc,
  CasimirPhysicsShapeId,
  CasimirPhysicsQuat,
  CasimirPhysicsVec3,
  CasimirPhysicsWorldId,
} from '../jolt-physics/index.js';

export type CasimirPhysicsBodyDesc = AtomicBodyDesc;

export interface Vec2Like {
  x: number;
  y: number;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface ColorLike {
  r: number;
  g: number;
  b: number;
}

export interface MatrixElementsLike {
  elements: ArrayLike<number>;
}

export interface ThreeCameraLike {
  fov?: number;
  near?: number;
  far?: number;
  aspect?: number;
  position?: Vec3Like;
  matrixWorld?: MatrixElementsLike;
  matrixWorldInverse?: MatrixElementsLike;
  projectionMatrix?: MatrixElementsLike;
  projectionMatrixInverse?: MatrixElementsLike;
  updateMatrixWorld?: (force?: boolean) => void;
}

export interface ThreeLightLike {
  isLight: true;
  isDirectionalLight?: boolean;
  isPointLight?: boolean;
  isRectAreaLight?: boolean;
  visible?: boolean;
  position?: Vec3Like;
  color?: ColorLike;
  intensity?: number;
  radius?: number;
  width?: number;
  height?: number;
  distance?: number;
  angle?: number;
  luminousIntensity?: number;
  sourceRadius?: number;
  iesProfile?: string;
  iesLobe?: 'none' | 'vertical-bicone' | 'downward' | 'symmetric' | number;
  volumetricScatter?: number;
  isSpotLight?: boolean;
  isIesLight?: boolean;
  target?: { position?: Vec3Like };
}

export interface ThreeMaterialLike {
  color?: ColorLike;
  emissive?: ColorLike;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
  opacity?: number;
  alphaTest?: number;
  side?: number;
  transparent?: boolean;
  vertexColors?: boolean;
  isMeshBasicMaterial?: boolean;
  isMeshLambertMaterial?: boolean;
  isMeshPhongMaterial?: boolean;
  isMeshPhysicalMaterial?: boolean;
  shininess?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  transmission?: number;
  ior?: number;
  blending?: number;
  size?: number;
  sizeAttenuation?: boolean;
  depthTest?: boolean;
  linewidth?: number;
  rotation?: number;
  map?: ThreeTextureLike | null;
  normalMap?: ThreeTextureLike | null;
  roughnessMap?: ThreeTextureLike | null;
  metalnessMap?: ThreeTextureLike | null;
  aoMap?: ThreeTextureLike | null;
  emissiveMap?: ThreeTextureLike | null;
  casimirMaterial?: {
    flags?: number;
  };
  casimirTextures?: {
    flags?: number;
  };
  casimirInstanceFlags?: number;
  casimir?: CasimirDeclarativeMaterialOptions & CasimirDeclarativeInstanceOptions;
  userData?: {
    casimirInstanceFlags?: number;
    casimir?: CasimirDeclarativeMaterialOptions & CasimirDeclarativeInstanceOptions;
  };
}

export interface ThreeTextureLike {
  version?: number;
  needsUpdate?: boolean;
  flipY?: boolean;
  image?: unknown;
  source?: { data?: unknown };
  colorSpace?: string;
  encoding?: number;
  type?: number;
  normalized?: boolean;
  isCanvasTexture?: boolean;
  repeat?: Vec2Like;
  offset?: Vec2Like;
  center?: Vec2Like;
  rotation?: number;
}

export interface ThreeBufferAttributeLike {
  array: ArrayLike<number>;
  count: number;
  itemSize?: number;
}

export interface ThreeGeometryLike {
  attributes: {
    position?: ThreeBufferAttributeLike;
    normal?: ThreeBufferAttributeLike;
    uv?: ThreeBufferAttributeLike;
    color?: ThreeBufferAttributeLike;
    size?: ThreeBufferAttributeLike;
    skinIndex?: ThreeBufferAttributeLike;
    skinWeight?: ThreeBufferAttributeLike;
  };
  morphAttributes?: {
    position?: readonly ThreeBufferAttributeLike[];
    normal?: readonly ThreeBufferAttributeLike[];
  };
  morphTargetsRelative?: boolean;
  index?: { array: ArrayLike<number> } | null;
  groups?: readonly {
    start: number;
    count: number;
    materialIndex?: number;
  }[];
}

export interface ThreeSkeletonLike {
  boneMatrices: ArrayLike<number>;
  update?: () => void;
}

export interface ThreeMeshLike {
  isMesh?: true;
  isSkinnedMesh?: boolean;
  visible?: boolean;
  geometry?: ThreeGeometryLike;
  material?: ThreeMaterialLike | readonly ThreeMaterialLike[];
  matrixWorld?: MatrixElementsLike;
  skeleton?: ThreeSkeletonLike;
  morphTargetInfluences?: ArrayLike<number>;
  bindMatrix?: MatrixElementsLike;
  bindMatrixInverse?: MatrixElementsLike;
  isInstancedMesh?: boolean;
  instanceMatrix?: { array: ArrayLike<number> };
  instanceColor?: ThreeBufferAttributeLike | null;
  count?: number;
  casimirInstanceFlags?: number;
  userData?: {
    casimirInstanceFlags?: number;
  };
}

export const MATERIAL_FLAG: Readonly<{
  SHADER_SHIFT: number;
  ALPHA_SHIFT: number;
  DOUBLE_SIDED: number;
  NORMAL_GREEN_FLIP: number;
  NORMAL_MAP_SHIFT: number;
  METALLIC_AO_SHIFT: number;
  HAS_BASE_COLOR: number;
  HAS_EMISSIVE: number;
  INVERT_METALLIC_ALPHA: number;
  NORMAL_X_FLIP: number;
  METALLIC_ALPHA_SSS: number;
  DIFFUSE_WRAP: number;
  SUBSURFACE_TINT: number;
  UNLIT: number;
  HAS_VERTEX_COLORS: number;
}>;

export const EXT_FLAG: Readonly<{
  HAS_UV_TRANSFORM: number;
  UNLIT: number;
  HAS_VERTEX_COLORS: number;
  CLEARCOAT: number;
  TRANSMISSION: number;
  PHYSICAL: number;
  LAMBERT: number;
  PHONG: number;
}>;

export const INSTANCE_FLAG: Readonly<{
  DYNAMIC_RECEIVER: number;
  DISABLE_DYNAMIC_SELF_SHADOW: number;
  UNLIT: number;
}>;

export const GBUFFER_FEATURE: Readonly<{
  DYNAMIC_RECEIVER: number;
  DIFFUSE_WRAP: number;
  SUBSURFACE_TINT: number;
  DISABLE_DYNAMIC_SELF_SHADOW: number;
}>;

export function encodeGBufferFeatureFlags(
  instanceFlags?: number,
  materialFlags?: number,
): number;

export interface ThreeSceneLike {
  children?: readonly ThreeObjectLike[];
  traverse?: (callback: (object: ThreeObjectLike) => void) => void;
  updateMatrixWorld?: (force?: boolean) => void;
  background?: { isColor?: boolean; r: number; g: number; b: number } | null;
  fog?: {
    isFog?: boolean;
    isFogExp2?: boolean;
    color?: ColorLike;
    near?: number;
    far?: number;
    density?: number;
  } | null;
  environment?: ThreeTextureLike | null;
  environmentIntensity?: number;
  backgroundIntensity?: number;
}

export interface ThreeObjectLike {
  visible?: boolean;
  isMesh?: boolean;
  isLight?: boolean;
  isCasimirMeshletAsset?: boolean;
  matrixWorld?: MatrixElementsLike | ArrayLike<number>;
  isPoints?: boolean;
  isSprite?: boolean;
  isLine?: boolean;
  isLineSegments?: boolean;
  isLineLoop?: boolean;
  isCasimirGpuParticleSystem?: boolean;
  casimir?: CasimirDeclarativeInstanceOptions;
  userData?: {
    casimir?: CasimirDeclarativeInstanceOptions;
  };
}

export interface CasimirGpuParticleOptions {
  maxParticles?: number;
  blending?: 'additive' | 'alpha';
  gravity?: readonly [number, number, number];
  drag?: number;
  turbulence?: number;
  emitRadius?: number;
  speedMin?: number;
  speedMax?: number;
  lifetimeMin?: number;
  lifetimeMax?: number;
  sizeStart?: number;
  sizeEnd?: number;
  colorStart?: readonly [number, number, number, number];
  colorEnd?: readonly [number, number, number, number];
  map?: ThreeTextureLike | null;
  depthCollision?: boolean;
  restitution?: number;
  softFadeRange?: number;
  collisionThickness?: number;
  seed?: number;
  name?: string;
  position?: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  scale?: readonly [number, number, number];
}

export interface CasimirGpuParticleStats {
  particleCount: number;
  cpuBytesUploadedPerFrame: number;
  configUploads: number;
  simDispatches: number;
  initialized: boolean;
  blending: 'additive' | 'alpha';
}

export class CasimirGpuParticleSystem implements ThreeObjectLike {
  constructor(options?: CasimirGpuParticleOptions);
  readonly isObject3D: true;
  readonly isCasimirGpuParticleSystem: true;
  readonly type: 'CasimirGpuParticleSystem';
  name: string;
  visible: boolean;
  parent: ThreeObjectLike | null;
  children: ThreeObjectLike[];
  position: Vec3Like & { set(x?: number, y?: number, z?: number): void };
  rotation: Vec3Like & { set(x?: number, y?: number, z?: number): void };
  scale: Vec3Like & { set(x?: number, y?: number, z?: number): void };
  readonly matrix: MatrixElementsLike;
  readonly matrixWorld: MatrixElementsLike;
  maxParticles: number;
  blending: 'additive' | 'alpha';
  gravity: readonly [number, number, number];
  depthCollision: boolean;
  add(...objects: ThreeObjectLike[]): this;
  remove(...objects: ThreeObjectLike[]): this;
  removeFromParent(): this;
  traverse(callback: (object: ThreeObjectLike) => void): void;
  updateMatrix(): MatrixElementsLike;
  updateMatrixWorld(force?: boolean): MatrixElementsLike;
  setEmitterConfig(options?: Partial<CasimirGpuParticleOptions>): this;
  reset(): this;
  getStats(): CasimirGpuParticleStats;
  dispose(): void;
}

export type ThreeRendererLike = {
  domElement?: RenderCanvasLike | null;
  isNative?: boolean;
  init?: () => Promise<unknown> | void;
  setSize?: (width: number, height: number) => void;
  setPixelRatio?: (ratio: number) => void;
  render?: (scene: ThreeSceneLike, camera: ThreeCameraLike) => unknown;
  dispose?: () => void;
};

export interface CasimirThreeAdapterOptions {
  preset?: string;
}

export interface CasimirCameraSyncOptions {
  spp?: number;
  maxBounces?: number;
  enableSky?: boolean;
  exposure?: number;
}

export interface CasimirSceneSyncOptions extends CasimirCameraSyncOptions {
  rebuild?: boolean;
}

export interface CasimirSceneSyncResult {
  nativeSynced: boolean;
  meshes: number;
  instances: number;
  lights: number;
}

export class CasimirThreeAdapter {
  constructor(options?: CasimirThreeAdapterOptions);
  readonly isNative: boolean;
  getCapabilities(): Record<string, string | number | boolean>;
  enablePreset(name: string): boolean;
  syncCamera(camera: ThreeCameraLike, options?: CasimirCameraSyncOptions): boolean;
  syncScene(
    scene: ThreeSceneLike,
    camera?: ThreeCameraLike,
    options?: CasimirSceneSyncOptions,
  ): CasimirSceneSyncResult;
}

export class CasimirThreePipeline {
  constructor(
    renderer: ThreeRendererLike,
    scene: ThreeSceneLike,
    camera: ThreeCameraLike,
  );
  readonly mode: string;
  readonly isNative: boolean;
  enableHybridGI(options?: {
    ao?: boolean;
    bounceGI?: boolean;
    reflections?: boolean;
    temporal?: boolean;
  }): this;
  enableRayTracedShadows(options?: {
    light?: ThreeLightLike | null;
    softness?: number;
    bias?: number;
    strength?: number;
  }): this;
  enableMegaLights(options?: {
    lights?: readonly ThreeLightLike[] | null;
    ambient?: number;
    exposure?: number;
    bias?: number;
    splitCompare?: boolean;
    splitRatio?: number;
  }): this;
  enableRestirGI(options?: {
    giStrength?: number;
    exposure?: number;
    bias?: number;
    splitCompare?: boolean;
    splitRatio?: number;
  }): this;
  enablePathTracing(options?: {
    bounces?: number;
    spp?: number;
    denoiser?: 'dlss_rr' | 'fsr3';
    exposure?: number;
    enableSky?: boolean;
  }): this;
  update(): boolean;
  disable(): this;
  dispose(): void;
}

export const ChromeUnlimitedThreeAdapter: typeof CasimirThreeAdapter;

export interface CasimirWorldBounds {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
  center: readonly [number, number, number];
  radius: number;
}

export interface CasimirGpuResourceLike {
  readonly handle?: number;
  destroy?: () => boolean;
}

export interface CasimirMeshletAssetDescriptor {
  name?: string;
  meshletCount?: number;
  triangleCount?: number;
  textureCount?: number;
  instanceCount?: number;
  worldBounds?: CasimirWorldBounds | null;
  resources?: CasimirDisposableResourceGroup | null;
}

export interface CasimirDisposableResourceGroup {
  dispose(): void;
}

export class CasimirMeshletAsset implements ThreeObjectLike {
  constructor(descriptor?: CasimirMeshletAssetDescriptor);
  readonly isObject3D: true;
  readonly isCasimirMeshletAsset: true;
  readonly type: 'CasimirMeshletAsset';
  visible: boolean;
  name: string;
  matrix: MatrixElementsLike;
  matrixWorld: MatrixElementsLike;
  meshletCount: number;
  triangleCount: number;
  textureCount: number;
  instanceCount: number;
  allTexturesReady: boolean;
  staticVersion: number;
  worldBounds: CasimirWorldBounds | null;
  resources: CasimirDisposableResourceGroup | null;
  sceneUri?: `casimir-asset://${string}`;
  scene?: Record<string, unknown>;
  stats?: Readonly<DirectStorageLoaderStats>;
  cpuHeaderBytesRead?: number;
  updateMatrixWorld(): MatrixElementsLike;
  dispose(): void;
}

export interface SceneSyncFrame {
  staticAssets: readonly CasimirMeshletAsset[];
  dynamicObjects: readonly ThreeObjectLike[];
  lightCount: number;
  instanceCount?: number;
  instancedInstanceCount?: number;
  materialGroupInstanceCount?: number;
  transparentInstanceCount?: number;
  alphaCutoutInstanceCount?: number;
  particleCount?: number;
  alphaParticleCount?: number;
  additiveParticleCount?: number;
  spriteCount?: number;
  lineSegmentCount?: number;
  vertexColorEnabled?: boolean;
  unlitInstanceCount?: number;
  physicalMaterialCount?: number;
  uvTransformMaterialCount?: number;
  envMapActive?: boolean;
  bgMapActive?: boolean;
  gpuParticleSystemCount?: number;
  gpuParticleCount?: number;
  frameIndex: number;
  camera?: ThreeCameraLike;
  nativeSynced: boolean;
  tableState?: Readonly<Record<string, unknown>> | null;
  cameraState?: Readonly<Record<string, unknown>>;
}

export class SceneSyncBridge {
  constructor(
    gpuDevice?: CasimirNativeGpuDevice | null,
    options?: { jitter?: boolean },
  );
  readonly gpu: CasimirNativeGpuDevice | null;
  sync(scene: ThreeSceneLike, camera?: ThreeCameraLike): SceneSyncFrame;
  commitFrame(): void;
  resetTemporalHistory(): void;
  dispose(): void;
}

export interface DirectStorageProgress {
  phase: 'scene' | 'mesh-pack' | 'texture-pack' | 'materials' | 'blas' | 'complete';
  meshletsLoaded: number;
  texturesLoaded: number;
  textureCount: number;
  mipsLoaded: number;
  mipCount: number;
  cpuHeaderBytesRead: number;
}

export interface DirectStorageLoaderOptions {
  texturesPerBatch?: number;
  maxMipsPerBatch?: number;
  batchYieldMs?: number;
  buildRayTracingBlas?: boolean;
  lightingProfile?: {
    mainLight?: {
      color?: readonly [number, number, number];
      luminousIntensity?: number;
      direction?: readonly [number, number, number];
      sourceRadius?: number;
    };
    lightOverrides?: Readonly<Record<string, {
      color?: readonly [number, number, number];
      intensity?: number;
      range?: number;
      sourceRadius?: number;
      iesLobe?: 'none' | 'vertical-bicone' | 'downward' | 'symmetric' | number;
      volumetricScatter?: number;
    }>>;
  };
  onProgress?: (progress: DirectStorageProgress) => void;
}

export interface DirectStorageLoaderStats {
  cpuHeaderBytesRead: number;
  texturesLoaded: number;
  textureCount: number;
  mipCount: number;
  mipsLoaded: number;
  meshletCount: number;
  triangleCount: number;
  instanceCount: number;
  lightCount: number;
  rangeWarnings: number;
  bufferTransferRequests: number;
  textureTransferRequests: number;
  batchFailures: number;
  firstBatchFailure: DirectStorageBatchFailure | null;
  sceneJsonMs: number;
  meshPackMs: number;
  texturePackMs: number;
  blasTlasMs: number;
  totalLoadMs: number;
}

export interface DirectStorageBatchFailure {
  batch: number;
  range: {
    firstTextureId: number;
    firstMip: number;
    lastTextureId: number;
    lastMip: number;
  } | null;
  seq: number;
  code: string;
  message: string;
}

export class DirectStorageLoader {
  constructor(
    gpuDevice?: CasimirNativeGpuDevice | null,
    options?: DirectStorageLoaderOptions,
  );
  readonly gpu: CasimirNativeGpuDevice | null;
  readonly texturesPerBatch: number;
  readonly maxMipsPerBatch: number;
  readonly buildRayTracingBlas: boolean;
  readonly stats: DirectStorageLoaderStats;
  fetchRange(
    uri: `casimir-asset://${string}`,
    start: number,
    length: number,
  ): Promise<Uint8Array>;
  loadScene(sceneJsonUri: `casimir-asset://${string}`): Promise<CasimirMeshletAsset>;
  static align4(value: number): number;
}

export function isCustomMaterialForGbuffer(material: ThreeMaterialLike | object | null): boolean;

export function validateCasimirAssetUri(
  uri: string,
): `casimir-asset://${string}`;

export type CasimirRenderMode = 'pbr' | 'whitebox';
export type CasimirDebugView =
  | 'final'
  | 'albedo'
  | 'normal'
  | 'roughness'
  | 'depth'
  | 'motion'
  | 'meshlet'
  | 'direct'
  | 'gi'
  | 'reflections'
  | 'indirect'
  | 'environmentAmbient'
  | 'giIndirect';
export type CasimirGiMode = 'auto' | 'custom' | 'engine-auto' | 'off';
export type CasimirConfiguredGiMode = CasimirGiMode | 'pathtrace';
export type CasimirRenderPreset =
  | 'cinematic'
  | 'balanced'
  | 'performance'
  | 'pathtrace'
  | 'native';
export type CasimirResolvedGiMode =
  | 'mode-a-custom'
  | 'mode-b-engine-auto'
  | 'off';

export type CasimirPresentationContext = 'auto' | 'webgpu' | 'webgl2';
export type CasimirPresentationBackend = 'webgpu' | 'webgl2' | 'fallback' | 'none';

export interface RenderCanvasLike {
  width: number;
  height: number;
  clientWidth?: number;
  clientHeight?: number;
  getContext?: (
    contextId: 'webgpu' | 'webgl2' | '2d',
    options?: Record<string, string | number | boolean>,
  ) => object | null;
}

export interface CasimirD3D12RendererOptions {
  canvas?: RenderCanvasLike | null;
  width?: number;
  height?: number;
  alpha?: boolean;
  autoClear?: boolean;
  presentationContext?: CasimirPresentationContext;
  giMode?: CasimirGiMode;
  renderMode?: CasimirRenderMode;
  debugView?: CasimirDebugView;
  useBinaryFastPath?: boolean;
  enableVolumetric?: boolean;
  enablePostProcessing?: boolean;
  enableSurfaceDecals?: boolean;
  enableDlssRayReconstruction?: boolean;
  dlssMode?: 1 | 2 | 3 | 4;
  upscaler?: 'auto' | 'dlss_rr' | 'fsr3' | 'off';
  upscalerQuality?: 'auto' | 'native' | 'quality' | 'balanced' | 'performance';
  frameGeneration?: 'off' | 'auto' | 'dlss_fg' | 'fsr3_fg';
  exposure?: number;
  exposureEv100?: number;
  lightIntensityScale?: number;
  ambientFill?: number;
  autoPmremEnvironment?: boolean;
  autoPmremCubeEnvironment?: boolean;
  adaptiveProfiles?: boolean;
  targetFrameMs?: number;
  profile?: 'A' | 'B' | 'C';
  fallbackRendererFactory?: (canvas: RenderCanvasLike | null) => ThreeRendererLike;
  onWarmupProgress?: (state: CasimirWarmupState) => void;
}

export interface CasimirRendererInfo {
  readonly render: {
    readonly frame: number;
    readonly calls: number;
    readonly triangles: number;
    readonly points: number;
    readonly lines: number;
  };
  readonly memory: {
    readonly geometries: number;
    readonly textures: number;
  };
  readonly programs: null;
}

export interface CasimirRendererCapabilities {
  readonly isWebGL2: false;
  readonly isCasimirD3D12: boolean;
  readonly precision: 'highp';
  readonly logarithmicDepthBuffer: false;
  readonly reverseDepthBuffer: true;
  readonly floatFragmentTextures: true;
  readonly floatVertexTextures: true;
  readonly maxTextures: number;
  readonly maxVertexTextures: number;
  readonly maxTextureSize: number;
  readonly maxCubemapSize: number;
  readonly maxAttributes: number;
  readonly maxSamples: number;
  readonly casimir: {
    readonly isNative: boolean;
    readonly dxr11: boolean;
    readonly pathTracing: boolean;
    readonly meshShaders: boolean;
    readonly bindlessSm66: boolean;
    readonly dlssSr: boolean;
    readonly dlssRR: boolean;
    readonly dlssFrameGeneration: boolean;
    readonly fsr31: boolean;
    readonly fsr31FrameGen: boolean;
    readonly directStorage: boolean;
    readonly nvenc: boolean;
  };
}

export interface CasimirRenderConfiguration {
  preset?: CasimirRenderPreset;
  renderMode?: CasimirRenderMode;
  debugView?: CasimirDebugView;
  gi?: CasimirConfiguredGiMode;
  upscaler?: 'auto' | 'dlss_rr' | 'dlss_sr' | 'fsr3' | 'off';
  upscalerQuality?: 'auto' | 'native' | 'quality' | 'balanced' | 'performance';
  frameGen?: 'off' | 'auto' | 'dlss_fg' | 'fsr3_fg';
  renderProfile?: 'A' | 'B' | 'C';
  toneMapping?: number;
  toneMappingExposure?: number;
  outputColorSpace?: 'srgb' | 'srgb-linear';
  bloom?: CasimirBloomOptions;
  postProcess?: CasimirPostProcessOptions;
  colorGrading?: CasimirColorGradingOptions;
  atmosphere?: CasimirAtmosphereOptions;
}

export interface CasimirDeclarativeMaterialOptions {
  doubleSided?: boolean;
  unlit?: boolean;
  flatShading?: boolean;
  wireframe?: boolean;
  diffuseWrap?: boolean;
  subsurfaceTint?: boolean;
  normalGreenFlip?: boolean;
  normalXFlip?: boolean;
  invertMetallicAlpha?: boolean;
  metallicAlphaSss?: boolean;
  depthTest?: boolean;
}

export interface CasimirDeclarativeInstanceOptions {
  dynamicReceiver?: boolean;
  disableDynamicSelfShadow?: boolean;
  selfShadow?: boolean;
  depthTest?: boolean;
}

export interface CreateCasimirRendererOptions<
  FallbackRenderer = CasimirD3D12Renderer,
> extends CasimirD3D12RendererOptions {
  fallback?: (
    options: CasimirD3D12RendererOptions,
  ) => FallbackRenderer | PromiseLike<FallbackRenderer>;
}

export const CASIMIR_RENDER_PRESETS: Readonly<
  Record<CasimirRenderPreset, Readonly<CasimirRenderConfiguration>>
>;

export function isCasimirNativeRuntime(): boolean;

export function createCasimirRenderer<
  FallbackRenderer = CasimirD3D12Renderer,
>(
  options?: CreateCasimirRendererOptions<FallbackRenderer>,
): Promise<CasimirD3D12Renderer | FallbackRenderer>;

export function applyDeclarativeMaterialFlags(
  material: ThreeMaterialLike,
  baseFlags?: number,
): number;

export function applyDeclarativeInstanceFlags(
  object: ThreeObjectLike,
  material?: ThreeMaterialLike | null,
  baseFlags?: number,
): number;

export type ThreeHijackMode =
  | 'auto'
  | 'force-d3d12'
  | 'track1-only'
  | 'off';

export type ThreeHijackCaptureChannel =
  | 'devtools'
  | 'window-three';

export type ThreeHijackBackend =
  | 'd3d12'
  | 'd3d12-warmup'
  | 'webgl-track1'
  | 'webgl-passthrough'
  | 'webgl-fallback';

export interface ThreeHijackEligibility {
  readonly revision: number;
  readonly inspectedAtFrame: number;
  readonly sceneNodeCount: number;
  readonly supportedObjectCount: number;
  readonly supportedMaterialCount: number;
  readonly customShaderMaterialCount: number;
  readonly customOnBeforeCompileCount: number;
  readonly unknownMaterialCount: number;
}

export interface ThreeHijackRenderError {
  readonly phase: string;
  readonly message: string;
}

export interface ThreeHijackRendererStatus {
  readonly id: number;
  readonly captureChannel: ThreeHijackCaptureChannel;
  readonly activeBackend: ThreeHijackBackend;
  readonly eligibility: ThreeHijackEligibility;
  readonly d3d12Frames: number;
  readonly webglFrames: number;
  readonly renderTargetPassthroughCount: number;
  readonly postProcessBypassCount: number;
  readonly track1CameraSubmitCount: number;
  readonly nativeBudgetAllowed: boolean;
  readonly fallbackReason: string | null;
  readonly renderErrorCount: number;
  readonly errors: readonly ThreeHijackRenderError[];
  readonly stats:
    | CasimirRendererStats
    | Record<string, unknown>
    | null;
}

export interface ThreeHijackStatus {
  readonly installed: boolean;
  readonly mode: ThreeHijackMode;
  readonly options: {
    readonly ignoreOnBeforeCompile: boolean;
    readonly bypassPostProcessing: boolean;
    readonly maxNativeRenderers: number;
    readonly customShaderThreshold: number;
  };
  readonly renderers: readonly ThreeHijackRendererStatus[];
}

export interface ThreeHijackOptions {
  mode?: ThreeHijackMode;
  captureChannels?: readonly ThreeHijackCaptureChannel[];
  customShaderThreshold?: number;
  reinspectEveryFrames?: number;
  ignoreOnBeforeCompile?: boolean;
  bypassPostProcessing?: boolean;
  maxNativeRenderers?: number;
  casimirRendererOptions?: Omit<
    CasimirD3D12RendererOptions,
    'canvas' | 'width' | 'height' | 'presentationContext'
  >;
}

export class ThreeHijackController {
  constructor(options?: ThreeHijackOptions);
  readonly installed: boolean;
  getMode(): ThreeHijackMode;
  setMode(mode: ThreeHijackMode): this;
  setOptions(options: ThreeHijackOptions): this;
  getStatus(): ThreeHijackStatus;
  attachRenderer(
    renderer: ThreeRendererLike,
    captureChannel?: ThreeHijackCaptureChannel,
  ): unknown;
  uninstall(): void;
}

export function installThreeHijack(
  options?: ThreeHijackOptions,
): ThreeHijackController;

export const THREE_HIJACK_MODES: readonly ThreeHijackMode[];
export const THREE_HIJACK_CAPTURE_CHANNELS:
  readonly ThreeHijackCaptureChannel[];

export interface CasimirWarmupState {
  active: boolean;
  phase: 'idle' | 'shaders' | 'pipelines' | 'ready';
  completed: number;
  total: number;
  label: string;
  warmupDurationMs: number | null;
}

export interface CasimirAtmosphereOptions {
  godRayStrength?: number;
  godRaySteps?: number;
  hazeDensity?: number;
  hazeHeightFalloff?: number;
  hazeDistanceFalloff?: number;
  environmentColor?: readonly [number, number, number];
  dustMotes?: {
    enabled?: boolean;
    intensity?: number;
    density?: number;
    size?: number;
    speed?: number;
  };
}

export interface CasimirPostProcessOptions {
  bloomThreshold?: number;
  bloomStrength?: number;
  bloomLevels?: number;
  vignette?: number;
  filmGrain?: number;
  exposure?: number;
  exposureEv100?: number;
}

export interface CasimirBloomOptions {
  enabled?: boolean;
  threshold?: number;
  strength?: number;
  radius?: number;
  knee?: number;
}

export interface CasimirColorGradingOptions {
  lift?: readonly [number, number, number];
  gamma?: readonly [number, number, number];
  gain?: readonly [number, number, number];
  saturation?: number;
  contrast?: number;
  shadowTint?: readonly [number, number, number];
}

export interface CasimirRendererStats {
  isNative: boolean;
  presentationBackend: CasimirPresentationBackend;
  renderMode: CasimirRenderMode;
  debugView: CasimirDebugView | string;
  resolvedGiMode: CasimirResolvedGiMode;
  framesExecuted: number;
  gpuResetGeneration: number;
  gpuResetDetectedCount: number;
  gpuResetRecoveryCount: number;
  errorSeq: number;
  binaryFastPath: boolean;
  submitResult: boolean;
  visibleMeshlets: number;
  skinnedMeshCount: number;
  morphMeshCount: number;
  deformedMeshCount: number;
  deformedVertexSlotCount: number;
  deformedBlasCount: number;
  staticDeformedVertexOffsetSrv: number;
  dynamicDeformedVertexOffsetSrv: number;
  morphActiveMeshCount: number;
  morphInfluenceUploads: number;
  morphIdleSkips: number;
  skinningDispatches: number;
  blasRefits: number;
  blasUpdateEnabledGeometryCount: number;
  dynamicDrawCount: number;
  tlasInstanceCount: number;
  staticTlasInstanceCount: number;
  dynamicTlasMask02Count: number;
  dynamicTlasMaskInvalidCount: number;
  staticTlasMaskFFCount: number;
  dynamicReceiverFlagCount: number;
  renderInstanceCount: number;
  instancedInstanceCount: number;
  materialGroupInstanceCount: number;
  transparentInstanceCount: number;
  alphaCutoutInstanceCount: number;
  textureUploads: number;
  textureCacheHits: number;
  texturePendingSources: number;
  particleCount: number;
  alphaParticleCount: number;
  additiveParticleCount: number;
  spriteCount: number;
  lineSegmentCount: number;
  bloomEnabled: boolean;
  bloomPassMs: number;
  textureInPlaceUpdates: number;
  ownedAutoTextureCount: number;
  vertexColorEnabled: boolean;
  unlitInstanceCount: number;
  physicalMaterialCount: number;
  uvTransformMaterialCount: number;
  envMapActive: boolean;
  bgMapActive: boolean;
  legacyLightsCompensated: boolean;
  gpuParticleSystemCount: number;
  gpuParticleCount: number;
  gpuParticleSimMs: number;
  gpuParticleCpuBytesUploadedPerFrame: number;
  width: number;
  height: number;
  shaderCache: {
    dxilHits: number;
    dxilMisses: number;
    psoHits: number;
    psoMisses: number;
    shaderCacheDir: string;
  };
  warmupState?: CasimirWarmupState;
  adapter?: CasimirGpuAdapterInfo;
  shaderDiag?: {
    ok: boolean;
    warningCount: number;
    message: string;
  };
  shaderDiagnostics?: readonly {
    name: string;
    ok: boolean;
    warningCount: number;
    message: string;
  }[];
  lastError?: {
    seq: number;
    code: string;
    category: string;
    phase: string;
    context: string;
    message: string;
  } | null;
  warmupError?: {
    seq: number;
    code: string;
    phase: string;
    context: string;
    message: string;
  } | null;
  pipelineError?: {
    seq: number;
    code: string;
    phase: string;
    context: string;
    message: string;
  } | null;
  compileModuleHandles?: Readonly<Record<string, number>>;
  pipelineHandles?: Readonly<Record<string, number>>;
  volumetricEnabled?: boolean;
  postProcessingEnabled?: boolean;
  surfaceDecalsEnabled?: boolean;
  dlssRrEnabled?: boolean;
  requestedUpscaler?: 'auto' | 'dlss_rr' | 'fsr3' | 'off';
  upscalerQuality?: 'auto' | 'native' | 'quality' | 'balanced' | 'performance';
  requestedUpscalerQuality?:
    | 'auto'
    | 'native'
    | 'quality'
    | 'balanced'
    | 'performance';
  activeUpscaler?: 'dlss_rr' | 'fsr3' | 'off';
  renderWidth?: number;
  renderHeight?: number;
  outputWidth?: number;
  outputHeight?: number;
  requestedFrameGen?: 'off' | 'auto' | 'dlss_fg' | 'fsr3_fg';
  activeFrameGen?: 'off' | 'dlss_fg' | 'fsr3_fg';
  dlssFgSupported?: boolean;
  fsr3FgSupported?: boolean;
  motionMean?: number;
}

export interface CasimirDeformationMotionDiagnostics {
  status: number;
  requestId: number;
  checkedVertexCount: number;
  nonzeroVertexCount: number;
  nonFiniteVertexCount: number;
  maxMotion?: number;
  nonzeroDeformedVertexCount: number;
}

export interface CasimirOfflineExportOptions {
  width: number;
  height: number;
  outputPath: `casimir-asset://${string}`;
  fps?: number;
  codec?: 'hevc10' | 'h264' | 'av1';
  bitrateMbps?: number;
  warmupFrames?: number;
  audioTracks?: CasimirOfflineAudioTrackOptions[];
  physicsWorld?: CasimirPhysicsWorld | {
    step(dt: number): unknown;
    syncTransforms(): unknown;
  } | null;
  onStep?: (context: CasimirOfflineStepContext) => void;
  /** Show a modal progress overlay when a DOM is available. Defaults to true. */
  showProgressOverlay?: boolean;
  /** Suppress page animation-frame callbacks during export. Defaults to true. */
  pausePageRaf?: boolean;
  /** Heading shown in the progress overlay. */
  overlayTitle?: string;
}

export interface CasimirOfflineAudioTrackOptions {
  uri: `casimir-asset://${string}`;
  startSec?: number;
  volume?: number;
  loop?: boolean;
}

export interface CasimirVisemeWeights {
  jawOpen: number;
  visemeAa: number;
  visemeEe: number;
  visemeOo: number;
  energy: number;
}

export interface CasimirVisemeEnvelope {
  readonly channelNames: readonly (
    'jawOpen' | 'visemeAa' | 'visemeEe' | 'visemeOo' | 'energy'
  )[];
  readonly jawOpen: Float32Array;
  readonly visemeAa: Float32Array;
  readonly visemeEe: Float32Array;
  readonly visemeOo: Float32Array;
  readonly energy: Float32Array;
  readonly sampleRate: number;
  readonly channels: 1 | 2;
  readonly durationSec: number;
  readonly fps: number;
  readonly frameCount: number;
  readonly normalizedGain: number;
}

export interface CasimirVisemeEnvelopeOptions {
  fps?: number;
}

/** Parses PCM/float WAV bytes without Web Audio or platform decoders. */
export function buildVisemeEnvelopeFromWav(
  wav: ArrayBuffer | ArrayBufferView,
  options?: CasimirVisemeEnvelopeOptions,
): CasimirVisemeEnvelope;

/** Samples the deterministic interpolated viseme pose at exact simulation time. */
export function sampleVisemeWeights(
  envelope: CasimirVisemeEnvelope,
  timeSec: number,
): CasimirVisemeWeights;

export interface CasimirOfflineStepContext {
  frameIndex: number;
  timeSec: number;
  dt: number;
  isWarmup: boolean;
}

export interface CasimirOfflineStepResult {
  frameIndex: number;
  timeSec: number;
  dt: number;
  physicsStepMs: number;
  renderMs: number;
  recordedFrames: number;
}

export interface CasimirOfflineProgress {
  completedFrames: number;
  totalFrames: number;
  frameIndex: number;
}

export interface CasimirOfflineExportResult {
  outputPath: `casimir-asset://${string}`;
  width: number;
  height: number;
  fps: number;
  codec: 'hevc10' | 'h264' | 'av1';
  totalFrames: number;
  warmupFrames: number;
  recorderStats: import('../gpu/index.js').CasimirRecorderStats;
  audioTrackCount: number;
  elapsedWallMs: number;
  effectiveExportFps: number;
  rafCallbacksSuppressed: number;
  overlayShown: boolean;
  cancelled: boolean;
}

export class CasimirOfflineExporter {
  constructor(
    renderer: CasimirD3D12Renderer,
    scene: ThreeSceneLike,
    camera: ThreeCameraLike,
    options: CasimirOfflineExportOptions,
  );
  readonly renderer: CasimirD3D12Renderer;
  readonly scene: ThreeSceneLike;
  readonly camera: ThreeCameraLike;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly codec: 'hevc10' | 'h264' | 'av1';
  readonly bitrateMbps: number;
  readonly outputPath: `casimir-asset://${string}`;
  readonly warmupFrames: number;
  readonly isNative: boolean;
  readonly frameIndex: number;
  readonly timeSec: number;
  readonly recordedFrames: number;
  readonly audioTrackCount: number;
  readonly rafCallbacksSuppressed: number;
  readonly cancelled: boolean;
  readonly recorderStats: import('../gpu/index.js').CasimirRecorderStats;
  start(): Promise<this>;
  stepFrame(dt?: number): CasimirOfflineStepResult;
  renderRange(options: {
    totalFrames: number;
    onProgress?: (progress: CasimirOfflineProgress) => void;
  }): Promise<CasimirOfflineExportResult>;
  finish(): Promise<import('../gpu/index.js').CasimirRecorderStats>;
  cancel(): Promise<void>;
  dispose(): Promise<void>;
}

export type CasimirDirectorAssetKind =
  | 'character'
  | 'prop'
  | 'environment'
  | 'audio';

export type CasimirDirectorAction =
  | 'idle'
  | 'walk'
  | 'wave'
  | 'talk'
  | 'sit';

export type CasimirDirectorExpression =
  | 'neutral'
  | 'happy'
  | 'surprised'
  | 'focused';

export type CasimirDirectorShotPreset =
  | 'wide'
  | 'medium'
  | 'closeup'
  | 'over_shoulder'
  | 'orbit'
  | 'dolly';

export type CasimirDirectorPoint =
  | readonly [number, number, number]
  | Float32Array
  | Vec3Like;

export type CasimirDirectorQuaternion =
  | readonly [number, number, number, number]
  | Float32Array
  | CasimirPhysicsQuat;

export interface CasimirDirectorBounds {
  min: [number, number, number];
  max: [number, number, number];
}

export interface CasimirDirectorAsset {
  id: string;
  kind: CasimirDirectorAssetKind;
  bounds: [number, number, number];
  capabilities: readonly string[];
  builtIn: boolean;
}

export interface CasimirDirectorExternalAssetInput {
  id: `casimir-asset://${string}`;
  kind: CasimirDirectorAssetKind;
  bounds:
    | readonly [number, number, number]
    | { width: number; height: number; depth: number };
  capabilities?: string | readonly string[];
  dimensions?: unknown;
  material?: ThreeMaterialLike;
  createObject?: (context: {
    entityId: string;
    asset: CasimirDirectorAsset;
    material: ThreeMaterialLike;
    spec: {
      position: [number, number, number];
      rotation: [number, number, number, number];
      scale: [number, number, number];
    };
  }) => ThreeObjectLike;
}

export interface CasimirDirectorAnchor {
  id: string;
  kind: 'ground' | 'mark' | 'surface' | 'zone' | 'custom';
  position: [number, number, number];
  rotationY: number;
  bounds: CasimirDirectorBounds;
  surfaceY: number;
  tags: string[];
}

export interface CasimirDirectorAnchorInput {
  id: string;
  kind?: CasimirDirectorAnchor['kind'];
  position: CasimirDirectorPoint;
  rotationY?: number;
  bounds?:
    | CasimirDirectorBounds
    | {
      width: number;
      height: number;
      depth: number;
    };
  size?: readonly [number, number, number];
  surfaceY?: number;
  tags?: string | readonly string[];
}

export interface CasimirDirectorAnchorFilter {
  tag?: string;
  kind?: CasimirDirectorAnchor['kind'];
  near?:
    | CasimirDirectorPoint
    | {
      point?: CasimirDirectorPoint;
      position?: CasimirDirectorPoint;
      radius?: number;
    };
  limit?: number;
}

export interface CasimirDirectorSpawnSpec {
  assetId: string;
  entityId?: string;
  anchorId?: string;
  offset?: CasimirDirectorPoint;
  position?: CasimirDirectorPoint;
  rotation?: CasimirDirectorQuaternion;
  scale?: number | CasimirDirectorPoint;
  color?: string | number | ColorLike;
  material?: ThreeMaterialLike;
  visible?: boolean;
  object?: ThreeObjectLike;
}

export interface CasimirDirectorEntityPhysics {
  bodyId: number;
  motionType: 'dynamic' | 'static' | 'kinematic';
  shape: 'box' | 'sphere' | 'capsule';
  moved: boolean;
}

export interface CasimirDirectorEntity {
  entityId: string;
  assetId: string;
  kind: CasimirDirectorAssetKind;
  objectType: string;
  anchorId: string | null;
  anchorSurfaceY: number | null;
  position: [number, number, number];
  rotation: [number, number, number, number];
  scale: [number, number, number];
  bounds: CasimirDirectorBounds;
  action: CasimirDirectorAction;
  expression: CasimirDirectorExpression;
  physics: CasimirDirectorEntityPhysics | null;
  visemes: CasimirVisemeWeights;
}

export interface CasimirDirectorBodySpec {
  motionType?: 'dynamic' | 'static' | 'kinematic';
  shape?: 'box' | 'sphere' | 'capsule';
  mass?: number;
  friction?: number;
  restitution?: number;
  linearVelocity?: CasimirDirectorPoint;
  angularVelocity?: CasimirDirectorPoint;
  linearDamping?: number;
  angularDamping?: number;
  isSensor?: boolean;
}

export interface CasimirDirectorBodyBinding {
  entityId: string;
  bodyId: number;
  motionType: 'dynamic' | 'static' | 'kinematic';
  shape: 'box' | 'sphere' | 'capsule';
  dimensions: [number, number, number];
  native: boolean;
}

export interface CasimirDirectorAnimPoseSpec {
  action?: CasimirDirectorAction;
  pose?: CasimirDirectorAction;
  name?: CasimirDirectorAction;
  speed?: number;
  expression?: CasimirDirectorExpression;
  walkTo?: CasimirDirectorPoint;
  additive?: boolean;
}

export interface CasimirDirectorPose {
  entityId: string;
  action: CasimirDirectorAction;
  overlayAction: CasimirDirectorAction | null;
  expression: CasimirDirectorExpression;
  speed: number;
  walkTo: [number, number, number] | null;
  actionTime: number;
}

export interface CasimirDirectorGaze {
  direction: [number, number, number];
  yaw: number;
  pitch: number;
  weight: number;
}

export interface CasimirDirectorLookAt {
  entityId: string;
  look: {
    target: 'camera' | string | [number, number, number];
    weight: number;
  } | null;
  gaze: CasimirDirectorGaze;
}

export interface CasimirDirectorAudioSpec {
  uri: `casimir-asset://${string}`;
  startSec?: number;
  volume?: number;
  loop?: boolean;
  targetEntityId?: string;
  wavBuffer?: ArrayBuffer | ArrayBufferView;
  lipsyncFps?: number;
}

export interface CasimirDirectorAudioTrack {
  id: string;
  uri: `casimir-asset://${string}`;
  startSec: number;
  volume: number;
  loop: boolean;
  targetEntityId: string | null;
  hasVisemeEnvelope: boolean;
}

export interface CasimirDirectorCameraShotSpec {
  preset?: CasimirDirectorShotPreset;
  targetEntityId?: string;
  targetAnchorId?: string;
  lookAt?: CasimirDirectorPoint;
  fov?: number;
  distance?: number;
  elevation?: number;
  orbitSpeed?: number;
  dollyEnd?: CasimirDirectorPoint;
  durationSec?: number;
}

export interface CasimirDirectorCameraShot {
  preset: CasimirDirectorShotPreset;
  targetEntityId: string | null;
  targetAnchorId: string | null;
  lookAt: [number, number, number] | null;
  fov: number | null;
  distance: number | null;
  elevation: number | null;
  orbitSpeed: number;
  dollyEnd: [number, number, number] | null;
  durationSec: number;
  startTime: number;
}

export interface CasimirDirectorRenderSpec {
  outputPath?: `casimir-asset://${string}`;
  output?: `casimir-asset://${string}`;
  width?: number;
  height?: number;
  fps?: number;
  codec?: 'hevc10' | 'h264' | 'av1';
  bitrateMbps?: number;
  warmupFrames?: number;
  durationSec?: number;
  totalFrames?: number;
  upscaler?: 'auto' | 'dlss_rr' | 'fsr3' | 'off';
  quality?: 'auto' | 'native' | 'quality' | 'balanced' | 'performance';
}

export interface CasimirDirectorVerificationStats {
  visemeActiveFrames: number;
  visemeMaxWeight: number;
  movedBodyCount: number;
  actions: CasimirDirectorAction[];
}

export interface CasimirDirectorExportResult
  extends CasimirOfflineExportResult {
  fixedDt: number;
  stateHash: string;
  verification: CasimirDirectorVerificationStats;
}

export interface CasimirDirectorExportUnavailable {
  unsupported: true;
  reason: string;
  stateHash: string;
  audioTrackCount: number;
}

export interface CasimirDirectorGpuMemory {
  usedBytes: number;
  budgetBytes: number;
  source: 'renderer.gpuMemory' | 'renderer.adapter';
}

export interface CasimirDirectorTelemetry {
  isNative: boolean;
  entityCount: number;
  physicsBodyCount: number;
  audioTrackCount: number;
  activeShot: CasimirDirectorCameraShot | null;
  timeSec: number;
  rendererStats: CasimirRendererStats | Record<string, unknown>;
  gpuMemory: CasimirDirectorGpuMemory;
  errorSeq: number;
  physicsErrorSeq: number;
  lastExportStats: CasimirDirectorExportResult | null;
  verification: CasimirDirectorVerificationStats;
}

export interface CasimirDirectorStageOptions {
  renderer?: CasimirD3D12Renderer | ThreeRendererLike | null;
  scene?: ThreeSceneLike;
  camera?: ThreeCameraLike;
  physicsWorld?: CasimirPhysicsWorld | null;
  physicsOptions?: CasimirPhysicsWorldOptions;
  THREE?: unknown;
  maxBodies?: number;
  gravity?: CasimirPhysicsVec3;
}

export interface CasimirDirectorStepResult {
  timeSec: number;
  dt: number;
  entityCount: number;
  stateHash: string;
}

/** Semantic, deterministic runtime for director and agent workflows. */
export class CasimirDirectorStage {
  constructor(options?: CasimirDirectorStageOptions);
  readonly renderer: CasimirD3D12Renderer | ThreeRendererLike | null;
  readonly scene: ThreeSceneLike;
  readonly camera: ThreeCameraLike;
  readonly disposed: boolean;
  readonly timeSec: number;
  readonly entityCount: number;
  readonly audioTracks: readonly CasimirDirectorAudioTrack[];
  readonly physicsWorld: CasimirPhysicsWorld;
  registerAsset(asset: CasimirDirectorExternalAssetInput): CasimirDirectorAsset;
  listAssets(): CasimirDirectorAsset[];
  registerAnchor(anchor: CasimirDirectorAnchorInput): CasimirDirectorAnchor;
  queryAnchors(filter?: CasimirDirectorAnchorFilter): CasimirDirectorAnchor[];
  spawnEntity(spec: CasimirDirectorSpawnSpec): CasimirDirectorEntity;
  removeEntity(entityId: string): boolean;
  getEntity(entityId: string): CasimirDirectorEntity | null;
  attachJoltBody(
    entityId: string,
    desc?: CasimirDirectorBodySpec,
  ): CasimirDirectorBodyBinding;
  setAnimPose(
    entityId: string,
    spec: CasimirDirectorAnimPoseSpec,
  ): CasimirDirectorPose;
  setLookAt(
    entityId: string,
    target: 'camera' | string | CasimirDirectorPoint | null,
    options?: { weight?: number },
  ): CasimirDirectorLookAt;
  addAudioLipsync(
    spec: CasimirDirectorAudioSpec,
  ): Promise<CasimirDirectorAudioTrack>;
  setCameraShot(spec?: CasimirDirectorCameraShotSpec): CasimirDirectorCameraShot;
  renderOffscreen(
    spec?: CasimirDirectorRenderSpec,
  ): Promise<CasimirDirectorExportResult | CasimirDirectorExportUnavailable>;
  getTelemetry(): CasimirDirectorTelemetry;
  computeStateHash(): string;
  step(dt: number, timeSec: number): CasimirDirectorStepResult;
  dispose(): Promise<void>;
}

export interface CustomShaderBridgeDiagnostic {
  ok: false;
  material: string;
  message: string;
}

export interface CustomShaderBridgeStats {
  customDrawCount: number;
  customShaderMaterials: number;
}

export interface CustomShaderBridgeOptions {
  renderer?: unknown;
  sourceRenderer?: unknown;
  THREE?: unknown;
  resolveTexture?: (texture: unknown) => unknown;
  onFrame?: ((...args: unknown[]) => unknown) | null;
  maxCompileFrames?: number;
}

export class CustomShaderBridge {
  constructor(gpu: unknown, options?: CustomShaderBridgeOptions);
  readonly gpu: unknown;
  readonly renderer: unknown;
  readonly sourceRenderer: unknown;
  readonly stats: CustomShaderBridgeStats;
  readonly diagnostics: CustomShaderBridgeDiagnostic[];
  lastTranspilerBackend: string;
  compile(
    material: object,
    geometry: object,
    object?: object | null,
  ): Promise<unknown>;
  beginDraw(
    material: object,
    object: object,
    camera: object | null,
  ): Record<string, unknown> | null;
}

export class CasimirD3D12Renderer {
  constructor(options?: CasimirD3D12RendererOptions);
  readonly domElement: RenderCanvasLike | null;
  readonly isNative: boolean;
  autoClear: boolean;
  readonly presentationBackend: CasimirPresentationBackend;
  readonly nativeRenderTargetSupported: boolean;
  readonly nativeCubeCameraSupported: boolean;
  readonly info: CasimirRendererInfo;
  readonly capabilities: CasimirRendererCapabilities;
  clippingPlanes: readonly unknown[];
  localClippingEnabled: boolean;
  readonly exposureEv100: number;
  toneMappingExposure: number;
  toneMapping: number;
  outputColorSpace: 'srgb' | 'srgb-linear';
  shadowMap: {
    enabled: boolean;
    autoUpdate: boolean;
    needsUpdate: boolean;
    type: number;
  };
  init(): Promise<this>;
  primeFrame(): boolean;
  setSize(width: number, height: number): void;
  setPixelRatio(pixelRatio: number): void;
  getSize(): Vec2Like;
  getSize<
    Target extends Vec2Like | { set(x: number, y: number): unknown },
  >(target: Target): Target;
  getPixelRatio(): number;
  getDrawingBufferSize(): Vec2Like;
  getDrawingBufferSize<
    Target extends Vec2Like | { set(x: number, y: number): unknown },
  >(target: Target): Target;
  setClearColor(color: ColorLike | number | string, alpha?: number): void;
  clear(color?: boolean, depth?: boolean, stencil?: boolean): void;
  setRenderTarget(
    target?: {
      width?: number;
      height?: number;
      texture?: object;
    } | null,
    activeCubeFace?: number,
    activeMipmapLevel?: number,
  ): this;
  getRenderTarget(): object | null;
  setViewport(x: number, y: number, width: number, height: number): this;
  getViewport(target?: Record<string, number> | null):
    readonly [number, number, number, number] | Record<string, number>;
  setScissor(x: number, y: number, width: number, height: number): this;
  getScissor(target?: Record<string, number> | null):
    readonly [number, number, number, number] | Record<string, number>;
  setScissorTest(enabled: boolean): this;
  getScissorTest(): boolean;
  setAnimationLoop(
    callback: ((time: number, frame?: unknown) => void) | null,
  ): void;
  requestCubeCameraUpdate(
    renderer: ThreeRendererLike,
    scene: ThreeSceneLike,
    cubeCamera: object,
  ): boolean;
  setRenderProfile(
    profile: 'A' | 'B' | 'C',
    reason?: string,
  ): 'A' | 'B' | 'C';
  getFpsWatchdogState(): CasimirFpsWatchdogState;
  createPmremGenerator(options?: CasimirPmremOptions): CasimirPMREMGenerator;
  setLegacyLightsCompensated(enabled: boolean): void;
  flushPresentation(): boolean;
  getClearColor(target?: ColorLike | null): ColorLike | readonly [number, number, number];
  getClearAlpha(): number;
  compile(scene: ThreeSceneLike, camera?: ThreeCameraLike): this;
  compileAsync(scene: ThreeSceneLike, camera?: ThreeCameraLike): Promise<this>;
  setRenderMode(mode: CasimirRenderMode): void;
  setDebugView(view: CasimirDebugView): void;
  configure(config?: CasimirRenderConfiguration): CasimirRenderConfiguration;
  getConfiguration(): CasimirRenderConfiguration;
  setGiMode(mode: CasimirGiMode): void;
  setUpscaler(
    mode: 'auto' | 'dlss_rr' | 'fsr3' | 'off',
    quality?: 'auto' | 'native' | 'quality' | 'balanced' | 'performance',
  ): void;
  setFrameGeneration(
    mode: 'off' | 'auto' | 'dlss_fg' | 'fsr3_fg',
  ): 'off' | 'dlss_fg' | 'fsr3_fg';
  getGpuResetGeneration(): number;
  hasGpuResetGenerationChanged(): boolean;
  resumePresentation(): boolean;
  resetAll(): boolean;
  resetHistory(): void;
  setAtmosphere(options: CasimirAtmosphereOptions): void;
  setSimulationTime(seconds: number): void;
  getRecordTarget(): CasimirTextureResource | null;
  getWarmupState(): CasimirWarmupState;
  setWarmupListener(
    listener: ((state: CasimirWarmupState) => void) | null,
  ): void;
  setPostProcess(options: CasimirPostProcessOptions): void;
  setBloom(options?: CasimirBloomOptions): CasimirBloomOptions;
  setColorGrading(options: CasimirColorGradingOptions): void;
  getResolvedGiMode(): CasimirResolvedGiMode;
  registerCustomGiPass(
    passFn: ((frame: SceneSyncFrame) => boolean | void) | null,
  ): void;
  render(scene: ThreeSceneLike, camera: ThreeCameraLike): unknown;
  renderAsync(
    scene: ThreeSceneLike,
    camera: ThreeCameraLike,
  ): Promise<unknown>;
  requestDeformationMotionDiagnostics(): number;
  getDeformationMotionDiagnostics():
    CasimirDeformationMotionDiagnostics | {
      valid: boolean;
      seq: number;
      requestId: number;
      status: number;
      dataBytes: number;
      data: Uint8Array;
    } | null;
  getStats(): CasimirRendererStats;
  getRuntimeHealth(): CasimirRuntimeHealth;
  dispose(options?: { discardGpuResources?: boolean }): void;
}

export { CasimirD3D12Renderer as CasimirRenderer };

export interface CasimirPmremOptions {
  faceSize?: number;
  irradianceFaceSize?: number;
  ggxSampleCount?: number;
  irradianceSampleCount?: number;
  mipCount?: number;
}

export interface CasimirPmremStats {
  readonly generations: number;
  readonly cacheHits: number;
  readonly equirectangularToCube: number;
  readonly proceduralSkyToCube: number;
  readonly roomEnvironmentToCube: number;
  readonly cubemapPrefilters: number;
  readonly irradianceConvolutions: number;
  readonly runtimeDxcCompiles: number;
  readonly failures: number;
}

export interface CasimirPmremTexture {
  isTexture: true;
  isCubeTexture: true;
  isPMREMTexture: true;
  texture: CasimirPmremTexture;
  readonly __casimirPmrem: Record<string, unknown>;
  dispose(): void;
}

export class CasimirPMREMGenerator {
  constructor(renderer: CasimirD3D12Renderer, options?: CasimirPmremOptions);
  readonly renderer: CasimirD3D12Renderer;
  readonly stats: CasimirPmremStats;
  fromEquirectangular(
    equirectangular: object,
    options?: CasimirPmremOptions,
  ): CasimirPmremTexture | null;
  fromCubemap(
    cubemap: object,
    options?: CasimirPmremOptions,
  ): CasimirPmremTexture | null;
  fromSky(
    sky: object,
    options?: CasimirPmremOptions,
  ): CasimirPmremTexture | null;
  fromRoomEnvironment(
    scene?: ThreeSceneLike | null,
    options?: CasimirPmremOptions,
  ): CasimirPmremTexture | null;
  fromScene(
    scene: ThreeSceneLike,
    sigma?: number,
    near?: number,
    far?: number,
    options?: CasimirPmremOptions,
  ): CasimirPmremTexture | null;
  dispose(): void;
}

export class BinaryFrameCommandWriter {
  constructor(initialBytes?: number);
  readonly byteLength: number;
  reset(): this;
  writeU32(value: number): this;
  writeF32(value: number): this;
  createBlas(descriptor: BinaryBlasDescriptor): this;
  updateBlas(descriptor: BinaryBlasUpdateDescriptor): this;
  updateTlas(descriptor: BinaryTlasUpdateDescriptor): this;
  beginRenderPass(descriptor: BinaryRenderPassDescriptor): this;
  endRenderPass(): this;
  dispatchCompute(descriptor: BinaryComputeDescriptor): this;
  dispatchMesh(descriptor: BinaryMeshDescriptor): this;
  runDenoiserPass(descriptor: BinaryDenoiserDescriptor): this;
  executeIndirect(descriptor: BinaryIndirectDescriptor): this;
  compositeToCanvas(descriptor: BinaryCompositeDescriptor): this;
  toUint8Array(): Uint8Array;
}

export interface BinaryHandleLike {
  readonly handle?: number;
}

export interface BinaryBlasDescriptor {
  handle: BinaryHandleLike | number;
  vertexBuffer?: BinaryHandleLike | number;
  vertexBufferHandle?: BinaryHandleLike | number;
  vertexCount: number;
  vertexStride?: number;
  vertexByteOffset?: number;
  indexBuffer?: BinaryHandleLike | number;
  indexBufferHandle?: BinaryHandleLike | number;
  indexByteOffset?: number;
  indexCount: number;
  flags?: number;
  preferFastBuild?: boolean;
  allowUpdate?: boolean;
  opaque?: boolean;
  geometryFlags?: 0 | 1 | 2;
}

export interface BinaryBlasUpdateDescriptor {
  handle: BinaryHandleLike | number;
  vertexBuffer?: BinaryHandleLike | number;
  vertexBufferHandle?: BinaryHandleLike | number;
  vertexCount: number;
  vertexStride?: number;
  vertexByteOffset?: number;
  indexBuffer?: BinaryHandleLike | number;
  indexBufferHandle?: BinaryHandleLike | number;
  indexByteOffset?: number;
  indexCount: number;
  geometryFlags: 0 | 1 | 2;
}

export interface BinaryTlasUpdateDescriptor {
  tlas?: BinaryHandleLike | number;
  handle?: BinaryHandleLike | number;
  bindlessToken?: number;
  instances: readonly {
    blas: BinaryHandleLike | number;
    instanceId?: number;
    mask?: number;
    flags?: number;
    transform: ArrayLike<number>;
  }[];
}

export interface BinaryRenderTargetDescriptor {
  texture: BinaryHandleLike | number;
  loadOp?: 'load' | 'clear';
  clear?: readonly [number, number, number, number];
}

export interface BinaryRenderPassDescriptor {
  colors: readonly BinaryRenderTargetDescriptor[];
  depth?: {
    texture: BinaryHandleLike | number;
    loadOp?: 'load' | 'clear';
    clear?: number;
  };
}

export interface BinaryComputeDescriptor {
  pipeline: BinaryHandleLike | number;
  srvs?: readonly (BinaryHandleLike | number)[];
  uavs?: readonly (BinaryHandleLike | number)[];
  workgroups: readonly [number, number, number];
  constants?: ArrayBuffer | ArrayBufferView | readonly number[];
}

export interface BinaryMeshDescriptor {
  pipeline: BinaryHandleLike | number;
  workgroups: readonly [number, number, number];
  constants?: ArrayBuffer | ArrayBufferView | readonly number[];
}

export interface BinaryDenoiserDescriptor {
  backend: 'dlss_rr' | 'fsr3' | 'temporal';
  colorIn: BinaryHandleLike | number;
  colorOut: BinaryHandleLike | number;
  depth: BinaryHandleLike | number;
  mvec: BinaryHandleLike | number;
  diffAlbedo?: BinaryHandleLike | number;
  specAlbedo?: BinaryHandleLike | number;
  normalRough?: BinaryHandleLike | number;
  specHitDist?: BinaryHandleLike | number;
  depthInverted?: boolean;
  dlssMode?: 1 | 2 | 3 | 4;
  resetHistory?: boolean;
  jitterX?: number;
  jitterY?: number;
  frameTimeDeltaMs?: number;
  viewMatrix?: ArrayLike<number>;
  projMatrix?: ArrayLike<number>;
  prevViewMatrix?: ArrayLike<number>;
  prevProjMatrix?: ArrayLike<number>;
  cameraPos?: ArrayLike<number>;
}

export interface BinaryIndirectDescriptor {
  kind: 'compute' | 'mesh';
  pipeline: BinaryHandleLike | number;
  argsBuffer: BinaryHandleLike | number;
  argsOffsetBytes?: number;
  maxCommandCount: number;
  countBuffer?: BinaryHandleLike | number;
  countOffsetBytes?: number;
  constants?: ArrayBuffer | ArrayBufferView | readonly number[];
}

export interface BinaryCompositeDescriptor {
  source: BinaryHandleLike | number;
  mode?: 'replace' | 'alpha' | 'additive';
  opacity?: number;
}

export interface CasimirPhysicsPositionLike {
  x: number;
  y: number;
  z: number;
  set?: (x: number, y: number, z: number) => void;
}

export interface CasimirPhysicsQuaternionLike {
  x: number;
  y: number;
  z: number;
  w: number;
  set?: (x: number, y: number, z: number, w: number) => void;
}

export interface CasimirPhysicsMeshLike {
  position?: CasimirPhysicsPositionLike;
  quaternion?: CasimirPhysicsQuaternionLike;
  matrixWorld?: MatrixElementsLike;
  updateMatrixWorld?: (force?: boolean) => unknown;
}

export interface CasimirPhysicsWorldOptions {
  physics?: AtomicCasimirPhysics;
  maxBodies?: number;
  maxBodyPairs?: number;
  maxContactConstraints?: number;
  tempAllocatorBytes?: number;
  maxThreads?: number;
  fixedTimeStep?: number;
  maxSubSteps?: number;
  gravity?: CasimirPhysicsVec3;
  maxRays?: number;
  maxContactEvents?: number;
}

export interface CasimirPhysicsCaps {
  readonly structSize: number;
  readonly abiVersion: number;
  readonly joltVersion: string;
  readonly deterministic: boolean;
  readonly avx2: boolean;
  readonly maxThreads: number;
  readonly supportedShapes: number;
}

export interface CasimirPhysicsStepStats {
  activeCount: number;
  totalBodies: number;
  stepMs: number;
  substeps: number;
  errorSeq: number;
}

export interface CasimirPhysicsLastError {
  readonly seq: number;
  readonly message: string;
}

export class CasimirPhysicsWorld {
  constructor(options?: CasimirPhysicsWorldOptions);
  readonly worldId: CasimirPhysicsWorldId;
  readonly disposed: boolean;
  readonly fixedTimeStep: number;
  readonly maxSubSteps: number;
  readonly raycastScratch: CasimirPhysicsRaycastScratch;
  readonly raycastHitCount: number;
  readonly contactEventCount: number;
  readonly contactDroppedCount: number;
  maxBodies: number;
  lastStepStats: CasimirPhysicsStepStats;
  createShape(desc: CasimirPhysicsShapeDesc): CasimirPhysicsShapeId | 0;
  destroyShape(shapeId: CasimirPhysicsShapeId | number): void;
  addBody(
    desc: AtomicBodyDesc,
    mesh?: CasimirPhysicsMeshLike | null,
  ): CasimirPhysicsBodyId | 0;
  bindMesh(
    bodyId: CasimirPhysicsBodyId,
    mesh: CasimirPhysicsMeshLike,
  ): CasimirPhysicsMeshLike;
  unbindMesh(bodyId: CasimirPhysicsBodyId): boolean;
  removeBody(bodyId: CasimirPhysicsBodyId | number): void;
  setBodyTransform(
    bodyId: CasimirPhysicsBodyId,
    position: CasimirPhysicsVec3,
    rotation: CasimirPhysicsQuat,
    activate?: boolean,
  ): void;
  setBodyVelocity(
    bodyId: CasimirPhysicsBodyId,
    linearVelocity: CasimirPhysicsVec3,
    angularVelocity: CasimirPhysicsVec3,
  ): void;
  applyImpulse(
    bodyId: CasimirPhysicsBodyId | number,
    impulse: CasimirPhysicsVec3,
    worldPoint?: CasimirPhysicsVec3 | null,
  ): void;
  applyForce(
    bodyId: CasimirPhysicsBodyId | number,
    force: CasimirPhysicsVec3,
    worldPoint?: CasimirPhysicsVec3 | null,
  ): void;
  raycastBatch(
    origins: Float32Array,
    directions: Float32Array,
    maxDistances: Float32Array,
    outBodyIds?: Uint32Array | null,
    outHits?: Float32Array | null,
  ): number;
  shapeCast(
    desc: CasimirPhysicsShapeCastDesc,
  ): CasimirPhysicsShapeCastHit | null;
  drainContactEvents(): Readonly<{
    count: number;
    droppedCount: number;
  }>;
  getContactEvent(index: number): CasimirPhysicsContactEvent | null;
  addConstraint(
    desc: CasimirPhysicsConstraintDesc,
  ): CasimirPhysicsConstraintId | 0;
  removeConstraint(
    constraintId: CasimirPhysicsConstraintId | number,
  ): void;
  createCharacter(
    desc: CasimirPhysicsCharacterDesc,
    mesh?: CasimirPhysicsMeshLike | null,
  ): CasimirPhysicsCharacterId | 0;
  updateCharacter(
    characterId: CasimirPhysicsCharacterId | number,
    fixedDeltaSeconds: number,
    desiredVelocity: CasimirPhysicsVec3,
  ): CasimirPhysicsCharacterState | null;
  destroyCharacter(
    characterId: CasimirPhysicsCharacterId | number,
  ): void;
  step(frameDeltaSeconds: number): CasimirPhysicsStepStats;
  syncTransforms(): number;
  dispose(): void;
}

export type CasimirRenderProfile = 'A' | 'B' | 'C';

export const RENDER_PROFILE: Readonly<{
  A: 'A';
  B: 'B';
  C: 'C';
}>;

export const PROFILE_CONFIG: Readonly<
  Record<CasimirRenderProfile, Readonly<{
    scenePassTier: 'raster_light' | 'raster_dxr' | null;
    volumetric: boolean;
    denoiser: boolean;
    rayTracedShadows: boolean;
    bloom: boolean;
  }>>
>;

export const THREE_BUILTIN_MATERIALS: readonly string[];
export const THREE_NODE_MATERIALS: readonly string[];
export const THREE_LIGHT_TYPES: readonly string[];
export const THREE_RENDER_OBJECTS: readonly string[];
export const THREE_CAMERA_TYPES: readonly string[];
export const THREE_POST_PASS_TYPES: readonly string[];
export const THREE_TONE_MAPPING: Readonly<{
  NoToneMapping: 0;
  LinearToneMapping: 1;
  ReinhardToneMapping: 2;
  CineonToneMapping: 3;
  ACESFilmicToneMapping: 4;
  AgXToneMapping: 6;
  NeutralToneMapping: 7;
}>;

export interface CasimirThreeParityManifest {
  readonly schema: string;
  readonly materialCount: number;
  readonly nodeMaterialCount: number;
  readonly lightCount: number;
  readonly renderObjectCount: number;
  readonly cameraCount: number;
  readonly postPassCount: number;
  readonly toneMappingCount: number;
  readonly materials: readonly string[];
  readonly nodeMaterials: readonly string[];
  readonly lights: readonly string[];
  readonly renderObjects: readonly string[];
  readonly cameras: readonly string[];
  readonly postPasses: readonly string[];
  readonly toneMapping: typeof THREE_TONE_MAPPING;
}

export function getThreeParityManifest(): CasimirThreeParityManifest;

export function createReversedZOrthographicProjection(
  camera?: {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
    near?: number;
    far?: number;
    zoom?: number;
  },
): Float32Array;

export interface CasimirFpsWatchdogOptions {
  targetFrameMs?: number;
  windowSize?: number;
  downshiftFrames?: number;
  upshiftFrames?: number;
  headroomRatio?: number;
  profile?: CasimirRenderProfile;
}

export interface CasimirFpsWatchdogSample {
  frameMs?: number;
  cpuMs?: number;
  gpuMs?: number;
  hardwareError?: boolean;
  error?: string;
}

export interface CasimirFpsWatchdogEvent {
  readonly previous: CasimirRenderProfile;
  readonly profile: CasimirRenderProfile;
  readonly reason: string;
  readonly atMs: number;
  readonly sampleCount: number;
  readonly averageFrameMs: number;
}

export interface CasimirFpsWatchdogState {
  readonly profile: CasimirRenderProfile;
  readonly targetFrameMs: number;
  readonly averageFrameMs: number;
  readonly sampleCount: number;
  readonly overBudgetFrames: number;
  readonly underBudgetFrames: number;
  readonly profileConfig: (typeof PROFILE_CONFIG)[CasimirRenderProfile];
  readonly events: readonly CasimirFpsWatchdogEvent[];
  readonly lastError: string | null;
  readonly adaptiveProfiles?: boolean;
  readonly forcedScenePassTier?: string | null;
  readonly profileEvents?: readonly Record<string, unknown>[];
}

export class CasimirFpsWatchdog {
  constructor(options?: CasimirFpsWatchdogOptions);
  targetFrameMs: number;
  windowSize: number;
  downshiftFrames: number;
  upshiftFrames: number;
  headroomRatio: number;
  profile: CasimirRenderProfile;
  readonly averageFrameMs: number;
  setProfile(
    profile: CasimirRenderProfile,
    reason?: string,
  ): CasimirRenderProfile;
  sample(sample?: CasimirFpsWatchdogSample): CasimirFpsWatchdogState;
  getState(): CasimirFpsWatchdogState;
  reset(profile?: CasimirRenderProfile): void;
}

export class RenderPass {
  constructor(
    scene?: ThreeSceneLike | null,
    camera?: ThreeCameraLike | null,
    overrideMaterial?: unknown,
  );
  scene: ThreeSceneLike | null;
  camera: ThreeCameraLike | null;
  overrideMaterial: unknown;
  enabled: boolean;
  needsSwap: boolean;
  clear: boolean;
  clearDepth: boolean;
  readonly type: 'RenderPass';
}

export class UnrealBloomPass {
  constructor(
    resolution?: unknown,
    strength?: number,
    radius?: number,
    threshold?: number,
  );
  strength: number;
  radius: number;
  threshold: number;
  enabled: boolean;
  needsSwap: boolean;
  readonly type: 'UnrealBloomPass';
}

export class OutputPass {
  constructor(options?: {
    toneMapping?: number;
    toneMappingExposure?: number;
    outputColorSpace?: 'srgb' | 'srgb-linear';
  });
  toneMapping: number;
  toneMappingExposure: number;
  outputColorSpace: 'srgb' | 'srgb-linear';
  enabled: boolean;
  needsSwap: boolean;
  readonly type: 'OutputPass';
}

export class FXAAPass {
  enabled: boolean;
  needsSwap: boolean;
  readonly type: 'FXAAPass';
}

export class SMAAPass {
  constructor(width?: number, height?: number);
  width: number;
  height: number;
  enabled: boolean;
  needsSwap: boolean;
  readonly type: 'SMAAPass';
}

export class CasimirEffectComposer {
  constructor(
    renderer: CasimirD3D12Renderer | ThreeRendererLike,
    renderTarget?: unknown,
  );
  renderer: CasimirD3D12Renderer | ThreeRendererLike | null;
  readonly passes: unknown[];
  addPass(pass: unknown, index?: number): this;
  insertPass(pass: unknown, index: number): this;
  removePass(pass: unknown): this;
  isLastEnabledPass(index: number): boolean;
  setSize(width: number, height: number): this;
  setPixelRatio(ratio: number): this;
  render(deltaTime?: number, renderToScreen?: boolean): this;
  dispose(): void;
}

export { CasimirEffectComposer as EffectComposer };
