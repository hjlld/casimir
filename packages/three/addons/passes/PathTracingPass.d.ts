import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Configuration values accepted by path tracing pass.
 */

export interface PathTracingPassOptions {
  /**
   * Stable identifier.
   */

  id?: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name?: string;
  /**
   * Whether the feature is active.
   */

  enabled?: boolean;
  /**
   * max bounces bound used by PathTracingPassOptions.
   */

  maxBounces?: number;
  /**
   * Numeric samples per frame parameter retained by PathTracingPassOptions.
   */

  samplesPerFrame?: number;
  /**
   * Numeric firefly clamp parameter retained by PathTracingPassOptions.
   */

  fireflyClamp?: number;
  /**
   * Whether tone map is enabled for PathTracingPassOptions.
   */

  toneMap?: boolean;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * Output resource or value.
   */

  output?: TextureResource;
  /**
   * Whether takeover is enabled for PathTracingPassOptions.
   */

  takeover?: boolean;
  /**
   * Native output target GPU resource used by PathTracingPassOptions.
   */

  outputTarget?: TextureResource | null;
}
/**
 * Progressive path-tracing pass using DXR 1.1 ray generation and accumulated samples.
 */

export declare class PathTracingPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'PathTracingPass';
  /**
   * Stable identifier.
   */

  readonly id: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Whether the feature is active.
   */

  enabled: boolean;
  /**
   * Structured needs gbuffer value retained by PathTracingPass.
   */

  readonly needsGBuffer: true;
  /**
   * Number of sample values represented by PathTracingPass.
   */

  sampleCount: number;
  /**
   * max bounces bound used by PathTracingPass.
   */

  maxBounces: number;
  /**
   * Numeric samples per frame parameter retained by PathTracingPass.
   */

  samplesPerFrame: number;
  /**
   * Whether takeover is enabled for PathTracingPass.
   */

  takeover: boolean;
  /**
   * Native output resource GPU resource used by PathTracingPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a PathTracingPass; supplied values configure options.
   * @param {PathTracingPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: PathTracingPassOptions);
  /**
   * Compiles the shader and pipeline resources required by PathTracingPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Resolves with the this result.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Records the record command through PathTracingPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this PathTracingPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
