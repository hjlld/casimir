/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice, BufferResource  } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Defines the fields required to configure or inspect auto exposure pass options.
 */

export interface AutoExposurePassOptions {
/**
 * The id setting or value used by AutoExposurePassOptions.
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
   * The min exposure setting or value used by AutoExposurePassOptions.
   */

  minExposure?: number;
  /**
   * The max exposure setting or value used by AutoExposurePassOptions.
   */

  maxExposure?: number;
  /**
   * The adaptation speed setting or value used by AutoExposurePassOptions.
   */

  adaptationSpeed?: number;
  /**
   * The key value setting or value used by AutoExposurePassOptions.
   */

  keyValue?: number;
  /**
   * The min log luminance setting or value used by AutoExposurePassOptions.
   */

  minLogLuminance?: number;
  /**
   * The max log luminance setting or value used by AutoExposurePassOptions.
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
   * The id setting or value used by AutoExposurePass.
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
   * The exposure setting or value used by AutoExposurePass.
   */

  exposure: number;
  /**
   * The exposure buffer setting or value used by AutoExposurePass.
   */

  exposureBuffer: BufferResource | null;
  /**
   * The min exposure setting or value used by AutoExposurePass.
   */

  minExposure: number;
  /**
   * The max exposure setting or value used by AutoExposurePass.
   */

  maxExposure: number;
  /**
   * The adaptation speed setting or value used by AutoExposurePass.
   */

  adaptationSpeed: number;
  /**
   * The key value setting or value used by AutoExposurePass.
   */

  keyValue: number;
  /**
   * Creates a AutoExposurePass using the supplied configuration.
   * @param {AutoExposurePassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: AutoExposurePassOptions);
  /**
   * Performs reset for this AutoExposurePass.
   * @returns {this} Returns this AutoExposurePass for method chaining.
   */
  reset(): this;
  /**
   * Returns the exposure buffer represented by this AutoExposurePass.
   * @returns {BufferResource | null} Returns the result produced by the operation.
   */
  getExposureBuffer(): BufferResource | null;
  /**
   * Performs attach for this AutoExposurePass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this AutoExposurePass for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this AutoExposurePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Performs record for this AutoExposurePass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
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
