import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { LiquidMaterialConfig } from '../common/FluidConstants.d.ts';

/** Configuration and state schema for PbfLiquidSolverOptions. */
export interface PbfLiquidSolverOptions {
	/** Named physical parameter preset initializing default simulation constants. */
	preset?: LiquidMaterialConfig;
	/** Maximum allocated GPU particle capacity. */
	maxParticles?: number;
	/** Maximum allocated secondary spray, foam, and bubble particle capacity. */
	maxWhitewater?: number;
	/** Physical collision and rendering radius per liquid particle in meters. */
	particleRadius?: number;
	/** SPH/PBF kernel support radius h in meters. */
	smoothingRadius?: number;
	/** Target incompressible fluid rest density in kg/m^3. */
	restDensity?: number;
	/** Mass assigned to each fluid particle in kilograms. */
	particleMass?: number;
	/** Number of PBF density/lambda constraint projection iterations per substep. */
	solverIterations?: number;
	/** Number of internal CFL-safe physics substeps per frame. */
	substeps?: number;
	/** CFM relaxation epsilon stabilizing PBF Lagrange multipliers. */
	relaxationEps?: number;
	/** Macklin tensile instability coefficient s_corr encouraging droplet cohesion. */
	surfaceTensionK?: number;
	/** XSPH / implicit viscosity smoothing factor. */
	viscosity?: number;
	/** Number of implicit Jacobi viscosity iterations (0 for water/mercury, 2-6 for honey/oil). */
	viscosityIterations?: number;
	/** Akinci et al. (2013) pairwise surface cohesion strength. */
	cohesion?: number;
	/** Vorticity confinement strength preserving small-scale swirls. */
	vorticity?: number;
	/** Per-substep aerodynamic damping factor near 1.0. */
	damping?: number;
	/** Tangential wall/floor contact friction multiplier. */
	wallFriction?: number;
	/** Whether Ihmsen et al. (2012) whitewater spray and bubbles spawn. */
	whitewaterEnabled?: boolean;
	/** World-space gravitational acceleration vector in m/s^2. */
	gravity?: readonly [number, number, number];
	/** Minimum XYZ corner of the liquid containment domain. */
	boundsMin?: readonly [number, number, number];
	/** Maximum XYZ corner of the liquid containment domain. */
	boundsMax?: readonly [number, number, number];
	/** Maximum dynamic rigid-body primitive colliders uploaded per step. */
	maxColliders?: number;
}

/** Atomic GPU fluid component implementing PbfLiquidSolver. */
export declare class PbfLiquidSolver {
	/** Maximum allocated GPU particle capacity. */
	readonly maxParticles: number;
	/** Maximum allocated secondary spray, foam, and bubble particle capacity. */
	readonly maxWhitewater: number;
	/** Physical collision and rendering radius per liquid particle in meters. */
	particleRadius: number;
	/** SPH/PBF kernel support radius h in meters. */
	smoothingRadius: number;
	/** Target incompressible fluid rest density in kg/m^3. */
	restDensity: number;
	/** Mass assigned to each fluid particle in kilograms. */
	particleMass: number;
	/** Number of PBF density/lambda constraint projection iterations per substep. */
	solverIterations: number;
	/** Number of internal CFL-safe physics substeps per frame. */
	substeps: number;
	/** CFM relaxation epsilon stabilizing PBF Lagrange multipliers. */
	relaxationEps: number;
	/** Macklin tensile instability coefficient s_corr encouraging droplet cohesion. */
	surfaceTensionK: number;
	/** XSPH / implicit viscosity smoothing factor. */
	viscosity: number;
	/** Number of implicit Jacobi viscosity iterations (0 for water/mercury, 2-6 for honey/oil). */
	viscosityIterations: number;
	/** Akinci et al. (2013) pairwise surface cohesion strength. */
	cohesion: number;
	/** Vorticity confinement strength preserving small-scale swirls. */
	vorticity: number;
	/** Per-substep aerodynamic damping factor near 1.0. */
	damping: number;
	/** Tangential wall/floor contact friction multiplier. */
	wallFriction: number;
	/** Whether Ihmsen et al. (2012) whitewater spray and bubbles spawn. */
	whitewaterEnabled: boolean;
	/** World-space gravitational acceleration vector in m/s^2. */
	gravity: [number, number, number];
	/** Minimum XYZ corner of the liquid containment domain. */
	boundsMin: [number, number, number];
	/** Maximum XYZ corner of the liquid containment domain. */
	boundsMax: [number, number, number];
	/** Maximum dynamic rigid-body primitive colliders uploaded per step. */
	readonly maxColliders: number;
	/** Current active simulated liquid particle count. */
	particleCount: number;
	/** Current active rigid-body collider count. */
	colliderCount: number;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Bindless StructuredBuffer storing particle XYZ positions and speed factor. */
	readonly positionsBuffer: BufferResource | null;
	/** Bindless StructuredBuffer storing particle XYZ velocities and neighbor counts. */
	readonly velocitiesBuffer: BufferResource | null;
	/** Bindless StructuredBuffer storing secondary spray/foam particle state. */
	readonly whitewaterBuffer: BufferResource | null;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: PbfLiquidSolverOptions );
	/** Populates a packed 3D grid of liquid particles inside the given box corners. */
	seedBox(
		minCorner: readonly [number, number, number],
		maxCorner: readonly [number, number, number],
		initialVelocity?: readonly [number, number, number],
		spacing?: number,
	): number;
	/** Applies physical dynamics parameters from a LiquidMaterialConfig preset. */
	applyPreset( preset: LiquidMaterialConfig ): this;
	/** Uploads packed sphere/box rigid-body SDF colliders for particle collision. */
	setColliders( packedData: Float32Array, count: number ): this;
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Records one GPU compute simulation step onto the command encoder. */
	step( encoder: BinaryCommandEncoder, dt?: number ): boolean;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose( renderer?: NativeRenderer | null ): void;
}
