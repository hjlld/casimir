/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Defines the fields required to configure or inspect fxaapass options.
 */

export interface FXAAPassOptions {
/**
 * The id setting or value used by FXAAPassOptions.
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
   * The contrast threshold setting or value used by FXAAPassOptions.
   */

  contrastThreshold?: number;
  /**
   * The relative threshold setting or value used by FXAAPassOptions.
   */

  relativeThreshold?: number;
  /**
   * The subpixel blend setting or value used by FXAAPassOptions.
   */

  subpixelBlend?: number;
  /**
   * The edge threshold setting or value used by FXAAPassOptions.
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
   * The id setting or value used by FXAAPass.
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
   * Creates a FXAAPass using the supplied configuration.
   * @param {FXAAPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: FXAAPassOptions);
  /**
   * Performs attach for this FXAAPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this FXAAPass for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this FXAAPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Performs record for this FXAAPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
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
