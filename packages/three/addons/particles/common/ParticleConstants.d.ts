export declare const ParticleEmitterShape: Readonly<{
	POINT: 0;
	SPHERE: 1;
	BOX: 2;
	CONE: 3;
	MESH_SURFACE: 4;
	OCEAN_FOAM: 5;
	SPARSE_GAS_HEAT: 6;
	PBF_SPLASH: 7;
	IMPORTANCE_MAP: 8;
	EVENT_BUS: 9;
}>;

export declare const ParticleForceFlags: Readonly<{
	NONE: 0;
	GRAVITY: 1;
	DRAG: 2;
	WIND: 4;
	CURL_NOISE: 8;
	VORTEX: 16;
	ATTRACTOR: 32;
	SPARSE_GAS_VELOCITY: 64;
	DENSE_VELOCITY_3D: 128;
	DEPTH_COLLISION: 256;
	JOLT_SDF_COLLISION: 512;
	GROUND_PLANE: 1024;
	KILL_ON_COLLISION: 2048;
	SPARSE_GAS_HEAT_GLOW: 4096;
	RAYQUERY_COLLISION: 8192;
	EMIT_COLLISION_EVENTS: 16384;
	EMIT_DEATH_EVENTS: 32768;
	EMIT_LOCATION_EVENTS: 65536;
	SUBFRAME_INTERPOLATION: 131072;
}>;

export declare const ParticleEventType: Readonly<{
	NONE: 0;
	COLLISION: 1;
	DEATH: 2;
	LOCATION: 3;
}>;

export declare const ParticleBlendMode: Readonly<{
	PREMULTIPLIED: 'premultiplied';
	ALPHA: 'alpha';
	ADDITIVE: 'additive';
}>;

export declare const ParticleLightingMode: Readonly<{
	UNLIT: 0;
	HEMISPHERE_HG: 1;
	SIX_WAY_LIGHTMAP: 2;
	WATER_MIE: 3;
}>;

export declare const ParticleOrientation: Readonly<{
	BILLBOARD: 0;
	VELOCITY_STRETCH: 1;
	HORIZONTAL: 2;
	LOCKED_Y: 3;
}>;

export declare const ParticleSourceKind: Readonly<{
	SOLVER_64B: 0;
	PBF_WHITEWATER_32B: 1;
}>;

export declare const GPU_PARTICLE_STRIDE_BYTES: number;
export declare const GPU_PARTICLE_AUX_STRIDE_BYTES: number;

export interface ParticlePresetConfig {
	readonly shape: number;
	readonly emitRate: number;
	readonly lifeMin: number;
	readonly lifeMax: number;
	readonly sizeMin: number;
	readonly sizeMax: number;
	readonly speedMin: number;
	readonly speedMax: number;
	readonly gravity: readonly [ number, number, number ];
	readonly drag: number;
	readonly wind: readonly [ number, number, number ];
	readonly curlStrength: number;
	readonly curlFrequency: number;
	readonly orientation: number;
	readonly lightingMode: number;
	readonly phaseG: number;
	readonly softFadeDistance: number;
	readonly opacity: number;
	readonly additiveWeight: number;
	readonly colorStart: readonly [ number, number, number ];
	readonly colorEnd: readonly [ number, number, number ];
	readonly emissiveScale: number;
	readonly alphaErosionStrength?: number;
	readonly uvFlowStrength?: number;
}

export declare const ParticlePreset: Readonly<{
	OCEAN_SPRAY: ParticlePresetConfig;
	OCEAN_MIST: ParticlePresetConfig;
	LIQUID_MIST: ParticlePresetConfig;
	LIQUID_DROPLETS: ParticlePresetConfig;
	CAMPFIRE_EMBERS: ParticlePresetConfig;
	CAMPFIRE_SMOKE: ParticlePresetConfig;
	SPARK_SHOWER: ParticlePresetConfig;
	DEBRIS_ROCKS: ParticlePresetConfig;
}>;

export declare function particleFloatToU32( value: number ): number;
