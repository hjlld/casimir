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
   * Numeric value stored by the owning declaration.
   */

  samplesPerFrame?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  fireflyClamp?: number;
  /**
   * Boolean option for the owning declaration.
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
   * Boolean option for the owning declaration.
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
   * Value stored by the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  samplesPerFrame: number;
  /**
   * Boolean option for the owning declaration.
   */

  takeover: boolean;
  /**
   * Native output resource GPU resource used by PathTracingPass.
   */

  outputResource: TextureResource | null;
  /**
   * Initializes a new instance with the supplied configuration.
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
   * @param {PassRecordContext} [context] - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this PathTracingPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
