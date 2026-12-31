import { Object3D } from '../../../src/upstream/core/Object3D.mjs';
import { GasPreset } from '../common/FluidConstants.mjs';

/**
 * Optional lightweight `Object3D` parameter carrier for a volumetric gas domain (`isMesh = false`).
 */
export class GasVolume extends Object3D {

	/**
	 * Creates a GasVolume node.
	 * @param {import('./GasVolume.d.ts').GasVolumeOptions} [options] - Preset and bounds options.
	 */
	constructor( options = {} ) {

		super();
		this.isGasVolume = true;
		this.type = 'GasVolume';
		this.name = options.name || 'GasVolume';
		this.preset = options.preset || GasPreset.CAMPFIRE;
		this.voxelSize = Math.max( 0.02, Number( options.voxelSize ?? 0.12 ) );

	}

}
