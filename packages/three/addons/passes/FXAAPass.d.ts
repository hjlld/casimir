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
   * Numeric contrast threshold parameter retained by FXAAPassOptions.
   */

  contrastThreshold?: number;
  /**
   * Numeric relative threshold parameter retained by FXAAPassOptions.
   */

  relativeThreshold?: number;
  /**
   * Numeric subpixel blend parameter retained by FXAAPassOptions.
   */

  subpixelBlend?: number;
  /**
   * Numeric edge threshold parameter retained by FXAAPassOptions.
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
   * Creates a FXAAPass; supplied values configure options.
   * @param {FXAAPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: FXAAPassOptions);
  /**
   * Invokes the attach operation on FXAAPass.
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
   * @param {PassRecordContext} context - Structured context value retained by this operation.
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
