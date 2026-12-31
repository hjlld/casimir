import type { BufferResource, GpuResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';

/** Utility function implementing retireGpuResource for Casimir fluid simulation. */
export declare function retireGpuResource(
	device: NativeGpuDevice | null,
	renderer: NativeRenderer | null,
	resource: GpuResource | null | undefined,
): void;

/** Utility function implementing safeDescriptorIndex for Casimir fluid simulation. */
export declare function safeDescriptorIndex(
	device: NativeGpuDevice | null,
	resource: GpuResource | null | undefined,
	view?: 'srv' | 'uav',
	mipLevel?: number,
): number;

/** Atomic GPU fluid component implementing BufferReadbackRing. */
export declare class BufferReadbackRing {
	/** Allocated GPU buffer capacity in bytes per ring slot. */
	readonly byteLength: number;
	/** Number of non-blocking readback ring slots. */
	readonly slotCount: number;
	/** Initializes the instance with the given simulation or rendering configuration. */
	constructor( byteLength: number, slotCount?: number );
	/** Allocates the underlying GPU storage buffers for the readback ring. */
	init( device: NativeGpuDevice, label?: string ): this;
	/** Returns the active ring-slot GPU buffer for compute output. */
	acquireWriteBuffer(): BufferResource | null;
	/** Dispatches an async readBuffer call on the current slot and advances the ring. */
	commitAndScheduleReadback( bytesToRead?: number, frameIndex?: number ): boolean;
	/** Returns the most recently completed readback bytes and frame index without blocking. */
	getLatest(): { bytes: Uint8Array | null; frame: number };
	/** Retires GPU buffers, textures, and pipelines safely via deferred retirement. */
	dispose( renderer?: NativeRenderer | null ): void;
}

/** Utility function implementing generateDeterministicGaussianField for Casimir fluid simulation. */
export declare function generateDeterministicGaussianField( resolution: number, seed?: number ): Float32Array;
/** Generates a seamless tileable RGBA8 cellular ocean foam lace & bubble-pop detail buffer (`size x size`). */
export declare function generateProceduralOceanFoamBytes( size?: number ): Uint8Array;
