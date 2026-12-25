import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { Camera, Scene } from '../../index.d.ts';
import type { GpuPagePool } from './GpuPagePool.d.ts';
import type { HzbPyramid } from './HzbPyramid.d.ts';
import type { PageStreamingManager, PageStreamingManagerOptions } from './PageStreamingManager.d.ts';

/** RenderGraph frame execution context consumed by VirtualGeometryPass.record. */
export interface VirtualGeometryRecordContext {
  /** Active Three.js scene graph. */
  scene: Scene;
  /** Active camera used to render the view. */
  camera: Camera;
  /** Color target receiving the visualization output. */
  frameTarget?: TextureResource | null;
  /** Render viewport width and height in pixels. */
  viewport?: { width: number; height: number } | null;
  /** Owning NativeRenderer facade. */
  renderer?: { clearColor?: number | { r: number; g: number; b: number }; info?: { render?: { frame?: number } } } | null;
  /** Mutable per-frame render state shared across RenderGraph passes. */
  renderState?: { targetsPrepopulated?: boolean } | null;
}

/** Diagnostic visualization modes supported by VirtualGeometryPass. */
export type VirtualGeometryDebugView = 'cluster' | 'triangle' | 'rasterMode' | 'lod';

/** Configuration options for VirtualGeometryPass. */
export interface VirtualGeometryPassOptions {
  /** RenderGraph pass identifier (default 'VirtualGeometryPass'). */
  id?: string;
  /** RenderGraph display name. */
  name?: string;
  /** Whether the pass starts enabled (default true). */
  enabled?: boolean;
  /** Chunked GPU page pool VRAM budget in megabytes (default 256). */
  pagePoolBudgetMB?: number;
  /** Fixed page slot size in bytes (default 131072). */
  pageSlotSizeBytes?: number;
  /** Maximum surviving visible clusters per frame (default 262144). */
  maxVisibleClusters?: number;
  /** Maximum surviving GPU-culled active instances per frame (default 131072). */
  maxActiveInstances?: number;
  /** Screen-space geometric error threshold in pixels (default 1.0). */
  errorThresholdPx?: number;
  /** Projected cluster diameter threshold in pixels for SW Compute routing (default 48.0). */
  swClusterThresholdPx?: number;
  /** Enable Two-Pass HZB occlusion culling (default true). */
  twoPassOcclusion?: boolean;
  /** Enable GPU-driven Out-of-Core page streaming (default true). */
  enableStreaming?: boolean;
  /** Configuration options forwarded to PageStreamingManager. */
  streamingOptions?: PageStreamingManagerOptions;
  /** Active diagnostic visualization mode (default 'cluster'). */
  debugView?: VirtualGeometryDebugView;
  /** Force HW-only D32+R32 fallback path even when Options11 64-bit atomics are available. */
  forceHardwareFallback?: boolean;
}

/** GPU cluster routing and two-pass occlusion telemetry returned by readStatsAsync(). */
export interface VirtualGeometryStats {
  /** Main Pass clusters routed to the SW Compute rasterizer. */
  swClusters: number;
  /** Main Pass clusters routed to the HW Mesh Shader rasterizer. */
  hwClusters: number;
  /** Post Pass newly disoccluded clusters routed to the SW Compute rasterizer. */
  postSwClusters: number;
  /** Post Pass newly disoccluded clusters routed to the HW Mesh Shader rasterizer. */
  postHwClusters: number;
  /** Total visible clusters emitted across Main and Post passes. */
  totalVisibleClusters: number;
  /** Instances occluded in Main Pass by previous-frame HZB. */
  occludedInstances: number;
  /** Clusters occluded in Main Pass by previous-frame HZB. */
  occludedClusters: number;
  /** Surviving Main Pass active instances. */
  activeInstances: number;
}

/**
 * Computes a column-major Reversed-Z D3D12 view-projection matrix (Near=1, Far=0)
 * from a standard Three.js OpenGL-convention camera without mutating the camera.
 * @param {Camera} camera - Three.js perspective or orthographic camera.
 * @returns {Float32Array} 16-float column-major Reversed-Z view-projection matrix.
 */
export function buildReversedZViewProj( camera: Camera ): Float32Array;

/**
 * Opt-in RenderGraph pass executing GPU Instance Culling, Two-Pass HZB occlusion,
 * clusterlod.h DAG Cut, hybrid SW/HW 64-bit Atomic VisBuffer rasterization, and debug views.
 */
export class VirtualGeometryPass {
  /** RenderGraph pass identifier. */
  readonly id: string;
  /** RenderGraph pass display name. */
  readonly name: string;
  /** Whether the pass runs during frame recording. */
  enabled: boolean;
  /** Chunked GPU page pool VRAM budget in megabytes. */
  readonly pagePoolBudgetMB: number;
  /** Fixed page slot size in bytes. */
  readonly pageSlotSizeBytes: number;
  /** Maximum visible clusters per frame. */
  readonly maxVisibleClusters: number;
  /** Maximum active GPU-culled instances per frame. */
  readonly maxActiveInstances: number;
  /** Screen-space LOD error threshold in pixels. */
  errorThresholdPx: number;
  /** Projected cluster diameter threshold in pixels for SW Compute routing. */
  swClusterThresholdPx: number;
  /** Whether Two-Pass HZB occlusion culling is enabled. */
  twoPassOcclusion: boolean;
  /** Whether Out-of-Core page streaming is enabled. */
  enableStreaming: boolean;
  /** Options forwarded to PageStreamingManager on compile. */
  streamingOptions: PageStreamingManagerOptions;
  /** Active diagnostic visualization mode. */
  debugView: VirtualGeometryDebugView;
  /** Whether HW-only fallback mode is forced. */
  readonly forceHardwareFallback: boolean;
  /** Active native GPU device once compiled. */
  device: NativeGpuDevice | null;
  /** Owned chunked GPU page pool once compiled. */
  pagePool: GpuPagePool | null;
  /** Double-buffered Min-Z HZB pyramid manager once compiled. */
  hzb: HzbPyramid | null;
  /** Out-of-Core page streaming manager once compiled (when enableStreaming is true). */
  streaming: PageStreamingManager | null;
  /** True when using the 64-bit descriptor-heap atomic hybrid SW+HW VisBuffer path. */
  useInt64Atomics: boolean;
  /** True once pipelines and buffers are compiled. */
  compiled: boolean;

  /**
   * Creates a VirtualGeometryPass.
   * @param {VirtualGeometryPassOptions} [options] - Pool, occlusion, threshold, and debug options.
   */
  constructor( options?: VirtualGeometryPassOptions );
  /** Compiles SM 6.6 culling, HZB, rasterization, and visualization pipelines. */
  compile( device: NativeGpuDevice ): Promise<this>;
  /** Records Main Pass (prev HZB), HZB build, Post Pass (curr HZB disocclusion), and visualization. */
  record( encoder: BinaryCommandEncoder, context: VirtualGeometryRecordContext ): boolean;
  /** Reads back the most recent frame's GPU SW/HW routing and two-pass occlusion telemetry asynchronously. */
  readStatsAsync(): Promise<VirtualGeometryStats>;
  /** Releases all GPU pipelines, shaders, HZB buffers, VisBuffer targets, and the page pool. */
  dispose(): void;
}
