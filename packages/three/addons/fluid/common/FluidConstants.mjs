/**
 * Shared physical presets, enumerations, and math helpers for Casimir atomic fluid modules.
 * Ocean presets follow the Beaufort wind scale and NVIDIA WaveWorks 2.2 (MIT) spectral parameters.
 */

/**
 * Enumeration of supported fluid simulation domains.
 * @type {typeof import('./FluidConstants.d.ts').FluidKind}
 */
export const FluidKind = Object.freeze( {
	OCEAN: 'ocean',
	LIQUID: 'liquid',
	GAS: 'gas',
} );

/**
 * Beaufort scale wind-sea presets mapped to WaveWorks dual-JONSWAP parameters.
 * Wind speed is in m/s at 10 m elevation; fetch is wind distance in meters.
 * @type {typeof import('./FluidConstants.d.ts').BeaufortPreset}
 */
export const BeaufortPreset = Object.freeze( {
	CALM: Object.freeze( {
		beaufort: 1,
		windSpeed: 1.5,
		fetch: 10000.0,
		peaking: 2.5,
		windDependency: 0.7,
		choppiness: 0.6,
		swellWindSpeed: 3.0,
		swellScale: 0.25,
		foamThreshold: 0.65,
		foamGeneration: 0.08,
		foamDissipation: 0.96,
	} ),
	BREEZE: Object.freeze( {
		beaufort: 3,
		windSpeed: 5.0,
		fetch: 30000.0,
		peaking: 3.3,
		windDependency: 0.85,
		choppiness: 1.05,
		swellWindSpeed: 6.5,
		swellScale: 0.35,
		foamThreshold: 0.55,
		foamGeneration: 0.16,
		foamDissipation: 0.95,
	} ),
	MODERATE: Object.freeze( {
		beaufort: 5,
		windSpeed: 9.5,
		fetch: 80000.0,
		peaking: 3.3,
		windDependency: 0.9,
		choppiness: 1.25,
		swellWindSpeed: 11.0,
		swellScale: 0.4,
		foamThreshold: 0.48,
		foamGeneration: 0.24,
		foamDissipation: 0.94,
	} ),
	ROUGH: Object.freeze( {
		beaufort: 7,
		windSpeed: 15.5,
		fetch: 160000.0,
		peaking: 3.5,
		windDependency: 0.92,
		choppiness: 1.05,
		swellWindSpeed: 16.0,
		swellScale: 0.42,
		foamThreshold: 0.52,
		foamGeneration: 0.22,
		foamDissipation: 0.92,
	} ),
	STORM: Object.freeze( {
		beaufort: 10,
		windSpeed: 24.0,
		fetch: 300000.0,
		peaking: 3.8,
		windDependency: 0.95,
		choppiness: 1.15,
		swellWindSpeed: 22.0,
		swellScale: 0.48,
		foamThreshold: 0.45,
		foamGeneration: 0.30,
		foamDissipation: 0.91,
	} ),
} );

/**
 * Physical optical presets for 3D particle liquid rendering (Beer-Lambert absorption in m^-1).
 * @type {typeof import('./FluidConstants.d.ts').LiquidMaterialPreset}
 */
export const LiquidMaterialPreset = Object.freeze( {
	WATER: Object.freeze( {
		absorption: [ 0.42, 0.11, 0.04 ],
		scatterColor: [ 0.02, 0.14, 0.18 ],
		ior: 1.333,
		roughness: 0.03,
		viscosity: 0.025,
		surfaceTension: 0.0001,
		restDensity: 1000.0,
	} ),
	TROPICAL: Object.freeze( {
		absorption: [ 0.35, 0.06, 0.05 ],
		scatterColor: [ 0.03, 0.28, 0.26 ],
		ior: 1.333,
		roughness: 0.025,
		viscosity: 0.02,
		surfaceTension: 0.0001,
		restDensity: 1000.0,
	} ),
	HONEY: Object.freeze( {
		absorption: [ 0.18, 0.65, 2.2 ],
		scatterColor: [ 0.42, 0.22, 0.02 ],
		ior: 1.49,
		roughness: 0.08,
		viscosity: 0.18,
		surfaceTension: 0.0002,
		restDensity: 1420.0,
	} ),
	MILK: Object.freeze( {
		absorption: [ 0.06, 0.07, 0.1 ],
		scatterColor: [ 0.92, 0.91, 0.87 ],
		ior: 1.35,
		roughness: 0.15,
		viscosity: 0.045,
		surfaceTension: 0.00012,
		restDensity: 1030.0,
	} ),
	OIL: Object.freeze( {
		absorption: [ 2.6, 2.8, 3.1 ],
		scatterColor: [ 0.03, 0.025, 0.02 ],
		ior: 1.47,
		roughness: 0.04,
		viscosity: 0.09,
		surfaceTension: 0.00015,
		restDensity: 880.0,
	} ),
} );

/**
 * NVIDIA Flow-inspired combustion & smoke presets for SparseGasSolver.
 * @type {typeof import('./FluidConstants.d.ts').GasPreset}
 */
export const GasPreset = Object.freeze( {
	CAMPFIRE: Object.freeze( {
		buoyancyPerTemp: 2.2,
		coolingRate: 1.45,
		smokeFade: 0.45,
		fuelFade: 0.3,
		ignitionTemp: 0.4,
		burnPerTemp: 3.5,
		fuelPerBurn: 0.85,
		tempPerBurn: 4.5,
		smokePerBurn: 0.65,
		divergencePerBurn: 1.8,
		vorticityStrength: 2.2,
		temperatureScale: 2400.0,
		emissionScale: 8.0,
		smokeAlbedo: [ 0.24, 0.23, 0.22 ],
		extinctionScale: 2.4,
	} ),
	STEAM: Object.freeze( {
		buoyancyPerTemp: 1.1,
		coolingRate: 0.8,
		smokeFade: 0.55,
		fuelFade: 1.0,
		ignitionTemp: 99.0,
		burnPerTemp: 0.0,
		fuelPerBurn: 0.0,
		tempPerBurn: 0.0,
		smokePerBurn: 0.0,
		divergencePerBurn: 0.0,
		vorticityStrength: 1.4,
		temperatureScale: 350.0,
		emissionScale: 0.0,
		smokeAlbedo: [ 0.86, 0.89, 0.92 ],
		extinctionScale: 1.6,
	} ),
	EXPLOSION: Object.freeze( {
		buoyancyPerTemp: 3.6,
		coolingRate: 1.8,
		smokeFade: 0.25,
		fuelFade: 0.15,
		ignitionTemp: 0.25,
		burnPerTemp: 6.0,
		fuelPerBurn: 1.1,
		tempPerBurn: 6.5,
		smokePerBurn: 1.35,
		divergencePerBurn: 4.2,
		vorticityStrength: 4.0,
		temperatureScale: 3200.0,
		emissionScale: 16.0,
		smokeAlbedo: [ 0.12, 0.11, 0.1 ],
		extinctionScale: 3.8,
	} ),
} );

/**
 * Default WaveWorks 4-cascade spatial domain lengths in meters (`[250, 50, 10, 2]`).
 * @type {readonly [number, number, number, number]}
 */
export const DEFAULT_OCEAN_CASCADE_SCALES = Object.freeze( [ 250.0, 50.0, 10.0, 2.0 ] );

/**
 * Splits a simulation timestamp in seconds into (hi, lo) float32 parts folded by 2*PI
 * so GPU phase evolution keeps double-like accuracy using pure float32 operations.
 * @param {number} seconds - Simulation time in seconds.
 * @returns {[number, number]} Two-part float32 timestamp `[timeHi, timeLo]`.
 */
export function splitFloat32Time( seconds ) {

	const t = Number.isFinite( seconds ) ? seconds : 0;
	const hi = Math.fround( t );
	const lo = Math.fround( t - hi );
	return [ hi, lo ];

}

const _f32Scratch = new Float32Array( 1 );
const _u32Scratch = new Uint32Array( _f32Scratch.buffer );

/**
 * Reinterprets a JS number as a 32-bit IEEE-754 unsigned integer word for root constants.
 * @param {number} value - Float value.
 * @returns {number} Unsigned 32-bit bit pattern.
 */
export function floatToU32( value ) {

	_f32Scratch[ 0 ] = Number( value ) || 0;
	return _u32Scratch[ 0 ];

}
