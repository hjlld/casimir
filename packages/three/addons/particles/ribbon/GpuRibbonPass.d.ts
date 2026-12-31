import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '../../../index.d.ts';
import type { GpuRibbonTrail } from './GpuRibbonTrail.js';

/**
 * Configuration options for constructing a `GpuRibbonPass` render graph node.
 */
export interface GpuRibbonPassOptions {
	/** Unique render-graph pass identifier used for scheduling and dependencies. */
	id?: string;
	/** Human-readable pass label shown in GPU markers and frame diagnostics. */
	name?: string;
	/** Whether this ribbon pass executes during frame recording. */
	enabled?: boolean;
	/** Explicit upstream pass IDs that must complete before ribbons are rendered. */
	dependencies?: string[];
	/** Whether this pass automatically steps each registered `GpuRibbonTrail` before drawing. */
	stepTrails?: boolean;
	/** Initial collection of `GpuRibbonTrail` instances to register on construction. */
	trails?: GpuRibbonTrail[];
}

/**
 * Native D3D12 mesh-shader render pass that extrudes and shades GPU ribbon trails over the lit scene.
 */
export declare class GpuRibbonPass {
	/** Pass type discriminator string identifying this node in the native render graph. */
	type: string;
	/** Unique render-graph pass identifier. */
	id: string;
	/** Human-readable pass name for GPU markers and profiling output. */
	name: string;
	/** Whether this pass is currently active during frame recording. */
	enabled: boolean;
	/** Indicates that this node executes as a graphics render pass in the render graph. */
	isRenderPass: boolean;
	/** Indicates whether this pass requires G-Buffer inputs for lighting or soft depth fading. */
	needsGBuffer: boolean;
	/** Indicates whether this pass writes only depth without color output. */
	needsDepthOnly: boolean;
	/** Upstream render-graph pass IDs that must finish before ribbon rendering runs. */
	dependencies: string[];
	/** Whether registered ribbon trails are stepped inside `record` prior to mesh-shader dispatch. */
	stepTrails: boolean;
	/** Registered `GpuRibbonTrail` instances rendered by this pass. */
	trails: GpuRibbonTrail[];
	/** Native GPU device bound during `compile`, or `null` before compilation or after disposal. */
	device: NativeGpuDevice | null;
	/** Native renderer bound during `attach` or `compile`, or `null` when detached. */
	renderer: NativeRenderer | null;
	/** Whether the ribbon mesh-shader pipeline state and GPU resources are compiled. */
	compiled: boolean;
	/** Creates a new GPU ribbon trail render pass with optional trails and render-graph configuration. */
	constructor( options?: GpuRibbonPassOptions );
	/** Registers a `GpuRibbonTrail` instance to be stepped and rendered by this pass. */
	addTrail( trail: GpuRibbonTrail ): this;
	/** Removes a previously registered `GpuRibbonTrail` from this pass. */
	removeTrail( trail: GpuRibbonTrail ): boolean;
	/** Attaches this pass to a `NativeRenderer`'s render graph, optionally before a named pass. */
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	/** Compiles the ribbon strip mesh and pixel shader pipeline for the target GPU device. */
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	/** Encodes optional ribbon trail simulation steps followed by camera-facing strip mesh-shader draws. */
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	/** Releases the ribbon render pipeline and detaches GPU references held by this pass. */
	dispose(): void;
}
