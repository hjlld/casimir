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
	IMPORTANCE_MAP: 8,
	EVENT_BUS: 9,
} );

/**
 * Bitmask flags for the fused `SimulateCS` force, collision, and event kernel (zero shader recompile toggles).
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
	RAYQUERY_COLLISION: 1 << 13,
	EMIT_COLLISION_EVENTS: 1 << 14,
	EMIT_DEATH_EVENTS: 1 << 15,
	EMIT_LOCATION_EVENTS: 1 << 16,
	SUBFRAME_INTERPOLATION: 1 << 17,
} );

/**
 * GPU-to-GPU sub-emitter event types published into `GpuParticleEventBus`.
 * @type {Readonly<Record<string, number>>}
 */
export const ParticleEventType = Object.freeze( {
	NONE: 0,
	COLLISION: 1,
	DEATH: 2,
	LOCATION: 3,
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
	WATER_MIE: 3,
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
 * Source buffer layout kinds accepted by `GpuParticlePass` and `GpuMicroDropletPass`.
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
 * 32-byte opt-in `GpuParticleAux` stride in bytes (2 x float4: prevPosDrag, meta).
 * @type {number}
 */
export const GPU_PARTICLE_AUX_STRIDE_BYTES = 32;

/**
 * Curated VFX presets for rapid fluid + scene composition (every property remains mutable).
 * @type {Readonly<Record<string, Readonly<Record<string, unknown>>>>}
 */
export const ParticlePreset = Object.freeze( {
	OCEAN_SPRAY: Object.freeze( {
		shape: ParticleEmitterShape.IMPORTANCE_MAP,
		emitRate: 1800,
		lifeMin: 0.55,
		lifeMax: 1.45,
		sizeMin: 0.24,
		sizeMax: 0.72,
		speedMin: 1.2,
		speedMax: 3.4,
		gravity: [ 0, - 5.2, 0 ],
		drag: 0.75,
		wind: [ 2.2, 0.25, 1.0 ],
		curlStrength: 1.45,
		curlFrequency: 0.65,
		orientation: ParticleOrientation.BILLBOARD,
		lightingMode: ParticleLightingMode.WATER_MIE,
		phaseG: 0.74,
		softFadeDistance: 0.45,
		opacity: 0.34,
		additiveWeight: 0.0,
		colorStart: [ 0.90, 0.96, 1.0 ],
		colorEnd: [ 0.74, 0.87, 0.95 ],
		emissiveScale: 0.0,
		alphaErosionStrength: 0.82,
		uvFlowStrength: 0.14,
	} ),
	OCEAN_MIST: Object.freeze( {
		shape: ParticleEmitterShape.IMPORTANCE_MAP,
		emitRate: 900,
		lifeMin: 1.1,
		lifeMax: 2.6,
		sizeMin: 0.55,
		sizeMax: 1.45,
		speedMin: 0.6,
		speedMax: 1.8,
		gravity: [ 0, - 1.2, 0 ],
		drag: 1.15,
		wind: [ 2.8, 0.28, 1.2 ],
		curlStrength: 1.25,
		curlFrequency: 0.38,
		orientation: ParticleOrientation.BILLBOARD,
		lightingMode: ParticleLightingMode.WATER_MIE,
		phaseG: 0.72,
		softFadeDistance: 0.85,
		opacity: 0.12,
		additiveWeight: 0.0,
		colorStart: [ 0.88, 0.95, 1.0 ],
		colorEnd: [ 0.70, 0.84, 0.93 ],
		emissiveScale: 0.0,
		alphaErosionStrength: 0.75,
		uvFlowStrength: 0.18,
	} ),
	LIQUID_MIST: Object.freeze( {
		shape: ParticleEmitterShape.PBF_SPLASH,
		emitRate: 1400,
		lifeMin: 0.4,
		lifeMax: 1.05,
		sizeMin: 0.10,
		sizeMax: 0.32,
		speedMin: 0.5,
		speedMax: 1.8,
		gravity: [ 0, - 4.2, 0 ],
		drag: 1.45,
		wind: [ 0.35, 0.14, 0.15 ],
		curlStrength: 1.1,
		curlFrequency: 1.5,
		orientation: ParticleOrientation.BILLBOARD,
		lightingMode: ParticleLightingMode.WATER_MIE,
		phaseG: 0.72,
		softFadeDistance: 0.22,
		opacity: 0.18,
		additiveWeight: 0.0,
		colorStart: [ 0.92, 0.98, 1.0 ],
		colorEnd: [ 0.76, 0.90, 0.97 ],
		emissiveScale: 0.0,
		alphaErosionStrength: 0.85,
		uvFlowStrength: 0.12,
	} ),
	LIQUID_DROPLETS: Object.freeze( {
		shape: ParticleEmitterShape.EVENT_BUS,
		emitRate: 2400,
		lifeMin: 0.25,
		lifeMax: 0.75,
		sizeMin: 0.012,
		sizeMax: 0.028,
		speedMin: 1.2,
		speedMax: 3.8,
		gravity: [ 0, - 9.81, 0 ],
		drag: 0.35,
		wind: [ 0.4, 0.0, 0.15 ],
		curlStrength: 0.45,
		curlFrequency: 1.8,
		orientation: ParticleOrientation.VELOCITY_STRETCH,
		lightingMode: ParticleLightingMode.WATER_MIE,
		phaseG: 0.78,
		softFadeDistance: 0.06,
		opacity: 0.9,
		additiveWeight: 0.0,
		colorStart: [ 0.95, 0.99, 1.0 ],
		colorEnd: [ 0.82, 0.93, 0.99 ],
		emissiveScale: 0.0,
		alphaErosionStrength: 0.0,
		uvFlowStrength: 0.0,
	} ),
	CAMPFIRE_EMBERS: Object.freeze( {
		shape: ParticleEmitterShape.SPARSE_GAS_HEAT,
		emitRate: 180,
		lifeMin: 1.1,
		lifeMax: 2.8,
		sizeMin: 0.016,
		sizeMax: 0.044,
		speedMin: 0.35,
		speedMax: 1.35,
		gravity: [ 0, - 1.65, 0 ],
		drag: 1.25,
		wind: [ 0.55, 0.42, - 0.18 ],
		curlStrength: 3.2,
		curlFrequency: 1.85,
		orientation: ParticleOrientation.VELOCITY_STRETCH,
		lightingMode: ParticleLightingMode.UNLIT,
		phaseG: 0.0,
		softFadeDistance: 0.08,
		opacity: 0.95,
		additiveWeight: 0.96,
		colorStart: [ 1.0, 0.68, 0.22 ],
		colorEnd: [ 0.85, 0.14, 0.02 ],
		emissiveScale: 5.0,
		alphaErosionStrength: 0.0,
		uvFlowStrength: 0.0,
	} ),
	CAMPFIRE_SMOKE: Object.freeze( {
		shape: ParticleEmitterShape.SPHERE,
		emitRate: 75,
		lifeMin: 2.5,
		lifeMax: 4.8,
		sizeMin: 0.48,
		sizeMax: 1.35,
		speedMin: 0.55,
		speedMax: 1.25,
		gravity: [ 0, 0.38, 0 ],
		drag: 0.55,
		wind: [ 0.65, 0.45, - 0.12 ],
		curlStrength: 1.35,
		curlFrequency: 0.72,
		orientation: ParticleOrientation.BILLBOARD,
		lightingMode: ParticleLightingMode.SIX_WAY_LIGHTMAP,
		phaseG: 0.35,
		softFadeDistance: 0.48,
		opacity: 0.56,
		additiveWeight: 0.0,
		colorStart: [ 0.45, 0.44, 0.46 ],
		colorEnd: [ 0.20, 0.22, 0.26 ],
		emissiveScale: 0.0,
		alphaErosionStrength: 0.68,
		uvFlowStrength: 0.12,
	} ),
	SPARK_SHOWER: Object.freeze( {
		shape: ParticleEmitterShape.CONE,
		emitRate: 1400,
		lifeMin: 0.95,
		lifeMax: 2.3,
		sizeMin: 0.02,
		sizeMax: 0.048,
		speedMin: 3.8,
		speedMax: 8.2,
		gravity: [ 0, - 9.81, 0 ],
		drag: 0.24,
		wind: [ 0, 0, 0 ],
		curlStrength: 1.5,
		curlFrequency: 1.15,
		orientation: ParticleOrientation.VELOCITY_STRETCH,
		lightingMode: ParticleLightingMode.UNLIT,
		phaseG: 0.0,
		softFadeDistance: 0.08,
		opacity: 0.96,
		additiveWeight: 0.94,
		colorStart: [ 1.0, 0.84, 0.42 ],
		colorEnd: [ 0.98, 0.20, 0.03 ],
		emissiveScale: 2.2,
		alphaErosionStrength: 0.0,
		uvFlowStrength: 0.0,
	} ),
	DEBRIS_ROCKS: Object.freeze( {
		shape: ParticleEmitterShape.CONE,
		emitRate: 28,
		lifeMin: 2.2,
		lifeMax: 4.5,
		sizeMin: 0.055,
		sizeMax: 0.135,
		speedMin: 3.2,
		speedMax: 6.5,
		gravity: [ 0, - 9.81, 0 ],
		drag: 0.08,
		wind: [ 0, 0, 0 ],
		curlStrength: 0.15,
		curlFrequency: 0.8,
		orientation: ParticleOrientation.BILLBOARD,
		lightingMode: ParticleLightingMode.HEMISPHERE_HG,
		phaseG: 0.0,
		softFadeDistance: 0.0,
		opacity: 1.0,
		additiveWeight: 0.0,
		colorStart: [ 0.52, 0.46, 0.42 ],
		colorEnd: [ 0.36, 0.34, 0.34 ],
		emissiveScale: 0.0,
		alphaErosionStrength: 0.0,
		uvFlowStrength: 0.0,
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
