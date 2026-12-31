/** Shared HLSL structs and helpers for GpuParticleSolver compute shaders. */
export declare const PARTICLE_SOLVER_COMMON: string;

/** Compute shader initializing the GPU particle dead list and atomic counters. */
export declare const PARTICLE_INIT_DEADLIST_HLSL: string;

/** Compute shader computing per-frame emit and simulate indirect dispatch arguments. */
export declare const PARTICLE_KICKOFF_HLSL: string;

/** Compute shader committing alive counts and updating downstream indirect draw/cull arguments. */
export declare const PARTICLE_FINISH_UPDATE_HLSL: string;
