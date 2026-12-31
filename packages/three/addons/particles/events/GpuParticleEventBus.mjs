import { BarrierKind, BufferUsage, ResourceState } from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/ParticleResourceUtils.mjs';

const EVENT_STRIDE_BYTES = 48; // 3 x float4: posType, velScale, normalColor

const EVENT_BUS_CLEAR_HLSL = `
cbuffer EventClearConstants : register(b0) {
	uint4 u0; // counterUav, maxEvents, _, _
};

[numthreads(1, 1, 1)]
void CSMain() {
	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.x];
	counter[0] = 0u;
	counter[1] = 0u;
	counter[2] = u0.y;
	counter[3] = 0u;
}
`;

/**
 * Atomic, standalone GPU-to-GPU particle event queue (`COLLISION` / `DEATH` / `LOCATION`)
 * enabling zero-CPU-readback Niagara-style Sub-Emitters.
 *
 * Any parent `GpuParticleSolver` can publish events into this bus during `SimulateCS`,
 * and any child `GpuParticleSolver` (`shape: ParticleEmitterShape.EVENT_BUS`) can consume
 * them in the same frame (with zero latency) or bind `eventsBuffer` into custom shaders.
 */
export class GpuParticleEventBus {

	/**
	 * Creates a GpuParticleEventBus.
	 * @param {import('./GpuParticleEventBus.d.ts').GpuParticleEventBusOptions} [options={}] - Maximum event capacity per frame.
	 */
	constructor( options = {} ) {

		this.maxEvents = Math.max( 64, Math.min( 262144, Math.trunc( Number( options.maxEvents ?? 8192 ) ) ) );
		this.device = null;
		this.compiled = false;
		this._clearPipeline = null;
		this._shader = null;
		this._eventsBuf = null;
		this._counterBuf = null;
		this._disposed = false;

	}

	/**
	 * Raw `StructuredBuffer<ParticleEvent>` (48 bytes/event: posType, velScale, normalColor).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get eventsBuffer() {

		return this._eventsBuf;

	}

	/**
	 * Atomic event counter buffer (`[eventCount, reserved, maxEvents, reserved]`).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get counterBuffer() {

		return this._counterBuf;

	}

	/**
	 * Compiles the clear compute shader and allocates GPU event & counter buffers.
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

		const sh = device.createShaderModule( {
			source: EVENT_BUS_CLEAR_HLSL,
			stage: 'compute',
			entryPoint: 'CSMain',
			target: 'cs_6_6',
			hlslVersion: 2021,
			optimizationLevel: 3,
			label: 'ParticleEventBusClearCS',
		} );
		await waitShaderDiagnostic( device, sh, 'ParticleEventBusClearCS' );
		this._shader = sh;
		this._clearPipeline = device.createComputePipeline( { shader: sh, bindless: true, label: 'ParticleEventBusClearPSO' } );
		await waitNextFrame( device );

		this._eventsBuf = device.createBuffer( {
			sizeBytes: this.maxEvents * EVENT_STRIDE_BYTES,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: EVENT_STRIDE_BYTES,
			bindless: true,
			label: 'ParticleEventBusData',
		} );
		this._counterBuf = device.createBuffer( {
			sizeBytes: 16,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 4,
			bindless: true,
			label: 'ParticleEventBusCounter',
		} );

		this.compiled = true;
		return this;

	}

	/**
	 * Resets the atomic event count to zero at the start of a simulation step.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @returns {boolean} True when cleared on GPU.
	 */
	clear( encoder ) {

		if ( ! this.compiled || this._disposed || ! this.device?.isNative || ! this._counterBuf?.handle ) return false;
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, buffer: this._counterBuf, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: this._clearPipeline,
			workgroups: [ 1, 1, 1 ],
			constants: [ safeDescriptorIndex( this.device, this._counterBuf, 'uav' ), this.maxEvents, 0, 0 ],
			explicitSync: true,
		} );
		encoder.barrier( [
			{ kind: BarrierKind.UAV, buffer: this._counterBuf },
		] );
		return true;

	}

	/**
	 * Releases GPU buffers and pipeline.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		if ( this._disposed ) return;
		this._disposed = true;
		retireGpuResource( this.device, renderer, this._eventsBuf );
		retireGpuResource( this.device, renderer, this._counterBuf );
		retireGpuResource( this.device, renderer, this._clearPipeline );
		retireGpuResource( this.device, renderer, this._shader );
		this._eventsBuf = null;
		this._counterBuf = null;
		this._clearPipeline = null;
		this._shader = null;
		this.compiled = false;

	}

}
