import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';

/**
 * Configuration options for allocating a `GpuRadixSort` key-value sorter.
 */
export interface GpuRadixSortOptions {
	/** Initial maximum number of 32-bit key-value elements the internal histogram and scan buffers can sort. */
	maxElements?: number;
}

/**
 * Input and ping-pong buffer descriptors for a single `GpuRadixSort.sort` dispatch.
 */
export interface GpuRadixSortDispatch {
	/** Primary input/ping-pong GPU buffer containing 32-bit unsigned integer sort keys. */
	keysA: BufferResource;
	/** Secondary ping-pong GPU buffer used to scatter sorted keys between radix passes. */
	keysB: BufferResource;
	/** Optional primary payload buffer containing 32-bit values carried alongside `keysA`. */
	valuesA?: BufferResource | null;
	/** Optional secondary ping-pong payload buffer paired with `keysB`. */
	valuesB?: BufferResource | null;
	/** Fixed CPU-known element count to sort when not using an indirect GPU `countBuffer`. */
	count?: number;
	/** Optional GPU buffer containing the dynamic element count for indirect-count sorting. */
	countBuffer?: BufferResource | null;
	/** Byte offset within `countBuffer` where the 32-bit unsigned element count is stored. */
	countOffsetBytes?: number;
	/** Number of least-significant key bits to sort (`16` for half-key passes or `32` for full keys). */
	bitCount?: 16 | 32;
	/** When `true`, sorts keys from largest to smallest (e.g., back-to-front transparent particle depth). */
	descending?: boolean;
}

/**
 * Multi-pass 4-bit GPU radix sorter for ordering transparent particles or indirect draw keys entirely on the GPU.
 */
export declare class GpuRadixSort {
	/** Current maximum number of key-value elements supported by the allocated scratch buffers. */
	maxElements: number;
	/** Maximum number of threadgroup radix blocks derived from `maxElements`. */
	maxBlocks: number;
	/** Native GPU device bound during `compile`, or `null` before compilation or after disposal. */
	device: NativeGpuDevice | null;
	/** Whether all five radix sort compute pipelines and scratch buffers have been compiled. */
	compiled: boolean;
	/** Creates a new GPU radix sorter with an optional initial element capacity. */
	constructor( options?: GpuRadixSortOptions );
	/** Compiles the init-args, upsweep, global-scan, pass-scan, and downsweep compute pipelines. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Grows internal histogram and prefix-sum scratch buffers if `requiredElements` exceeds `maxElements`. */
	ensureCapacity( requiredElements: number, renderer?: NativeRenderer | null ): this;
	/** Encodes GPU radix sort passes and returns whichever ping-pong key and value buffers hold the final sorted output. */
	sort( encoder: BinaryCommandEncoder, params: GpuRadixSortDispatch ): {
		keysBuffer: BufferResource;
		valuesBuffer: BufferResource | null;
	};
	/** Retires all internal histogram, scan, and indirect argument GPU buffers owned by this sorter. */
	dispose( renderer?: NativeRenderer | null ): void;
}
