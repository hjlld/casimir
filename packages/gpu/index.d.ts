export type Handle = number;
export type NumericArray = number[] | Float32Array | Int32Array | Uint32Array;
export type Backend = 'd3d12' | 'vulkan' | 'metal' | 'unsupported';
export interface CanvasTarget {
  width: number;
  height: number;
  style?: { cssText?: string };
  getContext(contextId: string, options?: Record<string, unknown>): unknown;
  remove?(): void;
}
export type TextureFormat =
  | 'rgba8unorm' | 'rgba8unorm-srgb' | 'bgra8unorm'
  | 'rgba16float' | 'rgba32float' | 'r32float' | 'rg16float' | 'rg32float'
  | 'r32uint' | 'rg32uint' | 'r8uint'
  | 'd32float' | 'd32float-s8uint' | 'depth32float' | 'depth32float-stencil8'
  | 'bc1-unorm' | 'bc1-unorm-srgb' | 'bc2-unorm' | 'bc2-unorm-srgb'
  | 'bc3-unorm' | 'bc3-unorm-srgb' | 'bc4-unorm' | 'bc5-unorm'
  | 'bc6h-uf16' | 'bc6h-sf16' | 'bc7-unorm' | 'bc7-unorm-srgb';
export type CompositeModeName = 'replace' | 'alpha' | 'additive' | 'multiply';
export type DenoiserBackendName = 'temporal' | 'fsr3' | 'dlss_rr' | 'dlss_sr';
export type ResourceKind =
  | 'buffer' | 'texture' | 'shader' | 'blas' | 'tlas'
  | 'pipeline' | 'fence' | 'recorder' | 'video-texture';

export interface GpuResource<K extends ResourceKind = ResourceKind> {
  readonly handle: Handle;
  readonly kind: K;
  destroy(): boolean;
}
export type BufferResource = GpuResource<'buffer'>;
export type TextureResource = GpuResource<'texture'> & {
  readonly width: number;
  readonly height: number;
  readonly depthOrArrayLayers: number;
  readonly mipLevelCount: number;
  readonly format: TextureFormat | string;
};
export type ShaderResource = GpuResource<'shader'>;
export type PipelineResource = GpuResource<'pipeline'>;
export type BlasResource = GpuResource<'blas'>;
export type TlasResource = GpuResource<'tlas'>;
export type FenceResource = GpuResource<'fence'>;
export type Resource = GpuResource | BufferResource | TextureResource | ShaderResource
  | PipelineResource | BlasResource | TlasResource | FenceResource | RecorderResource;
export type ResourceRef<T extends GpuResource = GpuResource> = T | Handle;

export const BufferUsage: Readonly<{
  STORAGE: number; INDEX: number; VERTEX: number; RT_BUILD: number;
  COPY_DST: number; COPY_SRC: number; INDIRECT_ARGUMENT: number;
}>;
export const TextureUsage: Readonly<{
  SAMPLED: number; STORAGE: number; RENDER_ATTACHMENT: number;
  DEPTH_STENCIL: number; SHADING_RATE: number; COPY_DST: number;
}>;
export const RasterFlags: Readonly<{ CONSERVATIVE: number; ROV: number; WIREFRAME: number }>;
export const BlasFlags: Readonly<{ PREFER_FAST_BUILD: number; ALLOW_UPDATE: number }>;
export const FrameOpcode: Readonly<Record<string, number>>;
export const CompositeMode: Readonly<{
  REPLACE: number; ALPHA: number; ADDITIVE: number; MULTIPLY: number;
  PRESERVE_SOURCE_ALPHA: number;
}>;
export const DenoiserBackend: Readonly<{
  TEMPORAL: number; FSR3: number; DLSS_RR: number; DLSS_SR: number;
}>;
export const ShadingRate: Readonly<{
  RATE_1X1: number; RATE_1X2: number; RATE_2X1: number; RATE_2X2: number;
  RATE_2X4: number; RATE_4X2: number; RATE_4X4: number;
}>;
export const ShadingRateCombiner: Readonly<{
  PASSTHROUGH: number; OVERRIDE: number; MIN: number; MAX: number; SUM: number;
}>;
export const VertexFormat: Readonly<{
  FLOAT: number; FLOAT2: number; FLOAT3: number; FLOAT4: number;
  UINT: number; UINT2: number; UINT3: number; UINT4: number; UCHAR4_NORMALIZED: number;
}>;
export const DepthFunc: Readonly<{
  NEVER: number; LESS: number; EQUAL: number; LESS_EQUAL: number;
  GREATER: number; NOT_EQUAL: number; GREATER_EQUAL: number; ALWAYS: number;
}>;
export const CullMode: Readonly<{ NONE: number; FRONT: number; BACK: number }>;
export const BlendMode: Readonly<{ OPAQUE: number; ALPHA: number; ADDITIVE: number }>;
export const GpuTextureFormat: Readonly<{
  RGBA8_UNORM: number; RGBA16_FLOAT: number; R32_FLOAT: number; RG16_FLOAT: number;
  BGRA8_UNORM: number; R32_UINT: number; RG32_UINT: number; R8_UINT: number; D32_FLOAT: number;
  BC6H_UF16: number; BC7_UNORM: number; BC1_UNORM: number; BC1_UNORM_SRGB: number;
  BC3_UNORM: number; INVALID: number;
}>;

export interface BufferDescriptor {
  sizeBytes: number; usage?: number; data?: ArrayBufferView | ArrayBuffer;
  structureStride?: number; bindless?: boolean; label?: string;
}
export interface TextureDescriptor {
  width?: number; height?: number; format: TextureFormat; usage?: number;
  mipLevels?: number; arrayLayers?: number; isCube?: boolean;
  bindless?: boolean; label?: string;
}
export interface TransientTextureDescriptor extends TextureDescriptor {
  aliasGroup?: number; lifetimeStartPass?: number; lifetimeEndPass?: number;
}
export interface TextureWriteDescriptor {
  mipLevel?: number; arrayLayer?: number; originX?: number; originY?: number;
  width: number; height: number; bytesPerRow: number;
}
export interface ShaderModuleDescriptor {
  source?: string | ArrayBuffer | ArrayBufferView; code?: string | ArrayBuffer | ArrayBufferView;
  dxil?: ArrayBuffer | ArrayBufferView; isDxil?: boolean;
  entryPoint: string; target: string; stage?: 'vertex' | 'fragment' | 'compute' | 'anyhit' | number;
  compileFlags?: number; hlslVersion?: 2018 | 2021; optimizationLevel?: 0 | 1 | 2 | 3;
  sourceLanguage?: number; targetLanguage?: number; securityFlags?: number;
  maxSourceBytes?: number; maxLoopDepth?: number;
}
export interface RayTracingPipelineDescriptor {
  rayGenShader: ResourceRef<ShaderResource>;
  missShader: ResourceRef<ShaderResource>;
  closestHitShader: ResourceRef<ShaderResource>;
  anyHitShader?: ResourceRef<ShaderResource>;
  rayGenExport?: string; missExport?: string; closestHitExport?: string;
  anyHitExport?: string; hitGroupName?: string;
  maxPayloadBytes?: number; maxAttributeBytes?: number;
  maxTraceRecursionDepth?: number;
}
export interface BlasDescriptor {
  vertexBuffer: ResourceRef<BufferResource>;
  vertexCount: number; vertexStride?: number; vertexByteOffset?: number;
  indexBuffer?: ResourceRef<BufferResource>;
  indexByteOffset?: number; indexCount?: number;
  flags?: number; allowUpdate?: boolean;
  opaque?: boolean; geometryFlags?: number;
}
export interface ShaderDiagnostic {
  seq: number; shaderHandle: number; ok: boolean; warningCount: number; message: string;
  expectedShaderHandle?: number; staleDiagnostic?: boolean;
}
export interface ShaderReflectionVariable {
  name: string; startOffset: number; sizeBytes: number;
  varType: 'float' | 'int' | 'uint' | 'bool' | 'struct';
  rows: number; columns: number; elements: number;
}
export interface ShaderCBufferReflection {
  name: string; bindPoint: number; space: number; sizeBytes: number;
  vars: ShaderReflectionVariable[];
}
export interface ShaderResourceReflection {
  name: string; type: number; bindPoint: number; space: number; bindCount: number;
}
export interface ShaderReflection {
  ok: true; shaderHandle: number;
  inputs: Array<{
    semanticName: string; semanticIndex: number; mask: number;
    componentType: number; dxgiFormat: number;
  }>;
  cbuffers: ShaderCBufferReflection[];
  resources: ShaderResourceReflection[];
}
export interface CBufferPackerOptions {
  reflection?: ShaderReflection; cbuffer?: string; name?: string;
  bindPoint?: number; alignment?: number;
}
export class CBufferPacker {
  constructor(reflection: ShaderReflection | CBufferPackerOptions, options?: CBufferPackerOptions);
  readonly name: string;
  readonly bindPoint: number;
  readonly logicalSizeBytes: number;
  readonly alignment: number;
  readonly byteLength: number;
  readonly variables: readonly Readonly<ShaderReflectionVariable>[];
  set(name: string, value: number | boolean | ArrayLike<number | boolean> |
    Float32Array | Int32Array | Uint32Array | DataView): this;
  toUint8Array(): Uint8Array;
  writeToBuffer(device: NativeGpuDevice, buffer: ResourceRef<BufferResource>, dstOffset?: number): boolean;
}

export interface NativeGpuDevice {
  readonly isNative: boolean;
  readonly backend: Backend;
  readonly canvasColor: Handle;
  readonly canvasDepth: Handle;
  bindCanvas(canvas: CanvasTarget | null): boolean;
  pumpFrame(): boolean;
  waitForShader(shader: ResourceRef<ShaderResource>, options?: {
    maxFrames?: number;
    label?: string;
  }): Promise<{ diagnostic: ShaderDiagnostic; reflection: ShaderReflection | null }>;
  reset(): boolean;
  getResetGeneration(): number;
  getAdapterInfo(): AdapterInfo;
  getMemoryStats(): {
    transientHeapBytes: number; transientSavedBytes: number;
    textureCommittedBytes: number; videoMemoryBudgetBytes: number;
    videoMemoryUsageBytes: number;
  };
  getPassTimings(): Record<string, unknown> | null;
  setTargetCanvasSize(width: number, height: number): boolean;
  getLastError(): {
    seq: number; code: string; category: string; phase: string;
    context: string; message: string; timestampMs?: number;
  };
  getErrorHistory(sinceSeq?: number): { errorSeq: number; recentErrors: unknown[] };
  clearLastError(): boolean;
  getLastShaderDiag(shader?: ResourceRef<ShaderResource> | null): ShaderDiagnostic;
  getShaderReflection(shader: ResourceRef<ShaderResource>): ShaderReflection | null;
  getDescriptorIndex(resource: ResourceRef, viewKind?: 'srv' | 'uav'): number;
  createBuffer(descriptor: BufferDescriptor): BufferResource;
  writeBuffer(buffer: ResourceRef<BufferResource>, offsetBytes: number, data: ArrayBufferView): boolean;
  readbackBufferAsync(
    buffer: ResourceRef<BufferResource>, offsetBytes?: number, sizeBytes?: number,
    options?: { requestId?: number; maxAttempts?: number; intervalMs?: number },
  ): Promise<Uint8Array>;
  getBufferReadback(): {
    valid?: boolean; requestId: number; status: number;
    seq: number; data: Uint8Array;
  } | null;
  createTexture(descriptor: TextureDescriptor): TextureResource;
  createTransientTexture(descriptor: TransientTextureDescriptor): TextureResource;
  writeTexture(texture: ResourceRef<TextureResource>, descriptor: TextureWriteDescriptor, data: ArrayBufferView): boolean;
  importWebGPUTexture(texture: unknown): TextureResource;
  importWebGPUBuffer(buffer: unknown): BufferResource;
  importWebGpuResource(label: string, isBuffer?: boolean): BufferResource | TextureResource;
  createShaderModule(descriptor: ShaderModuleDescriptor): ShaderResource;
  createGraphicsPipeline(descriptor: Record<string, unknown>): PipelineResource;
  createComputePipeline(descriptor: { shader: ResourceRef<ShaderResource>; bindless?: boolean }): PipelineResource;
  createMeshPipeline(descriptor: Record<string, unknown>): PipelineResource;
  createRayTracingPipeline(descriptor: RayTracingPipelineDescriptor): PipelineResource;
  createBLAS(descriptor: BlasDescriptor): BlasResource;
  updateBLAS(blas: ResourceRef<BlasResource>, descriptor: BlasDescriptor): boolean;
  createTLAS(descriptor: { instances: TlasInstance[] }): TlasResource;
  updateTLAS(tlas: ResourceRef<TlasResource>, instances: TlasInstance[]): boolean;
  createFence(initialValue?: number): FenceResource;
  createCommandEncoder(options?: { binary?: boolean }): BinaryCommandEncoder;
  submitCommands(commands: readonly Record<string, unknown>[], active?: boolean): boolean;
  submitBinaryCommands(commands: ArrayBuffer | ArrayBufferView, active?: boolean): boolean;
  destroy(resource: ResourceRef): boolean;
  loadAssetToBuffer(uri: string, buffer: ResourceRef<BufferResource>, options?: Record<string, unknown>): boolean;
  loadAssetToTexture(uri: string, texture: ResourceRef<TextureResource>, options?: Record<string, unknown>): boolean;
  createVideoTexture(uri: string, descriptor?: Record<string, unknown>): TextureResource;
  transcodeCompressedTexture(data: ArrayBufferView | ArrayBuffer): TextureResource;
  transcodeAndUploadCompressedTexture(data: ArrayBufferView | ArrayBuffer): TextureResource;
  decodeCompressedTexture(descriptor: Record<string, unknown>): TextureResource;
  decodeAndUploadCompressedTexture(descriptor: Record<string, unknown>): TextureResource;
  getCompressedTextureState(texture: ResourceRef<TextureResource>): Record<string, unknown> | null;
  createHardwareRecorder(descriptor: Record<string, unknown>): RecorderResource;
  addRecorderAudioTrack(recorder: ResourceRef<RecorderResource>, descriptor: RecorderAudioTrack): boolean;
  recordTexture(recorder: ResourceRef<RecorderResource>, texture: ResourceRef<TextureResource>, frameIndex?: number): boolean;
  finishHardwareRecorder(recorder: ResourceRef<RecorderResource>): boolean;
  getRecorderStats(recorder: ResourceRef<RecorderResource>): RecorderStats;
}

export interface VendorAdapterInfo {
  slVersion: string;
  dlssVersion: string;
  dlssRrVersion: string;
  fsrUpscaleVersion: string;
  fsrFrameGenVersion: string;
  reflexMode: 0 | 1 | 2 | number;
  dlssSrEvaluated: boolean;
  dlssRrEvaluated: boolean;
  fsr3Evaluated: boolean;
}
export interface AdapterInfo extends Record<string, unknown> {
  valid: boolean;
  vendorId: number;
  api: string;
  dxrTier: number;
  shaderModel: number;
  deviceName: string;
  features: Record<string, boolean> & {
    dlss: boolean;
    dlssRayReconstruction: boolean;
    dlssFrameGen: boolean;
    reflex: boolean;
    fsr3: boolean;
    fsr3FrameGen: boolean;
  };
  vendor: VendorAdapterInfo;
}

export interface TlasInstance {
  blas: ResourceRef<BlasResource>; instanceId?: number; mask?: number; flags?: number;
  transform?: ArrayLike<number>;
}
export interface RecorderAudioTrack {
  assetUri: string; startSec?: number; volume?: number; loop?: boolean;
}
export interface RecorderStats {
  backend: string; zeroCopyInput: boolean; cpuPixelReadback: boolean;
  encodedFrames: number; droppedFrames: number; avgEncodeMs: number;
  codec: string; hdr10Bit: boolean; audioTrackCount?: number;
}
export interface RecorderResource extends GpuResource<'recorder'> {
  readonly audioTrackCount: number;
  addAudioTrack(descriptor: RecorderAudioTrack): boolean;
  recordTexture(texture: ResourceRef<TextureResource>, frameIndex?: number): boolean;
  finish(): boolean; getStats(): RecorderStats;
}

export interface CommandConstants { constants?: ArrayLike<number>; }
export interface DispatchDescriptor extends CommandConstants {
  pipeline: ResourceRef<PipelineResource>; srvs?: ResourceRef[]; uavs?: ResourceRef[];
  workgroups?: [number, number, number] | ArrayLike<number>;
  x?: number; y?: number; z?: number;
}
export interface SimpleDispatchDescriptor extends CommandConstants {
  pipeline: ResourceRef<PipelineResource>;
  workgroups?: [number, number, number] | ArrayLike<number>;
  x?: number; y?: number; z?: number;
}
export interface RenderPassDescriptor {
  colors?: Array<{
    texture: ResourceRef<TextureResource>; loadOp?: 'load' | 'clear'; clear?: ArrayLike<number>;
  }>;
  depth?: { texture: ResourceRef<TextureResource>; loadOp?: 'load' | 'clear'; clear?: number } | ResourceRef<TextureResource>;
  depthLoadOp?: 'load' | 'clear'; depthClear?: number;
  stencil?: { loadOp?: 'load' | 'clear'; clear?: number };
  stencilLoadOp?: 'load' | 'clear'; stencilClear?: number;
  vrs?: {
    texture?: ResourceRef<TextureResource>; shadingRateImage?: ResourceRef<TextureResource>;
    baseRate?: string; baseShadingRate?: number | string;
    combiner?: number | string; shadingRateCombiner?: number | string;
  };
  shadingRateImage?: ResourceRef<TextureResource>;
  baseShadingRate?: number | string; shadingRateCombiner?: number | string;
}
export interface DrawIndexedDescriptor {
  pipeline: ResourceRef<PipelineResource>;
  vertexBuffers?: Array<ResourceRef<BufferResource> | { buffer: ResourceRef<BufferResource>; offset?: number; stride?: number }>;
  vertexBufferHandles?: ResourceRef<BufferResource>[]; vertexBufferOffsets?: ArrayLike<number>;
  vertexBufferStrides?: ArrayLike<number>;
  indexBuffer?: ResourceRef<BufferResource>; indexFormat?: 'uint16' | 'uint32' | 0 | 1;
  indexOffsetBytes?: number; indexCount?: number; indexOrVertexCount?: number;
  instanceCount?: number; firstIndex?: number; firstIndexOrVertex?: number; baseVertex?: number;
  cbvHandles?: ResourceRef<BufferResource>[]; cbvOffsets?: ArrayLike<number>;
  instanceBuffer?: ResourceRef<BufferResource>; instanceBufferOffset?: number;
  srvs?: ResourceRef[]; srvTextures?: ResourceRef[]; samplerModes?: ArrayLike<number>;
}
export interface ExecuteIndirectDescriptor extends CommandConstants {
  kind?: 'compute' | 'mesh' | 0 | 1; pipeline: ResourceRef<PipelineResource>;
  argsBuffer: ResourceRef<BufferResource>; argsOffsetBytes?: number;
  maxCommandCount?: number; countBuffer?: ResourceRef<BufferResource>; countOffsetBytes?: number;
}
export interface OverlapDescriptor { overlap?: boolean; }
export type ReflexModeName = 'off' | 'on' | 'boost';
export interface StepVideoTextureOptions {
  frameIndex?: number;
  loop?: boolean;
  playbackTimeSec?: number;
}
export class BinaryCommandEncoder {
  dispatchCompute(descriptor: DispatchDescriptor): this;
  beginRenderPass(descriptor: RenderPassDescriptor): this;
  endRenderPass(): this;
  setViewportScissor(descriptor: {
    x?: number; y?: number; width?: number; height?: number;
    minDepth?: number; maxDepth?: number; scissorLeft?: number; scissorTop?: number;
    scissorRight?: number; scissorBottom?: number;
  }): this;
  drawIndexed(descriptor: DrawIndexedDescriptor): this;
  dispatchMesh(descriptor: SimpleDispatchDescriptor): this;
  dispatchAsyncCompute(descriptor: SimpleDispatchDescriptor): this;
  dispatchRays(descriptor: SimpleDispatchDescriptor & {
    output?: ResourceRef<TextureResource | BufferResource>;
    outputTexture?: ResourceRef<TextureResource>;
    width: number; height: number; depth?: number;
  }): this;
  executeIndirect(descriptor: ExecuteIndirectDescriptor): this;
  queueSignal(queue: 'direct' | 'compute' | 'async' | 0 | 1, fence: ResourceRef<FenceResource>, value?: number | bigint): this;
  queueWait(queue: 'direct' | 'compute' | 'async' | 0 | 1, fence: ResourceRef<FenceResource>, value?: number | bigint): this;
  acquireTransientTexture(texture: ResourceRef<TextureResource>): this;
  releaseTransientTexture(texture: ResourceRef<TextureResource>): this;
  timestampMarker(descriptor: { passId: number; phase?: 'begin' | 'end'; name: string }): this;
  createBLAS(descriptor: BlasDescriptor): this;
  updateBLAS(blas: ResourceRef<BlasResource>, descriptor: BlasDescriptor): this;
  updateTLAS(tlas: ResourceRef<TlasResource>, instances?: TlasInstance[]): this;
  readbackBuffer(buffer: ResourceRef<BufferResource>, descriptor: {
    offsetBytes?: number; dataBytes: number; requestId: number;
  }): this;
  runDenoiserPass(descriptor: Record<string, unknown> & { backend?: DenoiserBackendName | number }): this;
  runRestirDiPass(descriptor: Record<string, unknown> & {
    tlas: ResourceRef<TlasResource>; lightsBuffer: ResourceRef<BufferResource>;
    colorOut: ResourceRef<TextureResource>;
  }): this;
  runRestirGiPass(descriptor: Record<string, unknown> & {
    tlas: ResourceRef<TlasResource>; colorOut: ResourceRef<TextureResource>;
  }): this;
  compositeToCanvas(descriptor: {
    source: ResourceRef<TextureResource>; mode?: CompositeModeName;
    opacity?: number; preserveSourceAlpha?: boolean;
  }): this;
  createTransientTexture(descriptor: TransientTextureDescriptor & { handle: ResourceRef<TextureResource> }): this;
  setReflexMode(mode: ReflexModeName | 0 | 1 | 2): this;
  stepVideoTexture(
    texture: ResourceRef<TextureResource>,
    options?: StepVideoTextureOptions,
  ): this;
  finish(): Uint8Array;
  submit(active?: boolean): boolean;
}

export function isNativeGpuSupported(): boolean;
export const NativeGpuDevice: { readonly prototype: NativeGpuDevice };
export function requestNativeDevice(options?: { canvas?: CanvasTarget | null }): NativeGpuDevice;
export default requestNativeDevice;
