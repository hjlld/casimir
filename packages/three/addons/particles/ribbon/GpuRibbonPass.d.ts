import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { GpuRibbonTrail } from './GpuRibbonTrail.js';

export interface GpuRibbonPassOptions {
	id?: string;
	name?: string;
	enabled?: boolean;
	dependencies?: string[];
	stepTrails?: boolean;
	trails?: GpuRibbonTrail[];
}

export declare class GpuRibbonPass {
	type: string;
	id: string;
	name: string;
	enabled: boolean;
	isRenderPass: boolean;
	needsGBuffer: boolean;
	needsDepthOnly: boolean;
	dependencies: string[];
	stepTrails: boolean;
	trails: GpuRibbonTrail[];
	device: NativeGpuDevice | null;
	renderer: NativeRenderer | null;
	compiled: boolean;
	constructor( options?: GpuRibbonPassOptions );
	addTrail( trail: GpuRibbonTrail ): this;
	removeTrail( trail: GpuRibbonTrail ): boolean;
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	dispose(): void;
}
