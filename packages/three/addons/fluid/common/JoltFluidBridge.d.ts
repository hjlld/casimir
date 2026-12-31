import type { Object3D } from '../../../index.d.ts';
import type { PhysicsWorld } from '../../physics/PhysicsWorld.d.ts';

/** Configuration and state schema for BuoyancyForceOptions. */
export interface BuoyancyForceOptions {
	/** Liquid mass density in kg/m^3 (1025 for seawater). */
	fluidDensity?: number;
	/** World-space gravitational acceleration vector in m/s^2. */
	gravity?: number;
	/** Total submerged buoyancy volume of the rigid body in m^3. */
	displacedVolume?: number;
	/** Depth in meters at which a hull sample reaches full buoyancy. */
	maxSubmersionDepth?: number;
	/** Hydrodynamic linear drag damping coefficient. */
	linearDrag?: number;
	/** Hydrodynamic angular drag damping coefficient. */
	angularDrag?: number;
	/** Reference mean ocean plane elevation along world Y in meters. */
	seaLevel?: number;
	/** Simulation step delta time in seconds used for finite-difference hydrodynamic drag. */
	dt?: number;
}

/** Configuration and state schema for BuoyancyForceResult. */
export interface BuoyancyForceResult {
	/** Number of hull sample points currently below the water surface. */
	submergedCount: number;
	/** Net buoyancy and drag force vector applied in Newtons. */
	totalForce: [number, number, number];
	/** Net buoyancy and drag torque vector applied in N*m. */
	totalTorque: [number, number, number];
}

/** Configuration and state schema for WakeDisturbance. */
export interface WakeDisturbance {
	/** World-space X coordinate in meters. */
	x: number;
	/** World-space Z coordinate in meters. */
	z: number;
	/** Spherical influence radius in meters. */
	radius: number;
	/** Impulse magnitude injected into the local wave field. */
	strength: number;
	/** Motion velocity X component for directional Kelvin wake synthesis. */
	vx: number;
	/** Motion velocity Z component for directional Kelvin wake synthesis. */
	vz: number;
}

/** Predicate deciding whether a PhysicsWorld body entry is packed as a fluid collider. */
export type ColliderFilterFn = ( entry: Record<string, unknown> ) => boolean;

/** Packed GPU collider upload buffer (16 floats per sphere/box rigid body). */
export interface PackedColliderBuffer {
	/** Number of active colliders packed into `data`. */
	count: number;
	/** Tightly packed Float32Array payload (16 floats per collider). */
	data: Float32Array;
}

/**
 * Pure atomic helper that transforms local hull sample points into world space
 * for submission to `BuoyancySampler.sample(...)`.
 */
export declare function buildBuoyancyQueryPoints(
	object3d: Object3D,
	localPoints: readonly ( readonly [number, number, number] )[],
	outBuffer?: Float32Array | null,
): Float32Array;

/**
 * Pure, non-invasive buoyancy force and torque applicator for Jolt `PhysicsWorld` bodies.
 */
export declare function applyBuoyancyForces(
	physicsWorld: PhysicsWorld,
	bodyEntry: Record<string, unknown>,
	localPoints: readonly ( readonly [number, number, number] )[],
	sampledDisplacements: Float32Array | null,
	options?: BuoyancyForceOptions,
): BuoyancyForceResult;

/**
 * Pure helper extracting LocalWave wake disturbances from moving Jolt rigid bodies near sea level.
 */
export declare function extractJoltWakeDisturbances(
	physicsWorld: PhysicsWorld,
	trackedBodies: readonly Record<string, unknown>[],
	seaLevel?: number,
): WakeDisturbance[];

/**
 * Packs rigid-body primitive colliders (Sphere / Box) into a tightly packed Float32Array
 * shared by `PbfLiquidSolver` and `SparseGasSolver`.
 */
export declare function packJoltRigidBodyColliders(
	physicsWorld: PhysicsWorld,
	filterFn?: ColliderFilterFn | null,
	maxColliders?: number,
): PackedColliderBuffer;
