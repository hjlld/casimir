import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { NativeRenderer, Texture } from '../../../index.d.ts';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';

/**
 * Per-ribbon host anchor sample uploaded each frame to drive non-particle ribbon trails.
 */
export interface RibbonAnchorDesc {
	/** World-space position `[x, y, z]` of the ribbon's leading emitter point. */
	position: readonly [ number, number, number ];
	/** Optional width override in world units for newly emitted ribbon nodes. */
	width?: number;
	/** Optional linear RGB tint `[r, g, b]` overriding the trail's start color at this anchor. */
	color?: readonly [ number, number, number ];
	/** Whether this ribbon actively emits new trail segments on the current frame. */
	active?: boolean;
	/** When `true`, clears existing trail history for this ribbon to prevent teleport streaks. */
	reset?: boolean;
}

/**
 * Configuration options for constructing a GPU-simulated `GpuRibbonTrail`.
 */
export interface GpuRibbonTrailOptions {
	/** Maximum number of concurrent independent ribbon strips tracked in GPU ring buffers. */
	maxRibbons?: number;
	/** Number of historical ring-buffer nodes stored per ribbon strip. */
	segmentsPerRibbon?: number;
	/** Default ribbon strip half-width or diameter in world units. */
	baseWidth?: number;
	/** Minimum world-space displacement required before appending a new trail node. */
	minSegmentLength?: number;
	/** Maximum lifetime in seconds before trail nodes fade out and expire. */
	maxNodeAge?: number;
	/** Constant world-space drift velocity `[x, y, z]` advecting existing trail nodes each step. */
	driftVelocity?: readonly [ number, number, number ];
	/** Linear RGB color `[r, g, b]` at the head (newest end) of each ribbon strip. */
	colorStart?: readonly [ number, number, number ];
	/** Linear RGB color `[r, g, b]` at the tail (oldest end) of each ribbon strip. */
	colorEnd?: readonly [ number, number, number ];
	/** Base opacity multiplier applied along the ribbon strip. */
	opacity?: number;
	/** Multiplier applied to ribbon emissive radiance for glowing energy or sword trails. */
	emissiveScale?: number;
	/** Blend weight in `[0, 1]` interpolating premultiplied shading from alpha toward additive. */
	additiveWeight?: number;
	/** World-space depth distance over which ribbons smoothly fade against intersecting scene geometry. */
	softFadeDistance?: number;
	/** Texture U-coordinate scroll speed in UV cycles per second along the trail length. */
	uvScrollSpeed?: number;
	/** Whether ribbon strips evaluate scene lighting rather than rendering purely unlit. */
	lit?: boolean;
	/** Optional streak or noise texture sampled along each ribbon strip's UV coordinates. */
	trailTexture?: Texture | TextureResource | null;
	/** Optional `GpuParticleSolver` whose live particles automatically drive ribbon head positions. */
	particleSolver?: GpuParticleSolver | null;
	/** Stride selecting every Nth particle when binding a `GpuParticleSolver` to ribbons. */
	particleStride?: number;
	/** Whether this ribbon trail steps and renders during frame execution. */
	enabled?: boolean;
}

/**
 * GPU-driven ribbon trail simulation maintaining ring buffers of world-space strip nodes from anchors or particles.
 */
export declare class GpuRibbonTrail {
	/** Maximum number of concurrent ribbon strips allocated on the GPU. */
	maxRibbons: number;
	/** Number of ring-buffer nodes allocated per ribbon strip. */
	segmentsPerRibbon: number;
	/** Default strip width in world units for newly emitted ribbon nodes. */
	baseWidth: number;
	/** Minimum travel distance in world units required before recording a new node. */
	minSegmentLength: number;
	/** Maximum node lifetime in seconds before complete fade-out. */
	maxNodeAge: number;
	/** World-space drift velocity `[x, y, z]` applied to existing ribbon nodes each frame. */
	driftVelocity: number[];
	/** Linear RGB head color `[r, g, b]` at the leading end of each ribbon. */
	colorStart: number[];
	/** Linear RGB tail color `[r, g, b]` at the trailing end of each ribbon. */
	colorEnd: number[];
	/** Base alpha opacity multiplier for the ribbon strip. */
	opacity: number;
	/** Emissive intensity multiplier applied to ribbon radiance. */
	emissiveScale: number;
	/** Premultiplied blend weight in `[0, 1]` shifting appearance from alpha toward additive. */
	additiveWeight: number;
	/** World-space depth distance over which soft depth fading attenuates ribbon alpha. */
	softFadeDistance: number;
	/** UV scroll speed in cycles per second along the ribbon's length axis. */
	uvScrollSpeed: number;
	/** Whether scene lighting is evaluated on ribbon surfaces. */
	lit: boolean;
	/** Optional streak texture bound during ribbon pixel shading. */
	trailTexture: Texture | TextureResource | null;
	/** Bound GPU particle solver driving ribbon head positions, or `null` when using manual anchors. */
	particleSolver: GpuParticleSolver | null;
	/** Particle index stride used when mapping solver particles to ribbon slots. */
	particleStride: number;
	/** Whether this ribbon trail is active for stepping and rendering. */
	enabled: boolean;
	/** Native GPU device bound during `compile`, or `null` before compilation or after disposal. */
	device: NativeGpuDevice | null;
	/** Whether reset/step compute shaders and ribbon ring buffers have been compiled. */
	compiled: boolean;
	/** Accumulated simulation time in seconds used for UV scrolling and node age tracking. */
	elapsedTime: number;
	/** Structured GPU buffer storing per-ribbon ring-buffer head indices and active counts. */
	readonly headsBuffer: BufferResource | null;
	/** Structured GPU buffer storing world-space positions, widths, colors, and ages for all ribbon nodes. */
	readonly nodesBuffer: BufferResource | null;
	/** GPU buffer holding per-frame anchor inputs and simulation parameters uploaded from the host. */
	readonly frameBuffer: BufferResource | null;
	/** Creates a new GPU ribbon trail simulation with optional capacity, shading, and solver bindings. */
	constructor( options?: GpuRibbonTrailOptions );
	/** Attaches or detaches a `GpuParticleSolver` to automatically drive ribbon heads from live particles. */
	bindParticleSolver( solver: GpuParticleSolver | null, stride?: number ): this;
	/** Updates host-driven anchor transforms and active states for the next `step` dispatch. */
	setAnchors( anchors?: readonly RibbonAnchorDesc[] ): this;
	/** Schedules a GPU ring-buffer reset on the next `step` call, clearing all active ribbon history. */
	reset(): this;
	/** Compiles the reset and step compute pipelines and allocates GPU ribbon ring buffers. */
	compile( device: NativeGpuDevice ): Promise<this>;
	/** Encodes the GPU compute pass that ages existing nodes and appends new ribbon segments for `dt` seconds. */
	step( encoder: BinaryCommandEncoder, dt?: number, viewCtx?: Record<string, unknown> ): boolean;
	/** Retires all GPU ring buffers, frame buffers, and compute pipelines owned by this ribbon trail. */
	dispose( renderer?: NativeRenderer | null ): void;
}
