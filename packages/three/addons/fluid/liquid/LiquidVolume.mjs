import { Object3D } from '../../../src/upstream/core/Object3D.mjs';
import { LiquidMaterialPreset } from '../common/FluidConstants.mjs';

/**
 * Optional lightweight `Object3D` parameter carrier for a 3D particle liquid domain (`isMesh = false`).
 */
export class LiquidVolume extends Object3D {

	/**
	 * Creates a LiquidVolume node.
	 * @param {import('./LiquidVolume.d.ts').LiquidVolumeOptions} [options] - Domain bounds and material preset.
	 */
	constructor( options = {} ) {

		super();
		this.isLiquidVolume = true;
		this.type = 'LiquidVolume';
		this.name = options.name || 'LiquidVolume';
		this.boundsMin = Array.isArray( options.boundsMin ) ? options.boundsMin.slice( 0, 3 ) : [ - 4, 0, - 4 ];
		this.boundsMax = Array.isArray( options.boundsMax ) ? options.boundsMax.slice( 0, 3 ) : [ 4, 8, 4 ];
		this.preset = options.preset || LiquidMaterialPreset.WATER;

	}

}
