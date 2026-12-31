import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { OceanFftSolver } from './OceanFftSolver.d.ts';
import type { LocalWaveSolver } from './LocalWaveSolver.d.ts';

/** Configuration and state schema for BuoyancySamplerOptions. */
export interface BuoyancySamplerOptions {
	/** Maximum simultaneous world-space buoyancy query points. */
	maxPoints?: number;
}

/** Configuration and state schema for BuoyancySampleSources. */
export interface BuoyancySampleSources {
	/** Attached 4-cascade WaveWorks FFT solver supplying spectral ocean textures. */
	fftSolver?: OceanFftSolver | null;
	/** Optional attached LocalWaveSolver supplying interactive boat wakes and ripples. */
	localWaveSolver?: LocalWaveSolver | null;
	/** Reference mean ocean plane elevation along world Y in meters. */
	seaLevel?: number;
}

/** Atomic GPU fluid component implementing BuoyancySampler. */
export declare class BuoyancySampler {
	/** Maximum simultaneous world-space buoyancy query points. */
	readonly maxPoints: number;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: BuoyancySamplerOptions );
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Dispatches GPU displacement lookup and schedules non-blocking async readback. */
	sample( encoder: BinaryCommandEncoder, worldPoints: Float32Array, sources?: BuoyancySampleSources ): boolean;
	/** Returns the latest completed displacement readback Float32Array without stalling. */
	getLatestDisplacements(): Float32Array | null;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose( renderer?: NativeRenderer | null ): void;
}
