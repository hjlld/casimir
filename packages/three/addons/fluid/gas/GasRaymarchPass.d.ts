import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { GasSimulationPreset } from '../common/FluidConstants.d.ts';
import type { SparseGasSolver } from './SparseGasSolver.d.ts';

/** Configuration and state schema for GasRaymarchPassOptions. */
export interface GasRaymarchPassOptions {
	/** Unique RenderGraph pass identifier. */
	id?: string;
	/** Human-readable diagnostic pass or node name. */
	name?: string;
	/** Whether this pass executes during RenderGraph recording. */
	enabled?: boolean;
	/** Ordered upstream RenderGraph pass IDs that execute before this pass. */
	dependencies?: string[];
	/** Attached GPU simulation solver consumed by this render pass. */
	solver?: SparseGasSolver | null;
	/** Optional user-supplied dense Texture3D volume rendered directly without sparse indirection. */
	denseTexture3D?: TextureResource | null;
	/** Optional world-space AABB minimum corner for raymarching. */
	volumeMin?: readonly [number, number, number];
	/** Optional world-space AABB maximum corner for raymarching. */
	volumeMax?: readonly [number, number, number];
	/** Whether this pass invokes solver.step automatically during record. */
	stepSolver?: boolean;
	/** Named physical parameter preset initializing default simulation constants. */
	preset?: GasSimulationPreset;
	/** Primary volume raymarch integration sample count. */
	stepCount?: number;
	/** Directional self-shadow march steps toward the primary light. */
	shadowSteps?: number;
	/** Optical extinction coefficient scaling smoke opacity. */
	extinctionScale?: number;
	/** Intensity multiplier for Planck blackbody fire emission. */
	emissionScale?: number;
	/** Peak physical Kelvin temperature mapped to normalized temperature 1.0. */
	temperatureScale?: number;
	/** Linear RGB single-scattering smoke albedo. */
	smokeAlbedo?: readonly [number, number, number];
	/** Henyey-Greenstein scattering anisotropy parameter g in (-1, 1). */
	phaseG?: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection?: readonly [number, number, number];
	/** Direct sunlight intensity multiplier. */
	sunIntensity?: number;
	/** Ambient sky illumination reaching shaded smoke interior. */
	ambientIntensity?: number;
	/** Enables 8-tap hardware-accelerated Tricubic B-Spline 3D filtering to eliminate close-up voxel mosaic (default true). */
	tricubicFiltering?: boolean;
	/** Multiplier for 3D volumetric fire-to-smoke internal self-illumination (default 1.0). */
	selfIlluminationStrength?: number;
	/** Enables 3x3 variance-clamped temporal EMA stabilization on the volumetric buffer (default true). */
	temporalStabilization?: boolean;
	/** Temporal EMA blend weight toward the current frame (default 0.28). */
	temporalBlendAlpha?: number;
	/** Optional explicit world-space fire core origin for 3D smoke self-illumination (null auto-derives from emitters). */
	fireCorePosition?: readonly [number, number, number] | null;
}

/** Atomic GPU fluid component implementing GasRaymarchPass. */
export declare class GasRaymarchPass {
	/** Runtime type discriminator string. */
	readonly type: 'GasRaymarchPass';
	/** Unique RenderGraph pass identifier. */
	id: string;
	/** Human-readable diagnostic pass or node name. */
	name: string;
	/** Whether this pass executes during RenderGraph recording. */
	enabled: boolean;
	/** RenderGraph pass capability marker. */
	readonly isRenderPass: true;
	/** Requests depth/G-Buffer availability from NativeRenderer. */
	readonly needsGBuffer: true;
	/** Keeps NativeRenderer in lightweight depth-only mode unless another pass needs 4-RT MRT. */
	readonly needsDepthOnly: true;
	/** Ordered upstream RenderGraph pass IDs that execute before this pass. */
	dependencies: string[];
	/** Attached GPU simulation solver consumed by this render pass. */
	solver: SparseGasSolver | null;
	/** Optional user-supplied dense Texture3D volume rendered directly without sparse indirection. */
	denseTexture3D: TextureResource | null;
	/** Optional world-space AABB minimum corner for raymarching. */
	volumeMin: [number, number, number] | null;
	/** Optional world-space AABB maximum corner for raymarching. */
	volumeMax: [number, number, number] | null;
	/** Whether this pass invokes solver.step automatically during record. */
	stepSolver: boolean;
	/** Primary volume raymarch integration sample count. */
	stepCount: number;
	/** Directional self-shadow march steps toward the primary light. */
	shadowSteps: number;
	/** Optical extinction coefficient scaling smoke opacity. */
	extinctionScale: number;
	/** Intensity multiplier for Planck blackbody fire emission. */
	emissionScale: number;
	/** Peak physical Kelvin temperature mapped to normalized temperature 1.0. */
	temperatureScale: number;
	/** Linear RGB single-scattering smoke albedo. */
	smokeAlbedo: [number, number, number];
	/** Henyey-Greenstein scattering anisotropy parameter g in (-1, 1). */
	phaseG: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection: [number, number, number];
	/** Direct sunlight intensity multiplier. */
	sunIntensity: number;
	/** Ambient sky illumination reaching shaded smoke interior. */
	ambientIntensity: number;
	/** Enables 8-tap hardware-accelerated Tricubic B-Spline 3D filtering to eliminate close-up voxel mosaic (default true). */
	tricubicFiltering: boolean;
	/** Multiplier for 3D volumetric fire-to-smoke internal self-illumination (default 1.0). */
	selfIlluminationStrength: number;
	/** Enables 3x3 variance-clamped temporal EMA stabilization on the volumetric buffer (default true). */
	temporalStabilization: boolean;
	/** Temporal EMA blend weight toward the current frame (default 0.28). */
	temporalBlendAlpha: number;
	/** Optional explicit world-space fire core origin for 3D smoke self-illumination (null auto-derives from emitters). */
	fireCorePosition: [number, number, number] | null;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: GasRaymarchPassOptions );
	/** Registers this pass inside a NativeRenderer RenderGraph without mutating other passes. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Records GPU rendering commands and updates context.renderState.colorTarget. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose(): void;
}
