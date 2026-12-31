import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { BufferGeometry, NativeRenderer, Texture } from '../../../index.d.ts';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';

/**
 * Material and instancing options for rendering a GPU particle solver's alive particles as 3D meshes.
 */
export interface MeshParticleSourceOptions {
	/** Whether this mesh particle source is active during culling and indirect drawing. */
	enabled?: boolean;
	/** Optional albedo texture sampled on each instanced particle mesh surface. */
	albedoTexture?: Texture | TextureResource | null;
	/** Linear RGB base surface color `[r, g, b]` multiplied with the optional albedo texture. */
	baseColor?: readonly [ number, number, number ];
	/** Linear RGB emissive radiance `[r, g, b]` added to hot or glowing mesh particles. */
	emissiveColor?: readonly [ number, number, number ];
	/** Exponent controlling how rapidly emissive glow cools over normalized particle age. */
	emissiveCooling?: number;
	/** PBR surface roughness factor in `[0, 1]` written to the G-Buffer for instanced meshes. */
	roughness?: number;
	/** PBR surface metalness factor in `[0, 1]` written to the G-Buffer for instanced meshes. */
	metalness?: number;
	/** Uniform world-space scale multiplier applied to each particle's base mesh geometry. */
	meshScale?: number;
	/** Whether each mesh instance rotates to align its forward axis with particle velocity. */
	alignToVelocity?: boolean;
	/** Maximum number of visible mesh instances allocated for indirect culling and rendering. */
	maxInstances?: number;
}

/**
 * Resolved internal source record pairing a `GpuParticleSolver` and `BufferGeometry` with normalized mesh rendering parameters.
 */
export interface MeshParticleSourceEntry extends Required<Omit<MeshParticleSourceOptions, 'baseColor' | 'emissiveColor'>> {
	/** GPU particle solver supplying live particle transforms, velocities, and ages. */
	solver: GpuParticleSolver;
	/** Indexed triangle geometry rendered once per visible particle instance. */
	geometry: BufferGeometry;
	/** Normalized mutable linear RGB base color `[r, g, b]`. */
	baseColor: number[];
	/** Normalized mutable linear RGB emissive color `[r, g, b]`. */
	emissiveColor: number[];
}

/**
 * Configuration options for constructing a `GpuParticleMeshPass` render graph node.
 */
export interface GpuParticleMeshPassOptions {
	/** Unique render-graph pass identifier used for dependency ordering. */
	id?: string;
	/** Human-readable pass name displayed in profiling and debug diagnostics. */
	name?: string;
	/** Whether this pass executes during render-graph recording. */
	enabled?: boolean;
	/** Explicit list of upstream pass IDs that must complete before this pass executes. */
	dependencies?: string[];
	/** Whether this pass automatically steps its registered particle solvers before culling and drawing. */
	stepSolvers?: boolean;
	/** Initial list of solver, geometry, and material source definitions to register on construction. */
	sources?: Array<MeshParticleSourceOptions & { solver: GpuParticleSolver; geometry: BufferGeometry }>;
}

/**
 * Native D3D12 render pass that frustum-culls GPU particles and renders them as instanced 3D meshes into the G-Buffer.
 */
export declare class GpuParticleMeshPass {
	/** Pass type discriminator string identifying this node in the native render graph. */
	type: string;
	/** Unique render-graph pass identifier. */
	id: string;
	/** Human-readable pass label for GPU markers and profiling tools. */
	name: string;
	/** Whether this pass is currently enabled during frame recording. */
	enabled: boolean;
	/** Indicates that this node participates as a graphics render pass in the render graph. */
	isRenderPass: boolean;
	/** Indicates that this pass writes directly into the deferred G-Buffer render targets. */
	needsGBuffer: boolean;
	/** Indicates whether this pass operates in a depth-only mode rather than full G-Buffer output. */
	needsDepthOnly: boolean;
	/** Always `false`, indicating this rasterization pass does not dispatch ray tracing shaders. */
	readonly isRayTracingPass: boolean;
	/** Render-graph pass IDs that must finish before this mesh particle pass runs. */
	dependencies: string[];
	/** Whether registered particle solvers are stepped inside `record` prior to indirect culling. */
	stepSolvers: boolean;
	/** Registered solver-and-geometry source entries drawn by this pass. */
	sources: MeshParticleSourceEntry[];
	/** Native GPU device bound during `compile`, or `null` before compilation or after disposal. */
	device: NativeGpuDevice | null;
	/** Native renderer bound during `attach` or `compile`, or `null` when detached. */
	renderer: NativeRenderer | null;
	/** Whether culling compute pipelines, graphics PSOs, and indirect argument buffers are compiled. */
	compiled: boolean;
	/** Creates a new GPU instanced mesh particle render pass with optional sources and graph settings. */
	constructor( options?: GpuParticleMeshPassOptions );
	/** Registers a particle solver and 3D `BufferGeometry` pair as an instanced mesh particle source. */
	addSource( solver: GpuParticleSolver, geometry: BufferGeometry, options?: MeshParticleSourceOptions ): MeshParticleSourceEntry;
	/** Removes a previously registered mesh particle source by entry reference or solver instance. */
	removeSource( target: unknown ): boolean;
	/** Attaches this pass to a `NativeRenderer`'s render graph, optionally before a named pass. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles the clear-args, culling, vertex, and pixel shaders and allocates per-source GPU buffers. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Encodes optional solver stepping, GPU frustum culling, and `ExecuteIndirect` mesh draws into the command encoder. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Releases all GPU pipelines, vertex/index buffers, and indirect draw buffers owned by this pass. */
	dispose(): void;
}
