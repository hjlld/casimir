import {
	BarrierKind,
	BufferUsage,
	GpuTextureFormat,
	ResourceState,
	TextureUsage,
} from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { floatToU32 } from '../common/FluidConstants.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/FluidResourceUtils.mjs';
import { LOCAL_WAVES_GRADIENTS_HLSL, LOCAL_WAVES_STEP_HLSL } from './LocalWaveShaders.mjs';

/**
 * Atomic, renderer-agnostic finite-domain 2D interactive wave solver (boat wakes, raindrops, ripples).
 * Can be composed with `OceanFftSolver` inside `OceanSurfacePass` OR used completely standalone
 * for swimming pools, ponds, puddles, or custom `HLSLMaterial` shaders.
 */
export class LocalWaveSolver {

	/**
	 * Creates a LocalWaveSolver.
	 * @param {import('./LocalWaveSolver.d.ts').LocalWaveSolverOptions} [options] - Grid resolution, world domain size, wave speed, and damping.
	 */
	constructor( options = {} ) {

		this.resolution = Math.max( 64, Math.min( 1024, Math.trunc( Number( options.resolution ?? 256 ) ) ) );
		this.domainSize = Math.max( 2.0, Number( options.domainSize ?? 80.0 ) );
		this.waveSpeed = Math.max( 0.5, Number( options.waveSpeed ?? 6.5 ) );
		this.damping = Math.max( 0.0, Number( options.damping ?? 0.35 ) );
		this.foamGeneration = Number( options.foamGeneration ?? 1.2 );
		this.foamDecay = Number( options.foamDecay ?? 0.6 );
		this.maxDisturbances = Math.max( 16, Math.min( 256, Math.trunc( Number( options.maxDisturbances ?? 64 ) ) ) );
		this.substeps = Math.max( 1, Math.min( 4, Math.trunc( Number( options.substeps ?? 2 ) ) ) );

		this.centerX = Number( options.centerX ?? 0.0 );
		this.centerZ = Number( options.centerZ ?? 0.0 );
		this._prevCenterX = this.centerX;
		this._prevCenterZ = this.centerZ;

		this.device = null;
		this.compiled = false;
		this._pipelines = {};
		this._shaders = [];
		this._statePingPong = [ null, null ];
		this._gradientTex = null;
		this._disturbanceBuf = null;
		this._disturbanceData = new Float32Array( this.maxDisturbances * 8 );
		this._pendingDisturbances = [];
		this._writeIndex = 0;
		this._disposed = false;
		this._constants = new Uint32Array( 20 );

	}

	/**
	 * Current 2D state texture (`rgba16float`: `height, velocityPotential, 0, foam`).
	 * @type {import('@casimir-gpu/gpu').TextureResource | null}
	 */
	get stateTexture() {

		return this._statePingPong[ this._writeIndex ];

	}

	/**
	 * Current 2D gradient & foam texture (`rgba16float`: `gradX, gradZ, jacApprox, foam`).
	 * @type {import('@casimir-gpu/gpu').TextureResource | null}
	 */
	get gradientTexture() {

		return this._gradientTex;

	}

	/**
	 * Moves the scrolling simulation window center (e.g., to track the camera or hero vessel).
	 * @param {number} x - World X center.
	 * @param {number} z - World Z center.
	 * @returns {this}
	 */
	setCenter( x, z ) {

		this.centerX = Number( x ) || 0;
		this.centerZ = Number( z ) || 0;
		return this;

	}

	/**
	 * Queues a wake/ripple disturbance to inject on the next `step(...)`.
	 * @param {number} x - World X position.
	 * @param {number} z - World Z position.
	 * @param {number} [radius=1.5] - Disturbance radius in meters.
	 * @param {number} [strength=0.6] - Impulse strength.
	 * @param {number} [vx=0] - Optional motion velocity X for directional Kelvin wakes.
	 * @param {number} [vz=0] - Optional motion velocity Z for directional Kelvin wakes.
	 * @returns {this}
	 */
	addDisturbance( x, z, radius = 1.5, strength = 0.6, vx = 0, vz = 0 ) {

		if ( this._pendingDisturbances.length < this.maxDisturbances ) {

			this._pendingDisturbances.push( {
				x: Number( x ) || 0,
				z: Number( z ) || 0,
				radius: Math.max( 0.1, Number( radius ) || 1.5 ),
				strength: Number( strength ) || 0,
				vx: Number( vx ) || 0,
				vz: Number( vz ) || 0,
			} );

		}

		return this;

	}

	/**
	 * Compiles SM 6.6 compute pipelines and allocates ping-pong state + gradient textures.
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

		this._pipelines.step = await compileCs( LOCAL_WAVES_STEP_HLSL, 'LocalWavesStepCS' );
		this._pipelines.gradients = await compileCs( LOCAL_WAVES_GRADIENTS_HLSL, 'LocalWavesGradientsCS' );
		await waitNextFrame( device );

		const usage = TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.COPY_DST;
		this._statePingPong = [ 0, 1 ].map( ( idx ) => device.createTexture( {
			width: this.resolution,
			height: this.resolution,
			format: GpuTextureFormat.RGBA16_FLOAT,
			usage,
			bindless: true,
			label: `LocalWaveState[${idx}]`,
		} ) );
		this._gradientTex = device.createTexture( {
			width: this.resolution,
			height: this.resolution,
			format: GpuTextureFormat.RGBA16_FLOAT,
			usage,
			bindless: true,
			label: 'LocalWaveGradients',
		} );
		this._disturbanceBuf = device.createBuffer( {
			sizeBytes: this._disturbanceData.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'LocalWaveDisturbances',
		} );

		this.compiled = true;
		return this;

	}

	/**
	 * Records one interactive LocalWaves step (with substeps for unconditional CFL stability).
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
	 * @param {number} [dt=0.0166666667] - Frame delta time in seconds.
	 * @returns {boolean} True when GPU dispatches were recorded.
	 */
	step( encoder, dt = 1 / 60 ) {

		const count = Math.min( this.maxDisturbances, this._pendingDisturbances.length );
		for ( let i = 0; i < count; i ++ ) {

			const d = this._pendingDisturbances[ i ];
			const base = i * 8;
			this._disturbanceData[ base + 0 ] = d.x;
			this._disturbanceData[ base + 1 ] = d.z;
			this._disturbanceData[ base + 2 ] = d.radius;
			this._disturbanceData[ base + 3 ] = d.strength;
			this._disturbanceData[ base + 4 ] = d.vx;
			this._disturbanceData[ base + 5 ] = d.vz;
			this._disturbanceData[ base + 6 ] = 0;
			this._disturbanceData[ base + 7 ] = 0;

		}

		this._pendingDisturbances.length = 0;

		if ( this._disposed || ! this.compiled || ! encoder || ! this.device?.isNative || ! this._pipelines.step ) {

			this._prevCenterX = this.centerX;
			this._prevCenterZ = this.centerZ;
			return false;

		}

		const dev = this.device;
		if ( count > 0 ) {

			dev.writeBuffer( this._disturbanceBuf, 0, this._disturbanceData.subarray( 0, count * 8 ) );

		}

		const clampedDt = Math.max( 0.0001, Math.min( 0.05, Number( dt ) || ( 1 / 60 ) ) );
		const subDt = clampedDt / this.substeps;
		const texelsPerMeter = this.resolution / this.domainSize;
		const shiftX = ( this.centerX - this._prevCenterX ) * texelsPerMeter;
		const shiftZ = ( this.centerZ - this._prevCenterZ ) * texelsPerMeter;
		this._prevCenterX = this.centerX;
		this._prevCenterZ = this.centerZ;

		const c = this._constants;
		const groups = Math.ceil( this.resolution / 16 );
		const distSrv = safeDescriptorIndex( dev, this._disturbanceBuf, 'srv' );

		for ( let s = 0; s < this.substeps; s ++ ) {

			const prevTex = this._statePingPong[ this._writeIndex ];
			this._writeIndex = 1 - this._writeIndex;
			const nextTex = this._statePingPong[ this._writeIndex ];

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: prevTex, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: nextTex, state: ResourceState.UNORDERED_ACCESS },
			] );
			c.fill( 0 );
			c[ 0 ] = this.resolution;
			c[ 1 ] = safeDescriptorIndex( dev, prevTex, 'srv' );
			c[ 2 ] = safeDescriptorIndex( dev, nextTex, 'uav' );
			c[ 3 ] = distSrv;
			c[ 4 ] = s === 0 ? count : 0;
			c[ 8 ] = floatToU32( subDt );
			c[ 9 ] = floatToU32( this.waveSpeed );
			c[ 10 ] = floatToU32( this.damping );
			c[ 11 ] = floatToU32( this.domainSize );
			c[ 12 ] = floatToU32( s === 0 ? shiftX : 0 );
			c[ 13 ] = floatToU32( s === 0 ? shiftZ : 0 );
			c[ 14 ] = floatToU32( this.centerX );
			c[ 15 ] = floatToU32( this.centerZ );
			c[ 16 ] = floatToU32( this.foamGeneration );
			c[ 17 ] = floatToU32( this.foamDecay );

			encoder.dispatchCompute( {
				pipeline: this._pipelines.step,
				workgroups: [ groups, groups, 1 ],
				constants: Array.from( c ),
				explicitSync: true,
			} );

		}

		const latestState = this._statePingPong[ this._writeIndex ];
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: latestState, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, texture: this._gradientTex, state: ResourceState.UNORDERED_ACCESS },
		] );
		c.fill( 0 );
		c[ 0 ] = this.resolution;
		c[ 1 ] = safeDescriptorIndex( dev, latestState, 'srv' );
		c[ 2 ] = safeDescriptorIndex( dev, this._gradientTex, 'uav' );
		c[ 4 ] = floatToU32( this.domainSize );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.gradients,
			workgroups: [ groups, groups, 1 ],
			constants: Array.from( c.subarray( 0, 8 ) ),
			explicitSync: true,
		} );
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: this._gradientTex, state: ResourceState.SHADER_READ_ALL },
		] );
		return true;

	}

	/**
	 * Safely retires GPU resources owned by this solver.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional owning renderer.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		this._disposed = true;
		this.compiled = false;
		const dev = this.device;
		for ( const t of this._statePingPong ) retireGpuResource( dev, renderer, t );
		retireGpuResource( dev, renderer, this._gradientTex );
		retireGpuResource( dev, renderer, this._disturbanceBuf );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( dev, renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( dev, renderer, sh );
		this._statePingPong = [ null, null ];
		this._gradientTex = null;
		this._disturbanceBuf = null;
		this._pipelines = {};
		this._shaders = [];
		this.device = null;

	}

}
