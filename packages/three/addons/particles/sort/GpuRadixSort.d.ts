import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';

export interface GpuRadixSortOptions {
	maxElements?: number;
}

export interface GpuRadixSortDispatch {
	keysA: BufferResource;
	keysB: BufferResource;
	valuesA?: BufferResource | null;
	valuesB?: BufferResource | null;
	count?: number;
	countBuffer?: BufferResource | null;
	countOffsetBytes?: number;
	bitCount?: 16 | 32;
	descending?: boolean;
}

export declare class GpuRadixSort {
	maxElements: number;
	maxBlocks: number;
	device: NativeGpuDevice | null;
	compiled: boolean;
	constructor( options?: GpuRadixSortOptions );
	compile( device: NativeGpuDevice ): Promise<this>;
	ensureCapacity( requiredElements: number, renderer?: NativeRenderer | null ): this;
	sort( encoder: BinaryCommandEncoder, params: GpuRadixSortDispatch ): {
		keysBuffer: BufferResource;
		valuesBuffer: BufferResource | null;
	};
	dispose( renderer?: NativeRenderer | null ): void;
}
