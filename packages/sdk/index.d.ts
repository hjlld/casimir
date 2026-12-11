// @casimir-gpu/sdk — TypeScript Definitions (MIT OR Apache-2.0)

export declare const CASIMIR_LEVEL: Readonly<{
  L0_PASSTHROUGH: 0;
  L1_TRUE_DEPTH: 1;
  L2_HYBRID_DXR: 2;
  TRACK2_PATHTRACE: 3;
}>;

export declare const CASIMIR_FEAT: Readonly<{
  GTAO: number;
  SSGI: number;
  SSR: number;
  DXR_AO: number;
  DXR_GI: number;
  DXR_REFL: number;
  FSR3_SR: number;
  FSR3_FG: number;
  DLSS_RR: number;
  DLSS_SR: number;
  TONEMAP: number;
  TEMPORAL: number;
  PATH_TRACE: number;
  RESTIR_GI: number;
  DLSS_FG: number;
  REFLEX: number;
  AI_AUTOTUNE: number;
}>;

export declare const CASIMIR_DEBUG_VIEW: Readonly<{
  FINAL: 0;
  LINEAR_DEPTH: 1;
  RECON_NORMALS: 2;
  AO_ONLY: 3;
  GI_ONLY: 4;
  REFL_ONLY: 5;
}>;

export interface CasimirMaterialDesc {
  baseColor?: [number, number, number, number];
  emissive?: [number, number, number, number];
  metallic?: number;
  roughness?: number;
  ior?: number;
  transmission?: number;
  clearcoat?: number;
  clearcoatRough?: number;
  flags?: number;
}

export interface CasimirLightDesc {
  type?: 0 | 1 | 2; // 0=directional, 1=point, 2=area
  position: [number, number, number];
  direction?: [number, number, number];
  color?: [number, number, number];
  intensity?: number;
  radius?: number;
}

export interface CasimirInstanceDesc {
  mesh: number;
  material: number;
  transform: Float32Array | number[]; // 12 floats row-major 3x4 affine matrix
}

export interface CasimirCameraDesc {
  viewMatrix: Float32Array | number[]; // 16 floats column-major
  projMatrix: Float32Array | number[]; // 16 floats column-major
  prevViewMatrix?: Float32Array | number[]; // 16 floats column-major
  prevProjMatrix?: Float32Array | number[]; // 16 floats column-major
  cameraPos: [number, number, number];
  fovY?: number;
  near?: number;
  far?: number;
  nearPlane?: number;
  farPlane?: number;
  isOrthographic?: boolean;
  spp?: number;
  maxBounces?: number;
  enableSky?: boolean;
  sunDir?: [number, number, number];
  skyIntensity?: number;
  exposure?: number;
  resetAccum?: boolean;
}

export interface CasimirCapabilities {
  isNative: boolean;
  backend: string;
  probeState: number;
  vendorId: number;
  dxr11: boolean;
  pathTracing: boolean;
  dlssSr: boolean;
  dlssRR: boolean;
  fsr31: boolean;
  fsr31FrameGen: boolean;
  dlssFrameGeneration: boolean;
  reflex: boolean;
  aiAutoTune: boolean;
  nativeGpuTier1: boolean;
  nvenc: boolean;
  directStorage: boolean;
  virtualMounts: boolean;
}

export interface CasimirGraphicsConfig {
  enhanceLevel: number;
  featureMask: number;
  debugView: number;
  splitCompare: number;
  splitRatio: number;
  aoIntensity: number;
  giIntensity: number;
  ssrIntensity: number;
  exposure: number;
  contrast: number;
  saturation: number;
  renderScale: number;
  aoQuality: number;
  giQuality: number;
  reflQuality: number;
  upscalerSharpness: number;
  reflexBoost: number;
  dlssRrMode: number;
  temporalMode: number;
  preset: number;
}

export interface CasimirGraphicsSettings {
  preset: 'native' | 'low' | 'medium' | 'high' | 'custom';
  upscaler: 'off' | 'fsr' | 'dlss';
  frameGen: 'off' | 'fsr31' | 'dlssg';
  renderScale: number;
  sharpness: number;
  reflex: 'off' | 'on' | 'boost';
  ao: 'off' | 'gtao' | 'dxr';
  aoQuality: 'low' | 'medium' | 'high';
  aoIntensity: number;
  gi: 'off' | 'ssgi' | 'dxr';
  giQuality: 'low' | 'medium' | 'high';
  giIntensity: number;
  reflections: 'off' | 'ssr' | 'dxr';
  reflQuality: 'low' | 'medium' | 'high';
  reflIntensity: number;
  temporal: 'auto' | 'off' | 'on';
  tonemap: boolean;
  exposure: number;
  contrast: number;
  saturation: number;
  highlightGuardLow: number;
  highlightGuardHigh: number;
  autoTune: boolean;
  pathTracing: boolean;
  dlssRr: 'off' | 'dlaa' | 'quality' | 'balanced';
}

export type CasimirGraphicsSettingsPatch = Partial<CasimirGraphicsSettings>;

export interface CasimirMountEntry {
  mountId: string;
  label: string;
  schemeUri: string;
  authorized: boolean;
}

export interface CasimirSceneAPI {
  clear(): boolean;
  addMesh(
    positions: Float32Array | number[],
    normals: Float32Array | number[],
    uvs: Float32Array | number[],
    indices: Uint32Array | number[]
  ): number;
  addMaterial(desc: CasimirMaterialDesc): number;
  addLight(desc: CasimirLightDesc): number;
  setInstances(instances: CasimirInstanceDesc[]): boolean;
  setCamera(camera: CasimirCameraDesc): boolean;
  commit(): boolean;
  flush(): boolean;
}

export interface CasimirMountsAPI {
  list(): Promise<CasimirMountEntry[]>;
  requestMount(mountId: string): Promise<{ ok: boolean; authorized: boolean; schemeUri?: string }>;
  fetchAsset(virtualUri: string): Promise<ArrayBuffer>;
}

export interface CasimirRuntimeHealth {
  readonly isNative: boolean;
  readonly presentationBackend: string;
  readonly dxrActive: boolean;
  readonly activeDxrPasses: readonly string[];
  readonly rendererErrorSeq: number;
  readonly physicsErrorSeq: number;
  readonly consoleErrors: number;
}

export interface CasimirClient {
  readonly isNative: boolean;
  readonly version: string;
  getRuntimeHealth(): CasimirRuntimeHealth;
  getCapabilities(): CasimirCapabilities;
  getConfig(): CasimirGraphicsConfig | null;
  setGraphicsSettings(opts: CasimirGraphicsSettingsPatch): boolean;
  getGraphicsSettings(): CasimirGraphicsSettings | null;
  setEnhanceLevel(level: number, featureMask?: number): boolean;
  setDebugView(debugView: number): boolean;
  setSplitCompare(enabled: boolean, ratio?: number): boolean;
  setIntensities(opts: { ao?: number; gi?: number; ssr?: number; exposure?: number }): boolean;
  setCameraMetadata(meta: Partial<CasimirCameraDesc> & { jitterX?: number; jitterY?: number }): boolean;
  getStats(): Record<string, unknown> | null;
  readonly scene: CasimirSceneAPI;
  readonly mounts: CasimirMountsAPI;
}

export declare function publishRuntimeHealth(
  patch?: Partial<CasimirRuntimeHealth>,
): CasimirRuntimeHealth;
export declare function getRuntimeHealth(): CasimirRuntimeHealth;
export declare function createCasimirClient(): CasimirClient;
export declare const casimir: CasimirClient;
export default casimir;
