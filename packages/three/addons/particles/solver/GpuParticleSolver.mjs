import { BufferUsage } from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import {
	GPU_PARTICLE_AUX_STRIDE_BYTES,
	GPU_PARTICLE_STRIDE_BYTES,
	ParticleEmitterShape,
	ParticleForceFlags,
} from '../common/ParticleConstants.mjs';
import { retireGpuResource } from '../common/ParticleResourceUtils.mjs';
import { recordParticleSolverStep } from './GpuParticleSolverStep.mjs';
import {
	PARTICLE_FINISH_UPDATE_HLSL,
	PARTICLE_INIT_DEADLIST_HLSL,
	PARTICLE_KICKOFF_HLSL,
	buildParticleEmitHlsl,
	buildParticleSimulateHlsl,
} from './GpuParticleShaders.mjs';

/**
 * Atomic, renderer-agnostic GPU-driven particle pool & simulation solver (Niagara-Grade).
 *
 * Uses a Wicked Engine-style `DeadList` / ping-pong `AliveList` / atomic `CounterBuffer`
 * lifecycle with zero CPU readback, opt-in 32-byte auxiliary attribute stream (`prevPos`, drag variation,
 * collision count, subType), sub-frame emission interpolation, Jolt moving-body momentum transfer,
 * opt-in hardware DXR `Inline RayQuery` 3D collision, 2D `GpuImportanceEmitterMap`, and
 * GPU-to-GPU `GpuParticleEventBus` sub-emitters.
 */
export class GpuParticleSolver {

	/**
	 * Creates a GpuParticleSolver.
	 * @param {import('./GpuParticleSolver.d.ts').GpuParticleSolverOptions} [options] - Capacity, emitter, forces, collision, event, and hook options.
	 */
	constructor( options = {} ) {

		const preset = options.preset || null;
		this.maxParticles = Math.max( 64, Math.min( 2097152, Math.trunc( Number( options.maxParticles ?? 65536 ) ) ) );

		// Emitter parameters (mutable at runtime with zero shader recompile)
		this.shape = Number( options.shape ?? preset?.shape ?? ParticleEmitterShape.SPHERE );
		this.emitRate = Math.max( 0, Number( options.emitRate ?? preset?.emitRate ?? 1000 ) );
		this.emitterPosition = Array.isArray( options.emitterPosition ) ? options.emitterPosition.slice( 0, 3 ) : [ 0, 0, 0 ];
		this._prevEmitterPosition = this.emitterPosition.slice( 0, 3 );
		this.subFrameInterpolation = options.subFrameInterpolation !== false;
		this.emitterRadius = Math.max( 0, Number( options.emitterRadius ?? 0.5 ) );
		this.emitterExtents = Array.isArray( options.emitterExtents ) ? options.emitterExtents.slice( 0, 3 ) : [ 1, 1, 1 ];
		this.emitterDirection = Array.isArray( options.emitterDirection ) ? options.emitterDirection.slice( 0, 3 ) : [ 0, 1, 0 ];
		this.coneAngle = Number( options.coneAngle ?? 0.45 );
		this.speedMin = Number( options.speedMin ?? preset?.speedMin ?? 1.0 );
		this.speedMax = Number( options.speedMax ?? preset?.speedMax ?? 3.0 );
		this.velocitySpread = Number( options.velocitySpread ?? 0.35 );
		this.lifeMin = Math.max( 0.05, Number( options.lifeMin ?? preset?.lifeMin ?? 1.0 ) );
		this.lifeMax = Math.max( this.lifeMin, Number( options.lifeMax ?? preset?.lifeMax ?? 2.5 ) );
		this.sizeMin = Math.max( 0.002, Number( options.sizeMin ?? preset?.sizeMin ?? 0.08 ) );
		this.sizeMax = Math.max( this.sizeMin, Number( options.sizeMax ?? preset?.sizeMax ?? 0.22 ) );
		this.rotationMin = Number( options.rotationMin ?? 0 );
		this.rotationMax = Number( options.rotationMax ?? ( Math.PI * 2 ) );
		this.angularVelocityMax = Number( options.angularVelocityMax ?? 1.2 );
		this.colorStart = Array.isArray( options.colorStart )
			? options.colorStart.slice( 0, 3 )
			: ( preset?.colorStart ? Array.from( preset.colorStart ) : [ 1, 1, 1 ] );
		this.colorEnd = Array.isArray( options.colorEnd )
			? options.colorEnd.slice( 0, 3 )
			: ( preset?.colorEnd ? Array.from( preset.colorEnd ) : [ 0.85, 0.9, 1 ] );
		this.opacityBase = Number( options.opacityBase ?? preset?.opacity ?? 1.0 );

		// Forces & collisions (toggled via bitmask flags with zero recompile)
		this.gravity = Array.isArray( options.gravity )
			? options.gravity.slice( 0, 3 )
			: ( preset?.gravity ? Array.from( preset.gravity ) : [ 0, - 9.81, 0 ] );
		this.drag = Math.max( 0, Number( options.drag ?? preset?.drag ?? 0.25 ) );
		this.dragVariation = Math.max( 0, Math.min( 0.85, Number( options.dragVariation ?? 0.25 ) ) );
		this.wind = Array.isArray( options.wind )
			? options.wind.slice( 0, 3 )
			: ( preset?.wind ? Array.from( preset.wind ) : [ 0, 0, 0 ] );
		this.curlStrength = Number( options.curlStrength ?? preset?.curlStrength ?? 0.0 );
		this.curlFrequency = Number( options.curlFrequency ?? preset?.curlFrequency ?? 1.0 );
		this.curlScrollSpeed = Number( options.curlScrollSpeed ?? 0.6 );
		this.vortexStrength = Number( options.vortexStrength ?? 0.0 );
		this.vortexAxis = Array.isArray( options.vortexAxis ) ? options.vortexAxis.slice( 0, 3 ) : [ 0, 1, 0 ];
		this.attractorStrength = Number( options.attractorStrength ?? 0.0 );
		this.attractorPosition = Array.isArray( options.attractorPosition ) ? options.attractorPosition.slice( 0, 3 ) : [ 0, 0, 0 ];

		this.groundPlaneEnabled = options.groundPlaneEnabled === true;
		this.groundY = Number( options.groundY ?? 0.0 );
		this.depthCollisionEnabled = options.depthCollisionEnabled === true;
		this.joltCollisionEnabled = options.joltCollisionEnabled === true;
		this.rayQueryCollisionEnabled = options.rayQueryCollisionEnabled === true;
		this.killOnCollision = options.killOnCollision === true;
		this.restitution = Number( options.restitution ?? 0.45 );
		this.collisionFriction = Number( options.collisionFriction ?? 0.35 );
		this.collisionThickness = Number( options.collisionThickness ?? 0.65 );
		this.maxColliders = Math.max( 8, Math.min( 256, Math.trunc( Number( options.maxColliders ?? 64 ) ) ) );

		// Dual-stream auxiliary attributes (prevPos for Motion Vectors, per-particle drag, collisionCount, subType)
		this.enableAuxAttributes = options.enableAuxAttributes !== false;

		// GPU Sub-Emitter Event Bus options
		this.emitCollisionEvents = options.emitCollisionEvents === true;
		this.emitDeathEvents = options.emitDeathEvents === true;
		this.emitLocationEvents = options.emitLocationEvents === true;
		this.eventMinSpeed = Number( options.eventMinSpeed ?? 1.5 );
		this.eventLocationDivisor = Math.max( 4, Math.trunc( Number( options.eventLocationDivisor ?? 24 ) ) );
		this.eventSpawnMultiplier = Math.max( 1, Math.min( 32, Math.trunc( Number( options.eventSpawnMultiplier ?? 4 ) ) ) );
		this.eventVelocityInherit = Number( options.eventVelocityInherit ?? 0.35 );
		this.emitEventBus = options.emitEventBus || null;
		this.consumeEventBus = options.consumeEventBus || null;
		this.importanceEmitterMap = options.importanceEmitterMap || null;

		// Optional compile-time custom HLSL hooks
		this.customEmitHlsl = typeof options.customEmitHlsl === 'string' ? options.customEmitHlsl : '';
		this.customSimulateHlsl = typeof options.customSimulateHlsl === 'string' ? options.customSimulateHlsl : '';

		// External Bindless Data Interfaces
		this._oceanField = null;
		this._sparseGasField = null;
		this._pbfField = null;
		this._denseVelocityField = null;
		this._meshSurface = null;
		this._colliderCount = 0;
		this._pendingColliderData = null;

		this.enabled = options.enabled !== false;
		this.paused = false;
		this.device = null;
		this.compiled = false;
		this.elapsedTime = 0;
		this._emitAccumulator = 0;
		this._pendingBurst = 0;
		this._frameCounter = 0;
		this._needsInitDeadList = true;
		this._aliveIdx = 0;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._frameF32 = new Float32Array( 36 * 4 );
		this._disposed = false;

	}

	/**
	 * Raw `StructuredBuffer<GpuParticle>` (64-byte stride: posAge, velLife, geomParams, colorTint).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get particleBuffer() {

		return this._buffers.particles || null;

	}

	/**
	 * Optional 32-byte auxiliary attribute buffer (`prevPosDrag`, `meta`).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get auxBuffer() {

		return this._buffers.aux || null;

	}

	/**
	 * Current frame's active particle index list (`StructuredBuffer<uint>`).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get aliveListBuffer() {

		return this._buffers.aliveLists?.[ this._aliveIdx ] || null;

	}

	/**
	 * Free-list stack of dead particle indices (`StructuredBuffer<uint>`).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get deadListBuffer() {

		return this._buffers.deadList || null;

	}

	/**
	 * Atomic counter buffer (`[deadCount, aliveCur, aliveNext, realEmit, ...]`).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get counterBuffer() {

		return this._buffers.counter || null;

	}

	/**
	 * Indirect dispatch argument buffer (`[0]=EmitArgs, [16]=SimArgs, [32]=DirectMeshArgs, [48]=IndirectCullArgs`).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get indirectArgsBuffer() {

		return this._buffers.indirectArgs || null;

	}

	/**
	 * Queues an immediate burst of `count` particles on the next `step(...)`.
	 * @param {number} count - Number of particles to burst-emit.
	 * @returns {this}
	 */
	burst( count ) {

		this._pendingBurst += Math.max( 0, Math.trunc( Number( count ) || 0 ) );
		return this;

	}

	/**
	 * Schedules a full GPU dead-list reset on the next `step(...)`.
	 * @returns {this}
	 */
	reset() {

		this._needsInitDeadList = true;
		this._emitAccumulator = 0;
		this._aliveIdx = 0;
		return this;

	}

	/**
	 * Updates emitter parameters in bulk (zero shader recompile).
	 * @param {Partial<import('./GpuParticleSolver.d.ts').GpuParticleSolverOptions>} params - Updated emitter fields.
	 * @returns {this}
	 */
	setEmitter( params = {} ) {

		if ( params.shape !== undefined ) this.shape = Number( params.shape );
		if ( params.emitRate !== undefined ) this.emitRate = Math.max( 0, Number( params.emitRate ) );
		if ( Array.isArray( params.emitterPosition ) ) this.emitterPosition = params.emitterPosition.slice( 0, 3 );
		if ( params.emitterRadius !== undefined ) this.emitterRadius = Math.max( 0, Number( params.emitterRadius ) );
		if ( Array.isArray( params.emitterExtents ) ) this.emitterExtents = params.emitterExtents.slice( 0, 3 );
		if ( Array.isArray( params.emitterDirection ) ) this.emitterDirection = params.emitterDirection.slice( 0, 3 );
		if ( params.coneAngle !== undefined ) this.coneAngle = Number( params.coneAngle );
		if ( params.speedMin !== undefined ) this.speedMin = Number( params.speedMin );
		if ( params.speedMax !== undefined ) this.speedMax = Number( params.speedMax );
		if ( params.velocitySpread !== undefined ) this.velocitySpread = Number( params.velocitySpread );
		if ( params.lifeMin !== undefined ) this.lifeMin = Math.max( 0.05, Number( params.lifeMin ) );
		if ( params.lifeMax !== undefined ) this.lifeMax = Math.max( this.lifeMin, Number( params.lifeMax ) );
		if ( params.sizeMin !== undefined ) this.sizeMin = Math.max( 0.002, Number( params.sizeMin ) );
		if ( params.sizeMax !== undefined ) this.sizeMax = Math.max( this.sizeMin, Number( params.sizeMax ) );
		if ( Array.isArray( params.colorStart ) ) this.colorStart = params.colorStart.slice( 0, 3 );
		if ( Array.isArray( params.colorEnd ) ) this.colorEnd = params.colorEnd.slice( 0, 3 );
		if ( params.opacityBase !== undefined ) this.opacityBase = Number( params.opacityBase );
		return this;

	}

	/**
	 * Uploads packed primitive SDF colliders (`packJoltRigidBodyColliders` 16-float ABI including velocity in c2).
	 * @param {Float32Array | null} packedData - 16 floats per collider.
	 * @param {number} count - Active collider count.
	 * @returns {this}
	 */
	setJoltColliders( packedData, count ) {

		this._colliderCount = Math.max( 0, Math.min( this.maxColliders, Math.trunc( Number( count ) || 0 ) ) );
		this._pendingColliderData = packedData || null;
		this.joltCollisionEnabled = this._colliderCount > 0;
		return this;

	}

	/**
	 * Binds an ocean FFT / local wake field for `OCEAN_FOAM` conditional spray emission.
	 * @param {import('./GpuParticleSolver.d.ts').OceanFieldBinding | null} binding - Ocean textures and scales.
	 * @returns {this}
	 */
	setOceanField( binding ) {

		this._oceanField = binding || null;
		return this;

	}

	/**
	 * Binds a `SparseGasSolver` brick atlas for heat-driven emission and/or 3D velocity advection.
	 * @param {import('./GpuParticleSolver.d.ts').SparseGasFieldBinding | null} binding - Sparse gas handles and transform.
	 * @returns {this}
	 */
	setSparseGasField( binding ) {

		this._sparseGasField = binding || null;
		return this;

	}

	/**
	 * Binds a `PbfLiquidSolver` particle buffer pair for `PBF_SPLASH` conditional mist emission.
	 * @param {import('./GpuParticleSolver.d.ts').PbfFieldBinding | null} binding - PBF buffers and thresholds.
	 * @returns {this}
	 */
	setPbfLiquidField( binding ) {

		this._pbfField = binding || null;
		return this;

	}

	/**
	 * Binds a generic dense `Texture3D` velocity field for 3D flow advection.
	 * @param {import('./GpuParticleSolver.d.ts').DenseVelocityFieldBinding | null} binding - 3D texture and world bounds.
	 * @returns {this}
	 */
	setDenseVelocityField( binding ) {

		this._denseVelocityField = binding || null;
		return this;

	}

	/**
	 * Binds a `GpuImportanceEmitterMap` for stream-compacted crest / seawall-impact emission.
	 * @param {import('../emitters/GpuImportanceEmitterMap.d.ts').GpuImportanceEmitterMap | null} map - Importance emitter map.
	 * @returns {this}
	 */
	setImportanceEmitterMap( map ) {

		this.importanceEmitterMap = map || null;
		if ( map ) this.shape = ParticleEmitterShape.IMPORTANCE_MAP;
		return this;

	}

	/**
	 * Binds a `GpuParticleEventBus` to publish collision/death/location events from this solver.
	 * @param {import('../events/GpuParticleEventBus.d.ts').GpuParticleEventBus | null} bus - Target event bus.
	 * @param {Parameters<import('./GpuParticleSolver.d.ts').GpuParticleSolver['setEmitEventBus']>[1]} [options={}] - Event trigger toggles.
	 * @returns {this}
	 */
	setEmitEventBus( bus, options = {} ) {

		this.emitEventBus = bus || null;
		if ( options.collision !== undefined ) this.emitCollisionEvents = Boolean( options.collision );
		if ( options.death !== undefined ) this.emitDeathEvents = Boolean( options.death );
		if ( options.location !== undefined ) this.emitLocationEvents = Boolean( options.location );
		if ( options.minSpeed !== undefined ) this.eventMinSpeed = Number( options.minSpeed );
		if ( options.locationDivisor !== undefined ) this.eventLocationDivisor = Math.max( 4, Math.trunc( Number( options.locationDivisor ) ) );
		return this;

	}

	/**
	 * Binds a `GpuParticleEventBus` to consume parent events as a sub-emitter (`shape = EVENT_BUS`).
	 * @param {import('../events/GpuParticleEventBus.d.ts').GpuParticleEventBus | null} bus - Source event bus.
	 * @param {Parameters<import('./GpuParticleSolver.d.ts').GpuParticleSolver['setConsumeEventBus']>[1]} [options={}] - Sub-emitter spawn tuning.
	 * @returns {this}
	 */
	setConsumeEventBus( bus, options = {} ) {

		this.consumeEventBus = bus || null;
		if ( bus ) this.shape = ParticleEmitterShape.EVENT_BUS;
		if ( options.spawnMultiplier !== undefined ) this.eventSpawnMultiplier = Math.max( 1, Math.min( 32, Math.trunc( Number( options.spawnMultiplier ) ) ) );
		if ( options.velocityInherit !== undefined ) this.eventVelocityInherit = Number( options.velocityInherit );
		return this;

	}

	/**
	 * Uploads triangles from a Three.js `BufferGeometry` for `MESH_SURFACE` emission.
	 * @param {import('../../../index.d.ts').BufferGeometry | null} geometry - Source triangle geometry.
	 * @returns {this}
	 */
	setMeshSurfaceGeometry( geometry ) {

		if ( ! geometry?.attributes?.position ) {

			this._meshSurface = null;
			return this;

		}

		const posAttr = geometry.attributes.position;
		const idxAttr = geometry.index;
		const triCount = idxAttr ? Math.floor( idxAttr.count / 3 ) : Math.floor( posAttr.count / 3 );
		const packed = new Float32Array( Math.max( 1, triCount ) * 12 );
		for ( let t = 0; t < triCount; t ++ ) {

			const i0 = idxAttr ? idxAttr.getX( t * 3 + 0 ) : ( t * 3 + 0 );
			const i1 = idxAttr ? idxAttr.getX( t * 3 + 1 ) : ( t * 3 + 1 );
			const i2 = idxAttr ? idxAttr.getX( t * 3 + 2 ) : ( t * 3 + 2 );
			const base = t * 12;
			packed[ base + 0 ] = posAttr.getX( i0 ); packed[ base + 1 ] = posAttr.getY( i0 ); packed[ base + 2 ] = posAttr.getZ( i0 );
			packed[ base + 4 ] = posAttr.getX( i1 ); packed[ base + 5 ] = posAttr.getY( i1 ); packed[ base + 6 ] = posAttr.getZ( i1 );
			packed[ base + 8 ] = posAttr.getX( i2 ); packed[ base + 9 ] = posAttr.getY( i2 ); packed[ base + 10 ] = posAttr.getZ( i2 );

		}

		this._meshSurface = { triCount, packed, buffer: this._meshSurface?.buffer || null, dirty: true };
		return this;

	}

	/**
	 * Computes the active `ParticleForceFlags` bitmask from current properties.
	 * @returns {number} Active force/collision/event bitmask.
	 */
	computeForceFlags() {

		let flags = 0;
		if ( this.gravity[ 0 ] !== 0 || this.gravity[ 1 ] !== 0 || this.gravity[ 2 ] !== 0 ) flags |= ParticleForceFlags.GRAVITY;
		if ( this.drag > 0 ) flags |= ParticleForceFlags.DRAG;
		if ( this.wind[ 0 ] !== 0 || this.wind[ 1 ] !== 0 || this.wind[ 2 ] !== 0 ) flags |= ParticleForceFlags.WIND;
		if ( Math.abs( this.curlStrength ) > 1e-5 ) flags |= ParticleForceFlags.CURL_NOISE;
		if ( Math.abs( this.vortexStrength ) > 1e-5 ) flags |= ParticleForceFlags.VORTEX;
		if ( Math.abs( this.attractorStrength ) > 1e-5 ) flags |= ParticleForceFlags.ATTRACTOR;
		if ( this._sparseGasField?.velocityTexture3D?.handle && this._sparseGasField?.indirectionBuffer?.handle ) {

			flags |= ParticleForceFlags.SPARSE_GAS_VELOCITY;
			if ( this._sparseGasField.heatGlow !== false ) flags |= ParticleForceFlags.SPARSE_GAS_HEAT_GLOW;

		}

		if ( this._denseVelocityField?.texture3D?.handle ) flags |= ParticleForceFlags.DENSE_VELOCITY_3D;
		if ( this.depthCollisionEnabled ) flags |= ParticleForceFlags.DEPTH_COLLISION;
		if ( this.joltCollisionEnabled && this._colliderCount > 0 ) flags |= ParticleForceFlags.JOLT_SDF_COLLISION;
		if ( this.groundPlaneEnabled ) flags |= ParticleForceFlags.GROUND_PLANE;
		if ( this.killOnCollision ) flags |= ParticleForceFlags.KILL_ON_COLLISION;
		if ( this.rayQueryCollisionEnabled ) flags |= ParticleForceFlags.RAYQUERY_COLLISION;
		if ( this.emitEventBus?.eventsBuffer?.handle ) {

			if ( this.emitCollisionEvents ) flags |= ParticleForceFlags.EMIT_COLLISION_EVENTS;
			if ( this.emitDeathEvents ) flags |= ParticleForceFlags.EMIT_DEATH_EVENTS;
			if ( this.emitLocationEvents ) flags |= ParticleForceFlags.EMIT_LOCATION_EVENTS;

		}

		if ( this.subFrameInterpolation ) flags |= ParticleForceFlags.SUBFRAME_INTERPOLATION;
		return flags;

	}

	/**
	 * Compiles SM 6.6 compute pipelines and allocates GPU particle pool & optional aux buffers.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @returns {Promise<this>}
	 */
	async compile( device ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		this._disposed = false;
		if ( this.emitEventBus && ! this.emitEventBus.compiled ) await this.emitEventBus.compile( device );
		if ( this.consumeEventBus && ! this.consumeEventBus.compiled ) await this.consumeEventBus.compile( device );
		if ( this.importanceEmitterMap && ! this.importanceEmitterMap.compiled ) await this.importanceEmitterMap.compile( device );

		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		const compileCs = async ( source, label ) => {

			const shader = device.createShaderModule( {
				source,
				stage: 'compute',
				entryPoint: 'CSMain',
				target: 'cs_6_6',
				hlslVersion: 2021,
				optimizationLevel: 3,
				label,
			} );
			await waitShaderDiagnostic( device, shader, label );
			const pso = device.createComputePipeline( { shader, bindless: true, label } );
			this._shaders.push( shader );
			return pso;

		};

		this._pipelines.initDeadList = await compileCs( PARTICLE_INIT_DEADLIST_HLSL, 'ParticleInitDeadListCS' );
		this._pipelines.kickoff = await compileCs( PARTICLE_KICKOFF_HLSL, 'ParticleKickoffCS' );
		this._pipelines.emit = await compileCs( buildParticleEmitHlsl( this.customEmitHlsl ), 'ParticleEmitCS' );
		this._pipelines.simulate = await compileCs( buildParticleSimulateHlsl( this.customSimulateHlsl ), 'ParticleSimulateCS' );
		this._pipelines.finish = await compileCs( PARTICLE_FINISH_UPDATE_HLSL, 'ParticleFinishCS' );
		await waitNextFrame( device );

		const makeBuf = ( label, sizeBytes, stride, extraUsage = 0 ) => device.createBuffer( {
			sizeBytes: Math.max( 16, sizeBytes ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | extraUsage,
			structureStride: stride,
			bindless: true,
			label,
		} );

		const n = this.maxParticles;
		this._buffers.frameBuf = makeBuf( 'ParticleSolverFrameBuf', this._frameF32.byteLength, 16 );
		this._buffers.particles = makeBuf( 'ParticlePool64B', n * GPU_PARTICLE_STRIDE_BYTES, GPU_PARTICLE_STRIDE_BYTES );
		if ( this.enableAuxAttributes ) {

			this._buffers.aux = makeBuf( 'ParticleAux32B', n * GPU_PARTICLE_AUX_STRIDE_BYTES, GPU_PARTICLE_AUX_STRIDE_BYTES );

		}

		this._buffers.deadList = makeBuf( 'ParticleDeadList', n * 4, 4 );
		this._buffers.aliveLists = [
			makeBuf( 'ParticleAliveList[0]', n * 4, 4 ),
			makeBuf( 'ParticleAliveList[1]', n * 4, 4 ),
		];
		this._buffers.counter = makeBuf( 'ParticleCounterBuf', 32, 4 );
		this._buffers.indirectArgs = makeBuf( 'ParticleIndirectArgs', 64, 4, BufferUsage.INDIRECT_ARGUMENT );
		this._buffers.colliders = makeBuf( 'ParticleJoltColliders', this.maxColliders * 64, 16 );

		this._needsInitDeadList = true;
		this._aliveIdx = 0;
		this._prevEmitterPosition = this.emitterPosition.slice( 0, 3 );
		this.compiled = true;
		return this;

	}

	/**
	 * Records one GPU-driven particle emit & fused simulate step via `ExecuteIndirect`.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
	 * @param {number} [dt=0.0166666667] - Frame delta time in seconds.
	 * @param {import('./GpuParticleSolver.d.ts').ParticleStepContext} [stepCtx={}] - Camera, depth, and optional shared TLAS context.
	 * @returns {boolean} True when GPU dispatches were recorded.
	 */
	step( encoder, dt = 1 / 60, stepCtx = {} ) {

		return recordParticleSolverStep( this, encoder, dt, stepCtx );

	}

	/**
	 * Releases GPU buffers and compiled pipelines.
	 * External event buses and importance maps remain owned by the caller.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer for deferred retirement.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		if ( this._disposed ) return;
		this._disposed = true;
		for ( const [ key, val ] of Object.entries( this._buffers ) ) {

			if ( Array.isArray( val ) ) {

				for ( const b of val ) retireGpuResource( this.device, renderer, b );

			} else if ( key ) {

				retireGpuResource( this.device, renderer, val );

			}

		}

		if ( this._meshSurface?.buffer ) retireGpuResource( this.device, renderer, this._meshSurface.buffer );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( this.device, renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( this.device, renderer, sh );
		this._buffers = {};
		this._pipelines = {};
		this._shaders = [];
		this.compiled = false;

	}

}
