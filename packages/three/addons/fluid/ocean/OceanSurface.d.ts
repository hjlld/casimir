import type { Object3D } from '../../../index.d.ts';
import type { OceanSpectrumPreset } from '../common/FluidConstants.d.ts';

/** Configuration and state schema for OceanSurfaceOptions. */
export interface OceanSurfaceOptions {
	/** Human-readable diagnostic pass or node name. */
	name?: string;
	/** Named physical parameter preset initializing default simulation constants. */
	preset?: OceanSpectrumPreset;
	/** Reference mean ocean plane elevation along world Y in meters. */
	seaLevel?: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection?: readonly [number, number, number];
	/** Linear RGB solar irradiance tint. */
	sunColor?: readonly [number, number, number];
	/** Direct sunlight intensity multiplier. */
	sunIntensity?: number;
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption?: readonly [number, number, number];
	/** Deep-water diffuse body scatter color in linear RGB. */
	waterBodyReflectance?: readonly [number, number, number];
	/** Linear RGB backlit wave-crest subsurface transmittance. */
	waterCrestTransmittance?: readonly [number, number, number];
	/** Intensity scale for backlit thin-crest subsurface scattering. */
	subsurfaceStrength?: number;
	/** Water column depth in meters within which shoreline contact foam appears. */
	shorelineFoamDistance?: number;
	/** Screen-space UV perturbation magnitude for refracted underwater geometry. */
	refractionScale?: number;
	/** Index of refraction of the fluid medium (1.333 for water). */
	ior?: number;
}

/** Atomic GPU fluid component implementing OceanSurface. */
export declare class OceanSurface extends Object3D {
	/** Runtime type guard identifying an OceanSurface parameter carrier. */
	readonly isOceanSurface: true;
	/** Reference mean ocean plane elevation along world Y in meters. */
	seaLevel: number;
	/** Normalized world-space direction vector pointing toward the sun. */
	sunDirection: [number, number, number];
	/** Linear RGB solar irradiance tint. */
	sunColor: [number, number, number];
	/** Direct sunlight intensity multiplier. */
	sunIntensity: number;
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	absorption: [number, number, number];
	/** Deep-water diffuse body scatter color in linear RGB. */
	waterBodyReflectance: [number, number, number];
	/** Linear RGB backlit wave-crest subsurface transmittance. */
	waterCrestTransmittance: [number, number, number];
	/** Intensity scale for backlit thin-crest subsurface scattering. */
	subsurfaceStrength: number;
	/** Water column depth in meters within which shoreline contact foam appears. */
	shorelineFoamDistance: number;
	/** Screen-space UV perturbation magnitude for refracted underwater geometry. */
	refractionScale: number;
	/** Index of refraction of the fluid medium (1.333 for water). */
	ior: number;
	/** Named physical parameter preset initializing default simulation constants. */
	preset: OceanSpectrumPreset;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( options?: OceanSurfaceOptions );
}
