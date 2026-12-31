import type { Object3D } from '../../../index.d.ts';
import type { GasSimulationPreset } from '../common/FluidConstants.d.ts';

/** Configuration and state schema for GasVolumeOptions. */
export interface GasVolumeOptions {
	/** Human-readable diagnostic pass or node name. */
	name?: string;
	/** Named physical parameter preset initializing default simulation constants. */
	preset?: GasSimulationPreset;
	/** World-space side length of one gas simulation voxel in meters. */
	voxelSize?: number;
}

/** Atomic GPU fluid component implementing GasVolume. */
export declare class GasVolume extends Object3D {
	/** Runtime type guard identifying a GasVolume parameter carrier. */
	readonly isGasVolume: true;
	/** Named physical parameter preset initializing default simulation constants. */
	preset: GasSimulationPreset;
	/** World-space side length of one gas simulation voxel in meters. */
	voxelSize: number;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: GasVolumeOptions );
}
