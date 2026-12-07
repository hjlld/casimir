import type {
  CasimirGpuAdapterInfo,
  CasimirNativeGpuDevice,
} from '../gpu/index.js';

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
  };
  index?: { array: ArrayLike<number> } | null;
}

export interface ThreeMeshLike {
  isMesh: true;
  visible?: boolean;
  geometry?: ThreeGeometryLike;
  material?: ThreeMaterialLike | readonly ThreeMaterialLike[];
  matrixWorld?: MatrixElementsLike;
  isInstancedMesh?: boolean;
  instanceMatrix?: { array: ArrayLike<number> };
  count?: number;
}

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
  constructor(gpuDevice?: CasimirNativeGpuDevice | null);
  readonly gpu: CasimirNativeGpuDevice | null;
  sync(scene: ThreeSceneLike, camera?: ThreeCameraLike): SceneSyncFrame;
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
  | 'meshlet';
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
  exposure?: number;
  lightIntensityScale?: number;
  ambientFill?: number;
  fallbackRendererFactory?: (canvas: RenderCanvasLike | null) => ThreeRendererLike;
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
  width: number;
  height: number;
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
}

export class CasimirD3D12Renderer {
  constructor(options?: CasimirD3D12RendererOptions);
  readonly domElement: RenderCanvasLike | null;
  readonly isNative: boolean;
  readonly presentationBackend: CasimirPresentationBackend;
  init(): Promise<this>;
  primeFrame(): boolean;
  setSize(width: number, height: number): void;
  setPixelRatio(pixelRatio: number): void;
  setRenderMode(mode: CasimirRenderMode): void;
  setDebugView(view: CasimirDebugView): void;
  setGiMode(mode: CasimirGiMode): void;
  getResolvedGiMode(): CasimirResolvedGiMode;
  registerCustomGiPass(
    passFn: ((frame: SceneSyncFrame) => boolean | void) | null,
  ): void;
  render(scene: ThreeSceneLike, camera: ThreeCameraLike): unknown;
  getStats(): CasimirRendererStats;
  dispose(): void;
}

export class BinaryFrameCommandWriter {
  constructor(initialBytes?: number);
  readonly byteLength: number;
  reset(): this;
  writeU32(value: number): this;
  writeF32(value: number): this;
  beginRenderPass(descriptor: BinaryRenderPassDescriptor): this;
  endRenderPass(): this;
  dispatchCompute(descriptor: BinaryComputeDescriptor): this;
  dispatchMesh(descriptor: BinaryMeshDescriptor): this;
  executeIndirect(descriptor: BinaryIndirectDescriptor): this;
  compositeToCanvas(descriptor: BinaryCompositeDescriptor): this;
  toUint8Array(): Uint8Array;
}

export interface BinaryHandleLike {
  readonly handle?: number;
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
