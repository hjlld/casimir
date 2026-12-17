import type { BinaryCommandEncoder, NativeGpuDevice, BufferResource  } from '@casimir-gpu/gpu';
import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
/**
 * Configuration values accepted by auto exposure pass.
 */

export interface AutoExposurePassOptions {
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
   * min exposure bound used by AutoExposurePassOptions.
   */

  minExposure?: number;
  /**
   * max exposure bound used by AutoExposurePassOptions.
   */

  maxExposure?: number;
  /**
   * Numeric adaptation speed parameter retained by AutoExposurePassOptions.
   */

  adaptationSpeed?: number;
  /**
   * Numeric key value parameter retained by AutoExposurePassOptions.
   */

  keyValue?: number;
  /**
   * min log luminance bound used by AutoExposurePassOptions.
   */

  minLogLuminance?: number;
  /**
   * max log luminance bound used by AutoExposurePassOptions.
   */

  maxLogLuminance?: number; }
/**
 * HDR auto-exposure pass using scene luminance histograms and temporal adaptation.
 */

export class AutoExposurePass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'AutoExposurePass';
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
   * Controls whether AutoExposurePass uses auto exposure pass.
   */

  readonly isAutoExposurePass: true;
  /**
   * Numeric exposure parameter retained by AutoExposurePass.
   */

  exposure: number;
  /**
   * Native exposure buffer GPU resource used by AutoExposurePass.
   */

  exposureBuffer: BufferResource | null;
  /**
   * min exposure bound used by AutoExposurePass.
   */

  minExposure: number;
  /**
   * max exposure bound used by AutoExposurePass.
   */

  maxExposure: number;
  /**
   * Numeric adaptation speed parameter retained by AutoExposurePass.
   */

  adaptationSpeed: number;
  /**
   * Numeric key value parameter retained by AutoExposurePass.
   */

  keyValue: number;
  /**
   * Creates an AutoExposurePass; supplied values configure options.
   * @param {AutoExposurePassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: AutoExposurePassOptions);
  /**
   * Releases or resets resources controlled by AutoExposurePass.
   * @returns {this} Returns this instance for method chaining.
   */
  reset(): this;
  /**
   * Returns the exposure buffer represented by this AutoExposurePass.
   * @returns {BufferResource | null} Returns the BufferResource value, or null when unavailable.
   */
  getExposureBuffer(): BufferResource | null;
  /**
   * Invokes the attach operation on AutoExposurePass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Compiles the shader and pipeline resources required by AutoExposurePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Resolves with the void result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Records the record command through AutoExposurePass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Structured context value retained by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: PassRecordContext): void;
  /**
   * Sets the enabled represented by this AutoExposurePass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this AutoExposurePass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Releases native resources held by this AutoExposurePass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default AutoExposurePass;
