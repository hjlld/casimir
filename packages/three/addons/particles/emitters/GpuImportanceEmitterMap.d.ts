import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer, Texture } from '../../../index.d.ts';
import type { OceanFieldBinding } from '../solver/GpuParticleSolver.js';

/**
 * Configuration options for constructing a `GpuImportanceEmitterMap` spatial candidate scanner.
 */
export interface GpuImportanceEmitterMapOptions {
	/** Side resolution of the square 2D world-space scan grid evaluated each update. */
	gridResolution?: number;
	/** Maximum number of weighted emission candidates retained in the GPU output buffer. */
	maxCandidates?: number;
	/** World-space center `[x, y, z]` of the horizontal importance scanning region. */
	center?: readonly [ number, number, number ];
	/** Half-extents `[x, y, z]` defining the world-space footprint of the scan region. */
	extents?: readonly [ number, number, number ];
	/** Baseline ocean surface elevation in world Y coordinates. */
	seaLevel?: number;
	/** Minimum ocean foam intensity required before a grid cell qualifies for emission. */
	foamThreshold?: number;
	/** Minimum wave crest elevation above `seaLevel` required to score a cell as spray-active. */
	crestHeightMin?: number;
	/** Minimum combined importance score required to append a candidate to the emission buffer. */
	minScore?: number;
	/** Horizontal band width around impact boxes where seawall splash scoring is boosted. */
	seawallBand?: number;
	/** Importance score multiplier applied to wave cells colliding within the seawall band. */
	seawallSprayBoost?: number;
	/** Global multiplier scaling all computed spray candidate importance scores. */
	sprayBoost?: number;
	/** World-space wind vector `[x, y, z]` biasing spray candidate launch direction and weighting. */
	wind?: readonly [ number, number, number ];
	/** Axis-aligned XZ impact footprints `[minX, minZ, maxX, maxZ]` representing seawalls or obstacles. */
	impactBoxes?: ReadonlyArray<readonly [ number, number, number, number ]>;
	/** Optional 2D density mask texture sampled in addition to or instead of an ocean field. */
	densityTexture2D?: Texture | TextureResource | null;
}

/**
 * GPU compute scanner that evaluates ocean fields or 2D density maps into weighted particle emission candidates.
 */
export declare class GpuImportanceEmitterMap {
	/** Side resolution of the square 2D scan grid dispatched on the GPU. */
	gridResolution: number;
	/** Maximum number of weighted candidate records allocated in `candidatesBuffer`. */
	maxCandidates: number;
	/** World-space center `[x, y, z]` of the importance scanning volume. */
	center: number[];
	/** Half-extents `[x, y, z]` of the importance scanning volume. */
	extents: number[];
	/** Baseline water surface elevation in world Y coordinates. */
	seaLevel: number;
	/** Foam threshold above which ocean cells contribute to spray emission scoring. */
	foamThreshold: number;
	/** Minimum wave crest height above `seaLevel` required to score a cell as active. */
	crestHeightMin: number;
	/** Minimum importance score threshold required to emit a candidate record. */
	minScore: number;
	/** Distance band around `impactBoxes` where seawall impact boost is applied. */
	seawallBand: number;
	/** Score multiplier applied to ocean wave cells striking within `seawallBand`. */
	seawallSprayBoost: number;
	/** Overall score multiplier applied to generated spray candidates. */
	sprayBoost: number;
	/** World-space wind vector `[x, y, z]` stored for spray candidate velocity biasing. */
	wind: number[];
	/** Active XZ obstacle bounding rectangles `[minX, minZ, maxX, maxZ]` used for seawall splash detection. */
	impactBoxes: Array<readonly [ number, number, number, number ]>;
	/** Native GPU device bound during `compile`, or `null` before compilation or after disposal. */
	device: NativeGpuDevice | null;
	/** Whether compute pipelines and GPU candidate buffers have been compiled and initialized. */
	compiled: boolean;
	/** Structured GPU buffer storing compacted weighted emission candidate records for solver consumption. */
	readonly candidatesBuffer: BufferResource | null;
	/** Single-element atomic counter GPU buffer tracking how many candidates were appended this frame. */
	readonly counterBuffer: BufferResource | null;
	/** Creates a new GPU importance emitter map with optional grid, ocean, and impact-box parameters. */
	constructor( options?: GpuImportanceEmitterMapOptions );
	/** Binds or clears the ocean displacement and foam field sampled during GPU importance scanning. */
	setOceanField( ocean: OceanFieldBinding | null ): this;
	/** Binds or clears an optional 2D density texture used to weight candidate emission cells. */
	setDensityTexture2D( tex: Texture | TextureResource | null ): this;
	/** Replaces the list of XZ obstacle bounding boxes used for seawall impact spray boosting. */
	setImpactBoxes( boxes?: ReadonlyArray<readonly [ number, number, number, number ]> ): this;
	/** Compiles the clear and scan compute shaders and allocates candidate and counter GPU buffers. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Encodes GPU compute passes to clear the counter and scan the grid into `candidatesBuffer`. */
	update( encoder: BinaryCommandEncoder, renderer?: NativeRenderer | null ): boolean;
	/** Retires all allocated GPU buffers and compute resources owned by this importance map. */
	dispose( renderer?: NativeRenderer | null ): void;
}
