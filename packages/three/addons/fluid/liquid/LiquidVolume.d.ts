import type { Object3D } from '../../../index.d.ts';
import type { LiquidMaterialConfig } from '../common/FluidConstants.d.ts';

/** Configuration and state schema for LiquidVolumeOptions. */
export interface LiquidVolumeOptions {
	/** Human-readable diagnostic pass or node name. */
	name?: string;
	/** Minimum XYZ corner of the liquid containment domain. */
	boundsMin?: readonly [number, number, number];
	/** Maximum XYZ corner of the liquid containment domain. */
	boundsMax?: readonly [number, number, number];
	/** Named physical parameter preset initializing default simulation constants. */
	preset?: LiquidMaterialConfig;
}

/** Atomic GPU fluid component implementing LiquidVolume. */
export declare class LiquidVolume extends Object3D {
	/** Runtime type guard identifying a LiquidVolume parameter carrier. */
	readonly isLiquidVolume: true;
	/** Minimum XYZ corner of the liquid containment domain. */
	boundsMin: [number, number, number];
	/** Maximum XYZ corner of the liquid containment domain. */
	boundsMax: [number, number, number];
	/** Named physical parameter preset initializing default simulation constants. */
	preset: LiquidMaterialConfig;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: LiquidVolumeOptions );
}
