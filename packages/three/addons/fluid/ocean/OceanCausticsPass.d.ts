import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { OceanFftSolver } from './OceanFftSolver.d.ts';

/** Configuration and state schema for OceanCausticsPassOptions. */
export interface OceanCausticsPassOptions {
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
	/** Linear RGB solar irradiance tint. */
	sunColor?: readonly [number, number, number];
	/** Intensity multiplier for projected underwater Jacobian caustics. */
	causticsStrength?: number;
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption?: readonly [number, number, number];
	/** Maximum water depth in meters before underwater caustics fade out. */
	maxDepth?: number;
	/** Chromatic RGB offset factor simulating refractive caustic dispersion. */
	dispersionOffset?: number;
}

/** Atomic GPU fluid component implementing OceanCausticsPass. */
export declare class OceanCausticsPass {
	/** Runtime type discriminator string. */
	readonly type: 'OceanCausticsPass';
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
	/** Linear RGB solar irradiance tint. */
	sunColor: [number, number, number];
	/** Intensity multiplier for projected underwater Jacobian caustics. */
	causticsStrength: number;
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption: [number, number, number];
	/** Maximum water depth in meters before underwater caustics fade out. */
	maxDepth: number;
	/** Chromatic RGB offset factor simulating refractive caustic dispersion. */
	dispersionOffset: number;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: OceanCausticsPassOptions );
	/** Registers this pass inside a NativeRenderer RenderGraph without mutating other passes. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Records GPU rendering commands and updates context.renderState.colorTarget. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose(): void;
}
