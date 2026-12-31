/**
 * Shared constants, bitmasks, and curated VFX presets for `@casimir-gpu/three/addons/particles`.
 */

/**
 * Emitter spatial/field emission shapes consumed by `GpuParticleSolver`.
 * @type {Readonly<Record<string, number>>}
 */
export const ParticleEmitterShape = Object.freeze( {
	POINT: 0,
	SPHERE: 1,
	BOX: 2,
	CONE: 3,
	MESH_SURFACE: 4,
	OCEAN_FOAM: 5,
	SPARSE_GAS_HEAT: 6,
	PBF_SPLASH: 7,
} );

/**
 * Bitmask flags for the fused `SimulateCS` force & collision kernel (zero shader recompile toggles).
 * @type {Readonly<Record<string, number>>}
 */
export const ParticleForceFlags = Object.freeze( {
	NONE: 0,
	GRAVITY: 1 << 0,
	DRAG: 1 << 1,
	WIND: 1 << 2,
	CURL_NOISE: 1 << 3,
	VORTEX: 1 << 4,
	ATTRACTOR: 1 << 5,
	SPARSE_GAS_VELOCITY: 1 << 6,
	DENSE_VELOCITY_3D: 1 << 7,
	DEPTH_COLLISION: 1 << 8,
	JOLT_SDF_COLLISION: 1 << 9,
	GROUND_PLANE: 1 << 10,
	KILL_ON_COLLISION: 1 << 11,
	SPARSE_GAS_HEAT_GLOW: 1 << 12,
} );

/**
 * Particle pass blending modes.
 * `PREMULTIPLIED` unifies translucent absorption (`a > 0`) and emissive additive (`additiveWeight -> 1`)
 * in a single depth-sorted FP16 pass.
 * @type {Readonly<Record<string, string>>}
 */
export const ParticleBlendMode = Object.freeze( {
	PREMULTIPLIED: 'premultiplied',
	ALPHA: 'alpha',
	ADDITIVE: 'additive',
} );

/**
 * Particle shading modes evaluated in `ParticleBillboardPS`.
 * @type {Readonly<Record<string, number>>}
 */
export const ParticleLightingMode = Object.freeze( {
	UNLIT: 0,
	HEMISPHERE_HG: 1,
	SIX_WAY_LIGHTMAP: 2,
} );

/**
 * Particle billboard / alignment modes in `ParticleBillboardMS`.
 * @type {Readonly<Record<string, number>>}
 */
export const ParticleOrientation = Object.freeze( {
	BILLBOARD: 0,
	VELOCITY_STRETCH: 1,
	HORIZONTAL: 2,
	LOCKED_Y: 3,
} );

/**
 * Source buffer layout kinds accepted by `GpuParticlePass`.
 * @type {Readonly<Record<string, number>>}
 */
export const ParticleSourceKind = Object.freeze( {
	SOLVER_64B: 0,
	PBF_WHITEWATER_32B: 1,
} );

/**
 * 64-byte `GpuParticle` stride in bytes (4 x float4).
 * @type {number}
 */
export const GPU_PARTICLE_STRIDE_BYTES = 64;

/**
 * Curated VFX presets for rapid fluid + scene composition (every property remains mutable).
 */
export const ParticlePreset = Object.freeze( {
	OCEAN_SPRAY: Object.freeze( {
		shape: ParticleEmitterShape.OCEAN_FOAM,
		emitRate: 9000,
		lifeMin: 0.75,
		lifeMax: 1.85,
		sizeMin: 0.22,
		sizeMax: 0.65,
		speedMin: 0.8,
		speedMax: 2.6,
		gravity: [ 0, - 4.2, 0 ],
		drag: 0.65,
		wind: [ 2.4, 0.35, 1.1 ],
		curlStrength: 1.15,
		curlFrequency: 0.55,
		orientation: ParticleOrientation.BILLBOARD,
		lightingMode: ParticleLightingMode.HEMISPHERE_HG,
		phaseG: 0.48,
		softFadeDistance: 0.55,
		opacity: 0.42,
		additiveWeight: 0.0,
		colorStart: [ 0.88, 0.95, 1.0 ],
		colorEnd: [ 0.72, 0.86, 0.94 ],
		emissiveScale: 0.0,
	} ),
	LIQUID_MIST: Object.freeze( {
		shape: ParticleEmitterShape.PBF_SPLASH,
		emitRate: 4500,
		lifeMin: 0.45,
		lifeMax: 1.25,
		sizeMin: 0.08,
		sizeMax: 0.24,
		speedMin: 0.4,
		speedMax: 1.6,
		gravity: [ 0, - 3.6, 0 ],
		drag: 1.2,
		wind: [ 0.35, 0.12, 0.15 ],
		curlStrength: 0.85,
		curlFrequency: 1.4,
		orientation: ParticleOrientation.VELOCITY_STRETCH,
		lightingMode: ParticleLightingMode.HEMISPHERE_HG,
		phaseG: 0.42,
		softFadeDistance: 0.22,
		opacity: 0.58,
		additiveWeight: 0.0,
		colorStart: [ 0.92, 0.98, 1.0 ],
		colorEnd: [ 0.76, 0.90, 0.96 ],
		emissiveScale: 0.0,
	} ),
	CAMPFIRE_EMBERS: Object.freeze( {
		shape: ParticleEmitterShape.SPARSE_GAS_HEAT,
		emitRate: 280,
		lifeMin: 1.1,
		lifeMax: 2.9,
		sizeMin: 0.024,
		sizeMax: 0.058,
		speedMin: 0.45,
		speedMax: 1.8,
		gravity: [ 0, - 0.55, 0 ],
		drag: 0.85,
		wind: [ 0.45, 0.75, - 0.15 ],
		curlStrength: 2.4,
		curlFrequency: 1.65,
		orientation: ParticleOrientation.VELOCITY_STRETCH,
		lightingMode: ParticleLightingMode.UNLIT,
		phaseG: 0.0,
		softFadeDistance: 0.08,
		opacity: 0.95,
		additiveWeight: 0.96,
		colorStart: [ 1.0, 0.62, 0.18 ],
		colorEnd: [ 0.95, 0.16, 0.03 ],
		emissiveScale: 6.5,
	} ),
	CAMPFIRE_SMOKE: Object.freeze( {
		shape: ParticleEmitterShape.SPHERE,
		emitRate: 90,
		lifeMin: 2.4,
		lifeMax: 4.5,
		sizeMin: 0.42,
		sizeMax: 1.35,
		speedMin: 0.5,
		speedMax: 1.2,
		gravity: [ 0, 0.35, 0 ],
		drag: 0.55,
		wind: [ 0.5, 0.55, - 0.1 ],
		curlStrength: 1.1,
		curlFrequency: 0.7,
		orientation: ParticleOrientation.BILLBOARD,
		lightingMode: ParticleLightingMode.SIX_WAY_LIGHTMAP,
		phaseG: 0.3,
		softFadeDistance: 0.48,
		opacity: 0.52,
		additiveWeight: 0.0,
		colorStart: [ 0.34, 0.32, 0.31 ],
		colorEnd: [ 0.18, 0.19, 0.21 ],
		emissiveScale: 0.0,
	} ),
	SPARK_SHOWER: Object.freeze( {
		shape: ParticleEmitterShape.CONE,
		emitRate: 1800,
		lifeMin: 0.9,
		lifeMax: 2.2,
		sizeMin: 0.025,
		sizeMax: 0.06,
		speedMin: 3.5,
		speedMax: 7.5,
		gravity: [ 0, - 9.81, 0 ],
		drag: 0.25,
		wind: [ 0, 0, 0 ],
		curlStrength: 1.35,
		curlFrequency: 1.1,
		orientation: ParticleOrientation.VELOCITY_STRETCH,
		lightingMode: ParticleLightingMode.UNLIT,
		phaseG: 0.0,
		softFadeDistance: 0.08,
		opacity: 0.98,
		additiveWeight: 0.95,
		colorStart: [ 1.0, 0.82, 0.36 ],
		colorEnd: [ 1.0, 0.22, 0.04 ],
		emissiveScale: 7.5,
	} ),
} );

const _f32 = new Float32Array( 1 );
const _u32 = new Uint32Array( _f32.buffer );

/**
 * Bit-casts a 32-bit float into an unsigned 32-bit integer for root constants.
 * @param {number} value - Floating-point input.
 * @returns {number} IEEE-754 uint32 representation.
 */
export function particleFloatToU32( value ) {

	_f32[ 0 ] = Number( value ) || 0;
	return _u32[ 0 ] >>> 0;

}
