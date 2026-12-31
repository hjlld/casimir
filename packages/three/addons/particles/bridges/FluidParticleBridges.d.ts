import type { OceanFftSolver } from '../../fluid/ocean/OceanFftSolver.js';
import type { LocalWaveSolver } from '../../fluid/ocean/LocalWaveSolver.js';
import type { PbfLiquidSolver } from '../../fluid/liquid/PbfLiquidSolver.js';
import type { SparseGasSolver } from '../../fluid/gas/SparseGasSolver.js';
import type { GpuParticleEventBus } from '../events/GpuParticleEventBus.js';
import type { GpuImportanceEmitterMap, GpuImportanceEmitterMapOptions } from '../emitters/GpuImportanceEmitterMap.js';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';
import type { ExternalParticleSource } from '../render/GpuParticlePass.js';

/** Options for wiring an ocean FFT solver into a particle solver as a foam spray emitter. */
export interface OceanSprayBridgeOptions {
	/** Optional local wave solver for wake and hull-impact coupling. */
	localWaveSolver?: LocalWaveSolver | null;
	/** World-space sea level height in meters. */
	seaLevel?: number;
	/** Minimum Jacobian foam value required to spawn spray. */
	foamThreshold?: number;
	/** Multiplier applied to spray spawn intensity. */
	sprayBoost?: number;
	/** Fraction of ocean wind velocity transferred to spawned spray. */
	windTransfer?: number;
	/** Upward vertical wind bias in meters per second. */
	updraft?: number;
	/** When true, synchronizes the solver wind vector from the ocean solver. */
	syncWind?: boolean;
	/** When true, switches the solver emitter shape to OCEAN_FOAM. */
	setShape?: boolean;
}

/** Options for creating an importance-sampled ocean spray emitter map. */
export interface OceanImportanceEmitterOptions extends GpuImportanceEmitterMapOptions {
	/** Optional local wave solver providing wake disturbance heights. */
	localWaveSolver?: LocalWaveSolver | null;
	/** Fraction of ocean wind velocity transferred to spawned spray. */
	windTransfer?: number;
	/** Upward vertical wind bias in meters per second. */
	updraft?: number;
}

/** Options for binding a GPU importance emitter map to a particle solver. */
export interface ImportanceEmitterBindOptions {
	/** When true, switches the solver emitter shape to IMPORTANCE_MAP. */
	setShape?: boolean;
}

/** Options for connecting parent and child particle solvers through a shared GPU event bus. */
export interface ParticleEventBusBridgeOptions {
	/** Emit events when parent particles collide with scene geometry or SDFs. */
	onCollision?: boolean;
	/** Emit events when parent particles expire. */
	onDeath?: boolean;
	/** Emit periodic location trail events from active parent particles. */
	onLocation?: boolean;
	/** Minimum impact speed required to emit a collision event. */
	minSpeed?: number;
	/** Frame/particle cadence divisor for location trail events. */
	locationDivisor?: number;
	/** When true, switches the child solver emitter shape to EVENT_BUS. */
	setShape?: boolean;
	/** Number of child particles spawned per consumed event. */
	spawnMultiplier?: number;
	/** Fraction of parent event velocity inherited by child particles. */
	velocityInherit?: number;
}

/** Options for coupling a sparse gas fire/smoke solver to an ember particle solver. */
export interface SparseGasEmberBridgeOptions {
	/** Minimum brick temperature required to emit embers. */
	temperatureThreshold?: number;
	/** Velocity coupling rate toward the 3D gas velocity field. */
	coupleRate?: number;
	/** When true, modulates ember emissive intensity from local gas temperature. */
	heatGlow?: boolean;
	/** When true, switches the solver emitter shape to SPARSE_GAS_HEAT. */
	setShape?: boolean;
}

/** Options for coupling a PBF liquid solver to a secondary splash mist solver. */
export interface PbfSplashBridgeOptions {
	/** Minimum fluid particle speed required to spawn secondary splash mist. */
	speedThreshold?: number;
	/** Maximum neighbor count allowed for surface splash emission. */
	maxNeighbors?: number;
	/** When true, switches the solver emitter shape to PBF_SPLASH. */
	setShape?: boolean;
}

/** Packed Jolt rigid-body SDF collider buffer returned by packJoltRigidBodyColliders. */
export interface PackedJoltColliders {
	/** Packed float32 collider descriptors (16 floats per body). */
	data: Float32Array;
	/** Number of active rigid-body colliders packed in data. */
	count: number;
}

/** Connects an OceanFftSolver to a GpuParticleSolver for breaking-crest sea spray emission. */
export declare function bindOceanSprayEmitter(
	particleSolver: GpuParticleSolver,
	oceanFftSolver: OceanFftSolver,
	options?: OceanSprayBridgeOptions,
): GpuParticleSolver;

/** Creates a GPU importance emitter map bound to an OceanFftSolver and optional local wakes. */
export declare function createOceanImportanceEmitter(
	oceanFftSolver: OceanFftSolver,
	options?: OceanImportanceEmitterOptions,
): GpuImportanceEmitterMap;

/** Binds a GpuImportanceEmitterMap to a GpuParticleSolver. */
export declare function bindImportanceEmitter(
	particleSolver: GpuParticleSolver,
	importanceMap: GpuImportanceEmitterMap | null,
	options?: ImportanceEmitterBindOptions,
): GpuParticleSolver;

/** Connects parent and child particle solvers through a shared GpuParticleEventBus. */
export declare function bindParticleEventBus(
	parentSolver: GpuParticleSolver | null,
	childSolver: GpuParticleSolver | null,
	eventBus: GpuParticleEventBus,
	options?: ParticleEventBusBridgeOptions,
): GpuParticleEventBus;

/** Connects a SparseGasSolver brick atlas to a GpuParticleSolver for ember emission and advection. */
export declare function bindSparseGasEmbers(
	particleSolver: GpuParticleSolver,
	sparseGasSolver: SparseGasSolver,
	options?: SparseGasEmberBridgeOptions,
): GpuParticleSolver;

/** Connects a PbfLiquidSolver particle pool to a GpuParticleSolver for splash mist emission. */
export declare function bindPbfSplashEmitter(
	particleSolver: GpuParticleSolver,
	pbfLiquidSolver: PbfLiquidSolver,
	options?: PbfSplashBridgeOptions,
): GpuParticleSolver;

/** Creates a zero-copy external particle source adapter reading PbfLiquidSolver whitewater particles. */
export declare function createPbfWhitewaterParticleSource(
	pbfLiquidSolver: PbfLiquidSolver,
): ExternalParticleSource;

/** Forwards packed Jolt rigid-body SDF colliders into a GpuParticleSolver. */
export declare function bindJoltParticleColliders(
	particleSolver: GpuParticleSolver,
	packedColliders: PackedJoltColliders | null,
): GpuParticleSolver;
