import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer, Texture } from '../../../index.d.ts';
import type { OceanFftSolver } from './OceanFftSolver.d.ts';
import type { LocalWaveSolver } from './LocalWaveSolver.d.ts';
import type { OceanSurface } from './OceanSurface.d.ts';

/** Configuration and state schema for OceanSurfacePassOptions. */
export interface OceanSurfacePassOptions {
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
	/** Optional attached LocalWaveSolver supplying interactive boat wakes and ripples. */
	localWaveSolver?: LocalWaveSolver | null;
	/** Optional OceanSurface Object3D parameter carrier. */
	surface?: OceanSurface | null;
	/** Whether this pass advances attached GPU solvers automatically during record. */
	stepSolvers?: boolean;
	/** Reference mean ocean plane elevation along world Y in meters. */
	seaLevel?: number;
	/** Innermost clipmap patch size in meters surrounding the camera. */
	basePatchSize?: number;
	/** Number of concentric nested clipmap LOD rings reaching the horizon. */
	ringCount?: number;
	/** Conservative vertical AABB padding in meters for ASMain frustum culling. */
	maxWaveHeight?: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection?: readonly [number, number, number];
	/** Linear RGB solar irradiance tint. */
	sunColor?: readonly [number, number, number];
	/** Direct sunlight intensity multiplier. */
	sunIntensity?: number;
	/** Angular radius of the solar disc in radians for microfacet highlights. */
	sunAngularRadius?: number;
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption?: readonly [number, number, number];
	/** Deep-water diffuse body scatter color in linear RGB. */
	waterBodyReflectance?: readonly [number, number, number];
	/** Linear RGB backlit wave-crest subsurface transmittance. */
	waterCrestTransmittance?: readonly [number, number, number];
	/** Intensity scale for backlit thin-crest subsurface scattering. */
	subsurfaceStrength?: number;
	/** Water column depth in meters within which shoreline contact foam appears. */
	shorelineFoamDistance?: number;
	/** Screen-space UV perturbation magnitude for refracted underwater geometry. */
	refractionScale?: number;
	/** Index of refraction of the fluid medium (1.333 for water). */
	ior?: number;
	/** Opt-in Layer 2 toggle enabling inline RayQuery DXR reflections via shared TLAS. */
	enableDxrReflections?: boolean;
	/** Maximum DXR reflection ray distance in meters. */
	dxrMaxDistance?: number;
	/** Optional developer-supplied RGBA8 foam detail texture (R=lace, G=bubbles, B=subsurface cloud, A=bump). */
	foamTexture?: Texture | TextureResource | null;
}

/** Atomic GPU fluid component implementing OceanSurfacePass. */
export declare class OceanSurfacePass {
	/** Runtime type discriminator string. */
	readonly type: 'OceanSurfacePass';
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
	/** Dynamic flag requesting shared TLAS synchronization only when DXR reflections are enabled. */
	readonly isRayTracingPass: boolean;
	/** Ordered upstream RenderGraph pass IDs that execute before this pass. */
	dependencies: string[];
	/** Attached 4-cascade WaveWorks FFT solver supplying spectral ocean textures. */
	fftSolver: OceanFftSolver | null;
	/** Optional attached LocalWaveSolver supplying interactive boat wakes and ripples. */
	localWaveSolver: LocalWaveSolver | null;
	/** Optional OceanSurface Object3D parameter carrier. */
	surface: OceanSurface | null;
	/** Whether this pass advances attached GPU solvers automatically during record. */
	stepSolvers: boolean;
	/** Reference mean ocean plane elevation along world Y in meters. */
	seaLevel: number;
	/** Innermost clipmap patch size in meters surrounding the camera. */
	basePatchSize: number;
	/** Number of concentric nested clipmap LOD rings reaching the horizon. */
	ringCount: number;
	/** Conservative vertical AABB padding in meters for ASMain frustum culling. */
	maxWaveHeight: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection: [number, number, number];
	/** Linear RGB solar irradiance tint. */
	sunColor: [number, number, number];
	/** Direct sunlight intensity multiplier. */
	sunIntensity: number;
	/** Angular radius of the solar disc in radians for microfacet highlights. */
	sunAngularRadius: number;
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption: [number, number, number];
	/** Deep-water diffuse body scatter color in linear RGB. */
	waterBodyReflectance: [number, number, number];
	/** Linear RGB backlit wave-crest subsurface transmittance. */
	waterCrestTransmittance: [number, number, number];
	/** Intensity scale for backlit thin-crest subsurface scattering. */
	subsurfaceStrength: number;
	/** Water column depth in meters within which shoreline contact foam appears. */
	shorelineFoamDistance: number;
	/** Screen-space UV perturbation magnitude for refracted underwater geometry. */
	refractionScale: number;
	/** Index of refraction of the fluid medium (1.333 for water). */
	ior: number;
	/** Opt-in Layer 2 toggle enabling inline RayQuery DXR reflections via shared TLAS. */
	enableDxrReflections: boolean;
	/** Maximum DXR reflection ray distance in meters. */
	dxrMaxDistance: number;
	/** Optional developer-supplied RGBA8 foam detail texture (never disposed by this pass). */
	foamTexture: Texture | TextureResource | null;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Total number of adaptive clipmap patches dispatched to ASMain. */
	readonly patchCount: number;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: OceanSurfacePassOptions );
	/** Replaces the ocean foam detail texture at runtime (pass null to use the default procedural fallback). */
	setFoamTexture( texture: Texture | TextureResource | null ): this;
	/** Registers this pass inside a NativeRenderer RenderGraph without mutating other passes. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Records GPU rendering commands and updates context.renderState.colorTarget. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose(): void;
}
