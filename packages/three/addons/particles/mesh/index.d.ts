export * from './GpuParticleMeshPass.js';

/**
 * HLSL compute shader source that resets the `DrawIndexedInstanced` indirect argument buffer instance count to zero.
 */
export declare const MESH_PARTICLE_CLEAR_ARGS_HLSL: string;

/**
 * HLSL compute shader source that culls alive GPU particles and compacts visible instance indices for indirect mesh drawing.
 */
export declare const MESH_PARTICLE_CULL_HLSL: string;

/**
 * HLSL vertex shader source that transforms instanced 3D particle meshes using GPU solver positions, scales, and orientations.
 */
export declare const MESH_PARTICLE_VS_HLSL: string;

/**
 * HLSL pixel shader source that shades instanced mesh particles with albedo, PBR roughness/metalness, and cooling emissive glow.
 */
export declare const MESH_PARTICLE_PS_HLSL: string;
