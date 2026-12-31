import {
	BarrierKind,
	BarrierResourceKind,
	BufferUsage,
	GpuTextureFormat,
	ResourceState,
	TextureUsage,
} from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import {
	BeaufortPreset,
	DEFAULT_OCEAN_CASCADE_SCALES,
	floatToU32,
	splitFloat32Time,
} from '../common/FluidConstants.mjs';
import {
	generateDeterministicGaussianField,
	retireGpuResource,
	safeDescriptorIndex,
} from '../common/FluidResourceUtils.mjs';
import {
	OCEAN_ARRAY_MIPMAP_HLSL,
	OCEAN_COLUMNS_AND_DISPLACE_HLSL,
	OCEAN_GRADIENTS_FOAM_HLSL,
	OCEAN_HT_AND_ROWS_HLSL,
	OCEAN_UPDATE_H0_HLSL,
} from './OceanFftShaders.mjs';

function clampPowerOfTwo( value, minVal, maxVal ) {

	let n = Math.max( minVal, Math.min( maxVal, Math.trunc( Number( value ) || 256 ) ) );
	let p = minVal;
	while ( p * 2 <= n ) p *= 2;
	return p;

}

function computeMipCount( size ) {

	let mips = 1;
	let s = Math.max( 1, size );
	while ( s > 1 ) {

		s >>= 1;
		mips ++;

	}

	return mips;

}

/**
 * Atomic, renderer-agnostic 4-cascade Dual-JONSWAP Ocean FFT GPU solver.
 * Ported from NVIDIA WaveWorks 2.2 (MIT License) onto Casimir Bindless SM 6.6 Compute.
 *
 * Exposes raw native GPU textures (`displacementTexture`, `gradientFoamTexture`, `momentsTexture`)
 * that can be consumed by `OceanSurfacePass` OR bound directly into any custom `HLSLMaterial` / `NodeMaterial`.
 */
export class OceanFftSolver {

	/**
	 * Creates an OceanFftSolver instance.
	 * @param {import('./OceanFftSolver.d.ts').OceanFftSolverOptions} [options] - Resolution, cascade scales, and Beaufort/JONSWAP parameters.
	 */
	constructor( options = {} ) {

		const preset = options.preset || BeaufortPreset.MODERATE;
		this.resolution = clampPowerOfTwo( options.resolution ?? 256, 64, 256 );
		this.mipLevels = computeMipCount( this.resolution );
		this.seed = Math.trunc( Number( options.seed ?? 1337 ) );

		const rawScales = Array.isArray( options.cascadeScales ) && options.cascadeScales.length === 4
			? options.cascadeScales
			: DEFAULT_OCEAN_CASCADE_SCALES;
		this.cascadeScales = [
			Math.max( 1.0, Number( rawScales[ 0 ] ) || 250.0 ),
			Math.max( 0.5, Number( rawScales[ 1 ] ) || 50.0 ),
			Math.max( 0.25, Number( rawScales[ 2 ] ) || 10.0 ),
			Math.max( 0.1, Number( rawScales[ 3 ] ) || 2.0 ),
		];

		this.windSpeed = Number( options.windSpeed ?? preset.windSpeed );
		this.fetch = Number( options.fetch ?? preset.fetch );
		this.peaking = Number( options.peaking ?? preset.peaking );
		this.windDependency = Number( options.windDependency ?? preset.windDependency );
		this.windDirection = Number( options.windDirection ?? 0.45 );
		this.choppiness = Number( options.choppiness ?? preset.choppiness );
		this.amplitudeScale = Number( options.amplitudeScale ?? 1.0 );
		this.swellWindSpeed = Number( options.swellWindSpeed ?? preset.swellWindSpeed );
		this.swellFetch = Number( options.swellFetch ?? Math.max( 200000.0, this.fetch * 2.0 ) );
		this.swellDirection = Number( options.swellDirection ?? ( this.windDirection + 0.65 ) );
		this.swellScale = Number( options.swellScale ?? preset.swellScale );
		this.smallWavesCutoffLength = Number( options.smallWavesCutoffLength ?? 0.04 );
		this.smallWavesCutoffPower = Number( options.smallWavesCutoffPower ?? 0.5 );

		this.foamThreshold = Number( options.foamThreshold ?? preset.foamThreshold );
		this.foamGeneration = Number( options.foamGeneration ?? preset.foamGeneration );
		this.foamTemporalDissipation = Number( options.foamTemporalDissipation ?? preset.foamDissipation );
		this.foamSpatialDissipation = Number( options.foamSpatialDissipation ?? ( 1.0 / this.resolution ) );
		this.timeScale = Number( options.timeScale ?? 1.0 );

		this.elapsedTime = 0;
		this.compiled = false;
		this.device = null;

		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._displacementTex = null;
		this._gradFoamPingPong = [ null, null ];
		this._momentsTex = null;
		this._gradWriteIndex = 0;
		this._h0Dirty = true;
		this._disposed = false;
		this._constants = new Uint32Array( 64 );

	}

	/**
	 * Current 4-layer `Texture2DArray` storing `(dx, dy_height, dz, 0)` world displacement in meters.
	 * @type {import('@casimir-gpu/gpu').TextureResource | null}
	 */
	get displacementTexture() {

		return this._displacementTex;

	}

	/**
	 * Current mipmapped 4-layer `Texture2DArray` storing `(gradX, gradZ, Jacobian, foamEnergy)`.
	 * @type {import('@casimir-gpu/gpu').TextureResource | null}
	 */
	get gradientFoamTexture() {

		return this._gradFoamPingPong[ this._gradWriteIndex ];

	}

	/**
	 * Current mipmapped 4-layer `Texture2DArray` storing second-order slope moments `(gx^2, gz^2, gx*gz, 1)` for anti-aliased specular.
	 * @type {import('@casimir-gpu/gpu').TextureResource | null}
	 */
	get momentsTexture() {

		return this._momentsTex;

	}

	/**
	 * Updates spectrum or foam parameters. Marks H0 dirty only when spectral inputs change.
	 * @param {Partial<import('./OceanFftSolver.d.ts').OceanFftSolverOptions>} params - Updated parameters.
	 * @returns {this}
	 */
	setParameters( params = {} ) {

		if ( params.preset ) {

			const p = params.preset;
			this.windSpeed = p.windSpeed;
			this.fetch = p.fetch;
			this.peaking = p.peaking;
			this.windDependency = p.windDependency;
			this.choppiness = p.choppiness;
			this.swellWindSpeed = p.swellWindSpeed;
			this.swellScale = p.swellScale;
			this.foamThreshold = p.foamThreshold;
			this.foamGeneration = p.foamGeneration;
			this.foamTemporalDissipation = p.foamDissipation;
			this._h0Dirty = true;

		}

		const spectralKeys = [
			'windSpeed', 'fetch', 'peaking', 'windDependency', 'windDirection',
			'amplitudeScale', 'swellWindSpeed', 'swellFetch', 'swellDirection',
			'swellScale', 'smallWavesCutoffLength', 'smallWavesCutoffPower',
		];
		for ( const key of spectralKeys ) {

			if ( params[ key ] !== undefined && Number( params[ key ] ) !== this[ key ] ) {

				this[ key ] = Number( params[ key ] );
				this._h0Dirty = true;

			}

		}

		if ( Array.isArray( params.cascadeScales ) && params.cascadeScales.length === 4 ) {

			for ( let i = 0; i < 4; i ++ ) this.cascadeScales[ i ] = Math.max( 0.1, Number( params.cascadeScales[ i ] ) || this.cascadeScales[ i ] );
			this._h0Dirty = true;

		}

		if ( params.choppiness !== undefined ) this.choppiness = Number( params.choppiness );
		if ( params.foamThreshold !== undefined ) this.foamThreshold = Number( params.foamThreshold );
		if ( params.foamGeneration !== undefined ) this.foamGeneration = Number( params.foamGeneration );
		if ( params.foamTemporalDissipation !== undefined ) this.foamTemporalDissipation = Number( params.foamTemporalDissipation );
		if ( params.foamSpatialDissipation !== undefined ) this.foamSpatialDissipation = Number( params.foamSpatialDissipation );
		if ( params.timeScale !== undefined ) this.timeScale = Number( params.timeScale );
		return this;

	}

	/**
	 * Computes non-overlapping spectral wavenumber windows `[winIn, winOut]` for the 4 cascades.
	 * @returns {{ winIn: [number, number, number, number], winOut: [number, number, number, number] }}
	 */
	computeCascadeWindows() {

		const half = this.resolution * 0.5;
		const c = this.cascadeScales;
		const ratio01 = c[ 0 ] / Math.max( c[ 1 ], 1e-4 );
		const ratio12 = c[ 1 ] / Math.max( c[ 2 ], 1e-4 );
		const ratio23 = c[ 2 ] / Math.max( c[ 3 ], 1e-4 );
		const winOut0 = half;
		const winIn1 = Math.max( 1.0, winOut0 / ratio01 );
		const winOut1 = half;
		const winIn2 = Math.max( 1.0, winOut1 / ratio12 );
		const winOut2 = half;
		const winIn3 = Math.max( 1.0, winOut2 / ratio23 );
		const winOut3 = half;
		return {
			winIn: [ 0.5, winIn1, winIn2, winIn3 ],
			winOut: [ winOut0, winOut1, winOut2, winOut3 ],
		};

	}

	/**
	 * Compiles SM 6.6 compute pipelines and allocates 4-cascade GPU resources.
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

			const shader = device.createShaderModule( {
				source,
				stage: 'compute',
				entryPoint: 'CSMain',
				target: 'cs_6_6',
				label,
			} );
			await waitShaderDiagnostic( device, shader, label );
			const pipeline = device.createComputePipeline( { shader, bindless: true, label } );
			this._shaders.push( shader );
			return pipeline;

		};

		this._pipelines.updateH0 = await compileCs( OCEAN_UPDATE_H0_HLSL, 'OceanUpdateH0CS' );
		this._pipelines.htAndRows = await compileCs( OCEAN_HT_AND_ROWS_HLSL, 'OceanHtAndRowsCS' );
		this._pipelines.columnsDisplace = await compileCs( OCEAN_COLUMNS_AND_DISPLACE_HLSL, 'OceanColumnsDisplaceCS' );
		this._pipelines.gradientsFoam = await compileCs( OCEAN_GRADIENTS_FOAM_HLSL, 'OceanGradientsFoamCS' );
		this._pipelines.mipmap = await compileCs( OCEAN_ARRAY_MIPMAP_HLSL, 'OceanArrayMipmapCS' );
		await waitNextFrame( device );

		const res = this.resolution;
		const resP1 = res + 1;
		const gauss = generateDeterministicGaussianField( res, this.seed );

		this._buffers.gauss = device.createBuffer( {
			sizeBytes: gauss.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 8,
			bindless: true,
			label: 'OceanGaussNoise',
		} );
		device.writeBuffer( this._buffers.gauss, 0, gauss );

		this._buffers.h0 = device.createBuffer( {
			sizeBytes: 4 * resP1 * resP1 * 8,
			usage: BufferUsage.STORAGE,
			structureStride: 8,
			bindless: true,
			label: 'OceanH0Cascades',
		} );
		this._buffers.omega = device.createBuffer( {
			sizeBytes: 4 * res * res * 4,
			usage: BufferUsage.STORAGE,
			structureStride: 4,
			bindless: true,
			label: 'OceanOmegaCascades',
		} );
		this._buffers.ht = device.createBuffer( {
			sizeBytes: 4 * res * res * 8,
			usage: BufferUsage.STORAGE,
			structureStride: 8,
			bindless: true,
			label: 'OceanHtScratch',
		} );
		this._buffers.dt = device.createBuffer( {
			sizeBytes: 4 * res * res * 16,
			usage: BufferUsage.STORAGE,
			structureStride: 16,
			bindless: true,
			label: 'OceanDtScratch',
		} );

		const arrayUsage = TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.COPY_DST;
		this._displacementTex = device.createTexture( {
			width: res,
			height: res,
			arrayLayers: 4,
			mipLevels: 1,
			format: GpuTextureFormat.RGBA16_FLOAT,
			usage: arrayUsage,
			bindless: true,
			label: 'OceanDisplacementArray',
		} );
		this._gradFoamPingPong = [ 0, 1 ].map( ( idx ) => device.createTexture( {
			width: res,
			height: res,
			arrayLayers: 4,
			mipLevels: this.mipLevels,
			format: GpuTextureFormat.RGBA16_FLOAT,
			usage: arrayUsage,
			bindless: true,
			label: `OceanGradFoamArray[${idx}]`,
		} ) );
		this._momentsTex = device.createTexture( {
			width: res,
			height: res,
			arrayLayers: 4,
			mipLevels: this.mipLevels,
			format: GpuTextureFormat.RGBA16_FLOAT,
			usage: arrayUsage,
			bindless: true,
			label: 'OceanMomentsArray',
		} );

		this._h0Dirty = true;
		this.compiled = true;
		return this;

	}

	/**
	 * Records one ocean FFT simulation step onto the provided command encoder.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
	 * @param {number} [dt=0.0166666667] - Frame delta time in seconds.
	 * @returns {boolean} True if GPU dispatches were recorded.
	 */
	step( encoder, dt = 1 / 60 ) {

		if ( this._disposed || ! this.compiled || ! encoder ) return false;
		const clampedDt = Math.max( 0, Math.min( 0.1, Number( dt ) || 0 ) );
		this.elapsedTime += clampedDt * this.timeScale;
		if ( ! this.device?.isNative || ! this._pipelines.htAndRows ) return false;

		const dev = this.device;
		const res = this.resolution;
		const log2Res = Math.round( Math.log2( res ) );
		const shiftBits = 32 - log2Res;
		const c = this._constants;

		// 1. Recompute H0 + Omega only when spectrum parameters changed
		if ( this._h0Dirty ) {

			const { winIn, winOut } = this.computeCascadeWindows();
			c.fill( 0 );
			c[ 0 ] = res;
			c[ 1 ] = safeDescriptorIndex( dev, this._buffers.gauss, 'srv' );
			c[ 2 ] = safeDescriptorIndex( dev, this._buffers.h0, 'uav' );
			c[ 3 ] = safeDescriptorIndex( dev, this._buffers.omega, 'uav' );
			for ( let i = 0; i < 4; i ++ ) c[ 4 + i ] = floatToU32( this.cascadeScales[ i ] );
			for ( let i = 0; i < 4; i ++ ) c[ 8 + i ] = floatToU32( winIn[ i ] );
			for ( let i = 0; i < 4; i ++ ) c[ 12 + i ] = floatToU32( winOut[ i ] );
			c[ 16 ] = floatToU32( this.windSpeed );
			c[ 17 ] = floatToU32( this.fetch );
			c[ 18 ] = floatToU32( this.peaking );
			c[ 19 ] = floatToU32( this.windDependency );
			c[ 20 ] = floatToU32( Math.cos( this.windDirection ) );
			c[ 21 ] = floatToU32( Math.sin( this.windDirection ) );
			c[ 22 ] = floatToU32( this.amplitudeScale );
			c[ 23 ] = floatToU32( this.swellScale );
			c[ 24 ] = floatToU32( this.swellWindSpeed );
			c[ 25 ] = floatToU32( this.swellFetch );
			c[ 26 ] = floatToU32( Math.cos( this.swellDirection ) );
			c[ 27 ] = floatToU32( Math.sin( this.swellDirection ) );
			c[ 28 ] = floatToU32( this.smallWavesCutoffLength );
			c[ 29 ] = floatToU32( this.smallWavesCutoffPower );

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.h0, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.omega, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.updateH0,
				workgroups: [ 1, res, 4 ],
				constants: Array.from( c.subarray( 0, 32 ) ),
				explicitSync: true,
			} );
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.h0, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.omega, state: ResourceState.SHADER_READ_NON_PIXEL },
			] );
			this._h0Dirty = false;

		}

		// 2. Time-spectrum evolution + Row IFFT
		const [ timeHi, timeLo ] = splitFloat32Time( this.elapsedTime );
		c.fill( 0 );
		c[ 0 ] = res;
		c[ 1 ] = shiftBits;
		c[ 2 ] = safeDescriptorIndex( dev, this._buffers.h0, 'srv' );
		c[ 3 ] = safeDescriptorIndex( dev, this._buffers.omega, 'srv' );
		c[ 4 ] = safeDescriptorIndex( dev, this._buffers.ht, 'uav' );
		c[ 5 ] = safeDescriptorIndex( dev, this._buffers.dt, 'uav' );
		c[ 6 ] = floatToU32( timeHi );
		c[ 7 ] = floatToU32( timeLo );

		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.ht, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.dt, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.htAndRows,
			workgroups: [ 1, res, 4 ],
			constants: Array.from( c.subarray( 0, 16 ) ),
			explicitSync: true,
		} );

		// 3. Column IFFT + write Displacement Texture2DArray
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.ht, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.dt, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: this._displacementTex, state: ResourceState.UNORDERED_ACCESS },
		] );
		c[ 0 ] = res;
		c[ 1 ] = shiftBits;
		c[ 2 ] = safeDescriptorIndex( dev, this._buffers.ht, 'srv' );
		c[ 3 ] = safeDescriptorIndex( dev, this._buffers.dt, 'srv' );
		c[ 4 ] = safeDescriptorIndex( dev, this._displacementTex, 'uav' );
		c[ 5 ] = floatToU32( this.choppiness );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.columnsDisplace,
			workgroups: [ 1, res, 4 ],
			constants: Array.from( c.subarray( 0, 16 ) ),
			explicitSync: true,
		} );

		// 4. Lateral-displacement Gradients, Jacobian Folding, Foam, and Second-Order Moments
		const prevGradTex = this._gradFoamPingPong[ this._gradWriteIndex ];
		this._gradWriteIndex = 1 - this._gradWriteIndex;
		const nextGradTex = this._gradFoamPingPong[ this._gradWriteIndex ];

		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: this._displacementTex, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, texture: prevGradTex, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, texture: nextGradTex, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, texture: this._momentsTex, state: ResourceState.UNORDERED_ACCESS },
		] );
		c[ 0 ] = res;
		c[ 1 ] = safeDescriptorIndex( dev, this._displacementTex, 'srv' );
		c[ 2 ] = safeDescriptorIndex( dev, prevGradTex, 'srv' );
		c[ 3 ] = safeDescriptorIndex( dev, nextGradTex, 'uav', 0 );
		c[ 4 ] = safeDescriptorIndex( dev, this._momentsTex, 'uav', 0 );
		for ( let i = 0; i < 4; i ++ ) c[ 8 + i ] = floatToU32( this.cascadeScales[ i ] );
		c[ 12 ] = floatToU32( this.foamThreshold );
		c[ 13 ] = floatToU32( this.foamGeneration );
		c[ 14 ] = floatToU32( Math.pow( Math.max( 0.01, this.foamTemporalDissipation ), Math.max( 0.01, clampedDt * 60.0 ) ) );
		c[ 15 ] = floatToU32( this.foamSpatialDissipation );

		const groups = Math.ceil( res / 16 );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.gradientsFoam,
			workgroups: [ groups, groups, 4 ],
			constants: Array.from( c.subarray( 0, 16 ) ),
			explicitSync: true,
		} );

		// 5. Generate full mipmap chain for GradientFoam and Moments Texture2DArrays
		this._recordArrayMipmaps( encoder, nextGradTex );
		this._recordArrayMipmaps( encoder, this._momentsTex );

		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: nextGradTex, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, texture: this._momentsTex, state: ResourceState.SHADER_READ_ALL },
		] );
		return true;

	}

	_recordArrayMipmaps( encoder, tex ) {

		const dev = this.device;
		const c = this._constants;
		let dstW = this.resolution >> 1;
		let dstH = this.resolution >> 1;
		for ( let mip = 1; mip < this.mipLevels; mip ++ ) {

			encoder.barrier( [
				{ kind: BarrierKind.UAV, resourceKind: BarrierResourceKind.TEXTURE, texture: tex },
			] );
			c[ 0 ] = Math.max( 1, dstW );
			c[ 1 ] = Math.max( 1, dstH );
			c[ 2 ] = safeDescriptorIndex( dev, tex, 'srv', mip - 1 );
			c[ 3 ] = safeDescriptorIndex( dev, tex, 'uav', mip );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.mipmap,
				workgroups: [ Math.ceil( Math.max( 1, dstW ) / 8 ), Math.ceil( Math.max( 1, dstH ) / 8 ), 4 ],
				constants: Array.from( c.subarray( 0, 8 ) ),
				explicitSync: true,
			} );
			dstW >>= 1;
			dstH >>= 1;

		}

	}

	/**
	 * Safely retires all GPU resources owned by this solver.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer for deferred retirement.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		this._disposed = true;
		this.compiled = false;
		const dev = this.device;
		for ( const buf of Object.values( this._buffers ) ) retireGpuResource( dev, renderer, buf );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( dev, renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( dev, renderer, sh );
		retireGpuResource( dev, renderer, this._displacementTex );
		retireGpuResource( dev, renderer, this._momentsTex );
		for ( const t of this._gradFoamPingPong ) retireGpuResource( dev, renderer, t );
		this._buffers = {};
		this._pipelines = {};
		this._shaders = [];
		this._displacementTex = null;
		this._momentsTex = null;
		this._gradFoamPingPong = [ null, null ];
		this.device = null;

	}

}
