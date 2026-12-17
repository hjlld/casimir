import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Configuration values accepted by rtaopass.
 */

export interface RTAOPassOptions {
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
   * Radius in scene units.
   */

  radius?: number;
  /**
   * Bias applied in scene units or the owner-defined range.
   */

  bias?: number;
  /**
   * Numeric samples per pixel parameter retained by RTAOPassOptions.
   */

  samplesPerPixel?: number;
  /**
   * Intensity multiplier.
   */

  intensity?: number;
  /**
   * Numeric temporal blend parameter retained by RTAOPassOptions.
   */

  temporalBlend?: number;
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
}
/**
 * Ray-traced ambient-occlusion pass with configurable samples per pixel.
 */

export declare class RTAOPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'RTAOPass';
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
   * Structured needs gbuffer value retained by RTAOPass.
   */

  readonly needsGBuffer: true;
  /**
   * Radius in scene units.
   */

  radius: number;
  /**
   * Bias applied in scene units or the owner-defined range.
   */

  bias: number;
  /**
   * Numeric samples per pixel parameter retained by RTAOPass.
   */

  samplesPerPixel: number;
  /**
   * Intensity multiplier.
   */

  intensity: number;
  /**
   * Native output resource GPU resource used by RTAOPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a RTAOPass; supplied values configure options.
   * @param {RTAOPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: RTAOPassOptions);
  /**
   * Compiles the shader and pipeline resources required by RTAOPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Resolves with the this result.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Records the record command through RTAOPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this RTAOPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
