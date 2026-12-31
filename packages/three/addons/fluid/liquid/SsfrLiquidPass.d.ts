import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { LiquidMaterialConfig } from '../common/FluidConstants.d.ts';
import type { PbfLiquidSolver } from './PbfLiquidSolver.d.ts';

/** Configuration and state schema for SsfrLiquidPassOptions. */
export interface SsfrLiquidPassOptions {
	/** Unique RenderGraph pass identifier. */
	id?: string;
	/** Human-readable diagnostic pass or node name. */
	name?: string;
	/** Whether this pass executes during RenderGraph recording. */
	enabled?: boolean;
	/** Ordered upstream RenderGraph pass IDs that execute before this pass. */
	dependencies?: string[];
	/** Attached GPU simulation solver consumed by this render pass. */
	solver?: PbfLiquidSolver | null;
	/** Bindless StructuredBuffer storing particle XYZ positions and speed factor. */
	positionsBuffer?: BufferResource | null;
	/** Optional bindless StructuredBuffer storing particle XYZ velocities for anisotropy. */
	velocitiesBuffer?: BufferResource | null;
	/** Optional user-supplied Ihmsen whitewater StructuredBuffer overriding solver.whitewaterBuffer. */
	whitewaterBuffer?: BufferResource | null;
	/** Active whitewater capacity when supplying a custom whitewaterBuffer. */
	whitewaterCount?: number;
	/** Opacity multiplier for whitewater spray/foam billboards (default 0.8). */
	whitewaterOpacity?: number;
	/** Size scale multiplier for whitewater spray/foam billboards (default 1.0). */
	whitewaterScale?: number;
	/** Whether secondary whitewater spray/foam rendering is active (default true). */
	renderWhitewater?: boolean;
	/** Current active simulated liquid particle count. */
	particleCount?: number;
	/** Physical collision and rendering radius per liquid particle in meters. */
	particleRadius?: number;
	/** Whether this pass invokes solver.step automatically during record. */
	stepSolver?: boolean;
	/** Named physical parameter preset initializing default simulation constants. */
	preset?: LiquidMaterialConfig;
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption?: readonly [number, number, number];
	/** Linear RGB deep-liquid internal scattering color. */
	scatterColor?: readonly [number, number, number];
	/** Index of refraction of the fluid medium (1.333 for water). */
	ior?: number;
	/** Microfacet specular roughness of the reconstructed liquid surface. */
	roughness?: number;
	/** Optical depth multiplier applied to additive particle thickness. */
	thicknessScale?: number;
	/** Screen-space UV offset magnitude for liquid background refraction. */
	refractionStrength?: number;
	/** Separable narrow-range bilateral depth filter kernel radius in pixels. */
	filterRadius?: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection?: readonly [number, number, number];
	/** Linear RGB solar irradiance tint. */
	sunColor?: readonly [number, number, number];
	/** Direct sunlight intensity multiplier. */
	sunIntensity?: number;
}

/** Atomic GPU fluid component implementing SsfrLiquidPass. */
export declare class SsfrLiquidPass {
	/** Runtime type discriminator string. */
	readonly type: 'SsfrLiquidPass';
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
	solver: PbfLiquidSolver | null;
	/** Bindless StructuredBuffer storing particle XYZ positions and speed factor. */
	positionsBuffer: BufferResource | null;
	/** Optional bindless StructuredBuffer storing particle XYZ velocities for anisotropy. */
	velocitiesBuffer: BufferResource | null;
	/** Optional user-supplied Ihmsen whitewater StructuredBuffer overriding solver.whitewaterBuffer. */
	whitewaterBuffer: BufferResource | null;
	/** Active whitewater capacity when supplying a custom whitewaterBuffer. */
	whitewaterCount: number;
	/** Opacity multiplier for whitewater spray/foam billboards (default 0.8). */
	whitewaterOpacity: number;
	/** Size scale multiplier for whitewater spray/foam billboards (default 1.0). */
	whitewaterScale: number;
	/** Whether secondary whitewater spray/foam rendering is active (default true). */
	renderWhitewater: boolean;
	/** Current active simulated liquid particle count. */
	particleCount: number;
	/** Physical collision and rendering radius per liquid particle in meters. */
	particleRadius: number;
	/** Whether this pass invokes solver.step automatically during record. */
	stepSolver: boolean;
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption: [number, number, number];
	/** Linear RGB deep-liquid internal scattering color. */
	scatterColor: [number, number, number];
	/** Index of refraction of the fluid medium (1.333 for water). */
	ior: number;
	/** Microfacet specular roughness of the reconstructed liquid surface. */
	roughness: number;
	/** Optical depth multiplier applied to additive particle thickness. */
	thicknessScale: number;
	/** Screen-space UV offset magnitude for liquid background refraction. */
	refractionStrength: number;
	/** Separable narrow-range bilateral depth filter kernel radius in pixels. */
	filterRadius: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection: [number, number, number];
	/** Linear RGB solar irradiance tint. */
	sunColor: [number, number, number];
	/** Direct sunlight intensity multiplier. */
	sunIntensity: number;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: SsfrLiquidPassOptions );
	/** Registers this pass inside a NativeRenderer RenderGraph without mutating other passes. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Records GPU rendering commands and updates context.renderState.colorTarget. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose(): void;
}
