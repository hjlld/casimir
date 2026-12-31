import {
	BarrierKind,
	BufferUsage,
	ResourceState,
} from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { floatToU32 } from '../common/FluidConstants.mjs';
import {
	BufferReadbackRing,
	retireGpuResource,
	safeDescriptorIndex,
} from '../common/FluidResourceUtils.mjs';
import { OCEAN_BUOYANCY_READBACK_HLSL } from './OceanFftShaders.mjs';

/**
 * Atomic, non-blocking GPU ocean surface displacement sampler.
 * Uses a 3-slot ring buffer with async `device.readBuffer(...)` (zero WaitForGpuIdle stalls)
 * and does not depend on Jolt or any specific physics engine.
 */
export class BuoyancySampler {

	/**
	 * Creates a BuoyancySampler.
	 * @param {import('./BuoyancySampler.d.ts').BuoyancySamplerOptions} [options] - Maximum query point capacity.
	 */
	constructor( options = {} ) {

		this.maxPoints = Math.max( 16, Math.min( 4096, Math.trunc( Number( options.maxPoints ?? 512 ) ) ) );
		this.device = null;
		this.compiled = false;
		this._shader = null;
		this._pipeline = null;
		this._queryBuf = null;
		this._ring = new BufferReadbackRing( this.maxPoints * 16, 3 );
		this._lastCount = 0;
		this._frame = 0;
		this._disposed = false;
		this._constants = new Uint32Array( 16 );

	}

	/**
	 * Compiles the buoyancy sampling compute shader and allocates ring buffers.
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

		this._shader = device.createShaderModule( {
			source: OCEAN_BUOYANCY_READBACK_HLSL,
			stage: 'compute',
			entryPoint: 'CSMain',
			target: 'cs_6_6',
			label: 'OceanBuoyancyReadbackCS',
		} );
		await waitShaderDiagnostic( device, this._shader, 'OceanBuoyancyReadbackCS' );
		this._pipeline = device.createComputePipeline( {
			shader: this._shader,
			bindless: true,
			label: 'OceanBuoyancyReadbackCS',
		} );
		await waitNextFrame( device );

		this._queryBuf = device.createBuffer( {
			sizeBytes: this.maxPoints * 16,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'OceanBuoyancyQueryPts',
		} );
		this._ring.init( device, 'OceanBuoyancyResults' );
		this.compiled = true;
		return this;

	}

	/**
	 * Records a GPU displacement sample pass and schedules an asynchronous readback.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
	 * @param {Float32Array} worldPoints - Packed `[x, y, z, 0]` query coordinates.
	 * @param {import('./BuoyancySampler.d.ts').BuoyancySampleSources} sources - Active FFT and/or LocalWave solvers.
	 * @returns {boolean} True when sampling was recorded.
	 */
	sample( encoder, worldPoints, sources = {} ) {

		if ( this._disposed || ! this.compiled || ! encoder || ! worldPoints ) return false;
		const pointCount = Math.min( this.maxPoints, Math.floor( worldPoints.length / 4 ) );
		if ( pointCount <= 0 ) return false;
		this._lastCount = pointCount;

		if ( ! this.device?.isNative || ! this._pipeline || ! sources.fftSolver?.displacementTexture ) {

			return false;

		}

		const dev = this.device;
		const outBuf = this._ring.acquireWriteBuffer();
		if ( ! outBuf ) return false;

		dev.writeBuffer( this._queryBuf, 0, worldPoints.subarray( 0, pointCount * 4 ) );

		const fft = sources.fftSolver;
		const local = sources.localWaveSolver || null;
		const c = this._constants;
		c.fill( 0 );
		c[ 0 ] = pointCount;
		c[ 1 ] = safeDescriptorIndex( dev, this._queryBuf, 'srv' );
		c[ 2 ] = safeDescriptorIndex( dev, outBuf, 'uav' );
		c[ 3 ] = safeDescriptorIndex( dev, fft.displacementTexture, 'srv' );
		c[ 4 ] = local?.stateTexture ? safeDescriptorIndex( dev, local.stateTexture, 'srv' ) : 0;
		c[ 5 ] = floatToU32( local?.centerX ?? 0 );
		c[ 6 ] = floatToU32( local?.centerZ ?? 0 );
		c[ 7 ] = floatToU32( local ? ( 1.0 / Math.max( 0.1, local.domainSize ) ) : 0 );
		for ( let i = 0; i < 4; i ++ ) c[ 8 + i ] = floatToU32( fft.cascadeScales[ i ] );
		c[ 12 ] = local?.stateTexture ? 1 : 0;

		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, buffer: outBuf, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: this._pipeline,
			workgroups: [ Math.ceil( pointCount / 64 ), 1, 1 ],
			constants: Array.from( c ),
			explicitSync: true,
		} );
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, buffer: outBuf, state: ResourceState.COPY_SOURCE },
		] );

		this._ring.commitAndScheduleReadback( pointCount * 16, this._frame ++ );
		return true;

	}

	/**
	 * Returns the latest completed GPU displacement samples without blocking.
	 * Each point has 4 floats `[dx, dy_height, dz, valid]`.
	 * @returns {Float32Array | null} Latest displacement array, or null before the first readback completes.
	 */
	getLatestDisplacements() {

		const { bytes } = this._ring.getLatest();
		if ( ! bytes || bytes.byteLength < 16 ) return null;
		const aligned = bytes.byteOffset % 4 === 0
			? new Float32Array( bytes.buffer, bytes.byteOffset, Math.floor( bytes.byteLength / 4 ) )
			: new Float32Array( bytes.slice().buffer );
		return aligned;

	}

	/**
	 * Safely retires GPU resources owned by this sampler.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional owning renderer.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		this._disposed = true;
		this.compiled = false;
		const dev = this.device;
		retireGpuResource( dev, renderer, this._queryBuf );
		retireGpuResource( dev, renderer, this._pipeline );
		retireGpuResource( dev, renderer, this._shader );
		this._ring.dispose( renderer );
		this._queryBuf = null;
		this._pipeline = null;
		this._shader = null;
		this.device = null;

	}

}
