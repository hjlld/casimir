import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';

export interface GpuParticleEventBusOptions {
	maxEvents?: number;
}

export declare class GpuParticleEventBus {
	maxEvents: number;
	device: NativeGpuDevice | null;
	compiled: boolean;
	readonly eventsBuffer: BufferResource | null;
	readonly counterBuffer: BufferResource | null;
	constructor( options?: GpuParticleEventBusOptions );
	compile( device: NativeGpuDevice ): Promise<this>;
	clear( encoder: BinaryCommandEncoder ): boolean;
	dispose( renderer?: NativeRenderer | null ): void;
}
