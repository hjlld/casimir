/**
 * Type used for handle values in the Casimir SDK.
 */

export type Handle = number;
/**
 * Type used for numeric array values in the Casimir SDK.
 */

export type NumericArray = number[] | Float32Array | Int32Array | Uint32Array;
/**
 * Type used for backend values in the Casimir SDK.
 */

export type Backend = 'd3d12' | 'vulkan' | 'metal' | 'unsupported';
/**
 * Related data structure.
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
   * Text associated with the owning declaration.
   */

  style?: { cssText?: string };
  /**
   * Returns the context represented by this CanvasTarget.
   * @param {CanvasContextId} contextId - Input accepted by this operation.
   * @param {CanvasContextOptions} [options] - Options controlling this operation.
   * @returns {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | ImageBitmapRenderingContext | WebGLRenderingContext | WebGL2RenderingContext | null} Returns the CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | ImageBitmapRenderingContext | WebGLRenderingContext | WebGL2RenderingContext value, or null when unavailable.
   */
  getContext(contextId: CanvasContextId, options?: CanvasContextOptions):
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | ImageBitmapRenderingContext
    | WebGLRenderingContext
    | WebGL2RenderingContext
    | null;
  /**
   * Removes the identified item from this CanvasTarget.
   * @returns {void} Completes without returning a value.
   */
  remove?(): void;
}
/**
 * Type used for texture format values in the Casimir SDK.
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
 * Type used for composite mode name values in the Casimir SDK.
 */

export type CompositeModeName = 'replace' | 'alpha' | 'additive' | 'multiply';
/**
 * Type used for denoiser backend name values in the Casimir SDK.
 */

export type DenoiserBackendName = 'temporal' | 'fsr3' | 'dlss_rr' | 'dlss_sr';
/**
 * Type used for resource kind values in the Casimir SDK.
 */

export type ResourceKind =
  | 'buffer' | 'texture' | 'shader' | 'blas' | 'tlas'
  | 'pipeline' | 'fence' | 'recorder' | 'video-texture';

/**
 * Related data structure.
 */

export interface GpuResource<K extends ResourceKind = ResourceKind> {
  /**
   * Value stored by the owning declaration.
   */

  readonly handle: Handle;
  /**
   * Category selected for this item.
   */

  readonly kind: K;
  /**
   * Releases native resources held by this GpuResource.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  destroy(): boolean;
}
/**
 * Type used for buffer resource values in the Casimir SDK.
 */

export type BufferResource = GpuResource<'buffer'>;
/**
 * Type used for texture resource values in the Casimir SDK.
 */

export type TextureResource = GpuResource<'texture'> & {
  readonly width: number;
  readonly height: number;
  readonly depthOrArrayLayers: number;
  readonly mipLevelCount: number;
  readonly format: TextureFormat | string;
};
/**
 * Type used for shader resource values in the Casimir SDK.
 */

export type ShaderResource = GpuResource<'shader'>;
/**
 * Type used for pipeline resource values in the Casimir SDK.
 */

export type PipelineResource = GpuResource<'pipeline'>;
/**
 * Type used for BLAS resource values in the Casimir SDK.
 */

export type BlasResource = GpuResource<'blas'>;
/**
 * Type used for TLAS resource values in the Casimir SDK.
 */

export type TlasResource = GpuResource<'tlas'>;
/**
 * Type used for fence resource values in the Casimir SDK.
 */

export type FenceResource = GpuResource<'fence'>;
/**
 * Type used for resource values in the Casimir SDK.
 */

export type Resource = GpuResource | BufferResource | TextureResource | ShaderResource
  | PipelineResource | BlasResource | TlasResource | FenceResource | RecorderResource;
/**
 * Type used for resource ref values in the Casimir SDK.
 */

export type ResourceRef<T extends GpuResource = GpuResource> = T | Handle;

/**
 * Named numeric values exposed as BufferUsage.
 */

export const BufferUsage: Readonly<{
  STORAGE: number; INDEX: number; VERTEX: number; RT_BUILD: number;
  COPY_DST: number; COPY_SRC: number; INDIRECT_ARGUMENT: number;
}>;
/**
 * Named numeric values exposed as TextureUsage.
 */

export const TextureUsage: Readonly<{
  SAMPLED: number; STORAGE: number; RENDER_ATTACHMENT: number;
  DEPTH_STENCIL: number; SHADING_RATE: number; COPY_DST: number;
}>;
/**
 * Named numeric values exposed as RasterFlags.
 */

export const RasterFlags: Readonly<{ CONSERVATIVE: number; ROV: number; WIREFRAME: number }>;
/**
 * Named numeric values exposed as BlasFlags.
 */

export const BlasFlags: Readonly<{ PREFER_FAST_BUILD: number; ALLOW_UPDATE: number }>;
/**
 * Named numeric values exposed as FrameOpcode.
 */

/** Numeric command opcodes embedded in the native binary stream. */
export const FrameOpcode: Readonly<{
  CREATE_BLAS: 7;
  BEGIN_RENDER_PASS: 20;
  END_RENDER_PASS: 21;
  DISPATCH_MESH: 22;
  EXECUTE_INDIRECT: 23;
  QUEUE_SIGNAL: 25;
  QUEUE_WAIT: 26;
  DISPATCH_ASYNC_COMPUTE: 27;
  DISPATCH_RAYS: 30;
  ACQUIRE_TRANSIENT_TEXTURE: 37;
  RELEASE_TRANSIENT_TEXTURE: 38;
  DISPATCH_COMPUTE: 11;
  RUN_DENOISER: 12;
  COMPOSITE_CANVAS: 13;
  UPDATE_TLAS: 9;
  TIMESTAMP_MARKER: 39;
  UPDATE_BLAS: 40;
  READBACK_BUFFER: 41;
  SET_VIEWPORT_SCISSOR: 43;
  CREATE_GRAPHICS_PIPELINE: 44;
  DRAW_INDEXED: 45;
  RUN_RESTIR_DI: 15;
  RUN_RESTIR_GI: 16;
  SET_REFLEX_MODE: 46;
  STEP_VIDEO_TEXTURE: 47;
}>;
/**
 * Named numeric values exposed as CompositeMode.
 */

export const CompositeMode: Readonly<{
  REPLACE: number; ALPHA: number; ADDITIVE: number; MULTIPLY: number;
  PRESERVE_SOURCE_ALPHA: number;
}>;
/**
 * Named numeric values exposed as DenoiserBackend.
 */

export const DenoiserBackend: Readonly<{
  TEMPORAL: number; FSR3: number; DLSS_RR: number; DLSS_SR: number;
}>;
/**
 * Named numeric values exposed as ShadingRate.
 */

export const ShadingRate: Readonly<{
  RATE_1X1: number; RATE_1X2: number; RATE_2X1: number; RATE_2X2: number;
  RATE_2X4: number; RATE_4X2: number; RATE_4X4: number;
}>;
/**
 * Named numeric values exposed as ShadingRateCombiner.
 */

export const ShadingRateCombiner: Readonly<{
  PASSTHROUGH: number; OVERRIDE: number; MIN: number; MAX: number; SUM: number;
}>;
/**
 * Named numeric values exposed as VertexFormat.
 */

export const VertexFormat: Readonly<{
  FLOAT: number; FLOAT2: number; FLOAT3: number; FLOAT4: number;
  UINT: number; UINT2: number; UINT3: number; UINT4: number; UCHAR4_NORMALIZED: number;
}>;
/**
 * Named numeric values exposed as DepthFunc.
 */

export const DepthFunc: Readonly<{
  NEVER: number; LESS: number; EQUAL: number; LESS_EQUAL: number;
  GREATER: number; NOT_EQUAL: number; GREATER_EQUAL: number; ALWAYS: number;
}>;
/**
 * Named numeric values exposed as CullMode.
 */

export const CullMode: Readonly<{ NONE: number; FRONT: number; BACK: number }>;
/**
 * Named numeric values exposed as BlendMode.
 */

export const BlendMode: Readonly<{ OPAQUE: number; ALPHA: number; ADDITIVE: number }>;
/**
 * Named numeric values exposed as GpuTextureFormat.
 */

export const GpuTextureFormat: Readonly<{
  RGBA8_UNORM: number; RGBA16_FLOAT: number; R32_FLOAT: number; RG16_FLOAT: number;
  BGRA8_UNORM: number; R32_UINT: number; RG32_UINT: number; R8_UINT: number; D32_FLOAT: number;
  BC6H_UF16: number; BC7_UNORM: number; BC1_UNORM: number; BC1_UNORM_SRGB: number;
  BC3_UNORM: number; INVALID: number;
}>;

/**
 * Describes the buffer values consumed by the native API.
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
   * Boolean state for the owning declaration.
   */

  bindless?: boolean;
  /**
   * Human-readable label retained for diagnostics.
   */

  label?: string;
}
/**
 * Describes the texture values consumed by the native API.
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
   * Numeric value stored by the owning declaration.
   */

  mipLevels?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  arrayLayers?: number;
  /**
   * Boolean option for the owning declaration.
   */

  isCube?: boolean;
  /**
   * Boolean state for the owning declaration.
   */

  bindless?: boolean;
  /**
   * Human-readable label retained for diagnostics.
   */

  label?: string;
}
/**
 * Describes the transient texture values consumed by the native API.
 */

export interface TransientTextureDescriptor extends TextureDescriptor {
  /**
   * Numeric value stored by the owning declaration.
   */

  aliasGroup?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  lifetimeStartPass?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  lifetimeEndPass?: number;
}
/**
 * Describes the texture write values consumed by the native API.
 */

export interface TextureWriteDescriptor {
  /**
   * Numeric value stored by the owning declaration.
   */

  mipLevel?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  arrayLayer?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  originX?: number;
  /**
   * Numeric value stored by the owning declaration.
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
 * Describes the shader module values consumed by the native API.
 */

export interface ShaderModuleDescriptor {
  /**
   * Source value consumed by this operation.
   */

  source?: string | ArrayBuffer | ArrayBufferView;
  /**
   * Text associated with the owning declaration.
   */

  code?: string | ArrayBuffer | ArrayBufferView;
  /**
   * Selected value carried by the owning declaration.
   */

  dxil?: ArrayBuffer | ArrayBufferView;
  /**
   * Boolean option for the owning declaration.
   */

  isDxil?: boolean;
  /**
   * Text associated with the owning declaration.
   */

  entryPoint: string;
  /**
   * Destination or target selected for this operation.
   */

  target: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  stage?: 'vertex' | 'fragment' | 'compute' | 'anyhit' | number;
  /**
   * Numeric value stored by the owning declaration.
   */

  compileFlags?: number;
  /**
   * Selected value carried by the owning declaration.
   */

  hlslVersion?: 2018 | 2021;
  /**
   * Selected value carried by the owning declaration.
   */

  optimizationLevel?: 0 | 1 | 2 | 3;
  /**
   * Numeric value stored by the owning declaration.
   */

  sourceLanguage?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  targetLanguage?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  securityFlags?: number;
  /**
   * The max Source Bytes value in bytes for ShaderModuleDescriptor.
   */

  maxSourceBytes?: number;
  /**
   * max loop depth bound used by ShaderModuleDescriptor.
   */

  maxLoopDepth?: number;
}
/**
 * Describes the ray tracing pipeline values consumed by the native API.
 */

export interface RayTracingPipelineDescriptor {
  /**
   * Native ray gen shader GPU resource used by RayTracingPipelineDescriptor.
   */

  rayGenShader: ResourceRef<ShaderResource>;
  /**
   * Native miss shader GPU resource used by RayTracingPipelineDescriptor.
   */

  missShader: ResourceRef<ShaderResource>;
  /**
   * Native closest hit shader GPU resource used by RayTracingPipelineDescriptor.
   */

  closestHitShader: ResourceRef<ShaderResource>;
  /**
   * Native any hit shader GPU resource used by RayTracingPipelineDescriptor.
   */

  anyHitShader?: ResourceRef<ShaderResource>;
  /**
   * Text associated with the owning declaration.
   */

  rayGenExport?: string;
  /**
   * Text associated with the owning declaration.
   */

  missExport?: string;
  /**
   * Text associated with the owning declaration.
   */

  closestHitExport?: string;
  /**
   * Text associated with the owning declaration.
   */

  anyHitExport?: string;
  /**
   * Text associated with the owning declaration.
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
   * max trace recursion depth bound used by RayTracingPipelineDescriptor.
   */

  maxTraceRecursionDepth?: number;
}
/**
 * Describes the BLAS values consumed by the native API.
 */

export interface BlasDescriptor {
  /**
   * Native vertex buffer GPU resource used by BlasDescriptor.
   */

  vertexBuffer: ResourceRef<BufferResource>;
  /**
   * Number of vertex values represented by BlasDescriptor.
   */

  vertexCount: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  vertexStride?: number;
  /**
   * The vertex Byte Offset value in bytes for BlasDescriptor.
   */

  vertexByteOffset?: number;
  /**
   * Native index buffer GPU resource used by BlasDescriptor.
   */

  indexBuffer?: ResourceRef<BufferResource>;
  /**
   * The index Byte Offset value in bytes for BlasDescriptor.
   */

  indexByteOffset?: number;
  /**
   * Number of index values represented by BlasDescriptor.
   */

  indexCount?: number;
  /**
   * Bit mask of operation flags.
   */

  flags?: number;
  /**
   * Boolean option for the owning declaration.
   */

  allowUpdate?: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  opaque?: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  geometryFlags?: number;
}
/**
 * Related data structure.
 */

export interface ShaderDiagnostic {
  /**
   * Numeric value stored by the owning declaration.
   */

  seq: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  shaderHandle: number;
  /**
   * Boolean state for the owning declaration.
   */

  ok: boolean;
  /**
   * Number of warning values represented by ShaderDiagnostic.
   */

  warningCount: number;
  /**
   * Text associated with the owning declaration.
   */

  message: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  expectedShaderHandle?: number;
  /**
   * Boolean option for the owning declaration.
   */

  staleDiagnostic?: boolean;
}
/**
 * Related data structure.
 */

export interface ShaderReflectionVariable {
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  startOffset: number;
  /**
   * Allocation size in bytes.
   */

  sizeBytes: number;
  /**
   * Selected value carried by the owning declaration.
   */

  varType: 'float' | 'int' | 'uint' | 'bool' | 'struct';
  /**
   * Numeric value stored by the owning declaration.
   */

  rows: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  columns: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  elements: number;
}
/**
 * Related data structure.
 */

export interface ShaderCBufferReflection {
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  bindPoint: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  space: number;
  /**
   * Allocation size in bytes.
   */

  sizeBytes: number;
  /**
   * Ordered values used by the owning declaration.
   */

  vars: ShaderReflectionVariable[];
}
/**
 * Related data structure.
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
   * Numeric value stored by the owning declaration.
   */

  bindPoint: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  space: number;
  /**
   * Number of bind values represented by ShaderResourceReflection.
   */

  bindCount: number;
}
/**
 * Related data structure.
 */

export interface ShaderReflection {
  /**
   * Boolean state for the owning declaration.
   */

  ok: true;
  /**
   * Numeric value stored by the owning declaration.
   */

  shaderHandle: number;
  /**
   * Resources consumed by this operation.
   */

  inputs: Array<{
    semanticName: string; semanticIndex: number; mask: number;
    componentType: number; dxgiFormat: number;
  }>;
  /**
   * Ordered values used by the owning declaration.
   */

  cbuffers: ShaderCBufferReflection[];
  /**
   * Ordered values used by the owning declaration.
   */

  resources: ShaderResourceReflection[];
}
/**
 * Configuration values accepted by cbuffer packer.
 */

export interface CBufferPackerOptions {
  /**
   * Value stored by the owning declaration.
   */

  reflection?: ShaderReflection;
  /**
   * Text associated with the owning declaration.
   */

  cbuffer?: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name?: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  bindPoint?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  alignment?: number;
}
/**
 * Packs named values according to HLSL constant-buffer reflection and alignment rules.
 */

export class CBufferPacker {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {ShaderReflection | CBufferPackerOptions} reflection - Selected input accepted by this operation.
   * @param {CBufferPackerOptions} [options] - Options controlling this operation.
   */
  constructor(reflection: ShaderReflection | CBufferPackerOptions, options?: CBufferPackerOptions);
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly bindPoint: number;
  /**
   * The logical Size Bytes value in bytes for CBufferPacker.
   */

  readonly logicalSizeBytes: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly alignment: number;
  /**
   * The byte Length value in bytes for CBufferPacker.
   */

  readonly byteLength: number;
  /**
   * Ordered values used by the owning declaration.
   */

  readonly variables: readonly Readonly<ShaderReflectionVariable>[];
  /**
   * Sets the value represented by CBufferPacker.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {number | boolean | ArrayLike<number | boolean> | Float32Array | Int32Array | Uint32Array | DataView} value - Operand consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(name: string, value: number | boolean | ArrayLike<number | boolean> |
    Float32Array | Int32Array | Uint32Array | DataView): this;
  /**
   * Performs the operation declared by this signature.
   * @returns {Uint8Array} Returns the Uint8Array value produced by the member.
   */
  toUint8Array(): Uint8Array;
  /**
   * Sets the to buffer for CBufferPacker.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {ResourceRef<BufferResource>} buffer - Native buffer GPU resource used by this operation.
   * @param {number} [dstOffset] - Numeric input accepted by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  writeToBuffer(device: NativeGpuDevice, buffer: ResourceRef<BufferResource>, dstOffset?: number): boolean;
}

/**
 * Related data structure.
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

/** Context identifiers accepted by a canvas target. */
export type CanvasContextId = '2d' | 'bitmaprenderer' | 'webgl' | 'webgl2';

/** Options accepted when requesting a canvas drawing context. */
export type CanvasContextOptions = CanvasRenderingContext2DSettings | WebGLContextAttributes;

/** Structural handle to a WebGPU texture that the native bridge can import. */
export interface WebGpuTextureLike {
  /** Optional diagnostic label. */
  readonly label?: string;
  /** Texture width in texels when exposed. */
  readonly width?: number;
  /** Texture height in texels when exposed. */
  readonly height?: number;
  /** External native handle when exposed by the embedding browser. */
  readonly handle?: number;
}

/** Structural handle to a WebGPU buffer that the native bridge can import. */
export interface WebGpuBufferLike {
  /** Optional diagnostic label. */
  readonly label?: string;
  /** Buffer size in bytes when exposed. */
  readonly size?: number;
  /** External native handle when exposed by the embedding browser. */
  readonly handle?: number;
}

/** Options for transferring an authorized asset into a buffer. */
export interface AssetBufferTransferOptions {
  /** Destination byte offset. */
  bufferOffset?: number;
  /** Source file offset in bytes. */
  fileOffset?: number;
  /** Number of bytes to transfer. */
  byteSize?: number;
  /** Compression applied to the source asset. */
  compression?: 'none' | 'gdeflate';
  /** Expected uncompressed byte count. */
  uncompressedSize?: number;
}

/** Options for transferring an authorized asset into a texture. */
export interface AssetTextureTransferOptions extends AssetBufferTransferOptions {
  /** Destination mip level. */
  mipLevel?: number;
  /** Destination array layer. */
  arrayLayer?: number;
  /** Destination x coordinate in texels. */
  originX?: number;
  /** Destination y coordinate in texels. */
  originY?: number;
  /** Transfer width in texels. */
  width?: number;
  /** Transfer height in texels. */
  height?: number;
  /** Byte stride between uploaded rows. */
  bytesPerRow?: number;
}

/** Completed result of a native DirectStorage transfer. */
export interface DirectStorageTransferResult {
  /** Whether the transfer completed without a native error. */
  readonly ok: boolean;
  /** Bytes written to the destination. */
  readonly bytesTransferred: number;
  /** Bytes read from the compressed source. */
  readonly sourceBytesRead: number;
  /** Whether source bytes were decompressed. */
  readonly compressed: boolean;
  /** Backend that serviced the transfer. */
  readonly backend: string;
  /** Transfer duration in milliseconds. */
  readonly durationMs: number;
  /** Native error text when `ok` is false. */
  readonly error?: string;
}

/** Input color metadata attached to a decoded video texture. */
export interface VideoColorMetadata {
  /** Transfer function such as `srgb` or `pq`. */
  readonly transfer?: string;
  /** Primaries such as `bt709` or `bt2020`. */
  readonly primaries?: string;
  /** Matrix coefficients used to decode the video. */
  readonly matrix?: string;
  /** Signal range. */
  readonly range?: 'limited' | 'full';
  /** Maximum content light level in nits. */
  readonly maxCll?: number;
  /** Average content light level in nits. */
  readonly maxFall?: number;
}

/** Initial state for a hardware-decoded video texture. */
export interface VideoDecoderDescriptor {
  /** Decode width in pixels. */
  width?: number;
  /** Decode height in pixels. */
  height?: number;
  /** Initial frame index. */
  frameIndex?: number;
  /** Whether playback repeats. */
  loop?: boolean;
  /** Whether decoding starts immediately. */
  autoplay?: boolean;
  /** Whether decoded audio is muted. */
  muted?: boolean;
  /** Optional color metadata for conversion and presentation. */
  colorMetadata?: VideoColorMetadata;
}

/** Input used to decode a compressed image texture. */
export interface CompressedTextureDescriptor {
  /** Encoded image bytes. */
  data?: ArrayBuffer | ArrayBufferView;
  /** Authorized encoded-image URI when bytes are not supplied. */
  uri?: string;
  /** Expected width in texels. */
  width?: number;
  /** Expected height in texels. */
  height?: number;
  /** Destination format when decoding does not choose one. */
  format?: TextureFormat;
  /** Resource usage mask. */
  usage?: number;
  /** Whether the texture receives a bindless descriptor. */
  bindless?: boolean;
  /** Diagnostic label. */
  label?: string;
}

/** Asynchronous state of an upload or hardware decode. */
export interface CompressedTextureState {
  /** Whether the native service accepted the request. */
  valid: boolean;
  /** Whether decoded pixels are ready for sampling. */
  ready: boolean;
  /** Whether decoding or upload failed. */
  failed: boolean;
  /** Native error text when a request failed. */
  error?: string;
  /** Decoded width in texels. */
  width?: number;
  /** Decoded height in texels. */
  height?: number;
  /** Destination texture format. */
  format?: string;
}

/** Inputs for a temporal or vendor denoiser command. */
export interface DenoiserPassDescriptor {
  /** Denoiser backend. */
  backend?: DenoiserBackendName | number;
  /** Noise-free color input. */
  colorIn: ResourceRef<TextureResource>;
  /** Depth buffer aligned with color. */
  depth: ResourceRef<TextureResource>;
  /** Screen-space motion vectors. */
  mvec: ResourceRef<TextureResource>;
  /** Diffuse albedo guide. */
  diffAlbedo: ResourceRef<TextureResource>;
  /** Specular albedo guide. */
  specAlbedo: ResourceRef<TextureResource>;
  /** Encoded normal and roughness guide. */
  normalRough: ResourceRef<TextureResource>;
  /** Denoised color output. */
  colorOut: ResourceRef<TextureResource>;
  /** Reset temporal history. */
  resetHistory?: boolean;
  /** Horizontal jitter in pixels. */
  jitterX?: number;
  /** Vertical jitter in pixels. */
  jitterY?: number;
  /** Elapsed frame time in milliseconds. */
  frameTimeDeltaMs?: number;
  /** Specular hit-distance guide. */
  specHitDist?: ResourceRef<TextureResource>;
  /** Whether depth uses an inverted convention. */
  depthInverted?: boolean;
  /** Vendor reconstruction mode identifier. */
  dlssMode?: number;
  /** Current view matrix in column-major order. */
  viewMatrix?: ArrayLike<number>;
  /** Current projection matrix in column-major order. */
  projMatrix?: ArrayLike<number>;
  /** Previous view matrix in column-major order. */
  prevViewMatrix?: ArrayLike<number>;
  /** Previous projection matrix in column-major order. */
  prevProjMatrix?: ArrayLike<number>;
  /** Camera position in world coordinates. */
  cameraPos?: ArrayLike<number>;
  /** Reconstruction sharpening strength. */
  sharpness?: number;
}

/** Inputs for one direct-illumination ReSTIR command. */
export interface RestirDiPassDescriptor {
  /** Top-level acceleration structure. */
  tlas: ResourceRef<TlasResource>;
  /** Packed native light storage buffer. */
  lightsBuffer: ResourceRef<BufferResource>;
  /** Color output texture. */
  colorOut: ResourceRef<TextureResource>;
  /** Active light count. */
  lightCount?: number;
  /** Use the canvas depth target. */
  useCanvasDepth?: boolean;
  /** Reset temporal reservoirs. */
  resetHistory?: boolean;
  /** Use the split-comparison resampling path. */
  splitCompare?: boolean;
  /** Inverse view-projection matrix in column-major order. */
  invViewProj?: ArrayLike<number>;
  /** Camera position in world coordinates. */
  cameraPos?: ArrayLike<number>;
  /** Ambient radiance floor. */
  ambient?: number;
  /** Exposure multiplier. */
  exposure?: number;
  /** Surface bias in scene units. */
  bias?: number;
  /** Confidence weight for split samples. */
  splitRatio?: number;
}

/** Inputs for one indirect-illumination ReSTIR command. */
export interface RestirGiPassDescriptor {
  /** Top-level acceleration structure. */
  tlas: ResourceRef<TlasResource>;
  /** Color output texture. */
  colorOut: ResourceRef<TextureResource>;
  /** Use the canvas depth target. */
  useCanvasDepth?: boolean;
  /** Reset temporal reservoirs. */
  resetHistory?: boolean;
  /** Use the split-comparison resampling path. */
  splitCompare?: boolean;
  /** Inverse view-projection matrix in column-major order. */
  invViewProj?: ArrayLike<number>;
  /** Camera position in world coordinates. */
  cameraPos?: ArrayLike<number>;
  /** Sky radiance multiplier. */
  skyIntensity?: number;
  /** Direction to the directional light. */
  sunDir?: ArrayLike<number>;
  /** Global-illumination intensity multiplier. */
  giStrength?: number;
  /** Exposure multiplier. */
  exposure?: number;
  /** Surface bias in scene units. */
  bias?: number;
  /** Confidence weight for split samples. */
  splitRatio?: number;
}

/** Object-form command accepted by the compatibility submission path. */
export interface EncodedCommandRecord {
  /** Command operation name. */
  readonly op: string;
  /** Native resource handle targeted by the command. */
  readonly handle?: number;
  /** Native pipeline handle. */
  readonly pipeline?: number;
  /** Ordered shader-resource handles. */
  readonly srvs?: readonly number[];
  /** Ordered unordered-access handles. */
  readonly uavs?: readonly number[];
  /** Thread-group counts or encoded dispatch dimensions. */
  readonly workgroups?: readonly [number, number, number];
  /** Raw push-constant dwords. */
  readonly constants?: readonly number[] | null;
  /** Render-target descriptions. */
  readonly colors?: readonly { texture: number; loadOp?: string; clear?: readonly number[] }[];
  /** Depth attachment description. */
  readonly depth?: { texture: number; loadOp?: string; clear?: number } | null;
  /** Native timeline value. */
  readonly value?: number | bigint;
  /** Submission queue identifier. */
  readonly queue?: number | string;
  /** Backup byte offset in bytes. */
  readonly offsetBytes?: number;
  /** Backup byte count. */
  readonly dataBytes?: number;
  /** Application request identifier. */
  readonly requestId?: number;
}

/**
 * Native device interface covering resource creation, shader compilation,
 * command submission, synchronization, ray tracing, video, and diagnostics.
 */
export interface NativeGpuDevice {
  /**
   * Boolean option for the owning declaration.
   */

  readonly isNative: boolean;
  /**
   * Value stored by the owning declaration.
   */

  readonly backend: Backend;
  /**
   * Boolean option for the owning declaration.
   */

  readonly canvasColor: Handle;
  /**
   * Boolean option for the owning declaration.
   */

  readonly canvasDepth: Handle;
  /**
   * Performs the operation declared by this signature.
   * @param {CanvasTarget | null} canvas - Selected input accepted by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  bindCanvas(canvas: CanvasTarget | null): boolean;
  /**
   * Performs the operation declared by this signature.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  pumpFrame(): boolean;
  /**
   * Performs the operation declared by this signature.
   * @param {ResourceRef<ShaderResource>} shader - Native shader GPU resource used by this operation.
   * @param {{ maxFrames?: number; label?: string; }} [options] - Options controlling this operation.
   * @returns {Promise<{ diagnostic: ShaderDiagnostic; reflection: ShaderReflection | null }>} Resolves with the { diagnostic: ShaderDiagnostic; reflection: ShaderReflection | null } result.
   */
  waitForShader(shader: ResourceRef<ShaderResource>, options?: {
    maxFrames?: number;
    label?: string;
  }): Promise<{ diagnostic: ShaderDiagnostic; reflection: ShaderReflection | null }>;
  /**
   * Releases or resets resources owned by this type.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  reset(): boolean;
  /**
   * Returns the reset generation represented by this NativeGpuDevice.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getResetGeneration(): number;
  /**
   * Returns the adapter info represented by this NativeGpuDevice.
   * @returns {AdapterInfo} Returns the AdapterInfo value produced by the member.
   */
  getAdapterInfo(): AdapterInfo;
  /**
   * Returns the memory stats represented by this NativeGpuDevice.
   * @returns {MemoryStats} Returns the MemoryStats value produced by the member.
   */
  getMemoryStats(): MemoryStats;
  /**
   * Returns the pass timings represented by this NativeGpuDevice.
   * @returns {PassTimings | null} Returns the PassTimings value, or null when unavailable.
   */
  getPassTimings(): PassTimings | null;
  /**
   * Sets the target canvas size represented by this NativeGpuDevice.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  setTargetCanvasSize(width: number, height: number): boolean;
  /**
   * Returns the last error represented by this NativeGpuDevice.
   * @returns {DeviceErrorRecord} Returns the DeviceErrorRecord value produced by the member.
   */
  getLastError(): DeviceErrorRecord;
  /**
   * Returns the error history represented by this NativeGpuDevice.
   * @param {number} [sinceSeq] - Numeric input accepted by this operation.
   * @returns {DeviceErrorHistory} Returns the DeviceErrorHistory value produced by the member.
   */
  getErrorHistory(sinceSeq?: number): DeviceErrorHistory;
  /**
   * Releases or resets resources owned by this type.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  clearLastError(): boolean;
  /**
   * Returns the last shader diag represented by this NativeGpuDevice.
   * @param {ResourceRef<ShaderResource> | null} [shader] - Native shader GPU resource used by this operation.
   * @returns {ShaderDiagnostic} Returns the ShaderDiagnostic value produced by the member.
   */
  getLastShaderDiag(shader?: ResourceRef<ShaderResource> | null): ShaderDiagnostic;
  /**
   * Returns the shader reflection represented by this NativeGpuDevice.
   * @param {ResourceRef<ShaderResource>} shader - Native shader GPU resource used by this operation.
   * @returns {ShaderReflection | null} Returns the ShaderReflection value, or null when unavailable.
   */
  getShaderReflection(shader: ResourceRef<ShaderResource>): ShaderReflection | null;
  /**
   * Returns the descriptor index represented by this NativeGpuDevice.
   * @param {ResourceRef} resource - Native GPU resource.
   * @param {'srv' | 'uav'} [viewKind] - Selected input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getDescriptorIndex(resource: ResourceRef, viewKind?: 'srv' | 'uav'): number;
  /**
   * Creates a buffer for NativeGpuDevice.
   * @param {BufferDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {BufferResource} Returns the BufferResource value produced by the member.
   */
  createBuffer(descriptor: BufferDescriptor): BufferResource;
  /**
   * Sets the buffer for NativeGpuDevice.
   * @param {ResourceRef<BufferResource>} buffer - Native buffer GPU resource used by this operation.
   * @param {number} offsetBytes - Byte offset from the start of the allocation.
   * @param {ArrayBufferView} data - Initial contents stored in the resource or object.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  writeBuffer(buffer: ResourceRef<BufferResource>, offsetBytes: number, data: ArrayBufferView): boolean;
  /**
   * Returns the back buffer async for NativeGpuDevice.
   * @param {ResourceRef<BufferResource>} buffer - Native buffer GPU resource used by this operation.
   * @param {number} [offsetBytes] - Byte offset from the start of the allocation.
   * @param {number} [sizeBytes] - Allocation size in bytes.
   * @param {{ requestId?: number; maxAttempts?: number; intervalMs?: number }} [options] - Options controlling this operation.
   * @returns {Promise<Uint8Array>} Resolves with the Uint8Array result.
   */
  readbackBufferAsync(
    buffer: ResourceRef<BufferResource>, offsetBytes?: number, sizeBytes?: number,
    options?: { requestId?: number; maxAttempts?: number; intervalMs?: number },
  ): Promise<Uint8Array>;
  /**
   * Returns the buffer readback represented by this NativeGpuDevice.
   * @returns {{ valid?: boolean; requestId: number; status: number; seq: number; data: Uint8Array; } | null} Returns the { valid?: boolean; requestId: number; status: number; seq: number; data: Uint8Array; } value, or null when unavailable.
   */
  getBufferReadback(): {
    valid?: boolean; requestId: number; status: number;
    seq: number; data: Uint8Array;
  } | null;
  /**
   * Creates a texture for NativeGpuDevice.
   * @param {TextureDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  createTexture(descriptor: TextureDescriptor): TextureResource;
  /**
   * Creates a transient texture for NativeGpuDevice.
   * @param {TransientTextureDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  createTransientTexture(descriptor: TransientTextureDescriptor): TextureResource;
  /**
   * Sets the texture for NativeGpuDevice.
   * @param {ResourceRef<TextureResource>} texture - Native texture GPU resource used by this operation.
   * @param {TextureWriteDescriptor} descriptor - Descriptor for the object or operation.
   * @param {ArrayBufferView} data - Initial contents stored in the resource or object.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  writeTexture(texture: ResourceRef<TextureResource>, descriptor: TextureWriteDescriptor, data: ArrayBufferView): boolean;
  /**
   * Import web gputextures data into NativeGpuDevice.
   * @param {WebGpuTextureLike} texture - Input accepted by this operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  importWebGPUTexture(texture: WebGpuTextureLike): TextureResource;
  /**
   * Import web gpubuffers data into NativeGpuDevice.
   * @param {WebGpuBufferLike} buffer - Input accepted by this operation.
   * @returns {BufferResource} Returns the BufferResource value produced by the member.
   */
  importWebGPUBuffer(buffer: WebGpuBufferLike): BufferResource;
  /**
   * Import web GPU resources data into NativeGpuDevice.
   * @param {string} label - Human-readable label retained for diagnostics.
   * @param {boolean} [isBuffer] - Whether buffer is true for this operation. supplied to this operation.
   * @returns {BufferResource | TextureResource} Returns the BufferResource | TextureResource value produced by the member.
   */
  importWebGpuResource(label: string, isBuffer?: boolean): BufferResource | TextureResource;
  /**
   * Creates a shader module for NativeGpuDevice.
   * @param {ShaderModuleDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {ShaderResource} Returns the ShaderResource value produced by the member.
   */
  createShaderModule(descriptor: ShaderModuleDescriptor): ShaderResource;
  /**
   * Creates a graphics pipeline for NativeGpuDevice.
   * @param {GraphicsPipelineDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {PipelineResource} Returns the PipelineResource value produced by the member.
   */
  createGraphicsPipeline(descriptor: GraphicsPipelineDescriptor): PipelineResource;
  /**
   * Creates a compute pipeline for NativeGpuDevice.
   * @param {ComputePipelineDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {PipelineResource} Returns the PipelineResource value produced by the member.
   */
  createComputePipeline(descriptor: ComputePipelineDescriptor): PipelineResource;
  /**
   * Creates a mesh pipeline for NativeGpuDevice.
   * @param {MeshPipelineDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {PipelineResource} Returns the PipelineResource value produced by the member.
   */
  createMeshPipeline(descriptor: MeshPipelineDescriptor): PipelineResource;
  /**
   * Creates a ray tracing pipeline for NativeGpuDevice.
   * @param {RayTracingPipelineDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {PipelineResource} Returns the PipelineResource value produced by the member.
   */
  createRayTracingPipeline(descriptor: RayTracingPipelineDescriptor): PipelineResource;
  /**
   * Creates a BLAS for NativeGpuDevice.
   * @param {BlasDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {BlasResource} Returns the BlasResource value produced by the member.
   */
  createBLAS(descriptor: BlasDescriptor): BlasResource;
  /**
   * Updates the blas state of this NativeGpuDevice.
   * @param {ResourceRef<BlasResource>} blas - Input accepted by this operation.
   * @param {BlasDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  updateBLAS(blas: ResourceRef<BlasResource>, descriptor: BlasDescriptor): boolean;
  /**
   * Creates a TLAS for NativeGpuDevice.
   * @param {TlasDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {TlasResource} Returns the TlasResource value produced by the member.
   */
  createTLAS(descriptor: TlasDescriptor): TlasResource;
  /**
   * Updates the tlas state of this NativeGpuDevice.
   * @param {ResourceRef<TlasResource>} tlas - Input accepted by this operation.
   * @param {TlasInstance[]} instances - Ordered instances values consumed by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  updateTLAS(tlas: ResourceRef<TlasResource>, instances: TlasInstance[]): boolean;
  /**
   * Creates a fence for NativeGpuDevice.
   * @param {number} [initialValue] - Numeric input accepted by this operation.
   * @returns {FenceResource} Returns the FenceResource value produced by the member.
   */
  createFence(initialValue?: number): FenceResource;
  /**
   * Creates a command encoder for NativeGpuDevice.
   * @param {CommandEncoderOptions} [options] - Options controlling this operation.
   * @returns {BinaryCommandEncoder} Returns the BinaryCommandEncoder value produced by the member.
   */
  createCommandEncoder(options?: CommandEncoderOptions): BinaryCommandEncoder;
  /**
   * Records the submit commands command through NativeGpuDevice.
   * @param {readonly EncodedCommandRecord[]} commands - Ordered commands values consumed by this operation.
   * @param {boolean} [active] - Whether active is true for this operation. supplied to this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  submitCommands(commands: readonly EncodedCommandRecord[], active?: boolean): boolean;
  /**
   * Records the submit binary commands command through NativeGpuDevice.
   * @param {ArrayBuffer | ArrayBufferView} commands - Selected input accepted by this operation.
   * @param {boolean} [active] - Whether active is true for this operation. supplied to this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  submitBinaryCommands(commands: ArrayBuffer | ArrayBufferView, active?: boolean): boolean;
  /**
   * Releases native resources held by this NativeGpuDevice.
   * @param {ResourceRef} resource - Native GPU resource.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  destroy(resource: ResourceRef): boolean;
  /**
   * Load asset to buffers data into NativeGpuDevice.
   * @param {string} uri - Authorized asset URI.
   * @param {ResourceRef<BufferResource>} buffer - Native buffer GPU resource used by this operation.
   * @param {AssetBufferTransferOptions} [options] - Options controlling this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  loadAssetToBuffer(uri: string, buffer: ResourceRef<BufferResource>, options?: AssetBufferTransferOptions): boolean;
  /**
   * Load asset to textures data into NativeGpuDevice.
   * @param {string} uri - Authorized asset URI.
   * @param {ResourceRef<TextureResource>} texture - Native texture GPU resource used by this operation.
   * @param {AssetTextureTransferOptions} [options] - Options controlling this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  loadAssetToTexture(uri: string, texture: ResourceRef<TextureResource>, options?: AssetTextureTransferOptions): boolean;
  /**
   * Creates a video texture for NativeGpuDevice.
   * @param {string} uri - Authorized asset URI.
   * @param {VideoDecoderDescriptor} [descriptor] - Descriptor for the object or operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  createVideoTexture(uri: string, descriptor?: VideoDecoderDescriptor): TextureResource;
  /**
   * Performs the operation declared by this signature.
   * @param {ArrayBufferView | ArrayBuffer} data - Initial contents stored in the resource or object.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  transcodeCompressedTexture(data: ArrayBufferView | ArrayBuffer): TextureResource;
  /**
   * Performs the operation declared by this signature.
   * @param {ArrayBufferView | ArrayBuffer} data - Initial contents stored in the resource or object.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  transcodeAndUploadCompressedTexture(data: ArrayBufferView | ArrayBuffer): TextureResource;
  /**
   * Decode compressed textures data into NativeGpuDevice.
   * @param {CompressedTextureDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  decodeCompressedTexture(descriptor: CompressedTextureDescriptor): TextureResource;
  /**
   * Decode and upload compressed textures data into NativeGpuDevice.
   * @param {CompressedTextureDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  decodeAndUploadCompressedTexture(descriptor: CompressedTextureDescriptor): TextureResource;
  /**
   * Returns the compressed texture state represented by this NativeGpuDevice.
   * @param {ResourceRef<TextureResource>} texture - Native texture GPU resource used by this operation.
   * @returns {CompressedTextureState | null} Returns the CompressedTextureState value, or null when unavailable.
   */
  getCompressedTextureState(texture: ResourceRef<TextureResource>): CompressedTextureState | null;
  /**
   * Creates a hardware recorder for NativeGpuDevice.
   * @param {RecorderDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {RecorderResource} Returns the RecorderResource value produced by the member.
   */
  createHardwareRecorder(descriptor: RecorderDescriptor): RecorderResource;
  /**
   * Adds the supplied input to this NativeGpuDevice.
   * @param {ResourceRef<RecorderResource>} recorder - Input accepted by this operation.
   * @param {RecorderAudioTrack} descriptor - Descriptor for the object or operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  addRecorderAudioTrack(recorder: ResourceRef<RecorderResource>, descriptor: RecorderAudioTrack): boolean;
  /**
   * Records the record texture command through NativeGpuDevice.
   * @param {ResourceRef<RecorderResource>} recorder - Input accepted by this operation.
   * @param {ResourceRef<TextureResource>} texture - Native texture GPU resource used by this operation.
   * @param {number} [frameIndex] - Zero-based frame index used by this operation. supplied to this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  recordTexture(recorder: ResourceRef<RecorderResource>, texture: ResourceRef<TextureResource>, frameIndex?: number): boolean;
  /**
   * Performs the operation declared by this signature.
   * @param {ResourceRef<RecorderResource>} recorder - Input accepted by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  finishHardwareRecorder(recorder: ResourceRef<RecorderResource>): boolean;
  /**
   * Returns the recorder stats represented by this NativeGpuDevice.
   * @param {ResourceRef<RecorderResource>} recorder - Input accepted by this operation.
   * @returns {RecorderStats} Returns the RecorderStats value produced by the member.
   */
  getRecorderStats(recorder: ResourceRef<RecorderResource>): RecorderStats;
}

/**
 * Related data structure.
 */

export interface VendorAdapterInfo {
  /**
   * Text associated with the owning declaration.
   */

  slVersion: string;
  /**
   * Text associated with the owning declaration.
   */

  dlssVersion: string;
  /**
   * Text associated with the owning declaration.
   */

  dlssRrVersion: string;
  /**
   * Text associated with the owning declaration.
   */

  fsrUpscaleVersion: string;
  /**
   * Text associated with the owning declaration.
   */

  fsrFrameGenVersion: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  reflexMode: 0 | 1 | 2 | number;
  /**
   * Boolean option for the owning declaration.
   */

  dlssSrEvaluated: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  dlssRrEvaluated: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  fsr3Evaluated: boolean;
}
/**
 * Related data structure.
 */

/** Graphics features reported for the active adapter. */
export interface AdapterFeatures {
  /** DirectX Raytracing availability. */
  dxr: boolean;
  /** DLSS super-resolution availability. */
  dlss: boolean;
  /** DLSS ray-reconstruction availability. */
  dlssRayReconstruction: boolean;
  /** DLSS frame-generation availability. */
  dlssFrameGen: boolean;
  /** FSR 3 availability. */
  fsr3: boolean;
  /** FSR frame-generation availability. */
  fsr3FrameGen: boolean;
  /** Reflex availability. */
  reflex: boolean;
  /** DXC just-in-time shader compilation availability. */
  dxcJit: boolean;
  /** Mesh-shader support. */
  meshShader: boolean;
  /** Shader Model 6.6 bindless-resource support. */
  bindlessSm66: boolean;
  /** Typed 64-bit atomic operations. */
  int64TypedAtomics: boolean;
  /** Group-shared 64-bit atomic operations. */
  int64GroupSharedAtomics: boolean;
  /** Wave intrinsic support. */
  waveOps: boolean;
  /** Native half-precision support. */
  nativeFp16: boolean;
  /** Variable-rate shading Tier 2 support. */
  vrsTier2: boolean;
  /** Asynchronous compute queue support. */
  asyncCompute: boolean;
  /** Execute-indirect count support. */
  executeIndirectCount: boolean;
  /** Hardware-assisted asset streaming. */
  directStorage: boolean;
  /** Rasterizer-ordered views. */
  rov: boolean;
  /** Conservative rasterization. */
  conservativeRaster: boolean;
  /** Hardware video encoding. */
  videoEncode: boolean;
  /** Hardware video decoding. */
  videoDecode: boolean;
  /** GDeflate decompression. */
  gdeflateSupported: boolean;
}

/** Identity, features, diagnostics, and cache counters reported by the selected D3D12 adapter. */
export interface AdapterInfo {
  /**
   * Boolean state for the owning declaration.
   */

  valid: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  vendorId: number;
  /**
   * Text associated with the owning declaration.
   */

  api: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  dxrTier: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  shaderModel: number;
  /**
   * Text associated with the owning declaration.
   */

  deviceName: string;
  /** Largest individual buffer allocation in megabytes. */
  maxBufferBytesMB: number;
  /** Number of resources that have not been destroyed. */
  activeResourceCount: number;
  /** Frames submitted by the native device. */
  framesExecuted: number;
  /** Most recently created top-level acceleration-structure handle. */
  lastTlasHandle: number;
  /** Instance count in the most recent top-level structure. */
  lastTlasInstanceCount: number;
  /** Recent top-level instances with mask 0x02. */
  lastTlasMask02Count: number;
  /** Recent top-level instances with mask 0xff. */
  lastTlasMaskFFCount: number;
  /** Recent top-level instances using another mask. */
  lastTlasMaskOtherCount: number;
  /** DXIL cache hits. */
  dxilCacheHits: number;
  /** DXIL cache misses. */
  dxilCacheMisses: number;
  /** Pipeline-state cache hits. */
  psoCacheHits: number;
  /** Pipeline-state cache misses. */
  psoCacheMisses: number;
  /** Directory containing cached shader artifacts. */
  shaderCacheDir: string;
  /** Ahead-of-time shader cache hits. */
  aotShaderHits: number;
  /** Ahead-of-time shader cache misses. */
  aotShaderMisses: number;
  /** Shader compilations performed at runtime. */
  runtimeDxcCompiles: number;
  /** Number of entries in the ahead-of-time shader pack. */
  aotPackEntries: number;
  /** Whether the ahead-of-time shader pack loaded. */
  aotPackLoaded: boolean;
  /** Active DirectStorage backend name. */
  directStorageBackend: string;
  /** Whether GDeflate acceleration is available. */
  gdeflateSupported: boolean;
  /**
   * Value stored by the owning declaration.
   */

  features: AdapterFeatures;
  /**
   * Value stored by the owning declaration.
   */

  vendor: VendorAdapterInfo;
}

/**
 * Related data structure.
 */

export interface TlasInstance {
  /**
   * Value stored by the owning declaration.
   */

  blas: ResourceRef<BlasResource>;
  /**
   * Numeric value stored by the owning declaration.
   */

  instanceId?: number;
  /**
   * Bit mask controlling which instances participate.
   */

  mask?: number;
  /**
   * Bit mask of operation flags.
   */

  flags?: number;
  /**
   * Transform applied to the object in its parent coordinate space.
   */

  transform?: ArrayLike<number>;
}
/**
 * Related data structure.
 */

export interface RecorderAudioTrack {
  /**
   * Text associated with the owning declaration.
   */

  assetUri: string;
  /**
   * Start offset in seconds.
   */

  startSec?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  volume?: number;
  /**
   * Boolean state for the owning declaration.
   */

  loop?: boolean;
}
/**
 * Result returned by this operation.
 */

export interface RecorderStats {
  /**
   * Text associated with the owning declaration.
   */

  backend: 'unavailable' | 'nvenc' | 'amf' | 'mediafoundation';
  /**
   * Boolean option for the owning declaration.
   */

  zeroCopyInput: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  cpuPixelReadback: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  encodedFrames: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  droppedFrames: number;
  /**
   * avg encode time in milliseconds.
   */

  avgEncodeMs: number;
  /**
   * Text associated with the owning declaration.
   */

  codec: '' | 'h264' | 'hevc' | 'hevc-10bit' | 'hevc10';
  /**
   * Boolean option for the owning declaration.
   */

  hdr10Bit: boolean;
  /**
   * Number of audio track values represented by RecorderStats.
   */

  audioTrackCount?: number;
}
/**
 * Related data structure.
 */

export interface RecorderResource extends GpuResource<'recorder'> {
  /**
   * Number of audio track values represented by RecorderResource.
   */

  readonly audioTrackCount: number;
  /**
   * Adds the supplied input to this RecorderResource.
   * @param {RecorderAudioTrack} descriptor - Descriptor for the object or operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  addAudioTrack(descriptor: RecorderAudioTrack): boolean;
  /**
   * Records the record texture command through RecorderResource.
   * @param {ResourceRef<TextureResource>} texture - Native texture GPU resource used by this operation.
   * @param {number} [frameIndex] - Zero-based frame index used by this operation. supplied to this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  recordTexture(texture: ResourceRef<TextureResource>, frameIndex?: number): boolean;
  /**
   * Performs the operation declared by this signature.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  finish(): boolean;
  /**
   * Returns the stats represented by this RecorderResource.
   * @returns {RecorderStats} Returns the RecorderStats value produced by the member.
   */
  getStats(): RecorderStats;
}

/**
 * Related data structure.
 */

export interface CommandConstants {
/**
 * Numeric value stored by the owning declaration.
 */

constants?: ArrayLike<number>; }
/**
 * Describes the dispatch values consumed by the native API.
 */

export interface DispatchDescriptor extends CommandConstants {
  /**
   * Native pipeline GPU resource used by DispatchDescriptor.
   */

  pipeline: ResourceRef<PipelineResource>;
  /**
   * Ordered values used by the owning declaration.
   */

  srvs?: ResourceRef[];
  /**
   * Ordered values used by the owning declaration.
   */

  uavs?: ResourceRef[];
  /**
   * Numeric value stored by the owning declaration.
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
 * Describes the simple dispatch values consumed by the native API.
 */

export interface SimpleDispatchDescriptor extends CommandConstants {
  /**
   * Native pipeline GPU resource used by SimpleDispatchDescriptor.
   */

  pipeline: ResourceRef<PipelineResource>;
  /**
   * Numeric value stored by the owning declaration.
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
 * Describes the render pass values consumed by the native API.
 */

export interface RenderPassDescriptor {
  /**
   * Numeric value stored by the owning declaration.
   */

  colors?: Array<{
    texture: ResourceRef<TextureResource>; loadOp?: 'load' | 'clear'; clear?: ArrayLike<number>;
  }>;
  /**
   * Numeric value stored by the owning declaration.
   */

  depth?: { texture: ResourceRef<TextureResource>; loadOp?: 'load' | 'clear'; clear?: number } | ResourceRef<TextureResource>;
  /**
   * Selected value carried by the owning declaration.
   */

  depthLoadOp?: 'load' | 'clear';
  /**
   * Numeric value stored by the owning declaration.
   */

  depthClear?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  stencil?: { loadOp?: 'load' | 'clear'; clear?: number };
  /**
   * Selected value carried by the owning declaration.
   */

  stencilLoadOp?: 'load' | 'clear';
  /**
   * Numeric value stored by the owning declaration.
   */

  stencilClear?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  vrs?: {
    texture?: ResourceRef<TextureResource>; shadingRateImage?: ResourceRef<TextureResource>;
    baseRate?: string; baseShadingRate?: number | string;
    combiner?: number | string; shadingRateCombiner?: number | string;
  };
  /**
   * Native shading rate image GPU resource used by RenderPassDescriptor.
   */

  shadingRateImage?: ResourceRef<TextureResource>;
  /**
   * Numeric value stored by the owning declaration.
   */

  baseShadingRate?: number | string;
  /**
   * Numeric value stored by the owning declaration.
   */

  shadingRateCombiner?: number | string;
}
/**
 * Describes the draw indexed values consumed by the native API.
 */

export interface DrawIndexedDescriptor {
  /**
   * Native pipeline GPU resource used by DrawIndexedDescriptor.
   */

  pipeline: ResourceRef<PipelineResource>;
  /**
   * Numeric value stored by the owning declaration.
   */

  vertexBuffers?: Array<ResourceRef<BufferResource> | { buffer: ResourceRef<BufferResource>; offset?: number; stride?: number }>;
  /**
   * Ordered values used by the owning declaration.
   */

  vertexBufferHandles?: ResourceRef<BufferResource>[];
  /**
   * Numeric value stored by the owning declaration.
   */

  vertexBufferOffsets?: ArrayLike<number>;
  /**
   * Numeric value stored by the owning declaration.
   */

  vertexBufferStrides?: ArrayLike<number>;
  /**
   * Native index buffer GPU resource used by DrawIndexedDescriptor.
   */

  indexBuffer?: ResourceRef<BufferResource>;
  /**
   * Selected value carried by the owning declaration.
   */

  indexFormat?: 'uint16' | 'uint32' | 0 | 1;
  /**
   * The index Offset Bytes value in bytes for DrawIndexedDescriptor.
   */

  indexOffsetBytes?: number;
  /**
   * Number of index values represented by DrawIndexedDescriptor.
   */

  indexCount?: number;
  /**
   * Number of index or vertex values represented by DrawIndexedDescriptor.
   */

  indexOrVertexCount?: number;
  /**
   * Number of instance values represented by DrawIndexedDescriptor.
   */

  instanceCount?: number;
  /**
   * Zero-based first index used by DrawIndexedDescriptor.
   */

  firstIndex?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  firstIndexOrVertex?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  baseVertex?: number;
  /**
   * Ordered values used by the owning declaration.
   */

  cbvHandles?: ResourceRef<BufferResource>[];
  /**
   * Numeric value stored by the owning declaration.
   */

  cbvOffsets?: ArrayLike<number>;
  /**
   * Native instance buffer GPU resource used by DrawIndexedDescriptor.
   */

  instanceBuffer?: ResourceRef<BufferResource>;
  /**
   * Numeric value stored by the owning declaration.
   */

  instanceBufferOffset?: number;
  /**
   * Ordered values used by the owning declaration.
   */

  srvs?: ResourceRef[];
  /**
   * Ordered values used by the owning declaration.
   */

  srvTextures?: ResourceRef[];
  /**
   * Numeric value stored by the owning declaration.
   */

  samplerModes?: ArrayLike<number>;
}
/**
 * Describes the execute indirect values consumed by the native API.
 */

export interface ExecuteIndirectDescriptor extends CommandConstants {
  /**
   * Category selected for this item.
   */

  kind?: 'compute' | 'mesh' | 0 | 1;
  /**
   * Native pipeline GPU resource used by ExecuteIndirectDescriptor.
   */

  pipeline: ResourceRef<PipelineResource>;
  /**
   * Native args buffer GPU resource used by ExecuteIndirectDescriptor.
   */

  argsBuffer: ResourceRef<BufferResource>;
  /**
   * The args Offset Bytes value in bytes for ExecuteIndirectDescriptor.
   */

  argsOffsetBytes?: number;
  /**
   * Number of max command values represented by ExecuteIndirectDescriptor.
   */

  maxCommandCount?: number;
  /**
   * Native count buffer GPU resource used by ExecuteIndirectDescriptor.
   */

  countBuffer?: ResourceRef<BufferResource>;
  /**
   * The count Offset Bytes value in bytes for ExecuteIndirectDescriptor.
   */

  countOffsetBytes?: number;
}
/**
 * Describes the overlap values consumed by the native API.
 */

export interface OverlapDescriptor {
/**
 * Boolean option for the owning declaration.
 */

overlap?: boolean; }
/**
 * Type used for reflex mode name values in the Casimir SDK.
 */

export type ReflexModeName = 'off' | 'on' | 'boost';
/**
 * Configuration values accepted by step video texture.
 */

export interface StepVideoTextureOptions {
  /**
   * Zero-based frame index used by StepVideoTextureOptions.
   */

  frameIndex?: number;
  /**
   * Boolean state for the owning declaration.
   */

  loop?: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  playbackTimeSec?: number;
}
/**
 * Encodes GPU work into a compact binary command stream.
 */

export class BinaryCommandEncoder {
  /**
   * Records the dispatch compute command through BinaryCommandEncoder.
   * @param {DispatchDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  dispatchCompute(descriptor: DispatchDescriptor): this;
  /**
   * Performs the operation declared by this signature.
   * @param {RenderPassDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  beginRenderPass(descriptor: RenderPassDescriptor): this;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  endRenderPass(): this;
  /**
   * Sets the viewport scissor represented by this BinaryCommandEncoder.
   * @param {{ x?: number; y?: number; width?: number; height?: number; minDepth?: number; maxDepth?: number; scissorLeft?: number; scissorTop?: number; scissorRight?: number; scissorBottom?: number; }} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setViewportScissor(descriptor: {
    x?: number; y?: number; width?: number; height?: number;
    minDepth?: number; maxDepth?: number; scissorLeft?: number; scissorTop?: number;
    scissorRight?: number; scissorBottom?: number;
  }): this;
  /**
   * Records the draw indexed command through BinaryCommandEncoder.
   * @param {DrawIndexedDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  drawIndexed(descriptor: DrawIndexedDescriptor): this;
  /**
   * Records the dispatch mesh command through BinaryCommandEncoder.
   * @param {SimpleDispatchDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  dispatchMesh(descriptor: SimpleDispatchDescriptor): this;
  /**
   * Records the dispatch async compute command through BinaryCommandEncoder.
   * @param {SimpleDispatchDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  dispatchAsyncCompute(descriptor: SimpleDispatchDescriptor): this;
  /**
   * Records the dispatch rays command through BinaryCommandEncoder.
   * @param {SimpleDispatchDescriptor & { output?: ResourceRef<TextureResource | BufferResource>; outputTexture?: ResourceRef<TextureResource>; width: number; height: number; depth?: number; }} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  dispatchRays(descriptor: SimpleDispatchDescriptor & {
    output?: ResourceRef<TextureResource | BufferResource>;
    outputTexture?: ResourceRef<TextureResource>;
    width: number; height: number; depth?: number;
  }): this;
  /**
   * Performs the operation declared by this signature.
   * @param {ExecuteIndirectDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  executeIndirect(descriptor: ExecuteIndirectDescriptor): this;
  /**
   * Performs the operation declared by this signature.
   * @param {'direct' | 'compute' | 'async' | 0 | 1} queue - Selected input accepted by this operation.
   * @param {ResourceRef<FenceResource>} fence - Input accepted by this operation.
   * @param {number | bigint} [value] - Operand consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  queueSignal(queue: 'direct' | 'compute' | 'async' | 0 | 1, fence: ResourceRef<FenceResource>, value?: number | bigint): this;
  /**
   * Performs the operation declared by this signature.
   * @param {'direct' | 'compute' | 'async' | 0 | 1} queue - Selected input accepted by this operation.
   * @param {ResourceRef<FenceResource>} fence - Input accepted by this operation.
   * @param {number | bigint} [value] - Operand consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  queueWait(queue: 'direct' | 'compute' | 'async' | 0 | 1, fence: ResourceRef<FenceResource>, value?: number | bigint): this;
  /**
   * Performs the operation declared by this signature.
   * @param {ResourceRef<TextureResource>} texture - Native texture GPU resource used by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  acquireTransientTexture(texture: ResourceRef<TextureResource>): this;
  /**
   * Releases native resources held by this BinaryCommandEncoder.
   * @param {ResourceRef<TextureResource>} texture - Native texture GPU resource used by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  releaseTransientTexture(texture: ResourceRef<TextureResource>): this;
  /**
   * Performs the operation declared by this signature.
   * @param {{ passId: number; phase?: 'begin' | 'end'; name: string }} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  timestampMarker(descriptor: { passId: number; phase?: 'begin' | 'end'; name: string }): this;
  /**
   * Creates a BLAS for BinaryCommandEncoder.
   * @param {BlasDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  createBLAS(descriptor: BlasDescriptor): this;
  /**
   * Updates the blas state of this BinaryCommandEncoder.
   * @param {ResourceRef<BlasResource>} blas - Input accepted by this operation.
   * @param {BlasDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  updateBLAS(blas: ResourceRef<BlasResource>, descriptor: BlasDescriptor): this;
  /**
   * Updates the tlas state of this BinaryCommandEncoder.
   * @param {ResourceRef<TlasResource>} tlas - Input accepted by this operation.
   * @param {TlasInstance[]} [instances] - Ordered instances values consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  updateTLAS(tlas: ResourceRef<TlasResource>, instances?: TlasInstance[]): this;
  /**
   * Returns the back buffer for BinaryCommandEncoder.
   * @param {ResourceRef<BufferResource>} buffer - Native buffer GPU resource used by this operation.
   * @param {{ offsetBytes?: number; dataBytes: number; requestId: number; }} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  readbackBuffer(buffer: ResourceRef<BufferResource>, descriptor: {
    offsetBytes?: number; dataBytes: number; requestId: number;
  }): this;
  /**
   * Performs the operation declared by this signature.
   * @param {DenoiserPassDescriptor} descriptor - Scene color, guides, matrices, and denoiser settings.
   * @returns {this} Returns this instance for method chaining.
   */
  runDenoiserPass(descriptor: DenoiserPassDescriptor): this;
  /**
   * Performs the operation declared by this signature.
   * @param {RestirDiPassDescriptor} descriptor - Scene, lights, output, camera, and sampling settings.
   * @returns {this} Returns this instance for method chaining.
   */
  runRestirDiPass(descriptor: RestirDiPassDescriptor): this;
  /**
   * Performs the operation declared by this signature.
   * @param {RestirGiPassDescriptor} descriptor - Scene, output, camera, and sampling settings.
   * @returns {this} Returns this instance for method chaining.
   */
  runRestirGiPass(descriptor: RestirGiPassDescriptor): this;
  /**
   * Performs the operation declared by this signature.
   * @param {{ source: ResourceRef<TextureResource>; mode?: CompositeModeName; opacity?: number; preserveSourceAlpha?: boolean; }} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  compositeToCanvas(descriptor: {
    source: ResourceRef<TextureResource>; mode?: CompositeModeName;
    opacity?: number; preserveSourceAlpha?: boolean;
  }): this;
  /**
   * Creates a transient texture for BinaryCommandEncoder.
   * @param {TransientTextureDescriptor & { handle: ResourceRef<TextureResource> }} descriptor - Descriptor for the object or operation.
   * @returns {this} Returns this instance for method chaining.
   */
  createTransientTexture(descriptor: TransientTextureDescriptor & { handle: ResourceRef<TextureResource> }): this;
  /**
   * Sets the reflex mode represented by this BinaryCommandEncoder.
   * @param {ReflexModeName | 0 | 1 | 2} mode - Mode selected for this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setReflexMode(mode: ReflexModeName | 0 | 1 | 2): this;
  /**
   * Updates video texture on BinaryCommandEncoder.
   * @param {ResourceRef<TextureResource>} texture - Native texture GPU resource used by this operation.
   * @param {StepVideoTextureOptions} [options] - Options controlling this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  stepVideoTexture(
    texture: ResourceRef<TextureResource>,
    options?: StepVideoTextureOptions,
  ): this;
  /**
   * Performs the operation declared by this signature.
   * @returns {Uint8Array} Returns the Uint8Array value produced by the member.
   */
  finish(): Uint8Array;
  /**
   * Records the submit command through BinaryCommandEncoder.
   * @param {boolean} [active] - Whether active is true for this operation. supplied to this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  submit(active?: boolean): boolean;
}

/**
 * Reports whether the current host provides a native GPU implementation.
 */

export function isNativeGpuSupported(): boolean;
/**
 * Exported package constant.
 */

export const NativeGpuDevice: { readonly prototype: NativeGpuDevice };
/**
 * Creates a native GPU device or a safe fallback facade when native execution is unavailable.
 */

export function requestNativeDevice(options?: { canvas?: CanvasTarget | null }): NativeGpuDevice;
export default requestNativeDevice;
