import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer, Texture } from '../../../index.d.ts';
import type { ParticlePresetConfig } from '../common/ParticleConstants.js';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';
import type { GpuRadixSort } from '../sort/GpuRadixSort.js';

export interface ExternalParticleSource {
	kind?: number;
	buffer?: BufferResource | null;
	getBuffer?: () => BufferResource | null;
	maxCount?: number;
	getCount?: () => number;
	spriteTexture?: Texture | TextureResource | null;
	sixWayPositiveTexture?: Texture | TextureResource | null;
	sixWayNegativeTexture?: Texture | TextureResource | null;
	motionVectorTexture?: Texture | TextureResource | null;
	curveLutTexture?: Texture | TextureResource | null;
}

export interface ParticleSourceMaterialOptions {
	enabled?: boolean;
	preset?: ParticlePresetConfig | null;
	spriteTexture?: Texture | TextureResource | null;
	sixWayPositiveTexture?: Texture | TextureResource | null;
	sixWayNegativeTexture?: Texture | TextureResource | null;
	motionVectorTexture?: Texture | TextureResource | null;
	curveLutTexture?: Texture | TextureResource | null;
	useDefaultSixWay?: boolean;
	useDefaultSplashFlipbook?: boolean;
	usePackedSplashMask?: boolean;
	useRayQuerySunShadow?: boolean;
	shadowStrength?: number;
	alphaErosionStrength?: number;
	erosionSoftness?: number;
	uvFlowStrength?: number;
	flipbookCols?: number;
	flipbookRows?: number;
	flipbookSpeed?: number;
	motionVectorStrength?: number;
	orientation?: number;
	lightingMode?: number;
	colorStart?: readonly [ number, number, number ];
	colorEnd?: readonly [ number, number, number ];
	opacity?: number;
	additiveWeight?: number;
	emissiveScale?: number;
	sizeScale?: number;
	velocityStretchScale?: number;
	softFadeDistance?: number;
	phaseG?: number;
	lightingIntensity?: number;
	ambientScale?: number;
	minScreenRadiusPx?: number;
	maxScreenRadiusPx?: number;
}

export interface ParticleSourceEntry extends Required<Omit<ParticleSourceMaterialOptions, 'preset' | 'colorStart' | 'colorEnd'>> {
	kind: number;
	solver: GpuParticleSolver | null;
	external: ExternalParticleSource | null;
	colorStart: number[];
	colorEnd: number[];
}

export interface GpuParticlePassOptions {
	id?: string;
	name?: string;
	enabled?: boolean;
	dependencies?: string[];
	maxTotalParticles?: number;
	enableSort?: boolean;
	halfResolution?: boolean;
	bilateralSigma?: number;
	blendMode?: 'premultiplied' | 'alpha' | 'additive';
	stepSolvers?: boolean;
	enableRayQueryShadows?: boolean;
	radixSort?: GpuRadixSort | null;
	sources?: Array<ParticleSourceMaterialOptions & { solver?: GpuParticleSolver; buffer?: BufferResource }>;
}

export declare class GpuParticlePass {
	type: string;
	id: string;
	name: string;
	enabled: boolean;
	isRenderPass: boolean;
	needsGBuffer: boolean;
	needsDepthOnly: boolean;
	readonly isRayTracingPass: boolean;
	dependencies: string[];
	maxTotalParticles: number;
	enableSort: boolean;
	halfResolution: boolean;
	bilateralSigma: number;
	blendMode: string;
	stepSolvers: boolean;
	enableRayQueryShadows: boolean;
	sources: ParticleSourceEntry[];
	radixSort: GpuRadixSort;
	device: NativeGpuDevice | null;
	renderer: NativeRenderer | null;
	compiled: boolean;
	constructor( options?: GpuParticlePassOptions );
	addSource( source: GpuParticleSolver | ExternalParticleSource, materialOptions?: ParticleSourceMaterialOptions ): ParticleSourceEntry;
	removeSource( target: unknown ): boolean;
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	dispose(): void;
}
