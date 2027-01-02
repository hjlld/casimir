import { BufferUsage } from '@casimir-gpu/gpu';
import { writeWithUploadRetry } from './ResourceUploadBackpressure.mjs';

const RING_ALIGN = 256;
const INITIAL_SLOT_BYTES = 64 * 1024;
const RING_SLOTS = 8;

function align256( value ) {

	return Math.max( RING_ALIGN, ( ( Number( value ) || 0 ) + ( RING_ALIGN - 1 ) ) & ~ ( RING_ALIGN - 1 ) );

}

/**
 * Multi-slot GPU uniform ring buffer for NodeMaterial draws. Batches per-draw
 * cbuffer writes within a submission into a single `device.writeBuffer` upload
 * using 256-byte D3D12 CBV-aligned dynamic offsets while isolating sequential
 * submissions (e.g. offscreen + main render) across non-overlapping ring slots.
 */
export class NodeUniformRing {

	/**
	 * Creates a multi-slot uniform ring allocator.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 */
	constructor( device ) {

		this.device = device;
		this.buffer = null;
		this.capacity = 0;
		this._slotStride = INITIAL_SLOT_BYTES;
		this._slotCount = RING_SLOTS;
		this._slot = - 1;
		this._base = 0;
		this._staging = null;
		this._retired = [];
		this._submissionCount = 0;
		this.cursor = 0;
		this.active = false;
		this.flushedDraws = 0;
		this.flushedBytes = 0;

	}

	_retireBuffer( buffer ) {

		if ( ! buffer?.handle ) return;
		const gpuFrame = Number( this.device?.getAdapterInfo?.()?.framesExecuted ) || 0;
		this._retired.push( {
			buffer,
			afterSubmission: this._submissionCount + this._slotCount + 2,
			afterGpuFrame: gpuFrame > 0 ? gpuFrame + 4 : 0,
		} );

	}

	_drainRetired( force = false ) {

		if ( this._retired.length === 0 ) return;
		if ( force ) {

			for ( const entry of this._retired ) {

				if ( entry.buffer?.handle ) this.device.destroy( entry.buffer );

			}

			this._retired.length = 0;
			return;

		}

		const gpuFrame = Number( this.device?.getAdapterInfo?.()?.framesExecuted ) || 0;
		for ( let index = this._retired.length - 1; index >= 0; index -- ) {

			const entry = this._retired[ index ];
			const gpuReady = ! entry.afterGpuFrame || gpuFrame >= entry.afterGpuFrame ||
				this._submissionCount >= entry.afterSubmission + 120;
			if ( this._submissionCount >= entry.afterSubmission && gpuReady ) {

				if ( entry.buffer?.handle ) this.device.destroy( entry.buffer );
				this._retired.splice( index, 1 );

			}

		}

	}

	_ensureCapacity( requiredEndBytes ) {

		const requiredSlotBytes = requiredEndBytes - this._base;
		if ( this.buffer?.handle && requiredSlotBytes <= this._slotStride && requiredEndBytes <= this.capacity ) return;
		const usedInSlot = Math.max( 0, this.cursor - this._base );
		if ( this.buffer?.handle && this._staging && usedInSlot > 0 ) {

			const oldSlice = this._staging.subarray( this._base, this.cursor );
			if ( ! writeWithUploadRetry( this.device, () => this.device.writeBuffer( this.buffer, this._base, oldSlice ) ) ) {

				throw new Error( 'NodeMaterial uniform ring upload failed during buffer growth' );

			}

			this.flushedBytes += usedInSlot;

		}

		let nextSlotStride = Math.max( INITIAL_SLOT_BYTES, this._slotStride );
		while ( nextSlotStride < requiredSlotBytes ) nextSlotStride *= 2;
		const nextCapacity = nextSlotStride * this._slotCount;
		const nextBuffer = this.device.createBuffer( {
			sizeBytes: nextCapacity,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			label: 'NodeMaterial per-frame uniform ring',
		} );
		if ( ! nextBuffer?.handle ) {

			throw new Error( `NodeUniformRing failed allocating ${nextCapacity} bytes` );

		}

		if ( this.buffer?.handle ) this._retireBuffer( this.buffer );
		const nextStaging = new Uint8Array( nextCapacity );
		const nextBase = Math.max( 0, this._slot ) * nextSlotStride;
		this.buffer = nextBuffer;
		this._slotStride = nextSlotStride;
		this.capacity = nextCapacity;
		this._base = nextBase;
		this.cursor = nextBase;
		this._staging = nextStaging;

	}

	/**
	 * Starts a new submission's linear uniform allocation slice in the next ring slot.
	 * @returns {void}
	 */
	beginFrame() {

		this._submissionCount ++;
		this._drainRetired( false );
		this._slot = ( this._slot + 1 ) % this._slotCount;
		this._base = this._slot * this._slotStride;
		this.cursor = this._base;
		this.flushedDraws = 0;
		this.flushedBytes = 0;
		this.active = true;

	}

	/**
	 * Allocates a 256-byte aligned slice inside the active ring slot and copies packed bytes into staging.
	 * @param {Uint8Array} bytes - Packed uniform bytes.
	 * @returns {{ buffer: import('@casimir-gpu/gpu').BufferResource; offset: number; size: number }} Dynamic CBV binding descriptor.
	 */
	allocate( bytes ) {

		const size = align256( bytes.byteLength );
		this._ensureCapacity( this.cursor + size );
		const offset = this.cursor;
		if ( bytes.byteLength > 0 ) {

			this._staging.set( bytes, offset );

		}

		if ( size > bytes.byteLength ) {

			this._staging.fill( 0, offset + bytes.byteLength, offset + size );

		}

		this.cursor = offset + size;
		this.flushedDraws ++;
		return { buffer: this.buffer, offset, size };

	}

	/**
	 * Uploads all staged uniform slices for the current submission in a single writeBuffer call.
	 * @returns {number} Bytes uploaded to GPU.
	 */
	flush() {

		const uploaded = Math.max( 0, this.cursor - this._base );
		this.active = false;
		if ( uploaded <= 0 || ! this.buffer?.handle || ! this._staging ) {

			return this.flushedBytes;

		}

		const slice = this._staging.subarray( this._base, this.cursor );
		if ( ! writeWithUploadRetry( this.device, () => this.device.writeBuffer( this.buffer, this._base, slice ) ) ) {

			throw new Error( 'NodeMaterial uniform ring upload failed' );

		}

		this.flushedBytes += uploaded;
		return this.flushedBytes;

	}

	/**
	 * Destroys the owned GPU ring buffer and any retired ring buffers.
	 * @returns {void}
	 */
	dispose() {

		this._drainRetired( true );
		if ( this.buffer?.handle ) this.device.destroy( this.buffer );
		this.buffer = null;
		this._staging = null;
		this.capacity = 0;
		this.cursor = 0;
		this.active = false;

	}

}
