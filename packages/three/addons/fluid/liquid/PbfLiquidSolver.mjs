import {
	BarrierKind,
	BufferUsage,
	ResourceState,
} from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { LiquidMaterialPreset } from '../common/FluidConstants.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/FluidResourceUtils.mjs';
import {
	LIQUID_APPLY_PRED_HLSL,
	LIQUID_DELTA_POS_COLLIDE_HLSL,
	LIQUID_DENSITY_LAMBDA_HLSL,
	LIQUID_FINALIZE_XSPH_WHITEWATER_HLSL,
	LIQUID_IMPLICIT_VISCOSITY_HLSL,
	LIQUID_PREDICT_AND_HASH_CLEAR_HLSL,
	LIQUID_PREDICT_HLSL,
	LIQUID_STEP_WHITEWATER_HLSL,
} from './LiquidPbfShaders.mjs';

const HASH_BUCKETS = 65536;

/**
 * Atomic, renderer-agnostic GPU Position-Based Fluids (PBF) 3D liquid solver.
 * Follows Macklin & Mueller (2013) / NVIDIA PhysX PBF (BSD-3-Clause) with O(N) spatial hashing,
 * rigid-body primitive SDF collisions, XSPH viscosity, and optional Whitewater spray/foam particles.
 *
 * Exposes raw native GPU buffers (`positionsBuffer`, `velocitiesBuffer`, `whitewaterBuffer`)
 * so developers can render via `SsfrLiquidPass` OR bind directly into custom instanced/mesh shaders.
 */
export class PbfLiquidSolver {

	/**
	 * Creates a PbfLiquidSolver.
	 * @param {import('./PbfLiquidSolver.d.ts').PbfLiquidSolverOptions} [options] - Particle capacity, domain bounds, solver iterations, and material preset.
	 */
	constructor( options = {} ) {

		const preset = options.preset || LiquidMaterialPreset.WATER;
		this.maxParticles = Math.max( 256, Math.min( 1048576, Math.trunc( Number( options.maxParticles ?? 65536 ) ) ) );
		this.maxWhitewater = Math.max( 0, Math.min( 262144, Math.trunc( Number( options.maxWhitewater ?? 32768 ) ) ) );
		this.particleRadius = Math.max( 0.01, Number( options.particleRadius ?? 0.055 ) );
		this.smoothingRadius = Math.max( this.particleRadius * 2.1, Number( options.smoothingRadius ?? ( this.particleRadius * 3.1 ) ) );
		this.restDensity = Number( options.restDensity ?? preset.restDensity );
		this.particleMass = Number( options.particleMass ?? ( this.restDensity * Math.pow( this.particleRadius * 1.9, 3 ) ) );
		this.solverIterations = Math.max( 1, Math.min( 10, Math.trunc( Number( options.solverIterations ?? 4 ) ) ) );
		this.substeps = Math.max( 1, Math.min( 4, Math.trunc( Number( options.substeps ?? 2 ) ) ) );
		this.relaxationEps = Number( options.relaxationEps ?? 320.0 );
		this.surfaceTensionK = Number( options.surfaceTensionK ?? preset.surfaceTension );
		this.viscosity = Number( options.viscosity ?? preset.viscosity );
		this.viscosityIterations = Math.max( 0, Math.min( 8, Math.trunc( Number( options.viscosityIterations ?? preset.viscosityIterations ?? 0 ) ) ) );
		this.cohesion = Math.max( 0, Number( options.cohesion ?? preset.cohesion ?? 0.35 ) );
		this.vorticity = Number( options.vorticity ?? 0.01 );
		this.damping = Number( options.damping ?? preset.airDamping ?? 0.9996 );
		this.wallFriction = Math.max( 0.5, Math.min( 1.0, Number( options.wallFriction ?? preset.wallFriction ?? 0.985 ) ) );
		this.whitewaterEnabled = options.whitewaterEnabled !== undefined
			? Boolean( options.whitewaterEnabled )
			: ( preset.whitewaterEnabled !== false );
		this._customMass = options.particleMass !== undefined;
		this.gravity = Array.isArray( options.gravity ) ? options.gravity.slice( 0, 3 ) : [ 0, - 9.81, 0 ];
		this.boundsMin = Array.isArray( options.boundsMin ) ? options.boundsMin.slice( 0, 3 ) : [ - 4, 0, - 4 ];
		this.boundsMax = Array.isArray( options.boundsMax ) ? options.boundsMax.slice( 0, 3 ) : [ 4, 8, 4 ];
		this.maxColliders = Math.max( 8, Math.min( 256, Math.trunc( Number( options.maxColliders ?? 64 ) ) ) );

		this.particleCount = 0;
		this.colliderCount = 0;
		this.device = null;
		this.compiled = false;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._frameF32 = new Float32Array( 8 * 4 );
		this._pendingInitPositions = null;
		this._pendingInitVelocities = null;
		this._pendingColliderData = null;
		this._pendingClearWhitewater = false;
		this._disposed = false;

	}

	/**
	 * Raw `StructuredBuffer<float4>` storing particle `(x, y, z, speedFactor)`.
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get positionsBuffer() {

		return this._buffers.positions || null;

	}

	/**
	 * Raw `StructuredBuffer<float4>` storing particle `(vx, vy, vz, neighborCount)`.
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get velocitiesBuffer() {

		return this._buffers.velocities || null;

	}

	/**
	 * Raw `StructuredBuffer<float4>` storing interleaved Whitewater `[pos.xyz, life], [vel.xyz, maxLife]`.
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get whitewaterBuffer() {

		return this._buffers.whitewater || null;

	}

	/**
	 * Seeds a packed block of liquid particles (e.g., dam-break column or container fill).
	 * Can be called before or after `compile(device)`.
	 * @param {[number, number, number]} minCorner - Box minimum corner.
	 * @param {[number, number, number]} maxCorner - Box maximum corner.
	 * @param {[number, number, number]} [initialVelocity] - Initial velocity vector in m/s.
	 * @param {number} [spacing] - Particle grid spacing (defaults to `particleRadius * 1.85`).
	 * @returns {number} New active particle count.
	 */
	seedBox( minCorner, maxCorner, initialVelocity = [ 0, 0, 0 ], spacing = this.particleRadius * 1.85 ) {

		const step = Math.max( 0.01, Number( spacing ) || ( this.particleRadius * 1.85 ) );
		const nx = Math.max( 1, Math.floor( ( maxCorner[ 0 ] - minCorner[ 0 ] ) / step ) );
		const ny = Math.max( 1, Math.floor( ( maxCorner[ 1 ] - minCorner[ 1 ] ) / step ) );
		const nz = Math.max( 1, Math.floor( ( maxCorner[ 2 ] - minCorner[ 2 ] ) / step ) );
		const count = Math.min( this.maxParticles, nx * ny * nz );
		const pos = new Float32Array( count * 4 );
		const vel = new Float32Array( count * 4 );
		let idx = 0;
		for ( let y = 0; y < ny && idx < count; y ++ ) {

			for ( let z = 0; z < nz && idx < count; z ++ ) {

				for ( let x = 0; x < nx && idx < count; x ++ ) {

					const jitter = ( ( ( x * 73 + y * 151 + z * 283 ) & 31 ) / 31.0 - 0.5 ) * step * 0.12;
					const base = idx * 4;
					pos[ base + 0 ] = minCorner[ 0 ] + ( x + 0.5 ) * step + jitter;
					pos[ base + 1 ] = minCorner[ 1 ] + ( y + 0.5 ) * step;
					pos[ base + 2 ] = minCorner[ 2 ] + ( z + 0.5 ) * step - jitter;
					pos[ base + 3 ] = 0;
					vel[ base + 0 ] = Number( initialVelocity[ 0 ] ) || 0;
					vel[ base + 1 ] = Number( initialVelocity[ 1 ] ) || 0;
					vel[ base + 2 ] = Number( initialVelocity[ 2 ] ) || 0;
					vel[ base + 3 ] = 0;
					idx ++;

				}

			}

		}

		this.particleCount = count;
		this._pendingInitPositions = pos;
		this._pendingInitVelocities = vel;
		this._pendingClearWhitewater = true;
		if ( this.compiled && this.device?.isNative && this._buffers.positions ) {

			this._flushPendingUploads();

		}

		return count;

	}

	/**
	 * Applies physical dynamics parameters from a `LiquidMaterialConfig` preset (all properties remain individually mutable).
	 * @param {import('../common/FluidConstants.d.ts').LiquidMaterialConfig} preset - Target liquid dynamics config.
	 * @returns {this}
	 */
	applyPreset( preset ) {

		if ( ! preset ) return this;
		if ( preset.restDensity !== undefined ) this.restDensity = Number( preset.restDensity );
		if ( preset.viscosity !== undefined ) this.viscosity = Number( preset.viscosity );
		if ( preset.viscosityIterations !== undefined ) this.viscosityIterations = Math.max( 0, Math.min( 8, Math.trunc( Number( preset.viscosityIterations ) ) ) );
		if ( preset.surfaceTension !== undefined ) this.surfaceTensionK = Number( preset.surfaceTension );
		if ( preset.cohesion !== undefined ) this.cohesion = Math.max( 0, Number( preset.cohesion ) );
		if ( preset.airDamping !== undefined ) this.damping = Number( preset.airDamping );
		if ( preset.wallFriction !== undefined ) this.wallFriction = Math.max( 0.5, Math.min( 1.0, Number( preset.wallFriction ) ) );
		if ( preset.whitewaterEnabled !== undefined ) {

			this.whitewaterEnabled = Boolean( preset.whitewaterEnabled );
			if ( ! this.whitewaterEnabled ) this._pendingClearWhitewater = true;

		}

		return this;

	}

	/**
	 * Uploads packed primitive colliders (from `packJoltRigidBodyColliders` or custom user array).
	 * @param {Float32Array} packedData - 16 floats per collider.
	 * @param {number} count - Active collider count.
	 * @returns {this}
	 */
	setColliders( packedData, count ) {

		this.colliderCount = Math.max( 0, Math.min( this.maxColliders, Math.trunc( Number( count ) || 0 ) ) );
		this._pendingColliderData = packedData || null;
		return this;

	}

	/**
	 * Compiles SM 6.6 PBF compute pipelines and allocates GPU particle & spatial-hash buffers.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @returns {Promise<this>}
	 */
	async compile( device ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		this._disposed = false;
		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		const compileCs = async ( source, entryPoint, label ) => {

			const shader = device.createShaderModule( {
				source,
				stage: 'compute',
				entryPoint,
				target: 'cs_6_6',
				label,
			} );
			await waitShaderDiagnostic( device, shader, label );
			const pso = device.createComputePipeline( { shader, bindless: true, label } );
			this._shaders.push( shader );
			return pso;

		};

		this._pipelines.clearHash = await compileCs( LIQUID_PREDICT_AND_HASH_CLEAR_HLSL, 'ClearHashCS', 'LiquidClearHashCS' );
		this._pipelines.predict = await compileCs( LIQUID_PREDICT_HLSL, 'CSMain', 'LiquidPredictCS' );
		this._pipelines.densityLambda = await compileCs( LIQUID_DENSITY_LAMBDA_HLSL, 'CSMain', 'LiquidDensityLambdaCS' );
		this._pipelines.deltaCollide = await compileCs( LIQUID_DELTA_POS_COLLIDE_HLSL, 'CSMain', 'LiquidDeltaCollideCS' );
		this._pipelines.applyPred = await compileCs( LIQUID_APPLY_PRED_HLSL, 'CSMain', 'LiquidApplyPredCS' );
		this._pipelines.finalize = await compileCs( LIQUID_FINALIZE_XSPH_WHITEWATER_HLSL, 'CSMain', 'LiquidFinalizeCS' );
		this._pipelines.implicitViscosity = await compileCs( LIQUID_IMPLICIT_VISCOSITY_HLSL, 'CSMain', 'LiquidImplicitViscCS' );
		this._pipelines.stepWhitewater = await compileCs( LIQUID_STEP_WHITEWATER_HLSL, 'CSMain', 'LiquidWhitewaterCS' );
		await waitNextFrame( device );

		const n = this.maxParticles;
		const makeBuf = ( label, sizeBytes, stride ) => device.createBuffer( {
			sizeBytes: Math.max( 16, sizeBytes ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
			structureStride: stride,
			bindless: true,
			label,
		} );

		this._buffers.positions = makeBuf( 'PbfPositions', n * 16, 16 );
		this._buffers.predicted = makeBuf( 'PbfPredicted', n * 16, 16 );
		this._buffers.velocities = makeBuf( 'PbfVelocities', n * 16, 16 );
		this._buffers.lambda = makeBuf( 'PbfLambda', n * 4, 4 );
		this._buffers.delta = makeBuf( 'PbfDeltaPos', n * 16, 16 );
		this._buffers.cellCount = makeBuf( 'PbfCellCount', HASH_BUCKETS * 4, 4 );
		this._buffers.cellHead = makeBuf( 'PbfCellHead', HASH_BUCKETS * 4, 4 );
		this._buffers.nextParticle = makeBuf( 'PbfNextParticle', n * 4, 4 );
		this._buffers.colliders = makeBuf( 'PbfColliders', this.maxColliders * 64, 16 );
		this._buffers.frameBuf = makeBuf( 'PbfFrameData', this._frameF32.byteLength, 16 );
		if ( this.maxWhitewater > 0 ) {

			this._buffers.whitewater = makeBuf( 'PbfWhitewater', this.maxWhitewater * 32, 16 );
			this._buffers.whitewaterCounter = makeBuf( 'PbfWhitewaterCounter', 16, 4 );

		}

		this._flushPendingUploads();
		this.compiled = true;
		return this;

	}

	_flushPendingUploads() {

		if ( this._pendingInitPositions && this._buffers.positions ) {

			this.device.writeBuffer( this._buffers.positions, 0, this._pendingInitPositions );
			this.device.writeBuffer( this._buffers.predicted, 0, this._pendingInitPositions );
			this._pendingInitPositions = null;

		}

		if ( this._pendingInitVelocities && this._buffers.velocities ) {

			this.device.writeBuffer( this._buffers.velocities, 0, this._pendingInitVelocities );
			this._pendingInitVelocities = null;

		}

		if ( this._pendingClearWhitewater && this._buffers.whitewater ) {

			this.device.writeBuffer( this._buffers.whitewater, 0, new Float32Array( this.maxWhitewater * 8 ) );
			if ( this._buffers.whitewaterCounter ) this.device.writeBuffer( this._buffers.whitewaterCounter, 0, new Uint32Array( 4 ) );
			this._pendingClearWhitewater = false;

		}

	}

	/**
	 * Records one PBF simulation step (with substeps & incompressibility constraint iterations).
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
	 * @param {number} [dt=0.0166666667] - Frame delta time in seconds.
	 * @returns {boolean} True when dispatches were recorded.
	 */
	step( encoder, dt = 1 / 60 ) {

		if ( this._disposed || ! this.compiled || ! encoder || this.particleCount <= 0 ) return false;
		if ( ! this.device?.isNative || ! this._pipelines.predict ) return false;

		this._flushPendingUploads();
		const dev = this.device;
		if ( this._pendingColliderData && this.colliderCount > 0 ) {

			dev.writeBuffer( this._buffers.colliders, 0, this._pendingColliderData.subarray( 0, this.colliderCount * 16 ) );
			this._pendingColliderData = null;

		}

		const clampedDt = Math.max( 0.001, Math.min( 0.033, Number( dt ) || ( 1 / 60 ) ) );
		const subDt = clampedDt / this.substeps;
		const h = this.smoothingRadius;
		const poly6Coeff = 315.0 / ( 64.0 * Math.PI * Math.pow( h, 9 ) );
		const spikyGradCoeff = - 45.0 / ( Math.PI * Math.pow( h, 6 ) );
		const effectiveMass = this._customMass ? this.particleMass : ( this.restDensity * Math.pow( this.particleRadius * 1.9, 3 ) );

		const f = this._frameF32;
		f[ 0 ] = this.gravity[ 0 ]; f[ 1 ] = this.gravity[ 1 ]; f[ 2 ] = this.gravity[ 2 ]; f[ 3 ] = subDt;
		f[ 4 ] = this.boundsMin[ 0 ]; f[ 5 ] = this.boundsMin[ 1 ]; f[ 6 ] = this.boundsMin[ 2 ]; f[ 7 ] = h;
		f[ 8 ] = this.boundsMax[ 0 ]; f[ 9 ] = this.boundsMax[ 1 ]; f[ 10 ] = this.boundsMax[ 2 ]; f[ 11 ] = 1.0 / h;
		f[ 12 ] = this.restDensity; f[ 13 ] = 1.0 / this.restDensity; f[ 14 ] = this.relaxationEps; f[ 15 ] = this.surfaceTensionK;
		f[ 16 ] = h * 0.2; f[ 17 ] = 4.0; f[ 18 ] = this.viscosity; f[ 19 ] = this.vorticity;
		f[ 20 ] = poly6Coeff; f[ 21 ] = spikyGradCoeff; f[ 22 ] = effectiveMass; f[ 23 ] = this.damping;
		f[ 24 ] = 2.4; f[ 25 ] = 0.6; f[ 26 ] = 1.35; f[ 27 ] = this.gravity[ 1 ] * 0.85;
		f[ 28 ] = 0.2; f[ 29 ] = this.wallFriction; f[ 30 ] = this.cohesion; f[ 31 ] = this.whitewaterEnabled ? 1.0 : 0.0;
		dev.writeBuffer( this._buffers.frameBuf, 0, f );

		const groupsP = Math.ceil( this.particleCount / 256 );
		const groupsHash = Math.ceil( HASH_BUCKETS / 256 );
		const b = this._buffers;

		const baseConstants = [
			this.particleCount,
			safeDescriptorIndex( dev, b.positions, 'srv' ),
			safeDescriptorIndex( dev, b.predicted, 'uav' ),
			safeDescriptorIndex( dev, b.velocities, 'uav' ),
			safeDescriptorIndex( dev, b.lambda, 'uav' ),
			safeDescriptorIndex( dev, b.delta, 'uav' ),
			safeDescriptorIndex( dev, b.cellCount, 'uav' ),
			safeDescriptorIndex( dev, b.cellHead, 'uav' ),
			safeDescriptorIndex( dev, b.nextParticle, 'uav' ),
			safeDescriptorIndex( dev, b.colliders, 'srv' ),
			this.colliderCount,
			b.whitewater ? safeDescriptorIndex( dev, b.whitewater, 'uav' ) : 0,
			safeDescriptorIndex( dev, b.frameBuf, 'srv' ),
			this.maxWhitewater,
			b.whitewaterCounter ? safeDescriptorIndex( dev, b.whitewaterCounter, 'uav' ) : 0,
			0,
		];

		for ( let s = 0; s < this.substeps; s ++ ) {

			// 1. Clear spatial hash buckets
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: b.cellCount, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.cellHead, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.nextParticle, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.predicted, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.velocities, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.positions, state: ResourceState.SHADER_READ_NON_PIXEL },
			] );
			encoder.dispatchCompute( { pipeline: this._pipelines.clearHash, workgroups: [ groupsHash, 1, 1 ], constants: baseConstants, explicitSync: true } );
			encoder.barrier( [ { kind: BarrierKind.UAV, buffer: b.cellHead } ] );

			// 2. Predict positions & insert into O(N) spatial hash linked buckets
			encoder.dispatchCompute( { pipeline: this._pipelines.predict, workgroups: [ groupsP, 1, 1 ], constants: baseConstants, explicitSync: true } );

			// 3. PBF density/lambda + deltaPos + collider constraint iterations
			const iterConst = baseConstants.slice();
			iterConst[ 2 ] = safeDescriptorIndex( dev, b.predicted, 'srv' );
			iterConst[ 7 ] = safeDescriptorIndex( dev, b.cellHead, 'srv' );
			iterConst[ 8 ] = safeDescriptorIndex( dev, b.nextParticle, 'srv' );

			const deltaConst = iterConst.slice();
			deltaConst[ 4 ] = safeDescriptorIndex( dev, b.lambda, 'srv' );

			const applyConst = baseConstants.slice();
			applyConst[ 5 ] = safeDescriptorIndex( dev, b.delta, 'srv' );

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: b.cellHead, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: b.nextParticle, state: ResourceState.SHADER_READ_NON_PIXEL },
			] );

			for ( let it = 0; it < this.solverIterations; it ++ ) {

				encoder.barrier( [
					{ kind: BarrierKind.TRANSITION, buffer: b.predicted, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, buffer: b.lambda, state: ResourceState.UNORDERED_ACCESS },
				] );
				encoder.dispatchCompute( { pipeline: this._pipelines.densityLambda, workgroups: [ groupsP, 1, 1 ], constants: iterConst, explicitSync: true } );

				encoder.barrier( [
					{ kind: BarrierKind.TRANSITION, buffer: b.lambda, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, buffer: b.delta, state: ResourceState.UNORDERED_ACCESS },
				] );
				encoder.dispatchCompute( { pipeline: this._pipelines.deltaCollide, workgroups: [ groupsP, 1, 1 ], constants: deltaConst, explicitSync: true } );

				encoder.barrier( [
					{ kind: BarrierKind.TRANSITION, buffer: b.delta, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, buffer: b.predicted, state: ResourceState.UNORDERED_ACCESS },
				] );
				encoder.dispatchCompute( { pipeline: this._pipelines.applyPred, workgroups: [ groupsP, 1, 1 ], constants: applyConst, explicitSync: true } );

			}

			// 4. Finalize positions, XSPH viscosity, and spawn Whitewater spray
			const finalConst = iterConst.slice();
			finalConst[ 1 ] = safeDescriptorIndex( dev, b.positions, 'uav' );
			finalConst[ 3 ] = safeDescriptorIndex( dev, b.velocities, 'uav' );
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: b.predicted, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: b.positions, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.velocities, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( { pipeline: this._pipelines.finalize, workgroups: [ groupsP, 1, 1 ], constants: finalConst, explicitSync: true } );

			// 4b. Unconditionally-stable Implicit Jacobi Viscosity relaxation (dispatched only for high-viscosity fluids like Honey)
			if ( this.viscosityIterations > 0 && this._pipelines.implicitViscosity ) {

				for ( let vi = 0; vi < this.viscosityIterations; vi ++ ) {

					const viscA = finalConst.slice();
					viscA[ 3 ] = safeDescriptorIndex( dev, b.velocities, 'srv' );
					viscA[ 5 ] = safeDescriptorIndex( dev, b.delta, 'uav' );
					encoder.barrier( [
						{ kind: BarrierKind.TRANSITION, buffer: b.velocities, state: ResourceState.SHADER_READ_NON_PIXEL },
						{ kind: BarrierKind.TRANSITION, buffer: b.delta, state: ResourceState.UNORDERED_ACCESS },
					] );
					encoder.dispatchCompute( { pipeline: this._pipelines.implicitViscosity, workgroups: [ groupsP, 1, 1 ], constants: viscA, explicitSync: true } );

					const viscB = finalConst.slice();
					viscB[ 3 ] = safeDescriptorIndex( dev, b.delta, 'srv' );
					viscB[ 5 ] = safeDescriptorIndex( dev, b.velocities, 'uav' );
					encoder.barrier( [
						{ kind: BarrierKind.TRANSITION, buffer: b.delta, state: ResourceState.SHADER_READ_NON_PIXEL },
						{ kind: BarrierKind.TRANSITION, buffer: b.velocities, state: ResourceState.UNORDERED_ACCESS },
					] );
					encoder.dispatchCompute( { pipeline: this._pipelines.implicitViscosity, workgroups: [ groupsP, 1, 1 ], constants: viscB, explicitSync: true } );

				}

			}

			if ( this.whitewaterEnabled && this.maxWhitewater > 0 && b.whitewater ) {

				encoder.barrier( [ { kind: BarrierKind.UAV, buffer: b.whitewater } ] );
				encoder.dispatchCompute( {
					pipeline: this._pipelines.stepWhitewater,
					workgroups: [ Math.ceil( this.maxWhitewater / 256 ), 1, 1 ],
					constants: finalConst,
					explicitSync: true,
				} );

			}

		}

		const postBarriers = [
			{ kind: BarrierKind.TRANSITION, buffer: b.positions, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: b.velocities, state: ResourceState.SHADER_READ_ALL },
		];
		if ( b.whitewater ) postBarriers.push( { kind: BarrierKind.TRANSITION, buffer: b.whitewater, state: ResourceState.SHADER_READ_ALL } );
		encoder.barrier( postBarriers );
		return true;

	}

	/**
	 * Safely retires all GPU resources owned by this solver.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional owning renderer.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		this._disposed = true;
		this.compiled = false;
		const dev = this.device;
		for ( const buf of Object.values( this._buffers ) ) retireGpuResource( dev, renderer, buf );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( dev, renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( dev, renderer, sh );
		this._buffers = {};
		this._pipelines = {};
		this._shaders = [];
		this.device = null;

	}

}
