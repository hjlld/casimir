import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { GasSimulationPreset } from '../common/FluidConstants.d.ts';

/** Configuration and state schema for GasEmitterDesc. */
export interface GasEmitterDesc {
	/** World-space XYZ center of the emitter volume. */
	position: readonly [number, number, number];
	/** Spherical influence radius in meters. */
	radius?: number;
	/** Injected normalized temperature in [0, 1]. */
	temperature?: number;
	/** Injected fuel concentration driving combustion. */
	fuel?: number;
	/** Injected smoke density concentration. */
	smoke?: number;
	/** Rate at which emitter blends target state into overlapping voxels. */
	coupleRate?: number;
	/** Directional XYZ velocity imparted by the emitter in m/s. */
	velocity?: readonly [number, number, number];
	/** Outward spherical impulse velocity for explosion pulses in m/s. */
	radialSpeed?: number;
}

/** Configuration and state schema for SparseGasSolverOptions. */
export interface SparseGasSolverOptions {
	/** Named physical parameter preset initializing default simulation constants. */
	preset?: GasSimulationPreset;
	/** Number of 16^3 sparse bricks along X, Y, and Z in the physical Texture3D atlas. */
	atlasBricks?: readonly [number, number, number];
	/** World-space side length of one gas simulation voxel in meters. */
	voxelSize?: number;
	/** World-space minimum origin of virtual brick coordinate (0, 0, 0). */
	origin?: readonly [number, number, number];
	/** Minimum active virtual brick coordinate along X, Y, and Z. */
	virtualMin?: readonly [number, number, number];
	/** Maximum active virtual brick coordinate along X, Y, and Z. */
	virtualMax?: readonly [number, number, number];
	/** World-space gravitational acceleration vector in m/s^2. */
	gravity?: readonly [number, number, number];
	/** Thermal upward buoyancy force scaling per unit normalized temperature. */
	buoyancyPerTemp?: number;
	/** Smoke-weight buoyancy force scaling per unit smoke density. */
	buoyancyPerSmoke?: number;
	/** Exponential temperature cooling rate per second. */
	coolingRate?: number;
	/** Normalized temperature threshold required to ignite fuel. */
	ignitionTemp?: number;
	/** Combustion reaction rate proportional to excess temperature above ignition. */
	burnPerTemp?: number;
	/** Upper combustion limit relative to locally available fuel. */
	burnPerFuel?: number;
	/** Fuel consumed per unit combustion reaction. */
	fuelPerBurn?: number;
	/** Heat generated per unit combustion reaction. */
	tempPerBurn?: number;
	/** Soot and smoke density generated per unit combustion reaction. */
	smokePerBurn?: number;
	/** Volume expansion divergence injected per unit combustion (explosion thrust). */
	divergencePerBurn?: number;
	/** Exponential smoke dissipation rate per second. */
	smokeFade?: number;
	/** Exponential unburned fuel dissipation rate per second. */
	fuelFade?: number;
	/** Curl-based vorticity confinement force preserving turbulent smoke plumes. */
	vorticityStrength?: number;
	/** Second-order MacCormack advection correction weight in [0, 1]. */
	macCormackBlend?: number;
	/** Number of 6-neighbor Jacobi Poisson pressure iterations per step. */
	pressureIterations?: number;
	/** Maximum simultaneous gas emitters uploaded per step. */
	maxEmitters?: number;
	/** Fixed simulation substep in seconds for frame-rate and resolution invariant flame dynamics (default 1/120; set 0 to use raw frame dt). */
	fixedTimeStep?: number;
	/** Maximum fixed substeps executed per rendered frame (default 4). */
	maxSubsteps?: number;
}

/** Atomic GPU fluid component implementing SparseGasSolver. */
export declare class SparseGasSolver {
	/** Number of 16^3 sparse bricks along X, Y, and Z in the physical Texture3D atlas. */
	readonly atlasBricks: [number, number, number];
	/** Total physical 16^3 brick capacity of the Texture3D atlas. */
	readonly maxBricks: number;
	/** Physical Texture3D atlas dimensions including 1-voxel neighbor halos (18^3 stride). */
	readonly atlasTexelDims: [number, number, number];
	/** World-space side length of one gas simulation voxel in meters. */
	voxelSize: number;
	/** World-space minimum origin of virtual brick coordinate (0, 0, 0). */
	origin: [number, number, number];
	/** Minimum active virtual brick coordinate along X, Y, and Z. */
	virtualMin: [number, number, number];
	/** Maximum active virtual brick coordinate along X, Y, and Z. */
	virtualMax: [number, number, number];
	/** World-space gravitational acceleration vector in m/s^2. */
	gravity: [number, number, number];
	/** Thermal upward buoyancy force scaling per unit normalized temperature. */
	buoyancyPerTemp: number;
	/** Smoke-weight buoyancy force scaling per unit smoke density. */
	buoyancyPerSmoke: number;
	/** Exponential temperature cooling rate per second. */
	coolingRate: number;
	/** Normalized temperature threshold required to ignite fuel. */
	ignitionTemp: number;
	/** Combustion reaction rate proportional to excess temperature above ignition. */
	burnPerTemp: number;
	/** Upper combustion limit relative to locally available fuel. */
	burnPerFuel: number;
	/** Fuel consumed per unit combustion reaction. */
	fuelPerBurn: number;
	/** Heat generated per unit combustion reaction. */
	tempPerBurn: number;
	/** Soot and smoke density generated per unit combustion reaction. */
	smokePerBurn: number;
	/** Volume expansion divergence injected per unit combustion (explosion thrust). */
	divergencePerBurn: number;
	/** Exponential smoke dissipation rate per second. */
	smokeFade: number;
	/** Exponential unburned fuel dissipation rate per second. */
	fuelFade: number;
	/** Curl-based vorticity confinement force preserving turbulent smoke plumes. */
	vorticityStrength: number;
	/** Second-order MacCormack advection correction weight in [0, 1]. */
	macCormackBlend: number;
	/** Number of 6-neighbor Jacobi Poisson pressure iterations per step. */
	pressureIterations: number;
	/** Maximum simultaneous gas emitters uploaded per step. */
	readonly maxEmitters: number;
	/** Fixed simulation substep in seconds for frame-rate and resolution invariant flame dynamics (default 1/120; set 0 to use raw frame dt). */
	fixedTimeStep: number;
	/** Maximum fixed substeps executed per rendered frame (default 4). */
	maxSubsteps: number;
	/** Accumulated ocean simulation clock in seconds. */
	elapsedTime: number;
	/** Whether GPU shaders and pipeline state objects have finished compiling. */
	compiled: boolean;
	/** Bindless Texture3D brick atlas storing (temperature, fuel, burn, smoke). */
	readonly densityTexture3D: TextureResource | null;
	/** Bindless Texture3D brick atlas storing (vx, vy, vz, burnDivergence). */
	readonly velocityTexture3D: TextureResource | null;
	/** Bindless GPU spatial-hash table mapping virtual brick coords to physical brick IDs. */
	readonly indirectionBuffer: BufferResource | null;
	/** Bindless list of currently allocated sparse bricks. */
	readonly activeBricksBuffer: BufferResource | null;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: SparseGasSolverOptions );
	/** Replaces the active gas emitter descriptors for upcoming simulation steps. */
	setEmitters( emitters?: readonly GasEmitterDesc[] ): this;
	/** Compiles SM 6.6 GPU shaders, pipelines, and allocates device resources. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Records one GPU compute simulation step onto the command encoder. */
	step( encoder: BinaryCommandEncoder, dt?: number ): boolean;
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose( renderer?: NativeRenderer | null ): void;
}
