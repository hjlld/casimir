import {
	BarrierKind,
	BufferUsage,
	GpuTextureFormat,
	ResourceState,
	TextureUsage,
} from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { GasPreset } from '../common/FluidConstants.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/FluidResourceUtils.mjs';
import {
	GAS_ADVECTION_COMBUSTION_HLSL,
	GAS_ALLOCATE_BRICKS_HLSL,
	GAS_EMIT_HLSL,
	GAS_SYNC_HALO_HLSL,
	GAS_VORTICITY_PRESSURE_HLSL,
} from './GasSparseGridShaders.mjs';

const BRICK_STRIDE = 18;
const HASH_SLOTS = 4096;

/**
 * Atomic, renderer-agnostic Sparse 3D Volumetric Gas solver (Smoke / Fire / Steam / Explosion)
 * built on Casimir native `Texture3D` / `RWTexture3D` Brick Atlases and `ExecuteIndirect`.
 * Ported from NVIDIA Flow (`NVIDIA-Omniverse/PhysX/flow`, BSD-3-Clause).
 */
export class SparseGasSolver {

	/**
	 * Creates a SparseGasSolver.
	 * @param {import('./SparseGasSolver.d.ts').SparseGasSolverOptions} [options] - Atlas dimensions, voxel size, combustion preset, and solver iterations.
	 */
	constructor( options = {} ) {

		const preset = options.preset || GasPreset.CAMPFIRE;
		this.atlasBricks = Array.isArray( options.atlasBricks ) && options.atlasBricks.length === 3
			? [
				Math.max( 2, Math.trunc( options.atlasBricks[ 0 ] ) ),
				Math.max( 2, Math.trunc( options.atlasBricks[ 1 ] ) ),
				Math.max( 2, Math.trunc( options.atlasBricks[ 2 ] ) ),
			]
			: [ 4, 4, 4 ]; // 64 active 16^3 bricks default (72x72x72 physical Texture3D atlas)
		this.maxBricks = this.atlasBricks[ 0 ] * this.atlasBricks[ 1 ] * this.atlasBricks[ 2 ];
		this.voxelSize = Math.max( 0.02, Number( options.voxelSize ?? 0.12 ) );
		this.origin = Array.isArray( options.origin ) ? options.origin.slice( 0, 3 ) : [ - 3.84, 0.0, - 3.84 ];
		this.virtualMin = Array.isArray( options.virtualMin ) ? options.virtualMin.slice( 0, 3 ) : [ 0, 0, 0 ];
		this.virtualMax = Array.isArray( options.virtualMax )
			? options.virtualMax.slice( 0, 3 )
			: [ this.atlasBricks[ 0 ] - 1, this.atlasBricks[ 1 ] - 1, this.atlasBricks[ 2 ] - 1 ];

		this.gravity = Array.isArray( options.gravity ) ? options.gravity.slice( 0, 3 ) : [ 0, - 9.81, 0 ];
		this.buoyancyPerTemp = Number( options.buoyancyPerTemp ?? preset.buoyancyPerTemp );
		this.buoyancyPerSmoke = Number( options.buoyancyPerSmoke ?? - 0.15 );
		this.coolingRate = Number( options.coolingRate ?? preset.coolingRate );
		this.ignitionTemp = Number( options.ignitionTemp ?? preset.ignitionTemp );
		this.burnPerTemp = Number( options.burnPerTemp ?? preset.burnPerTemp );
		this.burnPerFuel = Number( options.burnPerFuel ?? 1.0 );
		this.fuelPerBurn = Number( options.fuelPerBurn ?? preset.fuelPerBurn );
		this.tempPerBurn = Number( options.tempPerBurn ?? preset.tempPerBurn );
		this.smokePerBurn = Number( options.smokePerBurn ?? preset.smokePerBurn );
		this.divergencePerBurn = Number( options.divergencePerBurn ?? preset.divergencePerBurn );
		this.smokeFade = Number( options.smokeFade ?? preset.smokeFade );
		this.fuelFade = Number( options.fuelFade ?? preset.fuelFade );
		this.vorticityStrength = Number( options.vorticityStrength ?? preset.vorticityStrength );
		this.macCormackBlend = Number( options.macCormackBlend ?? 0.85 );
		this.pressureIterations = Math.max( 4, Math.min( 32, Math.trunc( Number( options.pressureIterations ?? 12 ) ) ) );
		this.maxEmitters = Math.max( 4, Math.min( 64, Math.trunc( Number( options.maxEmitters ?? 16 ) ) ) );
		this.fixedTimeStep = Math.max( 0, Number( options.fixedTimeStep ?? ( 1 / 120 ) ) );
		this.maxSubsteps = Math.max( 1, Math.min( 8, Math.trunc( Number( options.maxSubsteps ?? 4 ) ) ) );

		this.device = null;
		this.compiled = false;
		this.elapsedTime = 0;
		this._timeAccumulator = 0;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._densityPingPong = [ null, null ];
		this._densityPredict = null;
		this._velocityPingPong = [ null, null ];
		this._pressurePingPong = [ null, null ];
		this._curlTex = null;
		this._densIdx = 0;
		this._velIdx = 0;
		this._emitters = [];
		this._emitterData = new Float32Array( this.maxEmitters * 12 );
		this._frameF32 = new Float32Array( 10 * 4 );
		this._bricksAllocated = false;
		this._disposed = false;

	}

	/**
	 * Physical `Texture3D` voxel dimensions `(atlasBricks * 18)`.
	 * @type {[number, number, number]}
	 */
	get atlasTexelDims() {

		return [
			this.atlasBricks[ 0 ] * BRICK_STRIDE,
			this.atlasBricks[ 1 ] * BRICK_STRIDE,
			this.atlasBricks[ 2 ] * BRICK_STRIDE,
		];

	}

	/**
	 * Current `Texture3D` storing `(temperature, fuel, burn, smoke)` in physical brick atlas layout.
	 * @type {import('@casimir-gpu/gpu').TextureResource | null}
	 */
	get densityTexture3D() {

		return this._densityPingPong[ this._densIdx ];

	}

	/**
	 * Current `Texture3D` storing `(vx, vy, vz, burnDivergence)` in physical brick atlas layout.
	 * @type {import('@casimir-gpu/gpu').TextureResource | null}
	 */
	get velocityTexture3D() {

		return this._velocityPingPong[ this._velIdx ];

	}

	/**
	 * GPU spatial-hash indirection buffer mapping virtual brick coordinates `(bx, by, bz)` to physical brick IDs.
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get indirectionBuffer() {

		return this._buffers.brickTable || null;

	}

	/**
	 * Active brick list buffer `(bx, by, bz, brickId)`.
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get activeBricksBuffer() {

		return this._buffers.activeBricks || null;

	}

	/**
	 * Replaces the active emitter list for the next simulation steps.
	 * @param {readonly import('./SparseGasSolver.d.ts').GasEmitterDesc[]} emitters - Emitter descriptors.
	 * @returns {this}
	 */
	setEmitters( emitters = [] ) {

		this._emitters = Array.isArray( emitters ) ? emitters.slice( 0, this.maxEmitters ) : [];
		return this;

	}

	/**
	 * Compiles SM 6.6 compute pipelines and allocates native `Texture3D` brick atlases.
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

		this._pipelines.clearTable = await compileCs( GAS_ALLOCATE_BRICKS_HLSL, 'ClearTableCS', 'GasClearTableCS' );
		this._pipelines.allocBricks = await compileCs( GAS_ALLOCATE_BRICKS_HLSL, 'AllocateFromEmittersCS', 'GasAllocBricksCS' );
		this._pipelines.buildArgs = await compileCs( GAS_ALLOCATE_BRICKS_HLSL, 'BuildIndirectArgsCS', 'GasBuildArgsCS' );
		this._pipelines.syncHalo = await compileCs( GAS_SYNC_HALO_HLSL, 'CSMain', 'GasSyncHaloCS' );
		this._pipelines.emit = await compileCs( GAS_EMIT_HLSL, 'CSMain', 'GasEmitCS' );
		this._pipelines.predictDensity = await compileCs( GAS_ADVECTION_COMBUSTION_HLSL, 'PredictDensityCS', 'GasPredictDensityCS' );
		this._pipelines.macCormack = await compileCs( GAS_ADVECTION_COMBUSTION_HLSL, 'MacCormackCombustCS', 'GasMacCormackCombustCS' );
		this._pipelines.curl = await compileCs( GAS_VORTICITY_PRESSURE_HLSL, 'VorticityCurlCS', 'GasVorticityCurlCS' );
		this._pipelines.divergence = await compileCs( GAS_VORTICITY_PRESSURE_HLSL, 'DivergenceAndVorticityForceCS', 'GasDivergenceCS' );
		this._pipelines.jacobi = await compileCs( GAS_VORTICITY_PRESSURE_HLSL, 'PressureJacobiCS', 'GasPressureJacobiCS' );
		this._pipelines.project = await compileCs( GAS_VORTICITY_PRESSURE_HLSL, 'ProjectVelocityCS', 'GasProjectVelCS' );
		await waitNextFrame( device );

		const [ w, h, d ] = this.atlasTexelDims;
		const makeTex3D = ( label ) => device.createTexture( {
			dimension: '3d',
			width: w,
			height: h,
			depth: d,
			mipLevels: 1,
			format: GpuTextureFormat.RGBA16_FLOAT,
			usage: TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.COPY_DST,
			bindless: true,
			label,
		} );

		this._densityPingPong = [ makeTex3D( 'GasDensity3D[0]' ), makeTex3D( 'GasDensity3D[1]' ) ];
		this._densityPredict = makeTex3D( 'GasDensityPredict3D' );
		this._velocityPingPong = [ makeTex3D( 'GasVelocity3D[0]' ), makeTex3D( 'GasVelocity3D[1]' ) ];
		this._pressurePingPong = [ makeTex3D( 'GasPressure3D[0]' ), makeTex3D( 'GasPressure3D[1]' ) ];
		this._curlTex = makeTex3D( 'GasCurl3D' );

		const makeBuf = ( label, sizeBytes, stride, extraUsage = 0 ) => device.createBuffer( {
			sizeBytes: Math.max( 16, sizeBytes ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | extraUsage,
			structureStride: stride,
			bindless: true,
			label,
		} );

		this._buffers.frameBuf = makeBuf( 'GasFrameBuf', this._frameF32.byteLength, 16 );
		this._buffers.brickTable = makeBuf( 'GasBrickTable', HASH_SLOTS * 16, 16 );
		this._buffers.activeBricks = makeBuf( 'GasActiveBricks', this.maxBricks * 16, 16 );
		this._buffers.brickCounter = makeBuf( 'GasBrickCounter', 16, 4 );
		this._buffers.indirectArgs = makeBuf( 'GasIndirectArgs', 16, 4, BufferUsage.INDIRECT_ARGUMENT );
		this._buffers.emitters = makeBuf( 'GasEmitters', this._emitterData.byteLength, 16 );

		this._bricksAllocated = false;
		this.compiled = true;
		return this;

	}

	/**
	 * Records one NVIDIA Flow-style sparse 3D gas & combustion step via `ExecuteIndirect`.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
	 * @param {number} [dt=0.0166666667] - Frame delta time in seconds.
	 * @returns {boolean} True when dispatches were recorded.
	 */
	step( encoder, dt = 1 / 60 ) {

		if ( this._disposed || ! this.compiled || ! encoder ) return false;
		const clampedDt = Math.max( 0.001, Math.min( 0.05, Number( dt ) || ( 1 / 60 ) ) );
		if ( ! this.device?.isNative || ! this._pipelines.macCormack ) {

			this.elapsedTime += clampedDt;
			return false;

		}

		let subDt = clampedDt;
		let substeps = 1;
		if ( this.fixedTimeStep > 0 ) {

			subDt = this.fixedTimeStep;
			const maxAcc = subDt * this.maxSubsteps;
			this._timeAccumulator = Math.min( this._timeAccumulator + clampedDt, maxAcc );
			substeps = Math.floor( this._timeAccumulator / subDt );
			if ( substeps === 0 && ! this._bricksAllocated ) {

				substeps = 1;
				this._timeAccumulator = 0;

			} else {

				this._timeAccumulator -= substeps * subDt;

			}

			if ( substeps <= 0 ) return false;

		}

		this.elapsedTime += substeps * subDt;

		const dev = this.device;
		const [ w, h, d ] = this.atlasTexelDims;
		const f = this._frameF32;
		f[ 0 ] = this.origin[ 0 ]; f[ 1 ] = this.origin[ 1 ]; f[ 2 ] = this.origin[ 2 ]; f[ 3 ] = this.voxelSize;
		f[ 4 ] = this.atlasBricks[ 0 ]; f[ 5 ] = this.atlasBricks[ 1 ]; f[ 6 ] = this.atlasBricks[ 2 ]; f[ 7 ] = this.maxBricks;
		f[ 8 ] = 1.0 / w; f[ 9 ] = 1.0 / h; f[ 10 ] = 1.0 / d; f[ 11 ] = subDt;
		f[ 12 ] = this.gravity[ 0 ]; f[ 13 ] = this.gravity[ 1 ]; f[ 14 ] = this.gravity[ 2 ]; f[ 15 ] = this.buoyancyPerTemp;
		f[ 16 ] = this.coolingRate; f[ 17 ] = this.ignitionTemp; f[ 18 ] = this.burnPerTemp; f[ 19 ] = this.burnPerFuel;
		f[ 20 ] = this.fuelPerBurn; f[ 21 ] = this.tempPerBurn; f[ 22 ] = this.smokePerBurn; f[ 23 ] = this.divergencePerBurn;
		f[ 24 ] = this.smokeFade; f[ 25 ] = this.fuelFade; f[ 26 ] = this.vorticityStrength; f[ 27 ] = this.macCormackBlend;
		f[ 28 ] = this.buoyancyPerSmoke; f[ 29 ] = 0.95; f[ 30 ] = 1.0; f[ 31 ] = this.elapsedTime;
		f[ 32 ] = this.virtualMin[ 0 ]; f[ 33 ] = this.virtualMin[ 1 ]; f[ 34 ] = this.virtualMin[ 2 ]; f[ 35 ] = 0;
		f[ 36 ] = this.virtualMax[ 0 ]; f[ 37 ] = this.virtualMax[ 1 ]; f[ 38 ] = this.virtualMax[ 2 ]; f[ 39 ] = 0;
		dev.writeBuffer( this._buffers.frameBuf, 0, f );

		const emitCount = this._emitters.length;
		for ( let i = 0; i < emitCount; i ++ ) {

			const e = this._emitters[ i ];
			const base = i * 12;
			this._emitterData[ base + 0 ] = Number( e.position?.[ 0 ] ) || 0;
			this._emitterData[ base + 1 ] = Number( e.position?.[ 1 ] ) || 0;
			this._emitterData[ base + 2 ] = Number( e.position?.[ 2 ] ) || 0;
			this._emitterData[ base + 3 ] = Math.max( this.voxelSize, Number( e.radius ?? 0.6 ) );
			this._emitterData[ base + 4 ] = Number( e.temperature ?? 1.0 );
			this._emitterData[ base + 5 ] = Number( e.fuel ?? 1.0 );
			this._emitterData[ base + 6 ] = Number( e.smoke ?? 0.8 );
			this._emitterData[ base + 7 ] = Number( e.coupleRate ?? 8.0 );
			this._emitterData[ base + 8 ] = Number( e.velocity?.[ 0 ] ) || 0;
			this._emitterData[ base + 9 ] = Number( e.velocity?.[ 1 ] ?? 1.8 );
			this._emitterData[ base + 10 ] = Number( e.velocity?.[ 2 ] ) || 0;
			this._emitterData[ base + 11 ] = Number( e.radialSpeed ?? 0.0 );

		}

		if ( emitCount > 0 ) dev.writeBuffer( this._buffers.emitters, 0, this._emitterData.subarray( 0, emitCount * 12 ) );

		const b = this._buffers;
		const frameSrv = safeDescriptorIndex( dev, b.frameBuf, 'srv' );

		// 1. Allocate sparse bricks into hash indirection table & build ExecuteIndirect args
		if ( ! this._bricksAllocated ) {

			const spanX = Math.max( 1, this.virtualMax[ 0 ] - this.virtualMin[ 0 ] + 1 );
			const spanY = Math.max( 1, this.virtualMax[ 1 ] - this.virtualMin[ 1 ] + 1 );
			const spanZ = Math.max( 1, this.virtualMax[ 2 ] - this.virtualMin[ 2 ] + 1 );
			const totalVirtual = spanX * spanY * spanZ;
			const allocConst = [
				frameSrv,
				safeDescriptorIndex( dev, b.brickTable, 'uav' ),
				safeDescriptorIndex( dev, b.activeBricks, 'uav' ),
				safeDescriptorIndex( dev, b.brickCounter, 'uav' ),
				0, 0, 0, 0,
				0, 0, 0, 0,
				0, 0, safeDescriptorIndex( dev, b.indirectArgs, 'uav' ), 0,
			];
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: b.brickTable, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.activeBricks, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.brickCounter, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: b.indirectArgs, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( { pipeline: this._pipelines.clearTable, workgroups: [ Math.ceil( HASH_SLOTS / 64 ), 1, 1 ], constants: allocConst, explicitSync: true } );
			encoder.barrier( [
				{ kind: BarrierKind.UAV, buffer: b.brickTable },
				{ kind: BarrierKind.UAV, buffer: b.brickCounter },
			] );
			encoder.dispatchCompute( { pipeline: this._pipelines.allocBricks, workgroups: [ Math.ceil( totalVirtual / 64 ), 1, 1 ], constants: allocConst, explicitSync: true } );
			encoder.barrier( [
				{ kind: BarrierKind.UAV, buffer: b.brickCounter },
				{ kind: BarrierKind.UAV, buffer: b.brickTable },
				{ kind: BarrierKind.UAV, buffer: b.activeBricks },
			] );
			encoder.dispatchCompute( { pipeline: this._pipelines.buildArgs, workgroups: [ 1, 1, 1 ], constants: allocConst, explicitSync: true } );
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: b.brickCounter, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: b.brickTable, state: ResourceState.SHADER_READ_ALL },
				{ kind: BarrierKind.TRANSITION, buffer: b.activeBricks, state: ResourceState.SHADER_READ_ALL },
				{ kind: BarrierKind.TRANSITION, buffer: b.indirectArgs, state: ResourceState.INDIRECT_ARGUMENT },
			] );
			this._bricksAllocated = true;

		}

		const tableSrv = safeDescriptorIndex( dev, b.brickTable, 'srv' );
		const activeSrv = safeDescriptorIndex( dev, b.activeBricks, 'srv' );
		const counterSrv = safeDescriptorIndex( dev, b.brickCounter, 'srv' );
		const emitSrv = safeDescriptorIndex( dev, b.emitters, 'srv' );

		const runIndirect = ( pipeline, constants ) => {

			encoder.executeIndirect( {
				kind: 'compute',
				pipeline,
				argsBuffer: b.indirectArgs,
				argsOffsetBytes: 0,
				maxCommandCount: 1,
				constants,
				explicitSync: true,
			} );

		};

		const syncHalo = ( tex ) => {

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: tex, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.UAV, texture: tex },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.syncHalo,
				workgroups: [ 3, 3, 3 * this.maxBricks ],
				constants: [ frameSrv, tableSrv, activeSrv, counterSrv, 0, safeDescriptorIndex( dev, tex, 'uav' ), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 ],
				explicitSync: true,
			} );
			encoder.barrier( [
				{ kind: BarrierKind.UAV, texture: tex },
			] );

		};

		for ( let sub = 0; sub < substeps; sub ++ ) {

			const dIn = this._densityPingPong[ this._densIdx ];
			const dOut = this._densityPingPong[ 1 - this._densIdx ];
			const vIn = this._velocityPingPong[ this._velIdx ];
			const vOut = this._velocityPingPong[ 1 - this._velIdx ];

			// 2. Emit fuel / temperature / smoke / velocity impulses into current Texture3D
			if ( emitCount > 0 ) {

				encoder.barrier( [
					{ kind: BarrierKind.TRANSITION, texture: dIn, state: ResourceState.UNORDERED_ACCESS },
					{ kind: BarrierKind.TRANSITION, texture: vIn, state: ResourceState.UNORDERED_ACCESS },
				] );
				runIndirect( this._pipelines.emit, [
					frameSrv, tableSrv, activeSrv, counterSrv,
					0, safeDescriptorIndex( dev, dIn, 'uav' ), 0, 0,
					safeDescriptorIndex( dev, vIn, 'uav' ), 0, 0, 0,
					emitSrv, emitCount, 0, 0,
				] );

			}

			// 3. Sync 1-voxel brick halos for hardware trilinear advection
			syncHalo( dIn );
			syncHalo( vIn );

			// 4. MacCormack Step 1 (Semi-Lagrangian Predict) + Step 2 (Correction + Combustion + Buoyancy)
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: dIn, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: vIn, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: this._densityPredict, state: ResourceState.UNORDERED_ACCESS },
			] );
			runIndirect( this._pipelines.predictDensity, [
				frameSrv, tableSrv, activeSrv, counterSrv,
				safeDescriptorIndex( dev, dIn, 'srv' ), safeDescriptorIndex( dev, this._densityPredict, 'uav' ),
				0, safeDescriptorIndex( dev, vIn, 'srv' ),
				0, 0, 0, 0, 0, 0, 0, 0,
			] );
			syncHalo( this._densityPredict );

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: this._densityPredict, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: dOut, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, texture: vOut, state: ResourceState.UNORDERED_ACCESS },
			] );
			runIndirect( this._pipelines.macCormack, [
				frameSrv, tableSrv, activeSrv, counterSrv,
				safeDescriptorIndex( dev, dIn, 'srv' ), safeDescriptorIndex( dev, dOut, 'uav' ),
				safeDescriptorIndex( dev, this._densityPredict, 'srv' ), safeDescriptorIndex( dev, vIn, 'srv' ),
				safeDescriptorIndex( dev, vOut, 'uav' ), 0, 0, 0, 0, 0, 0, 0,
			] );
			this._densIdx = 1 - this._densIdx;
			this._velIdx = 1 - this._velIdx;

			// 5. Vorticity Confinement + Divergence
			const vCurr = this._velocityPingPong[ this._velIdx ];
			const vNext = this._velocityPingPong[ 1 - this._velIdx ];
			syncHalo( vCurr );
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: vCurr, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: this._curlTex, state: ResourceState.UNORDERED_ACCESS },
			] );
			runIndirect( this._pipelines.curl, [
				frameSrv, tableSrv, activeSrv, counterSrv,
				0, 0, 0, safeDescriptorIndex( dev, vCurr, 'srv' ),
				0, 0, 0, safeDescriptorIndex( dev, this._curlTex, 'uav' ),
				0, 0, 0, 0,
			] );
			syncHalo( this._curlTex );

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: this._curlTex, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: vNext, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, texture: this._pressurePingPong[ 0 ], state: ResourceState.UNORDERED_ACCESS },
			] );
			runIndirect( this._pipelines.divergence, [
				frameSrv, tableSrv, activeSrv, counterSrv,
				0, 0, 0, safeDescriptorIndex( dev, vCurr, 'srv' ),
				safeDescriptorIndex( dev, vNext, 'uav' ), 0,
				safeDescriptorIndex( dev, this._pressurePingPong[ 0 ], 'uav' ),
				safeDescriptorIndex( dev, this._curlTex, 'srv' ),
				0, 0, 0, 0,
			] );
			this._velIdx = 1 - this._velIdx;

			// 6. Pressure Jacobi iterations (exact NVIDIA Flow 6-neighbor stencil)
			let pRead = 0;
			for ( let it = 0; it < this.pressureIterations; it ++ ) {

				const pSrc = this._pressurePingPong[ pRead ];
				const pDst = this._pressurePingPong[ 1 - pRead ];
				syncHalo( pSrc );
				encoder.barrier( [
					{ kind: BarrierKind.TRANSITION, texture: pSrc, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, texture: pDst, state: ResourceState.UNORDERED_ACCESS },
				] );
				runIndirect( this._pipelines.jacobi, [
					frameSrv, tableSrv, activeSrv, counterSrv,
					0, 0, 0, 0,
					0, safeDescriptorIndex( dev, pSrc, 'srv' ), safeDescriptorIndex( dev, pDst, 'uav' ), 0,
					0, 0, 0, 0,
				] );
				pRead = 1 - pRead;

			}

			// 7. Velocity projection (subtract pressure gradient)
			const pFinal = this._pressurePingPong[ pRead ];
			syncHalo( pFinal );
			const vPreProj = this._velocityPingPong[ this._velIdx ];
			const vFinal = this._velocityPingPong[ 1 - this._velIdx ];
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: pFinal, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: vPreProj, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: vFinal, state: ResourceState.UNORDERED_ACCESS },
			] );
			runIndirect( this._pipelines.project, [
				frameSrv, tableSrv, activeSrv, counterSrv,
				0, 0, 0, safeDescriptorIndex( dev, vPreProj, 'srv' ),
				safeDescriptorIndex( dev, vFinal, 'uav' ), safeDescriptorIndex( dev, pFinal, 'srv' ), 0, 0,
				0, 0, 0, 0,
			] );
			this._velIdx = 1 - this._velIdx;

		}

		// 8. Sync final density halo for seamless raymarch tricubic sampling
		const finalDens = this._densityPingPong[ this._densIdx ];
		const finalVel = this._velocityPingPong[ this._velIdx ];
		syncHalo( finalDens );
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: finalDens, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, texture: finalVel, state: ResourceState.SHADER_READ_ALL },
		] );
		return true;

	}

	/**
	 * Safely retires all native `Texture3D` and buffer resources owned by this solver.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional owning renderer.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		this._disposed = true;
		this.compiled = false;
		const dev = this.device;
		for ( const t of this._densityPingPong ) retireGpuResource( dev, renderer, t );
		retireGpuResource( dev, renderer, this._densityPredict );
		for ( const t of this._velocityPingPong ) retireGpuResource( dev, renderer, t );
		for ( const t of this._pressurePingPong ) retireGpuResource( dev, renderer, t );
		retireGpuResource( dev, renderer, this._curlTex );
		for ( const buf of Object.values( this._buffers ) ) retireGpuResource( dev, renderer, buf );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( dev, renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( dev, renderer, sh );
		this._densityPingPong = [ null, null ];
		this._velocityPingPong = [ null, null ];
		this._pressurePingPong = [ null, null ];
		this._densityPredict = null;
		this._curlTex = null;
		this._buffers = {};
		this._pipelines = {};
		this._shaders = [];
		this.device = null;

	}

}
