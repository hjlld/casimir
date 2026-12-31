import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';
import type { ExternalParticleSource } from './GpuParticlePass.js';

export interface MicroDropletSourceOptions {
	enabled?: boolean;
	mode?: 'water' | 'spark';
	colorStart?: readonly [ number, number, number ];
	colorEnd?: readonly [ number, number, number ];
	opacity?: number;
	sizeScale?: number;
	minRadiusPx?: number;
	maxRadiusPx?: number;
	stretchScale?: number;
	emissiveScale?: number;
	additiveWeight?: number;
	specGlintScale?: number;
	useRayQuerySunShadow?: boolean;
	shadowStrength?: number;
}

export interface MicroDropletSourceEntry extends Required<Omit<MicroDropletSourceOptions, 'colorStart' | 'colorEnd'>> {
	kind: number;
	solver: GpuParticleSolver | null;
	external: ExternalParticleSource | null;
	colorStart: number[];
	colorEnd: number[];
}

export interface GpuMicroDropletPassOptions {
	id?: string;
	name?: string;
	enabled?: boolean;
	dependencies?: string[];
	stepSolvers?: boolean;
	enableRayQueryShadows?: boolean;
	sources?: Array<MicroDropletSourceOptions & { solver?: GpuParticleSolver; buffer?: BufferResource }>;
}

export declare class GpuMicroDropletPass {
	type: string;
	id: string;
	name: string;
	enabled: boolean;
	isRenderPass: boolean;
	needsGBuffer: boolean;
	needsDepthOnly: boolean;
	readonly isRayTracingPass: boolean;
	dependencies: string[];
	stepSolvers: boolean;
	enableRayQueryShadows: boolean;
	sources: MicroDropletSourceEntry[];
	device: NativeGpuDevice | null;
	renderer: NativeRenderer | null;
	compiled: boolean;
	constructor( options?: GpuMicroDropletPassOptions );
	addSource( source: GpuParticleSolver | ExternalParticleSource, options?: MicroDropletSourceOptions ): MicroDropletSourceEntry;
	removeSource( target: unknown ): boolean;
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	dispose(): void;
}
