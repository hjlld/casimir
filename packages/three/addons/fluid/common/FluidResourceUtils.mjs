import { BufferUsage } from '@casimir-gpu/gpu';

/**
 * Safely retires a native GPU resource using the renderer's deferred retirement queue
 * (matching RTPassBase and VirtualGeometryPass) to avoid D3D12 in-flight use-after-free
 * during window resizes, reconfigurations, or pass disposal.
 * @param {import('@casimir-gpu/gpu').NativeGpuDevice | null} device - Native graphics device.
 * @param {import('../../../index.d.ts').NativeRenderer | null} renderer - Optional owning renderer.
 * @param {import('@casimir-gpu/gpu').GpuResource | null | undefined} resource - Resource to release.
 * @returns {void}
 */
export function retireGpuResource( device, renderer, resource ) {

	if ( ! resource?.handle ) return;
	if ( Array.isArray( renderer?._retiredTargets ) ) {

		renderer._retiredTargets.push( {
			resource,
			afterFrame: ( renderer.info?.render?.frame ?? 0 ) + 2,
		} );
		return;

	}

	device?.destroy?.( resource );

}

/**
 * Safely reads a bindless descriptor index, returning 0 when unavailable.
 * @param {import('@casimir-gpu/gpu').NativeGpuDevice | null} device - Native graphics device.
 * @param {import('@casimir-gpu/gpu').GpuResource | null | undefined} resource - GPU resource.
 * @param {'srv' | 'uav'} [view='srv'] - Descriptor view kind.
 * @param {number} [mipLevel] - Optional mip level for sub-mip views.
 * @returns {number} Bindless descriptor index or 0.
 */
export function safeDescriptorIndex( device, resource, view = 'srv', mipLevel = undefined ) {

	if ( ! device || ! resource?.handle || typeof device.getDescriptorIndex !== 'function' ) return 0;
	return mipLevel !== undefined
		? ( Number( device.getDescriptorIndex( resource, view, mipLevel ) ) || 0 )
		: ( Number( device.getDescriptorIndex( resource, view ) ) || 0 );

}

/**
 * Non-blocking multi-slot GPU buffer readback ring (zero WaitForGpuIdle stalls).
 * Schedules asynchronous `device.readBuffer` requests and exposes the latest completed bytes.
 */
export class BufferReadbackRing {

	/**
	 * Creates a non-blocking readback ring.
	 * @param {number} byteLength - Byte capacity per slot (rounded up to 16-byte alignment).
	 * @param {number} [slotCount=3] - Number of ring slots (defaults to 3 to match D3D12 frame ring).
	 */
	constructor( byteLength, slotCount = 3 ) {

		this.byteLength = Math.max( 16, Math.ceil( ( Number( byteLength ) || 16 ) / 16 ) * 16 );
		this.slotCount = Math.max( 2, Math.min( 4, Math.trunc( Number( slotCount ) || 3 ) ) );
		this._device = null;
		this._buffers = [];
		this._inFlight = [];
		this._writeIndex = 0;
		this._latestBytes = null;
		this._latestFrame = - 1;
		this._disposed = false;

	}

	/**
	 * Allocates the underlying GPU storage buffers.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native graphics device.
	 * @param {string} [label='FluidReadbackRing'] - Diagnostic buffer label.
	 * @returns {this} This ring.
	 */
	init( device, label = 'FluidReadbackRing' ) {

		if ( this._device === device && this._buffers.length === this.slotCount ) return this;
		this.dispose();
		this._device = device;
		this._disposed = false;
		this._buffers = [];
		this._inFlight = [];
		for ( let i = 0; i < this.slotCount; i ++ ) {

			const buf = device.createBuffer( {
				sizeBytes: this.byteLength,
				usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC | BufferUsage.COPY_DST,
				structureStride: 16,
				bindless: true,
				label: `${label}[${i}]`,
			} );
			this._buffers.push( buf );
			this._inFlight.push( false );

		}

		return this;

	}

	/**
	 * Returns the current writable ring buffer for GPU compute output.
	 * @returns {import('@casimir-gpu/gpu').BufferResource | null} Active ring slot buffer.
	 */
	acquireWriteBuffer() {

		if ( this._disposed || this._buffers.length === 0 ) return null;
		return this._buffers[ this._writeIndex ] || null;

	}

	/**
	 * Triggers a non-blocking readback of the current slot and advances the ring cursor.
	 * @param {number} [bytesToRead] - Optional byte length to read (clamped to ring capacity).
	 * @param {number} [frameIndex=0] - Frame counter associated with this sample.
	 * @returns {boolean} True when an async readback request was dispatched.
	 */
	commitAndScheduleReadback( bytesToRead = this.byteLength, frameIndex = 0 ) {

		if ( this._disposed || ! this._device || this._buffers.length === 0 ) return false;
		const slot = this._writeIndex;
		this._writeIndex = ( this._writeIndex + 1 ) % this.slotCount;
		const readFn = typeof this._device.readbackBufferAsync === 'function'
			? this._device.readbackBufferAsync.bind( this._device )
			: ( typeof this._device.readBuffer === 'function' ? this._device.readBuffer.bind( this._device ) : null );
		if ( this._inFlight[ slot ] || ! readFn ) return false;
		const buf = this._buffers[ slot ];
		if ( ! buf?.handle ) return false;
		const rawBytes = Math.max( 4, Math.min( this.byteLength, Math.trunc( Number( bytesToRead ) || this.byteLength ) ) );
		const clampedBytes = Math.max( 4, Math.ceil( rawBytes / 4 ) * 4 );
		this._inFlight[ slot ] = true;
		Promise.resolve( readFn( buf, 0, clampedBytes ) )
			.then( ( data ) => {

				if ( ! this._disposed && data && data.byteLength > 0 ) {

					this._latestBytes = data instanceof Uint8Array ? data : new Uint8Array( data );
					this._latestFrame = frameIndex;

				}

			} )
			.catch( () => {} )
			.finally( () => {

				this._inFlight[ slot ] = false;

			} );
		return true;

	}

	/**
	 * Returns the most recently completed GPU readback payload without blocking.
	 * @returns {{ bytes: Uint8Array | null, frame: number }} Latest readback snapshot.
	 */
	getLatest() {

		return { bytes: this._latestBytes, frame: this._latestFrame };

	}

	/**
	 * Retires all ring buffers safely.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional owning renderer.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		this._disposed = true;
		for ( const buf of this._buffers ) retireGpuResource( this._device, renderer, buf );
		this._buffers.length = 0;
		this._inFlight.length = 0;
		this._latestBytes = null;
		this._device = null;

	}

}

/**
 * Generates deterministic Gaussian complex pairs (Box-Muller transform) for WaveWorks H0 initialization.
 * @param {number} resolution - FFT grid resolution (power of two, e.g. 128 or 256).
 * @param {number} [seed=1337] - Deterministic PRNG seed.
 * @returns {Float32Array} Interleaved `(re, im)` Gaussian noise array of length `resolution * resolution * 2`.
 */
export function generateDeterministicGaussianField( resolution, seed = 1337 ) {

	const count = resolution * resolution;
	const out = new Float32Array( count * 2 );
	let state = ( Math.trunc( seed ) || 1337 ) >>> 0;
	const nextUniform = () => {

		// Mulberry32 deterministic PRNG
		state = ( state + 0x6D2B79F5 ) >>> 0;
		let t = Math.imul( state ^ ( state >>> 15 ), 1 | state );
		t = ( t + Math.imul( t ^ ( t >>> 7 ), 61 | t ) ) ^ t;
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296.0;

	};

	for ( let i = 0; i < count; i ++ ) {

		const u1 = Math.max( 1e-7, nextUniform() );
		const u2 = nextUniform();
		const mag = Math.sqrt( - 2.0 * Math.log( u1 ) );
		const angle = 2.0 * Math.PI * u2;
		out[ i * 2 + 0 ] = mag * Math.cos( angle );
		out[ i * 2 + 1 ] = mag * Math.sin( angle );

	}

	return out;

}
