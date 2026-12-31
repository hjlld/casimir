import { BarrierKind, BufferUsage, ResourceState } from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { resolveParticleTextureSrv, retireGpuResource, safeDescriptorIndex } from '../common/ParticleResourceUtils.mjs';
import { IMPORTANCE_CLEAR_HLSL, IMPORTANCE_SCAN_HLSL } from './GpuImportanceEmitterShaders.mjs';

const CANDIDATE_STRIDE_BYTES = 32; // 2 x float4: posEnergy, velNormal

/**
 * Atomic 2D GPU Stream-Compacted Importance Emitter Map.
 *
 * Scans an ocean FFT (+ optional local wake + seawall impact AABBs) or any custom 2D density mask
 * on the GPU and compacts strictly qualifying high-energy spawn points into `candidatesBuffer`,
 * eliminating uniform random cotton-ball blankets over flat water.
 */
export class GpuImportanceEmitterMap {

	/**
	 * Creates a GpuImportanceEmitterMap.
	 * @param {import('./GpuImportanceEmitterMap.d.ts').GpuImportanceEmitterMapOptions} [options={}] - Grid resolution, bounds, thresholds, and impact boxes.
	 */
	constructor( options = {} ) {

		this.gridResolution = Math.max( 16, Math.min( 256, Math.trunc( Number( options.gridResolution ?? 96 ) ) ) );
		this.maxCandidates = Math.max( 256, Math.min( 65536, Math.trunc( Number( options.maxCandidates ?? 8192 ) ) ) );
		this.center = Array.isArray( options.center ) ? options.center.slice( 0, 3 ) : [ 0, 0, 0 ];
		this.extents = Array.isArray( options.extents ) ? options.extents.slice( 0, 3 ) : [ 20, 1, 20 ];
		this.seaLevel = Number( options.seaLevel ?? 0.0 );
		this.foamThreshold = Number( options.foamThreshold ?? 0.32 );
		this.crestHeightMin = Number( options.crestHeightMin ?? 0.22 );
		this.minScore = Number( options.minScore ?? 0.35 );
		this.seawallBand = Number( options.seawallBand ?? 1.25 );
		this.seawallSprayBoost = Number( options.seawallSprayBoost ?? 1.25 );
		this.sprayBoost = Number( options.sprayBoost ?? 1.0 );
		this.wind = Array.isArray( options.wind ) ? options.wind.slice( 0, 3 ) : [ 2.0, 0.25, 0.8 ];
		this.impactBoxes = Array.isArray( options.impactBoxes ) ? options.impactBoxes.slice( 0, 8 ) : [];

		this._ocean = null;
		this._densityTexture2D = options.densityTexture2D || null;
		this.device = null;
		this.compiled = false;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._frameF32 = new Float32Array( 14 * 4 );
		this._frameSeed = 0;
		this._disposed = false;

	}

	/**
	 * Dense compacted `StructuredBuffer<SpawnCandidate>` (32 bytes each: posEnergy, velNormal).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get candidatesBuffer() {

		return this._buffers.candidates || null;

	}

	/**
	 * Atomic counter buffer (`[candidateCount, maxCandidates, 0, 0]`).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get counterBuffer() {

		return this._buffers.counter || null;

	}

	/**
	 * Binds ocean FFT and optional local wake textures.
	 * @param {import('../solver/GpuParticleSolver.d.ts').OceanFieldBinding | null} ocean - Ocean handles and cascade scales.
	 * @returns {this}
	 */
	setOceanField( ocean ) {

		this._ocean = ocean || null;
		return this;

	}

	/**
	 * Binds a generic 2D density mask texture (Three.js Texture or native TextureResource).
	 * @param {import('../../../index.d.ts').Texture | import('@casimir-gpu/gpu').TextureResource | null} tex - 2D mask texture.
	 * @returns {this}
	 */
	setDensityTexture2D( tex ) {

		this._densityTexture2D = tex || null;
		return this;

	}

	/**
	 * Sets up to 8 2D world obstacle footprints `[minX, minZ, maxX, maxZ]` for seawall wave-impact emission.
	 * @param {Array<readonly [number, number, number, number]>} boxes - World XZ AABBs.
	 * @returns {this}
	 */
	setImpactBoxes( boxes = [] ) {

		this.impactBoxes = Array.isArray( boxes ) ? boxes.slice( 0, 8 ) : [];
		return this;

	}

	/**
	 * Compiles SM 6.6 importance scan pipelines and allocates candidate buffers.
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

		const compileCs = async ( source, label ) => {

			const sh = device.createShaderModule( {
				source, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6', hlslVersion: 2021, optimizationLevel: 3, label,
			} );
			await waitShaderDiagnostic( device, sh, label );
			const pso = device.createComputePipeline( { shader: sh, bindless: true, label } );
			this._shaders.push( sh );
			return pso;

		};

		this._pipelines.clear = await compileCs( IMPORTANCE_CLEAR_HLSL, 'ImportanceClearCS' );
		this._pipelines.scan = await compileCs( IMPORTANCE_SCAN_HLSL, 'ImportanceScanCS' );
		await waitNextFrame( device );

		const makeBuf = ( label, sizeBytes, stride ) => device.createBuffer( {
			sizeBytes: Math.max( 16, sizeBytes ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: stride,
			bindless: true,
			label,
		} );

		this._buffers.frameBuf = makeBuf( 'ImportanceFrameBuf', this._frameF32.byteLength, 16 );
		this._buffers.candidates = makeBuf( 'ImportanceCandidates', this.maxCandidates * CANDIDATE_STRIDE_BYTES, CANDIDATE_STRIDE_BYTES );
		this._buffers.counter = makeBuf( 'ImportanceCounter', 16, 4 );
		this.compiled = true;
		return this;

	}

	/**
	 * Records the 2D importance scan and stream compaction into `candidatesBuffer`.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer for Three.js texture resolution.
	 * @returns {boolean} True when recorded on GPU.
	 */
	update( encoder, renderer = null ) {

		if ( ! this.compiled || this._disposed || ! this.device?.isNative ) return false;
		const dev = this.device;
		const o = this._ocean;
		const hasOcean = Boolean( o?.displacementTexture?.handle && o?.gradientFoamTexture?.handle );
		const hasLocal = Boolean( o?.localWaveTexture?.handle );
		const densitySrv = resolveParticleTextureSrv( dev, renderer, this._densityTexture2D );
		if ( ! hasOcean && densitySrv === 0 ) return false;

		const f = this._frameF32;
		f.fill( 0 );
		f[ 0 ] = this.center[ 0 ]; f[ 1 ] = Number( o?.seaLevel ?? this.seaLevel ); f[ 2 ] = this.center[ 2 ]; f[ 3 ] = Number( o?.foamThreshold ?? this.foamThreshold );
		f[ 4 ] = this.extents[ 0 ]; f[ 5 ] = this.crestHeightMin; f[ 6 ] = this.extents[ 2 ]; f[ 7 ] = this.seawallBand;
		f[ 8 ] = this.wind[ 0 ]; f[ 9 ] = this.wind[ 1 ]; f[ 10 ] = this.wind[ 2 ]; f[ 11 ] = Number( o?.sprayBoost ?? this.sprayBoost );
		const sc = o?.cascadeScales || [ 250, 50, 10, 2 ];
		f[ 12 ] = sc[ 0 ]; f[ 13 ] = sc[ 1 ]; f[ 14 ] = sc[ 2 ]; f[ 15 ] = sc[ 3 ];
		f[ 16 ] = Number( o?.localCenterX ?? 0 );
		f[ 17 ] = Number( o?.localCenterZ ?? 0 );
		f[ 18 ] = o?.localDomainSize ? ( 1.0 / Math.max( 0.1, Number( o.localDomainSize ) ) ) : 0;
		f[ 19 ] = this.seawallSprayBoost;
		f[ 20 ] = this.minScore;
		const boxCount = Math.min( 8, this.impactBoxes.length );
		for ( let i = 0; i < boxCount; i ++ ) {

			const b = this.impactBoxes[ i ];
			const base = ( 6 + i ) * 4;
			f[ base + 0 ] = Number( b[ 0 ] ) || 0;
			f[ base + 1 ] = Number( b[ 1 ] ) || 0;
			f[ base + 2 ] = Number( b[ 2 ] ) || 0;
			f[ base + 3 ] = Number( b[ 3 ] ) || 0;

		}

		dev.writeBuffer( this._buffers.frameBuf, 0, f );

		const frameSrv = safeDescriptorIndex( dev, this._buffers.frameBuf, 'srv' );
		const candUav = safeDescriptorIndex( dev, this._buffers.candidates, 'uav' );
		const cntUav = safeDescriptorIndex( dev, this._buffers.counter, 'uav' );
		const dispSrv = hasOcean ? safeDescriptorIndex( dev, o.displacementTexture, 'srv' ) : 0;
		const gfSrv = hasOcean ? safeDescriptorIndex( dev, o.gradientFoamTexture, 'srv' ) : 0;
		const localSrv = hasLocal ? safeDescriptorIndex( dev, o.localWaveTexture, 'srv' ) : 0;
		const modeFlags = ( hasOcean ? 1 : 0 ) | ( hasLocal ? 2 : 0 ) | ( densitySrv > 0 ? 4 : 0 );
		const seed = ( ++ this._frameSeed ) >>> 0;

		const constants = [
			frameSrv, candUav, cntUav, this.maxCandidates,
			dispSrv, gfSrv, localSrv, densitySrv,
			this.gridResolution, seed, modeFlags, boxCount,
		];

		const barriers = [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.frameBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.candidates, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.counter, state: ResourceState.UNORDERED_ACCESS },
		];
		if ( hasOcean ) {

			barriers.push(
				{ kind: BarrierKind.TRANSITION, texture: o.displacementTexture, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: o.gradientFoamTexture, state: ResourceState.SHADER_READ_NON_PIXEL },
			);

		}

		if ( hasLocal ) barriers.push( { kind: BarrierKind.TRANSITION, texture: o.localWaveTexture, state: ResourceState.SHADER_READ_NON_PIXEL } );

		encoder.barrier( barriers );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.clear,
			workgroups: [ 1, 1, 1 ],
			constants,
			explicitSync: true,
		} );
		encoder.barrier( [ { kind: BarrierKind.UAV, buffer: this._buffers.counter } ] );
		const groups = Math.ceil( this.gridResolution / 8 );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.scan,
			workgroups: [ groups, groups, 1 ],
			constants,
			explicitSync: true,
		} );
		return true;

	}

	/**
	 * Releases GPU buffers and pipelines.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		if ( this._disposed ) return;
		this._disposed = true;
		for ( const buf of Object.values( this._buffers ) ) retireGpuResource( this.device, renderer, buf );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( this.device, renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( this.device, renderer, sh );
		this._buffers = {};
		this._pipelines = {};
		this._shaders = [];
		this.compiled = false;

	}

}
