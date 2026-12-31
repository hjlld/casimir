/** Public member `FluidKind` of the Casimir atomic fluid API. */
export declare const FluidKind: Readonly<{
	OCEAN: 'ocean';
	LIQUID: 'liquid';
	GAS: 'gas';
}>;

/** Configuration and state schema for OceanSpectrumPreset. */
export interface OceanSpectrumPreset {
	/** Standard Beaufort wind-force scale index (0 to 12). */
	readonly beaufort: number;
	/** Surface wind velocity in meters per second at 10 m altitude. */
	readonly windSpeed: number;
	/** Open-water wind fetch distance in meters governing JONSWAP peak frequency. */
	readonly fetch: number;
	/** JONSWAP spectral peak enhancement exponent (gamma). */
	readonly peaking: number;
	/** Directional spreading blend between isotropic waves and Donelan-Banner alignment. */
	readonly windDependency: number;
	/** Horizontal trochoidal wave crest displacement multiplier. */
	readonly choppiness: number;
	/** Secondary swell wind speed in meters per second. */
	readonly swellWindSpeed: number;
	/** Swell spectrum linear amplitude weight. */
	readonly swellScale: number;
	/** Jacobian folding threshold where crest whitecap foam begins generating. */
	readonly foamThreshold: number;
	/** Rate at which breaking wave crests inject persistent surface foam. */
	readonly foamGeneration: number;
	/** Exponential decay factor controlling foam persistence. */
	readonly foamDissipation: number;
}

/** Public member `BeaufortPreset` of the Casimir atomic fluid API. */
export declare const BeaufortPreset: Readonly<{
	CALM: OceanSpectrumPreset;
	BREEZE: OceanSpectrumPreset;
	MODERATE: OceanSpectrumPreset;
	ROUGH: OceanSpectrumPreset;
	STORM: OceanSpectrumPreset;
}>;

/** Configuration and state schema for LiquidMaterialConfig. */
export interface LiquidMaterialConfig {
	/** Beer-Lambert exponential RGB light absorption coefficients per meter. */
	readonly absorption: readonly [number, number, number];
	/** Linear RGB deep-liquid internal scattering color. */
	readonly scatterColor: readonly [number, number, number];
	/** Index of refraction of the fluid medium (1.333 for water). */
	readonly ior: number;
	/** Microfacet specular roughness of the reconstructed liquid surface. */
	readonly roughness: number;
	/** XSPH / implicit viscosity smoothing strength. */
	readonly viscosity: number;
	/** Number of implicit Jacobi viscosity relaxation iterations (0 for inviscid water/mercury, 2-6 for honey/oil). */
	readonly viscosityIterations?: number;
	/** Surface tension tensile coefficient s_corr. */
	readonly surfaceTension: number;
	/** Akinci et al. (2013) pairwise surface cohesion strength (low for water, extreme for mercury). */
	readonly cohesion?: number;
	/** Per-substep aerodynamic damping multiplier near 1.0 so gravity remains physically accurate. */
	readonly airDamping?: number;
	/** Tangential wall/floor contact friction multiplier (high slip for mercury, sticky for honey). */
	readonly wallFriction?: number;
	/** Whether Ihmsen et al. (2012) whitewater spray and bubbles spawn for this fluid. */
	readonly whitewaterEnabled?: boolean;
	/** Target incompressible fluid rest density in kg/m^3. */
	readonly restDensity: number;
}

/** Public member `LiquidMaterialPreset` of the Casimir atomic fluid API. */
export declare const LiquidMaterialPreset: Readonly<{
	WATER: LiquidMaterialConfig;
	TROPICAL: LiquidMaterialConfig;
	HONEY: LiquidMaterialConfig;
	MERCURY: LiquidMaterialConfig;
	MILK: LiquidMaterialConfig;
	OIL: LiquidMaterialConfig;
}>;

/** Configuration and state schema for GasSimulationPreset. */
export interface GasSimulationPreset {
	/** Thermal upward buoyancy force scaling per unit normalized temperature. */
	readonly buoyancyPerTemp: number;
	/** Exponential temperature cooling rate per second. */
	readonly coolingRate: number;
	/** Exponential smoke dissipation rate per second. */
	readonly smokeFade: number;
	/** Exponential unburned fuel dissipation rate per second. */
	readonly fuelFade: number;
	/** Normalized temperature threshold required to ignite fuel. */
	readonly ignitionTemp: number;
	/** Combustion reaction rate proportional to excess temperature above ignition. */
	readonly burnPerTemp: number;
	/** Fuel consumed per unit combustion reaction. */
	readonly fuelPerBurn: number;
	/** Heat generated per unit combustion reaction. */
	readonly tempPerBurn: number;
	/** Soot and smoke density generated per unit combustion reaction. */
	readonly smokePerBurn: number;
	/** Volume expansion divergence injected per unit combustion (explosion thrust). */
	readonly divergencePerBurn: number;
	/** Curl-based vorticity confinement force preserving turbulent smoke plumes. */
	readonly vorticityStrength: number;
	/** Peak physical Kelvin temperature mapped to normalized temperature 1.0. */
	readonly temperatureScale: number;
	/** Intensity multiplier for Planck blackbody fire emission. */
	readonly emissionScale: number;
	/** Linear RGB single-scattering smoke albedo. */
	readonly smokeAlbedo: readonly [number, number, number];
	/** Optical extinction coefficient scaling smoke opacity. */
	readonly extinctionScale: number;
}

/** Public member `GasPreset` of the Casimir atomic fluid API. */
export declare const GasPreset: Readonly<{
	CAMPFIRE: GasSimulationPreset;
	STEAM: GasSimulationPreset;
	EXPLOSION: GasSimulationPreset;
}>;

/** Public member `DEFAULT_OCEAN_CASCADE_SCALES` of the Casimir atomic fluid API. */
export declare const DEFAULT_OCEAN_CASCADE_SCALES: readonly [number, number, number, number];

/** Utility function implementing splitFloat32Time for Casimir fluid simulation. */
export declare function splitFloat32Time( seconds: number ): [number, number];
/** Utility function implementing floatToU32 for Casimir fluid simulation. */
export declare function floatToU32( value: number ): number;
