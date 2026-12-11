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
  ior?: number;
  transmission?: number;
  clearcoat?: number;
  transparent?: boolean;
  casimirMaterial?: {
    flags?: number;
  };
  casimirTextures?: {
    flags?: number;
  };
  casimirInstanceFlags?: number;
  userData?: {
    casimirInstanceFlags?: number;
  };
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
    skinIndex?: ThreeBufferAttributeLike;
    skinWeight?: ThreeBufferAttributeLike;
  };
  morphAttributes?: {
    position?: readonly ThreeBufferAttributeLike[];
    normal?: readonly ThreeBufferAttributeLike[];
  };
  morphTargetsRelative?: boolean;
  index?: { array: ArrayLike<number> } | null;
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
}>;

export const INSTANCE_FLAG: Readonly<{
  DYNAMIC_RECEIVER: number;
  DISABLE_DYNAMIC_SELF_SHADOW: number;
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
}

export interface ThreeObjectLike {
  visible?: boolean;
  isMesh?: boolean;
  isLight?: boolean;
  isCasimirMeshletAsset?: boolean;
  matrixWorld?: MatrixElementsLike | ArrayLike<number>;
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
  | 'reflections';
export type CasimirGiMode = 'auto' | 'custom' | 'engine-auto' | 'off';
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
  fallbackRendererFactory?: (canvas: RenderCanvasLike | null) => ThreeRendererLike;
  onWarmupProgress?: (state: CasimirWarmupState) => void;
}

export interface CasimirWarmupState {
  active: boolean;
  phase: 'idle' | 'shaders' | 'pipelines' | 'ready';
  completed: number;
  total: number;
  label: string;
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
  width: number;
  height: number;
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
  readonly recorderStats: import('../gpu/index.js').CasimirRecorderStats;
  start(): Promise<this>;
  stepFrame(dt?: number): CasimirOfflineStepResult;
  renderRange(options: {
    totalFrames: number;
    onProgress?: (progress: CasimirOfflineProgress) => void;
  }): Promise<CasimirOfflineExportResult>;
  finish(): Promise<import('../gpu/index.js').CasimirRecorderStats>;
  dispose(): Promise<void>;
}

export class CasimirD3D12Renderer {
  constructor(options?: CasimirD3D12RendererOptions);
  readonly domElement: RenderCanvasLike | null;
  readonly isNative: boolean;
  readonly presentationBackend: CasimirPresentationBackend;
  readonly exposureEv100: number;
  init(): Promise<this>;
  primeFrame(): boolean;
  setSize(width: number, height: number): void;
  setPixelRatio(pixelRatio: number): void;
  setRenderMode(mode: CasimirRenderMode): void;
  setDebugView(view: CasimirDebugView): void;
  setGiMode(mode: CasimirGiMode): void;
  setUpscaler(
    mode: 'auto' | 'dlss_rr' | 'fsr3' | 'off',
    quality?: 'auto' | 'native' | 'quality' | 'balanced' | 'performance',
  ): void;
  setFrameGeneration(
    mode: 'off' | 'auto' | 'dlss_fg' | 'fsr3_fg',
  ): 'off' | 'dlss_fg' | 'fsr3_fg';
  resetHistory(): void;
  setAtmosphere(options: CasimirAtmosphereOptions): void;
  setSimulationTime(seconds: number): void;
  getRecordTarget(): CasimirTextureResource | null;
  getWarmupState(): CasimirWarmupState;
  setWarmupListener(
    listener: ((state: CasimirWarmupState) => void) | null,
  ): void;
  setPostProcess(options: CasimirPostProcessOptions): void;
  setColorGrading(options: CasimirColorGradingOptions): void;
  getResolvedGiMode(): CasimirResolvedGiMode;
  registerCustomGiPass(
    passFn: ((frame: SceneSyncFrame) => boolean | void) | null,
  ): void;
  render(scene: ThreeSceneLike, camera: ThreeCameraLike): unknown;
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
