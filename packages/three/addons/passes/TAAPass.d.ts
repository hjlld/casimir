import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
/**
 * Configuration values accepted by taapass.
 */

export interface TAAPassOptions {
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
   * Numeric history blend parameter retained by TAAPassOptions.
   */

  historyBlend?: number;
  /**
   * Numeric velocity weight parameter retained by TAAPassOptions.
   */

  velocityWeight?: number;
  /**
   * Numeric camera jump threshold parameter retained by TAAPassOptions.
   */

  cameraJumpThreshold?: number; }
/**
 * Temporal antialiasing pass using projection jitter and motion-vector history reprojection.
 */

export class TAAPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'TAAPass';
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
   * Structured needs gbuffer value retained by TAAPass.
   */

  readonly needsGBuffer: true;
  /**
   * Creates a TAAPass; supplied values configure options.
   * @param {TAAPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: TAAPassOptions);
  /**
   * Releases or resets resources controlled by TAAPass.
   * @returns {this} Returns this instance for method chaining.
   */
  reset(): this;
  /**
   * Invokes the attach operation on TAAPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Compiles the shader and pipeline resources required by TAAPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Resolves with the void result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Records the record command through TAAPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Structured context value retained by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: PassRecordContext): void;
  /**
   * Sets the enabled represented by this TAAPass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this TAAPass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Releases native resources held by this TAAPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default TAAPass;
