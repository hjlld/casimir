/** HLSL compute shader resetting the global visible-particle atomic counter before sort-key generation. */
export declare const PARTICLE_CLEAR_COUNTER_HLSL: string;
/** HLSL compute shader frustum-culling live particles and packing depth sort keys with source indices. */
export declare const PARTICLE_BUILD_SORT_KEYS_HLSL: string;
/** HLSL compute shader converting the visible particle count into indirect mesh-shader dispatch arguments. */
export declare const PARTICLE_BUILD_DRAW_ARGS_HLSL: string;
/** HLSL SM 6.6 mesh shader expanding sorted particle indices into camera- or velocity-aligned billboard quads. */
export declare const PARTICLE_BILLBOARD_MS_HLSL: string;
/** HLSL SM 6.6 pixel shader evaluating flipbooks, six-way lighting, soft depth fade, and RayQuery sun shadows. */
export declare const PARTICLE_BILLBOARD_PS_HLSL: string;
/** HLSL compute shader downsampling full-resolution scene depth to half resolution for soft particles and upsampling. */
export declare const PARTICLE_DOWNSAMPLE_DEPTH_HLSL: string;
/** HLSL compute shader compositing half-resolution particle color onto full resolution using depth-aware bilateral weights. */
export declare const PARTICLE_BILATERAL_UPSAMPLE_HLSL: string;
