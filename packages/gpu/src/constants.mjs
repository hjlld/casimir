/**
 * Bit flags describing permitted GPU buffer uses.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const BufferUsage = Object.freeze({
  STORAGE: 1 << 0,
  INDEX: 1 << 1,
  VERTEX: 1 << 2,
  RT_BUILD: 1 << 3,
  COPY_DST: 1 << 4,
  COPY_SRC: 1 << 5,
  INDIRECT_ARGUMENT: 1 << 6,
});

/**
 * Bit flags describing permitted GPU texture uses.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const TextureUsage = Object.freeze({
  SAMPLED: 1 << 0,
  STORAGE: 1 << 1,
  RENDER_ATTACHMENT: 1 << 2,
  DEPTH_STENCIL: 1 << 3,
  SHADING_RATE: 1 << 4,
  COPY_DST: 1 << 5,
});

/**
 * Optional rasterization capabilities selected for a pipeline.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const RasterFlags = Object.freeze({
  CONSERVATIVE: 1 << 0,
  ROV: 1 << 1,
  WIREFRAME: 1 << 2,
});

/**
 * Build and update hints for bottom-level acceleration structures.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const BlasFlags = Object.freeze({
  PREFER_FAST_BUILD: 1 << 0,
  ALLOW_UPDATE: 1 << 1,
});

/**
 * Blend modes and flags for compositing a rendered texture.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const CompositeMode = Object.freeze({
  REPLACE: 0,
  ALPHA: 1,
  ADDITIVE: 2,
  MULTIPLY: 3,
  PRESERVE_SOURCE_ALPHA: 1 << 8,
});
/**
 * Available temporal and vendor-specific denoiser backends.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const DenoiserBackend = Object.freeze({
  TEMPORAL: 0, FSR3: 1, DLSS_RR: 2, DLSS_SR: 3,
});
/**
 * Variable-rate shading pixel block sizes.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const ShadingRate = Object.freeze({
  RATE_1X1: 0, RATE_1X2: 1, RATE_2X1: 4, RATE_2X2: 5,
  RATE_2X4: 6, RATE_4X2: 9, RATE_4X4: 10,
});
/**
 * Operations combining base and image-based shading rates.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const ShadingRateCombiner = Object.freeze({
  PASSTHROUGH: 0, OVERRIDE: 1, MIN: 2, MAX: 3, SUM: 4,
});
/**
 * Vertex-buffer component encodings.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const VertexFormat = Object.freeze({
  FLOAT: 0, FLOAT2: 1, FLOAT3: 2, FLOAT4: 3,
  UINT: 4, UINT2: 5, UINT3: 6, UINT4: 7, UCHAR4_NORMALIZED: 8,
});
/**
 * Depth and stencil comparison operations.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const DepthFunc = Object.freeze({
  NEVER: 0, LESS: 1, EQUAL: 2, LESS_EQUAL: 3,
  GREATER: 4, NOT_EQUAL: 5, GREATER_EQUAL: 6, ALWAYS: 7,
});
/**
 * Triangle face-culling modes.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const CullMode = Object.freeze({ NONE: 0, FRONT: 1, BACK: 2 });
/**
 * Color blending modes.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const BlendMode = Object.freeze({ OPAQUE: 0, ALPHA: 1, ADDITIVE: 2 });
/**
 * Native texture formats used by pipelines and render targets.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const GpuTextureFormat = Object.freeze({
  RGBA8_UNORM: 0, RGBA16_FLOAT: 1, R32_FLOAT: 2, RG16_FLOAT: 3,
  BGRA8_UNORM: 4, R32_UINT: 5, RG32_UINT: 6, R8_UINT: 7, D32_FLOAT: 8,
  BC6H_UF16: 9, BC7_UNORM: 10, BC1_UNORM: 11, BC1_UNORM_SRGB: 12, BC3_UNORM: 13,
  INVALID: 0xffffffff,
});

/**
 * Operation identifiers used by the native command stream.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const FrameOpcode = Object.freeze({
  CREATE_BLAS: 7,
  BEGIN_RENDER_PASS: 20,
  END_RENDER_PASS: 21,
  DISPATCH_MESH: 22,
  EXECUTE_INDIRECT: 23,
  QUEUE_SIGNAL: 25,
  QUEUE_WAIT: 26,
  DISPATCH_ASYNC_COMPUTE: 27,
  DISPATCH_RAYS: 30,
  ACQUIRE_TRANSIENT_TEXTURE: 37,
  RELEASE_TRANSIENT_TEXTURE: 38,
  DISPATCH_COMPUTE: 11,
  RUN_DENOISER: 12,
  COMPOSITE_CANVAS: 13,
  UPDATE_TLAS: 9,
  TIMESTAMP_MARKER: 39,
  UPDATE_BLAS: 40,
  READBACK_BUFFER: 41,
  SET_VIEWPORT_SCISSOR: 43,
  CREATE_GRAPHICS_PIPELINE: 44,
  DRAW_INDEXED: 45,
  RUN_RESTIR_DI: 15,
  RUN_RESTIR_GI: 16,
  SET_REFLEX_MODE: 46,
  STEP_VIDEO_TEXTURE: 47,
});
