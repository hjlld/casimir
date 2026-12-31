import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';

/** Configuration and state schema for LocalWaveSolverOptions. */
export interface LocalWaveSolverOptions {
	/** Grid dimension along each horizontal axis (power of two). */
	resolution?: number;
	/** World-space width and depth of the scrolling local-wave simulation window in meters. */
	domainSize?: number;
	/** Shallow-water wave propagation speed in meters per second. */
	waveSpeed?: number;
	/** Exponential wave energy damping rate per second. */
	damping?: number;
	/** Rate at which breaking wave crests inject persistent surface foam. */
	foamGeneration?: number;
	/** Exponential decay rate for local wake foam energy. */
	foamDecay?: number;
	/** Maximum queued wake or ripple disturbances per simulation step. */
	maxDisturbances?: number;
	/** Number of internal CFL-safe physics substeps per frame. */
	substeps?: number;
	/** World X coordinate of the scrolling local-wave domain center. */
	centerX?: number;
	/** World Z coordinate of the scrolling local-wave domain center. */
	centerZ?: number;
}

/** Atomic GPU fluid component implementing LocalWaveSolver. */
export declare class LocalWaveSolver {
	/** Grid dimension along each horizontal axis (power of two). */
	readonly resolution: number;
	/** World-space width and depth of the scrolling local-wave simulation window in meters. */
	domainSize: number;
	/** Shallow-water wave propagation speed in meters per second. */
	waveSpeed: number;
	/** Exponential wave energy damping rate per second. */
	damping: number;
	/** Rate at which breaking wave crests inject persistent surface foam. */
	foamGeneration: number;
	/** Exponential decay rate for local wake foam energy. */
	foamDecay: number;
	/** Maximum queued wake or ripple disturbances per simulation step. */
	readonly maxDisturbances: number;
	/** Number of internal CFL-safe physics substeps per frame. */
	substeps: number;
	/** World X coordinate of the scrolling local-wave domain center. */
	centerX: number;
	/** World Z coordinate of the scrolling local-wave domain center. */
	centerZ: number;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Bindless 2D texture holding local wave height, velocity potential, and foam. */
	readonly stateTexture: TextureResource | null;
	/** Bindless 2D texture holding local wave surface gradients and folding energy. */
	readonly gradientTexture: TextureResource | null;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: LocalWaveSolverOptions );
	/** Updates the scrolling world-space center of the finite local-wave grid. */
	setCenter( x: number, z: number ): this;
	/** Queues a localized wake, splash, or raindrop impulse for the next step. */
	addDisturbance( x: number, z: number, radius?: number, strength?: number, vx?: number, vz?: number ): this;
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Records one GPU compute simulation step onto the command encoder. */
	step( encoder: BinaryCommandEncoder, dt?: number ): boolean;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose( renderer?: NativeRenderer | null ): void;
}
