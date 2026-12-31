import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource, TlasResource } from '@casimir-gpu/gpu';
import type { BufferGeometry, NativeRenderer } from '../../../index.d.ts';
import type { ParticlePresetConfig } from '../common/ParticleConstants.js';
import type { GpuImportanceEmitterMap } from '../emitters/GpuImportanceEmitterMap.js';
import type { GpuParticleEventBus } from '../events/GpuParticleEventBus.js';

/** GPU ocean surface field textures and domain parameters coupled into particle emission and advection. */
export interface OceanFieldBinding {
	/** Multi-cascade ocean surface displacement texture sampled for wave height and horizontal shift. */
	displacementTexture: TextureResource | null;
	/** Ocean surface gradient and breaking-foam coverage texture driving spray emission. */
	gradientFoamTexture: TextureResource | null;
	/** Four world-space tiling wavelengths corresponding to the ocean FFT displacement cascades. */
	cascadeScales?: readonly [ number, number, number, number ];
	/** World-space Y elevation of the undisturbed mean ocean water surface. */
	seaLevel?: number;
	/** Minimum foam intensity required before ocean-coupled spray particles are boosted or spawned. */
	foamThreshold?: number;
	/** Upward velocity boost applied to spray droplets lifting off breaking wave crests. */
	sprayBoost?: number;
	/** Optional localized high-resolution wave heightfield texture around wakes or impacts. */
	localWaveTexture?: TextureResource | null;
	/** World-space X coordinate at the center of the local wave simulation domain. */
	localCenterX?: number;
	/** World-space Z coordinate at the center of the local wave simulation domain. */
	localCenterZ?: number;
	/** World-space width and depth of the square local wave simulation domain. */
	localDomainSize?: number;
}

/** Sparse brick-atlas 3D gas volume binding used to advect particles through volumetric smoke or fire. */
export interface SparseGasFieldBinding {
	/** 3D brick-atlas texture storing gas density and temperature channels. */
	densityTexture3D: TextureResource | null;
	/** 3D brick-atlas texture storing world-space gas velocity vectors. */
	velocityTexture3D: TextureResource | null;
	/** Indirection buffer mapping coarse grid coordinates to allocated brick atlas slots. */
	indirectionBuffer: BufferResource | null;
	/** Optional list of currently active sparse gas bricks for importance-guided sampling. */
	activeBricksBuffer?: BufferResource | null;
	/** Optional GPU atomic counter holding the number of active sparse gas bricks. */
	brickCounterBuffer?: BufferResource | null;
	/** World-space minimum corner origin of the sparse gas simulation grid. */
	origin?: readonly [ number, number, number ];
	/** Edge length of a single voxel in world units. */
	voxelSize?: number;
	/** Number of bricks along the X, Y, and Z axes of the 3D brick atlas. */
	atlasBricks?: readonly [ number, number, number ];
	/** Total texel resolution along X, Y, and Z of the packed 3D brick atlas textures. */
	atlasTexelDims?: readonly [ number, number, number ];
	/** Minimum gas temperature threshold triggering ember spawning or thermal glow. */
	temperatureThreshold?: number;
	/** Strength controlling how rapidly particle velocities converge toward the sampled gas velocity. */
	coupleRate?: number;
	/** Enables thermal emissive glow modulation from sampled gas temperature. */
	heatGlow?: boolean;
}

/** Position-based fluid (PBF) liquid particle buffers coupled for splash and mist generation. */
export interface PbfFieldBinding {
	/** GPU buffer storing PBF liquid particle world positions. */
	positionsBuffer: BufferResource | null;
	/** GPU buffer storing PBF liquid particle world velocities. */
	velocitiesBuffer: BufferResource | null;
	/** Active number of PBF liquid particles available for coupling queries. */
	particleCount: number;
	/** Minimum liquid particle speed required to trigger secondary spray emission. */
	speedThreshold?: number;
	/** Maximum number of nearby PBF liquid particles sampled per coupling query. */
	maxNeighbors?: number;
}

/** Dense 3D velocity texture binding used to advect particles within a bounded world volume. */
export interface DenseVelocityFieldBinding {
	/** 3D texture storing world-space velocity vectors across the simulation volume. */
	texture3D: TextureResource | null;
	/** World-space minimum corner of the dense 3D velocity field bounding box. */
	boundsMin?: readonly [ number, number, number ];
	/** World-space maximum corner of the dense 3D velocity field bounding box. */
	boundsMax?: readonly [ number, number, number ];
	/** Coupling rate blending particle velocity toward the sampled 3D velocity field. */
	coupleRate?: number;
}

/** Per-frame camera, scene depth, normal, and ray-tracing context passed to solver stepping. */
export interface ParticleStepContext {
	/** Column-major camera view-projection matrix used for depth-buffer collision projection. */
	viewProj?: Float32Array | number[];
	/** Inverse view-projection matrix used to reconstruct world positions from scene depth. */
	invViewProj?: Float32Array | number[];
	/** Camera view matrix used for view-space depth comparisons and normal transforms. */
	viewMatrix?: Float32Array | number[];
	/** Scene hardware depth texture sampled during screen-space depth collision tests. */
	sceneDepth?: TextureResource | null;
	/** Scene G-Buffer world-normal texture sampled for depth-collision bounce reflections. */
	gBufferNormal?: TextureResource | null;
	/** Top-level ray-tracing acceleration structure used for inline DXR RayQuery collisions. */
	tlas?: TlasResource | null;
	/** Render target width in pixels matching the bound scene depth and G-Buffer textures. */
	width?: number;
	/** Render target height in pixels matching the bound scene depth and G-Buffer textures. */
	height?: number;
	/** Indicates whether the bound scene depth buffer uses reversed-Z depth encoding (1 near, 0 far). */
	reversedZ?: boolean;
}

/** Configuration options defining emission shape, force fields, collisions, and event hooks for a GPU particle solver. */
export interface GpuParticleSolverOptions {
	/** Optional particle preset supplying baseline emitter, force, and lifetime parameters. */
	preset?: ParticlePresetConfig | null;
	/** Maximum number of concurrent live particles allocated in the GPU pool buffers. */
	maxParticles?: number;
	/** Emitter volume shape identifier (point, sphere, box, cone, mesh surface, or map). */
	shape?: number;
	/** Continuous emission rate in particles per second. */
	emitRate?: number;
	/** World-space origin of the particle emitter. */
	emitterPosition?: readonly [ number, number, number ];
	/** Interpolates emitter positions across the frame delta to prevent clumping on fast emitters. */
	subFrameInterpolation?: boolean;
	/** Radius in world units for spherical, disk, or cone emitter shapes. */
	emitterRadius?: number;
	/** Half-extents in world units along X, Y, and Z for box-shaped emitters. */
	emitterExtents?: readonly [ number, number, number ];
	/** Normalized primary emission direction vector in world space. */
	emitterDirection?: readonly [ number, number, number ];
	/** Half-angle in radians spreading emitted velocities around the emitter direction. */
	coneAngle?: number;
	/** Minimum initial launch speed in world units per second. */
	speedMin?: number;
	/** Maximum initial launch speed in world units per second. */
	speedMax?: number;
	/** Random directional velocity jitter added on top of the shaped launch velocity. */
	velocitySpread?: number;
	/** Minimum particle lifetime in seconds. */
	lifeMin?: number;
	/** Maximum particle lifetime in seconds. */
	lifeMax?: number;
	/** Minimum initial particle radius in world units. */
	sizeMin?: number;
	/** Maximum initial particle radius in world units. */
	sizeMax?: number;
	/** Minimum initial billboard roll angle in radians. */
	rotationMin?: number;
	/** Maximum initial billboard roll angle in radians. */
	rotationMax?: number;
	/** Maximum magnitude of random angular spin velocity in radians per second. */
	angularVelocityMax?: number;
	/** Linear RGB color assigned to newly spawned particles. */
	colorStart?: readonly [ number, number, number ];
	/** Linear RGB color approached at the end of each particle's lifetime. */
	colorEnd?: readonly [ number, number, number ];
	/** Base alpha multiplier stored per particle at emission. */
	opacityBase?: number;
	/** Constant world-space gravitational acceleration vector in units per second squared. */
	gravity?: readonly [ number, number, number ];
	/** Linear aerodynamic drag coefficient damping particle velocity each second. */
	drag?: number;
	/** Per-particle random multiplier variance applied to the base drag coefficient. */
	dragVariation?: number;
	/** Ambient world-space wind velocity vector exerting drag force on particles. */
	wind?: readonly [ number, number, number ];
	/** Amplitude of divergence-free 3D curl-noise turbulence acceleration. */
	curlStrength?: number;
	/** Spatial frequency scaling the 3D curl-noise turbulence field. */
	curlFrequency?: number;
	/** Temporal scroll speed animating the 3D curl-noise turbulence field. */
	curlScrollSpeed?: number;
	/** Tangential swirl acceleration strength around the configured vortex axis. */
	vortexStrength?: number;
	/** World-space axis vector around which vortex swirl forces rotate. */
	vortexAxis?: readonly [ number, number, number ];
	/** Radial pull (positive) or repulsion (negative) strength toward the attractor point. */
	attractorStrength?: number;
	/** World-space target position for radial attractor forces. */
	attractorPosition?: readonly [ number, number, number ];
	/** Enables analytical bounce or kill collisions against a horizontal ground plane. */
	groundPlaneEnabled?: boolean;
	/** World-space Y elevation of the analytical ground collision plane. */
	groundY?: number;
	/** Enables screen-space collisions against the scene depth and G-Buffer normal textures. */
	depthCollisionEnabled?: boolean;
	/** Enables analytical collisions against packed Jolt physics collider primitives. */
	joltCollisionEnabled?: boolean;
	/** Enables world-space inline DXR RayQuery collisions against the scene TLAS. */
	rayQueryCollisionEnabled?: boolean;
	/** Terminates particles immediately upon contact instead of bouncing off surfaces. */
	killOnCollision?: boolean;
	/** Bounciness coefficient preserving normal velocity after a surface collision. */
	restitution?: number;
	/** Tangential velocity damping factor applied during surface collision bounces. */
	collisionFriction?: number;
	/** Depth thickness tolerance in world units for screen-space depth buffer collisions. */
	collisionThickness?: number;
	/** Maximum number of Jolt collider primitives allocated in the GPU collider buffer. */
	maxColliders?: number;
	/** Allocates an auxiliary per-particle attribute buffer for custom shader state. */
	enableAuxAttributes?: boolean;
	/** Pushes particle contact records to the bound emitEventBus on surface collisions. */
	emitCollisionEvents?: boolean;
	/** Pushes particle expiration records to the bound emitEventBus when particles die. */
	emitDeathEvents?: boolean;
	/** Periodically pushes live particle position records to the bound emitEventBus. */
	emitLocationEvents?: boolean;
	/** Minimum impact or particle speed required before writing an event record. */
	eventMinSpeed?: number;
	/** Frame stride divisor throttling how often location events are emitted per particle. */
	eventLocationDivisor?: number;
	/** Number of child particles spawned for each event consumed from consumeEventBus. */
	eventSpawnMultiplier?: number;
	/** Fraction of the parent event's velocity inherited by event-spawned child particles. */
	eventVelocityInherit?: number;
	/** Downstream GPU event bus receiving collision, death, or location events from this solver. */
	emitEventBus?: GpuParticleEventBus | null;
	/** Upstream GPU event bus supplying trigger events that spawn particles in this solver. */
	consumeEventBus?: GpuParticleEventBus | null;
	/** 2D importance-sampled CDF map guiding spatial emission across texture or surface hotspots. */
	importanceEmitterMap?: GpuImportanceEmitterMap | null;
	/** Optional custom HLSL snippet injected into the particle emission compute shader. */
	customEmitHlsl?: string;
	/** Optional custom HLSL snippet injected into the particle simulation compute shader. */
	customSimulateHlsl?: string;
	/** Initial enabled flag controlling whether this solver steps during simulation updates. */
	enabled?: boolean;
}

/** GPU compute particle solver managing dead/alive free-lists, forces, fluid couplings, collisions, and event buses. */
export declare class GpuParticleSolver {
	/** Maximum particle pool capacity allocated in GPU buffers. */
	maxParticles: number;
	/** Active emitter volume shape identifier. */
	shape: number;
	/** Continuous particle emission rate in particles per second. */
	emitRate: number;
	/** Mutable three-component world-space emitter origin. */
	emitterPosition: number[];
	/** Enables emitter-position interpolation across the frame delta time. */
	subFrameInterpolation: boolean;
	/** Emitter radius in world units for radial emitter shapes. */
	emitterRadius: number;
	/** Mutable three-component box half-extents in world units. */
	emitterExtents: number[];
	/** Mutable three-component primary emission direction vector. */
	emitterDirection: number[];
	/** Cone emission half-angle in radians. */
	coneAngle: number;
	/** Minimum initial launch speed in world units per second. */
	speedMin: number;
	/** Maximum initial launch speed in world units per second. */
	speedMax: number;
	/** Random directional velocity spread added during emission. */
	velocitySpread: number;
	/** Minimum particle lifetime in seconds. */
	lifeMin: number;
	/** Maximum particle lifetime in seconds. */
	lifeMax: number;
	/** Minimum initial particle radius in world units. */
	sizeMin: number;
	/** Maximum initial particle radius in world units. */
	sizeMax: number;
	/** Minimum initial billboard rotation angle in radians. */
	rotationMin: number;
	/** Maximum initial billboard rotation angle in radians. */
	rotationMax: number;
	/** Maximum random angular spin velocity in radians per second. */
	angularVelocityMax: number;
	/** Mutable three-component linear RGB birth color. */
	colorStart: number[];
	/** Mutable three-component linear RGB death color. */
	colorEnd: number[];
	/** Base opacity multiplier assigned at particle birth. */
	opacityBase: number;
	/** Mutable three-component world-space gravity acceleration vector. */
	gravity: number[];
	/** Linear aerodynamic drag coefficient applied during integration. */
	drag: number;
	/** Per-particle random drag variation factor. */
	dragVariation: number;
	/** Mutable three-component world-space ambient wind velocity vector. */
	wind: number[];
	/** Divergence-free 3D curl-noise turbulence acceleration strength. */
	curlStrength: number;
	/** Spatial frequency scaling the 3D curl-noise field. */
	curlFrequency: number;
	/** Temporal scroll speed animating the 3D curl-noise field. */
	curlScrollSpeed: number;
	/** Tangential vortex swirl acceleration strength. */
	vortexStrength: number;
	/** Mutable three-component world-space vortex rotation axis. */
	vortexAxis: number[];
	/** Radial attractor pull or repulsion strength. */
	attractorStrength: number;
	/** Mutable three-component world-space attractor target position. */
	attractorPosition: number[];
	/** Enables collisions against the horizontal analytical ground plane. */
	groundPlaneEnabled: boolean;
	/** World-space Y elevation of the analytical ground plane. */
	groundY: number;
	/** Enables screen-space collisions against the scene depth buffer. */
	depthCollisionEnabled: boolean;
	/** Enables collisions against packed Jolt physics collider primitives. */
	joltCollisionEnabled: boolean;
	/** Enables inline DXR RayQuery collisions against the scene TLAS. */
	rayQueryCollisionEnabled: boolean;
	/** Kills colliding particles immediately instead of reflecting their velocity. */
	killOnCollision: boolean;
	/** Collision bounce restitution factor along the surface normal. */
	restitution: number;
	/** Tangential friction damping applied during collision bounces. */
	collisionFriction: number;
	/** Depth thickness threshold in world units for screen-space depth collisions. */
	collisionThickness: number;
	/** Maximum number of Jolt collider primitives supported by the collider buffer. */
	maxColliders: number;
	/** Enables allocation and binding of the auxiliary per-particle attribute buffer. */
	enableAuxAttributes: boolean;
	/** Emits GPU events into emitEventBus whenever particles collide with surfaces. */
	emitCollisionEvents: boolean;
	/** Emits GPU events into emitEventBus whenever particles expire. */
	emitDeathEvents: boolean;
	/** Periodically emits live particle location events into emitEventBus. */
	emitLocationEvents: boolean;
	/** Minimum speed threshold required to record an outgoing particle event. */
	eventMinSpeed: number;
	/** Frame stride divisor throttling outgoing location event frequency. */
	eventLocationDivisor: number;
	/** Child particle count spawned per incoming event on consumeEventBus. */
	eventSpawnMultiplier: number;
	/** Velocity inheritance factor applied to event-spawned child particles. */
	eventVelocityInherit: number;
	/** Bound GPU event bus receiving outgoing events produced by this solver. */
	emitEventBus: GpuParticleEventBus | null;
	/** Bound GPU event bus supplying incoming events that trigger emission. */
	consumeEventBus: GpuParticleEventBus | null;
	/** Bound 2D importance-sampling map guiding spatial emission coordinates. */
	importanceEmitterMap: GpuImportanceEmitterMap | null;
	/** Custom HLSL code snippet injected into the emission compute shader. */
	customEmitHlsl: string;
	/** Custom HLSL code snippet injected into the simulation compute shader. */
	customSimulateHlsl: string;
	/** Master toggle controlling whether step() executes compute dispatches. */
	enabled: boolean;
	/** Pauses simulation integration while keeping existing live particles frozen for rendering. */
	paused: boolean;
	/** Native GPU device bound when compute pipelines and buffers are compiled. */
	device: NativeGpuDevice | null;
	/** Indicates whether compute pipelines and particle pool buffers have been compiled. */
	compiled: boolean;
	/** Accumulated simulation time in seconds since initialization or last reset. */
	elapsedTime: number;
	/** Primary structured GPU buffer storing per-particle position, velocity, age, and color state. */
	readonly particleBuffer: BufferResource | null;
	/** Optional auxiliary GPU buffer storing extra per-particle simulation attributes. */
	readonly auxBuffer: BufferResource | null;
	/** Active GPU buffer listing indices of currently alive particles for rendering and stepping. */
	readonly aliveListBuffer: BufferResource | null;
	/** GPU free-list stack holding recycled particle slot indices available for emission. */
	readonly deadListBuffer: BufferResource | null;
	/** GPU atomic counter buffer tracking dead, alive, and post-simulation particle counts. */
	readonly counterBuffer: BufferResource | null;
	/** GPU indirect dispatch arguments buffer populated by the kickoff and finish compute shaders. */
	readonly indirectArgsBuffer: BufferResource | null;
	/** Creates a GPU particle solver configured with optional emitter, force, and collision settings. */
	constructor( options?: GpuParticleSolverOptions );
	/** Queues an immediate one-shot burst of particles to be spawned on the next step(). */
	burst( count: number ): this;
	/** Resets the dead-list, alive counters, and simulation clock back to an empty initial state. */
	reset(): this;
	/** Updates a subset of emitter, force, or collision parameters on the live solver instance. */
	setEmitter( params?: Partial<GpuParticleSolverOptions> ): this;
	/** Uploads packed Jolt collider primitive data to the GPU buffer for analytical particle collisions. */
	setJoltColliders( packedData: Float32Array | null, count: number ): this;
	/** Binds or clears an ocean displacement and foam field for wave-coupled spray simulation. */
	setOceanField( binding: OceanFieldBinding | null ): this;
	/** Binds or clears a sparse brick-atlas 3D gas volume for volumetric advection and heat glow. */
	setSparseGasField( binding: SparseGasFieldBinding | null ): this;
	/** Binds or clears a PBF liquid particle field for splash and mist coupling. */
	setPbfLiquidField( binding: PbfFieldBinding | null ): this;
	/** Binds or clears a dense 3D velocity texture field for volumetric particle advection. */
	setDenseVelocityField( binding: DenseVelocityFieldBinding | null ): this;
	/** Binds or clears a 2D importance-sampling emitter map for density-weighted emission. */
	setImportanceEmitterMap( map: GpuImportanceEmitterMap | null ): this;
	/** Connects an outgoing GPU event bus and updates collision, death, or location event flags. */
	setEmitEventBus( bus: GpuParticleEventBus | null, options?: { collision?: boolean; death?: boolean; location?: boolean; minSpeed?: number; locationDivisor?: number } ): this;
	/** Connects an incoming GPU event bus and configures child spawn multiplier and velocity inheritance. */
	setConsumeEventBus( bus: GpuParticleEventBus | null, options?: { spawnMultiplier?: number; velocityInherit?: number } ): this;
	/** Uploads triangle mesh geometry to sample uniform area-weighted emission points across its surface. */
	setMeshSurfaceGeometry( geometry: BufferGeometry | null ): this;
	/** Computes the bitmask of active force fields, couplings, and collision modes for shader uniform upload. */
	computeForceFlags(): number;
	/** Compiles all particle compute pipelines and allocates pool, list, and counter buffers on the device. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Encodes kickoff, emission, simulation, and finish-update compute dispatches for one time step. */
	step( encoder: BinaryCommandEncoder, dt?: number, stepCtx?: ParticleStepContext ): boolean;
	/** Releases compiled compute pipelines, particle pool buffers, and auxiliary GPU resources. */
	dispose( renderer?: NativeRenderer | null ): void;
}
