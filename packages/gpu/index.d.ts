// @casimir-gpu/gpu — Tier 1 low-level native GPU API.
// Dual-licensed under MIT OR Apache-2.0.

declare const casimirHandleBrand: unique symbol;

/** Creates a compile-time-only branded number so resource handles cannot be mixed accidentally. */
type CasimirBrandedHandle<TKind extends string> = number & {
  readonly [casimirHandleBrand]: TKind;
};

/** Handle for a native storage, vertex, index, or ray-tracing buffer. */
export type CasimirBufferHandle = CasimirBrandedHandle<'buffer'>;
/** Handle for a sampled, storage, render-target, or depth texture. */
export type CasimirTextureHandle = CasimirBrandedHandle<'texture'>;
/** Handle for an HLSL/DXIL shader module. */
export type CasimirShaderHandle = CasimirBrandedHandle<'shader'>;
/** Handle for a bottom-level acceleration structure. */
export type CasimirBlasHandle = CasimirBrandedHandle<'blas'>;
/** Handle for a top-level acceleration structure. */
export type CasimirTlasHandle = CasimirBrandedHandle<'tlas'>;
/** Handle for a compute pipeline created with the legacy fixed binding layout. */
export type CasimirComputePipelineHandle = CasimirBrandedHandle<'compute-pipeline'>;
/** Handle for a mesh/amplification pipeline. */
export type CasimirMeshPipelineHandle = CasimirBrandedHandle<'mesh-pipeline'>;
/** Handle for a full DXR state object. */
export type CasimirRtPipelineHandle = CasimirBrandedHandle<'rt-pipeline'>;
/** Handle for a timeline fence. */
export type CasimirFenceHandle = CasimirBrandedHandle<'fence'>;
/** Handle for a hardware-decoded video texture. */
export type CasimirVideoTextureHandle = CasimirBrandedHandle<'video-texture'>;
/** Handle for a hardware recorder. */
export type CasimirRecorderHandle = CasimirBrandedHandle<'recorder'>;
/** Stable index passed to HLSL `ResourceDescriptorHeap[index]`. */
export type CasimirDescriptorIndex = CasimirBrandedHandle<'descriptor-index'>;

/** Any native resource handle currently returned by the API. */
export type CasimirAnyHandle =
  | CasimirBufferHandle
  | CasimirTextureHandle
  | CasimirShaderHandle
  | CasimirBlasHandle
  | CasimirTlasHandle
  | CasimirComputePipelineHandle
  | CasimirMeshPipelineHandle
  | CasimirRtPipelineHandle
  | CasimirFenceHandle
  | CasimirVideoTextureHandle
  | CasimirRecorderHandle
  | CasimirDescriptorIndex;

/** Logical resource category reported by a resource wrapper. */
export type CasimirGpuResourceKind =
  | 'buffer'
  | 'texture'
  | 'shader'
  | 'blas'
  | 'tlas'
  | 'pipeline'
  | 'fence'
  | 'recorder';

/**
 * A native GPU resource with explicit lifetime management.
 *
 * @remarks Call {@link destroy} when the resource is no longer needed. Resources
 * are not garbage-collected automatically.
 */
export interface CasimirGpuResource<
  TKind extends CasimirGpuResourceKind = CasimirGpuResourceKind,
  THandle extends number = number,
> {
  /** Branded native handle. Pass the resource object when possible. */
  readonly handle: THandle;
  /** Resource category. */
  readonly kind: TKind;
  /** Releases the native resource. Returns false when it was already destroyed or the host is absent. */
  destroy(): boolean;
}

/** Buffer resource returned by {@link CasimirNativeGpuDevice.createBuffer}. */
export type CasimirBufferResource = CasimirGpuResource<'buffer', CasimirBufferHandle>;
/** Texture resource returned by {@link CasimirNativeGpuDevice.createTexture}. */
export type CasimirTextureResource = CasimirGpuResource<'texture', CasimirTextureHandle>;
/** Hardware-decoded frame exposed as a Bindless texture. */
export type CasimirVideoTextureResource = CasimirTextureResource & {
  /** Decoded width in pixels. */
  readonly width: number;
  /** Decoded height in pixels. */
  readonly height: number;
  /** Metadata carried into the texture resource contract. */
  readonly colorMetadata?: CasimirVideoColorMetadata;
};
/** Shader module returned by {@link CasimirNativeGpuDevice.createShaderModule}. */
export type CasimirShaderResource = CasimirGpuResource<'shader', CasimirShaderHandle>;
/** BLAS returned by {@link CasimirNativeGpuDevice.createBLAS}. */
export type CasimirBlasResource = CasimirGpuResource<'blas', CasimirBlasHandle>;
/** TLAS returned by {@link CasimirNativeGpuDevice.createTLAS}. */
export type CasimirTlasResource = CasimirGpuResource<'tlas', CasimirTlasHandle>;
/** Compute pipeline returned by {@link CasimirNativeGpuDevice.createComputePipeline}. */
export type CasimirComputePipelineResource =
  CasimirGpuResource<'pipeline', CasimirComputePipelineHandle>;
/** Mesh/amplification pipeline returned by {@link CasimirNativeGpuDevice.createMeshPipeline}. */
export type CasimirMeshPipelineResource =
  CasimirGpuResource<'pipeline', CasimirMeshPipelineHandle>;
/** Full DXR state object with an automatically managed shader binding table. */
export type CasimirRtPipelineResource =
  CasimirGpuResource<'pipeline', CasimirRtPipelineHandle>;
/** Timeline fence resource. */
export type CasimirFenceResource = CasimirGpuResource<'fence', CasimirFenceHandle>;
/** Owner of a live NVENC session with a muxed output file. */
export interface CasimirHardwareRecorderResource
  extends CasimirGpuResource<'recorder', CasimirRecorderHandle> {
  /** Number of accepted external audio tracks. */
  readonly audioTrackCount: number;
  /** Registers one authorized WAV or MP3 track before finish(). */
  addAudioTrack(desc: CasimirRecorderAudioTrackDescriptor): boolean;
  /** Encodes one native texture at its current completed contents. */
  recordTexture(
    texture: CasimirTextureResource | CasimirTextureHandle,
    frameIndex?: number,
  ): boolean;
  /** Flushes packets, remuxes the output, and releases the session. */
  finish(): boolean;
  /** Returns authoritative shared-bridge encoder telemetry. */
  getStats(): CasimirRecorderStats;
}

/** Runtime telemetry for the D3D12-to-D3D11 NVENC bridge. */
export interface CasimirRecorderStats {
  /** Active zero-copy encoder bridge, or `unavailable` in fallback mode. */
  backend: 'nvenc-d3d11-shared-bridge' | string;
  /** True when textures cross APIs through shared VRAM. */
  zeroCopyInput: boolean;
  /** Must be false for the production recorder path. */
  cpuPixelReadback: boolean;
  encodedFrames: number;
  droppedFrames: number;
  /** Number of tracks registered for LGPL AAC muxing. */
  audioTrackCount?: number;
  avgEncodeMs: number;
  codec: 'h264' | 'hevc' | 'av1' | string;
  hdr10Bit: boolean;
}

/** Handles that own persistent bindless descriptors. */
export type CasimirBindableHandle =
  | CasimirBufferHandle
  | CasimirTextureHandle
  | CasimirTlasHandle;

/** Resource wrappers that own persistent bindless descriptors. */
export type CasimirBindableResource =
  | CasimirBufferResource
  | CasimirTextureResource
  | CasimirTlasResource;

/** Texture formats understood by the Tier 1 contract. */
export type CasimirTextureFormat =
  | 'rgba8unorm'
  | 'rgba8unorm-srgb'
  | 'rgba16float'
  | 'r32float'
  | 'rg16float'
  | 'bgra8unorm'
  | 'r32uint'
  | 'rg32uint'
  | 'r8uint'
  | 'depth32float'
  | 'depth32float-stencil8'
  | 'bc1-unorm'
  | 'bc1-unorm-srgb'
  | 'bc3-unorm'
  | 'bc3-unorm-srgb'
  | 'bc2-unorm'
  | 'bc2-unorm-srgb'
  | 'bc4-unorm'
  | 'bc5-unorm'
  | 'bc6h-uf16'
  | 'bc6h-sf16'
  | 'bc7-unorm'
  | 'bc7-unorm-srgb';

/** Binding usage bits for {@link CasimirTextureDescriptor.usage}. */
export type CasimirTextureUsage = number;

/** Composition operation used when writing a texture into the live canvas. */
export type CasimirCompositeMode = 'replace' | 'alpha' | 'additive' | 'multiply';
/** Denoiser/upscaler backend requested for a denoiser pass. */
export type CasimirDenoiserBackend = 'dlss_rr' | 'fsr3' | 'temporal';

/**
 * Error filters accepted by {@link CasimirNativeGpuDevice.pushErrorScope}.
 * The category must match exactly; non-matching errors remain available to an outer scope.
 */
export type CasimirErrorFilter =
  | 'validation'
  | 'out-of-memory'
  | 'shader-compilation'
  | 'unsupported-feature'
  | 'internal';

/** Stable machine-readable error codes reported by the host. */
export type CasimirErrorCode =
  | 'E_OK'
  | 'E_UNSUPPORTED_FEATURE'
  | 'E_INVALID_ALIGNMENT'
  | 'E_LIMIT_EXCEEDED'
  | 'E_SHADER_COMPILE'
  | 'E_MISSING_BINDING'
  | 'E_OUT_OF_MEMORY'
  | 'E_INVALID_FORMAT'
  | 'E_INTERNAL'
  | 'E_UNKNOWN';

/**
 * Physical GPU and driver capabilities.
 *
 * @remarks These fields report hardware truth only. Use {@link CasimirApiSupport}
 * to decide whether this Casimir build actually exposes a JavaScript path.
 */
export interface CasimirGpuAdapterFeatures {
  /** DXR ray tracing is available. */
  dxr: boolean;
  /** NVIDIA DLSS super resolution is available. */
  dlss: boolean;
  /** NVIDIA DLSS Ray Reconstruction is available. */
  dlssRayReconstruction: boolean;
  /** AMD FidelityFX Super Resolution is available. */
  fsr3: boolean;
  /** FidelityFX frame generation is available. */
  fsr3FrameGen: boolean;
  /** In-process DXC JIT compilation is available. */
  dxcJit: boolean;
  /** Mesh shader tier 1 is available. */
  meshShader: boolean;
  /** SM 6.6 bindless descriptor indexing is supported by hardware and driver. */
  bindlessSm66: boolean;
  /** 64-bit atomics on typed resources are supported. */
  int64TypedAtomics: boolean;
  /** 64-bit atomics on group-shared memory are supported. */
  int64GroupSharedAtomics: boolean;
  /** Wave intrinsics are supported. */
  waveOps: boolean;
  /** Native 16-bit shader operations are supported. */
  nativeFp16: boolean;
  /** Variable-rate shading tier 2 is supported. */
  vrsTier2: boolean;
  /** An independent compute queue can be created. */
  asyncCompute: boolean;
  /** ExecuteIndirect count-buffer command signatures can be created. */
  executeIndirectCount: boolean;
  /** The DirectStorage runtime can be loaded. This does not imply GDeflate support. */
  directStorage: boolean;
  /** Rasterizer-ordered views are supported. */
  rov: boolean;
  /** Conservative rasterization is supported. */
  conservativeRaster: boolean;
  /** Hardware video encoding is available. */
  videoEncode: boolean;
  /** Hardware video decoding is available. */
  videoDecode: boolean;
}

/**
 * APIs actually implemented by the current Casimir build.
 *
 * @remarks A `false` value is authoritative even if the matching hardware feature is
 * `true`. Optional capabilities become true only when their complete JS path exists.
 */
export interface CasimirApiSupport {
  /** Legacy fixed-slot compute pipeline path. */
  compute: boolean;
  /** Storage buffers can be bound as UAVs and consumed as SRVs. */
  bufferUav: boolean;
  /** Texture mip/array-slice upload through `writeTexture`. */
  textureWrite: boolean;
  /** Inline RayQuery through BLAS, TLAS, and a compute shader. */
  dxrRayQuery: boolean;
  /** Zero-copy import of live Dawn textures and buffers. */
  webGpuZeroCopy: boolean;
  /** ReSTIR direct lighting pass. */
  restirDi: boolean;
  /** ReSTIR global illumination pass. */
  restirGi: boolean;
  /** Stable 64K descriptor heap and bindless compute pipeline. */
  bindlessSm66: boolean;
  /** Mesh and amplification shader pipeline. */
  meshShader: boolean;
  /** ExecuteIndirect with a GPU count buffer. */
  executeIndirectCount: boolean;
  /** Variable-rate shading tier 2. */
  vrsTier2: boolean;
  /** Async compute queue and timeline fences. */
  asyncCompute: boolean;
  /** Declarative transient texture pool. */
  transientPool: boolean;
  /** Authorized DirectStorage asset loading. */
  directStorage: boolean;
  /** Hardware recorder API. */
  videoEncode: boolean;
  /** Hardware video texture API. */
  videoDecode: boolean;
  /** Full DXR state-object pipeline. */
  rtpso: boolean;
  /** Optional ray-tracing execution extensions queried from the driver. */
  rtExtensions: {
    /** Shader execution reordering is available. */
    ser: boolean;
    /** Opacity micromaps are available. */
    omm: boolean;
  };
  /** Backend selected for mounted-asset transfer. */
  directStorageBackend: 'directstorage-dma' | 'win32-overlapped-fallback' | 'unavailable' | string;
  /** True when the active DirectStorage queue reports GDeflate support. */
  gdeflateSupported: boolean;
}

/** Device limits relevant to Tier 1 dispatch and optional device capabilities. */
export interface CasimirDeviceLimits {
  /** Legacy buffer-size limit reported by the host. */
  maxBufferBytesMB: number;
  /** Maximum root-constant DWORD count. The current device contract uses 64. */
  maxConstantDwords: number;
  /** D3D12 resource-binding tier as an integer. */
  resourceBindingTier: number;
  /** VRS shading-rate image tile size, or 0 when unavailable. */
  shadingRateImageTileSize: number;
  /** Legacy fixed SRV-table capacity. */
  maxSrvDescriptors: number;
  /** Legacy fixed UAV-table capacity. */
  maxUavDescriptors: number;
  /** Maximum simultaneously live resources with a bindless descriptor pair. */
  maxBindlessResources: number;
}

/** Structured adapter snapshot returned by {@link CasimirNativeGpuDevice.getAdapterInfo}. */
export interface CasimirGpuAdapterInfo {
  /** True when the native GPU executor published a valid snapshot. */
  valid: boolean;
  /** PCI vendor ID. */
  vendorId: number;
  /** Active graphics API. */
  api: 'd3d12' | 'vulkan' | 'metal' | 'none';
  /** 0 for none, 10 for DXR 1.0, 11 for DXR 1.1, and 12 for DXR 1.2 where available. */
  dxrTier: number;
  /** Shader model encoded as an integer, for example 65 for SM 6.5 and 66 for SM 6.6. */
  shaderModel: number;
  /** Legacy maximum buffer size field. Prefer {@link limits}. */
  maxBufferBytesMB: number;
  /** Number of live native resources owned by the executor. */
  activeResourceCount: number;
  /** Number of page-driven frames executed since reset. */
  framesExecuted: number;
  /** Human-readable adapter description. */
  deviceName: string;
  /** Handle most recently populated into the native TLAS upload descriptors. */
  lastTlasHandle: number;
  /** Instance count observed in the native TLAS upload descriptors. */
  lastTlasInstanceCount: number;
  /** Dynamic mask instance count in the native TLAS upload descriptors. */
  lastTlasMask02Count: number;
  /** Static mask instance count in the native TLAS upload descriptors. */
  lastTlasMaskFFCount: number;
  /** Unexpected mask instance count in the native TLAS upload descriptors. */
  lastTlasMaskOtherCount: number;
  /** Physical hardware and driver capabilities. */
  features: CasimirGpuAdapterFeatures;
  /** APIs implemented by this Casimir build. */
  apiSupport: CasimirApiSupport;
  /** Numeric limits used by the current binding model. */
  limits: CasimirDeviceLimits;
}

/** Structured error object resolved by `popErrorScope()`. */
export interface CasimirGpuError {
  /** Stable machine-readable error code. */
  code: CasimirErrorCode;
  /** Exact error category used for scope routing. */
  category: Exclude<CasimirErrorFilter, 'validation'> | 'validation';
  /** Operation that rejected the request. */
  phase: string;
  /** Handle, argument, or resource context that caused the failure. */
  context: string;
  /** Human-readable diagnostic. */
  message: string;
  /** Shader handle when the error came from shader compilation. */
  shaderHandle?: number;
}

/** Incremental snapshot of the native 100-entry error history ring. */
export interface CasimirGpuErrorHistory {
  /** Monotonic native error sequence at the time of the read. */
  errorSeq: number;
  /** Errors newer than the requested sequence, oldest first. */
  recentErrors: Array<CasimirGpuError & {
    seq: number;
    /** Unix epoch timestamp in milliseconds. */
    timestampMs: number;
  }>;
}

/** Result of the most recent DXC compilation. */
export interface CasimirShaderDiagnostics {
  /** Monotonic diagnostic sequence. */
  seq: number;
  /** Shader handle to which the result belongs. */
  shaderHandle: number;
  /** True when compilation produced usable DXIL. */
  ok: boolean;
  /** Number of warning lines in the DXC output. */
  warningCount: number;
  /** Full compiler output, including source line and column where available. */
  message: string;
}

/** Descriptor for a native buffer. */
export interface CasimirBufferDescriptor {
  /** Allocation size in bytes. At least 256 bytes are allocated by the legacy path. */
  size?: number;
  /** Bit mask from {@link CASIMIR_GPU_USAGE}. */
  usage?: number;
  /** Structure stride in bytes for StructuredBuffer views. `0` selects raw ByteAddressBuffer views. */
  structureStride?: number;
  /** Initial bytes. Binary typed arrays are copied into the command stream. */
  data?: ArrayBuffer | ArrayBufferView | number[];
}

/** Descriptor for a native texture. */
export interface CasimirTextureDescriptor {
  /** Width in texels. `0` follows the live canvas width. */
  width?: number;
  /** Height in texels. `0` follows the live canvas height. */
  height?: number;
  /** Texture format. */
  format?: CasimirTextureFormat;
  /** Binding usage mask. */
  usage?: number;
  /** Mip count. Defaults to 1. */
  mipLevels?: number;
  /** Array layer count. Defaults to 1. */
  arrayLayers?: number;
}

/** Explicit-lifetime transient texture descriptor. */
export interface CasimirTransientTextureDescriptor extends CasimirTextureDescriptor {
  /** Resources with the same alias group may share physical memory. */
  aliasGroup: number;
  /** First pass/lifetime marker using this resource. */
  lifetimeStartPass: number;
  /** Last pass/lifetime marker using this resource. */
  lifetimeEndPass: number;
}

/** Physical memory accounting returned by {@link CasimirNativeGpuDevice.getMemoryStats}. */
export interface CasimirMemoryStats {
  /** True when the native executor published statistics. */
  valid: boolean;
  /** Physical bytes allocated to explicit transient heaps. */
  transientHeapBytes: number;
  /** Bytes saved by non-overlapping aliasing. */
  transientSavedBytes: number;
  /** Bytes owned by ordinary committed textures. */
  textureCommittedBytes: number;
  /** Local video-memory budget from DXGI where available. */
  videoMemoryBudgetBytes: number;
  /** Current local video-memory usage from DXGI where available. */
  videoMemoryUsageBytes: number;
}

/** One hardware-timestamped native render/compute/upscaler pass. */
export interface CasimirGpuPassTiming {
  /** Stable pass identifier supplied by the frame producer. */
  passId: number;
  /** 1=RenderPass, 2=Compute, 3=Upscaler/Denoiser, 4=Other. */
  opType: number;
  /** Hardware GPU duration in milliseconds. */
  gpuMs: number;
  /** Short ASCII pass name. */
  name: string;
}

/** Latest completed native GPU pass timing snapshot. */
export interface CasimirGpuPassTimings {
  valid: boolean;
  frameSeq: number;
  totalGpuMs: number;
  cpuSubmitMs: number;
  nativeFps: number;
  passes: CasimirGpuPassTiming[];
}

/** Options for a DirectStorage-backed mounted asset transfer. */
export interface CasimirAssetBufferLoadOptions {
  /** Destination byte offset. D3D12 buffer copies require 4-byte alignment. */
  bufferOffset?: number;
  /** Source file byte offset. */
  fileOffset?: number;
  /** Bytes to read. Zero reads the remaining destination capacity. */
  byteSize?: number;
  /** Source compression. `gdeflate` is only valid when the driver reports support. */
  compression?: 'none' | 'gdeflate';
  /** Required uncompressed byte count when `compression` is `gdeflate`. */
  uncompressedSize?: number;
}

/** Options for a DirectStorage-backed mounted texture transfer. */
export interface CasimirAssetTextureLoadOptions {
  /** Destination mip level. */
  mipLevel?: number;
  /** Destination array layer. */
  arrayLayer?: number;
  /** Destination texel origin within the selected mip. */
  originX?: number;
  originY?: number;
  /** Width and height in texels. */
  width: number;
  height: number;
  /**
   * Source row pitch in bytes. When omitted, the D3D12 copyable footprint
   * row pitch is used and the source data must already match that layout.
   */
  bytesPerRow?: number;
  /** Source file byte offset. */
  fileOffset?: number;
  /** Source byte count before decompression. */
  byteSize: number;
  /** Source compression. */
  compression?: 'none' | 'gdeflate';
  /** Required uncompressed byte count when `compression` is `gdeflate`. */
  uncompressedSize?: number;
}

/** Subresource rectangle and row layout for {@link CasimirNativeGpuDevice.writeTexture}. */
export interface CasimirTextureWriteDescriptor {
  /** Mip level to update. */
  mipLevel?: number;
  /** Array layer to update. */
  arrayLayer?: number;
  /** Left texel coordinate. BC formats require a multiple of 4. */
  originX?: number;
  /** Top texel coordinate. BC formats require a multiple of 4. */
  originY?: number;
  /** Rectangle width in texels. BC formats require a multiple of 4. */
  width: number;
  /** Rectangle height in texels. BC formats require a multiple of 4. */
  height: number;
  /** Source row pitch in bytes. Zero derives the tightly packed pitch. */
  bytesPerRow?: number;
}

/** Explicit DXC compilation controls for HLSL shader modules. */
export interface CasimirShaderCompileOptions {
  /** Enables native `float16_t` operations. Requires `features.nativeFp16`. */
  enable16BitTypes?: boolean;
  /** HLSL language version. Defaults to `2021`. */
  hlslVersion?: '2018' | '2021';
  /** DXC optimization level. Defaults to `3`. */
  optimizationLevel?: 0 | 1 | 2 | 3;
}

/**
 * Security policy for GLSL/WGSL sources. Validation and robust-bounds
 * clamping are mandatory and cannot be disabled.
 */
export interface CasimirShaderTranspileSecurity {
  validateSyntaxAndTypes?: true;
  enforceRobustBoundsClamping?: true;
  rejectUnsafeExtensions?: boolean;
  maxSourceBytes?: number;
  maxLoopDepth?: number;
}

/** Shader source descriptor. Provide exactly one of `hlsl`, `source`, or `dxil`. */
export interface CasimirShaderModuleDescriptor {
  /** UTF-8 HLSL source. */
  hlsl?: string;
  /** UTF-8 GLSL ES 3.00 or WGSL source, transpiled in the GPU process. */
  source?: string;
  /** Source language for `source`. */
  sourceLang?: 'glsl' | 'glsl-es-300' | 'wgsl';
  /** Target language. F4 targets HLSL SM 6.6; SPIR-V/MSL are reserved for F5. */
  targetLang?: 'hlsl-sm66' | 'spirv' | 'msl';
  /** Source stage when `source` is used. */
  stage?: 'vertex' | 'fragment' | 'pixel' | 'compute';
  /** Mandatory validation and robust-buffer clamping policy. */
  security?: CasimirShaderTranspileSecurity;
  /** Precompiled DXIL bytes. */
  dxil?: Uint8Array | ArrayBuffer;
  /** Entry point name. Defaults to `CSMain`. */
  entryPoint?: string;
  /** DXC target profile: `cs_6_5`, `cs_6_6`, `cs_6_7`, `ms_6_6`, `as_6_6`, `ps_6_6`, or `lib_6_6`. */
  target?: string;
  /** Explicit compiler options. The hardware capability is validated before compilation. */
  options?: CasimirShaderCompileOptions;
}

/** BLAS build descriptor. Vertex positions start at byte offset 0 of each vertex. */
export interface CasimirBlasDescriptor {
  /** Vertex buffer resource or branded handle. */
  vertexBuffer: CasimirBufferResource | CasimirBufferHandle;
  /** Number of vertices. */
  vertexCount: number;
  /** Vertex stride in bytes; must be at least 12. */
  vertexStride?: number;
  /** Byte offset of the first position in the vertex buffer. Must be 4-byte aligned. */
  vertexByteOffset?: number;
  /** Optional 32-bit index buffer. */
  indexBuffer?: CasimirBufferResource | CasimirBufferHandle;
  /** Byte offset of the first index. Must be 4-byte aligned. */
  indexByteOffset?: number;
  /** Index count. */
  indexCount: number;
  /** Bitmask from `CASIMIR_BLAS_FLAGS`; `0` prefers fast trace. */
  flags?: number;
  /** Enables in-place refit through `CuGpuUpdateBlasPayload`. */
  allowUpdate?: boolean;
  /** Defaults to true. */
  opaque?: boolean;
  /** Explicit geometry flag override: 0 opaque, 1 non-opaque, 2 no duplicate any-hit. */
  geometryFlags?: 0 | 1 | 2;
}

/** One TLAS instance. */
export interface CasimirTlasInstance {
  /** BLAS resource or branded handle. */
  blas: CasimirBlasResource | CasimirBlasHandle;
  /** D3D12 instance ID in the low 24 bits. */
  instanceId?: number;
  /** Instance visibility mask. Defaults to `0xff`. */
  mask?: number;
  /** Reserved instance flags. */
  flags?: number;
  /** Row-major 3x4 affine transform containing 12 float values. */
  transform?: number[] | Float32Array;
}

/** TLAS construction descriptor. */
export interface CasimirTlasDescriptor {
  /** Instances to build. */
  instances: CasimirTlasInstance[];
}

/** Compute pipeline descriptor using the legacy fixed binding layout. */
export interface CasimirComputePipelineDescriptor {
  /** Compiled compute shader. */
  shader: CasimirShaderResource | CasimirShaderHandle;
  /**
   * Uses the SM 6.6 bindless root signature and `ResourceDescriptorHeap`.
   * Requires both `features.bindlessSm66` and `apiSupport.bindlessSm66`.
   */
  bindless?: boolean;
}

/** Mesh or amplification pipeline descriptor using the Bindless root signature. */
export interface CasimirMeshPipelineDescriptor {
  /** Optional amplification shader compiled for `as_6_6`. */
  asShader?: CasimirShaderResource | CasimirShaderHandle;
  /** Required mesh shader compiled for `ms_6_6`. */
  meshShader: CasimirShaderResource | CasimirShaderHandle;
  /** Required pixel shader compiled for `ps_6_6`. */
  pixelShader: CasimirShaderResource | CasimirShaderHandle;
  /** Color attachment formats, up to four. */
  colorFormats: CasimirTextureFormat[];
  /** Depth format, or `'invalid'`/omitted for no depth attachment. */
  depthFormat?: CasimirTextureFormat | 'invalid';
  /** Color blend mode. */
  blendMode?: 'replace' | 'alpha' | 'additive';
  /** Cull mode. */
  cullMode?: 'none' | 'front' | 'back';
  /** Enables depth writes. */
  depthWrite?: boolean;
  /** Depth comparison. */
  depthCompare?: 'less' | 'equal' | 'always' | 'less-equal' | 'greater';
  /** Bits from {@link CASIMIR_RASTER_FLAGS}. */
  rasterFlags?: number;
}

/** DXR library shader inputs and export names for a full RT pipeline. */
export interface CasimirRtPipelineDescriptor {
  /** Library shader compiled with target `lib_6_6` and export `RayGen`. */
  rayGenShader: CasimirShaderResource | CasimirShaderHandle;
  /** Library shader compiled with target `lib_6_6` and export `Miss`. */
  missShader: CasimirShaderResource | CasimirShaderHandle;
  /** Library shader compiled with target `lib_6_6` and export `ClosestHit`. */
  closestHitShader: CasimirShaderResource | CasimirShaderHandle;
  /** Maximum ray payload bytes. Defaults to 16. */
  maxPayloadBytes?: number;
  /** Maximum hit attribute bytes. Defaults to 8. */
  maxAttributeBytes?: number;
  /** Maximum ray recursion depth, clamped to 1..31. Defaults to 2. */
  maxTraceRecursionDepth?: number;
  /** Ray generation export name. Defaults to `RayGen`. */
  rayGenExport?: string;
  /** Miss export name. Defaults to `Miss`. */
  missExport?: string;
  /** Closest-hit export name. Defaults to `ClosestHit`. */
  closestHitExport?: string;
  /** Hit-group export name. Defaults to `HitGroup`. */
  hitGroupName?: string;
}

/** Hardware recorder initialization. */
export interface CasimirHardwareRecorderDescriptor {
  /** Encoded texture width. */
  width: number;
  /** Encoded texture height. */
  height: number;
  /** Frame rate stored in the output. Defaults to 60. */
  fps?: number;
  /** H.264, HEVC, or AV1. AV1 is accepted only when NVENC exposes its GUID. */
  codec?: 'h264' | 'hevc' | 'hevc10' | 'av1' | 'av1-10';
  /** Encodes HEVC Main10 through the shared RGB10A2 bridge. */
  hdr10Bit?: boolean;
  /** Target bitrate in megabits per second. Zero keeps the preset value. */
  bitrateMbps?: number;
  /** Authorized mounted `.mp4` or `.mkv` output URI. */
  outputUri: `casimir-asset://${string}`;
}

/** One authorized external audio source mixed into a recorder output. */
export interface CasimirRecorderAudioTrackDescriptor {
  /** Mounted `.wav` or `.mp3` asset URI. */
  assetUri: `casimir-asset://${string}`;
  /** Delay before the first sample is heard. Defaults to zero. */
  startSec?: number;
  /** Linear gain in the inclusive range 0..4. Defaults to one. */
  volume?: number;
  /** Repeats the source until the exact encoder timeline ends. */
  loop?: boolean;
}

/** Static HDR color metadata retained with a decoded video texture. */
export interface CasimirVideoColorMetadata {
  /** Transfer function such as `pq` or `hlg`. */
  transfer?: 'srgb' | 'pq' | 'hlg' | 'linear';
  /** Source color primaries such as `bt2020`. */
  primaries?: 'bt709' | 'bt2020';
  /** Mastering maximum luminance in nits. */
  masteringMaxLuminance?: number;
}

/** Hardware video frame decode descriptor. */
export interface CasimirVideoTextureDescriptor {
  /** Requested output width; zero uses the decoded stream dimensions. */
  width?: number;
  /** Requested output height; zero uses the decoded stream dimensions. */
  height?: number;
  /** Zero-based decoded frame index. Defaults to 0. */
  frameIndex?: number;
  /** Whether native playback loops at the end of the media stream. */
  loop?: boolean;
  /** Whether playback starts when the native decoder becomes ready. */
  autoplay?: boolean;
  /** Whether the decoded stream is silent. Defaults to true. */
  muted?: boolean;
  /** Optional HDR metadata retained by the JS texture wrapper. */
  colorMetadata?: CasimirVideoColorMetadata;
}

/** Full DXR dispatch using the pipeline's generated SBT. */
export interface CasimirDispatchRaysDescriptor {
  /** RT state-object pipeline. */
  pipeline: CasimirRtPipelineResource | CasimirRtPipelineHandle;
  /** UAV texture written by the ray-generation shader. */
  output: CasimirTextureResource | CasimirTextureHandle;
  /** Dispatch width. Zero uses the output texture width. */
  width?: number;
  /** Dispatch height. Zero uses the output texture height. */
  height?: number;
  /** Ray depth. Defaults to 1. */
  depth?: number;
  /** Up to 64 root-constant DWORDs. */
  constants?: Float32Array | Uint32Array | Int32Array | ArrayBuffer | number[];
}

/** One render-pass color attachment. */
export interface CasimirRenderPassColorAttachment {
  /** Render-target texture. */
  texture: CasimirTextureResource | CasimirTextureHandle;
  /** Loads the existing contents or clears to `clear`. */
  loadOp?: 'load' | 'clear';
  /** Clear color in RGBA order, each component 0..1. */
  clear?: [number, number, number, number];
}

/** Optional depth attachment for a render pass. */
export interface CasimirRenderPassDepthAttachment {
  /** Depth texture. */
  texture: CasimirTextureResource | CasimirTextureHandle;
  /** Loads existing depth or clears it. */
  loadOp?: 'load' | 'clear';
  /** Clear value, normally 0 for reversed-Z and 1 for standard depth. */
  clear?: number;
}

/** VRS Tier 2 configuration. */
export interface CasimirRenderPassVrs {
  /** R8_UINT shading-rate image sized in shading-rate tiles. */
  texture: CasimirTextureResource | CasimirTextureHandle;
  /** Base shading rate. */
  baseRate?: '1x1' | '1x2' | '2x1' | '2x2' | '2x4' | '4x2' | '4x4';
  /** Reserved combiner mode; the native executor currently uses override. */
  combiner?: number;
}

/** Native render-pass attachment setup. */
export interface CasimirRenderPassDescriptor {
  /** Up to four color targets. */
  colors?: CasimirRenderPassColorAttachment[];
  /** Optional depth target. */
  depth?: CasimirRenderPassDepthAttachment;
  /** Optional VRS Tier 2 state. */
  vrs?: CasimirRenderPassVrs;
}

/** A single compute dispatch. */
export interface CasimirDispatchComputeDescriptor {
  /** Compute pipeline. */
  pipeline: CasimirComputePipelineResource | CasimirComputePipelineHandle;
  /** Up to eight resources bound to `t0..t7`. */
  srvs?: Array<CasimirAnyHandle | CasimirGpuResource>;
  /** Up to four resources bound to `u0..u3`. */
  uavs?: Array<CasimirAnyHandle | CasimirGpuResource>;
  /** Workgroup count in X, Y, and Z. */
  workgroups: [number, number, number];
  /**
   * Up to 64 32-bit constants bound to `register(b0)`.
   * Values are copied as little-endian words.
   */
  constants?: Float32Array | Uint32Array | Int32Array | ArrayBuffer | number[];
}

/** Mesh dispatch inside an active render pass. */
export interface CasimirDispatchMeshDescriptor {
  /** Mesh pipeline. */
  pipeline: CasimirMeshPipelineResource | CasimirMeshPipelineHandle;
  /** Workgroup count in X, Y, and Z. */
  workgroups: [number, number, number];
  /** Up to 64 root-constant DWORDs. */
  constants?: Float32Array | Uint32Array | Int32Array | ArrayBuffer | number[];
}

/** ExecuteIndirect with optional GPU-authored command count. */
export interface CasimirExecuteIndirectDescriptor {
  /** Dispatch type encoded by the argument buffer. */
  kind: 'compute' | 'mesh';
  /** Matching compute or mesh pipeline. */
  pipeline: CasimirComputePipelineResource | CasimirMeshPipelineResource |
    CasimirComputePipelineHandle | CasimirMeshPipelineHandle;
  /** Buffer containing indirect dispatch arguments. */
  argsBuffer: CasimirBufferResource | CasimirBufferHandle;
  /** Argument byte offset. */
  argsOffsetBytes?: number;
  /** Upper bound used when no count buffer is present. */
  maxCommandCount: number;
  /** Optional GPU count buffer. */
  countBuffer?: CasimirBufferResource | CasimirBufferHandle;
  /** Count buffer byte offset. */
  countOffsetBytes?: number;
  /** Up to 64 root-constant DWORDs. */
  constants?: Float32Array | Uint32Array | Int32Array | ArrayBuffer | number[];
}

/** Queue names for timeline operations. */
export type CasimirQueueName = 'direct' | 'async';

/** Async compute dispatch descriptor. */
export interface CasimirDispatchAsyncComputeDescriptor {
  /** Bindless compute pipeline. */
  pipeline: CasimirComputePipelineResource | CasimirComputePipelineHandle;
  /** Workgroup count in X, Y, and Z. */
  workgroups: [number, number, number];
  /** Up to 64 root-constant DWORDs. */
  constants?: Float32Array | Uint32Array | Int32Array | ArrayBuffer | number[];
}

/** Denoiser or upscaler pass descriptor. */
export interface CasimirDenoiserPassDescriptor {
  /** Requested backend. */
  backend: CasimirDenoiserBackend;
  /** Noisy color input. */
  colorIn: CasimirTextureResource | CasimirTextureHandle;
  /** Linear hardware depth. */
  depth?: CasimirTextureResource | CasimirTextureHandle;
  /** Motion vectors. */
  mvec?: CasimirTextureResource | CasimirTextureHandle;
  /** Diffuse albedo guide. */
  diffAlbedo?: CasimirTextureResource | CasimirTextureHandle;
  /** Specular albedo guide. */
  specAlbedo?: CasimirTextureResource | CasimirTextureHandle;
  /** Normal and roughness guide. */
  normalRough?: CasimirTextureResource | CasimirTextureHandle;
  /** Optional ray-traced specular hit distance guide. */
  specHitDist?: CasimirTextureResource | CasimirTextureHandle;
  /** Upscaled output. */
  colorOut: CasimirTextureResource | CasimirTextureHandle;
  /** Resets temporal history. */
  resetHistory?: boolean | number;
  /** Sub-pixel jitter X in render pixels. */
  jitterX?: number;
  /** Sub-pixel jitter Y in render pixels. */
  jitterY?: number;
  /** Frame delta in milliseconds. */
  frameTimeDeltaMs?: number;
  /** True when depth uses Reversed-Z [1=near, 0=far]. */
  depthInverted?: boolean | number;
  /** DLSS mode: 1=DLAA, 2=Quality, 3=Balanced, 4=Performance. */
  dlssMode?: 1 | 2 | 3 | 4;
  /** Unjittered Three.js column-major view matrix. */
  viewMatrix?: readonly number[] | Float32Array;
  /** Unjittered Three.js column-major projection matrix. */
  projMatrix?: readonly number[] | Float32Array;
  /** Previous frame view matrix. */
  prevViewMatrix?: readonly number[] | Float32Array;
  /** Previous frame projection matrix. */
  prevProjMatrix?: readonly number[] | Float32Array;
  /** Camera position in world space. */
  cameraPos?: readonly [number, number, number]
    | readonly [number, number, number, number];
}

/** ReSTIR direct-lighting pass descriptor. */
export interface CasimirRestirDiPassDescriptor {
  /** Scene TLAS. */
  tlas: CasimirTlasResource | CasimirTlasHandle;
  /** Packed light buffer. */
  lightsBuffer: CasimirBufferResource | CasimirBufferHandle;
  /** HDR color output. */
  colorOut: CasimirTextureResource | CasimirTextureHandle;
  /** Active light count, clamped internally to 1..256. */
  lightCount: number;
  /** Column-major inverse view-projection matrix with 16 floats. */
  invViewProj: number[] | Float32Array;
  /** Camera position in world units. */
  cameraPos: [number, number, number];
  /** Samples the live canvas depth. */
  useCanvasDepth?: boolean;
  /** Resets temporal reservoirs. */
  resetHistory?: boolean;
  /** Shows the first N pixels with split comparison. */
  splitCompare?: boolean;
  /** Split position in 0..1. */
  splitRatio?: number;
  /** Ambient strength. */
  ambient?: number;
  /** Exposure multiplier. */
  exposure?: number;
  /** Ray bias in world units. */
  bias?: number;
}

/** ReSTIR global-illumination pass descriptor. */
export interface CasimirRestirGiPassDescriptor {
  /** Scene TLAS. */
  tlas: CasimirTlasResource | CasimirTlasHandle;
  /** HDR color output. */
  colorOut: CasimirTextureResource | CasimirTextureHandle;
  /** Column-major inverse view-projection matrix with 16 floats. */
  invViewProj: number[] | Float32Array;
  /** Camera position in world units. */
  cameraPos: [number, number, number];
  /** Normalized sun direction. */
  sunDir?: [number, number, number];
  /** Sky-light intensity. */
  skyIntensity?: number;
  /** Indirect-light intensity. */
  giStrength?: number;
  /** Samples the live canvas depth. */
  useCanvasDepth?: boolean;
  /** Resets temporal radiance history. */
  resetHistory?: boolean;
  /** Shows split comparison. */
  splitCompare?: boolean;
  /** Split position in 0..1. */
  splitRatio?: number;
  /** Exposure multiplier. */
  exposure?: number;
  /** Ray bias in world units. */
  bias?: number;
}

/** Canvas composition descriptor. */
export interface CasimirCompositeDescriptor {
  /** Texture written into the live canvas. */
  source: CasimirTextureResource | CasimirTextureHandle;
  /** Composition mode. Defaults to `replace`. */
  mode?: CasimirCompositeMode;
  /** Opacity in 0..1. */
  opacity?: number;
}

/** Raw command accepted by {@link CasimirNativeGpuDevice.submitCommands}. */
export type CasimirRawGpuCommand =
  | {
    op: 'updateBLAS';
    handle: CasimirBlasResource | CasimirBlasHandle;
    vertexBuffer: CasimirBufferResource | CasimirBufferHandle;
    vertexCount: number;
    vertexStride?: number;
    vertexByteOffset?: number;
    indexBuffer?: CasimirBufferResource | CasimirBufferHandle;
    indexByteOffset?: number;
    indexCount: number;
    geometryFlags?: 0 | 1 | 2;
  }
  | ({ op: 'dispatch' } & CasimirDispatchComputeDescriptor)
  | ({ op: 'denoise' } & CasimirDenoiserPassDescriptor)
  | ({ op: 'restirDi' } & CasimirRestirDiPassDescriptor)
  | ({ op: 'restirGi' } & CasimirRestirGiPassDescriptor)
  | ({ op: 'composite' } & CasimirCompositeDescriptor)
  | ({ op: 'beginPass' } & CasimirRenderPassDescriptor)
  | { op: 'endPass' }
  | ({ op: 'dispatchMesh' } & CasimirDispatchMeshDescriptor)
  | ({ op: 'dispatchRays' } & CasimirDispatchRaysDescriptor)
  | ({ op: 'executeIndirect' } & CasimirExecuteIndirectDescriptor)
  | { op: 'updateTLAS'; handle: CasimirTlasResource | CasimirTlasHandle; instances: CasimirTlasInstance[] }
  | {
      op: 'readbackBuffer';
      buffer: CasimirBufferResource | CasimirBufferHandle;
      offsetBytes?: number;
      dataBytes: number;
      requestId?: number;
    };

/**
 * Records a frame of native GPU work and submits it atomically.
 *
 * @remarks Create one encoder per frame. It is not reusable after `submit()`.
 */
export interface CasimirCommandEncoder {
  /** Refits an update-enabled BLAS from its current topology and vertex data. */
  updateBLAS(
    blas: CasimirBlasResource | CasimirBlasHandle,
    desc: {
      vertexBuffer: CasimirBufferResource | CasimirBufferHandle;
      vertexCount: number;
      vertexStride?: number;
      vertexByteOffset?: number;
      indexBuffer?: CasimirBufferResource | CasimirBufferHandle;
      indexByteOffset?: number;
      indexCount: number;
      geometryFlags?: 0 | 1 | 2;
    },
  ): this;
  /** Updates TLAS instances before later passes in the same frame. */
  updateTLAS(tlas: CasimirTlasResource | CasimirTlasHandle, instances: CasimirTlasInstance[]): this;
  /** Queues an asynchronous 4-byte-aligned buffer copy into the readback ring. */
  readbackBuffer(
    buffer: CasimirBufferResource | CasimirBufferHandle,
    desc: { offsetBytes?: number; dataBytes: number; requestId?: number },
  ): this;
  /** Queues a compute dispatch. */
  dispatchCompute(desc: CasimirDispatchComputeDescriptor): this;
  /** Begins a native render pass with color/depth/VRS attachments. */
  beginRenderPass(desc: CasimirRenderPassDescriptor): this;
  /** Ends the active render pass and restores attachment states. */
  endRenderPass(): this;
  /** Dispatches a mesh pipeline inside the active render pass. */
  dispatchMesh(desc: CasimirDispatchMeshDescriptor): this;
  /** Dispatches rays with a complete DXR state object and generated SBT. */
  dispatchRays(desc: CasimirDispatchRaysDescriptor): this;
  /** Executes GPU-authored compute or mesh dispatch arguments. */
  executeIndirect(desc: CasimirExecuteIndirectDescriptor): this;
  /** Queues a timeline signal on the selected queue. */
  queueSignal(queue: CasimirQueueName, fence: CasimirFenceResource | CasimirFenceHandle, value?: number): this;
  /** Queues a timeline wait on the selected queue. */
  queueWait(queue: CasimirQueueName, fence: CasimirFenceResource | CasimirFenceHandle, value: number): this;
  /** Dispatches Bindless compute on the async queue. Outputs are next-frame visible. */
  dispatchAsyncCompute(desc: CasimirDispatchAsyncComputeDescriptor): this;
  /** Acquires a transient aliased texture for the current frame. */
  acquireTransientTexture(texture: CasimirTextureResource | CasimirTextureHandle): this;
  /** Releases a transient aliased texture after its last use this frame. */
  releaseTransientTexture(texture: CasimirTextureResource | CasimirTextureHandle): this;
  /** Queues the temporal, FSR, or DLSS-RR denoiser/upscaler pass. */
  runDenoiserPass(desc: CasimirDenoiserPassDescriptor): this;
  /** Queues ReSTIR direct lighting. */
  runRestirDiPass(desc: CasimirRestirDiPassDescriptor): this;
  /** Queues ReSTIR global illumination. */
  runRestirGiPass(desc: CasimirRestirGiPassDescriptor): this;
  /** Composites a texture into the live canvas. */
  compositeToCanvas(desc: CasimirCompositeDescriptor): this;
  /** Submits all recorded commands. `active=false` disables the per-frame stream. */
  submit(active?: boolean): boolean;
}

/**
 * Tier 1 native device.
 *
 * @remarks Guard calls with `isNative`. In a standard browser every method returns a
 * harmless fallback and `popErrorScope()` resolves to `null`.
 */
export interface CasimirNativeGpuDevice {
  /** True only inside Casimir with the native executor available. */
  readonly isNative: boolean;
  /** Reserved texture handle for the live canvas color target. */
  readonly CANVAS_COLOR: CasimirTextureHandle;
  /** Reserved texture handle for the live hardware depth target. */
  readonly CANVAS_DEPTH: CasimirTextureHandle;

  /** Drops all page-owned resources and frame commands. */
  reset(): boolean;
  /** Monotonic generation advanced whenever page-owned GPU resources are cleared. */
  getResetGeneration(): number;
  /** Returns hardware features, implemented APIs, and binding limits. */
  getAdapterInfo(): CasimirGpuAdapterInfo;
  /** Returns reflected bindings and resource metadata for a compiled shader, or null when unavailable. */
  getShaderReflection(
    shader: CasimirShaderResource | CasimirShaderHandle,
  ): unknown | null;
  /** Returns the most recent DXC result. */
  getLastShaderDiag(): CasimirShaderDiagnostics;
  /** Returns the most recent structured host error plus `seq` and `message` compatibility fields. */
  getLastError(): CasimirGpuError & { seq: number };
  /**
   * Returns native errors newer than `sinceSeq` from the 100-entry history ring.
   * The read is incremental and does not wait for GPU completion.
   */
  getErrorHistory(sinceSeq?: number): CasimirGpuErrorHistory;
  /**
   * Clears the page-owned last-error record after the caller has handled it.
   * @remarks This is diagnostic state only; it does not repair failed GPU work.
   */
  clearLastError(): boolean;
  /**
   * Returns the stable heap index for a resource view.
   * @remarks Indices are stable until the resource is destroyed. The call is synchronous.
   * Canvas indices are `0` for color and `1` for depth. Returns `0` for invalid resources.
   */
  getDescriptorIndex(
    resource: CasimirBindableResource | CasimirBindableHandle,
    viewType?: 'srv' | 'uav',
  ): CasimirDescriptorIndex;
  /** Pushes a category-specific validation scope. */
  pushErrorScope(filter?: CasimirErrorFilter): void;
  /** Pops one scope and resolves a matching error, or `null` when none occurred. */
  popErrorScope(waitFrames?: number): Promise<CasimirGpuError | null>;

  /**
   * Creates a native buffer.
   * @example
   * const positions = gpu.createBuffer({
   *   size: vertices.byteLength,
   *   usage: CASIMIR_GPU_USAGE.VERTEX | CASIMIR_GPU_USAGE.RT_BUILD,
   *   data: vertices,
   * });
   */
  createBuffer(desc: CasimirBufferDescriptor): CasimirBufferResource;
  /**
   * Overwrites buffer bytes.
   * @param buffer Destination buffer.
   * @param offsetBytes Byte offset. Must be non-negative.
   * @param data Typed array, ArrayBuffer, or number array.
   */
  writeBuffer(
    buffer: CasimirBufferResource | CasimirBufferHandle,
    offsetBytes: number,
    data: ArrayBuffer | ArrayBufferView | number[],
  ): boolean;
  /**
   * Streams an authorized `casimir-asset://` URI into an existing GPU buffer.
   *
   * @remarks The Renderer sends only the URI and page origin. The Browser mount
   * broker validates access and returns the canonical path directly to the GPU
   * process over its private control channel. The Renderer never receives a disk path.
   */
  loadAssetToBuffer(
    assetUri: `casimir-asset://${string}`,
    dstBuffer: CasimirBufferResource | CasimirBufferHandle,
    options?: CasimirAssetBufferLoadOptions,
  ): boolean;
  /**
   * Streams an authorized `casimir-asset://` URI into a COPY_DST texture.
   *
   * @remarks The source rows use `bytesPerRow` when provided, otherwise the
   * D3D12 copyable footprint row pitch. Compressed BC formats require 4x4 block
   * alignment. Authorization follows the same Browser-to-GPU private path as
   * {@link loadAssetToBuffer}.
   */
  loadAssetToTexture(
    assetUri: `casimir-asset://${string}`,
    dstTexture: CasimirTextureResource | CasimirTextureHandle,
    options: CasimirAssetTextureLoadOptions,
  ): boolean;
  /** Creates a CPU-addressable timeline fence. */
  createFence(initialValue?: number): CasimirFenceResource;
  /** Creates a real NVENC session and output muxer. */
  createHardwareRecorder(
    desc: CasimirHardwareRecorderDescriptor,
  ): CasimirHardwareRecorderResource;
  /** Registers an external WAV or MP3 track on a hardware recorder. */
  addRecorderAudioTrack(
    recorder: CasimirHardwareRecorderResource | CasimirRecorderHandle,
    desc: CasimirRecorderAudioTrackDescriptor,
  ): boolean;
  /** Low-level raw recorder frame submission. */
  recordTexture(
    recorder: CasimirHardwareRecorderResource | CasimirRecorderHandle,
    texture: CasimirTextureResource | CasimirTextureHandle,
    frameIndex?: number,
  ): boolean;
  /** Low-level raw recorder finalization. */
  finishHardwareRecorder(
    recorder: CasimirHardwareRecorderResource | CasimirRecorderHandle,
  ): boolean;
  /** Reads the latest shared-bridge recorder telemetry. */
  getRecorderStats(
    recorder: CasimirHardwareRecorderResource | CasimirRecorderHandle,
  ): CasimirRecorderStats;
  /** Decodes one hardware video frame from an authorized mounted asset. */
  createVideoTexture(
    assetUri: `casimir-asset://${string}`,
    desc: CasimirVideoTextureDescriptor,
  ): CasimirVideoTextureResource;
  /**
   * Creates a native texture.
   * @example
   * const hdr = gpu.createTexture({ width: 0, height: 0, format: 'rgba16float' });
   */
  createTexture(desc?: CasimirTextureDescriptor): CasimirTextureResource;

  /**
   * Queues raw KTX2/BasisU bytes for native background transcoding to BCn.
   * Poll `getCompressedTextureState()` until the returned texture is ready.
   */
  transcodeAndUploadCompressedTexture(
    data: ArrayBuffer | ArrayBufferView,
  ): CasimirTextureResource;

  /**
   * Queues ETC2/EAC or ASTC blocks for native background RGBA8 decoding.
   * Each level view describes one mip and array layer.
   */
  decodeAndUploadCompressedTexture(descriptor: {
    sourceFormat: number;
    width: number;
    height: number;
    mipLevels: number;
    arrayLayers: number;
    isCube: boolean;
    srgb: boolean;
    levels: Array<{
      mipLevel: number;
      arrayLayer: number;
      width: number;
      height: number;
      data: ArrayBuffer | ArrayBufferView;
    }>;
  }): CasimirTextureResource;

  /**
   * Returns asynchronous native compressed texture readiness and metadata.
   */
  getCompressedTextureState(texture: CasimirTextureResource | number): {
    valid: boolean;
    ready: boolean;
    failed: boolean;
    width?: number;
    height?: number;
    mipLevels?: number;
    arrayLayers?: number;
    isCube?: boolean;
    format?: string;
    error?: string;
  };
  /** Creates a texture with explicit alias-group and lifetime metadata. */
  createTransientTexture(desc: CasimirTransientTextureDescriptor): CasimirTextureResource;
  /** Returns transient-pool and DXGI video-memory accounting. */
  getMemoryStats(): CasimirMemoryStats;
  /** Returns the latest completed hardware-timestamped pass snapshot, or null in a standard browser. */
  getPassTimings(): CasimirGpuPassTimings | null;
  /** Binds native frame execution to the active presentation canvas physical size. */
  setTargetCanvasSize(width: number, height: number): boolean;
  /**
   * Uploads bytes into one texture mip/array slice.
   *
   * @remarks BC6H and BC7 require aligned 4x4 block origins and dimensions.
   * The upload is copied by the engine and has no CPU readback. The texture
   * must include `CASIMIR_TEXTURE_USAGE.COPY_DST`.
   * @example
   * gpu.writeTexture(albedo, { width: 32, height: 32 }, pixels);
   */
  writeTexture(
    texture: CasimirTextureResource | CasimirTextureHandle,
    desc: CasimirTextureWriteDescriptor,
    data: ArrayBuffer | ArrayBufferView | number[],
  ): boolean;
  /** Imports a live Dawn texture by the `casimir:import:` label convention. */
  importWebGPUTexture(gpuTexture: { label?: string }): CasimirTextureResource;
  /** Imports a live Dawn buffer by the `casimir:import:` label convention. */
  importWebGPUBuffer(gpuBuffer: { label?: string }): CasimirBufferResource;
  /** Imports a live WebGPU resource using the raw label protocol. */
  importWebGpuResource(label: string, isBuffer?: boolean): CasimirBufferResource | CasimirTextureResource;
  /**
   * Compiles HLSL or loads DXIL.
   * @example
   * const shader = gpu.createShaderModule({
   *   hlsl: source,
   *   entryPoint: 'CSMain',
   *   target: 'cs_6_5',
   * });
   */
  createShaderModule(desc: CasimirShaderModuleDescriptor): CasimirShaderResource;
  /** Creates a graphics pipeline from the supplied render, shader, and input-layout descriptor. */
  createGraphicsPipeline(
    desc: Record<string, unknown>,
  ): CasimirGpuResource<'pipeline', number>;
  /** Imports Casimir's D3D11 ANGLE shared environment texture as a sampled native texture. */
  importD3D11SharedTexture(): CasimirTextureResource;
  /** Builds a BLAS from a vertex buffer and optional index buffer. */
  createBLAS(desc: CasimirBlasDescriptor): CasimirBlasResource;
  /** Builds a TLAS from BLAS instances. */
  createTLAS(desc: CasimirTlasDescriptor): CasimirTlasResource;
  /** Replaces TLAS instances without recreating the handle. */
  updateTLAS(tlas: CasimirTlasResource | CasimirTlasHandle, instances: CasimirTlasInstance[]): boolean;
  /** Returns the latest completed asynchronous buffer readback, without a GPU wait. */
  getBufferReadback(): {
    valid: boolean;
    seq: number;
    requestId: number;
    status: number;
    dataBytes: number;
    data: Uint8Array;
  } | null;
  /** Creates a compute pipeline using the legacy fixed descriptor tables. */
  createComputePipeline(desc: CasimirComputePipelineDescriptor): CasimirComputePipelineResource;
  /** Creates a mesh/amplification pipeline using the Bindless root signature. */
  createMeshPipeline(desc: CasimirMeshPipelineDescriptor): CasimirMeshPipelineResource;
  /** Creates a complete DXR state object and uploads its aligned SBT. */
  createRtPipeline(desc: CasimirRtPipelineDescriptor): CasimirRtPipelineResource;
  /** Creates a frame command encoder. */
  createCommandEncoder(): CasimirCommandEncoder;
  /** Low-level raw command submission used by the encoder. */
  submitCommands(commands: readonly CasimirRawGpuCommand[], active?: boolean): boolean;
  /**
   * Submits pre-encoded `CuGpuCmdHeader + payload` bytes through the strict
   * frame-only opcode whitelist. Reuse the same typed array across frames.
   */
  submitBinaryCommands(
    commands: Uint32Array | Uint8Array | ArrayBuffer,
    active?: boolean,
  ): boolean;
  /** Destroys a resource object or branded handle. */
  destroy(resource: CasimirGpuResource | CasimirAnyHandle): boolean;
}

/** Buffer usage bits accepted by {@link CasimirBufferDescriptor.usage}. */
export declare const CASIMIR_GPU_USAGE: {
  /** Storage buffer / UAV capability. */
  readonly STORAGE: number;
  /** Index buffer capability. */
  readonly INDEX: number;
  /** Vertex buffer capability. */
  readonly VERTEX: number;
  /** Ray-tracing geometry build capability. */
  readonly RT_BUILD: number;
  /** Copy destination capability. */
  readonly COPY_DST: number;
  /** Copy source capability. */
  readonly COPY_SRC: number;
  /** Buffer can be used as an indirect argument stream. */
  readonly INDIRECT_ARGUMENT: number;
};

/** Texture usage bits accepted by {@link CasimirTextureDescriptor.usage}. */
export declare const CASIMIR_TEXTURE_USAGE: {
  /** Texture can be sampled. */
  readonly SAMPLED: number;
  /** Texture can be bound as a UAV. */
  readonly STORAGE: number;
  /** Texture can be used as a color render target. */
  readonly RENDER_ATTACHMENT: number;
  /** Texture is a depth/stencil attachment. */
  readonly DEPTH_STENCIL: number;
  /** Texture is a variable-rate shading-rate image. */
  readonly SHADING_RATE: number;
  /** Texture accepts copy destination operations. */
  readonly COPY_DST: number;
};

/** Mesh-pipeline rasterization flags. */
export declare const CASIMIR_RASTER_FLAGS: {
  /** Enables conservative rasterization. */
  readonly CONSERVATIVE: number;
  /** Declares that the pipeline may use RasterizerOrdered resources. */
  readonly ROV: number;
  /** Draws mesh output as wireframe. */
  readonly WIREFRAME: number;
};

/** Read-only opcode values accepted by {@link CasimirNativeGpuDevice.submitBinaryCommands}. */
export declare const CASIMIR_GPU_FRAME_OP: Readonly<{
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
  TIMESTAMP_MARKER: 39;
  DISPATCH_COMPUTE: 11;
  RUN_DENOISER: 12;
  COMPOSITE_CANVAS: 13;
  UPDATE_TLAS: 9;
  UPDATE_BLAS: 40;
  READBACK_BUFFER: 41;
}>;

/** BLAS creation flags shared by the native and binary command APIs. */
export declare const CASIMIR_BLAS_FLAGS: Readonly<{
  PREFER_FAST_BUILD: 1;
  ALLOW_UPDATE: 2;
}>;

/** Returns true when `window.casimir.gpu` exists. */
export declare function isNativeGpuAvailable(): boolean;
/** Requests the native device, or a no-throw fallback device in a standard browser. */
export declare function requestCasimirGpuDevice(): CasimirNativeGpuDevice;

/** Minimal global object injected by Casimir. */
export interface CasimirGlobalNamespace {
  /** True when the browser host exposes the native D3D12 executor. */
  readonly isNative?: boolean;
  /** Native Tier 1 GPU device when the host is available. */
  gpu?: CasimirNativeGpuDevice;
  /** Optional unified runtime-health hook provided by newer hosts. */
  getRuntimeHealth?: () => unknown;
}

declare global {
  /** Casimir's browser-process-injected global namespace. */
  interface Window {
    /** Present only when the page is running inside Casimir. */
    casimir?: CasimirGlobalNamespace;
  }
}

export default requestCasimirGpuDevice;
