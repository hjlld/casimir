import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { OceanSpectrumPreset } from '../common/FluidConstants.d.ts';

/** Configuration and state schema for OceanFftSolverOptions. */
export interface OceanFftSolverOptions {
	/** Named physical parameter preset initializing default simulation constants. */
	preset?: OceanSpectrumPreset;
	/** Grid dimension along each horizontal axis (power of two). */
	resolution?: 64 | 128 | 256;
	/** Deterministic PRNG seed for initial Gaussian spectrum noise. */
	seed?: number;
	/** Four spatial domain wavelengths in meters ordered from coarse to fine. */
	cascadeScales?: readonly [number, number, number, number];
	/** Surface wind velocity in meters per second at 10 m altitude. */
	windSpeed?: number;
	/** Open-water wind fetch distance in meters governing JONSWAP peak frequency. */
	fetch?: number;
	/** JONSWAP spectral peak enhancement exponent (gamma). */
	peaking?: number;
	/** Directional spreading blend between isotropic waves and Donelan-Banner alignment. */
	windDependency?: number;
	/** Primary wind heading angle in radians on the XZ plane. */
	windDirection?: number;
	/** Horizontal trochoidal wave crest displacement multiplier. */
	choppiness?: number;
	/** Global vertical wave energy multiplier for wind-driven sea. */
	amplitudeScale?: number;
	/** Secondary swell wind speed in meters per second. */
	swellWindSpeed?: number;
	/** Long-distance swell fetch length in meters. */
	swellFetch?: number;
	/** Secondary swell propagation angle in radians. */
	swellDirection?: number;
	/** Swell spectrum linear amplitude weight. */
	swellScale?: number;
	/** Minimum capillary wavelength threshold in meters before attenuation. */
	smallWavesCutoffLength?: number;
	/** Damping fraction applied to wavelengths shorter than the cutoff. */
	smallWavesCutoffPower?: number;
	/** Jacobian folding threshold where crest whitecap foam begins generating. */
	foamThreshold?: number;
	/** Rate at which breaking wave crests inject persistent surface foam. */
	foamGeneration?: number;
	/** Per-frame exponential decay multiplier for accumulated foam. */
	foamTemporalDissipation?: number;
	/** UV blur offset radius for spatial foam dispersion. */
	foamSpatialDissipation?: number;
	/** Simulation clock multiplier scaling wave propagation speed. */
	timeScale?: number;
}

/** Atomic GPU fluid component implementing OceanFftSolver. */
export declare class OceanFftSolver {
	/** Grid dimension along each horizontal axis (power of two). */
	readonly resolution: number;
	/** Number of mipmap levels allocated for cascade filtering. */
	readonly mipLevels: number;
	/** Four spatial domain wavelengths in meters ordered from coarse to fine. */
	readonly cascadeScales: [number, number, number, number];
	/** Surface wind velocity in meters per second at 10 m altitude. */
	windSpeed: number;
	/** Open-water wind fetch distance in meters governing JONSWAP peak frequency. */
	fetch: number;
	/** JONSWAP spectral peak enhancement exponent (gamma). */
	peaking: number;
	/** Directional spreading blend between isotropic waves and Donelan-Banner alignment. */
	windDependency: number;
	/** Primary wind heading angle in radians on the XZ plane. */
	windDirection: number;
	/** Horizontal trochoidal wave crest displacement multiplier. */
	choppiness: number;
	/** Global vertical wave energy multiplier for wind-driven sea. */
	amplitudeScale: number;
	/** Secondary swell wind speed in meters per second. */
	swellWindSpeed: number;
	/** Long-distance swell fetch length in meters. */
	swellFetch: number;
	/** Secondary swell propagation angle in radians. */
	swellDirection: number;
	/** Swell spectrum linear amplitude weight. */
	swellScale: number;
	/** Jacobian folding threshold where crest whitecap foam begins generating. */
	foamThreshold: number;
	/** Rate at which breaking wave crests inject persistent surface foam. */
	foamGeneration: number;
	/** Per-frame exponential decay multiplier for accumulated foam. */
	foamTemporalDissipation: number;
	/** UV blur offset radius for spatial foam dispersion. */
	foamSpatialDissipation: number;
	/** Simulation clock multiplier scaling wave propagation speed. */
	timeScale: number;
	/** Accumulated ocean simulation clock in seconds. */
	elapsedTime: number;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Bindless 4-layer Texture2DArray storing world-space XYZ displacement in meters. */
	readonly displacementTexture: TextureResource | null;
	/** Bindless mipmapped 4-layer Texture2DArray storing slopes, Jacobian, and foam energy. */
	readonly gradientFoamTexture: TextureResource | null;
	/** Bindless mipmapped 4-layer Texture2DArray storing second-order LEADR slope moments. */
	readonly momentsTexture: TextureResource | null;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: OceanFftSolverOptions );
	/** Updates simulation parameters and flags dependent spectra dirty when needed. */
	setParameters( params?: Partial<OceanFftSolverOptions> ): this;
	/** Computes non-overlapping wavenumber bounds across all four FFT cascades. */
	computeCascadeWindows(): {
		winIn: [number, number, number, number];
		winOut: [number, number, number, number];
	};
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Records one GPU compute simulation step onto the command encoder. */
	step( encoder: BinaryCommandEncoder, dt?: number ): boolean;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose( renderer?: NativeRenderer | null ): void;
}
