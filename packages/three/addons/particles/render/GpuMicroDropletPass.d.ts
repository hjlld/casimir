import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';
import type { ExternalParticleSource } from './GpuParticlePass.js';

/** Configuration options for a micro-droplet or spark particle source attached to the pass. */
export interface MicroDropletSourceOptions {
	/** Enables or disables rendering and updates for this micro-droplet source. */
	enabled?: boolean;
	/** Shading profile controlling refractive water droplets versus hot incandescent sparks. */
	mode?: 'water' | 'spark';
	/** Linear RGB tint applied to droplets at birth before aging toward the end color. */
	colorStart?: readonly [ number, number, number ];
	/** Linear RGB tint approached as each droplet reaches the end of its lifetime. */
	colorEnd?: readonly [ number, number, number ];
	/** Global opacity multiplier applied to every droplet emitted by this source. */
	opacity?: number;
	/** World-space radius multiplier scaling droplet size prior to screen-space clamping. */
	sizeScale?: number;
	/** Minimum projected screen-space radius in pixels to prevent sub-pixel flickering. */
	minRadiusPx?: number;
	/** Maximum projected screen-space radius in pixels capping near-camera droplets. */
	maxRadiusPx?: number;
	/** Velocity-aligned elongation factor stretching fast droplets into motion streaks. */
	stretchScale?: number;
	/** HDR emissive intensity multiplier used to brighten incandescent spark streaks. */
	emissiveScale?: number;
	/** Blend weight shifting droplets from alpha-blended coverage toward additive glow. */
	additiveWeight?: number;
	/** Specular highlight intensity multiplier for water droplet glint reflections. */
	specGlintScale?: number;
	/** Enables inline DXR RayQuery sun-shadow visibility tests per droplet. */
	useRayQuerySunShadow?: boolean;
	/** Attenuation strength applied when a droplet is occluded from direct sunlight. */
	shadowStrength?: number;
}

/** Resolved runtime entry representing a registered micro-droplet source in the render pass. */
export interface MicroDropletSourceEntry extends Required<Omit<MicroDropletSourceOptions, 'colorStart' | 'colorEnd'>> {
	/** Numeric source kind discriminator distinguishing solver-backed and external buffers. */
	kind: number;
	/** Bound GPU particle solver driving this source, or null when using an external buffer. */
	solver: GpuParticleSolver | null;
	/** External particle buffer descriptor when not backed by a GpuParticleSolver instance. */
	external: ExternalParticleSource | null;
	/** Mutable three-component linear RGB start color copied from source options. */
	colorStart: number[];
	/** Mutable three-component linear RGB end color copied from source options. */
	colorEnd: number[];
}

/** Initialization options for constructing a D3D12 mesh-shader micro-droplet render pass. */
export interface GpuMicroDropletPassOptions {
	/** Unique render-graph pass identifier used for dependency ordering. */
	id?: string;
	/** Human-readable debug label shown in GPU captures and pass diagnostics. */
	name?: string;
	/** Initial active state controlling whether this pass executes during frame recording. */
	enabled?: boolean;
	/** Identifiers of upstream render-graph passes that must complete before this pass. */
	dependencies?: string[];
	/** Automatically steps attached GPU particle solvers before drawing droplets. */
	stepSolvers?: boolean;
	/** Enables inline DXR RayQuery sun shadowing across sources that request it. */
	enableRayQueryShadows?: boolean;
	/** Initial list of solver or buffer sources registered when the pass is created. */
	sources?: Array<MicroDropletSourceOptions & { solver?: GpuParticleSolver; buffer?: BufferResource }>;
}

/** Mesh-shader render pass that draws high-density water micro-droplets and sparks onto the scene. */
export declare class GpuMicroDropletPass {
	/** Pass type discriminator identifying this node within the renderer pass registry. */
	type: string;
	/** Unique render-graph identifier used to reference this pass in dependency lists. */
	id: string;
	/** Human-readable pass name emitted into GPU command markers and diagnostics. */
	name: string;
	/** Master toggle controlling whether droplet simulation and drawing execute each frame. */
	enabled: boolean;
	/** Flag indicating this node participates as a graphics render pass in the frame graph. */
	isRenderPass: boolean;
	/** Flag indicating whether the pass reads G-Buffer targets during shading or collision. */
	needsGBuffer: boolean;
	/** Flag indicating whether the pass requires only scene depth without full G-Buffer data. */
	needsDepthOnly: boolean;
	/** Indicates whether this pass binds ray-tracing acceleration structures for RayQuery shadows. */
	readonly isRayTracingPass: boolean;
	/** Render-graph pass IDs that must finish executing before this pass runs. */
	dependencies: string[];
	/** Controls whether attached particle solvers are stepped inside this pass's record call. */
	stepSolvers: boolean;
	/** Enables inline DXR RayQuery sun shadow evaluation when a TLAS is available. */
	enableRayQueryShadows: boolean;
	/** Registered micro-droplet sources rendered sequentially during this pass. */
	sources: MicroDropletSourceEntry[];
	/** Native GPU device bound when the pass pipelines and resources are compiled. */
	device: NativeGpuDevice | null;
	/** Native renderer instance this pass is currently attached to, if any. */
	renderer: NativeRenderer | null;
	/** Indicates whether mesh-shader pipelines and GPU buffers have been compiled. */
	compiled: boolean;
	/** Creates a micro-droplet render pass with optional source and scheduling settings. */
	constructor( options?: GpuMicroDropletPassOptions );
	/** Registers a solver or external particle buffer as a micro-droplet source. */
	addSource( source: GpuParticleSolver | ExternalParticleSource, options?: MicroDropletSourceOptions ): MicroDropletSourceEntry;
	/** Unregisters a previously added source entry, solver, or external descriptor. */
	removeSource( target: unknown ): boolean;
	/** Attaches this pass to a NativeRenderer frame graph with optional ordering constraints. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles mesh/pixel shaders, root signatures, and GPU resources on the target device. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Encodes optional solver updates and indirect mesh-shader droplet draw commands. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Releases compiled pipelines, GPU buffers, and renderer references owned by this pass. */
	dispose(): void;
}
