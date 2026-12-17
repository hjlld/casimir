/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Names the handle values used by the Casimir SDK.
 */

export type Handle = number;
/**
 * Names the numeric array values used by the Casimir SDK.
 */

export type NumericArray = number[] | Float32Array | Int32Array | Uint32Array;
/**
 * Names the backend values used by the Casimir SDK.
 */

export type Backend = 'd3d12' | 'vulkan' | 'metal' | 'unsupported';
/**
 * Defines the fields required to configure or inspect canvas target.
 */

export interface CanvasTarget {
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height: number;
  /**
   * The style setting or value used by CanvasTarget.
   */

  style?: { cssText?: string };
  /**
   * Returns the context represented by this CanvasTarget.
   * @param {string} contextId - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  getContext(contextId: string, options?: Record<string, JsonValue>): JsonValue;
  /**
   * Removes the identified item from this CanvasTarget.
   * @returns {void} Completes without returning a value.
   */
  remove?(): void;
}
/**
 * Names the texture format values used by the Casimir SDK.
 */

export type TextureFormat =
  | 'rgba8unorm' | 'rgba8unorm-srgb' | 'bgra8unorm'
  | 'rgba16float' | 'rgba32float' | 'r32float' | 'rg16float' | 'rg32float'
  | 'r32uint' | 'rg32uint' | 'r8uint'
  | 'd32float' | 'd32float-s8uint' | 'depth32float' | 'depth32float-stencil8'
  | 'bc1-unorm' | 'bc1-unorm-srgb' | 'bc2-unorm' | 'bc2-unorm-srgb'
  | 'bc3-unorm' | 'bc3-unorm-srgb' | 'bc4-unorm' | 'bc5-unorm'
  | 'bc6h-uf16' | 'bc6h-sf16' | 'bc7-unorm' | 'bc7-unorm-srgb';
/**
 * Names the composite mode name values used by the Casimir SDK.
 */

export type CompositeModeName = 'replace' | 'alpha' | 'additive' | 'multiply';
/**
 * Names the denoiser backend name values used by the Casimir SDK.
 */

export type DenoiserBackendName = 'temporal' | 'fsr3' | 'dlss_rr' | 'dlss_sr';
/**
 * Names the resource kind values used by the Casimir SDK.
 */

export type ResourceKind =
  | 'buffer' | 'texture' | 'shader' | 'blas' | 'tlas'
  | 'pipeline' | 'fence' | 'recorder' | 'video-texture';

/**
 * Defines the fields required to configure or inspect gpu resource.
 */

export interface GpuResource<K extends ResourceKind = ResourceKind> {
  /**
   * The handle setting or value used by GpuResource.
   */

  readonly handle: Handle;
  /**
   * The kind setting or value used by GpuResource.
   */

  readonly kind: K;
  /**
   * Releases native resources held by this GpuResource.
   * @returns {boolean} Returns the result produced by the operation.
   */
  destroy(): boolean;
}
/**
 * Names the buffer resource values used by the Casimir SDK.
 */

export type BufferResource = GpuResource<'buffer'>;
/**
 * Names the texture resource values used by the Casimir SDK.
 */

export type TextureResource = GpuResource<'texture'> & {
  readonly width: number;
  readonly height: number;
  readonly depthOrArrayLayers: number;
  readonly mipLevelCount: number;
  readonly format: TextureFormat | string;
};
/**
 * Names the shader resource values used by the Casimir SDK.
 */

export type ShaderResource = GpuResource<'shader'>;
/**
 * Names the pipeline resource values used by the Casimir SDK.
 */

export type PipelineResource = GpuResource<'pipeline'>;
/**
 * Names the blas resource values used by the Casimir SDK.
 */

export type BlasResource = GpuResource<'blas'>;
/**
 * Names the tlas resource values used by the Casimir SDK.
 */

export type TlasResource = GpuResource<'tlas'>;
/**
 * Names the fence resource values used by the Casimir SDK.
 */

export type FenceResource = GpuResource<'fence'>;
/**
 * Names the resource values used by the Casimir SDK.
 */

export type Resource = GpuResource | BufferResource | TextureResource | ShaderResource
  | PipelineResource | BlasResource | TlasResource | FenceResource | RecorderResource;
/**
 * Names the resource ref values used by the Casimir SDK.
 */

export type ResourceRef<T extends GpuResource = GpuResource> = T | Handle;

/**
 * Constants or factory values exported as BufferUsage.
 */

export const BufferUsage: Readonly<{
  STORAGE: number; INDEX: number; VERTEX: number; RT_BUILD: number;
  COPY_DST: number; COPY_SRC: number; INDIRECT_ARGUMENT: number;
}>;
/**
 * Constants or factory values exported as TextureUsage.
 */

export const TextureUsage: Readonly<{
  SAMPLED: number; STORAGE: number; RENDER_ATTACHMENT: number;
  DEPTH_STENCIL: number; SHADING_RATE: number; COPY_DST: number;
}>;
/**
 * Constants or factory values exported as RasterFlags.
 */

export const RasterFlags: Readonly<{ CONSERVATIVE: number; ROV: number; WIREFRAME: number }>;
/**
 * Constants or factory values exported as BlasFlags.
 */

export const BlasFlags: Readonly<{ PREFER_FAST_BUILD: number; ALLOW_UPDATE: number }>;
/**
 * Constants or factory values exported as FrameOpcode.
 */

export const FrameOpcode: Readonly<Record<string, number>>;
/**
 * Constants or factory values exported as CompositeMode.
 */

export const CompositeMode: Readonly<{
  REPLACE: number; ALPHA: number; ADDITIVE: number; MULTIPLY: number;
  PRESERVE_SOURCE_ALPHA: number;
}>;
/**
 * Constants or factory values exported as DenoiserBackend.
 */

export const DenoiserBackend: Readonly<{
  TEMPORAL: number; FSR3: number; DLSS_RR: number; DLSS_SR: number;
}>;
/**
 * Constants or factory values exported as ShadingRate.
 */

export const ShadingRate: Readonly<{
  RATE_1X1: number; RATE_1X2: number; RATE_2X1: number; RATE_2X2: number;
  RATE_2X4: number; RATE_4X2: number; RATE_4X4: number;
}>;
/**
 * Constants or factory values exported as ShadingRateCombiner.
 */

export const ShadingRateCombiner: Readonly<{
  PASSTHROUGH: number; OVERRIDE: number; MIN: number; MAX: number; SUM: number;
}>;
/**
 * Constants or factory values exported as VertexFormat.
 */

export const VertexFormat: Readonly<{
  FLOAT: number; FLOAT2: number; FLOAT3: number; FLOAT4: number;
  UINT: number; UINT2: number; UINT3: number; UINT4: number; UCHAR4_NORMALIZED: number;
}>;
/**
 * Constants or factory values exported as DepthFunc.
 */

export const DepthFunc: Readonly<{
  NEVER: number; LESS: number; EQUAL: number; LESS_EQUAL: number;
  GREATER: number; NOT_EQUAL: number; GREATER_EQUAL: number; ALWAYS: number;
}>;
/**
 * Constants or factory values exported as CullMode.
 */

export const CullMode: Readonly<{ NONE: number; FRONT: number; BACK: number }>;
/**
 * Constants or factory values exported as BlendMode.
 */

export const BlendMode: Readonly<{ OPAQUE: number; ALPHA: number; ADDITIVE: number }>;
/**
 * Constants or factory values exported as GpuTextureFormat.
 */

export const GpuTextureFormat: Readonly<{
  RGBA8_UNORM: number; RGBA16_FLOAT: number; R32_FLOAT: number; RG16_FLOAT: number;
  BGRA8_UNORM: number; R32_UINT: number; RG32_UINT: number; R8_UINT: number; D32_FLOAT: number;
  BC6H_UF16: number; BC7_UNORM: number; BC1_UNORM: number; BC1_UNORM_SRGB: number;
  BC3_UNORM: number; INVALID: number;
}>;

/**
 * Defines the fields required to configure or inspect buffer descriptor.
 */

export interface BufferDescriptor {
  /**
   * Allocation size in bytes.
   */

  sizeBytes: number;
  /**
   * Bit mask of usage flags accepted by this resource.
   */

  usage?: number;
  /**
   * Initial contents stored in the resource or object.
   */

  data?: ArrayBufferView | ArrayBuffer;
  /**
   * Distance in bytes between adjacent structured elements.
   */

  structureStride?: number;
  /**
   * The bindless setting or value used by BufferDescriptor.
   */

  bindless?: boolean;
  /**
   * Human-readable label retained for diagnostics.
   */

  label?: string;
}
/**
 * Defines the fields required to configure or inspect texture descriptor.
 */

export interface TextureDescriptor {
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * Storage or pixel format of the resource.
   */

  format: TextureFormat;
  /**
   * Bit mask of usage flags accepted by this resource.
   */

  usage?: number;
  /**
   * The mip levels setting or value used by TextureDescriptor.
   */

  mipLevels?: number;
  /**
   * The array layers setting or value used by TextureDescriptor.
   */

  arrayLayers?: number;
  /**
   * Controls whether TextureDescriptor uses cube.
   */

  isCube?: boolean;
  /**
   * The bindless setting or value used by TextureDescriptor.
   */

  bindless?: boolean;
  /**
   * Human-readable label retained for diagnostics.
   */

  label?: string;
}
/**
 * Defines the fields required to configure or inspect transient texture descriptor.
 */

export interface TransientTextureDescriptor extends TextureDescriptor {
  /**
   * The alias group setting or value used by TransientTextureDescriptor.
   */

  aliasGroup?: number;
  /**
   * The lifetime start pass setting or value used by TransientTextureDescriptor.
   */

  lifetimeStartPass?: number;
  /**
   * The lifetime end pass setting or value used by TransientTextureDescriptor.
   */

  lifetimeEndPass?: number;
}
/**
 * Defines the fields required to configure or inspect texture write descriptor.
 */

export interface TextureWriteDescriptor {
  /**
   * The mip level setting or value used by TextureWriteDescriptor.
   */

  mipLevel?: number;
  /**
   * The array layer setting or value used by TextureWriteDescriptor.
   */

  arrayLayer?: number;
  /**
   * The origin x setting or value used by TextureWriteDescriptor.
   */

  originX?: number;
  /**
   * The origin y setting or value used by TextureWriteDescriptor.
   */

  originY?: number;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height: number;
  /**
   * The bytes Per Row value in bytes for TextureWriteDescriptor.
   */

  bytesPerRow: number;
}
/**
 * Defines the fields required to configure or inspect shader module descriptor.
 */

export interface ShaderModuleDescriptor {
  /**
   * The source setting or value used by ShaderModuleDescriptor.
   */

  source?: string | ArrayBuffer | ArrayBufferView;
  /**
   * The code setting or value used by ShaderModuleDescriptor.
   */

  code?: string | ArrayBuffer | ArrayBufferView;
  /**
   * The dxil setting or value used by ShaderModuleDescriptor.
   */

  dxil?: ArrayBuffer | ArrayBufferView;
  /**
   * Controls whether ShaderModuleDescriptor uses dxil.
   */

  isDxil?: boolean;
  /**
   * The entry point setting or value used by ShaderModuleDescriptor.
   */

  entryPoint: string;
  /**
   * The target setting or value used by ShaderModuleDescriptor.
   */

  target: string;
  /**
   * The stage setting or value used by ShaderModuleDescriptor.
   */

  stage?: 'vertex' | 'fragment' | 'compute' | 'anyhit' | number;
  /**
   * The compile flags setting or value used by ShaderModuleDescriptor.
   */

  compileFlags?: number;
  /**
   * The hlsl version setting or value used by ShaderModuleDescriptor.
   */

  hlslVersion?: 2018 | 2021;
  /**
   * The optimization level setting or value used by ShaderModuleDescriptor.
   */

  optimizationLevel?: 0 | 1 | 2 | 3;
  /**
   * The source language setting or value used by ShaderModuleDescriptor.
   */

  sourceLanguage?: number;
  /**
   * The target language setting or value used by ShaderModuleDescriptor.
   */

  targetLanguage?: number;
  /**
   * The security flags setting or value used by ShaderModuleDescriptor.
   */

  securityFlags?: number;
  /**
   * The max Source Bytes value in bytes for ShaderModuleDescriptor.
   */

  maxSourceBytes?: number;
  /**
   * The max loop depth setting or value used by ShaderModuleDescriptor.
   */

  maxLoopDepth?: number;
}
/**
 * Defines the fields required to configure or inspect ray tracing pipeline descriptor.
 */

export interface RayTracingPipelineDescriptor {
  /**
   * The ray gen shader setting or value used by RayTracingPipelineDescriptor.
   */

  rayGenShader: ResourceRef<ShaderResource>;
  /**
   * The miss shader setting or value used by RayTracingPipelineDescriptor.
   */

  missShader: ResourceRef<ShaderResource>;
  /**
   * The closest hit shader setting or value used by RayTracingPipelineDescriptor.
   */

  closestHitShader: ResourceRef<ShaderResource>;
  /**
   * The any hit shader setting or value used by RayTracingPipelineDescriptor.
   */

  anyHitShader?: ResourceRef<ShaderResource>;
  /**
   * The ray gen export setting or value used by RayTracingPipelineDescriptor.
   */

  rayGenExport?: string;
  /**
   * The miss export setting or value used by RayTracingPipelineDescriptor.
   */

  missExport?: string;
  /**
   * The closest hit export setting or value used by RayTracingPipelineDescriptor.
   */

  closestHitExport?: string;
  /**
   * The any hit export setting or value used by RayTracingPipelineDescriptor.
   */

  anyHitExport?: string;
  /**
   * The hit group name setting or value used by RayTracingPipelineDescriptor.
   */

  hitGroupName?: string;
  /**
   * The max Payload Bytes value in bytes for RayTracingPipelineDescriptor.
   */

  maxPayloadBytes?: number;
  /**
   * The max Attribute Bytes value in bytes for RayTracingPipelineDescriptor.
   */

  maxAttributeBytes?: number;
  /**
   * The max trace recursion depth setting or value used by RayTracingPipelineDescriptor.
   */

  maxTraceRecursionDepth?: number;
}
/**
 * Defines the fields required to configure or inspect blas descriptor.
 */

export interface BlasDescriptor {
  /**
   * The vertex buffer setting or value used by BlasDescriptor.
   */

  vertexBuffer: ResourceRef<BufferResource>;
  /**
   * The vertex count setting or value used by BlasDescriptor.
   */

  vertexCount: number;
  /**
   * The vertex stride setting or value used by BlasDescriptor.
   */

  vertexStride?: number;
  /**
   * The vertex Byte Offset value in bytes for BlasDescriptor.
   */

  vertexByteOffset?: number;
  /**
   * The index buffer setting or value used by BlasDescriptor.
   */

  indexBuffer?: ResourceRef<BufferResource>;
  /**
   * The index Byte Offset value in bytes for BlasDescriptor.
   */

  indexByteOffset?: number;
  /**
   * The index count setting or value used by BlasDescriptor.
   */

  indexCount?: number;
  /**
   * The flags setting or value used by BlasDescriptor.
   */

  flags?: number;
  /**
   * The allow update setting or value used by BlasDescriptor.
   */

  allowUpdate?: boolean;
  /**
   * The opaque setting or value used by BlasDescriptor.
   */

  opaque?: boolean;
  /**
   * The geometry flags setting or value used by BlasDescriptor.
   */

  geometryFlags?: number;
}
/**
 * Defines the fields required to configure or inspect shader diagnostic.
 */

export interface ShaderDiagnostic {
  /**
   * The seq setting or value used by ShaderDiagnostic.
   */

  seq: number;
  /**
   * The shader handle setting or value used by ShaderDiagnostic.
   */

  shaderHandle: number;
  /**
   * The ok setting or value used by ShaderDiagnostic.
   */

  ok: boolean;
  /**
   * The warning count setting or value used by ShaderDiagnostic.
   */

  warningCount: number;
  /**
   * The message setting or value used by ShaderDiagnostic.
   */

  message: string;
  /**
   * The expected shader handle setting or value used by ShaderDiagnostic.
   */

  expectedShaderHandle?: number;
  /**
   * The stale diagnostic setting or value used by ShaderDiagnostic.
   */

  staleDiagnostic?: boolean;
}
/**
 * Defines the fields required to configure or inspect shader reflection variable.
 */

export interface ShaderReflectionVariable {
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * The start offset setting or value used by ShaderReflectionVariable.
   */

  startOffset: number;
  /**
   * Allocation size in bytes.
   */

  sizeBytes: number;
  /**
   * The var type setting or value used by ShaderReflectionVariable.
   */

  varType: 'float' | 'int' | 'uint' | 'bool' | 'struct';
  /**
   * The rows setting or value used by ShaderReflectionVariable.
   */

  rows: number;
  /**
   * The columns setting or value used by ShaderReflectionVariable.
   */

  columns: number;
  /**
   * The elements setting or value used by ShaderReflectionVariable.
   */

  elements: number;
}
/**
 * Defines the fields required to configure or inspect shader cbuffer reflection.
 */

export interface ShaderCBufferReflection {
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * The bind point setting or value used by ShaderCBufferReflection.
   */

  bindPoint: number;
  /**
   * The space setting or value used by ShaderCBufferReflection.
   */

  space: number;
  /**
   * Allocation size in bytes.
   */

  sizeBytes: number;
  /**
   * The vars setting or value used by ShaderCBufferReflection.
   */

  vars: ShaderReflectionVariable[];
}
/**
 * Defines the fields required to configure or inspect shader resource reflection.
 */

export interface ShaderResourceReflection {
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Kind or type selected for this value.
   */

  type: number;
  /**
   * The bind point setting or value used by ShaderResourceReflection.
   */

  bindPoint: number;
  /**
   * The space setting or value used by ShaderResourceReflection.
   */

  space: number;
  /**
   * The bind count setting or value used by ShaderResourceReflection.
   */

  bindCount: number;
}
/**
 * Defines the fields required to configure or inspect shader reflection.
 */

export interface ShaderReflection {
  /**
   * The ok setting or value used by ShaderReflection.
   */

  ok: true;
  /**
   * The shader handle setting or value used by ShaderReflection.
   */

  shaderHandle: number;
  /**
   * The inputs setting or value used by ShaderReflection.
   */

  inputs: Array<{
    semanticName: string; semanticIndex: number; mask: number;
    componentType: number; dxgiFormat: number;
  }>;
  /**
   * The cbuffers setting or value used by ShaderReflection.
   */

  cbuffers: ShaderCBufferReflection[];
  /**
   * The resources setting or value used by ShaderReflection.
   */

  resources: ShaderResourceReflection[];
}
/**
 * Defines the fields required to configure or inspect cbuffer packer options.
 */

export interface CBufferPackerOptions {
  /**
   * The reflection setting or value used by CBufferPackerOptions.
   */

  reflection?: ShaderReflection;
  /**
   * The cbuffer setting or value used by CBufferPackerOptions.
   */

  cbuffer?: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name?: string;
  /**
   * The bind point setting or value used by CBufferPackerOptions.
   */

  bindPoint?: number;
  /**
   * The alignment setting or value used by CBufferPackerOptions.
   */

  alignment?: number;
}
/**
 * Packs named values according to HLSL constant-buffer reflection and alignment rules.
 */

export class CBufferPacker {
  /**
   * Creates a CBufferPacker using the supplied configuration.
   * @param {ShaderReflection | CBufferPackerOptions} reflection - Input value consumed by this operation.
   * @param {CBufferPackerOptions} options - Configuration consumed by this operation.
   */
  constructor(reflection: ShaderReflection | CBufferPackerOptions, options?: CBufferPackerOptions);
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * The bind point setting or value used by CBufferPacker.
   */

  readonly bindPoint: number;
  /**
   * The logical Size Bytes value in bytes for CBufferPacker.
   */

  readonly logicalSizeBytes: number;
  /**
   * The alignment setting or value used by CBufferPacker.
   */

  readonly alignment: number;
  /**
   * The byte Length value in bytes for CBufferPacker.
   */

  readonly byteLength: number;
  /**
   * The variables setting or value used by CBufferPacker.
   */

  readonly variables: readonly Readonly<ShaderReflectionVariable>[];
  /**
   * Performs set for this CBufferPacker.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {number | boolean | ArrayLike<number | boolean> | Float32Array | Int32Array | Uint32Array | DataView} value - Operand consumed by this operation.
   * @returns {this} Returns this CBufferPacker for method chaining.
   */
  set(name: string, value: number | boolean | ArrayLike<number | boolean> |
    Float32Array | Int32Array | Uint32Array | DataView): this;
  /**
   * Performs to uint8 array for this CBufferPacker.
   * @returns {Uint8Array} Returns the result produced by the operation.
   */
  toUint8Array(): Uint8Array;
  /**
   * Performs write to buffer for this CBufferPacker.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {ResourceRef<BufferResource>} buffer - Input value consumed by this operation.
   * @param {number} dstOffset - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  writeToBuffer(device: NativeGpuDevice, buffer: ResourceRef<BufferResource>, dstOffset?: number): boolean;
}

/**
 * Defines the fields required to configure or inspect native gpu device.
 */

/** Limits reported by the active D3D12 adapter. Capacity values use the unit named by each field. */
export interface DeviceLimits {
  /** Largest single buffer allocation in megabytes. */
  maxBufferBytesMB: number;
  /** Maximum number of constant-buffer dwords visible to shader code. */
  maxConstantDwords: number;
  /** D3D12 resource-binding tier reported as an integer tier value. */
  resourceBindingTier: number;
  /** Edge length of one variable-rate shading tile in texels. */
  shadingRateImageTileSize: number;
  /** Number of shader-resource descriptors available to the adapter. */
  maxSrvDescriptors: number;
  /** Number of unordered-access descriptors available to the adapter. */
  maxUavDescriptors: number;
  /** Number of simultaneous bindless resources supported by the SDK. */
  maxBindlessResources: number;
}

/** Memory accounting for transient aliases, committed textures, and video-memory usage. All sizes are bytes. */
export interface MemoryStats {
  /** Bytes reserved for the transient texture heap. */
  transientHeapBytes: number;
  /** Bytes avoided by aliasing transient allocations. */
  transientSavedBytes: number;
  /** Bytes committed to persistent texture storage. */
  textureCommittedBytes: number;
  /** Driver-reported video-memory budget in bytes. */
  videoMemoryBudgetBytes: number;
  /** Driver-reported video-memory usage in bytes. */
  videoMemoryUsageBytes: number;
}

/** One timestamp range recorded for a named pass on the GPU. */
export interface PassTimingEntry {
  /** Numeric identifier assigned by the command stream. */
  passId: number;
  /** Native operation kind encoded in the timing ring. */
  opType: number;
  /** Pass name copied into the timing ring. */
  name: string;
  /** Inclusive GPU duration in milliseconds. */
  gpuMs: number;
}

/** A coherent snapshot of the native timestamp ring. */
export interface PassTimings {
  /** Whether both sides of the timing snapshot were read coherently. */
  valid: boolean;
  /** Completed frame sequence represented by this snapshot. */
  frameSeq: number;
  /** Total measured GPU duration in milliseconds. */
  totalGpuMs: number;
  /** CPU submission time in milliseconds. */
  cpuSubmitMs: number;
  /** Effective frame rate reported by the native frame pump. */
  nativeFps: number;
  /** Descriptors copied during the last frame. */
  lastFrameDescriptorsCopied: number;
  /** Setup portion of command execution in microseconds. */
  executeSetupUs: number;
  /** Command execution portion in microseconds. */
  executeCommandsUs: number;
  /** Finalization portion in microseconds. */
  executeFinalizeUs: number;
  /** Per-pass records in execution order. */
  passes: PassTimingEntry[];
}

/** One structured native GPU error retained in the device history. */
export interface DeviceErrorRecord {
  /** Monotonic error sequence number. */
  seq: number;
  /** Stable native error code name. */
  code: string;
  /** Error category name assigned by the native graphics layer. */
  category: string;
  /** Native phase that produced the failure. */
  phase: string;
  /** Resource or operation context attached to the error. */
  context: string;
  /** Human-readable diagnostic text. */
  message: string;
  /** Unix epoch timestamp in milliseconds when available. */
  timestampMs?: number;
}

/** Errors returned after a requested sequence number. */
export interface DeviceErrorHistory {
  /** Latest native error sequence. */
  errorSeq: number;
  /** Errors newer than the requested sequence, oldest first. */
  recentErrors: DeviceErrorRecord[];
}

/** Descriptor for a D3D12 graphics pipeline compiled from native shader modules. */
export interface GraphicsPipelineDescriptor {
  /** Vertex shader module. */
  vertexShader: ResourceRef<ShaderResource>;
  /** Pixel shader module. */
  fragmentShader: ResourceRef<ShaderResource>;
  /** Optional root signature descriptor. */
  rootSignature?: RootSignatureDescriptor;
  /** Input elements consumed by the vertex shader. */
  inputStreams?: readonly InputElementDescriptor[];
  /** Rasterizer configuration forwarded to the native pipeline. */
  rasterizer?: RasterizerDescriptor;
  /** Depth-stencil configuration forwarded to the native pipeline. */
  depthStencil?: DepthStencilStateDescriptor;
  /** Blend configuration for render targets. */
  blend?: BlendStateDescriptor;
  /** Primitive topology. */
  topology?: 'triangle-list' | 'triangle-strip' | 'line-list' | 'line-strip' | 'point-list';
  /** Depth attachment format. */
  depthFormat?: TextureFormat;
  /** Color attachment formats in pipeline order. */
  colorFormats?: readonly TextureFormat[];
  /** Submit specialized compiler flags. */
  flags?: number;
}

/** Root-signature settings used when a pipeline does not take an existing native signature. */
export interface RootSignatureDescriptor {
  /** Number of root constants available to the shader. */
  rootConstants?: number;
  /** Number of descriptor tables in the signature. */
  descriptorTables?: number;
  /** Whether the signature exposes the SDK bindless heap. */
  bindless?: boolean;
  /** Native root-signature flags. */
  flags?: number;
}

/** One vertex-input element used to create a graphics pipeline. */
export interface InputElementDescriptor {
  /** HLSL semantic name. */
  semanticName: string;
  /** Numeric semantic index, defaulting to zero. */
  semanticIndex?: number;
  /** Portable vertex format identifier. */
  format: number;
  /** Vertex-buffer slot. */
  inputSlot?: number;
  /** Byte offset within the input slot. */
  alignedByteOffset?: number;
  /** Byte distance between adjacent vertices. */
  stride?: number;
  /** Per-instance step rate when nonzero. */
  stepRate?: number;
}

/** Rasterizer and cull settings for graphics pipelines and render passes. */
export interface RasterizerDescriptor {
  /** Primitive fill mode. */
  fillMode?: 'solid' | 'wireframe';
  /** Cull mode for triangle faces. */
  cullMode?: 'none' | 'front' | 'back';
  /** Front-face winding used by the cull test. */
  frontFace?: 'clockwise' | 'counter-clockwise';
  /** Whether depth values receive bias. */
  depthBias?: number;
  /** Maximum depth bias applied to a primitive. */
  depthBiasClamp?: number;
  /** Slope-scaled depth bias. */
  slopeScaledDepthBias?: number;
  /** Whether to discard primitives outside the clip volume. */
  depthClipEnable?: boolean;
  /** Whether conservative rasterization is requested. */
  conservative?: boolean;
}

/** Depth comparison and write configuration for a pipeline. */
export interface DepthStencilStateDescriptor {
  /** Whether depth testing is enabled. */
  depthEnable?: boolean;
  /** Whether passing samples write depth. */
  depthWriteEnable?: boolean;
  /** Portable depth comparison value. */
  depthFunc?: number;
  /** Whether stencil testing is enabled. */
  stencilEnable?: boolean;
}

/** Blend state for one color attachment. */
export interface BlendStateDescriptor {
  /** Whether color blending is enabled. */
  enabled?: boolean;
  /** Source-color blend factor. */
  srcColor?: string;
  /** Destination-color blend factor. */
  dstColor?: string;
  /** Color blend operation. */
  colorOp?: string;
  /** Source-alpha blend factor. */
  srcAlpha?: string;
  /** Destination-alpha blend factor. */
  dstAlpha?: string;
  /** Alpha blend operation. */
  alphaOp?: string;
  /** Color-channel write mask. */
  colorWriteMask?: number;
}

/** Descriptor for a mesh-shader pipeline. */
export interface MeshPipelineDescriptor {
  /** Mesh-shader module. */
  meshShader: ResourceRef<ShaderResource>;
  /** Fragment-shader module. */
  fragmentShader: ResourceRef<ShaderResource>;
  /** Rasterizer configuration. */
  rasterizer?: RasterizerDescriptor;
  /** Depth-stencil configuration. */
  depthStencil?: DepthStencilStateDescriptor;
  /** Blend configuration. */
  blend?: BlendStateDescriptor;
  /** Depth attachment format. */
  depthFormat?: TextureFormat;
  /** Color attachment formats. */
  colorFormats?: readonly TextureFormat[];
  /** Native pipeline flags. */
  flags?: number;
}

/** Descriptor for a compute pipeline. */
export interface ComputePipelineDescriptor {
  /** Compute shader module. */
  shader: ResourceRef<ShaderResource>;
  /** Enable bindless resource indexing. */
  bindless?: boolean;
}

/** Configuration for a hardware recorder resource. */
export interface RecorderDescriptor {
  /** Output width in pixels. */
  width: number;
  /** Output height in pixels. */
  height: number;
  /** Recorded frames per second. */
  fps: number;
  /** Hardware codec profile. */
  codec: 'h264' | 'hevc' | 'hevc-10bit' | 'hevc10';
  /** Target bitrate in megabits per second. */
  bitrateMbps?: number;
  /** Whether the output carries a ten-bit HDR signal. */
  hdr10Bit?: boolean;
  /** Authorized output URI. */
  outputUri: string;
}

/** Descriptor for a top-level acceleration structure and its initial instances. */
export interface TlasDescriptor {
  /** Bottom-level resources and transforms placed into the structure. */
  instances: readonly TlasInstance[];
  /** Native acceleration-structure flags. */
  flags?: number;
}

/** Selects the command representation returned by a new encoder. */
export interface CommandEncoderOptions {
  /** Produce a compact binary command stream instead of the legacy record form. */
  binary?: boolean;
}

/**
 * Native device interface covering resource creation, shader compilation,
 * command submission, synchronization, ray tracing, video, and diagnostics.
 */
export interface NativeGpuDevice {
  /**
   * Controls whether NativeGpuDevice uses native.
   */

  readonly isNative: boolean;
  /**
   * The backend setting or value used by NativeGpuDevice.
   */

  readonly backend: Backend;
  /**
   * Controls whether NativeGpuDevice uses vas color.
   */

  readonly canvasColor: Handle;
  /**
   * Controls whether NativeGpuDevice uses vas depth.
   */

  readonly canvasDepth: Handle;
  /**
   * Performs bind canvas for this NativeGpuDevice.
   * @param {CanvasTarget | null} canvas - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  bindCanvas(canvas: CanvasTarget | null): boolean;
  /**
   * Performs pump frame for this NativeGpuDevice.
   * @returns {boolean} Returns the result produced by the operation.
   */
  pumpFrame(): boolean;
  /**
   * Performs wait for shader for this NativeGpuDevice.
   * @param {ResourceRef<ShaderResource>} shader - Input value consumed by this operation.
   * @param {{ maxFrames?: number; label?: string; }} options - Configuration consumed by this operation.
   * @returns {Promise<{ diagnostic: ShaderDiagnostic; reflection: ShaderReflection | null }>} Returns the result produced by the operation.
   */
  waitForShader(shader: ResourceRef<ShaderResource>, options?: {
    maxFrames?: number;
    label?: string;
  }): Promise<{ diagnostic: ShaderDiagnostic; reflection: ShaderReflection | null }>;
  /**
   * Performs reset for this NativeGpuDevice.
   * @returns {boolean} Returns the result produced by the operation.
   */
  reset(): boolean;
  /**
   * Returns the reset generation represented by this NativeGpuDevice.
   * @returns {number} Returns the result produced by the operation.
   */
  getResetGeneration(): number;
  /**
   * Returns the adapter info represented by this NativeGpuDevice.
   * @returns {AdapterInfo} Returns the result produced by the operation.
   */
  getAdapterInfo(): AdapterInfo;
  /**
   * Returns the memory stats represented by this NativeGpuDevice.
   * @returns {{ transientHeapBytes: number; transientSavedBytes: number; textureCommittedBytes: number; videoMemoryBudgetBytes: number; videoMemoryUsageBytes: number; }} Returns the result produced by the operation.
   */
  getMemoryStats(): MemoryStats;
  /**
   * Returns the pass timings represented by this NativeGpuDevice.
   * @returns {Record<string, JsonValue> | null} Returns the result produced by the operation.
   */
  getPassTimings(): PassTimings | null;
  /**
   * Sets the target canvas size represented by this NativeGpuDevice.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @returns {boolean} Returns the result produced by the operation.
   */
  setTargetCanvasSize(width: number, height: number): boolean;
  /**
   * Returns the last error represented by this NativeGpuDevice.
   * @returns {{ seq: number; code: string; category: string; phase: string; context: string; message: string; timestampMs?: number; }} Returns the result produced by the operation.
   */
  getLastError(): DeviceErrorRecord;
  /**
   * Returns the error history represented by this NativeGpuDevice.
   * @param {number} sinceSeq - Input value consumed by this operation.
   * @returns {{ errorSeq: number; recentErrors: JsonValue[] }} Returns the result produced by the operation.
   */
  getErrorHistory(sinceSeq?: number): DeviceErrorHistory;
  /**
   * Performs clear last error for this NativeGpuDevice.
   * @returns {boolean} Returns the result produced by the operation.
   */
  clearLastError(): boolean;
  /**
   * Returns the last shader diag represented by this NativeGpuDevice.
   * @param {ResourceRef<ShaderResource> | null} shader - Input value consumed by this operation.
   * @returns {ShaderDiagnostic} Returns the result produced by the operation.
   */
  getLastShaderDiag(shader?: ResourceRef<ShaderResource> | null): ShaderDiagnostic;
  /**
   * Returns the shader reflection represented by this NativeGpuDevice.
   * @param {ResourceRef<ShaderResource>} shader - Input value consumed by this operation.
   * @returns {ShaderReflection | null} Returns the result produced by the operation.
   */
  getShaderReflection(shader: ResourceRef<ShaderResource>): ShaderReflection | null;
  /**
   * Returns the descriptor index represented by this NativeGpuDevice.
   * @param {ResourceRef} resource - Input value consumed by this operation.
   * @param {'srv' | 'uav'} viewKind - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  getDescriptorIndex(resource: ResourceRef, viewKind?: 'srv' | 'uav'): number;
  /**
   * Performs create buffer for this NativeGpuDevice.
   * @param {BufferDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {BufferResource} Returns the result produced by the operation.
   */
  createBuffer(descriptor: BufferDescriptor): BufferResource;
  /**
   * Performs write buffer for this NativeGpuDevice.
   * @param {ResourceRef<BufferResource>} buffer - Input value consumed by this operation.
   * @param {number} offsetBytes - Byte offset from the start of the allocation.
   * @param {ArrayBufferView} data - Initial contents stored in the resource or object.
   * @returns {boolean} Returns the result produced by the operation.
   */
  writeBuffer(buffer: ResourceRef<BufferResource>, offsetBytes: number, data: ArrayBufferView): boolean;
  /**
   * Performs readback buffer async for this NativeGpuDevice.
   * @param {ResourceRef<BufferResource>} buffer - Input value consumed by this operation.
   * @param {number} offsetBytes - Byte offset from the start of the allocation.
   * @param {number} sizeBytes - Allocation size in bytes.
   * @param {{ requestId?: number; maxAttempts?: number; intervalMs?: number }} options - Configuration consumed by this operation.
   * @returns {Promise<Uint8Array>} Returns the result produced by the operation.
   */
  readbackBufferAsync(
    buffer: ResourceRef<BufferResource>, offsetBytes?: number, sizeBytes?: number,
    options?: { requestId?: number; maxAttempts?: number; intervalMs?: number },
  ): Promise<Uint8Array>;
  /**
   * Returns the buffer readback represented by this NativeGpuDevice.
   * @returns {{ valid?: boolean; requestId: number; status: number; seq: number; data: Uint8Array; } | null} Returns the result produced by the operation.
   */
  getBufferReadback(): {
    valid?: boolean; requestId: number; status: number;
    seq: number; data: Uint8Array;
  } | null;
  /**
   * Performs create texture for this NativeGpuDevice.
   * @param {TextureDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  createTexture(descriptor: TextureDescriptor): TextureResource;
  /**
   * Performs create transient texture for this NativeGpuDevice.
   * @param {TransientTextureDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  createTransientTexture(descriptor: TransientTextureDescriptor): TextureResource;
  /**
   * Performs write texture for this NativeGpuDevice.
   * @param {ResourceRef<TextureResource>} texture - Input value consumed by this operation.
   * @param {TextureWriteDescriptor} descriptor - Configuration consumed by this operation.
   * @param {ArrayBufferView} data - Initial contents stored in the resource or object.
   * @returns {boolean} Returns the result produced by the operation.
   */
  writeTexture(texture: ResourceRef<TextureResource>, descriptor: TextureWriteDescriptor, data: ArrayBufferView): boolean;
  /**
   * Performs import web gputexture for this NativeGpuDevice.
   * @param {JsonValue} texture - Input value consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  importWebGPUTexture(texture: JsonValue): TextureResource;
  /**
   * Performs import web gpubuffer for this NativeGpuDevice.
   * @param {JsonValue} buffer - Input value consumed by this operation.
   * @returns {BufferResource} Returns the result produced by the operation.
   */
  importWebGPUBuffer(buffer: JsonValue): BufferResource;
  /**
   * Performs import web gpu resource for this NativeGpuDevice.
   * @param {string} label - Human-readable label retained for diagnostics.
   * @param {boolean} isBuffer - Input value consumed by this operation.
   * @returns {BufferResource | TextureResource} Returns the result produced by the operation.
   */
  importWebGpuResource(label: string, isBuffer?: boolean): BufferResource | TextureResource;
  /**
   * Performs create shader module for this NativeGpuDevice.
   * @param {ShaderModuleDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {ShaderResource} Returns the result produced by the operation.
   */
  createShaderModule(descriptor: ShaderModuleDescriptor): ShaderResource;
  /**
   * Performs create graphics pipeline for this NativeGpuDevice.
   * @param {Record<string, JsonValue>} descriptor - Configuration consumed by this operation.
   * @returns {PipelineResource} Returns the result produced by the operation.
   */
  createGraphicsPipeline(descriptor: GraphicsPipelineDescriptor): PipelineResource;
  /**
   * Performs create compute pipeline for this NativeGpuDevice.
   * @param {{ shader: ResourceRef<ShaderResource>; bindless?: boolean }} descriptor - Configuration consumed by this operation.
   * @returns {PipelineResource} Returns the result produced by the operation.
   */
  createComputePipeline(descriptor: ComputePipelineDescriptor): PipelineResource;
  /**
   * Performs create mesh pipeline for this NativeGpuDevice.
   * @param {Record<string, JsonValue>} descriptor - Configuration consumed by this operation.
   * @returns {PipelineResource} Returns the result produced by the operation.
   */
  createMeshPipeline(descriptor: MeshPipelineDescriptor): PipelineResource;
  /**
   * Performs create ray tracing pipeline for this NativeGpuDevice.
   * @param {RayTracingPipelineDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {PipelineResource} Returns the result produced by the operation.
   */
  createRayTracingPipeline(descriptor: RayTracingPipelineDescriptor): PipelineResource;
  /**
   * Performs create blas for this NativeGpuDevice.
   * @param {BlasDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {BlasResource} Returns the result produced by the operation.
   */
  createBLAS(descriptor: BlasDescriptor): BlasResource;
  /**
   * Updates the blas state of this NativeGpuDevice.
   * @param {ResourceRef<BlasResource>} blas - Input value consumed by this operation.
   * @param {BlasDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  updateBLAS(blas: ResourceRef<BlasResource>, descriptor: BlasDescriptor): boolean;
  /**
   * Performs create tlas for this NativeGpuDevice.
   * @param {{ instances: TlasInstance[] }} descriptor - Configuration consumed by this operation.
   * @returns {TlasResource} Returns the result produced by the operation.
   */
  createTLAS(descriptor: TlasDescriptor): TlasResource;
  /**
   * Updates the tlas state of this NativeGpuDevice.
   * @param {ResourceRef<TlasResource>} tlas - Input value consumed by this operation.
   * @param {TlasInstance[]} instances - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  updateTLAS(tlas: ResourceRef<TlasResource>, instances: TlasInstance[]): boolean;
  /**
   * Performs create fence for this NativeGpuDevice.
   * @param {number} initialValue - Input value consumed by this operation.
   * @returns {FenceResource} Returns the result produced by the operation.
   */
  createFence(initialValue?: number): FenceResource;
  /**
   * Performs create command encoder for this NativeGpuDevice.
   * @param {{ binary?: boolean }} options - Configuration consumed by this operation.
   * @returns {BinaryCommandEncoder} Returns the result produced by the operation.
   */
  createCommandEncoder(options?: CommandEncoderOptions): BinaryCommandEncoder;
  /**
   * Performs submit commands for this NativeGpuDevice.
   * @param {readonly Record<string, JsonValue>[]} commands - Input value consumed by this operation.
   * @param {boolean} active - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  submitCommands(commands: readonly Record<string, JsonValue>[], active?: boolean): boolean;
  /**
   * Performs submit binary commands for this NativeGpuDevice.
   * @param {ArrayBuffer | ArrayBufferView} commands - Input value consumed by this operation.
   * @param {boolean} active - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  submitBinaryCommands(commands: ArrayBuffer | ArrayBufferView, active?: boolean): boolean;
  /**
   * Releases native resources held by this NativeGpuDevice.
   * @param {ResourceRef} resource - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  destroy(resource: ResourceRef): boolean;
  /**
   * Performs load asset to buffer for this NativeGpuDevice.
   * @param {string} uri - Input value consumed by this operation.
   * @param {ResourceRef<BufferResource>} buffer - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  loadAssetToBuffer(uri: string, buffer: ResourceRef<BufferResource>, options?: Record<string, JsonValue>): boolean;
  /**
   * Performs load asset to texture for this NativeGpuDevice.
   * @param {string} uri - Input value consumed by this operation.
   * @param {ResourceRef<TextureResource>} texture - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  loadAssetToTexture(uri: string, texture: ResourceRef<TextureResource>, options?: Record<string, JsonValue>): boolean;
  /**
   * Performs create video texture for this NativeGpuDevice.
   * @param {string} uri - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} descriptor - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  createVideoTexture(uri: string, descriptor?: Record<string, JsonValue>): TextureResource;
  /**
   * Performs transcode compressed texture for this NativeGpuDevice.
   * @param {ArrayBufferView | ArrayBuffer} data - Initial contents stored in the resource or object.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  transcodeCompressedTexture(data: ArrayBufferView | ArrayBuffer): TextureResource;
  /**
   * Performs transcode and upload compressed texture for this NativeGpuDevice.
   * @param {ArrayBufferView | ArrayBuffer} data - Initial contents stored in the resource or object.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  transcodeAndUploadCompressedTexture(data: ArrayBufferView | ArrayBuffer): TextureResource;
  /**
   * Performs decode compressed texture for this NativeGpuDevice.
   * @param {Record<string, JsonValue>} descriptor - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  decodeCompressedTexture(descriptor: Record<string, JsonValue>): TextureResource;
  /**
   * Performs decode and upload compressed texture for this NativeGpuDevice.
   * @param {Record<string, JsonValue>} descriptor - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  decodeAndUploadCompressedTexture(descriptor: Record<string, JsonValue>): TextureResource;
  /**
   * Returns the compressed texture state represented by this NativeGpuDevice.
   * @param {ResourceRef<TextureResource>} texture - Input value consumed by this operation.
   * @returns {Record<string, JsonValue> | null} Returns the result produced by the operation.
   */
  getCompressedTextureState(texture: ResourceRef<TextureResource>): Record<string, JsonValue> | null;
  /**
   * Performs create hardware recorder for this NativeGpuDevice.
   * @param {Record<string, JsonValue>} descriptor - Configuration consumed by this operation.
   * @returns {RecorderResource} Returns the result produced by the operation.
   */
  createHardwareRecorder(descriptor: RecorderDescriptor): RecorderResource;
  /**
   * Adds the supplied input to this NativeGpuDevice.
   * @param {ResourceRef<RecorderResource>} recorder - Input value consumed by this operation.
   * @param {RecorderAudioTrack} descriptor - Configuration consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  addRecorderAudioTrack(recorder: ResourceRef<RecorderResource>, descriptor: RecorderAudioTrack): boolean;
  /**
   * Performs record texture for this NativeGpuDevice.
   * @param {ResourceRef<RecorderResource>} recorder - Input value consumed by this operation.
   * @param {ResourceRef<TextureResource>} texture - Input value consumed by this operation.
   * @param {number} frameIndex - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  recordTexture(recorder: ResourceRef<RecorderResource>, texture: ResourceRef<TextureResource>, frameIndex?: number): boolean;
  /**
   * Performs finish hardware recorder for this NativeGpuDevice.
   * @param {ResourceRef<RecorderResource>} recorder - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  finishHardwareRecorder(recorder: ResourceRef<RecorderResource>): boolean;
  /**
   * Returns the recorder stats represented by this NativeGpuDevice.
   * @param {ResourceRef<RecorderResource>} recorder - Input value consumed by this operation.
   * @returns {RecorderStats} Returns the result produced by the operation.
   */
  getRecorderStats(recorder: ResourceRef<RecorderResource>): RecorderStats;
}

/**
 * Defines the fields required to configure or inspect vendor adapter info.
 */

export interface VendorAdapterInfo {
  /**
   * The sl version setting or value used by VendorAdapterInfo.
   */

  slVersion: string;
  /**
   * The dlss version setting or value used by VendorAdapterInfo.
   */

  dlssVersion: string;
  /**
   * The dlss rr version setting or value used by VendorAdapterInfo.
   */

  dlssRrVersion: string;
  /**
   * The fsr upscale version setting or value used by VendorAdapterInfo.
   */

  fsrUpscaleVersion: string;
  /**
   * The fsr frame gen version setting or value used by VendorAdapterInfo.
   */

  fsrFrameGenVersion: string;
  /**
   * The reflex mode setting or value used by VendorAdapterInfo.
   */

  reflexMode: 0 | 1 | 2 | number;
  /**
   * The dlss sr evaluated setting or value used by VendorAdapterInfo.
   */

  dlssSrEvaluated: boolean;
  /**
   * The dlss rr evaluated setting or value used by VendorAdapterInfo.
   */

  dlssRrEvaluated: boolean;
  /**
   * The fsr3 evaluated setting or value used by VendorAdapterInfo.
   */

  fsr3Evaluated: boolean;
}
/**
 * Defines the fields required to configure or inspect adapter info.
 */

export interface AdapterInfo extends Record<string, JsonValue> {
  /**
   * The valid setting or value used by AdapterInfo.
   */

  valid: boolean;
  /**
   * The vendor id setting or value used by AdapterInfo.
   */

  vendorId: number;
  /**
   * The api setting or value used by AdapterInfo.
   */

  api: string;
  /**
   * The dxr tier setting or value used by AdapterInfo.
   */

  dxrTier: number;
  /**
   * The shader model setting or value used by AdapterInfo.
   */

  shaderModel: number;
  /**
   * The device name setting or value used by AdapterInfo.
   */

  deviceName: string;
  /**
   * The features setting or value used by AdapterInfo.
   */

  features: Record<string, boolean> & {
    dlss: boolean;
    dlssRayReconstruction: boolean;
    dlssFrameGen: boolean;
    reflex: boolean;
    fsr3: boolean;
    fsr3FrameGen: boolean;
  };
  /**
   * The vendor setting or value used by AdapterInfo.
   */

  vendor: VendorAdapterInfo;
}

/**
 * Defines the fields required to configure or inspect tlas instance.
 */

export interface TlasInstance {
  /**
   * The blas setting or value used by TlasInstance.
   */

  blas: ResourceRef<BlasResource>;
  /**
   * The instance id setting or value used by TlasInstance.
   */

  instanceId?: number;
  /**
   * The mask setting or value used by TlasInstance.
   */

  mask?: number;
  /**
   * The flags setting or value used by TlasInstance.
   */

  flags?: number;
  /**
   * Transform applied to the object in its parent coordinate space.
   */

  transform?: ArrayLike<number>;
}
/**
 * Defines the fields required to configure or inspect recorder audio track.
 */

export interface RecorderAudioTrack {
  /**
   * The asset uri setting or value used by RecorderAudioTrack.
   */

  assetUri: string;
  /**
   * The start sec setting or value used by RecorderAudioTrack.
   */

  startSec?: number;
  /**
   * The volume setting or value used by RecorderAudioTrack.
   */

  volume?: number;
  /**
   * The loop setting or value used by RecorderAudioTrack.
   */

  loop?: boolean;
}
/**
 * Defines the fields required to configure or inspect recorder stats.
 */

export interface RecorderStats {
  /**
   * The backend setting or value used by RecorderStats.
   */

  backend: string;
  /**
   * The zero copy input setting or value used by RecorderStats.
   */

  zeroCopyInput: boolean;
  /**
   * The cpu pixel readback setting or value used by RecorderStats.
   */

  cpuPixelReadback: boolean;
  /**
   * The encoded frames setting or value used by RecorderStats.
   */

  encodedFrames: number;
  /**
   * The dropped frames setting or value used by RecorderStats.
   */

  droppedFrames: number;
  /**
   * The avg encode ms setting or value used by RecorderStats.
   */

  avgEncodeMs: number;
  /**
   * The codec setting or value used by RecorderStats.
   */

  codec: string;
  /**
   * The hdr10 bit setting or value used by RecorderStats.
   */

  hdr10Bit: boolean;
  /**
   * The audio track count setting or value used by RecorderStats.
   */

  audioTrackCount?: number;
}
/**
 * Defines the fields required to configure or inspect recorder resource.
 */

export interface RecorderResource extends GpuResource<'recorder'> {
  /**
   * The audio track count setting or value used by RecorderResource.
   */

  readonly audioTrackCount: number;
  /**
   * Adds the supplied input to this RecorderResource.
   * @param {RecorderAudioTrack} descriptor - Configuration consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  addAudioTrack(descriptor: RecorderAudioTrack): boolean;
  /**
   * Performs record texture for this RecorderResource.
   * @param {ResourceRef<TextureResource>} texture - Input value consumed by this operation.
   * @param {number} frameIndex - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  recordTexture(texture: ResourceRef<TextureResource>, frameIndex?: number): boolean;
  /**
   * Performs finish for this RecorderResource.
   * @returns {boolean} Returns the result produced by the operation.
   */
  finish(): boolean;
  /**
   * Returns the stats represented by this RecorderResource.
   * @returns {RecorderStats} Returns the result produced by the operation.
   */
  getStats(): RecorderStats;
}

/**
 * Defines the fields required to configure or inspect command constants.
 */

export interface CommandConstants {
/**
 * The constants setting or value used by CommandConstants.
 */

constants?: ArrayLike<number>; }
/**
 * Defines the fields required to configure or inspect dispatch descriptor.
 */

export interface DispatchDescriptor extends CommandConstants {
  /**
   * The pipeline setting or value used by DispatchDescriptor.
   */

  pipeline: ResourceRef<PipelineResource>;
  /**
   * The srvs setting or value used by DispatchDescriptor.
   */

  srvs?: ResourceRef[];
  /**
   * The uavs setting or value used by DispatchDescriptor.
   */

  uavs?: ResourceRef[];
  /**
   * The workgroups setting or value used by DispatchDescriptor.
   */

  workgroups?: [number, number, number] | ArrayLike<number>;
  /**
   * The x component of DispatchDescriptor.
   */

  x?: number;
  /**
   * The y component of DispatchDescriptor.
   */

  y?: number;
  /**
   * The z component of DispatchDescriptor.
   */

  z?: number;
}
/**
 * Defines the fields required to configure or inspect simple dispatch descriptor.
 */

export interface SimpleDispatchDescriptor extends CommandConstants {
  /**
   * The pipeline setting or value used by SimpleDispatchDescriptor.
   */

  pipeline: ResourceRef<PipelineResource>;
  /**
   * The workgroups setting or value used by SimpleDispatchDescriptor.
   */

  workgroups?: [number, number, number] | ArrayLike<number>;
  /**
   * The x component of SimpleDispatchDescriptor.
   */

  x?: number;
  /**
   * The y component of SimpleDispatchDescriptor.
   */

  y?: number;
  /**
   * The z component of SimpleDispatchDescriptor.
   */

  z?: number;
}
/**
 * Defines the fields required to configure or inspect render pass descriptor.
 */

export interface RenderPassDescriptor {
  /**
   * The colors setting or value used by RenderPassDescriptor.
   */

  colors?: Array<{
    texture: ResourceRef<TextureResource>; loadOp?: 'load' | 'clear'; clear?: ArrayLike<number>;
  }>;
  /**
   * The depth setting or value used by RenderPassDescriptor.
   */

  depth?: { texture: ResourceRef<TextureResource>; loadOp?: 'load' | 'clear'; clear?: number } | ResourceRef<TextureResource>;
  /**
   * The depth load op setting or value used by RenderPassDescriptor.
   */

  depthLoadOp?: 'load' | 'clear';
  /**
   * The depth clear setting or value used by RenderPassDescriptor.
   */

  depthClear?: number;
  /**
   * The stencil setting or value used by RenderPassDescriptor.
   */

  stencil?: { loadOp?: 'load' | 'clear'; clear?: number };
  /**
   * The stencil load op setting or value used by RenderPassDescriptor.
   */

  stencilLoadOp?: 'load' | 'clear';
  /**
   * The stencil clear setting or value used by RenderPassDescriptor.
   */

  stencilClear?: number;
  /**
   * The vrs setting or value used by RenderPassDescriptor.
   */

  vrs?: {
    texture?: ResourceRef<TextureResource>; shadingRateImage?: ResourceRef<TextureResource>;
    baseRate?: string; baseShadingRate?: number | string;
    combiner?: number | string; shadingRateCombiner?: number | string;
  };
  /**
   * The shading rate image setting or value used by RenderPassDescriptor.
   */

  shadingRateImage?: ResourceRef<TextureResource>;
  /**
   * The base shading rate setting or value used by RenderPassDescriptor.
   */

  baseShadingRate?: number | string;
  /**
   * The shading rate combiner setting or value used by RenderPassDescriptor.
   */

  shadingRateCombiner?: number | string;
}
/**
 * Defines the fields required to configure or inspect draw indexed descriptor.
 */

export interface DrawIndexedDescriptor {
  /**
   * The pipeline setting or value used by DrawIndexedDescriptor.
   */

  pipeline: ResourceRef<PipelineResource>;
  /**
   * The vertex buffers setting or value used by DrawIndexedDescriptor.
   */

  vertexBuffers?: Array<ResourceRef<BufferResource> | { buffer: ResourceRef<BufferResource>; offset?: number; stride?: number }>;
  /**
   * The vertex buffer handles setting or value used by DrawIndexedDescriptor.
   */

  vertexBufferHandles?: ResourceRef<BufferResource>[];
  /**
   * The vertex buffer offsets setting or value used by DrawIndexedDescriptor.
   */

  vertexBufferOffsets?: ArrayLike<number>;
  /**
   * The vertex buffer strides setting or value used by DrawIndexedDescriptor.
   */

  vertexBufferStrides?: ArrayLike<number>;
  /**
   * The index buffer setting or value used by DrawIndexedDescriptor.
   */

  indexBuffer?: ResourceRef<BufferResource>;
  /**
   * The index format setting or value used by DrawIndexedDescriptor.
   */

  indexFormat?: 'uint16' | 'uint32' | 0 | 1;
  /**
   * The index Offset Bytes value in bytes for DrawIndexedDescriptor.
   */

  indexOffsetBytes?: number;
  /**
   * The index count setting or value used by DrawIndexedDescriptor.
   */

  indexCount?: number;
  /**
   * The index or vertex count setting or value used by DrawIndexedDescriptor.
   */

  indexOrVertexCount?: number;
  /**
   * The instance count setting or value used by DrawIndexedDescriptor.
   */

  instanceCount?: number;
  /**
   * The first index setting or value used by DrawIndexedDescriptor.
   */

  firstIndex?: number;
  /**
   * The first index or vertex setting or value used by DrawIndexedDescriptor.
   */

  firstIndexOrVertex?: number;
  /**
   * The base vertex setting or value used by DrawIndexedDescriptor.
   */

  baseVertex?: number;
  /**
   * The cbv handles setting or value used by DrawIndexedDescriptor.
   */

  cbvHandles?: ResourceRef<BufferResource>[];
  /**
   * The cbv offsets setting or value used by DrawIndexedDescriptor.
   */

  cbvOffsets?: ArrayLike<number>;
  /**
   * The instance buffer setting or value used by DrawIndexedDescriptor.
   */

  instanceBuffer?: ResourceRef<BufferResource>;
  /**
   * The instance buffer offset setting or value used by DrawIndexedDescriptor.
   */

  instanceBufferOffset?: number;
  /**
   * The srvs setting or value used by DrawIndexedDescriptor.
   */

  srvs?: ResourceRef[];
  /**
   * The srv textures setting or value used by DrawIndexedDescriptor.
   */

  srvTextures?: ResourceRef[];
  /**
   * The sampler modes setting or value used by DrawIndexedDescriptor.
   */

  samplerModes?: ArrayLike<number>;
}
/**
 * Defines the fields required to configure or inspect execute indirect descriptor.
 */

export interface ExecuteIndirectDescriptor extends CommandConstants {
  /**
   * The kind setting or value used by ExecuteIndirectDescriptor.
   */

  kind?: 'compute' | 'mesh' | 0 | 1;
  /**
   * The pipeline setting or value used by ExecuteIndirectDescriptor.
   */

  pipeline: ResourceRef<PipelineResource>;
  /**
   * The args buffer setting or value used by ExecuteIndirectDescriptor.
   */

  argsBuffer: ResourceRef<BufferResource>;
  /**
   * The args Offset Bytes value in bytes for ExecuteIndirectDescriptor.
   */

  argsOffsetBytes?: number;
  /**
   * The max command count setting or value used by ExecuteIndirectDescriptor.
   */

  maxCommandCount?: number;
  /**
   * The count buffer setting or value used by ExecuteIndirectDescriptor.
   */

  countBuffer?: ResourceRef<BufferResource>;
  /**
   * The count Offset Bytes value in bytes for ExecuteIndirectDescriptor.
   */

  countOffsetBytes?: number;
}
/**
 * Defines the fields required to configure or inspect overlap descriptor.
 */

export interface OverlapDescriptor {
/**
 * The overlap setting or value used by OverlapDescriptor.
 */

overlap?: boolean; }
/**
 * Names the reflex mode name values used by the Casimir SDK.
 */

export type ReflexModeName = 'off' | 'on' | 'boost';
/**
 * Defines the fields required to configure or inspect step video texture options.
 */

export interface StepVideoTextureOptions {
  /**
   * The frame index setting or value used by StepVideoTextureOptions.
   */

  frameIndex?: number;
  /**
   * The loop setting or value used by StepVideoTextureOptions.
   */

  loop?: boolean;
  /**
   * The playback time sec setting or value used by StepVideoTextureOptions.
   */

  playbackTimeSec?: number;
}
/**
 * Encodes GPU work into a compact binary command stream.
 */

export class BinaryCommandEncoder {
  /**
   * Performs dispatch compute for this BinaryCommandEncoder.
   * @param {DispatchDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  dispatchCompute(descriptor: DispatchDescriptor): this;
  /**
   * Performs begin render pass for this BinaryCommandEncoder.
   * @param {RenderPassDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  beginRenderPass(descriptor: RenderPassDescriptor): this;
  /**
   * Performs end render pass for this BinaryCommandEncoder.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  endRenderPass(): this;
  /**
   * Sets the viewport scissor represented by this BinaryCommandEncoder.
   * @param {{ x?: number; y?: number; width?: number; height?: number; minDepth?: number; maxDepth?: number; scissorLeft?: number; scissorTop?: number; scissorRight?: number; scissorBottom?: number; }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  setViewportScissor(descriptor: {
    x?: number; y?: number; width?: number; height?: number;
    minDepth?: number; maxDepth?: number; scissorLeft?: number; scissorTop?: number;
    scissorRight?: number; scissorBottom?: number;
  }): this;
  /**
   * Performs draw indexed for this BinaryCommandEncoder.
   * @param {DrawIndexedDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  drawIndexed(descriptor: DrawIndexedDescriptor): this;
  /**
   * Performs dispatch mesh for this BinaryCommandEncoder.
   * @param {SimpleDispatchDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  dispatchMesh(descriptor: SimpleDispatchDescriptor): this;
  /**
   * Performs dispatch async compute for this BinaryCommandEncoder.
   * @param {SimpleDispatchDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  dispatchAsyncCompute(descriptor: SimpleDispatchDescriptor): this;
  /**
   * Performs dispatch rays for this BinaryCommandEncoder.
   * @param {SimpleDispatchDescriptor & { output?: ResourceRef<TextureResource | BufferResource>; outputTexture?: ResourceRef<TextureResource>; width: number; height: number; depth?: number; }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  dispatchRays(descriptor: SimpleDispatchDescriptor & {
    output?: ResourceRef<TextureResource | BufferResource>;
    outputTexture?: ResourceRef<TextureResource>;
    width: number; height: number; depth?: number;
  }): this;
  /**
   * Performs execute indirect for this BinaryCommandEncoder.
   * @param {ExecuteIndirectDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  executeIndirect(descriptor: ExecuteIndirectDescriptor): this;
  /**
   * Performs queue signal for this BinaryCommandEncoder.
   * @param {'direct' | 'compute' | 'async' | 0 | 1} queue - Input value consumed by this operation.
   * @param {ResourceRef<FenceResource>} fence - Input value consumed by this operation.
   * @param {number | bigint} value - Operand consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  queueSignal(queue: 'direct' | 'compute' | 'async' | 0 | 1, fence: ResourceRef<FenceResource>, value?: number | bigint): this;
  /**
   * Performs queue wait for this BinaryCommandEncoder.
   * @param {'direct' | 'compute' | 'async' | 0 | 1} queue - Input value consumed by this operation.
   * @param {ResourceRef<FenceResource>} fence - Input value consumed by this operation.
   * @param {number | bigint} value - Operand consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  queueWait(queue: 'direct' | 'compute' | 'async' | 0 | 1, fence: ResourceRef<FenceResource>, value?: number | bigint): this;
  /**
   * Performs acquire transient texture for this BinaryCommandEncoder.
   * @param {ResourceRef<TextureResource>} texture - Input value consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  acquireTransientTexture(texture: ResourceRef<TextureResource>): this;
  /**
   * Releases native resources held by this BinaryCommandEncoder.
   * @param {ResourceRef<TextureResource>} texture - Input value consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  releaseTransientTexture(texture: ResourceRef<TextureResource>): this;
  /**
   * Performs timestamp marker for this BinaryCommandEncoder.
   * @param {{ passId: number; phase?: 'begin' | 'end'; name: string }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  timestampMarker(descriptor: { passId: number; phase?: 'begin' | 'end'; name: string }): this;
  /**
   * Performs create blas for this BinaryCommandEncoder.
   * @param {BlasDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  createBLAS(descriptor: BlasDescriptor): this;
  /**
   * Updates the blas state of this BinaryCommandEncoder.
   * @param {ResourceRef<BlasResource>} blas - Input value consumed by this operation.
   * @param {BlasDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  updateBLAS(blas: ResourceRef<BlasResource>, descriptor: BlasDescriptor): this;
  /**
   * Updates the tlas state of this BinaryCommandEncoder.
   * @param {ResourceRef<TlasResource>} tlas - Input value consumed by this operation.
   * @param {TlasInstance[]} instances - Input value consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  updateTLAS(tlas: ResourceRef<TlasResource>, instances?: TlasInstance[]): this;
  /**
   * Performs readback buffer for this BinaryCommandEncoder.
   * @param {ResourceRef<BufferResource>} buffer - Input value consumed by this operation.
   * @param {{ offsetBytes?: number; dataBytes: number; requestId: number; }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  readbackBuffer(buffer: ResourceRef<BufferResource>, descriptor: {
    offsetBytes?: number; dataBytes: number; requestId: number;
  }): this;
  /**
   * Performs run denoiser pass for this BinaryCommandEncoder.
   * @param {Record<string, JsonValue> & { backend?: DenoiserBackendName | number }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  runDenoiserPass(descriptor: Record<string, JsonValue> & { backend?: DenoiserBackendName | number }): this;
  /**
   * Performs run restir di pass for this BinaryCommandEncoder.
   * @param {Record<string, JsonValue> & { tlas: ResourceRef<TlasResource>; lightsBuffer: ResourceRef<BufferResource>; colorOut: ResourceRef<TextureResource>; }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  runRestirDiPass(descriptor: Record<string, JsonValue> & {
    tlas: ResourceRef<TlasResource>; lightsBuffer: ResourceRef<BufferResource>;
    colorOut: ResourceRef<TextureResource>;
  }): this;
  /**
   * Performs run restir gi pass for this BinaryCommandEncoder.
   * @param {Record<string, JsonValue> & { tlas: ResourceRef<TlasResource>; colorOut: ResourceRef<TextureResource>; }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  runRestirGiPass(descriptor: Record<string, JsonValue> & {
    tlas: ResourceRef<TlasResource>; colorOut: ResourceRef<TextureResource>;
  }): this;
  /**
   * Performs composite to canvas for this BinaryCommandEncoder.
   * @param {{ source: ResourceRef<TextureResource>; mode?: CompositeModeName; opacity?: number; preserveSourceAlpha?: boolean; }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  compositeToCanvas(descriptor: {
    source: ResourceRef<TextureResource>; mode?: CompositeModeName;
    opacity?: number; preserveSourceAlpha?: boolean;
  }): this;
  /**
   * Performs create transient texture for this BinaryCommandEncoder.
   * @param {TransientTextureDescriptor & { handle: ResourceRef<TextureResource> }} descriptor - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  createTransientTexture(descriptor: TransientTextureDescriptor & { handle: ResourceRef<TextureResource> }): this;
  /**
   * Sets the reflex mode represented by this BinaryCommandEncoder.
   * @param {ReflexModeName | 0 | 1 | 2} mode - Input value consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  setReflexMode(mode: ReflexModeName | 0 | 1 | 2): this;
  /**
   * Performs step video texture for this BinaryCommandEncoder.
   * @param {ResourceRef<TextureResource>} texture - Input value consumed by this operation.
   * @param {StepVideoTextureOptions} options - Configuration consumed by this operation.
   * @returns {this} Returns this BinaryCommandEncoder for method chaining.
   */
  stepVideoTexture(
    texture: ResourceRef<TextureResource>,
    options?: StepVideoTextureOptions,
  ): this;
  /**
   * Performs finish for this BinaryCommandEncoder.
   * @returns {Uint8Array} Returns the result produced by the operation.
   */
  finish(): Uint8Array;
  /**
   * Performs submit for this BinaryCommandEncoder.
   * @param {boolean} active - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  submit(active?: boolean): boolean;
}

/**
 * Reports whether the current host provides a native GPU implementation.
 */

export function isNativeGpuSupported(): boolean;
/**
 * Constants or factory values exported as NativeGpuDevice.
 */

export const NativeGpuDevice: { readonly prototype: NativeGpuDevice };
/**
 * Creates a native GPU device or a safe fallback facade when native execution is unavailable.
 */

export function requestNativeDevice(options?: { canvas?: CanvasTarget | null }): NativeGpuDevice;
export default requestNativeDevice;
