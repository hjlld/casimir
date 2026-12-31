import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer, Texture } from '../../../index.d.ts';
import type { OceanFieldBinding } from '../solver/GpuParticleSolver.js';

export interface GpuImportanceEmitterMapOptions {
	gridResolution?: number;
	maxCandidates?: number;
	center?: readonly [ number, number, number ];
	extents?: readonly [ number, number, number ];
	seaLevel?: number;
	foamThreshold?: number;
	crestHeightMin?: number;
	minScore?: number;
	seawallBand?: number;
	seawallSprayBoost?: number;
	sprayBoost?: number;
	wind?: readonly [ number, number, number ];
	impactBoxes?: ReadonlyArray<readonly [ number, number, number, number ]>;
	densityTexture2D?: Texture | TextureResource | null;
}

export declare class GpuImportanceEmitterMap {
	gridResolution: number;
	maxCandidates: number;
	center: number[];
	extents: number[];
	seaLevel: number;
	foamThreshold: number;
	crestHeightMin: number;
	minScore: number;
	seawallBand: number;
	seawallSprayBoost: number;
	sprayBoost: number;
	wind: number[];
	impactBoxes: Array<readonly [ number, number, number, number ]>;
	device: NativeGpuDevice | null;
	compiled: boolean;
	readonly candidatesBuffer: BufferResource | null;
	readonly counterBuffer: BufferResource | null;
	constructor( options?: GpuImportanceEmitterMapOptions );
	setOceanField( ocean: OceanFieldBinding | null ): this;
	setDensityTexture2D( tex: Texture | TextureResource | null ): this;
	setImpactBoxes( boxes?: ReadonlyArray<readonly [ number, number, number, number ]> ): this;
	compile( device: NativeGpuDevice ): Promise<this>;
	update( encoder: BinaryCommandEncoder, renderer?: NativeRenderer | null ): boolean;
	dispose( renderer?: NativeRenderer | null ): void;
}
