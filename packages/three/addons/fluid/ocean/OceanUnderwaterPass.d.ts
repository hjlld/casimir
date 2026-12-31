import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { OceanFftSolver } from './OceanFftSolver.d.ts';

/** Configuration and state schema for OceanUnderwaterPassOptions. */
export interface OceanUnderwaterPassOptions {
	/** Unique RenderGraph pass identifier. */
	id?: string;
	/** Human-readable diagnostic pass or node name. */
	name?: string;
	/** Whether this pass executes during RenderGraph recording. */
	enabled?: boolean;
	/** Ordered upstream RenderGraph pass IDs that execute before this pass. */
	dependencies?: string[];
	/** Attached 4-cascade WaveWorks FFT solver supplying spectral ocean textures. */
	fftSolver?: OceanFftSolver | null;
	/** Reference mean ocean plane elevation along world Y in meters. */
	seaLevel?: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection?: readonly [number, number, number];
	/** Exponential volumetric fog density applied beneath the waterline. */
	fogDensity?: number;
	/** Linear RGB in-scattering tint for underwater volume fog. */
	underwaterTint?: readonly [number, number, number];
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption?: readonly [number, number, number];
	/** Forward solar scattering intensity beneath the water surface. */
	scatteringStrength?: number;
	/** World-space height band around the split-view waterline meniscus. */
	meniscusThickness?: number;
	/** Directional solar shaft boost when looking toward the sun underwater. */
	godRayStrength?: number;
}

/** Atomic GPU fluid component implementing OceanUnderwaterPass. */
export declare class OceanUnderwaterPass {
	/** Runtime type discriminator string. */
	readonly type: 'OceanUnderwaterPass';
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
	/** Attached 4-cascade WaveWorks FFT solver supplying spectral ocean textures. */
	fftSolver: OceanFftSolver | null;
	/** Reference mean ocean plane elevation along world Y in meters. */
	seaLevel: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection: [number, number, number];
	/** Exponential volumetric fog density applied beneath the waterline. */
	fogDensity: number;
	/** Linear RGB in-scattering tint for underwater volume fog. */
	underwaterTint: [number, number, number];
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption: [number, number, number];
	/** Forward solar scattering intensity beneath the water surface. */
	scatteringStrength: number;
	/** World-space height band around the split-view waterline meniscus. */
	meniscusThickness: number;
	/** Directional solar shaft boost when looking toward the sun underwater. */
	godRayStrength: number;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: OceanUnderwaterPassOptions );
	/** Registers this pass inside a NativeRenderer RenderGraph without mutating other passes. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Records GPU rendering commands and updates context.renderState.colorTarget. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose(): void;
}
