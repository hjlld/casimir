import { Object3D } from '../../../src/upstream/core/Object3D.mjs';
import { BeaufortPreset } from '../common/FluidConstants.mjs';

/**
 * Optional, lightweight Three.js `Object3D` parameter carrier for an ocean surface.
 * Intentionally NOT a `Mesh` (`isMesh = false`, no `geometry`) so `NativeRenderer`'s
 * `GpuSceneBatcher`, `RasterGBufferPipeline`, `SinglePassMrt`, and TLAS sync ignore it completely.
 */
export class OceanSurface extends Object3D {

	/**
	 * Creates an OceanSurface descriptor node.
	 * @param {import('./OceanSurface.d.ts').OceanSurfaceOptions} [options] - Optical and spectral configuration.
	 */
	constructor( options = {} ) {

		super();
		this.isOceanSurface = true;
		this.type = 'OceanSurface';
		this.name = options.name || 'OceanSurface';

		const preset = options.preset || BeaufortPreset.MODERATE;
		this.seaLevel = Number( options.seaLevel ?? 0.0 );
		this.sunDirection = Array.isArray( options.sunDirection ) ? options.sunDirection.slice( 0, 3 ) : [ 0.45, 0.55, 0.7 ];
		this.sunColor = Array.isArray( options.sunColor ) ? options.sunColor.slice( 0, 3 ) : [ 1.0, 0.96, 0.88 ];
		this.sunIntensity = Number( options.sunIntensity ?? 4.5 );
		this.absorption = Array.isArray( options.absorption ) ? options.absorption.slice( 0, 3 ) : [ 0.38, 0.10, 0.045 ];
		this.waterBodyReflectance = Array.isArray( options.waterBodyReflectance ) ? options.waterBodyReflectance.slice( 0, 3 ) : [ 0.008, 0.032, 0.052 ];
		this.waterCrestTransmittance = Array.isArray( options.waterCrestTransmittance ) ? options.waterCrestTransmittance.slice( 0, 3 ) : [ 0.04, 0.32, 0.36 ];
		this.subsurfaceStrength = Number( options.subsurfaceStrength ?? 0.65 );
		this.shorelineFoamDistance = Number( options.shorelineFoamDistance ?? 1.4 );
		this.refractionScale = Number( options.refractionScale ?? 0.035 );
		this.ior = Number( options.ior ?? 1.333 );
		this.preset = preset;

	}

}
