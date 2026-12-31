import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer, Texture } from '../../../index.d.ts';
import type { ParticlePresetConfig } from '../common/ParticleConstants.js';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';
import type { GpuRadixSort } from '../sort/GpuRadixSort.js';

/** Descriptor for feeding an externally simulated GPU particle buffer into the particle pass. */
export interface ExternalParticleSource {
	/** Numeric source kind identifier specifying the expected GPU particle record layout. */
	kind?: number;
	/** Static GPU buffer containing packed particle state records ready for rendering. */
	buffer?: BufferResource | null;
	/** Dynamic callback returning the active particle buffer each frame for double-buffered sources. */
	getBuffer?: () => BufferResource | null;
	/** Maximum number of particle records allocated in the external buffer. */
	maxCount?: number;
	/** Dynamic callback returning the live particle count to render for the current frame. */
	getCount?: () => number;
	/** Optional albedo and alpha sprite sheet texture sampled across particle billboards. */
	spriteTexture?: Texture | TextureResource | null;
	/** Optional positive-axis six-way lightmap texture for directional smoke and cloud shading. */
	sixWayPositiveTexture?: Texture | TextureResource | null;
	/** Optional negative-axis six-way lightmap texture paired with the positive-axis map. */
	sixWayNegativeTexture?: Texture | TextureResource | null;
	/** Optional 2D optical-flow texture used to blend smoothly between flipbook frames. */
	motionVectorTexture?: Texture | TextureResource | null;
	/** Optional 1D/2D lifetime curve lookup texture modulating color, alpha, and size over age. */
	curveLutTexture?: Texture | TextureResource | null;
}

/** Shading, flipbook animation, and billboard geometry options for a particle source. */
export interface ParticleSourceMaterialOptions {
	/** Enables or disables rendering and solver stepping for this particle source. */
	enabled?: boolean;
	/** Optional preset configuration supplying default material and lighting parameters. */
	preset?: ParticlePresetConfig | null;
	/** Albedo and alpha sprite texture or flipbook atlas bound for billboard shading. */
	spriteTexture?: Texture | TextureResource | null;
	/** Positive-axis (+X, +Y, +Z) six-way lightmap texture for volumetric directional lighting. */
	sixWayPositiveTexture?: Texture | TextureResource | null;
	/** Negative-axis (-X, -Y, -Z) six-way lightmap texture for volumetric directional lighting. */
	sixWayNegativeTexture?: Texture | TextureResource | null;
	/** Optical-flow motion vector atlas used to warp and cross-fade adjacent flipbook frames. */
	motionVectorTexture?: Texture | TextureResource | null;
	/** Lifetime curve lookup texture driving age-based color, opacity, and scale ramps. */
	curveLutTexture?: Texture | TextureResource | null;
	/** Uses the built-in procedural six-way smoke lightmap when no custom textures are bound. */
	useDefaultSixWay?: boolean;
	/** Uses the built-in procedural splash flipbook atlas when no custom sprite is supplied. */
	useDefaultSplashFlipbook?: boolean;
	/** Interprets sprite channels as a packed splash erosion and foam mask texture. */
	usePackedSplashMask?: boolean;
	/** Enables inline DXR RayQuery sun-shadow testing for particles in this source. */
	useRayQuerySunShadow?: boolean;
	/** Attenuation strength applied to direct sunlight when a particle is in shadow. */
	shadowStrength?: number;
	/** Controls how aggressively alpha erodes away across the particle's normalized lifetime. */
	alphaErosionStrength?: number;
	/** Edge transition width softening the alpha-erosion threshold boundary. */
	erosionSoftness?: number;
	/** Distortion strength of UV flow animation across the particle sprite surface. */
	uvFlowStrength?: number;
	/** Number of horizontal frame columns in the bound flipbook sprite sheet. */
	flipbookCols?: number;
	/** Number of vertical frame rows in the bound flipbook sprite sheet. */
	flipbookRows?: number;
	/** Playback speed multiplier advancing flipbook frames across particle age. */
	flipbookSpeed?: number;
	/** UV offset amplitude applied when blending flipbook frames via motion vectors. */
	motionVectorStrength?: number;
	/** Billboard alignment mode (camera-facing, velocity-aligned, or axis-locked). */
	orientation?: number;
	/** Shading model selector (unlit, lit hemisphere, or six-way directional scattering). */
	lightingMode?: number;
	/** Linear RGB tint applied at particle birth before interpolating over lifetime. */
	colorStart?: readonly [ number, number, number ];
	/** Linear RGB tint approached as particles reach the end of their lifetime. */
	colorEnd?: readonly [ number, number, number ];
	/** Global opacity multiplier applied to every particle in this source. */
	opacity?: number;
	/** Blend weight interpolating shading output between alpha coverage and additive glow. */
	additiveWeight?: number;
	/** HDR emissive radiance multiplier for fire, sparks, and self-luminous particles. */
	emissiveScale?: number;
	/** World-space billboard size multiplier applied before screen-space clamping. */
	sizeScale?: number;
	/** Elongation multiplier stretching velocity-aligned billboards along their motion vector. */
	velocityStretchScale?: number;
	/** Scene depth fade distance in world units softening intersections with opaque geometry. */
	softFadeDistance?: number;
	/** Henyey-Greenstein phase anisotropy parameter controlling forward versus back scattering. */
	phaseG?: number;
	/** Direct sunlight and scene lighting intensity multiplier for lit particle shading. */
	lightingIntensity?: number;
	/** Ambient sky and hemisphere fill multiplier illuminating shadowed particle sides. */
	ambientScale?: number;
	/** Minimum projected screen radius in pixels preventing distant billboards from vanishing. */
	minScreenRadiusPx?: number;
	/** Maximum projected screen radius in pixels limiting overdraw from near-camera particles. */
	maxScreenRadiusPx?: number;
}

/** Resolved runtime entry representing a particle source registered on a GpuParticlePass. */
export interface ParticleSourceEntry extends Required<Omit<ParticleSourceMaterialOptions, 'preset' | 'colorStart' | 'colorEnd'>> {
	/** Numeric source kind discriminator identifying solver-backed or external particle layouts. */
	kind: number;
	/** Bound GPU particle solver generating particles, or null for an external source. */
	solver: GpuParticleSolver | null;
	/** External particle buffer descriptor when not driven by a GpuParticleSolver instance. */
	external: ExternalParticleSource | null;
	/** Mutable three-component linear RGB start color copied from material options. */
	colorStart: number[];
	/** Mutable three-component linear RGB end color copied from material options. */
	colorEnd: number[];
}

/** Initialization options for configuring a GPU-sorted D3D12 mesh-shader particle render pass. */
export interface GpuParticlePassOptions {
	/** Unique render-graph pass identifier used for dependency ordering. */
	id?: string;
	/** Human-readable debug label shown in GPU command captures and profiling tools. */
	name?: string;
	/** Initial active state controlling whether this pass executes during frame recording. */
	enabled?: boolean;
	/** Render-graph pass IDs that must complete before this particle pass runs. */
	dependencies?: string[];
	/** Maximum combined particle capacity across all sources for sort and indirect buffers. */
	maxTotalParticles?: number;
	/** Enables GPU radix sorting of particles back-to-front by camera depth each frame. */
	enableSort?: boolean;
	/** Renders particles into a half-resolution target with depth-aware bilateral upsampling. */
	halfResolution?: boolean;
	/** Depth sensitivity sigma controlling edge preservation during bilateral upsampling. */
	bilateralSigma?: number;
	/** Output blend mode compositing shaded particles onto the scene color target. */
	blendMode?: 'premultiplied' | 'alpha' | 'additive';
	/** Automatically steps attached GPU particle solvers before building sort keys and drawing. */
	stepSolvers?: boolean;
	/** Enables inline DXR RayQuery sun shadows for sources that opt into ray-traced occlusion. */
	enableRayQueryShadows?: boolean;
	/** Optional shared GPU radix sorter instance reused instead of creating an internal one. */
	radixSort?: GpuRadixSort | null;
	/** Initial array of solver or buffer sources registered during pass construction. */
	sources?: Array<ParticleSourceMaterialOptions & { solver?: GpuParticleSolver; buffer?: BufferResource }>;
}

/** GPU-driven D3D12 mesh-shader render pass supporting radix depth sorting, six-way lighting, and bilateral half-res compositing. */
export declare class GpuParticlePass {
	/** Pass type discriminator identifying this node in the renderer pass registry. */
	type: string;
	/** Unique render-graph identifier used to reference this pass in dependency lists. */
	id: string;
	/** Human-readable pass name emitted into GPU markers and frame diagnostics. */
	name: string;
	/** Master toggle controlling whether particle sorting and rendering execute each frame. */
	enabled: boolean;
	/** Flag indicating this node participates as a graphics render pass in the frame graph. */
	isRenderPass: boolean;
	/** Flag indicating whether the pass reads G-Buffer targets during simulation or shading. */
	needsGBuffer: boolean;
	/** Flag indicating whether the pass requires only scene depth without full G-Buffer targets. */
	needsDepthOnly: boolean;
	/** Indicates whether this pass binds acceleration structures for RayQuery sun shadows. */
	readonly isRayTracingPass: boolean;
	/** Render-graph pass IDs that must finish executing before this pass runs. */
	dependencies: string[];
	/** Maximum combined particle budget allocated in GPU sort-key and index buffers. */
	maxTotalParticles: number;
	/** Enables GPU back-to-front radix sorting across all active particle sources. */
	enableSort: boolean;
	/** Enables half-resolution particle rendering with bilateral depth-aware upsampling. */
	halfResolution: boolean;
	/** Depth edge-stopping sigma used by the bilateral upsample shader. */
	bilateralSigma: number;
	/** Active blend mode string controlling pipeline blend state and compositing math. */
	blendMode: string;
	/** Controls whether attached particle solvers are stepped inside record(). */
	stepSolvers: boolean;
	/** Enables inline DXR RayQuery sun-shadow evaluation when a scene TLAS is bound. */
	enableRayQueryShadows: boolean;
	/** Registered particle sources merged and rendered by this pass. */
	sources: ParticleSourceEntry[];
	/** GPU radix sorter instance ordering live particles by view-space depth. */
	radixSort: GpuRadixSort;
	/** Native GPU device bound when pipelines and working buffers are compiled. */
	device: NativeGpuDevice | null;
	/** Native renderer instance this pass is currently attached to, if any. */
	renderer: NativeRenderer | null;
	/** Indicates whether compute/mesh pipelines and GPU buffers have been compiled. */
	compiled: boolean;
	/** Creates a GPU particle render pass with optional sorting, resolution, and source settings. */
	constructor( options?: GpuParticlePassOptions );
	/** Registers a solver or external particle buffer along with its shading parameters. */
	addSource( source: GpuParticleSolver | ExternalParticleSource, materialOptions?: ParticleSourceMaterialOptions ): ParticleSourceEntry;
	/** Unregisters a previously added source entry, solver, or external buffer descriptor. */
	removeSource( target: unknown ): boolean;
	/** Attaches this pass to a NativeRenderer frame graph with optional ordering constraints. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles compute, mesh, pixel, and upsample pipelines along with working GPU buffers. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Encodes solver stepping, radix sort key generation, indirect billboard draws, and upsampling. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Releases compiled pipelines, sort buffers, offscreen targets, and renderer references. */
	dispose(): void;
}
