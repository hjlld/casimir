import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer, RenderGraphPassReference } from '@casimir-gpu/three';

/** Configuration for a full-screen compute post-processing pass. */
export interface PostPassBaseOptions {
  /** Stable graph identifier. */
  id?: string;
  /** Diagnostic display name. */
  name?: string;
  /** Whether the pass may record work. */
  enabled?: boolean;
  /** Whether the pass requires scene depth, normals, motion, and color guides. */
  needsGBuffer?: boolean;
  /** Pass dependencies resolved when the pass attaches to a graph. */
  dependencies?: readonly RenderGraphPassReference[];
  /** HLSL compute source, defaulting to a texture copy shader. */
  hlslSource?: string;
  /** Compute entry point, defaulting to `CSMain`. */
  entryPoint?: string;
}

/** Renderer binding options for a post-processing pass. */
export interface PostPassAttachOptions {
  /** Existing pass before which this pass is inserted. */
  before?: string;
}
/**
 * Constant value exported as POST_PRELUDE.
 */

export declare const POST_PRELUDE: string;
/**
 * Reinterprets a JavaScript number as 32-bit shader constant data.
 */

export declare function constantFloat(value: number): string;
/**
 * Base render-graph pass for full-screen compute post-processing.
 */

export declare class PostPassBase {
/**
 * Creates a PostPassBase; supplied values configure options, type, source.
 * @param {PostPassBaseOptions} [options] - Options controlling this operation.
 */
constructor(options?: PostPassBaseOptions, type?: string, source?: string);
}
