import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';

/**
 * Configuration options for allocating a `GpuParticleEventBus` ring buffer.
 */
export interface GpuParticleEventBusOptions {
	/** Maximum number of particle collision, death, or location events stored per simulation frame. */
	maxEvents?: number;
}

/**
 * GPU-resident append buffer that relays particle collision, death, and location events between particle solvers.
 */
export declare class GpuParticleEventBus {
	/** Capacity in event records allocated in `eventsBuffer`. */
	maxEvents: number;
	/** Native GPU device bound during `compile`, or `null` before compilation or after disposal. */
	device: NativeGpuDevice | null;
	/** Whether the clear compute pipeline and GPU event buffers have been initialized. */
	compiled: boolean;
	/** Structured GPU buffer holding packed particle event payloads written by producer solvers. */
	readonly eventsBuffer: BufferResource | null;
	/** Atomic counter GPU buffer recording the number of valid events appended in the current frame. */
	readonly counterBuffer: BufferResource | null;
	/** Creates a new GPU particle event bus with an optional per-frame event capacity. */
	constructor( options?: GpuParticleEventBusOptions );
	/** Compiles the counter-reset compute pipeline and allocates the GPU event and counter buffers. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Encodes a compute dispatch that resets the event bus atomic counter before producer solvers run. */
	clear( encoder: BinaryCommandEncoder ): boolean;
	/** Retires GPU event buffers and compute pipelines owned by this event bus. */
	dispose( renderer?: NativeRenderer | null ): void;
}
