// @casimir-gpu/gpu — Tier 1 Low-Level Atomic Native GPU API (W3C WebGPU-Idiomatic)
// Dual-licensed under MIT OR Apache-2.0.

export type CasimirTextureFormat =
  | 'rgba8unorm'
  | 'rgba16float'
  | 'r32float'
  | 'rg16float'
  | 'bgra8unorm';

export type CasimirCompositeMode = 'replace' | 'alpha' | 'additive' | 'multiply';
export type CasimirDenoiserBackend = 'dlss_rr' | 'fsr3' | 'temporal';

export interface CasimirGpuAdapterFeatures {
  dxr: boolean;
  dlss: boolean;
  dlssRayReconstruction: boolean;
  fsr3: boolean;
  fsr3FrameGen: boolean;
  dxcJit: boolean;
  meshShader: boolean;
}

export interface CasimirGpuAdapterInfo {
  valid: boolean;
  vendorId: number;
  api: 'd3d12' | 'vulkan' | 'metal' | 'none';
  dxrTier: number;
  shaderModel: number;
  maxBufferBytesMB: number;
  activeResourceCount: number;
  framesExecuted: number;
  deviceName: string;
  features: CasimirGpuAdapterFeatures;
}

export interface CasimirGpuError {
  type: 'validation' | 'out-of-memory' | 'internal' | 'shader-compilation';
  message: string;
  shaderHandle?: number;
}

export interface CasimirShaderDiagnostics {
  seq: number;
  shaderHandle: number;
  ok: boolean;
  warningCount: number;
  message: string;
}

export interface CasimirGpuResource {
  readonly handle: number;
  readonly kind: 'buffer' | 'texture' | 'shader' | 'blas' | 'tlas' | 'pipeline';
  destroy(): boolean;
}

export interface CasimirBufferDescriptor {
  size?: number;
  usage?: number;
  data?: ArrayBuffer | ArrayBufferView | number[];
}

export interface CasimirTextureDescriptor {
  /** 0 = match live canvas width automatically */
  width?: number;
  /** 0 = match live canvas height automatically */
  height?: number;
  format?: CasimirTextureFormat;
  usage?: number;
}

export interface CasimirShaderModuleDescriptor {
  hlsl?: string;
  dxil?: Uint8Array | ArrayBuffer;
  entryPoint?: string;
  target?: string;
}

export interface CasimirBlasDescriptor {
  vertexBuffer: number | CasimirGpuResource;
  vertexCount: number;
  vertexStride?: number;
  indexBuffer: number | CasimirGpuResource;
  indexCount: number;
  flags?: number;
}

export interface CasimirTlasInstance {
  blas: number | CasimirGpuResource;
  instanceId?: number;
  mask?: number;
  flags?: number;
  /** Row-major 3x4 affine transform (12 floats) */
  transform?: number[] | Float32Array;
}

export interface CasimirTlasDescriptor {
  instances: CasimirTlasInstance[];
}

export interface CasimirComputePipelineDescriptor {
  shader: number | CasimirGpuResource;
}

export interface CasimirDispatchComputeDescriptor {
  pipeline: number | CasimirGpuResource;
  srvs?: Array<number | CasimirGpuResource>;
  uavs?: Array<number | CasimirGpuResource>;
  workgroups: [number, number, number];
  /** Up to 60 32-bit constants (Float32Array / Uint32Array / number[]) bound to register(b0) */
  constants?: Float32Array | Uint32Array | Int32Array | ArrayBuffer | number[];
}

export interface CasimirDenoiserPassDescriptor {
  backend: CasimirDenoiserBackend;
  colorIn: number | CasimirGpuResource;
  depth?: number | CasimirGpuResource;
  mvec?: number | CasimirGpuResource;
  diffAlbedo?: number | CasimirGpuResource;
  specAlbedo?: number | CasimirGpuResource;
  normalRough?: number | CasimirGpuResource;
  colorOut: number | CasimirGpuResource;
  resetHistory?: boolean | number;
  jitterX?: number;
  jitterY?: number;
  frameTimeDeltaMs?: number;
}

export interface CasimirRestirDiPassDescriptor {
  tlas: number | CasimirGpuResource;
  lightsBuffer: number | CasimirGpuResource;
  colorOut: number | CasimirGpuResource;
  lightCount: number;
  invViewProj: number[] | Float32Array;
  cameraPos: [number, number, number];
  useCanvasDepth?: boolean;
  resetHistory?: boolean;
  splitCompare?: boolean;
  splitRatio?: number;
  ambient?: number;
  exposure?: number;
  bias?: number;
}

export interface CasimirRestirGiPassDescriptor {
  tlas: number | CasimirGpuResource;
  colorOut: number | CasimirGpuResource;
  invViewProj: number[] | Float32Array;
  cameraPos: [number, number, number];
  sunDir?: [number, number, number];
  skyIntensity?: number;
  giStrength?: number;
  useCanvasDepth?: boolean;
  resetHistory?: boolean;
  splitCompare?: boolean;
  splitRatio?: number;
  exposure?: number;
  bias?: number;
}

export interface CasimirCompositeDescriptor {
  source: number | CasimirGpuResource;
  mode?: CasimirCompositeMode;
  opacity?: number;
}

export interface CasimirCommandEncoder {
  updateTLAS(tlas: number | CasimirGpuResource, instances: CasimirTlasInstance[]): this;
  dispatchCompute(desc: CasimirDispatchComputeDescriptor): this;
  runDenoiserPass(desc: CasimirDenoiserPassDescriptor): this;
  runRestirDiPass(desc: CasimirRestirDiPassDescriptor): this;
  runRestirGiPass(desc: CasimirRestirGiPassDescriptor): this;
  compositeToCanvas(desc: CasimirCompositeDescriptor): this;
  submit(active?: boolean): boolean;
}

export interface CasimirNativeGpuDevice {
  readonly isNative: boolean;
  readonly CANVAS_COLOR: number;
  readonly CANVAS_DEPTH: number;

  reset(): boolean;
  getAdapterInfo(): CasimirGpuAdapterInfo;
  getLastShaderDiag(): CasimirShaderDiagnostics;
  getLastError(): { seq: number; message: string };
  pushErrorScope(filter?: 'validation' | 'out-of-memory' | 'internal'): void;
  popErrorScope(waitFrames?: number): Promise<CasimirGpuError | null>;

  createBuffer(desc: CasimirBufferDescriptor): CasimirGpuResource;
  writeBuffer(buffer: number | CasimirGpuResource, offsetBytes: number, data: ArrayBuffer | ArrayBufferView | number[]): boolean;
  createTexture(desc?: CasimirTextureDescriptor): CasimirGpuResource;
  importWebGPUTexture(gpuTexture: { label?: string }): CasimirGpuResource;
  importWebGPUBuffer(gpuBuffer: { label?: string }): CasimirGpuResource;
  createShaderModule(desc: CasimirShaderModuleDescriptor): CasimirGpuResource;
  createBLAS(desc: CasimirBlasDescriptor): CasimirGpuResource;
  createTLAS(desc: CasimirTlasDescriptor): CasimirGpuResource;
  updateTLAS(tlas: number | CasimirGpuResource, instances: CasimirTlasInstance[]): boolean;
  createComputePipeline(desc: CasimirComputePipelineDescriptor): CasimirGpuResource;
  createCommandEncoder(): CasimirCommandEncoder;
  destroy(resource: number | CasimirGpuResource): boolean;
}

export declare const CASIMIR_GPU_USAGE: {
  readonly STORAGE: number;
  readonly INDEX: number;
  readonly VERTEX: number;
  readonly RT_BUILD: number;
  readonly COPY_DST: number;
};

export declare function isNativeGpuAvailable(): boolean;
export declare function requestCasimirGpuDevice(): CasimirNativeGpuDevice;
