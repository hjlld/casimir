/** Shared HLSL structs and helpers for GpuParticlePass shaders. */
export declare const PARTICLE_PASS_COMMON: string;

/** Compute shader clearing per-frame particle pass counters. */
export declare const PARTICLE_CLEAR_COUNTER_HLSL: string;

/** Compute shader building depth sort keys and indirect particle lists across sources. */
export declare const PARTICLE_BUILD_SORT_KEYS_HLSL: string;

/** Compute shader building indirect Mesh Shader dispatch arguments from visible particle counts. */
export declare const PARTICLE_BUILD_DRAW_ARGS_HLSL: string;

/** Compute shader downsampling full-resolution Reversed-Z scene depth to half resolution. */
export declare const PARTICLE_DOWNSAMPLE_DEPTH_HLSL: string;

/** Compute shader compositing half-resolution particles with depth-aware bilateral upsampling. */
export declare const PARTICLE_BILATERAL_UPSAMPLE_HLSL: string;
