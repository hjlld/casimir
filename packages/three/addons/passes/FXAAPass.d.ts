import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
/**
 * Configuration values accepted by fxaapass.
 */

export interface FXAAPassOptions {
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
   * Numeric value stored by the owning declaration.
   */

  contrastThreshold?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  relativeThreshold?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  subpixelBlend?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  edgeThreshold?: number; }
/**
 * Spatial FXAA post pass with configurable edge, contrast, and subpixel filtering.
 */

export class FXAAPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'FXAAPass';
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
   * Initializes a new instance with the supplied configuration.
   * @param {FXAAPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: FXAAPassOptions);
  /**
   * Performs the operation declared by this signature.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Compiles the shader and pipeline resources required by FXAAPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Resolves with the void result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Records the record command through FXAAPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: PassRecordContext): void;
  /**
   * Sets the enabled represented by this FXAAPass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this FXAAPass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Releases native resources held by this FXAAPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default FXAAPass;
