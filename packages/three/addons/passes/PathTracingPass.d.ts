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
   * Number of path or reconstruction samples accumulated per frame.
   */

  samplesPerFrame?: number;
  /**
   * Numeric setting or measurement for `fireflyClamp`.
   */

  fireflyClamp?: number;
  /**
   * Current boolean state of `toneMap`.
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
   * Current boolean state of `takeover`.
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
   * Current value of `needsGBuffer`.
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
   * Number of path or reconstruction samples accumulated per frame.
   */

  samplesPerFrame: number;
  /**
   * Current boolean state of `takeover`.
   */

  takeover: boolean;
  /**
   * Native output resource GPU resource used by PathTracingPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates an instance configured by the supplied values.
   * @param {PathTracingPassOptions} [options] - Configuration values for this operation.
   */
  constructor(options?: PathTracingPassOptions);
  /**
   * Compiles the shader and pipeline resources required by PathTracingPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>}
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Encodes this pass into the command stream through PathTracingPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Value supplied for `context`.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this PathTracingPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
