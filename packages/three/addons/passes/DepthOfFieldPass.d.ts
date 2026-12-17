/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Depth-of-field post pass with camera focus distance, focal length, aperture, and blur limits.
 */

export class DepthOfFieldPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'DepthOfFieldPass';
  /**
   * The id setting or value used by DepthOfFieldPass.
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
   * The needs gbuffer setting or value used by DepthOfFieldPass.
   */

  readonly needsGBuffer: true;
  /**
   * The focus distance setting or value used by DepthOfFieldPass.
   */

  focusDistance: number;
  /**
   * The focal length setting or value used by DepthOfFieldPass.
   */

  focalLength: number;
  /**
   * The f stop setting or value used by DepthOfFieldPass.
   */

  fStop: number;
  /**
   * The max blur setting or value used by DepthOfFieldPass.
   */

  maxBlur: number;
  /**
   * Creates a DepthOfFieldPass using the supplied configuration.
   * @param {{ id?: string; name?: string; enabled?: boolean; focusDistance?: number; focalLength?: number; fStop?: number; maxBlur?: number }} options - Configuration consumed by this operation.
   */
  constructor(options?: { id?: string; name?: string; enabled?: boolean; focusDistance?: number;
    focalLength?: number; fStop?: number; maxBlur?: number });
  /**
   * Performs attach for this DepthOfFieldPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this DepthOfFieldPass for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this DepthOfFieldPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Performs record for this DepthOfFieldPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
  /**
   * Sets the enabled represented by this DepthOfFieldPass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this DepthOfFieldPass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Releases native resources held by this DepthOfFieldPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default DepthOfFieldPass;
