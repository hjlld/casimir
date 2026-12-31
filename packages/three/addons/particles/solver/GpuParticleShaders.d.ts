/** HLSL compute shader populating the initial dead-list free stack with all particle pool indices. */
export declare const PARTICLE_INIT_DEADLIST_HLSL: string;
/** HLSL compute shader computing per-frame spawn counts and indirect dispatch arguments for emit and simulate stages. */
export declare const PARTICLE_KICKOFF_HLSL: string;
/** Builds the particle emission compute shader source with an optional custom HLSL snippet injected after default initialization. */
export declare function buildParticleEmitHlsl( customEmitHlsl?: string ): string;
/** Builds the particle simulation compute shader source with an optional custom HLSL snippet injected into the integration step. */
export declare function buildParticleSimulateHlsl( customSimulateHlsl?: string ): string;
/** HLSL compute shader finalizing alive-list counters and preparing indirect draw arguments after simulation. */
export declare const PARTICLE_FINISH_UPDATE_HLSL: string;
