import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer, Texture } from '../../../index.d.ts';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';

export interface RibbonAnchorDesc {
	position: readonly [ number, number, number ];
	width?: number;
	color?: readonly [ number, number, number ];
	active?: boolean;
	reset?: boolean;
}

export interface GpuRibbonTrailOptions {
	maxRibbons?: number;
	segmentsPerRibbon?: number;
	baseWidth?: number;
	minSegmentLength?: number;
	maxNodeAge?: number;
	driftVelocity?: readonly [ number, number, number ];
	colorStart?: readonly [ number, number, number ];
	colorEnd?: readonly [ number, number, number ];
	opacity?: number;
	emissiveScale?: number;
	additiveWeight?: number;
	softFadeDistance?: number;
	uvScrollSpeed?: number;
	lit?: boolean;
	trailTexture?: Texture | TextureResource | null;
	particleSolver?: GpuParticleSolver | null;
	particleStride?: number;
	enabled?: boolean;
}

export declare class GpuRibbonTrail {
	maxRibbons: number;
	segmentsPerRibbon: number;
	baseWidth: number;
	minSegmentLength: number;
	maxNodeAge: number;
	driftVelocity: number[];
	colorStart: number[];
	colorEnd: number[];
	opacity: number;
	emissiveScale: number;
	additiveWeight: number;
	softFadeDistance: number;
	uvScrollSpeed: number;
	lit: boolean;
	trailTexture: Texture | TextureResource | null;
	particleSolver: GpuParticleSolver | null;
	particleStride: number;
	enabled: boolean;
	device: NativeGpuDevice | null;
	compiled: boolean;
	elapsedTime: number;
	readonly headsBuffer: BufferResource | null;
	readonly nodesBuffer: BufferResource | null;
	readonly frameBuffer: BufferResource | null;
	constructor( options?: GpuRibbonTrailOptions );
	bindParticleSolver( solver: GpuParticleSolver | null, stride?: number ): this;
	setAnchors( anchors?: readonly RibbonAnchorDesc[] ): this;
	reset(): this;
	compile( device: NativeGpuDevice ): Promise<this>;
	step( encoder: BinaryCommandEncoder, dt?: number, viewCtx?: Record<string, unknown> ): boolean;
	dispose( renderer?: NativeRenderer | null ): void;
}
